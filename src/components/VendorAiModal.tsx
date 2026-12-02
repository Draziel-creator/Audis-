import React, { useState, useEffect } from 'react';
import {
  X,
  Bot,
  Check,
  Clock,
  Zap,
  CreditCard,
  Lock,
  Plus,
  Trash2,
  PackageCheck
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  buildSellerCatalogAndInstructions,
  formatVendorInstructionsText,
  getUserQuotaStatus,
  hasActiveAiSubscription,
  QuotaStatus
} from '../services/audisAiService';
import { subscribeToUserSubscription } from '../services/subscriptionService';
import { SubscriptionModalContext } from '../components/SubscriptionModal';
import { SellerAiInstruction, SubscriptionRecord, UserProfile } from '../types';
import { db, doc, onSnapshot, updateDoc } from '../firebase/firebase';

export interface VendorAiModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenSubscription?: (ctx: SubscriptionModalContext) => void;
}

export const VendorAiModal: React.FC<VendorAiModalProps> = ({
  isOpen,
  onClose,
  onOpenSubscription
}) => {
  const { currentUser, userProfile } = useAuth();
  const [quota, setQuota] = useState<QuotaStatus | null>(null);
  const [subscription, setSubscription] = useState<SubscriptionRecord | null>(null);
  const [liveProfile, setLiveProfile] = useState<UserProfile | null>(userProfile);

  // Structured multi-instruction state
  const [instructions, setInstructions] = useState<SellerAiInstruction[]>([]);
  const [hours, setHours] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [newText, setNewText] = useState('');

  // Live catalog counts preview
  const [catalogCounts, setCatalogCounts] = useState<{ inStock: number; outOfStock: number }>({
    inStock: 0,
    outOfStock: 0
  });

  const [savingKnowledge, setSavingKnowledge] = useState(false);
  const [knowledgeSaved, setKnowledgeSaved] = useState(false);
  const [paywallAlert, setPaywallAlert] = useState<string | null>(null);

  const effectiveProfile = liveProfile || userProfile;
  const isAiPaid = hasActiveAiSubscription(effectiveProfile, subscription);

  // Real-time Firestore listeners on subscriptions/{uid} and users/{uid} so payment unlocks immediately
  useEffect(() => {
    if (!currentUser || !isOpen) return;

    const unsubSub = subscribeToUserSubscription(currentUser.uid, (sub) => {
      setSubscription(sub);
    });

    const unsubUser = onSnapshot(
      doc(db, 'users', currentUser.uid),
      (snap) => {
        if (snap.exists()) {
          setLiveProfile({ ...(snap.data() as UserProfile), id: snap.id, uid: snap.id });
        }
      },
      () => {}
    );

    buildSellerCatalogAndInstructions(currentUser.uid, userProfile)
      .then((res) => {
        setCatalogCounts({
          inStock: res.inStockCount,
          outOfStock: res.outOfStockCount
        });
      })
      .catch(() => {});

    return () => {
      unsubSub();
      unsubUser();
    };
  }, [currentUser, isOpen, userProfile]);

  useEffect(() => {
    if (currentUser) {
      setQuota(getUserQuotaStatus(currentUser.uid, isAiPaid));
    }
  }, [currentUser, isOpen, isAiPaid]);

  useEffect(() => {
    if (!effectiveProfile) return;
    setHours(effectiveProfile.aiAssistantHours || '');

    if (Array.isArray(effectiveProfile.aiAssistantInstructions) && effectiveProfile.aiAssistantInstructions.length > 0) {
      setInstructions(effectiveProfile.aiAssistantInstructions);
    } else if (effectiveProfile.aiAssistantKnowledge && effectiveProfile.aiAssistantKnowledge.trim()) {
      setInstructions([
        {
          id: 'legacy_default',
          title: 'Règle boutique',
          text: effectiveProfile.aiAssistantKnowledge.trim()
        }
      ]);
    } else {
      setInstructions([]);
    }
  }, [effectiveProfile]);

  if (!isOpen) return null;

  const persistInstructionsToFirestore = async (
    nextInstructions: SellerAiInstruction[],
    nextHours: string
  ) => {
    if (!currentUser) return;
    if (!isAiPaid) {
      setPaywallAlert(
        "Paye l'abonnement AUDIS.AI pour débloquer ton assistant et remplir ce que tu veux qu'il dise à tes clients."
      );
      return;
    }

    setSavingKnowledge(true);
    setPaywallAlert(null);
    try {
      const flatSummary = formatVendorInstructionsText({
        instructions: nextInstructions,
        hours: nextHours
      });
      await updateDoc(doc(db, 'users', currentUser.uid), {
        aiAssistantInstructions: nextInstructions,
        aiAssistantHours: nextHours.trim(),
        aiAssistantKnowledge: flatSummary
      });
      setKnowledgeSaved(true);
      setTimeout(() => setKnowledgeSaved(false), 2000);
    } catch (err) {
      console.warn('Knowledge save note:', err);
    } finally {
      setSavingKnowledge(false);
    }
  };

  const handleAddInstruction = async () => {
    if (!isAiPaid) {
      setPaywallAlert(
        "Paye l'abonnement AUDIS.AI pour débloquer ton assistant et remplir ce que tu veux qu'il dise à tes clients."
      );
      return;
    }
    const cleanTitle = newTitle.trim() || 'Instruction';
    const cleanText = newText.trim();
    if (!cleanText) return;

    const item: SellerAiInstruction = {
      id: `inst_${Date.now()}`,
      title: cleanTitle,
      text: cleanText
    };
    const nextList = [...instructions, item];
    setInstructions(nextList);
    setNewTitle('');
    setNewText('');
    await persistInstructionsToFirestore(nextList, hours);
  };

  const handleUpdateInstruction = (id: string, field: 'title' | 'text', value: string) => {
    if (!isAiPaid) return;
    setInstructions((prev) =>
      prev.map((item) => (item.id === id ? { ...item, [field]: value } : item))
    );
  };

  const handleDeleteInstruction = async (id: string) => {
    if (!isAiPaid) return;
    const nextList = instructions.filter((item) => item.id !== id);
    setInstructions(nextList);
    await persistInstructionsToFirestore(nextList, hours);
  };

  const handleOpenPaywall = () => {
    onClose();
    onOpenSubscription?.({ initialPack: 'ia' });
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-2 sm:p-4 backdrop-blur-sm animate-in fade-in select-none">
      <div className="w-[98%] sm:max-w-xl bg-zinc-950 border border-zinc-800 rounded-3xl overflow-hidden shadow-2xl flex flex-col max-h-[96vh]">
        {/* Header */}
        <header className="p-4 border-b border-zinc-800 flex items-center justify-between bg-zinc-900/60">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-gradient-to-tr from-blue-600 to-indigo-500 text-white flex items-center justify-center shadow-lg">
              <Bot size={20} />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <h3 className="text-sm font-bold text-white">AUDIS.AI &amp; Assistant Vendeur</h3>
                <span className="text-[10px] font-black px-1.5 py-0.5 rounded-full bg-blue-500/20 text-blue-400 border border-blue-500/30">
                  Assistant Intelligent
                </span>
              </div>
              <p className="text-[10px] text-zinc-400">Intelligence Artificielle d&apos;entreprise AUDIS</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-zinc-800 text-zinc-400 hover:text-white flex items-center justify-center cursor-pointer"
          >
            <X size={15} />
          </button>
        </header>

        {/* Content */}
        <main className="p-4 sm:p-5 flex-1 overflow-y-auto space-y-5">
          {/* Daily Quota Progress Bar */}
          <div className="p-4 rounded-2xl bg-zinc-900 border border-zinc-800 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-white flex items-center gap-1.5">
                <Clock size={13} className="text-blue-400" />
                <span>{isAiPaid ? 'Abonnement AUDIS.AI Illimité' : 'Votre Quota Gratuit Quotidien'}</span>
              </span>
              <span className="text-xs font-mono font-bold text-blue-400">
                {isAiPaid
                  ? 'Illimité'
                  : quota
                  ? `${quota.remaining} / ${quota.total} restants`
                  : '15 / 15 restants'}
              </span>
            </div>

            <div className="h-2 w-full bg-zinc-950 rounded-full overflow-hidden border border-zinc-800">
              <div
                className="h-full bg-gradient-to-r from-blue-500 to-indigo-500 rounded-full transition-all duration-300"
                style={{
                  width: isAiPaid
                    ? '100%'
                    : quota
                    ? `${Math.min(100, (quota.used / quota.total) * 100)}%`
                    : '0%'
                }}
              />
            </div>

            <p className="text-[11px] text-zinc-400">
              {isAiPaid
                ? 'Votre abonnement est actif : conversations illimitées et assistant vendeur automatique 24/7.'
                : 'Chaque utilisateur bénéficie de 15 messages gratuits par jour. Le compteur se réinitialise chaque nuit à minuit.'}
            </p>
          </div>

          {/* VENDOR ASSISTANT OFFER (10$/mois) */}
          <div className="p-4 rounded-2xl bg-gradient-to-br from-indigo-950/40 via-zinc-900 to-zinc-900 border border-indigo-500/30 space-y-3.5 relative overflow-hidden">
            <div className="flex items-start justify-between">
              <div>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-indigo-500/20 text-indigo-300 border border-indigo-500/40 inline-flex items-center gap-1">
                  <Zap size={10} />
                  <span>Fonction Vendeur Pro</span>
                </span>
                <h4 className="text-base font-black text-white mt-1">Assistant IA Automatique de Boutique</h4>
                <p className="text-xs text-zinc-300">
                  AUDIS.AI répond automatiquement à vos clients quand vous êtes hors ligne, avec vos vrais produits et prix.
                </p>
              </div>

              <div className="text-right shrink-0">
                <span className="text-xl font-black text-white">10$</span>
                <span className="text-[10px] text-zinc-400 block">/ mois</span>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-zinc-950/70 border border-zinc-800/80 text-[11px] text-zinc-300 space-y-1.5">
              <div className="flex items-center gap-2 text-emerald-400 font-semibold">
                <Check size={13} />
                <span>Stock, prix réels et ruptures lus en direct depuis votre boutique</span>
              </div>
              <div className="flex items-center gap-2 text-emerald-400 font-semibold">
                <Check size={13} />
                <span>S&apos;active uniquement quand vous êtes hors ligne</span>
              </div>
              <div className="flex items-center gap-2 text-emerald-400 font-semibold">
                <Check size={13} />
                <span>Instructions illimitées (Promos, Ton, Livraison, Horaires)</span>
              </div>
              <div className="flex items-center gap-2 text-emerald-400 font-semibold">
                <Check size={13} />
                <span>Résumé complet des clients gérés à votre retour</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <span className="text-xs text-zinc-400">
                Statut actuel :{' '}
                <strong className={isAiPaid ? 'text-emerald-400' : 'text-amber-400'}>
                  {isAiPaid ? '✓ Actif' : 'Verrouillé (Paiement requis)'}
                </strong>
              </span>

              {!isAiPaid && (
                <button
                  type="button"
                  onClick={handleOpenPaywall}
                  className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-500 hover:to-blue-500 text-white font-black text-xs shadow-lg transition-all cursor-pointer flex items-center gap-1.5"
                >
                  <CreditCard size={14} />
                  <span>Payer</span>
                </button>
              )}
            </div>
          </div>

          {/* STRUCTURED VENDOR INSTRUCTIONS (LOCKED UNTIL PAID) */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-white flex items-center gap-1.5">
                <Bot size={14} className="text-indigo-400" />
                <span>Ce que AUDIS.AI doit dire à tes clients</span>
              </label>
              <div className="flex items-center gap-2">
                <span className="text-[10px] text-zinc-400 flex items-center gap-1">
                  <PackageCheck size={12} className="text-emerald-400" />
                  <span>{catalogCounts.inStock} en stock • {catalogCounts.outOfStock} rupture</span>
                </span>
                {knowledgeSaved && (
                  <span className="text-[10px] text-emerald-400 font-bold animate-in fade-in">
                    ✓ Enregistré !
                  </span>
                )}
              </div>
            </div>

            {!isAiPaid ? (
              <div className="p-4 rounded-2xl bg-zinc-900/90 border border-amber-500/40 space-y-3">
                <div className="flex items-start gap-2.5 text-xs text-amber-200">
                  <Lock size={16} className="text-amber-400 shrink-0 mt-0.5" />
                  <p className="leading-relaxed font-semibold">
                    Paye l&apos;abonnement AUDIS.AI pour débloquer ton assistant et remplir ce que tu veux qu&apos;il dise à tes clients.
                  </p>
                </div>

                {paywallAlert && (
                  <p className="text-[11px] text-rose-400 font-medium">{paywallAlert}</p>
                )}

                <div className="opacity-45 pointer-events-none space-y-2 select-none">
                  <input
                    type="text"
                    disabled
                    value={hours}
                    placeholder="Horaires d'ouverture (ex: Lun - Sam 8h-19h)"
                    className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-zinc-400"
                  />
                  <div className="p-3 rounded-xl bg-zinc-950 border border-zinc-800 text-[11px] text-zinc-500">
                    Exemple : [Promo] → Dis toujours que la livraison est gratuite à Goma ce week-end
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleOpenPaywall}
                  className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-md cursor-pointer"
                >
                  <CreditCard size={14} />
                  <span>Payer</span>
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                {/* Horaires d'ouverture */}
                <div className="space-y-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                    Horaires d&apos;ouverture
                  </span>
                  <input
                    type="text"
                    value={hours}
                    onChange={(e) => setHours(e.target.value)}
                    placeholder="Ex : Lun - Sam : 08h00 - 19h00"
                    className="w-full px-3.5 py-2 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-indigo-500"
                  />
                </div>

                {/* Existing structured instructions */}
                {instructions.length > 0 && (
                  <div className="space-y-2">
                    {instructions.map((inst) => (
                      <div
                        key={inst.id}
                        className="p-3 rounded-2xl bg-zinc-900 border border-zinc-800 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <input
                            type="text"
                            value={inst.title}
                            onChange={(e) => handleUpdateInstruction(inst.id, 'title', e.target.value)}
                            placeholder="Titre (ex: Promo, Ton, Livraison)"
                            className="flex-1 px-2.5 py-1 rounded-lg bg-zinc-950 border border-zinc-800 text-[11px] font-bold text-indigo-300 focus:outline-none focus:border-indigo-500"
                          />
                          <button
                            type="button"
                            onClick={() => handleDeleteInstruction(inst.id)}
                            className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-zinc-800 transition-colors cursor-pointer"
                            title="Supprimer cette instruction"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                        <textarea
                          value={inst.text}
                          onChange={(e) => handleUpdateInstruction(inst.id, 'text', e.target.value)}
                          rows={2}
                          className="w-full px-2.5 py-1.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-indigo-500 resize-none"
                        />
                      </div>
                    ))}
                  </div>
                )}

                {/* Add new structured instruction */}
                <div className="p-3 rounded-2xl bg-zinc-900/70 border border-dashed border-zinc-700 space-y-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-300 block">
                    + Ajouter une instruction personnalisée
                  </span>
                  <input
                    type="text"
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder="Titre (ex: Promo, Ton, Livraison, Garantie...)"
                    className="w-full px-3 py-1.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-indigo-500"
                  />
                  <textarea
                    value={newText}
                    onChange={(e) => setNewText(e.target.value)}
                    placeholder='Ex : "Dis toujours que la livraison est gratuite à Goma ce week-end" ou "Parle comme un frère, pas comme un robot"'
                    rows={2}
                    className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-indigo-500 resize-none"
                  />
                  <button
                    type="button"
                    onClick={handleAddInstruction}
                    disabled={savingKnowledge || !newText.trim()}
                    className="w-full py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Plus size={14} />
                    <span>Ajouter cette instruction</span>
                  </button>
                </div>

                <div className="flex items-center justify-between pt-1">
                  <span className="text-[10px] text-zinc-400">
                    AUDIS.AI applique vos règles instantanément sans redémarrer l&apos;app.
                  </span>
                  <button
                    type="button"
                    onClick={() => persistInstructionsToFirestore(instructions, hours)}
                    disabled={savingKnowledge}
                    className="px-4 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-white font-bold text-xs transition-colors cursor-pointer"
                  >
                    {savingKnowledge ? 'Enregistrement...' : 'Enregistrer'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </main>
      </div>
    </div>
  );
};

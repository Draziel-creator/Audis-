import React, { useEffect, useState } from 'react';
import {
  X,
  Check,
  Copy,
  Upload,
  Sparkles,
  Radio,
  Bot,
  Flame,
  Crown,
  QrCode,
  ExternalLink,
  Globe,
  ChevronDown,
  ChevronUp,
  AlertCircle,
  CheckCircle2,
  Image as ImageIcon,
  ShieldCheck,
  Calendar,
  Landmark
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  BOOST_PRICES,
  INTERNATIONAL_TRANSFER_PROVIDERS,
  PACK_DEFINITIONS,
  VISAPAY_ACCOUNT_HOLDER,
  VISAPAY_ACCOUNT_PHONE,
  VISAPAY_ADMIN_ID,
  VISAPAY_PLAYSTORE_URL,
  computePackPricing,
  openVisaPayApp,
  submitPaymentRequest
} from '../services/subscriptionService';
import {
  BoostTargetScope,
  SubscriptionPackType
} from '../types';

export interface SubscriptionModalContext {
  initialPack?: SubscriptionPackType;
  initialBoostScope?: BoostTargetScope;
  initialBoostDays?: 1 | 3 | 7 | 30;
  targetProductId?: string;
  targetProductTitle?: string;
  targetVideoId?: string;
  targetVideoTitle?: string;
  contextBanner?: string;
  onCloseActionLabel?: string;
  onSecondaryAction?: () => void;
}

interface SubscriptionModalProps {
  isOpen: boolean;
  onClose: () => void;
  context?: SubscriptionModalContext | null;
  onSubmitted?: (pack: SubscriptionPackType) => void;
}

export const SubscriptionModal: React.FC<SubscriptionModalProps> = ({
  isOpen,
  onClose,
  context,
  onSubmitted
}) => {
  const { currentUser, userProfile, openAuthModal } = useAuth();

  const [selectedPack, setSelectedPack] = useState<SubscriptionPackType>(
    context?.initialPack || 'pro_lifetime'
  );
  const [billingMode, setBillingMode] = useState<'monthly' | 'annual'>('monthly');
  const [boostDays, setBoostDays] = useState<1 | 3 | 7 | 30>(
    context?.initialBoostDays || 30
  );
  const [boostScope, setBoostScope] = useState<BoostTargetScope>(
    context?.initialBoostScope ||
      (context?.targetProductId
        ? 'single_product'
        : context?.targetVideoId
        ? 'single_video'
        : 'whole_account')
  );

  const [copiedId, setCopiedId] = useState(false);
  const [copiedPhone, setCopiedPhone] = useState(false);
  const [qrLoadError, setQrLoadError] = useState(false);
  const [showQrZoom, setShowQrZoom] = useState(false);
  const [visaAppMessage, setVisaAppMessage] = useState<string | null>(null);
  const [paymentChannel, setPaymentChannel] = useState<'visapay' | 'international_transfer'>('visapay');
  const [internationalProvider, setInternationalProvider] = useState<string>(
    INTERNATIONAL_TRANSFER_PROVIDERS[0]
  );

  const [idCardFrontFile, setIdCardFrontFile] = useState<File | null>(null);
  const [idCardFrontPreview, setIdCardFrontPreview] = useState<string | null>(null);
  const [idCardBackFile, setIdCardBackFile] = useState<File | null>(null);
  const [idCardBackPreview, setIdCardBackPreview] = useState<string | null>(null);
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [proofPreview, setProofPreview] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submittedSuccess, setSubmittedSuccess] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setSelectedPack(context?.initialPack || 'pro_lifetime');
      setBillingMode('monthly');
      setBoostDays(context?.initialBoostDays || (context?.initialBoostScope === 'whole_account' ? 30 : 1));
      setBoostScope(
        context?.initialBoostScope ||
          (context?.targetProductId
            ? 'single_product'
            : context?.targetVideoId
            ? 'single_video'
            : 'whole_account')
      );
      setPaymentChannel('visapay');
      setInternationalProvider(INTERNATIONAL_TRANSFER_PROVIDERS[0]);
      setErrorMsg(null);
      setQrLoadError(false);
      setShowQrZoom(false);
      setSubmittedSuccess(false);
      setVisaAppMessage(null);
      setIdCardFrontFile(null);
      setIdCardFrontPreview(null);
      setIdCardBackFile(null);
      setIdCardBackPreview(null);
      setProofFile(null);
      setProofPreview(null);
    }
  }, [isOpen, context]);

  if (!isOpen) return null;

  const activePricing = computePackPricing({
    pack: selectedPack,
    billingMode,
    boostDurationDays: boostDays
  });
  const activeAmount = activePricing.amount;
  const activePackDef = PACK_DEFINITIONS.find((p) => p.id === selectedPack);
  const showAnnualToggle = Boolean(activePackDef?.supportsAnnual);
  const requiresIdCards = selectedPack === 'pro_lifetime';

  const handleCopyText = (val: string, kind: 'id' | 'phone') => {
    try {
      navigator.clipboard.writeText(val);
      if (kind === 'id') {
        setCopiedId(true);
        setTimeout(() => setCopiedId(false), 2000);
      } else {
        setCopiedPhone(true);
        setTimeout(() => setCopiedPhone(false), 2000);
      }
    } catch {
      // ignore clipboard error
    }
  };

  const handleOpenVisaPay = () => {
    const res = openVisaPayApp();
    setVisaAppMessage(res.message);
  };

  const handleFilePick = (
    e: React.ChangeEvent<HTMLInputElement>,
    kind: 'id_front' | 'id_back' | 'proof'
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setErrorMsg('Veuillez choisir une image valide (PNG, JPG, WEBP).');
      return;
    }
    if (file.size > 12 * 1024 * 1024) {
      setErrorMsg('L’image dépasse la limite de 12 Mo.');
      return;
    }
    setErrorMsg(null);
    const preview = URL.createObjectURL(file);
    if (kind === 'id_front') {
      if (idCardFrontPreview && idCardFrontPreview.startsWith('blob:')) {
        URL.revokeObjectURL(idCardFrontPreview);
      }
      setIdCardFrontFile(file);
      setIdCardFrontPreview(preview);
    } else if (kind === 'id_back') {
      if (idCardBackPreview && idCardBackPreview.startsWith('blob:')) {
        URL.revokeObjectURL(idCardBackPreview);
      }
      setIdCardBackFile(file);
      setIdCardBackPreview(preview);
    } else {
      if (proofPreview && proofPreview.startsWith('blob:')) {
        URL.revokeObjectURL(proofPreview);
      }
      setProofFile(file);
      setProofPreview(preview);
    }
  };

  const handleSelectAnnualBoost = () => {
    setBillingMode('annual');
    setBoostScope('whole_account');
    setBoostDays(30);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      openAuthModal('Connecte-toi pour envoyer ta preuve de paiement');
      return;
    }

    if (requiresIdCards) {
      if (!idCardFrontFile) {
        setErrorMsg('Ajoute la photo Recto de ta pièce d’identité (carte d’identité, électeur ou permis).');
        return;
      }
      if (!idCardBackFile) {
        setErrorMsg('Ajoute la photo Verso de ta pièce d’identité.');
        return;
      }
    }

    if (!proofFile) {
      setErrorMsg('Il manque la preuve de paiement');
      return;
    }

    if (selectedPack === 'boost' && boostScope === 'single_product' && !context?.targetProductId) {
      setErrorMsg('Sélectionne d’abord un produit depuis ta boutique ou choisis "Tout mon compte".');
      return;
    }
    if (selectedPack === 'boost' && boostScope === 'single_video' && !context?.targetVideoId) {
      setErrorMsg('Sélectionne d’abord une vidéo ou choisis "Tout mon compte".');
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    try {
      await submitPaymentRequest({
        userId: currentUser.uid,
        userName:
          userProfile?.displayName ||
          currentUser.displayName ||
          currentUser.email?.split('@')[0] ||
          'Membre AUDIS',
        userEmail: currentUser.email || '',
        userPhoto: userProfile?.photoURL || currentUser.photoURL || '',
        userPhone: userProfile?.phone || userProfile?.moneyNumber || '',
        userProfile,
        pack: selectedPack,
        billingMode,
        boostDurationDays: boostDays,
        boostType: boostScope,
        targetProductId: context?.targetProductId,
        targetProductTitle: context?.targetProductTitle,
        targetVideoId: context?.targetVideoId,
        targetVideoTitle: context?.targetVideoTitle,
        paymentChannel,
        internationalProvider:
          paymentChannel === 'international_transfer' ? internationalProvider : undefined,
        proofFile,
        idCardFrontFile: requiresIdCards ? idCardFrontFile : null,
        idCardBackFile: requiresIdCards ? idCardBackFile : null
      });

      setSubmittedSuccess(true);
      onSubmitted?.(selectedPack);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Erreur lors de l’envoi de la preuve de paiement.');
    } finally {
      setSubmitting(false);
    }
  };

  const getPackIcon = (id: SubscriptionPackType) => {
    if (id === 'pro_lifetime') return <ShieldCheck size={16} className="text-amber-400" />;
    if (id === 'live') return <Radio size={16} className="text-rose-400" />;
    if (id === 'boost') return <Flame size={16} className="text-amber-400" />;
    if (id === 'ia') return <Bot size={16} className="text-blue-400" />;
    return <Crown size={16} className="text-yellow-300" />;
  };

  return (
    <div
      className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-black/85 backdrop-blur-md p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl max-h-[92vh] bg-zinc-950 border border-zinc-800 rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden text-zinc-100"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-zinc-800/80 flex items-center justify-between bg-zinc-900/70 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-600 flex items-center justify-center text-white shadow-lg">
              <Sparkles size={18} />
            </div>
            <div>
              <h2 className="text-sm font-black text-white">Statut Pro, Abonnements &amp; Boost</h2>
              <p className="text-[11px] text-zinc-400">
                VisaPay (RDC) ou Transfert Bancaire International
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full bg-zinc-900 border border-zinc-800 text-zinc-400 hover:text-white cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {context?.contextBanner && !submittedSuccess && (
            <div className="p-3.5 rounded-2xl bg-amber-500/15 border border-amber-500/40 text-amber-200 text-xs flex items-start gap-2.5">
              <AlertCircle size={16} className="text-amber-400 shrink-0 mt-0.5" />
              <p className="leading-relaxed font-semibold">{context.contextBanner}</p>
            </div>
          )}

          {submittedSuccess ? (
            <div className="py-8 px-4 text-center space-y-4">
              <div className="w-16 h-16 mx-auto rounded-3xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400">
                <CheckCircle2 size={36} />
              </div>
              <div className="space-y-2">
                <h3 className="text-lg font-black text-white">Preuve envoyée !</h3>
                <p className="text-xs text-zinc-300 leading-relaxed max-w-sm mx-auto">
                  Preuve envoyée ! L&apos;admin va vérifier et activer ton offre dans quelques minutes.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="w-full py-3.5 rounded-2xl bg-white text-zinc-950 font-black text-xs hover:bg-zinc-200 cursor-pointer transition-all"
              >
                {context?.onCloseActionLabel || 'Fermer'}
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {/* 1. Pack selector */}
              <div className="space-y-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 block">
                  1. Choisis ton offre
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {PACK_DEFINITIONS.map((pack) => {
                    const isSelected = selectedPack === pack.id;
                    const displayPrice =
                      billingMode === 'annual' && pack.supportsAnnual && pack.annualPriceLabel
                        ? pack.annualPriceLabel
                        : pack.priceLabel;
                    return (
                      <button
                        key={pack.id}
                        type="button"
                        onClick={() => {
                          setSelectedPack(pack.id);
                          setErrorMsg(null);
                          if (!pack.supportsAnnual) {
                            setBillingMode('monthly');
                          }
                        }}
                        className={`relative p-3.5 rounded-2xl border text-left transition-all cursor-pointer flex flex-col justify-between gap-2 ${
                          pack.id === 'pro_lifetime' ? 'sm:col-span-2' : ''
                        } ${
                          isSelected
                            ? pack.id === 'pro_lifetime'
                              ? 'bg-gradient-to-br from-amber-500/20 via-yellow-950/30 to-zinc-900 border-amber-400 shadow-lg shadow-amber-500/10'
                              : pack.id === 'pack_pro'
                              ? 'bg-gradient-to-br from-purple-500/20 via-indigo-950/60 to-zinc-900 border-purple-400 shadow-lg shadow-purple-500/10'
                              : 'bg-blue-600/15 border-blue-500 shadow-lg shadow-blue-500/10'
                            : 'bg-zinc-900/70 border-zinc-800 hover:border-zinc-700'
                        }`}
                      >
                        {pack.badge && (
                          <span className="inline-block w-fit px-2 py-0.5 rounded-full bg-gradient-to-r from-amber-400 to-orange-500 text-black text-[9px] font-black uppercase tracking-wide">
                            {pack.badge}
                          </span>
                        )}
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2">
                            {getPackIcon(pack.id)}
                            <span className="text-xs font-extrabold text-white">{pack.title}</span>
                          </div>
                          <span className="text-xs font-black text-emerald-400 font-mono shrink-0">
                            {displayPrice}
                          </span>
                        </div>
                        <p className="text-[11px] text-zinc-300">{pack.subtitle}</p>
                        <ul className="space-y-0.5 text-[10px] text-zinc-400">
                          {pack.features.map((f) => (
                            <li key={f} className="flex items-start gap-1">
                              <Check size={11} className="text-emerald-400 shrink-0 mt-0.5" />
                              <span>{f}</span>
                            </li>
                          ))}
                        </ul>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Billing Cycle Toggle (Mensuel vs Annuel 12 mois = 10 mois payés) */}
              {showAnnualToggle && (
                <div className="p-3 rounded-2xl bg-zinc-900/90 border border-zinc-800 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-zinc-300 flex items-center gap-1.5">
                      <Calendar size={13} className="text-emerald-400" />
                      <span>Durée d&apos;abonnement :</span>
                    </span>
                    <span className="text-[10px] font-black text-emerald-300 bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 rounded-full">
                      Annuel : 2 mois offerts !
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setBillingMode('monthly')}
                      className={`py-2.5 px-3 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                        billingMode === 'monthly'
                          ? 'bg-white text-zinc-950 border-white'
                          : 'bg-zinc-950 text-zinc-300 border-zinc-800 hover:border-zinc-700'
                      }`}
                    >
                      {selectedPack === 'boost' ? 'Court terme (1-30j)' : 'Mensuel (1 mois)'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        selectedPack === 'boost'
                          ? handleSelectAnnualBoost()
                          : setBillingMode('annual')
                      }
                      className={`py-2.5 px-3 rounded-xl text-xs font-bold border transition-all cursor-pointer flex flex-col items-center justify-center ${
                        billingMode === 'annual'
                          ? 'bg-gradient-to-r from-emerald-500 to-teal-500 text-black border-emerald-400 font-black'
                          : 'bg-zinc-950 text-zinc-300 border-zinc-800 hover:border-zinc-700'
                      }`}
                    >
                      <span>Annuel • 12 mois</span>
                      <span className="text-[10px] opacity-85">10 mois payés (2 mois offerts)</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Boost sub-options if Boost selected */}
              {selectedPack === 'boost' && (
                <div className="p-3.5 rounded-2xl bg-zinc-900/80 border border-amber-500/30 space-y-3">
                  <div>
                    <span className="text-[11px] font-bold text-amber-300 block mb-1.5">
                      Cible du Boost :
                    </span>
                    <div className="grid grid-cols-3 gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setBillingMode('monthly');
                          setBoostScope('single_product');
                        }}
                        disabled={!context?.targetProductId}
                        className={`py-2 px-2 rounded-xl text-[11px] font-bold border transition-all ${
                          boostScope === 'single_product'
                            ? 'bg-amber-500 text-black border-amber-400 cursor-pointer'
                            : !context?.targetProductId
                            ? 'bg-zinc-950 text-zinc-600 border-zinc-800 cursor-not-allowed'
                            : 'bg-zinc-950 text-zinc-300 border-zinc-800 cursor-pointer'
                        }`}
                      >
                        Ce produit
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setBillingMode('monthly');
                          setBoostScope('single_video');
                        }}
                        disabled={!context?.targetVideoId}
                        className={`py-2 px-2 rounded-xl text-[11px] font-bold border transition-all ${
                          boostScope === 'single_video'
                            ? 'bg-amber-500 text-black border-amber-400 cursor-pointer'
                            : !context?.targetVideoId
                            ? 'bg-zinc-950 text-zinc-600 border-zinc-800 cursor-not-allowed'
                            : 'bg-zinc-950 text-zinc-300 border-zinc-800 cursor-pointer'
                        }`}
                      >
                        Cette vidéo
                      </button>
                      <button
                        type="button"
                        onClick={() => setBoostScope('whole_account')}
                        className={`py-2 px-2 rounded-xl text-[11px] font-bold border transition-all cursor-pointer ${
                          boostScope === 'whole_account'
                            ? 'bg-amber-500 text-black border-amber-400'
                            : 'bg-zinc-950 text-zinc-300 border-zinc-800'
                        }`}
                      >
                        Tout mon compte
                      </button>
                    </div>
                    {boostScope === 'single_product' && context?.targetProductTitle && (
                      <p className="text-[11px] text-zinc-300 mt-1.5">
                        Produit ciblé : <strong className="text-white">{context.targetProductTitle}</strong>
                      </p>
                    )}
                    {boostScope === 'single_video' && context?.targetVideoTitle && (
                      <p className="text-[11px] text-zinc-300 mt-1.5">
                        Vidéo ciblée : <strong className="text-white">{context.targetVideoTitle}</strong>
                      </p>
                    )}
                    {boostScope === 'whole_account' && (
                      <p className="text-[11px] text-zinc-400 mt-1.5">
                        Booste tous tes produits et vidéos actuels et futurs jusqu&apos;à la fin de la période.
                      </p>
                    )}
                  </div>

                  {billingMode === 'monthly' ? (
                    <div>
                      <span className="text-[11px] font-bold text-amber-300 block mb-1.5">
                        Durée du Boost :
                      </span>
                      <div className="grid grid-cols-4 gap-1.5">
                        {([1, 3, 7, 30] as const).map((d) => (
                          <button
                            key={d}
                            type="button"
                            onClick={() => setBoostDays(d)}
                            className={`py-2 px-2 rounded-xl border text-center cursor-pointer transition-all ${
                              boostDays === d
                                ? 'bg-amber-500 text-black border-amber-400 font-black'
                                : 'bg-zinc-950 text-zinc-300 border-zinc-800 hover:border-zinc-700'
                            }`}
                          >
                            <span className="block text-[11px] font-bold">
                              {d === 1 ? '1 jour' : `${d} jours`}
                            </span>
                            <span className="block text-xs font-mono font-black">
                              {BOOST_PRICES[d]}$
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="p-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-xs text-emerald-200 font-semibold">
                      Boost Annuel Compte Complet : <strong>365 jours</strong> pour <strong>150$</strong> (10 mois payés, 2 mois offerts).
                    </div>
                  )}
                </div>
              )}

              {/* 2. Payment Channel Switcher (RDC VisaPay vs Hors RDC Transfert Bancaire) */}
              <div className="p-4 rounded-2xl bg-gradient-to-br from-blue-950/40 via-zinc-900 to-zinc-900 border border-blue-500/30 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-black text-white uppercase tracking-wider flex items-center gap-1.5">
                    <QrCode size={15} className="text-blue-400" />
                    <span>2. Payer {activeAmount}$ USD</span>
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-xs font-mono font-black">
                    {activeAmount} $ USD
                  </span>
                </div>

                {/* Channel Tabs: RDC VisaPay vs International */}
                <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-zinc-950 border border-zinc-800">
                  <button
                    type="button"
                    onClick={() => setPaymentChannel('visapay')}
                    className={`py-2 px-2.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                      paymentChannel === 'visapay'
                        ? 'bg-blue-600 text-white shadow'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    <QrCode size={13} />
                    <span>VisaPay (en RDC)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentChannel('international_transfer')}
                    className={`py-2 px-2.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                      paymentChannel === 'international_transfer'
                        ? 'bg-indigo-600 text-white shadow'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    <Globe size={13} />
                    <span>Hors RDC (Étranger)</span>
                  </button>
                </div>

                {paymentChannel === 'visapay' ? (
                  <>
                    {/* Admin VisaPay ID + Copy */}
                    <div className="p-3 rounded-xl bg-zinc-950/80 border border-zinc-800 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <span className="text-[10px] uppercase font-bold text-zinc-400 block">
                          ID VisaPay Officiel Access Bank RDC
                        </span>
                        <span className="text-xs font-mono font-black text-blue-300 break-all">
                          {VISAPAY_ADMIN_ID}
                        </span>
                        <span className="text-[10px] text-zinc-400 block mt-0.5">
                          Titulaire : {VISAPAY_ACCOUNT_HOLDER}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCopyText(VISAPAY_ADMIN_ID, 'id')}
                        className="shrink-0 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                      >
                        {copiedId ? <Check size={12} /> : <Copy size={12} />}
                        <span>{copiedId ? 'Copié !' : 'Copier'}</span>
                      </button>
                    </div>

                    {/* VisaPay QR Code Display */}
                    <div className="flex flex-col sm:flex-row items-center gap-3 p-3 rounded-xl bg-zinc-950/70 border border-zinc-800">
                      {!qrLoadError ? (
                        <button
                          type="button"
                          onClick={() => setShowQrZoom(true)}
                          className="w-32 h-44 rounded-xl bg-white p-1 shrink-0 flex flex-col items-center justify-center overflow-hidden relative group cursor-pointer border border-white/20 shadow-md"
                          title="Cliquer pour agrandir le QR Code VisaPay"
                        >
                          <img
                            src="/assets/aistudio/IMG-20261118-WA0038_b5acf7ca.jpg"
                            alt="QR Code VisaPay AUDIS"
                            onError={() => setQrLoadError(true)}
                            className="w-full h-full object-contain"
                          />
                          <span className="absolute bottom-1 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-full bg-zinc-950/85 text-[9px] font-bold text-white whitespace-nowrap shadow">
                            Agrandir QR
                          </span>
                        </button>
                      ) : (
                        <div className="w-28 h-28 rounded-xl bg-zinc-900 border border-dashed border-blue-500/40 shrink-0 flex flex-col items-center justify-center p-2 text-center">
                          <QrCode size={30} className="text-blue-400 mb-1" />
                          <span className="text-[9px] font-bold text-zinc-300 leading-tight">
                            Scanner dans VisaPay ou copier l&apos;ID
                          </span>
                        </div>
                      )}

                      <div className="flex-1 space-y-2 text-center sm:text-left">
                        <p className="text-[11px] text-zinc-300 leading-relaxed">
                          Scanne le QR Code dans <strong>VisaPay</strong> ou colle l&apos;ID{' '}
                          <strong className="text-blue-300 font-mono">{VISAPAY_ADMIN_ID}</strong> pour envoyer{' '}
                          <strong className="text-emerald-400">{activeAmount}$</strong>.
                        </p>
                        <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                          <button
                            type="button"
                            onClick={handleOpenVisaPay}
                            className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white text-xs font-extrabold flex items-center gap-1.5 shadow-md cursor-pointer"
                          >
                            <ExternalLink size={13} />
                            <span>Ouvrir VisaPay</span>
                          </button>
                          <a
                            href={VISAPAY_PLAYSTORE_URL}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-3 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-[11px] font-bold"
                          >
                            Google Play
                          </a>
                        </div>
                        {visaAppMessage && (
                          <p className="text-[10px] text-amber-300 font-semibold">{visaAppMessage}</p>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setPaymentChannel('international_transfer')}
                      className="w-full px-3 py-2 rounded-xl bg-zinc-950/60 border border-zinc-800 flex items-center justify-between text-left text-[11px] font-bold text-blue-300 hover:bg-zinc-900/60 cursor-pointer"
                    >
                      <span className="flex items-center gap-1.5">
                        <Globe size={13} />
                        <span>Tu n&apos;es pas en RDC ? Voir le transfert bancaire international</span>
                      </span>
                      <ChevronDown size={14} />
                    </button>
                  </>
                ) : (
                  /* INTERNATIONAL BANK-TO-BANK TRANSFER GUIDE */
                  <div className="space-y-3">
                    <div className="p-3 rounded-xl bg-amber-500/15 border border-amber-500/40 text-[11px] text-amber-200 flex items-start gap-2">
                      <AlertCircle size={15} className="text-amber-400 shrink-0 mt-0.5" />
                      <p className="leading-relaxed">
                        <strong>VisaPay ne fonctionne pas à l&apos;international.</strong>{' '}
                        Depuis l&apos;étranger, effectue un transfert bancaire légal vers le compte Access Bank RDC ci-dessous via un opérateur agréé.
                      </p>
                    </div>

                    <div className="space-y-1.5">
                      <span className="text-[10px] font-bold uppercase text-zinc-400 block">
                        Choisis ton service de transfert légal :
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {INTERNATIONAL_TRANSFER_PROVIDERS.map((provider) => (
                          <button
                            key={provider}
                            type="button"
                            onClick={() => setInternationalProvider(provider)}
                            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-all cursor-pointer ${
                              internationalProvider === provider
                                ? 'bg-indigo-600 text-white border-indigo-400'
                                : 'bg-zinc-950 text-zinc-300 border-zinc-800 hover:border-zinc-700'
                            }`}
                          >
                            {provider}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="p-3 rounded-xl bg-zinc-950/85 border border-zinc-800 space-y-2 text-[11px]">
                      <div className="flex items-center gap-1.5 text-indigo-300 font-black uppercase text-[10px]">
                        <Landmark size={13} />
                        <span>Coordonnées bancaires du bénéficiaire (RDC)</span>
                      </div>
                      <div className="space-y-1 text-zinc-300">
                        <p>
                          Banque : <strong className="text-white">Access Bank RDC</strong>
                        </p>
                        <p>
                          Bénéficiaire : <strong className="text-white">{VISAPAY_ACCOUNT_HOLDER}</strong>
                        </p>
                        <div className="flex items-center justify-between gap-2 pt-0.5">
                          <span className="truncate">
                            Compte / ID : <strong className="font-mono text-blue-300">{VISAPAY_ADMIN_ID}</strong>
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopyText(VISAPAY_ADMIN_ID, 'id')}
                            className="shrink-0 px-2 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-white text-[10px] font-bold cursor-pointer"
                          >
                            {copiedId ? 'Copié' : 'Copier'}
                          </button>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span>
                            Téléphone bénéficiaire : <strong className="font-mono text-emerald-300">{VISAPAY_ACCOUNT_PHONE}</strong>
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopyText(VISAPAY_ACCOUNT_PHONE, 'phone')}
                            className="shrink-0 px-2 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-white text-[10px] font-bold cursor-pointer"
                          >
                            {copiedPhone ? 'Copié' : 'Copier'}
                          </button>
                        </div>
                        <p>
                          Montant exact à envoyer : <strong className="text-emerald-400">{activeAmount} $ USD</strong>
                        </p>
                      </div>
                      <ol className="list-decimal list-inside space-y-1 text-[10px] text-zinc-400 pt-1 border-t border-zinc-800">
                        <li>Ouvre <strong>{internationalProvider}</strong> (agence ou application mobile).</li>
                        <li>Sélectionne Pays de réception : <strong>RD Congo (RDC)</strong> • Mode : <strong>Compte bancaire / Access Bank RDC</strong> ou retrait Mobile Money / Agence au nom de <strong>{VISAPAY_ACCOUNT_HOLDER}</strong>.</li>
                        <li>Envoie <strong>{activeAmount} $ USD</strong> puis téléverse le reçu ou bordereau ci-dessous.</li>
                      </ol>
                    </div>

                    <button
                      type="button"
                      onClick={() => setPaymentChannel('visapay')}
                      className="w-full px-3 py-2 rounded-xl bg-zinc-950/60 border border-zinc-800 flex items-center justify-between text-left text-[11px] font-bold text-zinc-300 hover:bg-zinc-900/60 cursor-pointer"
                    >
                      <span>Revenir au paiement local VisaPay (RDC)</span>
                      <ChevronUp size={14} />
                    </button>
                  </div>
                )}
              </div>

              {/* 3. Required Upload(s) */}
              <div className="space-y-3">
                <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 block">
                  3. {requiresIdCards ? 'Vérification d’identité Pro & Preuve de paiement' : 'Envoie ta preuve de paiement'}
                </span>

                {/* MANDATORY 2 ID CARD PHOTOS (RECTO + VERSO) ONLY FOR PRO LIFETIME */}
                {requiresIdCards && (
                  <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/30 space-y-2.5">
                    <div>
                      <span className="text-xs font-bold text-white flex items-center gap-1.5">
                        <ShieldCheck size={14} className="text-amber-400" />
                        <span>1) Pièce d&apos;identité officielle (Recto &amp; Verso) *</span>
                      </span>
                      <p className="text-[10px] text-amber-200/90 mt-0.5">
                        Carte d&apos;identité, carte d&apos;électeur ou permis de conduire valide obligatoire pour le badge Pro à vie.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {/* Recto */}
                      {idCardFrontPreview ? (
                        <div className="relative rounded-xl overflow-hidden border border-zinc-700 bg-black h-32">
                          <img
                            src={idCardFrontPreview}
                            alt="Pièce d'identité Recto"
                            className="w-full h-full object-contain"
                          />
                          <span className="absolute top-1.5 left-1.5 px-2 py-0.5 rounded bg-black/75 text-[10px] font-bold text-amber-300">
                            Recto
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setIdCardFrontFile(null);
                              setIdCardFrontPreview(null);
                            }}
                            className="absolute top-1.5 right-1.5 px-2 py-0.5 rounded-lg bg-black/80 text-rose-400 text-[10px] font-bold cursor-pointer"
                          >
                            Changer
                          </button>
                        </div>
                      ) : (
                        <label className="flex flex-col items-center justify-center p-3.5 border-2 border-dashed border-zinc-700 hover:border-amber-400 rounded-xl bg-zinc-950/70 cursor-pointer text-center h-32">
                          <ImageIcon size={20} className="text-amber-400 mb-1" />
                          <span className="text-xs font-bold text-zinc-200">Photo Recto *</span>
                          <span className="text-[10px] text-zinc-500">Face avant de la carte</span>
                          <input
                            type="file"
                            accept="image/*"
                            onChange={(e) => handleFilePick(e, 'id_front')}
                            className="hidden"
                          />
                        </label>
                      )}

                      {/* Verso */}
                      {idCardBackPreview ? (
                        <div className="relative rounded-xl overflow-hidden border border-zinc-700 bg-black h-32">
                          <img
                            src={idCardBackPreview}
                            alt="Pièce d'identité Verso"
                            className="w-full h-full object-contain"
                          />
                          <span className="absolute top-1.5 left-1.5 px-2 py-0.5 rounded bg-black/75 text-[10px] font-bold text-amber-300">
                            Verso
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setIdCardBackFile(null);
                              setIdCardBackPreview(null);
                            }}
                            className="absolute top-1.5 right-1.5 px-2 py-0.5 rounded-lg bg-black/80 text-rose-400 text-[10px] font-bold cursor-pointer"
                          >
                            Changer
                          </button>
                        </div>
                      ) : (
                        <label className="flex flex-col items-center justify-center p-3.5 border-2 border-dashed border-zinc-700 hover:border-amber-400 rounded-xl bg-zinc-950/70 cursor-pointer text-center h-32">
                          <ImageIcon size={20} className="text-amber-400 mb-1" />
                          <span className="text-xs font-bold text-zinc-200">Photo Verso *</span>
                          <span className="text-[10px] text-zinc-500">Face arrière de la carte</span>
                          <input
                            type="file"
                            accept="image/*"
                            onChange={(e) => handleFilePick(e, 'id_back')}
                            className="hidden"
                          />
                        </label>
                      )}
                    </div>
                  </div>
                )}

                <div className="p-3 rounded-2xl bg-zinc-900/80 border border-zinc-800 space-y-2">
                  <label className="text-xs font-bold text-white flex items-center gap-1.5">
                    <Upload size={14} className="text-emerald-400" />
                    <span>
                      {requiresIdCards
                        ? '2) Envoyer la preuve de paiement *'
                        : 'Envoyer la preuve de paiement *'}
                    </span>
                  </label>
                  {proofPreview ? (
                    <div className="relative rounded-xl overflow-hidden border border-zinc-700 bg-black max-h-40">
                      <img
                        src={proofPreview}
                        alt="Preuve de paiement"
                        className="w-full max-h-40 object-contain"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setProofFile(null);
                          setProofPreview(null);
                        }}
                        className="absolute top-2 right-2 px-2.5 py-1 rounded-lg bg-black/80 text-rose-400 text-[11px] font-bold cursor-pointer"
                      >
                        Changer
                      </button>
                    </div>
                  ) : (
                    <label className="flex flex-col items-center justify-center p-4 border-2 border-dashed border-zinc-700 hover:border-blue-500 rounded-xl bg-zinc-950/70 cursor-pointer text-center">
                      <ImageIcon size={22} className="text-zinc-400 mb-1" />
                      <span className="text-xs font-bold text-zinc-200">
                        {paymentChannel === 'international_transfer'
                          ? `Reçu du transfert (${internationalProvider})`
                          : 'Envoyer la preuve de paiement'}
                      </span>
                      <span className="text-[10px] text-zinc-500">
                        {paymentChannel === 'international_transfer'
                          ? 'Photo ou capture du bordereau de transfert bancaire (PNG, JPG)'
                          : 'Capture d’écran de la transaction VisaPay (PNG, JPG)'}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => handleFilePick(e, 'proof')}
                        className="hidden"
                      />
                    </label>
                  )}
                </div>
              </div>

              {errorMsg && (
                <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-300 text-xs font-semibold flex items-center gap-2">
                  <AlertCircle size={15} className="shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <div className="flex items-center gap-2 pt-1">
                {context?.onCloseActionLabel && (
                  <button
                    type="button"
                    onClick={() => {
                      context.onSecondaryAction?.();
                      onClose();
                    }}
                    className="px-4 py-3.5 rounded-2xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 text-xs font-bold cursor-pointer"
                  >
                    {context.onCloseActionLabel}
                  </button>
                )}
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 py-3.5 px-4 rounded-2xl bg-gradient-to-r from-blue-600 via-indigo-600 to-emerald-600 hover:from-blue-500 hover:to-emerald-500 disabled:opacity-50 text-white font-black text-xs shadow-xl cursor-pointer flex items-center justify-center gap-2"
                >
                  {submitting ? (
                    <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  ) : (
                    <Upload size={15} />
                  )}
                  <span>
                    {submitting
                      ? 'Envoi de la preuve...'
                      : paymentChannel === 'international_transfer'
                      ? `Envoyer reçu ${internationalProvider} (${activeAmount}$)`
                      : `Envoyer ma preuve VisaPay (${activeAmount}$)`}
                  </span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>

      {showQrZoom && (
        <div
          onClick={() => setShowQrZoom(false)}
          className="fixed inset-0 z-[100] bg-black/90 backdrop-blur-sm flex flex-col items-center justify-center p-4"
        >
          <button
            type="button"
            onClick={() => setShowQrZoom(false)}
            className="mb-3 px-4 py-1.5 rounded-full bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <X size={14} />
            <span>Fermer le QR Code</span>
          </button>
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-xs w-full rounded-2xl overflow-hidden bg-white shadow-2xl"
          >
            <img
              src="/assets/aistudio/IMG-20261118-WA0038_b5acf7ca.jpg"
              alt="QR Code VisaPay Gedeon Byamungu Kashhiha"
              className="w-full h-auto object-contain"
            />
          </div>
        </div>
      )}
    </div>
  );
};

export default SubscriptionModal;

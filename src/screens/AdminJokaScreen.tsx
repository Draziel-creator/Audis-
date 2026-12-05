import React, { useState, useEffect } from 'react';
import {
  ArrowLeft,
  ShieldCheck,
  Check,
  X,
  Eye,
  Smartphone,
  Sparkles,
  AlertCircle,
  Award,
  CreditCard,
  Clock,
  Flame,
  Bot,
  Radio,
  Crown,
  Music2,
  Trash2,
  Play,
  Pause
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  db,
  collection,
  query,
  where,
  onSnapshot,
  doc,
  updateDoc,
  getDoc,
  getDocs,
  serverTimestamp,
  handleFirestoreError,
  OperationType
} from '../firebase/firebase';
import { PaymentRequestItem, ProProofItem, ArtistMusicItem } from '../types';
import {
  ADMIN_EMAIL,
  adminValidatePaymentRequest,
  adminRejectPaymentRequest
} from '../services/subscriptionService';
import {
  subscribeGomaArtistMusics,
  deleteArtistMusic,
  formatMusicDuration
} from '../services/musicService';

interface AdminJokaScreenProps {
  onBack: () => void;
}

const PACK_BADGES: Record<string, { label: string; color: string }> = {
  pro_lifetime: { label: 'Pro à vie (10$ + 1 mois Boost)', color: 'bg-amber-500/20 text-amber-300 border-amber-400/40' },
  live: { label: 'Live Pro', color: 'bg-rose-500/15 text-rose-300 border-rose-500/30' },
  boost: { label: 'Boost Visibilité', color: 'bg-amber-500/15 text-amber-300 border-amber-500/30' },
  ia: { label: 'Assistant IA', color: 'bg-blue-500/15 text-blue-300 border-blue-500/30' },
  pack_pro: { label: 'Pack Pro Vendeur', color: 'bg-purple-500/15 text-purple-300 border-purple-500/30' }
};

function formatRequestDateTime(ts: any): string {
  if (!ts) return 'Date inconnue';
  try {
    const ms = ts.toMillis
      ? ts.toMillis()
      : ts.seconds
      ? ts.seconds * 1000
      : typeof ts === 'number'
      ? ts
      : Date.parse(String(ts));
    if (!ms || isNaN(ms)) return 'Date récente';
    return new Date(ms).toLocaleString('fr-FR', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch {
    return 'Date récente';
  }
}

export const AdminJokaScreen: React.FC<AdminJokaScreenProps> = ({ onBack }) => {
  const { currentUser } = useAuth();

  // Strict Protection: ONLY jokajoko141@gmail.com
  if (currentUser?.email !== ADMIN_EMAIL) {
    return (
      <div className="min-h-screen bg-zinc-950 text-white flex flex-col items-center justify-center p-6 text-center">
        <div className="w-14 h-14 rounded-2xl bg-rose-500/20 text-rose-400 flex items-center justify-center mb-4">
          <AlertCircle size={28} />
        </div>
        <h1 className="text-lg font-bold text-white mb-1">Accès Restreint</h1>
        <p className="text-xs text-zinc-400 max-w-sm mb-4">
          Cette interface de validation est exclusivement réservée à l&apos;administrateur principal AUDIS.
        </p>
        <button
          type="button"
          onClick={onBack}
          className="px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold text-white cursor-pointer"
        >
          Retour à l&apos;accueil
        </button>
      </div>
    );
  }

  const [section, setSection] = useState<'visapay' | 'legacy' | 'musics'>('visapay');
  const [statusFilter, setStatusFilter] = useState<'en_attente' | 'validé' | 'refusé' | 'toutes'>('en_attente');
  const [gomaMusics, setGomaMusics] = useState<ArtistMusicItem[]>([]);
  const [playingAdminMusicId, setPlayingAdminMusicId] = useState<string | null>(null);
  const adminMusicAudioRef = React.useRef<HTMLAudioElement | null>(null);

  const [visaRequests, setVisaRequests] = useState<PaymentRequestItem[]>([]);
  const [loadingVisa, setLoadingVisa] = useState(true);

  const [legacyTab, setLegacyTab] = useState<'activation_3mois' | 'renouvellement_mensuel' | 'assistant_ia'>('activation_3mois');
  const [legacyProofs, setLegacyProofs] = useState<ProProofItem[]>([]);
  const [loadingLegacy, setLoadingLegacy] = useState(false);

  const [previewImage, setPreviewImage] = useState<{ url: string; title: string } | null>(null);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // In-app rejection modal state (replaces window.confirm/prompt blocked in iframes)
  const [rejectTarget, setRejectTarget] = useState<PaymentRequestItem | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [legacyRejectTarget, setLegacyRejectTarget] = useState<ProProofItem | null>(null);

  // Subscribe to VisaPay payment_requests in real-time
  useEffect(() => {
    setLoadingVisa(true);
    const unsubscribe = onSnapshot(
      collection(db, 'payment_requests'),
      (snapshot) => {
        const items: PaymentRequestItem[] = [];
        snapshot.forEach((d) => {
          items.push({ id: d.id, ...(d.data() as Omit<PaymentRequestItem, 'id'>) });
        });
        items.sort((a, b) => {
          const tA = a.createdAt?.toMillis ? a.createdAt.toMillis() : 0;
          const tB = b.createdAt?.toMillis ? b.createdAt.toMillis() : 0;
          return tB - tA;
        });
        setVisaRequests(items);
        setLoadingVisa(false);
      },
      (err) => {
        console.error('Error fetching VisaPay requests:', err);
        handleFirestoreError(err, OperationType.LIST, 'payment_requests');
        setLoadingVisa(false);
      }
    );

    return () => unsubscribe();
  }, []);

  // Load legacy pro_proofs only when secondary tab opened
  useEffect(() => {
    if (section !== 'legacy') return;
    setLoadingLegacy(true);
    const q = query(collection(db, 'pro_proofs'), where('status', '==', 'pending'));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const items: ProProofItem[] = [];
        snapshot.forEach((d) => items.push({ id: d.id, ...d.data() } as ProProofItem));
        items.sort((a, b) => {
          const tA = a.createdAt?.toMillis ? a.createdAt.toMillis() : 0;
          const tB = b.createdAt?.toMillis ? b.createdAt.toMillis() : 0;
          return tB - tA;
        });
        setLegacyProofs(items);
        setLoadingLegacy(false);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'pro_proofs');
        setLoadingLegacy(false);
      }
    );
    return () => unsubscribe();
  }, [section]);

  // Real-time subscription to Musiques de Goma for Admin moderation
  useEffect(() => {
    const unsub = subscribeGomaArtistMusics(setGomaMusics);
    return () => {
      unsub();
      if (adminMusicAudioRef.current) {
        adminMusicAudioRef.current.pause();
      }
    };
  }, []);

  const handleToggleAdminMusicPlay = (music: ArtistMusicItem) => {
    if (!adminMusicAudioRef.current) {
      adminMusicAudioRef.current = new Audio();
      adminMusicAudioRef.current.onended = () => setPlayingAdminMusicId(null);
    }
    const audio = adminMusicAudioRef.current;
    if (playingAdminMusicId === music.id) {
      audio.pause();
      setPlayingAdminMusicId(null);
      return;
    }
    audio.src = music.audioUrl;
    audio.play().catch(() => {});
    setPlayingAdminMusicId(music.id);
  };

  const handleAdminDeleteMusic = async (music: ArtistMusicItem) => {
    setActionLoadingId(music.id);
    setActionMessage(null);
    try {
      if (playingAdminMusicId === music.id && adminMusicAudioRef.current) {
        adminMusicAudioRef.current.pause();
        setPlayingAdminMusicId(null);
      }
      await deleteArtistMusic(music, currentUser.uid);
      setActionMessage({
        type: 'success',
        text: `Musique "${music.title}" (${music.artistName}) supprimée.`
      });
    } catch (err: any) {
      setActionMessage({
        type: 'error',
        text: err?.message || 'Impossible de supprimer cette musique.'
      });
    } finally {
      setActionLoadingId(null);
    }
  };

  const pendingVisaCount = visaRequests.filter((r) => r.status === 'en_attente').length;
  const filteredVisa =
    statusFilter === 'toutes'
      ? visaRequests
      : visaRequests.filter((r) => r.status === statusFilter);

  const handleValidateVisa = async (req: PaymentRequestItem) => {
    setActionLoadingId(req.id);
    setActionMessage(null);
    try {
      await adminValidatePaymentRequest(req, currentUser.email || ADMIN_EMAIL);
      setActionMessage({
        type: 'success',
        text: `Paiement VisaPay (${req.amount}$) validé et activé pour ${req.userName || req.userId} !`
      });
    } catch (err: any) {
      setActionMessage({
        type: 'error',
        text: err?.message || 'Erreur lors de la validation VisaPay.'
      });
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleConfirmRejectVisa = async () => {
    if (!rejectTarget) return;
    setActionLoadingId(rejectTarget.id);
    setActionMessage(null);
    try {
      await adminRejectPaymentRequest(
        rejectTarget,
        rejectReason.trim() || 'Preuve non conforme ou transaction VisaPay introuvable.',
        currentUser.email || ADMIN_EMAIL
      );
      setActionMessage({
        type: 'success',
        text: `Demande refusée pour ${rejectTarget.userName || rejectTarget.userId}.`
      });
      setRejectTarget(null);
      setRejectReason('');
    } catch (err: any) {
      setActionMessage({
        type: 'error',
        text: err?.message || 'Erreur lors du refus.'
      });
    } finally {
      setActionLoadingId(null);
    }
  };

  // Legacy handlers
  const activationList = legacyProofs.filter((p) => p.type === 'activation_3mois');
  const renewalList = legacyProofs.filter((p) => p.type === 'renouvellement_mensuel');
  const aiList = legacyProofs.filter((p) => p.type === 'assistant_ia');
  const currentLegacyList =
    legacyTab === 'activation_3mois'
      ? activationList
      : legacyTab === 'renouvellement_mensuel'
      ? renewalList
      : aiList;

  const handleValidateLegacy = async (proof: ProProofItem) => {
    setActionLoadingId(proof.id);
    setActionMessage(null);
    try {
      const nowMs = Date.now();
      await updateDoc(doc(db, 'pro_proofs', proof.id), {
        status: 'approved',
        approvedAt: serverTimestamp()
      });

      if (legacyTab === 'assistant_ia') {
        await updateDoc(doc(db, 'users', proof.userId), {
          isAiAssistantActive: true,
          aiAssistantExpiresAt: nowMs + 30 * 24 * 60 * 60 * 1000
        });
      } else if (legacyTab === 'activation_3mois') {
        await updateDoc(doc(db, 'users', proof.userId), {
          isPro: true,
          proType: 'initial_3mois',
          proStartAt: serverTimestamp(),
          proExpiresAt: nowMs + 90 * 24 * 60 * 60 * 1000,
          badge: 'PRO',
          isVerified: true,
          isBoosted: true
        });
        const servicesSnap = await getDocs(
          query(collection(db, 'services'), where('ownerId', '==', proof.userId))
        );
        await Promise.all(
          servicesSnap.docs.map((d) => updateDoc(d.ref, { isBoosted: true, ownerIsPremium: true }))
        );
      } else {
        const userSnap = await getDoc(doc(db, 'users', proof.userId));
        const userData = userSnap.data();
        let currentExp = nowMs;
        if (userData?.proExpiresAt) {
          currentExp =
            typeof userData.proExpiresAt === 'number'
              ? userData.proExpiresAt
              : userData.proExpiresAt.toMillis?.() || nowMs;
        }
        const baseMs = currentExp > nowMs ? currentExp : nowMs;
        await updateDoc(doc(db, 'users', proof.userId), {
          proExpiresAt: baseMs + 30 * 24 * 60 * 60 * 1000,
          isPro: true,
          isBoosted: true,
          isVerified: true,
          badge: 'PRO'
        });
      }

      setActionMessage({
        type: 'success',
        text: `Preuve validée pour ${proof.accountName || proof.userId}.`
      });
    } catch (err: any) {
      setActionMessage({ type: 'error', text: err?.message || 'Erreur validation.' });
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleConfirmLegacyReject = async () => {
    if (!legacyRejectTarget) return;
    setActionLoadingId(legacyRejectTarget.id);
    try {
      await updateDoc(doc(db, 'pro_proofs', legacyRejectTarget.id), {
        status: 'rejected',
        rejectedAt: serverTimestamp()
      });
      setActionMessage({
        type: 'success',
        text: `Ancienne preuve rejetée pour ${legacyRejectTarget.accountName || legacyRejectTarget.userId}.`
      });
      setLegacyRejectTarget(null);
    } catch (err: any) {
      setActionMessage({ type: 'error', text: err?.message || 'Erreur rejet.' });
    } finally {
      setActionLoadingId(null);
    }
  };

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col pb-24">
      <header
        className="sticky top-0 z-30 bg-zinc-950/90 backdrop-blur-md border-b border-zinc-800/80 px-4 pb-3 flex items-center justify-between"
        style={{ paddingTop: 'max(var(--safe-top, 0px), 12px)' }}
      >
        <button
          type="button"
          onClick={onBack}
          className="p-2 rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-300 hover:text-white transition-colors cursor-pointer flex items-center gap-1.5 text-xs font-semibold"
        >
          <ArrowLeft size={16} />
          <span>Quitter Admin</span>
        </button>
        <span className="text-xs font-bold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
          <Award size={14} />
          <span>AUDIS Admin VisaPay</span>
        </span>
        <div className="w-16" />
      </header>

      <main className="max-w-4xl mx-auto w-full p-4 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 border-b border-zinc-800 pb-4">
          <div>
            <h1 className="text-xl sm:text-2xl font-black text-white tracking-tight flex items-center gap-2">
              <span>Validations Abonnements &amp; Boosts</span>
              <ShieldCheck size={22} className="text-blue-400" />
            </h1>
            <p className="text-xs text-zinc-400 mt-0.5">
              Connecté en tant que <strong className="text-emerald-400">{currentUser.email}</strong>
            </p>
          </div>
          <span className="px-3 py-1 rounded-full text-xs font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30">
            {pendingVisaCount} demande(s) VisaPay en attente
          </span>
        </div>

        {actionMessage && (
          <div
            className={`p-3.5 rounded-2xl text-xs font-semibold flex items-center gap-2 ${
              actionMessage.type === 'success'
                ? 'bg-emerald-500/15 border border-emerald-500/30 text-emerald-300'
                : 'bg-rose-500/15 border border-rose-500/30 text-rose-300'
            }`}
          >
            {actionMessage.type === 'success' ? <Check size={16} /> : <AlertCircle size={16} />}
            <span>{actionMessage.text}</span>
          </div>
        )}

        {/* Section Switcher: Demandes VisaPay vs Anciennes Preuves vs Musiques approuvées */}
        <div className="grid grid-cols-3 gap-2 p-1 bg-zinc-900 rounded-2xl border border-zinc-800">
          <button
            type="button"
            onClick={() => setSection('visapay')}
            className={`py-2.5 px-3 rounded-xl text-xs font-black flex items-center justify-center gap-2 cursor-pointer transition-all ${
              section === 'visapay'
                ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <CreditCard size={15} />
            <span className="truncate">Demandes VisaPay</span>
            {pendingVisaCount > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-amber-400 text-black text-[10px] font-black">
                {pendingVisaCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setSection('legacy')}
            className={`py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-all ${
              section === 'legacy'
                ? 'bg-zinc-800 text-white shadow'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Sparkles size={14} />
            <span className="truncate">Anciennes Preuves</span>
          </button>

          <button
            type="button"
            onClick={() => setSection('musics')}
            className={`py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-all ${
              section === 'musics'
                ? 'bg-purple-600 text-white shadow'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Music2 size={14} />
            <span className="truncate">Musiques ({gomaMusics.length})</span>
          </button>
        </div>

        {/* ============================================================
            SECTION 1 : DEMANDES VISAPAY (TEMPS RÉEL)
           ============================================================ */}
        {section === 'visapay' && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2">
              {(
                [
                  { id: 'en_attente', label: 'En attente' },
                  { id: 'validé', label: 'Validées' },
                  { id: 'refusé', label: 'Refusées' },
                  { id: 'toutes', label: 'Toutes' }
                ] as const
              ).map((pill) => (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setStatusFilter(pill.id)}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-bold border transition-all cursor-pointer ${
                    statusFilter === pill.id
                      ? 'bg-white text-zinc-950 border-white'
                      : 'bg-zinc-900 text-zinc-400 border-zinc-800 hover:text-white'
                  }`}
                >
                  {pill.label}
                </button>
              ))}
            </div>

            {loadingVisa ? (
              <div className="p-12 text-center text-xs text-zinc-500">
                Chargement des demandes VisaPay...
              </div>
            ) : filteredVisa.length === 0 ? (
              <div className="p-10 rounded-3xl bg-zinc-900/60 border border-zinc-800 text-center space-y-2">
                <Check size={32} className="mx-auto text-emerald-400" />
                <h3 className="text-sm font-bold text-white">Aucune demande dans ce filtre</h3>
                <p className="text-xs text-zinc-500">
                  Les nouvelles demandes VisaPay apparaîtront ici en temps réel.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filteredVisa.map((req) => {
                  const packBadge = PACK_BADGES[req.pack] || {
                    label: req.pack,
                    color: 'bg-zinc-800 text-zinc-200 border-zinc-700'
                  };
                  return (
                    <div
                      key={req.id}
                      className="p-4 rounded-3xl bg-zinc-900/90 border border-zinc-800 shadow-xl space-y-3.5 flex flex-col justify-between"
                    >
                      <div className="space-y-3">
                        {/* User Header */}
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            {req.userPhoto ? (
                              <img
                                src={req.userPhoto}
                                alt={req.userName}
                                className="w-10 h-10 rounded-xl object-cover bg-zinc-800 shrink-0"
                              />
                            ) : (
                              <div className="w-10 h-10 rounded-xl bg-blue-500/20 text-blue-400 flex items-center justify-center font-black text-sm shrink-0">
                                {req.userName ? req.userName.charAt(0).toUpperCase() : 'U'}
                              </div>
                            )}
                            <div className="min-w-0">
                              <h4 className="text-xs font-black text-white truncate">
                                {req.userName || 'Utilisateur AUDIS'}
                              </h4>
                              <span className="text-[10px] text-zinc-400 font-mono block truncate">
                                ID: {req.userId}
                              </span>
                              {req.userPhone && (
                                <span className="text-[10px] text-zinc-400 flex items-center gap-1">
                                  <Smartphone size={10} />
                                  {req.userPhone}
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="text-right shrink-0">
                            <span className="text-base font-black text-emerald-400 font-mono block">
                              {req.amount}$
                            </span>
                            <span
                              className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full border ${
                                req.status === 'validé'
                                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                  : req.status === 'refusé'
                                  ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                                  : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                              }`}
                            >
                              {req.status === 'en_attente'
                                ? 'En attente'
                                : req.status === 'validé'
                                ? 'Validée'
                                : 'Refusée'}
                            </span>
                          </div>
                        </div>

                        {/* Pack + Scope + Date/Time */}
                        <div className="space-y-1.5 p-2.5 rounded-2xl bg-zinc-950/70 border border-zinc-800/80 text-[11px]">
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <span className={`px-2 py-0.5 rounded-full border font-bold text-[10px] flex items-center gap-1 ${packBadge.color}`}>
                              {req.pack === 'pro_lifetime' && <ShieldCheck size={11} />}
                              {req.pack === 'live' && <Radio size={11} />}
                              {req.pack === 'boost' && <Flame size={11} />}
                              {req.pack === 'ia' && <Bot size={11} />}
                              {req.pack === 'pack_pro' && <Crown size={11} />}
                              <span>{packBadge.label}</span>
                            </span>
                            <span className="text-[10px] text-zinc-400 flex items-center gap-1">
                              <Clock size={10} />
                              {formatRequestDateTime(req.createdAt)}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[10px]">
                            {req.billingCycle === 'annual' && (
                              <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-bold">
                                Annuel • 12 mois (10m payés)
                              </span>
                            )}
                            {req.billingCycle === 'lifetime' && (
                              <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 font-bold">
                                À vie + 1 mois Boost
                              </span>
                            )}
                            {req.paymentChannel === 'international_transfer' && (
                              <span className="px-2 py-0.5 rounded bg-indigo-500/15 text-indigo-300 border border-indigo-500/30 font-bold">
                                International • {req.internationalProvider || 'Transfert bancaire'}
                              </span>
                            )}
                          </div>

                          {req.pack === 'boost' && (
                            <div className="text-amber-300 font-semibold pt-1">
                              Durée : {req.boostDurationDays || 1} jour(s) • Cible :{' '}
                              {req.boostType === 'single_product'
                                ? `Produit (${req.targetProductTitle || req.targetProductId})`
                                : req.boostType === 'single_video'
                                ? `Vidéo (${req.targetVideoTitle || req.targetVideoId})`
                                : 'Tout le compte'}
                            </div>
                          )}

                          {req.status === 'refusé' && req.rejectionReason && (
                            <p className="text-rose-400 text-[10px] pt-1">
                              Motif : {req.rejectionReason}
                            </p>
                          )}
                        </div>

                        {/* Images: Proof + Pro ID Cards (Recto & Verso) or legacy card capture */}
                        <div
                          className={`grid gap-2 ${
                            req.idCardFrontUrl || req.idCardBackUrl || req.cardCaptureUrl
                              ? 'grid-cols-2'
                              : 'grid-cols-1'
                          }`}
                        >
                          <div className="space-y-1">
                            <span className="text-[10px] font-bold text-zinc-400 block">
                              {req.paymentChannel === 'international_transfer'
                                ? `Reçu ${req.internationalProvider || 'Transfert'}`
                                : 'Preuve paiement VisaPay'}
                            </span>
                            <div
                              onClick={() =>
                                req.proofImageUrl &&
                                setPreviewImage({
                                  url: req.proofImageUrl,
                                  title: `Preuve Paiement • ${req.userName}`
                                })
                              }
                              className="relative rounded-2xl overflow-hidden border border-zinc-800 bg-zinc-950 h-40 cursor-pointer group"
                            >
                              {req.proofImageUrl ? (
                                <>
                                  <img
                                    src={req.proofImageUrl}
                                    alt="Preuve de paiement"
                                    className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                                  />
                                  <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white text-xs font-bold gap-1">
                                    <Eye size={14} />
                                    <span>Voir</span>
                                  </div>
                                </>
                              ) : (
                                <div className="h-full flex items-center justify-center text-zinc-500 text-xs">
                                  Image manquante
                                </div>
                              )}
                            </div>
                          </div>

                          {req.idCardFrontUrl && (
                            <div className="space-y-1">
                              <span className="text-[10px] font-bold text-amber-300 block">
                                Pièce d&apos;identité (Recto)
                              </span>
                              <div
                                onClick={() =>
                                  setPreviewImage({
                                    url: req.idCardFrontUrl!,
                                    title: `Pièce d'identité Recto • ${req.userName}`
                                  })
                                }
                                className="relative rounded-2xl overflow-hidden border border-amber-500/30 bg-zinc-950 h-40 cursor-pointer group"
                              >
                                <img
                                  src={req.idCardFrontUrl}
                                  alt="Pièce d'identité Recto"
                                  className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                                />
                                <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white text-xs font-bold gap-1">
                                  <Eye size={14} />
                                  <span>Voir</span>
                                </div>
                              </div>
                            </div>
                          )}

                          {req.idCardBackUrl && (
                            <div className="space-y-1">
                              <span className="text-[10px] font-bold text-amber-300 block">
                                Pièce d&apos;identité (Verso)
                              </span>
                              <div
                                onClick={() =>
                                  setPreviewImage({
                                    url: req.idCardBackUrl!,
                                    title: `Pièce d'identité Verso • ${req.userName}`
                                  })
                                }
                                className="relative rounded-2xl overflow-hidden border border-amber-500/30 bg-zinc-950 h-40 cursor-pointer group"
                              >
                                <img
                                  src={req.idCardBackUrl}
                                  alt="Pièce d'identité Verso"
                                  className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                                />
                                <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white text-xs font-bold gap-1">
                                  <Eye size={14} />
                                  <span>Voir</span>
                                </div>
                              </div>
                            </div>
                          )}

                          {req.cardCaptureUrl && !req.idCardFrontUrl && (
                            <div className="space-y-1">
                              <span className="text-[10px] font-bold text-rose-300 block">
                                Capture carte bancaire
                              </span>
                              <div
                                onClick={() =>
                                  setPreviewImage({
                                    url: req.cardCaptureUrl!,
                                    title: `Capture carte • ${req.userName}`
                                  })
                                }
                                className="relative rounded-2xl overflow-hidden border border-rose-500/30 bg-zinc-950 h-40 cursor-pointer group"
                              >
                                <img
                                  src={req.cardCaptureUrl}
                                  alt="Capture carte"
                                  className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                                />
                                <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white text-xs font-bold gap-1">
                                  <Eye size={14} />
                                  <span>Voir</span>
                                </div>
                              </div>
                            </div>
                          )}
                        </div>
                      </div>

                      {req.status === 'en_attente' && (
                        <div className="flex items-center gap-2 pt-2 border-t border-zinc-800">
                          <button
                            type="button"
                            onClick={() => {
                              setRejectTarget(req);
                              setRejectReason('');
                            }}
                            disabled={actionLoadingId === req.id}
                            className="px-4 py-3 rounded-2xl bg-zinc-800 hover:bg-rose-500/20 text-rose-400 border border-zinc-700/60 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                          >
                            <X size={15} />
                            <span>Refuser</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleValidateVisa(req)}
                            disabled={actionLoadingId === req.id}
                            className="flex-1 py-3 px-4 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 disabled:opacity-50 text-white font-black text-xs shadow-lg flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            {actionLoadingId === req.id ? (
                              <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                            ) : (
                              <Check size={16} />
                            )}
                            <span>Valider &amp; Activer</span>
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ============================================================
            SECTION 2 : ANCIENNES PREUVES (LEGACY PRO_PROOFS)
           ============================================================ */}
        {section === 'legacy' && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 p-1.5 bg-zinc-900 rounded-2xl border border-zinc-800">
              <button
                type="button"
                onClick={() => setLegacyTab('activation_3mois')}
                className={`py-2.5 px-3 rounded-xl text-xs font-bold cursor-pointer ${
                  legacyTab === 'activation_3mois' ? 'bg-white text-zinc-950' : 'text-zinc-400'
                }`}
              >
                Activation 3 mois ({activationList.length})
              </button>
              <button
                type="button"
                onClick={() => setLegacyTab('renouvellement_mensuel')}
                className={`py-2.5 px-3 rounded-xl text-xs font-bold cursor-pointer ${
                  legacyTab === 'renouvellement_mensuel' ? 'bg-white text-zinc-950' : 'text-zinc-400'
                }`}
              >
                Renouvellement ({renewalList.length})
              </button>
              <button
                type="button"
                onClick={() => setLegacyTab('assistant_ia')}
                className={`py-2.5 px-3 rounded-xl text-xs font-bold cursor-pointer ${
                  legacyTab === 'assistant_ia' ? 'bg-white text-zinc-950' : 'text-zinc-400'
                }`}
              >
                Assistant IA ({aiList.length})
              </button>
            </div>

            {loadingLegacy ? (
              <div className="p-10 text-center text-xs text-zinc-500">Chargement...</div>
            ) : currentLegacyList.length === 0 ? (
              <div className="p-10 rounded-3xl bg-zinc-900/60 border border-zinc-800 text-center text-xs text-zinc-400">
                Aucune ancienne preuve en attente dans cet onglet.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {currentLegacyList.map((proof) => (
                  <div
                    key={proof.id}
                    className="p-4 rounded-3xl bg-zinc-900/90 border border-zinc-800 space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <h4 className="text-xs font-bold text-white">{proof.accountName || 'Utilisateur'}</h4>
                        <span className="text-[10px] text-zinc-400 font-mono">{proof.userId}</span>
                      </div>
                      <strong className="text-xs font-mono text-zinc-200">{proof.phone}</strong>
                    </div>

                    {proof.screenshotUrl && (
                      <img
                        src={proof.screenshotUrl}
                        alt="Preuve"
                        onClick={() => setPreviewImage({ url: proof.screenshotUrl, title: 'Ancienne preuve' })}
                        className="w-full h-40 object-cover rounded-2xl cursor-pointer border border-zinc-800"
                      />
                    )}

                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setLegacyRejectTarget(proof)}
                        disabled={actionLoadingId === proof.id}
                        className="px-3 py-2.5 rounded-xl bg-zinc-800 text-rose-400 text-xs font-bold cursor-pointer"
                      >
                        Refuser
                      </button>
                      <button
                        type="button"
                        onClick={() => handleValidateLegacy(proof)}
                        disabled={actionLoadingId === proof.id}
                        className="flex-1 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold cursor-pointer"
                      >
                        Valider
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ============================================================
            SECTION 3 : MUSIQUES DES ARTISTES (MODÉRATION ADMIN)
           ============================================================ */}
        {section === 'musics' && (
          <div className="space-y-4">
            <div className="p-4 rounded-2xl bg-zinc-900/90 border border-zinc-800 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-black text-white">Musiques approuvées &amp; Artistes AUDIS</h3>
                <p className="text-xs text-zinc-400">
                  Écoutez ou supprimez n&apos;importe quelle musique publiée par les utilisateurs.
                </p>
              </div>
              <span className="px-3 py-1 rounded-full bg-purple-500/20 text-purple-300 border border-purple-500/30 text-xs font-bold">
                {gomaMusics.length} titre(s)
              </span>
            </div>

            {gomaMusics.length === 0 ? (
              <div className="p-10 rounded-3xl bg-zinc-900/60 border border-zinc-800 text-center text-xs text-zinc-400">
                Aucune musique d&apos;artiste publiée pour l&apos;instant.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {gomaMusics.map((music) => {
                  const isPlayingThis = playingAdminMusicId === music.id;
                  return (
                    <div
                      key={music.id}
                      className="p-3.5 rounded-2xl bg-zinc-900/90 border border-zinc-800 flex items-center gap-3"
                    >
                      <div className="w-12 h-12 rounded-xl overflow-hidden bg-zinc-950 border border-zinc-800 shrink-0 flex items-center justify-center">
                        {music.photoUrl ? (
                          <img src={music.photoUrl} alt={music.artistName} className="w-full h-full object-cover" />
                        ) : (
                          <Music2 size={18} className="text-purple-400" />
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <h4 className="text-xs font-black text-white truncate">{music.title}</h4>
                        <p className="text-[11px] text-zinc-400 truncate">
                          {music.artistName}
                          {music.duration ? ` • ${formatMusicDuration(music.duration)}` : ''}
                        </p>
                        <p className="text-[10px] text-zinc-500 font-mono truncate">
                          Compte : {music.ownerName} ({music.ownerId.slice(0, 8)}…)
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleToggleAdminMusicPlay(music)}
                        className={`w-9 h-9 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
                          isPlayingThis
                            ? 'bg-purple-600 text-white'
                            : 'bg-zinc-800 text-zinc-200 hover:bg-zinc-700'
                        }`}
                        title={isPlayingThis ? 'Pause' : 'Écouter'}
                      >
                        {isPlayingThis ? <Pause size={14} /> : <Play size={14} className="translate-x-0.5" />}
                      </button>
                      <button
                        type="button"
                        disabled={actionLoadingId === music.id}
                        onClick={() => handleAdminDeleteMusic(music)}
                        className="w-9 h-9 rounded-xl bg-rose-600/20 hover:bg-rose-600 text-rose-400 hover:text-white border border-rose-500/30 flex items-center justify-center cursor-pointer transition-colors disabled:opacity-50"
                        title="Supprimer cette musique"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </main>

      {/* Reject Reason Modal (VisaPay) */}
      {rejectTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setRejectTarget(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl bg-zinc-900 border border-zinc-800 p-5 space-y-3"
          >
            <h3 className="text-sm font-black text-white">
              Refuser la demande de {rejectTarget.userName}
            </h3>
            <textarea
              rows={3}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="Raison du refus (ex: capture illisible, paiement non reçu...)"
              className="w-full p-3 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white focus:outline-none focus:border-rose-500 resize-none"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="flex-1 py-2.5 rounded-xl bg-zinc-800 text-xs font-bold text-zinc-300 cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={handleConfirmRejectVisa}
                disabled={actionLoadingId === rejectTarget.id}
                className="flex-1 py-2.5 rounded-xl bg-rose-600 text-xs font-black text-white cursor-pointer"
              >
                Confirmer le refus
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reject Modal (Legacy) */}
      {legacyRejectTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setLegacyRejectTarget(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl bg-zinc-900 border border-zinc-800 p-5 space-y-3"
          >
            <h3 className="text-sm font-black text-white">
              Rejeter l&apos;ancienne preuve de {legacyRejectTarget.accountName || legacyRejectTarget.phone} ?
            </h3>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setLegacyRejectTarget(null)}
                className="flex-1 py-2.5 rounded-xl bg-zinc-800 text-xs font-bold text-zinc-300 cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={handleConfirmLegacyReject}
                className="flex-1 py-2.5 rounded-xl bg-rose-600 text-xs font-black text-white cursor-pointer"
              >
                Rejeter
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Fullscreen Image Zoom Modal */}
      {previewImage && (
        <div
          className="fixed inset-0 z-50 bg-black/90 backdrop-blur-md flex items-center justify-center p-4"
          onClick={() => setPreviewImage(null)}
        >
          <div
            className="relative max-w-2xl max-h-[90vh] bg-zinc-900 rounded-3xl overflow-hidden border border-zinc-700 shadow-2xl flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-3 bg-zinc-950 flex items-center justify-between border-b border-zinc-800">
              <span className="text-xs font-bold text-zinc-300">{previewImage.title}</span>
              <button
                type="button"
                onClick={() => setPreviewImage(null)}
                className="p-1 rounded-lg text-zinc-400 hover:text-white cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>
            <div className="overflow-auto max-h-[80vh] p-2 bg-black flex items-center justify-center">
              <img
                src={previewImage.url}
                alt={previewImage.title}
                className="max-w-full max-h-[75vh] object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminJokaScreen;

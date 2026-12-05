import React, { useState, useEffect } from 'react';
import {
  ArrowLeft,
  Award,
  Check,
  ChevronRight,
  Copy,
  Gift,
  MessageCircle,
  Send,
  Settings,
  Share2,
  Sparkles,
  Store,
  Users,
  Video
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { AmbassadorProfileDoc, ReferralItem } from '../types';
import {
  buildDisplayInviteLink,
  buildShareableInviteUrl,
  CLIENT_AMBASSADOR_TIERS,
  ensureAmbassadorInitialized,
  formatAccountTypeLabel,
  getClientTierForCount,
  getNextClientTier,
  getNextVendeurThreshold,
  getVendeurLevelForCount,
  hydrateReferralsWithUserProfiles,
  normalizeAccountMode,
  resolveAmbassadorBadgeLabel,
  shareInviteLinkNative,
  subscribeToAmbassadorProfile,
  subscribeToCreatorStats,
  VENDEUR_TIER_DEFINITIONS
} from '../services/ambassadorService';
import { ensureUserReferralCode } from '../utils/referral';
import { getWorkerMediaUrl } from '../services/r2StorageService';
import AmbassadorClientView from '../components/ambassador/AmbassadorClientView';
import AmbassadorVendeurView from '../components/ambassador/AmbassadorVendeurView';
import CreatorStarsView from '../components/ambassador/CreatorStarsView';
import hubHeroImg from '../assets/images/ambassador_hub_hero_1795423231852.jpg';

interface AmbassadorHubModalProps {
  isOpen: boolean;
  referrals: ReferralItem[];
  onClose: () => void;
  onOpenSettings?: () => void;
  onSelectService?: (serviceId: string) => void;
}

type HubPage = 'portal' | 'client' | 'vendeur' | 'creator';

export const AmbassadorHubModal: React.FC<AmbassadorHubModalProps> = ({
  isOpen,
  referrals,
  onClose,
  onOpenSettings,
  onSelectService
}) => {
  const { currentUser, userProfile, openAuthModal } = useAuth();
  const [activePage, setActivePage] = useState<HubPage>('portal');
  const [ambassadorDoc, setAmbassadorDoc] = useState<AmbassadorProfileDoc | null>(null);
  const [hydratedReferrals, setHydratedReferrals] = useState<ReferralItem[]>(referrals);
  const [creatorWeeklyScore, setCreatorWeeklyScore] = useState<number>(0);
  const [creatorLiveLevel, setCreatorLiveLevel] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [shareToast, setShareToast] = useState<string | null>(null);
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  const accountMode = normalizeAccountMode(userProfile?.accountType);
  const accountTypeLabel = formatAccountTypeLabel(userProfile?.accountType);

  const referralCode = (
    ambassadorDoc?.referralCode ||
    userProfile?.referralCode ||
    (currentUser ? currentUser.uid.slice(0, 6).toUpperCase() : 'AUDIS')
  ).toUpperCase();

  // Only count real referrals from OTHER accounts (no self-referral, no fake floor)
  const realReferrals = hydratedReferrals.filter(
    (r) => r.filleulId && currentUser?.uid && r.filleulId !== currentUser.uid
  );

  const totalInvites = realReferrals.length;
  const activeInvites = realReferrals.filter((r) => r.statut === 'actif').length;
  const validatedClient = realReferrals.filter(
    (r) => (r.statut === 'valide' || r.status === 'validated') && r.programmeOrigine !== 'vendeur'
  ).length;
  const validatedVendeur = realReferrals.filter(
    (r) => (r.statut === 'valide' || r.status === 'validated') && r.programmeOrigine === 'vendeur'
  ).length;
  const validatedTotal = validatedClient + validatedVendeur;

  // Real points only (0 at start if no validated referrals or claimed creator challenges)
  const totalPoints = Math.max(
    0,
    ambassadorDoc?.totalPoints ?? userProfile?.totalPoints ?? 0
  );

  const clientTier = getClientTierForCount(validatedClient, totalPoints);
  const nextClientTier = getNextClientTier(validatedClient, totalPoints);
  const vendeurLevel = getVendeurLevelForCount(validatedVendeur, totalPoints);
  const nextVendeur = getNextVendeurThreshold(validatedVendeur, totalPoints);
  const creatorLevel = creatorLiveLevel || ambassadorDoc?.niveauCreator || userProfile?.niveauCreator || 'Starter';
  const earnedBadgeLabel =
    resolveAmbassadorBadgeLabel({
      ...userProfile,
      niveauClient: clientTier.name,
      niveauVendeur: vendeurLevel,
      niveauCreator: creatorLevel,
      referralCount: validatedTotal
    }) || 'Débutant';

  useEffect(() => {
    setHydratedReferrals(referrals);
    if (isOpen && referrals.length > 0) {
      hydrateReferralsWithUserProfiles(referrals)
        .then((list) => setHydratedReferrals(list))
        .catch(() => {});
    }
  }, [isOpen, referrals]);

  useEffect(() => {
    if (!isOpen || !currentUser?.uid || !userProfile) return;

    const cleanRefs = referrals.filter((r) => r.filleulId && r.filleulId !== currentUser.uid);
    const valClient = cleanRefs.filter(
      (r) => (r.statut === 'valide' || r.status === 'validated') && r.programmeOrigine !== 'vendeur'
    ).length;
    const valVend = cleanRefs.filter(
      (r) => (r.statut === 'valide' || r.status === 'validated') && r.programmeOrigine === 'vendeur'
    ).length;

    ensureUserReferralCode(userProfile).then(() => {
      ensureAmbassadorInitialized(userProfile, {
        total: cleanRefs.length,
        active: cleanRefs.filter((r) => r.statut === 'actif').length,
        validatedClient: valClient,
        validatedVendeur: valVend
      }).catch(() => {});
    });

    const unsubAmb = subscribeToAmbassadorProfile(currentUser.uid, (docData) => {
      setAmbassadorDoc(docData);
    });
    const unsubCreator = subscribeToCreatorStats(currentUser.uid, (cStats) => {
      if (cStats) {
        setCreatorWeeklyScore(cStats.scoreSemaine || 0);
        setCreatorLiveLevel(cStats.niveauCreator || null);
      }
    });
    return () => {
      unsubAmb();
      unsubCreator();
    };
  }, [isOpen, currentUser?.uid, referrals]);

  useEffect(() => {
    if (!isOpen) {
      setActivePage('portal');
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const showToast = (msg: string) => {
    setShareToast(msg);
    setTimeout(() => setShareToast(null), 2600);
  };

  const displayLink = buildDisplayInviteLink(referralCode, 'client');
  const shareUrl = buildShareableInviteUrl(referralCode, 'client');

  const rawAvatar =
    userProfile?.profileImageKey ||
    userProfile?.photoKey ||
    userProfile?.photoURL ||
    userProfile?.photoBase64 ||
    currentUser?.photoURL ||
    '';
  const avatarSrc = getWorkerMediaUrl(rawAvatar, currentUser?.uid);

  const handleCopy = async (urlToCopy: string) => {
    try {
      await navigator.clipboard.writeText(urlToCopy);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {}
  };

  const handleNativeShare = async (urlToShare: string, programLabel = 'AUDIS') => {
    const res = await shareInviteLinkNative({
      title: `Rejoins ${programLabel}`,
      text: `Découvre AUDIS avec mon lien d'invitation (Code : ${referralCode})`,
      url: urlToShare
    });
    if (res === 'copied') showToast('Lien copié !');
  };

  const handleShareWhatsApp = (urlToShare: string) => {
    const text = `Rejoins-moi sur AUDIS pour découvrir des vidéos, boutiques et services près de chez nous ! Inscris-toi avec mon lien : ${urlToShare} (Code : ${referralCode})`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');
  };

  const handleShareFacebook = (urlToShare: string) => {
    window.open(
      `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(urlToShare)}`,
      '_blank'
    );
  };

  const handleShareTelegram = (urlToShare: string) => {
    window.open(
      `https://t.me/share/url?url=${encodeURIComponent(urlToShare)}&text=${encodeURIComponent(`Rejoins AUDIS avec mon code ${referralCode}`)}`,
      '_blank'
    );
  };

  const handleShareMessenger = async (urlToShare: string) => {
    try {
      window.location.href = `fb-messenger://share/?link=${encodeURIComponent(urlToShare)}`;
    } catch {}
    try {
      await navigator.clipboard.writeText(urlToShare);
      showToast('Lien copié pour Messenger !');
    } catch {}
  };

  const handleSelectProductFromModal = (serviceId: string) => {
    onClose();
    onSelectService?.(serviceId);
  };

  const handleGoToSettings = () => {
    onClose();
    onOpenSettings?.();
  };

  const cardOrder: Array<'client' | 'vendeur' | 'creator'> =
    accountMode === 'professional'
      ? ['vendeur', 'creator', 'client']
      : ['client', 'creator', 'vendeur'];

  return (
    <div className="fixed inset-0 z-50 bg-black text-white overflow-y-auto">
      <div
        className="w-full max-w-md sm:max-w-xl mx-auto min-h-screen px-4 pb-16"
        style={{ paddingTop: 'max(var(--safe-top, 0px), 16px)' }}
      >
        {!currentUser ? (
          <div className="space-y-6 pt-6 text-center">
            <div className="flex items-center">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full bg-zinc-950 border border-zinc-800 text-zinc-200 hover:text-white cursor-pointer"
                aria-label="Fermer"
              >
                <ArrowLeft size={18} />
              </button>
            </div>
            <div className="p-6 rounded-3xl bg-zinc-950 border border-zinc-800 space-y-4">
              <Award size={36} className="mx-auto text-amber-400" />
              <h2 className="text-lg font-black text-white">Espace Ambassadeurs AUDIS</h2>
              <p className="text-xs text-zinc-400">
                Connecte-toi pour accéder à ton lien de parrainage unique, suivre tes invitations réelles et débloquer tes avantages.
              </p>
              <button
                type="button"
                onClick={() => openAuthModal("Connectez-vous pour accéder à l'Espace Ambassadeurs AUDIS")}
                className="w-full py-3 rounded-2xl bg-amber-400 hover:bg-amber-300 text-black font-black text-xs cursor-pointer"
              >
                Se connecter
              </button>
            </div>
          </div>
        ) : activePage === 'client' ? (
          <AmbassadorClientView
            currentUserId={currentUser.uid}
            userProfile={userProfile}
            ambassadorDoc={ambassadorDoc}
            referrals={realReferrals}
            referralCode={referralCode}
            onBackToHub={() => setActivePage('portal')}
            onSelectService={handleSelectProductFromModal}
          />
        ) : activePage === 'vendeur' ? (
          <AmbassadorVendeurView
            currentUserId={currentUser.uid}
            userProfile={userProfile}
            ambassadorDoc={ambassadorDoc}
            referrals={realReferrals}
            referralCode={referralCode}
            onBackToHub={() => setActivePage('portal')}
            onSelectService={handleSelectProductFromModal}
          />
        ) : activePage === 'creator' ? (
          <CreatorStarsView
            currentUserId={currentUser.uid}
            userProfile={userProfile}
            ambassadorDoc={ambassadorDoc}
            onBackToHub={() => setActivePage('portal')}
          />
        ) : (
          /* ==========================================
             PAGE 1 : PORTE — ESPACE AMBASSADEURS AUDIS
             ========================================== */
          <div className="space-y-4">
            {/* Top Bar */}
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full bg-zinc-950 border border-zinc-800 text-zinc-200 hover:text-white cursor-pointer"
                aria-label="Retour"
              >
                <ArrowLeft size={18} />
              </button>
              <span className="text-xs font-black uppercase tracking-wider text-zinc-300">
                Espace Ambassadeurs AUDIS
              </span>
              <div className="w-11" />
            </div>

            {/* Vertical HD Hero Banner (Black & Gold editorial) */}
            <div className="relative w-full h-64 rounded-3xl overflow-hidden border border-zinc-800 bg-zinc-950">
              {!heroImgFailed ? (
                <img
                  src={hubHeroImg}
                  alt="Communauté AUDIS"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgFailed(true)}
                  className="w-full h-full object-cover object-center"
                />
              ) : (
                <div className="w-full h-full bg-gradient-to-br from-zinc-900 via-black to-zinc-950 flex items-center justify-center">
                  <Award size={44} className="text-amber-400/50" />
                </div>
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-black via-black/45 to-transparent" />
              <div className="absolute bottom-4 left-4 right-4 space-y-1">
                <span className="text-[11px] font-bold text-amber-400 uppercase tracking-wider block">
                  Programme Communautaire AUDIS
                </span>
                <h2 className="text-lg font-black text-white leading-snug">
                  Grandis avec ta communauté, débloque de vrais avantages
                </h2>
              </div>
            </div>

            {/* User Profile & Current Account Type (Redirect to Settings, NO switcher here) */}
            <div className="p-4 rounded-3xl bg-zinc-950 border border-zinc-800 space-y-3">
              <div className="flex items-center gap-3 min-w-0">
                {avatarSrc ? (
                  <img
                    src={avatarSrc}
                    alt={userProfile?.displayName || 'Profil'}
                    referrerPolicy="no-referrer"
                    className="w-12 h-12 rounded-2xl object-cover bg-zinc-900 ring-2 ring-amber-400/40 shrink-0"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-2xl bg-zinc-900 border border-zinc-700 flex items-center justify-center text-lg font-black text-amber-400 shrink-0">
                    {(userProfile?.displayName || 'A').charAt(0).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <h1 className="text-sm font-black text-white truncate">
                    {userProfile?.businessName && accountMode === 'professional'
                      ? userProfile.businessName
                      : userProfile?.displayName || currentUser.displayName || 'Membre AUDIS'}
                  </h1>
                  <div className="flex items-center gap-2 text-[11px] text-zinc-400 mt-0.5 flex-wrap">
                    <span className="text-amber-400 font-bold flex items-center gap-1">
                      <Award size={12} />
                      <span>{earnedBadgeLabel}</span>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{totalPoints} pts</span>
                  </div>
                </div>
              </div>

              {/* Account Type Read-Only Display + Redirect Button to Settings */}
              <div className="pt-3 border-t border-zinc-900 flex items-center justify-between gap-2 flex-wrap">
                <div className="text-xs text-zinc-300">
                  <span className="text-zinc-400">Type de compte actuel : </span>
                  <strong className="text-white">{accountTypeLabel}</strong>
                </div>
                {onOpenSettings && (
                  <button
                    type="button"
                    onClick={handleGoToSettings}
                    className="px-3 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-[11px] font-bold text-amber-400 flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap shrink-0"
                  >
                    <Settings size={12} />
                    <span>Changer de type de compte</span>
                  </button>
                )}
              </div>
            </div>

            {shareToast && (
              <div className="p-2.5 rounded-xl bg-zinc-950 border border-amber-400/50 text-amber-300 text-xs font-bold text-center">
                {shareToast}
              </div>
            )}

            {/* Existing Referral Link Block (/r/:code) */}
            <div className="p-4 rounded-3xl bg-zinc-950 border border-zinc-800 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black text-white">Mon lien de parrainage unique</span>
                <span className="text-[10px] font-mono font-bold text-amber-400 bg-black px-2.5 py-0.5 rounded-full border border-zinc-800">
                  {referralCode}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <div className="flex-1 min-w-0 px-3 py-2.5 rounded-xl bg-black border border-zinc-800 text-xs font-mono text-zinc-200 truncate">
                  {displayLink}
                </div>
                <button
                  type="button"
                  onClick={() => handleCopy(shareUrl)}
                  className="shrink-0 px-3.5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-black text-xs font-black flex items-center gap-1.5 cursor-pointer"
                >
                  {copiedLink ? <Check size={14} /> : <Copy size={14} />}
                  <span>{copiedLink ? 'Copié' : 'Copier'}</span>
                </button>
              </div>

              <div className="grid grid-cols-5 gap-1.5">
                <button
                  type="button"
                  onClick={() => handleNativeShare(shareUrl)}
                  className="py-2 px-1 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-[10px] font-bold text-zinc-200 flex flex-col items-center gap-1 cursor-pointer"
                >
                  <Share2 size={14} className="text-amber-400" />
                  <span>Partager</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleShareWhatsApp(shareUrl)}
                  className="py-2 px-1 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-[10px] font-bold text-zinc-200 flex flex-col items-center gap-1 cursor-pointer"
                >
                  <MessageCircle size={14} className="text-white" />
                  <span>WhatsApp</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleShareFacebook(shareUrl)}
                  className="py-2 px-1 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-[10px] font-bold text-zinc-200 flex flex-col items-center gap-1 cursor-pointer"
                >
                  <Sparkles size={14} className="text-white" />
                  <span>Facebook</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleShareTelegram(shareUrl)}
                  className="py-2 px-1 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-[10px] font-bold text-zinc-200 flex flex-col items-center gap-1 cursor-pointer"
                >
                  <Send size={14} className="text-white" />
                  <span>Telegram</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleShareMessenger(shareUrl)}
                  className="py-2 px-1 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-[10px] font-bold text-zinc-200 flex flex-col items-center gap-1 cursor-pointer"
                >
                  <MessageCircle size={14} className="text-zinc-300" />
                  <span>Messenger</span>
                </button>
              </div>

              {/* Dual Parrain + Filleul Benefits Included */}
              <div className="pt-2 border-t border-zinc-900 space-y-1.5 text-[11px] text-zinc-300">
                <div className="flex items-start gap-2">
                  <Gift size={13} className="text-amber-400 shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-white">Pour ton ami invité :</strong> Badge{' '}
                    <span className="text-amber-400 font-semibold">Nouveau - Parrainé</span> (7 jours) et ses{' '}
                    <strong className="text-white">3 premières annonces propulsées</strong> 3 jours.
                  </span>
                </div>
                <div className="flex items-start gap-2">
                  <Award size={13} className="text-amber-400 shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-white">Pour toi (Parrain) :</strong> Points Ambassadeur, badges visibles partout, réductions produits &amp; boosts boutique.
                  </span>
                </div>
              </div>
            </div>

            {/* 4 Real Live Counters (Strictly 0 at start) */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div className="p-3 rounded-2xl bg-zinc-950 border border-zinc-800 text-center">
                <span className="text-lg font-black text-white tabular-nums block leading-tight">{totalInvites}</span>
                <span className="text-[10px] font-bold text-zinc-400">Personnes invitées</span>
              </div>
              <div className="p-3 rounded-2xl bg-zinc-950 border border-zinc-800 text-center">
                <span className="text-lg font-black text-zinc-200 tabular-nums block leading-tight">{activeInvites}</span>
                <span className="text-[10px] font-bold text-zinc-400">Personnes actives</span>
              </div>
              <div className="p-3 rounded-2xl bg-zinc-950 border border-zinc-800 text-center">
                <span className="text-lg font-black text-amber-400 tabular-nums block leading-tight">{validatedTotal}</span>
                <span className="text-[10px] font-bold text-zinc-400">Invités validés</span>
              </div>
              <div className="p-3 rounded-2xl bg-zinc-950 border border-zinc-800 text-center">
                <span className="text-lg font-black text-amber-400 tabular-nums block leading-tight">{totalPoints}</span>
                <span className="text-[10px] font-bold text-zinc-400">Points</span>
              </div>
            </div>

            {/* 3 Minimalist Black & Gold Clickable Program Cards */}
            <div className="space-y-3 pt-1">
              {cardOrder.map((cardKey) => {
                if (cardKey === 'client') {
                  const maxClientInvites = CLIENT_AMBASSADOR_TIERS[CLIENT_AMBASSADOR_TIERS.length - 1].minValidated;
                  const target = nextClientTier ? nextClientTier.minValidated : maxClientInvites;
                  return (
                    <div
                      key="client"
                      onClick={() => setActivePage('client')}
                      className="p-4 rounded-3xl bg-zinc-950 border border-zinc-800 hover:border-amber-400/60 transition-all cursor-pointer space-y-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <div className="w-10 h-10 rounded-2xl bg-black border border-amber-400/35 flex items-center justify-center text-amber-400 shrink-0">
                            <Users size={20} />
                          </div>
                          <div>
                            <h3 className="text-sm font-black text-white">Ambassadeur Client</h3>
                            <span className="text-[11px] font-bold text-amber-400">
                              Niveau : {clientTier.name}
                            </span>
                          </div>
                        </div>
                        <span className="text-xs font-mono font-black text-zinc-200 tabular-nums">
                          {validatedClient} / {target}
                        </span>
                      </div>

                      <p className="text-xs text-zinc-400 leading-relaxed">
                        Invite tes amis sur AUDIS. Débloque des badges visibles partout et des réductions réelles sur les produits du marketplace.
                      </p>

                      <div className="flex items-center justify-between pt-1">
                        <span className="text-[11px] text-zinc-400">
                          {accountMode === 'personal' ? 'Mis en avant pour ton compte' : 'Ouvert à tous'}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setActivePage('client');
                          }}
                          className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-black text-xs font-black flex items-center gap-1 cursor-pointer"
                        >
                          <span>Entrer</span>
                          <ChevronRight size={14} />
                        </button>
                      </div>
                    </div>
                  );
                }

                if (cardKey === 'vendeur') {
                  const maxVendeurInvites = VENDEUR_TIER_DEFINITIONS[VENDEUR_TIER_DEFINITIONS.length - 1].minValidated;
                  const target = nextVendeur ? nextVendeur.target : maxVendeurInvites;
                  return (
                    <div
                      key="vendeur"
                      onClick={() => setActivePage('vendeur')}
                      className="p-4 rounded-3xl bg-zinc-950 border border-zinc-800 hover:border-amber-400/60 transition-all cursor-pointer space-y-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <div className="w-10 h-10 rounded-2xl bg-black border border-amber-400/35 flex items-center justify-center text-amber-400 shrink-0">
                            <Store size={20} />
                          </div>
                          <div>
                            <h3 className="text-sm font-black text-white">Ambassadeur Vendeur</h3>
                            <span className="text-[11px] font-bold text-amber-400">
                              Niveau : {vendeurLevel}
                            </span>
                          </div>
                        </div>
                        <span className="text-xs font-mono font-black text-zinc-200 tabular-nums">
                          {validatedVendeur} / {target}
                        </span>
                      </div>

                      <p className="text-xs text-zinc-400 leading-relaxed">
                        Invite des commerçants à ouvrir leur boutique AUDIS et propulse tes propres produits en tête d&apos;accueil.
                      </p>

                      <div className="flex items-center justify-between pt-1">
                        <span className="text-[11px] text-zinc-400">
                          {accountMode === 'professional' ? 'Mis en avant pour ton compte' : 'Ouvert à tous'}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setActivePage('vendeur');
                          }}
                          className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-black text-xs font-black flex items-center gap-1 cursor-pointer"
                        >
                          <span>Entrer</span>
                          <ChevronRight size={14} />
                        </button>
                      </div>
                    </div>
                  );
                }

                return (
                  <div
                    key="creator"
                    onClick={() => setActivePage('creator')}
                    className="p-4 rounded-3xl bg-zinc-950 border border-zinc-800 hover:border-amber-400/60 transition-all cursor-pointer space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <div className="w-10 h-10 rounded-2xl bg-black border border-amber-400/35 flex items-center justify-center text-amber-400 shrink-0">
                          <Video size={20} />
                        </div>
                        <div>
                          <h3 className="text-sm font-black text-white">Creator Stars</h3>
                          <span className="text-[11px] font-bold text-amber-400">
                            Statut : {creatorLevel}
                          </span>
                        </div>
                      </div>
                      <span className="text-xs font-mono font-black text-zinc-200 tabular-nums">
                        {creatorWeeklyScore} pts score
                      </span>
                    </div>

                    <p className="text-xs text-zinc-400 leading-relaxed">
                      Publie des vidéos et des lives réguliers, relève les défis et booste tes vraies vidéos sur AUDIS Réels.
                    </p>

                    <div className="flex items-center justify-between pt-1">
                      <span className="text-[11px] text-zinc-400">Programme ouvert à tous</span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setActivePage('creator');
                        }}
                        className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-black text-xs font-black flex items-center gap-1 cursor-pointer"
                      >
                        <span>Entrer</span>
                        <ChevronRight size={14} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default AmbassadorHubModal;

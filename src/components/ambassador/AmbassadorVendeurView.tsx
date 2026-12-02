import React, { useState, useEffect } from 'react';
import {
  ArrowLeft,
  Award,
  Check,
  CheckCircle2,
  ChevronRight,
  Copy,
  Crown,
  ExternalLink,
  Flame,
  Gift,
  HelpCircle,
  Lock,
  MessageCircle,
  Package,
  Send,
  Share2,
  ShieldCheck,
  Sparkles,
  Store,
  Tag,
  Trophy,
  Zap
} from 'lucide-react';
import { AmbassadorProfileDoc, EarnedBoostDoc, ReferralItem, ServiceItem, UserProfile } from '../../types';
import {
  applyEarnedBoostToService,
  buildDisplayInviteLink,
  buildShareableInviteUrl,
  fetchUserServicesForBoost,
  getNextVendeurTier,
  getVendeurTierForCount,
  setProductAmbassadorDiscount,
  shareInviteLinkNative,
  subscribeToUserEarnedBoosts,
  subscribeToVendeurLeaderboardTop50,
  VENDEUR_TIER_DEFINITIONS,
  WHATSAPP_SELLER_TEMPLATES
} from '../../services/ambassadorService';
import { getWorkerMediaUrl } from '../../services/r2StorageService';
import vendeurHeroImg from '../../assets/images/ambassador_vendeur_hero_1795423232884.jpg';

interface AmbassadorVendeurViewProps {
  currentUserId: string;
  userProfile: UserProfile | null;
  ambassadorDoc: AmbassadorProfileDoc | null;
  referrals: ReferralItem[];
  referralCode: string;
  onBackToHub: () => void;
  onSelectService?: (serviceId: string) => void;
}

type VendeurSubPage = 'main' | 'vendors' | 'leaderboard' | 'boosts' | 'discounts' | 'guide';

export const AmbassadorVendeurView: React.FC<AmbassadorVendeurViewProps> = ({
  currentUserId,
  userProfile,
  ambassadorDoc,
  referrals,
  referralCode,
  onBackToHub,
  onSelectService
}) => {
  const [subPage, setSubPage] = useState<VendeurSubPage>('main');
  const [copiedLink, setCopiedLink] = useState(false);
  const [shareToast, setShareToast] = useState<string | null>(null);
  const [vendorFilter, setVendorFilter] = useState<'all' | 'valide' | 'actif' | 'inscrit'>('all');
  const [leaderboard, setLeaderboard] = useState<AmbassadorProfileDoc[]>([]);
  const [loadingLeaderboard, setLoadingLeaderboard] = useState(false);
  const [copiedTemplateId, setCopiedTemplateId] = useState<string | null>(null);
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  // Boosts & Services state
  const [boosts, setBoosts] = useState<EarnedBoostDoc[]>([]);
  const [myServices, setMyServices] = useState<ServiceItem[]>([]);
  const [loadingServices, setLoadingServices] = useState(false);
  const [selectingBoostId, setSelectingBoostId] = useState<string | null>(null);
  const [applyingBoost, setApplyingBoost] = useState(false);
  const [customDiscountInputs, setCustomDiscountInputs] = useState<Record<string, string>>({});
  const [savingDiscountId, setSavingDiscountId] = useState<string | null>(null);

  // Strict real seller referrals (exclude self-referrals, 0 at start)
  const sellerReferrals = referrals.filter(
    (r) => r.filleulId !== currentUserId && r.programmeOrigine === 'vendeur'
  );
  const validatedCount = sellerReferrals.filter(
    (r) => r.statut === 'valide' || r.status === 'validated'
  ).length;

  const totalPoints = Math.max(
    0,
    ambassadorDoc?.totalPoints ?? userProfile?.totalPoints ?? 0
  );

  const currentTier = getVendeurTierForCount(validatedCount, totalPoints);
  const nextTier = getNextVendeurTier(validatedCount, totalPoints);
  const missingForNext = nextTier ? Math.max(0, nextTier.minValidated - validatedCount) : 0;
  const missingPointsForNext = nextTier ? Math.max(0, nextTier.minPoints - totalPoints) : 0;
  const inviteProgressPct = nextTier
    ? Math.min(100, Math.round((validatedCount / Math.max(1, nextTier.minValidated)) * 100))
    : 100;
  const pointsProgressPct = nextTier && nextTier.minPoints > 0
    ? Math.min(100, Math.round((totalPoints / nextTier.minPoints) * 100))
    : 100;
  const progressPct = nextTier ? Math.round((inviteProgressPct + pointsProgressPct) / 2) : 100;
  const maxVendeurInvites = VENDEUR_TIER_DEFINITIONS[VENDEUR_TIER_DEFINITIONS.length - 1].minValidated;

  const displayLink = buildDisplayInviteLink(referralCode, 'vendeur');
  const shareUrl = buildShareableInviteUrl(referralCode, 'vendeur');
  const defaultShareText = `Salut ! Ouvre ta boutique sur AUDIS et vends en vidéo ou en Live Shopping devant des clients locaux. Rejoins avec mon lien Ambassadeur Vendeur : ${shareUrl} (Code : ${referralCode})`;

  useEffect(() => {
    if (subPage !== 'leaderboard') return;
    setLoadingLeaderboard(true);
    const unsub = subscribeToVendeurLeaderboardTop50((items) => {
      setLeaderboard(items);
      setLoadingLeaderboard(false);
    });
    return () => unsub();
  }, [subPage]);

  useEffect(() => {
    if (!currentUserId) return;
    const unsub = subscribeToUserEarnedBoosts(currentUserId, (list) => {
      setBoosts(list);
    });
    return () => unsub();
  }, [currentUserId]);

  useEffect(() => {
    if ((subPage !== 'boosts' && subPage !== 'discounts') || !currentUserId) return;
    setLoadingServices(true);
    fetchUserServicesForBoost(currentUserId)
      .then((list) => setMyServices(list))
      .finally(() => setLoadingServices(false));
  }, [subPage, currentUserId]);

  const showTempToast = (msg: string) => {
    setShareToast(msg);
    setTimeout(() => setShareToast(null), 2800);
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {}
  };

  const handleNativeShare = async () => {
    const res = await shareInviteLinkNative({
      title: 'Ouvre ta boutique sur AUDIS',
      text: `Rejoins AUDIS comme vendeur avec mon invitation (Code : ${referralCode})`,
      url: shareUrl
    });
    if (res === 'copied') {
      showTempToast('Lien Vendeur copié dans le presse-papiers !');
    }
  };

  const handleShareWhatsApp = (customText?: string) => {
    const txt = customText || defaultShareText;
    window.open(`https://wa.me/?text=${encodeURIComponent(txt)}`, '_blank');
  };

  const handleShareFacebook = () => {
    window.open(
      `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}&quote=${encodeURIComponent(defaultShareText)}`,
      '_blank'
    );
  };

  const handleShareTelegram = () => {
    window.open(
      `https://t.me/share/url?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent(`Ouvre ta boutique sur AUDIS avec mon code ${referralCode}`)}`,
      '_blank'
    );
  };

  const handleShareMessenger = async () => {
    try {
      window.location.href = `fb-messenger://share/?link=${encodeURIComponent(shareUrl)}`;
    } catch {}
    try {
      await navigator.clipboard.writeText(defaultShareText);
      showTempToast('Lien Vendeur copié pour Messenger !');
    } catch {}
  };

  const handleApplyBoost = async (boost: EarnedBoostDoc, service: ServiceItem) => {
    if (applyingBoost) return;
    setApplyingBoost(true);
    try {
      await applyEarnedBoostToService({
        boostId: boost.id,
        userId: currentUserId,
        serviceId: service.id,
        serviceTitle: service.title,
        durationDays: boost.durationDays || 3
      });
      setSelectingBoostId(null);
      showTempToast(`Boost appliqué sur "${service.title}" pour ${boost.durationDays || 3} jours !`);
    } catch (err: any) {
      showTempToast(err?.message || 'Impossible d\'appliquer le boost pour le moment.');
    } finally {
      setApplyingBoost(false);
    }
  };

  const handleSaveProductDiscount = async (service: ServiceItem, rawPercent: number) => {
    if (!currentUserId || savingDiscountId) return;
    const clamped = Math.max(0, Math.min(90, Math.round(rawPercent)));
    setSavingDiscountId(service.id);
    try {
      const savedPct = await setProductAmbassadorDiscount({
        serviceId: service.id,
        ownerId: currentUserId,
        discountPercent: clamped
      });
      setMyServices((prev) =>
        prev.map((item) =>
          item.id === service.id ? { ...item, ambassadorDiscountPercent: savedPct } : item
        )
      );
      setCustomDiscountInputs((prev) => ({
        ...prev,
        [service.id]: savedPct > 0 ? String(savedPct) : ''
      }));
      showTempToast(
        savedPct > 0
          ? `Réduction -${savedPct}% activée sur "${service.title}" !`
          : `Réduction retirée sur "${service.title}".`
      );
    } catch (err: any) {
      showTempToast(err?.message || 'Impossible de modifier cette réduction.');
    } finally {
      setSavingDiscountId(null);
    }
  };

  const formatDate = (raw: any): string => {
    try {
      const ms = raw?.toMillis ? raw.toMillis() : raw?.seconds ? raw.seconds * 1000 : new Date(raw).getTime();
      if (!ms || isNaN(ms)) return 'Récent';
      return new Date(ms).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
    } catch {
      return 'Récent';
    }
  };

  const daysRemaining = (iso?: string): number => {
    if (!iso) return 0;
    const diff = new Date(iso).getTime() - Date.now();
    return Math.max(0, Math.ceil(diff / (24 * 60 * 60 * 1000)));
  };

  const sellerBoosts = boosts.filter(
    (b) => b.source?.startsWith('vendeur_') || b.source?.startsWith('ambassadeur_') || b.source?.startsWith('creator_')
  );

  // =========================================================================
  // SOUS-PAGE : MES VENDEURS INVITÉS
  // =========================================================================
  if (subPage === 'vendors') {
    const filtered = sellerReferrals.filter((r) => {
      const st = r.statut || (r.status === 'validated' ? 'valide' : 'inscrit');
      if (vendorFilter === 'all') return true;
      return st === vendorFilter;
    });

    return (
      <div className="space-y-4 pb-20">
        <div className="flex items-center gap-3 pb-3 border-b border-zinc-800">
          <button
            type="button"
            onClick={() => setSubPage('main')}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full bg-zinc-950 border border-zinc-800 text-zinc-200 hover:text-white cursor-pointer"
          >
            <ArrowLeft size={18} />
          </button>
          <div>
            <h2 className="text-base font-black text-white">Mes vendeurs invités</h2>
            <p className="text-[11px] text-amber-400 font-semibold">
              {sellerReferrals.length} vendeur(s) invité(s) • {validatedCount} validé(s)
            </p>
          </div>
        </div>

        <div className="grid grid-cols-4 gap-1.5">
          {[
            { id: 'all', label: 'Tous' },
            { id: 'valide', label: 'Validés' },
            { id: 'actif', label: 'Actifs' },
            { id: 'inscrit', label: 'Inscrits' }
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setVendorFilter(tab.id as any)}
              className={`min-h-[40px] py-2 rounded-xl text-[11px] font-bold transition-colors cursor-pointer ${
                vendorFilter === tab.id
                  ? 'bg-amber-400 text-black'
                  : 'bg-zinc-950 text-zinc-400 hover:text-white border border-zinc-800'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="p-3.5 rounded-2xl bg-zinc-950 border border-amber-400/25 text-[11px] text-zinc-300 leading-relaxed">
          <span className="font-bold text-amber-400">Validation vendeur : </span>
          Un vendeur devient <span className="text-amber-300 font-bold">Validé</span> quand sa boutique est complète, qu&apos;il a publié au moins 3 produits ou 1 vidéo (ou exploré AUDIS), suivi 3 comptes et s&apos;est reconnecté un autre jour.
        </div>

        {filtered.length === 0 ? (
          <div className="p-8 rounded-3xl bg-zinc-950 border border-zinc-800 text-center space-y-2">
            <Store size={30} className="mx-auto text-amber-400/70" />
            <p className="text-xs font-bold text-white">
              {sellerReferrals.length === 0
                ? "Tu n'as encore invité personne. Partage ton lien pour commencer."
                : 'Aucun vendeur dans cette catégorie pour le moment.'}
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {filtered.map((item) => {
              const st = item.statut || (item.status === 'validated' ? 'valide' : 'inscrit');
              const cond = item.conditions;
              const c1 = Boolean(cond?.profilComplet);
              const pubProd = Number(cond?.produitsPublies) || 0;
              const pubVid = Number(cond?.videosPubliees) || 0;
              const c2 = pubProd >= 3 || pubVid >= 1 || (cond?.videosVues || 0) >= 3 || (cond?.produitsDecouverts || 0) >= 5;
              const c3 = (cond?.personnesSuivies || 0) >= 3 || pubProd >= 3;
              const c4 = Boolean(cond?.estRevenuLendemain);

              const badgeStyle =
                st === 'valide'
                  ? 'bg-amber-400 text-black border-amber-300'
                  : st === 'actif'
                    ? 'bg-amber-400/15 text-amber-300 border-amber-400/40'
                    : 'bg-zinc-900 text-zinc-300 border-zinc-700';

              const badgeLabel =
                st === 'valide' ? 'Validé ✓' : st === 'actif' ? 'Actif' : 'Inscrit';

              const photoUrl = item.filleulPhoto ? getWorkerMediaUrl(item.filleulPhoto, currentUserId) : '';

              return (
                <div key={item.id} className="p-3.5 rounded-2xl bg-zinc-950 border border-zinc-800 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {photoUrl ? (
                        <img
                          src={photoUrl}
                          alt={item.filleulName}
                          referrerPolicy="no-referrer"
                          className="w-10 h-10 rounded-full object-cover bg-zinc-900 border border-zinc-800 shrink-0"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-full bg-zinc-900 border border-amber-400/40 flex items-center justify-center text-amber-400 font-black text-sm shrink-0">
                          {(item.filleulName || 'V').charAt(0).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <h4 className="text-xs font-extrabold text-white truncate">{item.filleulName || 'Vendeur AUDIS'}</h4>
                        <p className="text-[10px] text-zinc-400">
                          Inscrit le {formatDate(item.dateInscription || item.createdAt)} • {pubProd} produit(s)
                        </p>
                      </div>
                    </div>

                    <span className={`px-2.5 py-1 rounded-full text-[10px] font-black border shrink-0 ${badgeStyle}`}>
                      {badgeLabel}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5 text-[10px]">
                    <div className={`px-2 py-1.5 rounded-lg border ${c1 ? 'bg-amber-400/10 border-amber-400/35 text-amber-300' : 'bg-black border-zinc-800 text-zinc-400'}`}>
                      {c1 ? '✓' : '○'} Boutique complète
                    </div>
                    <div className={`px-2 py-1.5 rounded-lg border ${c2 ? 'bg-amber-400/10 border-amber-400/35 text-amber-300' : 'bg-black border-zinc-800 text-zinc-400'}`}>
                      {c2 ? '✓' : '○'} {pubProd}/3 produits ({pubVid} vid.)
                    </div>
                    <div className={`px-2 py-1.5 rounded-lg border ${c3 ? 'bg-amber-400/10 border-amber-400/35 text-amber-300' : 'bg-black border-zinc-800 text-zinc-400'}`}>
                      {c3 ? '✓' : '○'} Abonnements ({cond?.personnesSuivies || 0}/3)
                    </div>
                    <div className={`px-2 py-1.5 rounded-lg border ${c4 ? 'bg-amber-400/10 border-amber-400/35 text-amber-300' : 'bg-black border-zinc-800 text-zinc-400'}`}>
                      {c4 ? '✓' : '○'} Revenu le lendemain
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // SOUS-PAGE : CLASSEMENT AMBASSADEURS VENDEURS (TOP 50)
  // =========================================================================
  if (subPage === 'leaderboard') {
    const myRankIndex = leaderboard.findIndex((item) => item.userId === currentUserId);

    return (
      <div className="space-y-4 pb-20">
        <div className="flex items-center gap-3 pb-3 border-b border-zinc-800">
          <button
            type="button"
            onClick={() => setSubPage('main')}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full bg-zinc-950 border border-zinc-800 text-zinc-200 hover:text-white cursor-pointer"
          >
            <ArrowLeft size={18} />
          </button>
          <div>
            <h2 className="text-base font-black text-white">Classement Ambassadeurs Vendeurs</h2>
            <p className="text-[11px] text-amber-400 font-semibold">Top 50 des parrains de boutiques sur AUDIS</p>
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-zinc-950 border border-amber-400/40 flex items-center justify-between">
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-amber-400 block">
              Ta position Vendeurs
            </span>
            <span className="text-sm font-black text-white">
              {myRankIndex >= 0 ? `#${myRankIndex + 1} sur ${leaderboard.length}` : 'Non classé pour le moment'}
            </span>
          </div>
          <div className="text-right">
            <span className="text-xs font-black text-amber-400 block">{validatedCount} vendeur(s) validé(s)</span>
            <span className="text-[11px] text-zinc-400">{totalPoints} pts</span>
          </div>
        </div>

        {loadingLeaderboard ? (
          <div className="py-12 text-center text-xs text-zinc-400">Chargement du classement Vendeurs...</div>
        ) : leaderboard.length === 0 ? (
          <div className="p-8 rounded-3xl bg-zinc-950 border border-zinc-800 text-center space-y-2">
            <Trophy size={28} className="mx-auto text-amber-400/70" />
            <p className="text-xs font-bold text-white">
              Personne n&apos;a encore invité. Sois le premier.
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {leaderboard.map((leader, idx) => {
              const rank = idx + 1;
              const isMe = leader.userId === currentUserId;
              const avatar = leader.photoURL ? getWorkerMediaUrl(leader.photoURL, currentUserId) : '';
              const tier = getVendeurTierForCount(leader.invitesValideesVendeur || 0);

              return (
                <div
                  key={leader.userId}
                  className={`p-3 rounded-2xl border flex items-center justify-between gap-3 ${
                    isMe
                      ? 'bg-zinc-900 border-amber-400'
                      : 'bg-zinc-950 border-zinc-800'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-black shrink-0 ${
                        rank === 1
                          ? 'bg-amber-400 text-black'
                          : rank === 2
                            ? 'bg-zinc-200 text-black'
                            : rank === 3
                              ? 'bg-zinc-400 text-black'
                              : 'bg-black text-zinc-400 border border-zinc-800'
                      }`}
                    >
                      {rank}
                    </div>
                    {avatar ? (
                      <img src={avatar} alt={leader.displayName} referrerPolicy="no-referrer" className="w-9 h-9 rounded-full object-cover bg-zinc-900 border border-zinc-800 shrink-0" />
                    ) : (
                      <div className="w-9 h-9 rounded-full bg-zinc-900 border border-zinc-800 flex items-center justify-center text-xs font-black text-white shrink-0">
                        {(leader.displayName || 'V').charAt(0).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-extrabold text-white truncate">
                          {leader.displayName || 'Ambassadeur AUDIS'}
                        </span>
                        {isMe && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-400 text-[9px] font-black text-black">
                            Toi
                          </span>
                        )}
                      </div>
                      <span className="text-[10px] text-amber-400 font-semibold">
                        Niveau {tier.name}
                      </span>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <span className="text-xs font-black text-white block">
                      {leader.invitesValideesVendeur || 0} vendeur(s)
                    </span>
                    <span className="text-[10px] text-zinc-400 font-semibold">
                      {leader.totalPoints || 0} pts
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // SOUS-PAGE : BOOSTS & AVANTAGES BOUTIQUE
  // =========================================================================
  if (subPage === 'boosts') {
    const activeCount = sellerBoosts.filter((b) => !b.expiresAt || daysRemaining(b.expiresAt) > 0).length;

    return (
      <div className="space-y-4 pb-20">
        <div className="flex items-center gap-3 pb-3 border-b border-zinc-800">
          <button
            type="button"
            onClick={() => setSubPage('main')}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full bg-zinc-950 border border-zinc-800 text-zinc-200 hover:text-white cursor-pointer"
          >
            <ArrowLeft size={18} />
          </button>
          <div>
            <h2 className="text-base font-black text-white">Boosts &amp; Avantages Boutique</h2>
            <p className="text-[11px] text-amber-400 font-semibold">
              {activeCount} boost(s) réel(s) obtenu(s)
            </p>
          </div>
        </div>

        {shareToast && (
          <div className="p-2.5 rounded-xl bg-amber-400/15 border border-amber-400/40 text-amber-300 text-xs font-bold text-center">
            {shareToast}
          </div>
        )}

        <div className="p-4 rounded-2xl bg-zinc-950 border border-amber-400/30 space-y-2">
          <div className="flex items-center gap-2 text-amber-400">
            <Zap size={16} />
            <span className="text-xs font-black uppercase tracking-wider">Boosts reliés à ta vraie boutique</span>
          </div>
          <p className="text-xs text-zinc-300 leading-relaxed">
            À partir du palier <span className="text-amber-400 font-bold">Partenaire (3 vendeurs validés)</span>, chaque palier débloque un boost réel gratuit (3 à 30 jours) qui propulse un produit de ta vraie boutique en tête de l&apos;accueil AUDIS.
          </p>
        </div>

        {sellerBoosts.length === 0 ? (
          <div className="p-6 rounded-2xl bg-zinc-950 border border-zinc-800 text-center space-y-3">
            <Flame size={34} className="mx-auto text-amber-400/70" />
            <h4 className="text-sm font-black text-white">Aucun boost débloqué pour le moment</h4>
            <p className="text-xs text-zinc-400">
              Invite tes 3 premiers vendeurs validés pour débloquer ton premier boost produit de 3 jours !
            </p>
            <button
              type="button"
              onClick={() => setSubPage('main')}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-black text-xs font-black cursor-pointer"
            >
              Partager mon lien Vendeur
            </button>
          </div>
        ) : (
          <div className="space-y-2.5">
            {sellerBoosts.map((boost) => {
              const daysLeft = boost.expiresAt ? daysRemaining(boost.expiresAt) : boost.durationDays || 3;
              const isExpired = Boolean(boost.expiresAt && daysLeft <= 0);
              const isApplied = Boolean(boost.appliedServiceId);
              const isSelecting = selectingBoostId === boost.id;

              return (
                <div key={boost.id} className="p-4 rounded-2xl bg-zinc-950 border border-zinc-800 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-xs font-black text-white block">
                        {boost.label || `Boost Ambassadeur (${boost.durationDays || 3} jours)`}
                      </span>
                      <span className="text-[11px] text-zinc-400">
                        Durée : {boost.durationDays || 3} jour(s) •{' '}
                        {isExpired ? 'Expiré' : `${daysLeft} jour(s) restant(s)`}
                      </span>
                    </div>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-black border ${
                        isExpired
                          ? 'bg-zinc-900 text-zinc-500 border-zinc-800'
                          : isApplied
                            ? 'bg-amber-400 text-black border-amber-300'
                            : 'bg-amber-400/15 text-amber-300 border-amber-400/40'
                      }`}
                    >
                      {isExpired ? 'Terminé' : isApplied ? 'Actif en accueil' : 'Disponible'}
                    </span>
                  </div>

                  {isApplied && boost.appliedServiceTitle && (
                    <button
                      type="button"
                      onClick={() => boost.appliedServiceId && onSelectService?.(boost.appliedServiceId)}
                      className="w-full p-3 rounded-xl bg-amber-400/10 hover:bg-amber-400/15 border border-amber-400/35 text-xs text-amber-200 flex items-center justify-between gap-2 cursor-pointer transition-colors"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <CheckCircle2 size={14} className="text-amber-400 shrink-0" />
                        <span className="truncate">
                          Propulsé en accueil : <strong className="text-white">{boost.appliedServiceTitle}</strong>
                        </span>
                      </div>
                      {onSelectService && <ExternalLink size={13} className="text-amber-400 shrink-0" />}
                    </button>
                  )}

                  {!isExpired && !isApplied && (
                    <button
                      type="button"
                      onClick={() => setSelectingBoostId(isSelecting ? null : boost.id)}
                      className="min-h-[44px] w-full py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-black text-xs font-black cursor-pointer"
                    >
                      {isSelecting ? 'Fermer la sélection' : 'Choisir un produit de ma boutique à booster'}
                    </button>
                  )}

                  {isSelecting && (
                    <div className="p-3 rounded-xl bg-black border border-zinc-800 space-y-2">
                      <span className="text-[11px] font-bold text-amber-400 block">
                        Sélectionne une vraie annonce de ta boutique :
                      </span>
                      {loadingServices ? (
                        <p className="text-xs text-zinc-400">Chargement de tes produits...</p>
                      ) : myServices.length === 0 ? (
                        <p className="text-xs text-zinc-400">
                          Tu n&apos;as pas encore publié de produit ou service. Publie d&apos;abord une annonce depuis l&apos;onglet Publier.
                        </p>
                      ) : (
                        <div className="space-y-1.5 max-h-48 overflow-y-auto">
                          {myServices.map((srv) => (
                            <button
                              key={srv.id}
                              type="button"
                              disabled={applyingBoost}
                              onClick={() => handleApplyBoost(boost, srv)}
                              className="min-h-[44px] w-full p-2.5 rounded-xl bg-zinc-950 hover:bg-zinc-900 border border-zinc-800 flex items-center justify-between text-left cursor-pointer"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <Package size={14} className="text-amber-400 shrink-0" />
                                <span className="text-xs font-bold text-white truncate">{srv.title}</span>
                              </div>
                              <span className="text-[10px] font-black text-amber-400 shrink-0 ml-2">
                                {applyingBoost ? '...' : 'Booster'}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // SOUS-PAGE : GUIDE & MESSAGES WHATSAPP VENDEURS
  // =========================================================================
  if (subPage === 'guide') {
    return (
      <div className="space-y-4 pb-20">
        <div className="flex items-center gap-3 pb-3 border-b border-zinc-800">
          <button
            type="button"
            onClick={() => setSubPage('main')}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full bg-zinc-950 border border-zinc-800 text-zinc-200 hover:text-white cursor-pointer"
          >
            <ArrowLeft size={18} />
          </button>
          <div>
            <h2 className="text-base font-black text-white">Comment inviter des vendeurs ?</h2>
            <p className="text-[11px] text-amber-400 font-semibold">Guide pratique &amp; messages WhatsApp commerçants</p>
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-zinc-950 border border-zinc-800 space-y-3">
          <h3 className="text-xs font-black uppercase tracking-wider text-amber-400">
            Les 3 étapes pour convaincre un commerçant
          </h3>
          {[
            {
              step: '1',
              title: 'Partage ton lien Vendeur dédié (?p=vendeur)',
              desc: 'Envoie ton lien spécifique Vendeur à des boutiques, artisans, restaurateurs ou prestataires autour de toi.'
            },
            {
              step: '2',
              title: 'Aide-le à ouvrir sa vitrine',
              desc: 'Le vendeur complète sa boutique et publie ses 3 premiers produits ou sa première vidéo produit. Ses 3 premières annonces sont propulsées 3 jours.'
            },
            {
              step: '3',
              title: 'Validation réelle et récompenses boutique',
              desc: 'Une fois son activité réelle vérifiée (profil, publications, communauté et retour sur AUDIS), il est validé et ton niveau Vendeur progresse.'
            }
          ].map((s) => (
            <div key={s.step} className="flex items-start gap-3">
              <div className="w-6 h-6 rounded-full bg-amber-400/15 border border-amber-400/40 text-amber-400 text-xs font-black flex items-center justify-center shrink-0">
                {s.step}
              </div>
              <div>
                <h4 className="text-xs font-extrabold text-white">{s.title}</h4>
                <p className="text-[11px] text-zinc-400 leading-relaxed">{s.desc}</p>
              </div>
            </div>
          ))}
        </div>

        <div className="space-y-2.5">
          <h3 className="text-xs font-black uppercase tracking-wider text-amber-400 px-1">
            Messages WhatsApp Vendeurs prêts à envoyer
          </h3>
          {WHATSAPP_SELLER_TEMPLATES.map((tpl) => {
            const text = tpl.buildText(shareUrl, referralCode);
            const isCopied = copiedTemplateId === tpl.id;
            return (
              <div key={tpl.id} className="p-3.5 rounded-2xl bg-zinc-950 border border-zinc-800 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold text-white">{tpl.title}</span>
                </div>
                <p className="text-xs text-zinc-300 leading-relaxed bg-black p-2.5 rounded-xl border border-zinc-800/80">
                  {text}
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(text);
                        setCopiedTemplateId(tpl.id);
                        setTimeout(() => setCopiedTemplateId(null), 2000);
                      } catch {}
                    }}
                    className="min-h-[44px] py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-bold text-white flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    {isCopied ? <Check size={14} className="text-amber-400" /> : <Copy size={14} />}
                    <span>{isCopied ? 'Copié' : 'Copier'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleShareWhatsApp(text)}
                    className="min-h-[44px] py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-black text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <MessageCircle size={14} />
                    <span>Envoyer WhatsApp</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // =========================================================================
  // SOUS-PAGE : RÉDUCTIONS SUR MES PRODUITS (PROMOS AMBASSADEUR VENDEUR)
  // =========================================================================
  if (subPage === 'discounts') {
    const activePromosCount = myServices.filter((s) => Number(s.ambassadorDiscountPercent || 0) > 0).length;
    return (
      <div className="space-y-4 pb-20">
        <div className="flex items-center gap-3 pb-3 border-b border-zinc-800">
          <button
            type="button"
            onClick={() => setSubPage('main')}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full bg-zinc-950 border border-zinc-800 text-zinc-200 hover:text-white cursor-pointer"
          >
            <ArrowLeft size={18} />
          </button>
          <div>
            <h2 className="text-base font-black text-white">Réductions sur mes produits</h2>
            <p className="text-[11px] text-amber-400 font-semibold">
              {activePromosCount} promo(s) active(s) sur {myServices.length} produit(s)
            </p>
          </div>
        </div>

        {shareToast && (
          <div className="p-2.5 rounded-xl bg-amber-400/15 border border-amber-400/40 text-amber-300 text-xs font-bold text-center">
            {shareToast}
          </div>
        )}

        <div className="p-3.5 rounded-2xl bg-zinc-950 border border-amber-400/30 space-y-1">
          <p className="text-xs text-zinc-200 leading-relaxed">
            Choisis un ou plusieurs de tes propres produits et applique une réduction (<strong className="text-amber-400">-5%, -10%, -20%</strong> ou ton propre pourcentage). Ces produits apparaîtront automatiquement avec leur remise dans l&apos;espace <strong className="text-white">Ambassadeur Client</strong> et partout dans AUDIS.
          </p>
        </div>

        {loadingServices ? (
          <div className="space-y-2.5">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-24 rounded-2xl bg-zinc-950 border border-zinc-800 animate-pulse" />
            ))}
          </div>
        ) : myServices.length === 0 ? (
          <div className="p-7 rounded-2xl bg-zinc-950 border border-zinc-800 text-center space-y-2">
            <Package size={32} className="mx-auto text-zinc-600" />
            <p className="text-sm font-bold text-white">Aucun produit publié dans ta boutique</p>
            <p className="text-xs text-zinc-400">
              Publie d&apos;abord un produit ou service pour pouvoir lui appliquer une réduction Ambassadeur.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {myServices.map((srv) => {
              const currentPct = Math.max(0, Math.min(90, Math.round(Number(srv.ambassadorDiscountPercent || 0))));
              const basePrice = Math.max(0, Number(srv.price) || 0);
              const discountedPrice = currentPct > 0
                ? Math.max(0, Math.round(basePrice * (1 - currentPct / 100) * 100) / 100)
                : basePrice;
              const imgSrc = srv.imageKeys?.[0] || srv.imageUrl;
              const customVal = customDiscountInputs[srv.id] ?? '';
              const isSaving = savingDiscountId === srv.id;

              return (
                <div key={srv.id} className="p-3.5 rounded-2xl bg-zinc-950 border border-zinc-800 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {imgSrc ? (
                        <img
                          src={getWorkerMediaUrl(imgSrc, currentUserId)}
                          alt={srv.title}
                          referrerPolicy="no-referrer"
                          className="w-12 h-12 rounded-xl object-cover bg-zinc-900 shrink-0"
                        />
                      ) : (
                        <div className="w-12 h-12 rounded-xl bg-zinc-900 flex items-center justify-center text-amber-400 shrink-0">
                          <Package size={18} />
                        </div>
                      )}
                      <div className="min-w-0">
                        <h4 className="text-xs font-extrabold text-white truncate">{srv.title}</h4>
                        <div className="flex items-center gap-2 mt-0.5 tabular-nums">
                          {currentPct > 0 ? (
                            <>
                              <span className="text-[11px] text-zinc-500 line-through">
                                {basePrice} {srv.currency || 'USD'}
                              </span>
                              <span className="text-xs font-black text-amber-400">
                                {discountedPrice} {srv.currency || 'USD'}
                              </span>
                            </>
                          ) : (
                            <span className="text-xs font-bold text-zinc-300">
                              {basePrice} {srv.currency || 'USD'}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {currentPct > 0 ? (
                      <span className="px-2.5 py-1 rounded-full bg-amber-400 text-black text-[11px] font-black shrink-0">
                        -{currentPct}%
                      </span>
                    ) : (
                      <span className="px-2.5 py-1 rounded-full bg-zinc-900 border border-zinc-800 text-zinc-400 text-[10px] font-bold shrink-0">
                        Prix normal
                      </span>
                    )}
                  </div>

                  {/* Choix rapides -5%, -10%, -20% + Retirer */}
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {[5, 10, 20].map((pct) => (
                      <button
                        key={pct}
                        type="button"
                        disabled={isSaving}
                        onClick={() => handleSaveProductDiscount(srv, pct)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-black cursor-pointer transition-all ${
                          currentPct === pct
                            ? 'bg-amber-400 text-black'
                            : 'bg-black border border-zinc-800 text-zinc-200 hover:border-amber-400/50'
                        }`}
                      >
                        -{pct}%
                      </button>
                    ))}
                    {currentPct > 0 && (
                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={() => handleSaveProductDiscount(srv, 0)}
                        className="px-3 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-300 text-xs font-bold cursor-pointer"
                      >
                        Retirer
                      </button>
                    )}
                  </div>

                  {/* Pourcentage libre écrit par le vendeur */}
                  <div className="flex items-center gap-2 pt-1">
                    <div className="relative flex-1">
                      <input
                        type="number"
                        min={1}
                        max={90}
                        inputMode="numeric"
                        value={customVal}
                        onChange={(e) =>
                          setCustomDiscountInputs((prev) => ({
                            ...prev,
                            [srv.id]: e.target.value
                          }))
                        }
                        placeholder="Autre % (ex : 15 ou 25)"
                        className="w-full px-3 py-2 rounded-xl bg-black border border-zinc-800 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-amber-400"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={isSaving || !customVal || Number(customVal) <= 0 || Number(customVal) > 90}
                      onClick={() => handleSaveProductDiscount(srv, Number(customVal))}
                      className="px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-40 text-black text-xs font-black cursor-pointer shrink-0"
                    >
                      {isSaving ? '...' : 'Appliquer'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // PAGE PRINCIPALE : PROGRAMME AMBASSADEUR VENDEUR (NOIR / BLANC / GRIS + OR)
  // =========================================================================
  const unlockedTiers = VENDEUR_TIER_DEFINITIONS.filter(
    (t) => t.minValidated > 0 && validatedCount >= t.minValidated && totalPoints >= t.minPoints
  );
  const upcomingTiers = VENDEUR_TIER_DEFINITIONS.filter(
    (t) => validatedCount < t.minValidated || totalPoints < t.minPoints
  );

  return (
    <div className="space-y-4 pb-20">
      {/* Header */}
      <div className="flex items-center justify-between pb-3 border-b border-zinc-800">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBackToHub}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full bg-zinc-950 border border-zinc-800 text-zinc-200 hover:text-white cursor-pointer"
          >
            <ArrowLeft size={18} />
          </button>
          <div>
            <span className="text-[10px] font-black uppercase tracking-wider text-amber-400 block">
              Programme Ambassadeur Vendeur
            </span>
            <h2 className="text-base font-black text-white flex items-center gap-2">
              <span>Niveau {currentTier.name}</span>
            </h2>
          </div>
        </div>
        <span className={`px-2.5 py-1 rounded-full text-[10px] font-black border ${currentTier.badgeColor}`}>
          {currentTier.name}
        </span>
      </div>

      {/* Hero Vertical Editorial Photo */}
      <div className="relative h-56 w-full rounded-3xl overflow-hidden border border-zinc-800 bg-zinc-950">
        {!heroImgFailed ? (
          <img
            src={vendeurHeroImg}
            alt="Ambassadeur Vendeur AUDIS"
            referrerPolicy="no-referrer"
            onError={() => setHeroImgFailed(true)}
            className="w-full h-full object-cover object-top"
          />
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-zinc-900 via-black to-zinc-950" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black via-black/45 to-transparent" />
        <div className="absolute bottom-3.5 left-4 right-4 flex items-end justify-between gap-2">
          <div>
            <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider text-amber-400">
              <Store size={11} />
              <span>Réseau de Boutiques Réelles</span>
            </span>
            <p className="text-sm font-black text-white leading-snug">
              Parraine des commerçants, booste tes propres produits en accueil.
            </p>
          </div>
        </div>
      </div>

      {shareToast && (
        <div className="p-2.5 rounded-xl bg-amber-400/15 border border-amber-400/40 text-amber-300 text-xs font-bold text-center">
          {shareToast}
        </div>
      )}

      {/* Statistiques Vendeur Hero */}
      <div className="p-4 rounded-3xl bg-zinc-950 border border-amber-400/35 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <span className="text-[11px] font-semibold text-zinc-400 block">Vendeurs validés</span>
            <span className="text-3xl font-black text-white">{validatedCount}</span>
          </div>
          <div className="text-right">
            <span className="text-[11px] font-semibold text-zinc-400 block">Points totaux</span>
            <span className="text-xl font-black text-amber-400">{totalPoints} pts</span>
          </div>
        </div>

        {/* Barre de progression vers le prochain niveau Vendeur */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] gap-2">
            <span className="font-bold text-zinc-200">
              {nextTier
                ? `Prochain niveau : ${nextTier.name} (${nextTier.minValidated} vendeurs · ${nextTier.minPoints} pts)`
                : 'Palier maximum Légende atteint !'}
            </span>
            <span className="font-black text-amber-400 tabular-nums shrink-0">
              {nextTier ? `${validatedCount}/${nextTier.minValidated} · ${totalPoints}/${nextTier.minPoints}` : '100%'}
            </span>
          </div>
          <div className="w-full h-2.5 rounded-full bg-black overflow-hidden border border-zinc-800">
            <div
              className="h-full rounded-full bg-amber-400 transition-all duration-500"
              style={{ width: `${progressPct > 0 ? Math.max(4, progressPct) : 0}%` }}
            />
          </div>
          {nextTier && (
            <p className="text-[10px] text-zinc-400">
              Encore {missingForNext > 0 ? `${missingForNext} vendeur(s) validé(s)` : ''}
              {missingForNext > 0 && missingPointsForNext > 0 ? ' et ' : ''}
              {missingPointsForNext > 0 ? `${missingPointsForNext} pts` : ''} pour débloquer le niveau {nextTier.name} (max {maxVendeurInvites}).
            </p>
          )}
        </div>
      </div>

      {/* Lien de parrainage existant (?p=vendeur) */}
      <div className="p-4 rounded-2xl bg-zinc-950 border border-zinc-800 space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-black text-white">Ton lien de parrainage Vendeur</span>
          <span className="text-[10px] font-mono font-bold text-amber-400 bg-black px-2 py-0.5 rounded-full border border-amber-400/35">
            {referralCode}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex-1 min-w-0 px-3 py-2.5 rounded-xl bg-black border border-zinc-800 text-xs font-mono text-amber-300 truncate">
            {displayLink}
          </div>
          <button
            type="button"
            onClick={handleCopyLink}
            className="min-h-[44px] shrink-0 px-3.5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-black text-xs font-black flex items-center gap-1.5 cursor-pointer"
          >
            {copiedLink ? <Check size={14} /> : <Copy size={14} />}
            <span>{copiedLink ? 'Copié' : 'Copier'}</span>
          </button>
        </div>

        <p className="text-[11px] text-zinc-400 leading-relaxed">
          Chaque commerçant inscrit via ce lien reçoit le badge <strong className="text-white">Nouveau - Parrainé</strong> + <strong className="text-amber-400">3 annonces propulsées 3 jours</strong>.
        </p>

        {/* Boutons sociaux monochromes + Or */}
        <div className="grid grid-cols-5 gap-1.5 pt-1">
          <button
            type="button"
            onClick={handleNativeShare}
            className="min-h-[48px] py-2 px-1 rounded-xl bg-black hover:bg-zinc-900 border border-zinc-800 text-[10px] font-bold text-zinc-200 flex flex-col items-center justify-center gap-1 cursor-pointer"
          >
            <Share2 size={14} className="text-amber-400" />
            <span>Partager</span>
          </button>
          <button
            type="button"
            onClick={() => handleShareWhatsApp()}
            className="min-h-[48px] py-2 px-1 rounded-xl bg-black hover:bg-zinc-900 border border-zinc-800 text-[10px] font-bold text-zinc-200 flex flex-col items-center justify-center gap-1 cursor-pointer"
          >
            <MessageCircle size={14} className="text-amber-400" />
            <span>WhatsApp</span>
          </button>
          <button
            type="button"
            onClick={handleShareFacebook}
            className="min-h-[48px] py-2 px-1 rounded-xl bg-black hover:bg-zinc-900 border border-zinc-800 text-[10px] font-bold text-zinc-200 flex flex-col items-center justify-center gap-1 cursor-pointer"
          >
            <Sparkles size={14} className="text-zinc-300" />
            <span>Facebook</span>
          </button>
          <button
            type="button"
            onClick={handleShareTelegram}
            className="min-h-[48px] py-2 px-1 rounded-xl bg-black hover:bg-zinc-900 border border-zinc-800 text-[10px] font-bold text-zinc-200 flex flex-col items-center justify-center gap-1 cursor-pointer"
          >
            <Send size={14} className="text-zinc-300" />
            <span>Telegram</span>
          </button>
          <button
            type="button"
            onClick={handleShareMessenger}
            className="min-h-[48px] py-2 px-1 rounded-xl bg-black hover:bg-zinc-900 border border-zinc-800 text-[10px] font-bold text-zinc-200 flex flex-col items-center justify-center gap-1 cursor-pointer"
          >
            <MessageCircle size={14} className="text-zinc-300" />
            <span>Messenger</span>
          </button>
        </div>
      </div>

      {/* Navigation vers les 4 sous-pages fonctionnelles */}
      <div className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={() => setSubPage('vendors')}
          className="min-h-[76px] p-3.5 rounded-2xl bg-zinc-950 hover:bg-zinc-900 border border-zinc-800 text-left space-y-1 cursor-pointer transition-colors"
        >
          <div className="flex items-center justify-between">
            <Store size={18} className="text-amber-400" />
            <ChevronRight size={15} className="text-zinc-500" />
          </div>
          <span className="text-xs font-black text-white block">Mes vendeurs invités</span>
          <span className="text-[10px] text-zinc-400">{sellerReferrals.length} boutique(s) suivie(s)</span>
        </button>

        <button
          type="button"
          onClick={() => setSubPage('leaderboard')}
          className="min-h-[76px] p-3.5 rounded-2xl bg-zinc-950 hover:bg-zinc-900 border border-zinc-800 text-left space-y-1 cursor-pointer transition-colors"
        >
          <div className="flex items-center justify-between">
            <Trophy size={18} className="text-amber-400" />
            <ChevronRight size={15} className="text-zinc-500" />
          </div>
          <span className="text-xs font-black text-white block">Classement Vendeurs</span>
          <span className="text-[10px] text-zinc-400">Top 50 Ambassadeurs</span>
        </button>

        <button
          type="button"
          onClick={() => setSubPage('boosts')}
          className="min-h-[76px] p-3.5 rounded-2xl bg-zinc-950 hover:bg-zinc-900 border border-zinc-800 text-left space-y-1 cursor-pointer transition-colors"
        >
          <div className="flex items-center justify-between">
            <Zap size={18} className="text-amber-400" />
            <ChevronRight size={15} className="text-zinc-500" />
          </div>
          <span className="text-xs font-black text-white block">Boosts Boutique</span>
          <span className="text-[10px] text-zinc-400">{sellerBoosts.length} avantage(s) gagné(s)</span>
        </button>

        <button
          type="button"
          onClick={() => setSubPage('discounts')}
          className="col-span-2 min-h-[76px] p-3.5 rounded-2xl bg-zinc-950 hover:bg-zinc-900 border border-amber-400/40 text-left space-y-1 cursor-pointer transition-colors"
        >
          <div className="flex items-center justify-between">
            <Tag size={18} className="text-amber-400" />
            <ChevronRight size={15} className="text-zinc-500" />
          </div>
          <span className="text-xs font-black text-white block">Réductions sur mes produits</span>
          <span className="text-[10px] text-zinc-400">
            Propose -5%, -10%, -20% ou un % libre sur tes produits pour les Ambassadeurs
          </span>
        </button>

        <button
          type="button"
          onClick={() => setSubPage('guide')}
          className="col-span-2 min-h-[72px] p-3.5 rounded-2xl bg-zinc-950 hover:bg-zinc-900 border border-zinc-800 text-left space-y-1 cursor-pointer transition-colors"
        >
          <div className="flex items-center justify-between">
            <HelpCircle size={18} className="text-amber-400" />
            <ChevronRight size={15} className="text-zinc-500" />
          </div>
          <span className="text-xs font-black text-white block">Guide &amp; WhatsApp</span>
          <span className="text-[10px] text-zinc-400">3 modèles commerçants</span>
        </button>
      </div>

      {/* Liste des 6 niveaux Ambassadeur Vendeur */}
      <div className="p-4 rounded-2xl bg-zinc-950 border border-zinc-800 space-y-3">
        <div className="flex items-center gap-2">
          <Crown size={16} className="text-amber-400" />
          <h3 className="text-xs font-black uppercase tracking-wider text-white">
            Les 6 niveaux Ambassadeur Vendeur
          </h3>
        </div>
        <div className="space-y-2">
          {VENDEUR_TIER_DEFINITIONS.map((tier) => {
            const isUnlocked = validatedCount >= tier.minValidated && totalPoints >= tier.minPoints;
            const isCurrent = currentTier.id === tier.id;
            return (
              <div
                key={tier.id}
                className={`p-3 rounded-xl border transition-all ${
                  isCurrent
                    ? 'bg-zinc-900 border-amber-400'
                    : isUnlocked
                      ? 'bg-zinc-900/60 border-amber-400/35'
                      : 'bg-black border-zinc-800/90 opacity-85'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {isUnlocked ? (
                      <CheckCircle2 size={15} className="text-amber-400 shrink-0" />
                    ) : (
                      <Lock size={14} className="text-zinc-500 shrink-0" />
                    )}
                    <span className="text-xs font-black text-white">{tier.name}</span>
                    {isCurrent && (
                      <span className="px-2 py-0.5 rounded-full text-[9px] font-black bg-amber-400 text-black">
                        Actuel
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] font-bold text-amber-400 tabular-nums">
                    {tier.minValidated} vendeur{tier.minValidated > 1 ? 's' : ''} · {tier.minPoints} pts
                  </span>
                </div>
                <ul className="mt-1.5 space-y-0.5 pl-5">
                  {tier.rewards.map((rw, idx) => (
                    <li key={idx} className="text-[11px] text-zinc-300 list-disc">
                      {rw}
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      </div>

      {/* Récompenses débloquées vs à débloquer */}
      <div className="p-4 rounded-2xl bg-zinc-950 border border-zinc-800 space-y-3">
        <div className="flex items-center gap-2">
          <Gift size={16} className="text-amber-400" />
          <h3 className="text-xs font-black uppercase tracking-wider text-white">
            Avantages Boutique &amp; Visibilité
          </h3>
        </div>

        <div className="space-y-2">
          <span className="text-[11px] font-bold text-amber-400 block">Débloqués</span>
          {unlockedTiers.length === 0 ? (
            <p className="text-xs text-zinc-400">
              Invite {VENDEUR_TIER_DEFINITIONS[1].minValidated} vendeurs validés et cumule {VENDEUR_TIER_DEFINITIONS[1].minPoints} pts pour activer ton badge Ambassadeur Vendeur {VENDEUR_TIER_DEFINITIONS[1].name} et gagner +{VENDEUR_TIER_DEFINITIONS[1].pointsOnReach} points.
            </p>
          ) : (
            unlockedTiers.flatMap((t) => t.rewards).map((rw, i) => (
              <div key={i} className="flex items-center gap-2 text-xs text-zinc-200 bg-amber-400/10 border border-amber-400/30 px-3 py-2 rounded-xl">
                <ShieldCheck size={14} className="text-amber-400 shrink-0" />
                <span>{rw}</span>
              </div>
            ))
          )}
        </div>

        {upcomingTiers.length > 0 && (
          <div className="space-y-2 pt-2 border-t border-zinc-800">
            <span className="text-[11px] font-bold text-zinc-400 block">Prochains paliers à débloquer</span>
            {upcomingTiers.slice(0, 2).map((t) => (
              <div key={t.id} className="p-2.5 rounded-xl bg-black border border-zinc-800 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <span className="text-xs font-bold text-zinc-200 block">{t.name}</span>
                  <span className="text-[11px] text-zinc-400 truncate block">{t.rewards[0]}</span>
                </div>
                <span className="text-[10px] font-black text-amber-400 shrink-0 tabular-nums">
                  {t.minValidated} validés · {t.minPoints} pts
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default AmbassadorVendeurView;

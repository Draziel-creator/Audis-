import React, { useState, useEffect } from 'react';
import {
  ArrowLeft,
  Award,
  Check,
  CheckCircle2,
  ChevronRight,
  Copy,
  Crown,
  Gift,
  HelpCircle,
  Lock,
  MessageCircle,
  Send,
  Share2,
  ShoppingBag,
  Sparkles,
  Tag,
  Trophy,
  Users
} from 'lucide-react';
import { AmbassadorProfileDoc, ReferralItem, ServiceItem, UserProfile } from '../../types';
import {
  buildDisplayInviteLink,
  buildShareableInviteUrl,
  CLIENT_AMBASSADOR_TIERS,
  computeEffectiveServicePricing,
  fetchSellerDiscountedServices,
  getClientAmbassadorDiscountPercent,
  getClientTierForCount,
  getNextClientTier,
  shareInviteLinkNative,
  subscribeToClientLeaderboardTop50,
  WHATSAPP_INVITE_TEMPLATES
} from '../../services/ambassadorService';
import { getWorkerMediaUrl } from '../../services/r2StorageService';
import clientHeroImg from '../../assets/images/ambassador_client_hero_1795423232075.jpg';

interface AmbassadorClientViewProps {
  currentUserId: string;
  userProfile: UserProfile | null;
  ambassadorDoc: AmbassadorProfileDoc | null;
  referrals: ReferralItem[];
  referralCode: string;
  onBackToHub: () => void;
  onSelectService?: (serviceId: string) => void;
}

type ClientSubPage = 'main' | 'invitations' | 'leaderboard' | 'guide';

export const AmbassadorClientView: React.FC<AmbassadorClientViewProps> = ({
  currentUserId,
  userProfile,
  ambassadorDoc,
  referrals,
  referralCode,
  onBackToHub,
  onSelectService
}) => {
  const [subPage, setSubPage] = useState<ClientSubPage>('main');
  const [copiedLink, setCopiedLink] = useState(false);
  const [shareToast, setShareToast] = useState<string | null>(null);
  const [inviteFilter, setInviteFilter] = useState<'all' | 'valide' | 'actif' | 'inscrit'>('all');
  const [leaderboard, setLeaderboard] = useState<AmbassadorProfileDoc[]>([]);
  const [loadingLeaderboard, setLoadingLeaderboard] = useState(false);
  const [copiedTemplateId, setCopiedTemplateId] = useState<string | null>(null);
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [realProducts, setRealProducts] = useState<ServiceItem[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(false);

  // Strict real metrics (0 at start, no synthetic floors)
  const clientReferrals = referrals.filter(
    (r) => r.filleulId !== currentUserId && r.programmeOrigine !== 'vendeur'
  );
  const validatedCount = clientReferrals.filter(
    (r) => r.statut === 'valide' || r.status === 'validated'
  ).length;

  const totalPoints = Math.max(
    0,
    ambassadorDoc?.totalPoints ?? userProfile?.totalPoints ?? 0
  );

  const currentTier = getClientTierForCount(validatedCount, totalPoints);
  const nextTier = getNextClientTier(validatedCount, totalPoints);
  const missingForNext = nextTier ? Math.max(0, nextTier.minValidated - validatedCount) : 0;
  const missingPointsForNext = nextTier ? Math.max(0, nextTier.minPoints - totalPoints) : 0;
  const inviteProgressPct = nextTier
    ? Math.min(100, Math.round((validatedCount / Math.max(1, nextTier.minValidated)) * 100))
    : 100;
  const pointsProgressPct = nextTier && nextTier.minPoints > 0
    ? Math.min(100, Math.round((totalPoints / nextTier.minPoints) * 100))
    : 100;
  const progressPct = nextTier ? Math.round((inviteProgressPct + pointsProgressPct) / 2) : 100;
  const unlockedDiscountPct = getClientAmbassadorDiscountPercent({
    ...userProfile,
    referralCount: validatedCount,
    totalPoints
  });
  const firstDiscountTier = CLIENT_AMBASSADOR_TIERS.find((t) => (t.discountPercent || 0) > 0) || CLIENT_AMBASSADOR_TIERS[3];
  const maxClientInvites = CLIENT_AMBASSADOR_TIERS[CLIENT_AMBASSADOR_TIERS.length - 1].minValidated;

  const displayLink = buildDisplayInviteLink(referralCode, 'client');
  const shareUrl = buildShareableInviteUrl(referralCode, 'client');
  const defaultShareText = `Rejoins-moi sur AUDIS pour découvrir des vidéos, boutiques et services près de chez nous ! Utilise mon lien : ${shareUrl} (Code : ${referralCode})`;

  useEffect(() => {
    if (subPage !== 'leaderboard') return;
    setLoadingLeaderboard(true);
    const unsub = subscribeToClientLeaderboardTop50((items) => {
      setLeaderboard(items);
      setLoadingLeaderboard(false);
    });
    return () => unsub();
  }, [subPage]);

  useEffect(() => {
    if (subPage !== 'main') return;
    setLoadingProducts(true);
    fetchSellerDiscountedServices(12)
      .then((list) => setRealProducts(list))
      .finally(() => setLoadingProducts(false));
  }, [subPage]);

  const showTempToast = (msg: string) => {
    setShareToast(msg);
    setTimeout(() => setShareToast(null), 2600);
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
      title: 'Rejoins-moi sur AUDIS',
      text: `Découvre AUDIS avec mon invitation (Code : ${referralCode})`,
      url: shareUrl
    });
    if (res === 'copied') {
      showTempToast('Lien copié dans le presse-papiers !');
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
      `https://t.me/share/url?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent(`Rejoins-moi sur AUDIS ! Code : ${referralCode}`)}`,
      '_blank'
    );
  };

  const handleShareMessenger = async () => {
    const messengerDeepLink = `fb-messenger://share/?link=${encodeURIComponent(shareUrl)}`;
    try {
      window.location.href = messengerDeepLink;
    } catch {}
    try {
      await navigator.clipboard.writeText(defaultShareText);
      showTempToast('Lien copié pour Messenger !');
    } catch {}
  };

  const unlockedTiers = CLIENT_AMBASSADOR_TIERS.filter(
    (t) => t.minValidated > 0 && validatedCount >= t.minValidated && totalPoints >= t.minPoints
  );
  const upcomingTiers = CLIENT_AMBASSADOR_TIERS.filter(
    (t) => validatedCount < t.minValidated || totalPoints < t.minPoints
  );

  const formatReferralDate = (item: ReferralItem): string => {
    const raw = item.dateInscription || item.createdAt;
    try {
      const ms = raw?.toMillis ? raw.toMillis() : raw?.seconds ? raw.seconds * 1000 : new Date(raw).getTime();
      if (!ms || isNaN(ms)) return 'Récent';
      return new Date(ms).toLocaleDateString('fr-FR', {
        day: '2-digit',
        month: 'short',
        year: 'numeric'
      });
    } catch {
      return 'Récent';
    }
  };

  const resolveStatut = (item: ReferralItem): 'valide' | 'actif' | 'inscrit' => {
    if (item.statut === 'valide' || item.status === 'validated') return 'valide';
    if (item.statut === 'actif') return 'actif';
    return 'inscrit';
  };

  // ==========================================
  // SUB-PAGE 1 : MES INVITATIONS
  // ==========================================
  if (subPage === 'invitations') {
    const filteredList = referrals.filter((r) => {
      if (r.filleulId === currentUserId) return false;
      if (inviteFilter === 'all') return true;
      return resolveStatut(r) === inviteFilter;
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
            <h2 className="text-base font-black text-white">Mes invitations</h2>
            <p className="text-[11px] text-amber-400 font-semibold">
              {referrals.length} invité(s) réel(s)
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {(
            [
              { id: 'all', label: `Tous (${referrals.length})` },
              {
                id: 'valide',
                label: `Validés (${referrals.filter((r) => resolveStatut(r) === 'valide').length})`
              },
              {
                id: 'actif',
                label: `Actifs (${referrals.filter((r) => resolveStatut(r) === 'actif').length})`
              },
              {
                id: 'inscrit',
                label: `Inscrits (${referrals.filter((r) => resolveStatut(r) === 'inscrit').length})`
              }
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setInviteFilter(tab.id)}
              className={`px-3 py-1.5 rounded-xl text-[11px] font-bold whitespace-nowrap cursor-pointer transition-all ${
                inviteFilter === tab.id
                  ? 'bg-amber-400 text-black'
                  : 'bg-zinc-950 text-zinc-400 border border-zinc-800 hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {filteredList.length === 0 ? (
          <div className="p-8 rounded-3xl bg-zinc-950 border border-zinc-800 text-center space-y-2">
            <Users size={28} className="mx-auto text-amber-400/70" />
            <p className="text-xs font-bold text-white">
              Tu n&apos;as encore invité personne. Partage ton lien pour commencer.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredList.map((item) => {
              const st = resolveStatut(item);
              const cond = item.conditions;
              const cond1 = Boolean(cond?.profilComplet);
              const vidCount = cond?.videosVues || 0;
              const prodCount = cond?.produitsDecouverts || 0;
              const cond2 = vidCount >= 3 || prodCount >= 5;
              const followCount = cond?.personnesSuivies || 0;
              const cond3 = followCount >= 3;
              const cond4 = Boolean(cond?.estRevenuLendemain);

              return (
                <div
                  key={item.id}
                  className="p-3.5 rounded-2xl bg-zinc-950 border border-zinc-800 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {item.filleulPhoto ? (
                        <img
                          src={getWorkerMediaUrl(item.filleulPhoto, item.filleulId)}
                          alt={item.filleulName}
                          referrerPolicy="no-referrer"
                          className="w-10 h-10 rounded-full object-cover bg-zinc-900 shrink-0 border border-zinc-700"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-full bg-zinc-900 border border-zinc-700 flex items-center justify-center text-sm font-black text-amber-400 shrink-0">
                          {item.filleulName?.charAt(0)?.toUpperCase() || 'A'}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-xs">
                          <span className="font-bold text-white truncate">
                            {item.filleulName || 'Membre AUDIS'}
                          </span>
                          <span className="text-zinc-500">·</span>
                          <span className="text-[10px] text-amber-400 font-semibold">
                            {item.programmeOrigine === 'vendeur' ? 'Vendeur' : 'Client'}
                          </span>
                        </div>
                        <span className="text-[10px] text-zinc-500 block">
                          Inscrit le {formatReferralDate(item)}
                        </span>
                      </div>
                    </div>

                    <span
                      className={`px-2.5 py-1 rounded-full text-[10px] font-extrabold shrink-0 border ${
                        st === 'valide'
                          ? 'bg-amber-400 text-black border-amber-300'
                          : st === 'actif'
                            ? 'bg-amber-400/15 text-amber-300 border-amber-400/40'
                            : 'bg-zinc-900 text-zinc-400 border-zinc-700'
                      }`}
                    >
                      {st === 'valide' ? 'Validé' : st === 'actif' ? 'Actif' : 'Inscrit'}
                    </span>
                  </div>

                  {/* 4 Real Validation Conditions */}
                  <div className="grid grid-cols-2 gap-1.5 pt-2 border-t border-zinc-900">
                    <div
                      className={`px-2.5 py-1.5 rounded-xl text-[10px] flex items-center gap-1.5 border ${
                        cond1
                          ? 'bg-amber-400/10 border-amber-400/35 text-amber-300'
                          : 'bg-black border-zinc-800 text-zinc-400'
                      }`}
                    >
                      <CheckCircle2 size={12} className="shrink-0" />
                      <span className="truncate">Profil complet</span>
                    </div>
                    <div
                      className={`px-2.5 py-1.5 rounded-xl text-[10px] flex items-center gap-1.5 border ${
                        cond2
                          ? 'bg-amber-400/10 border-amber-400/35 text-amber-300'
                          : 'bg-black border-zinc-800 text-zinc-400'
                      }`}
                    >
                      <CheckCircle2 size={12} className="shrink-0" />
                      <span className="truncate">
                        {vidCount >= 3 ? `${vidCount}/3 vidéos` : `${Math.min(3, vidCount)}/3 vid • ${Math.min(5, prodCount)}/5 prod`}
                      </span>
                    </div>
                    <div
                      className={`px-2.5 py-1.5 rounded-xl text-[10px] flex items-center gap-1.5 border ${
                        cond3
                          ? 'bg-amber-400/10 border-amber-400/35 text-amber-300'
                          : 'bg-black border-zinc-800 text-zinc-400'
                      }`}
                    >
                      <CheckCircle2 size={12} className="shrink-0" />
                      <span className="truncate">Suivis ({Math.min(3, followCount)}/3)</span>
                    </div>
                    <div
                      className={`px-2.5 py-1.5 rounded-xl text-[10px] flex items-center gap-1.5 border ${
                        cond4
                          ? 'bg-amber-400/10 border-amber-400/35 text-amber-300'
                          : 'bg-black border-zinc-800 text-zinc-400'
                      }`}
                    >
                      <CheckCircle2 size={12} className="shrink-0" />
                      <span className="truncate">Retour lendemain</span>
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

  // ==========================================
  // SUB-PAGE 2 : CLASSEMENT AMBASSADEURS CLIENTS
  // ==========================================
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
            <h2 className="text-base font-black text-white">Classement Ambassadeurs Clients</h2>
            <p className="text-[11px] text-amber-400 font-semibold">
              Top 50 par invités validés réels
            </p>
          </div>
        </div>

        <div className="p-3.5 rounded-2xl bg-zinc-950 border border-amber-400/35 flex items-center justify-between">
          <div>
            <span className="text-[10px] uppercase font-bold text-amber-400 block">Ta position actuelle</span>
            <span className="text-sm font-black text-white">
              {myRankIndex >= 0 ? `#${myRankIndex + 1} sur ${leaderboard.length}` : 'Hors classement pour le moment'}
            </span>
          </div>
          <div className="text-right tabular-nums">
            <span className="text-xs font-black text-amber-400 block">{validatedCount} validé(s)</span>
            <span className="text-[11px] text-zinc-400">{totalPoints} pts</span>
          </div>
        </div>

        {loadingLeaderboard ? (
          <div className="space-y-2.5">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-14 rounded-2xl bg-zinc-950 border border-zinc-800 animate-pulse" />
            ))}
          </div>
        ) : leaderboard.length === 0 ? (
          <div className="p-8 rounded-3xl bg-zinc-950 border border-zinc-800 text-center space-y-2">
            <Trophy size={28} className="mx-auto text-amber-400" />
            <p className="text-xs font-bold text-white">
              Personne n&apos;a encore invité. Sois le premier.
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {leaderboard.map((entry, idx) => {
              const rank = idx + 1;
              const isMe = entry.userId === currentUserId;
              const tier = getClientTierForCount(entry.invitesValideesClient || 0);

              return (
                <div
                  key={entry.userId}
                  className={`p-3 rounded-2xl border flex items-center justify-between gap-2.5 ${
                    isMe
                      ? 'bg-zinc-900 border-amber-400'
                      : 'bg-zinc-950 border-zinc-800'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-8 h-8 rounded-xl flex items-center justify-center text-xs font-black shrink-0 ${
                        rank === 1
                          ? 'bg-amber-400 text-black'
                          : rank <= 3
                            ? 'bg-zinc-800 text-amber-400 border border-amber-400/40'
                            : 'bg-black text-zinc-400 border border-zinc-800'
                      }`}
                    >
                      {rank <= 3 ? <Crown size={14} /> : `#${rank}`}
                    </div>

                    {entry.photoURL ? (
                      <img
                        src={getWorkerMediaUrl(entry.photoURL, entry.userId)}
                        alt={entry.displayName}
                        referrerPolicy="no-referrer"
                        className="w-9 h-9 rounded-full object-cover bg-zinc-900 shrink-0"
                      />
                    ) : (
                      <div className="w-9 h-9 rounded-full bg-zinc-900 border border-zinc-700 text-zinc-200 font-bold text-xs flex items-center justify-center shrink-0">
                        {entry.displayName?.charAt(0) || 'A'}
                      </div>
                    )}

                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-bold text-white truncate">
                          {entry.displayName || 'Membre AUDIS'}
                        </span>
                        {isMe && (
                          <span className="text-[9px] font-black px-1.5 py-0.5 rounded bg-amber-400 text-black">
                            TOI
                          </span>
                        )}
                      </div>
                      <span className="text-[10px] text-amber-400 font-semibold block">
                        {tier.name} · {entry.totalPoints || 0} pts
                      </span>
                    </div>
                  </div>

                  <div className="text-right shrink-0 tabular-nums">
                    <span className="text-xs font-black text-white block">
                      {entry.invitesValideesClient || 0}
                    </span>
                    <span className="text-[9px] text-zinc-500 uppercase font-bold">Validés</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // ==========================================
  // SUB-PAGE 3 : COMMENT INVITER ?
  // ==========================================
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
            <h2 className="text-base font-black text-white">Comment inviter ?</h2>
            <p className="text-[11px] text-amber-400 font-semibold">
              Guide rapide et 3 messages WhatsApp prêts à copier
            </p>
          </div>
        </div>

        <div className="p-4 rounded-3xl bg-zinc-950 border border-zinc-800 space-y-3">
          <h3 className="text-xs font-black uppercase tracking-wider text-amber-400">
            Comment une invitation est validée ?
          </h3>
          <div className="space-y-2.5 text-xs text-zinc-300">
            <div className="flex items-start gap-2.5">
              <span className="w-5 h-5 rounded-full bg-amber-400/15 text-amber-400 border border-amber-400/40 text-[10px] font-black flex items-center justify-center shrink-0 mt-0.5">
                1
              </span>
              <span className="break-all">
                Envoie ton lien unique <strong className="text-white">{displayLink}</strong> à un ami sans compte AUDIS.
              </span>
            </div>
            <div className="flex items-start gap-2.5">
              <span className="w-5 h-5 rounded-full bg-amber-400/15 text-amber-400 border border-amber-400/40 text-[10px] font-black flex items-center justify-center shrink-0 mt-0.5">
                2
              </span>
              <span>
                Ton ami reçoit son badge <strong className="text-white">Nouveau - Parrainé</strong> (7j) + 3 annonces propulsées, complète son profil, découvre 3 vidéos ou 5 produits et suit 3 comptes.
              </span>
            </div>
            <div className="flex items-start gap-2.5">
              <span className="w-5 h-5 rounded-full bg-amber-400/15 text-amber-400 border border-amber-400/40 text-[10px] font-black flex items-center justify-center shrink-0 mt-0.5">
                3
              </span>
              <span>
                Dès qu&apos;il revient sur AUDIS le lendemain, l&apos;invitation passe automatiquement à <strong className="text-amber-400">Validé</strong> et débloque tes points et réductions !
              </span>
            </div>
          </div>
        </div>

        <div className="space-y-3">
          <h3 className="text-xs font-black uppercase tracking-wider text-zinc-400 px-1">
            3 modèles WhatsApp prêts à copier
          </h3>

          {WHATSAPP_INVITE_TEMPLATES.map((tpl) => {
            const msgText = tpl.buildText(shareUrl, referralCode);
            const isCopied = copiedTemplateId === tpl.id;
            return (
              <div
                key={tpl.id}
                className="p-4 rounded-2xl bg-zinc-950 border border-zinc-800 space-y-3"
              >
                <span className="text-xs font-bold text-amber-400 block">{tpl.title}</span>
                <p className="text-xs text-zinc-200 leading-relaxed bg-black p-3 rounded-xl border border-zinc-800 break-words">
                  {msgText}
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(msgText);
                        setCopiedTemplateId(tpl.id);
                        setTimeout(() => setCopiedTemplateId(null), 2000);
                      } catch {}
                    }}
                    className="flex-1 py-2.5 px-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-bold text-white flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    {isCopied ? <Check size={14} className="text-amber-400" /> : <Copy size={14} />}
                    <span>{isCopied ? 'Copié !' : 'Copier'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleShareWhatsApp(msgText)}
                    className="flex-1 py-2.5 px-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-black text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <MessageCircle size={14} />
                    <span>Envoyer</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // ==========================================
  // PAGE 2 PRINCIPALE : AMBASSADEUR CLIENT
  // ==========================================
  return (
    <div className="space-y-4 pb-20">
      {/* Header Page 2 */}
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
              Programme Ambassadeur Client
            </span>
            <h2 className="text-base font-black text-white flex items-center gap-1.5">
              <span>Niveau {currentTier.name}</span>
              <Award size={16} className="text-amber-400" />
            </h2>
          </div>
        </div>

        <div className="px-3 py-1.5 rounded-2xl bg-zinc-950 border border-amber-400/40 text-right tabular-nums">
          <span className="text-xs font-black text-amber-400 block leading-none">{totalPoints} pts</span>
          <span className="text-[9px] font-bold text-zinc-400 uppercase">Points</span>
        </div>
      </div>

      {/* Vertical HD Client Hero Photo */}
      <div className="relative w-full h-56 rounded-3xl overflow-hidden border border-zinc-800 bg-zinc-950">
        {!heroImgFailed ? (
          <img
            src={clientHeroImg}
            alt="Amis partageant sur AUDIS"
            referrerPolicy="no-referrer"
            onError={() => setHeroImgFailed(true)}
            className="w-full h-full object-cover object-center"
          />
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-zinc-900 via-black to-zinc-950 flex items-center justify-center">
            <Users size={42} className="text-amber-400/50" />
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black via-black/45 to-transparent" />
        <div className="absolute bottom-4 left-4 right-4 space-y-1">
          <span className="text-[10px] font-bold text-amber-400 uppercase tracking-wider block">
            Ambassadeur Client
          </span>
          <p className="text-base font-black text-white leading-snug">
            Partage AUDIS avec tes amis et débloque des réductions sur de vrais produits
          </p>
        </div>
      </div>

      {shareToast && (
        <div className="p-2.5 rounded-xl bg-zinc-950 border border-amber-400/50 text-amber-300 text-xs font-bold text-center">
          {shareToast}
        </div>
      )}

      {/* Mon lien Client */}
      <div className="p-4 rounded-3xl bg-zinc-950 border border-zinc-800 space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-black text-white">Mon lien de parrainage Client</span>
          <span className="text-[10px] font-mono font-bold px-2.5 py-0.5 rounded-full bg-black text-amber-400 border border-zinc-800">
            Code : {referralCode}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex-1 min-w-0 px-3 py-2.5 rounded-xl bg-black border border-zinc-800 text-xs font-mono text-zinc-200 truncate">
            {displayLink}
          </div>
          <button
            type="button"
            onClick={handleCopyLink}
            className="shrink-0 px-3.5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-black text-xs font-black flex items-center gap-1.5 cursor-pointer"
          >
            {copiedLink ? <Check size={14} /> : <Copy size={14} />}
            <span>{copiedLink ? 'Copié' : 'Copier'}</span>
          </button>
        </div>

        <div className="grid grid-cols-5 gap-1.5">
          <button
            type="button"
            onClick={handleNativeShare}
            className="py-2 px-1 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-[10px] font-bold text-zinc-200 flex flex-col items-center gap-1 cursor-pointer"
          >
            <Share2 size={14} className="text-amber-400" />
            <span>Partager</span>
          </button>
          <button
            type="button"
            onClick={() => handleShareWhatsApp()}
            className="py-2 px-1 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-[10px] font-bold text-zinc-200 flex flex-col items-center gap-1 cursor-pointer"
          >
            <MessageCircle size={14} className="text-white" />
            <span>WhatsApp</span>
          </button>
          <button
            type="button"
            onClick={handleShareFacebook}
            className="py-2 px-1 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-[10px] font-bold text-zinc-200 flex flex-col items-center gap-1 cursor-pointer"
          >
            <Sparkles size={14} className="text-white" />
            <span>Facebook</span>
          </button>
          <button
            type="button"
            onClick={handleShareTelegram}
            className="py-2 px-1 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-[10px] font-bold text-zinc-200 flex flex-col items-center gap-1 cursor-pointer"
          >
            <Send size={14} className="text-white" />
            <span>Telegram</span>
          </button>
          <button
            type="button"
            onClick={handleShareMessenger}
            className="py-2 px-1 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-[10px] font-bold text-zinc-200 flex flex-col items-center gap-1 cursor-pointer"
          >
            <MessageCircle size={14} className="text-zinc-300" />
            <span>Messenger</span>
          </button>
        </div>
      </div>

      {/* Ma progression */}
      <div className="p-4 rounded-3xl bg-zinc-950 border border-zinc-800 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-black uppercase tracking-wider text-amber-400">
            Ma progression
          </span>
          <span className="text-xs font-black text-white font-mono tabular-nums">
            {validatedCount} / {nextTier ? nextTier.minValidated : maxClientInvites} validés · {totalPoints}
            {nextTier ? ` / ${nextTier.minPoints}` : ''} pts
          </span>
        </div>

        <p className="text-xs text-zinc-300 leading-relaxed">
          {nextTier ? (
            <>
              Niveau actuel : <strong className="text-amber-400">{currentTier.name}</strong>. Il te manque{' '}
              {missingForNext > 0 && (
                <strong className="text-white">
                  {missingForNext} invité{missingForNext > 1 ? 's' : ''} validé{missingForNext > 1 ? 's' : ''}
                </strong>
              )}
              {missingForNext > 0 && missingPointsForNext > 0 ? ' et ' : ''}
              {missingPointsForNext > 0 && (
                <strong className="text-amber-300">{missingPointsForNext} pts</strong>
              )}{' '}
              pour atteindre <strong className="text-white">{nextTier.name}</strong>.
            </>
          ) : (
            <>
              Niveau maximum <strong className="text-amber-400">Exceptionnel</strong> atteint !
            </>
          )}
        </p>

        <div className="w-full h-2.5 rounded-full bg-black border border-zinc-800 overflow-hidden">
          <div
            className="h-full rounded-full bg-amber-400 transition-all duration-500"
            style={{ width: `${progressPct > 0 ? Math.max(4, progressPct) : 0}%` }}
          />
        </div>
      </div>

      {/* Navigation vers les 3 sous-pages */}
      <div className="grid grid-cols-1 gap-2.5">
        <button
          type="button"
          onClick={() => setSubPage('invitations')}
          className="w-full p-3.5 rounded-2xl bg-zinc-950 hover:bg-zinc-900 border border-zinc-800 flex items-center justify-between cursor-pointer transition-all"
        >
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-black border border-amber-400/35 flex items-center justify-center text-amber-400">
              <Users size={18} />
            </div>
            <div className="text-left">
              <span className="text-xs font-black text-white block">Mes invitations</span>
              <span className="text-[11px] text-zinc-400">
                {clientReferrals.length} invité(s) · 4 conditions réelles
              </span>
            </div>
          </div>
          <ChevronRight size={17} className="text-zinc-500" />
        </button>

        <button
          type="button"
          onClick={() => setSubPage('leaderboard')}
          className="w-full p-3.5 rounded-2xl bg-zinc-950 hover:bg-zinc-900 border border-zinc-800 flex items-center justify-between cursor-pointer transition-all"
        >
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-black border border-amber-400/35 flex items-center justify-center text-amber-400">
              <Trophy size={18} />
            </div>
            <div className="text-left">
              <span className="text-xs font-black text-white block">Classement Ambassadeurs Clients</span>
              <span className="text-[11px] text-zinc-400">Top 50 réel sur Firebase</span>
            </div>
          </div>
          <ChevronRight size={17} className="text-zinc-500" />
        </button>

        <button
          type="button"
          onClick={() => setSubPage('guide')}
          className="w-full p-3.5 rounded-2xl bg-zinc-950 hover:bg-zinc-900 border border-zinc-800 flex items-center justify-between cursor-pointer transition-all"
        >
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-black border border-amber-400/35 flex items-center justify-center text-amber-400">
              <HelpCircle size={18} />
            </div>
            <div className="text-left">
              <span className="text-xs font-black text-white block">Comment inviter ?</span>
              <span className="text-[11px] text-zinc-400">Guide simple + 3 messages WhatsApp</span>
            </div>
          </div>
          <ChevronRight size={17} className="text-zinc-500" />
        </button>
      </div>

      {/* Récompenses reliées aux VRAIS PRODUITS en promotion par leurs vendeurs */}
      <div className="space-y-2.5 pt-1">
        <div className="flex items-center justify-between px-1 gap-2">
          <h3 className="text-xs font-black uppercase tracking-wider text-zinc-400">
            Récompenses sur de vrais produits
          </h3>
          {unlockedDiscountPct > 0 ? (
            <span className="text-[11px] font-black text-amber-400 flex items-center gap-1 shrink-0">
              <Tag size={12} />
              <span>-{unlockedDiscountPct}% palier actif</span>
            </span>
          ) : (
            <span className="text-[11px] text-zinc-500 shrink-0">
              Palier dès {firstDiscountTier.name} ({firstDiscountTier.minValidated} · {firstDiscountTier.minPoints} pts)
            </span>
          )}
        </div>

        <div className="p-4 rounded-3xl bg-zinc-950 border border-zinc-800 space-y-3">
          <p className="text-xs text-zinc-300 leading-relaxed">
            {realProducts.length > 0 ? (
              <>
                Ces produits bénéficient d&apos;une vraie réduction activée par leurs vendeurs AUDIS.
                {unlockedDiscountPct > 0
                  ? ` Ton palier ${currentTier.name} (-${unlockedDiscountPct}%) s'applique aussi si supérieur.`
                  : ''}
              </>
            ) : (
              <>
                Dès <strong className="text-white">{firstDiscountTier.name} ({firstDiscountTier.minValidated} invités validés &amp; {firstDiscountTier.minPoints} pts)</strong>, tu débloques <strong className="text-amber-400">-{firstDiscountTier.discountPercent || 5}% à -10%</strong>, en plus des promos fixées directement par les vendeurs.
              </>
            )}
          </p>

          {loadingProducts ? (
            <div className="space-y-2">
              {[1, 2].map((n) => (
                <div key={n} className="h-14 rounded-2xl bg-black border border-zinc-800 animate-pulse" />
              ))}
            </div>
          ) : realProducts.length === 0 ? (
            <p className="text-xs text-zinc-500">
              Aucun vendeur n&apos;a encore activé de réduction sur ses produits pour le moment.
            </p>
          ) : (
            <div className="space-y-2">
              {realProducts.map((prod) => {
                const pricing = computeEffectiveServicePricing(
                  prod,
                  { ...userProfile, referralCount: validatedCount, totalPoints },
                  prod.ownerId === currentUserId
                );
                const imgSrc = prod.imageKeys?.[0] || prod.imageUrl;

                return (
                  <button
                    key={prod.id}
                    type="button"
                    onClick={() => onSelectService?.(prod.id)}
                    className="w-full p-2.5 rounded-2xl bg-black hover:bg-zinc-900 border border-zinc-800 flex items-center justify-between gap-3 text-left cursor-pointer transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {imgSrc ? (
                        <img
                          src={getWorkerMediaUrl(imgSrc, currentUserId)}
                          alt={prod.title}
                          referrerPolicy="no-referrer"
                          className="w-11 h-11 rounded-xl object-cover bg-zinc-900 shrink-0"
                        />
                      ) : (
                        <div className="w-11 h-11 rounded-xl bg-zinc-900 flex items-center justify-center text-amber-400 shrink-0">
                          <ShoppingBag size={16} />
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-bold text-white block truncate">{prod.title}</span>
                          {pricing.appliedDiscountPct > 0 && (
                            <span className="px-1.5 py-0.5 rounded-md bg-amber-400 text-black text-[10px] font-black shrink-0">
                              -{pricing.appliedDiscountPct}%
                            </span>
                          )}
                        </div>
                        <span className="text-[10px] text-zinc-400 block truncate">
                          {prod.ownerBusinessName || prod.ownerName} · {prod.category}
                        </span>
                      </div>
                    </div>

                    <div className="text-right shrink-0 tabular-nums">
                      {pricing.appliedDiscountPct > 0 ? (
                        <>
                          <span className="text-[10px] text-zinc-500 line-through block">
                            {pricing.basePrice} {prod.currency || 'USD'}
                          </span>
                          <span className="text-xs font-black text-amber-400">
                            {pricing.finalPrice} {prod.currency || 'USD'}
                          </span>
                        </>
                      ) : (
                        <span className="text-xs font-black text-white">
                          {pricing.basePrice} {prod.currency || 'USD'}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Mes niveaux Client */}
      <div className="space-y-2.5 pt-1">
        <h3 className="text-xs font-black uppercase tracking-wider text-zinc-400 px-1">
          Niveaux Client
        </h3>

        <div className="space-y-2">
          {CLIENT_AMBASSADOR_TIERS.map((tier) => {
            const unlocked = validatedCount >= tier.minValidated && totalPoints >= tier.minPoints;
            const isCurrent = currentTier.id === tier.id;
            const isNext = nextTier?.id === tier.id;

            return (
              <div
                key={tier.id}
                className={`p-3.5 rounded-2xl border space-y-2 ${
                  isCurrent
                    ? 'bg-zinc-950 border-amber-400'
                    : unlocked
                      ? 'bg-zinc-950 border-amber-400/35'
                      : 'bg-zinc-950/70 border-zinc-800 opacity-85'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className={`px-2 py-0.5 rounded-lg text-[10px] font-black border ${tier.badgeColor}`}>
                      {tier.name}
                    </span>
                    <span className="text-[11px] text-zinc-400 font-semibold tabular-nums">
                      {tier.minValidated === 0
                        ? 'Départ'
                        : `${tier.minValidated} validé${tier.minValidated > 1 ? 's' : ''} · ${tier.minPoints} pts`}
                    </span>
                  </div>

                  {unlocked ? (
                    <span className="text-[10px] font-extrabold text-amber-400 flex items-center gap-1">
                      <CheckCircle2 size={12} />
                      <span>{isCurrent ? 'Niveau actuel' : 'Débloqué'}</span>
                    </span>
                  ) : isNext ? (
                    <span className="text-[10px] font-extrabold text-white">En cours</span>
                  ) : (
                    <span className="text-[10px] font-bold text-zinc-500 flex items-center gap-1">
                      <Lock size={11} />
                      <span>Verrouillé</span>
                    </span>
                  )}
                </div>

                <ul className="space-y-1">
                  {tier.rewards.map((rw, rIdx) => (
                    <li key={rIdx} className="text-[11px] text-zinc-300 flex items-start gap-1.5">
                      <span className={unlocked ? 'text-amber-400' : 'text-zinc-600'}>•</span>
                      <span>{rw}</span>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      </div>

      {/* Mes récompenses débloquées / à débloquer */}
      <div className="space-y-2.5 pt-1">
        <h3 className="text-xs font-black uppercase tracking-wider text-zinc-400 px-1">
          Mes récompenses
        </h3>

        <div className="p-4 rounded-3xl bg-zinc-950 border border-zinc-800 space-y-3">
          <div>
            <span className="text-[11px] font-black text-amber-400 uppercase tracking-wider block mb-1.5">
              Débloquées ({unlockedTiers.length})
            </span>
            {unlockedTiers.length === 0 ? (
              <p className="text-xs text-zinc-400">
                Invite des amis validés et cumule {CLIENT_AMBASSADOR_TIERS[1].minPoints} pts ({CLIENT_AMBASSADOR_TIERS[1].minValidated} validés) pour débloquer {CLIENT_AMBASSADOR_TIERS[1].name} (+{CLIENT_AMBASSADOR_TIERS[1].pointsOnReach} pts).
              </p>
            ) : (
              <div className="space-y-1.5">
                {unlockedTiers.map((t) => (
                  <div key={t.id} className="flex items-start gap-2 text-xs text-zinc-200">
                    <Gift size={14} className="text-amber-400 shrink-0 mt-0.5" />
                    <span>
                      <strong className="text-white">{t.name} :</strong> {t.rewards.join(' · ')}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {upcomingTiers.length > 0 && (
            <div className="pt-3 border-t border-zinc-900">
              <span className="text-[11px] font-black text-zinc-400 uppercase tracking-wider block mb-1.5">
                À débloquer ({upcomingTiers.length})
              </span>
              <div className="space-y-1.5">
                {upcomingTiers.map((t) => (
                  <div key={t.id} className="flex items-start gap-2 text-xs text-zinc-400">
                    <Lock size={13} className="text-zinc-500 shrink-0 mt-0.5" />
                    <span>
                      <strong className="text-zinc-200">
                        {t.name} ({t.minValidated} validés · {t.minPoints} pts) :
                      </strong>{' '}
                      {t.rewards.join(' · ')}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default AmbassadorClientView;

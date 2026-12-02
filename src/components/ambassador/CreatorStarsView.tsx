import React, { useState, useEffect } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  ChevronRight,
  Eye,
  Flame,
  Gift,
  Heart,
  Lock,
  MessageCircle,
  Play,
  RefreshCw,
  ShieldCheck,
  Star,
  Target,
  Trophy,
  Video,
  Zap
} from 'lucide-react';
import {
  AmbassadorProfileDoc,
  CreatorChallengeDefinition,
  CreatorStatsDoc,
  CreatorWeeklyRankingDoc,
  EarnedBoostDoc,
  UserProfile
} from '../../types';
import {
  boostCreatorVideoWithPerk,
  claimCreatorChallengeReward,
  CREATOR_STAR_SCORE_WEIGHTS,
  CREATOR_STAR_TIERS,
  formatWeekLabel,
  getCreatorTierForScore,
  getCurrentWeekKey,
  getNextCreatorTier,
  subscribeToCreatorStats,
  subscribeToCreatorWeeklyLeaderboardTop50,
  subscribeToUserEarnedBoosts,
  syncUserCreatorStats,
  WEEKLY_CREATOR_CHALLENGES
} from '../../services/ambassadorService';
import { WorkerMyMediaItem } from '../../services/workerService';
import { getWorkerMediaUrl } from '../../services/r2StorageService';
import creatorHeroImg from '../../assets/images/creator_stars_hero_1795423231485.jpg';

interface CreatorStarsViewProps {
  currentUserId: string;
  userProfile: UserProfile | null;
  ambassadorDoc: AmbassadorProfileDoc | null;
  onBackToHub: () => void;
}

type CreatorSubPage = 'main' | 'performances' | 'challenges' | 'leaderboard' | 'rewards';

const CREATOR_BOOST_PERKS = CREATOR_STAR_TIERS
  .filter((t) => typeof t.boostDays === 'number' && t.boostDays > 0)
  .map((t) => ({
    tierId: t.id,
    tierName: t.name,
    minScore: t.minScore,
    durationDays: t.boostDays as number
  }));

export const CreatorStarsView: React.FC<CreatorStarsViewProps> = ({
  currentUserId,
  userProfile,
  ambassadorDoc,
  onBackToHub
}) => {
  const [subPage, setSubPage] = useState<CreatorSubPage>('main');
  const [creatorStats, setCreatorStats] = useState<CreatorStatsDoc | null>(null);
  const [myVideos, setMyVideos] = useState<WorkerMyMediaItem[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [weeklyLeaders, setWeeklyLeaders] = useState<CreatorWeeklyRankingDoc[]>([]);
  const [loadingLeaderboard, setLoadingLeaderboard] = useState(false);
  const [claimingId, setClaimingId] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [earnedBoosts, setEarnedBoosts] = useState<EarnedBoostDoc[]>([]);
  const [selectingPerkTierId, setSelectingPerkTierId] = useState<string | null>(null);
  const [boostingVideoId, setBoostingVideoId] = useState<string | null>(null);

  const weekKey = getCurrentWeekKey();
  const weekLabel = formatWeekLabel(weekKey);

  const showTempToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3000);
  };

  const runSync = async (silent = false) => {
    if (!userProfile?.uid) return;
    if (!silent) setSyncing(true);
    try {
      const result = await syncUserCreatorStats(userProfile);
      setCreatorStats(result.stats);
      setMyVideos(result.videos);
    } catch (err) {
      console.warn('CreatorStars sync error:', err);
    } finally {
      setSyncing(false);
    }
  };

  useEffect(() => {
    if (!currentUserId || !userProfile) return;
    const unsub = subscribeToCreatorStats(currentUserId, (docStats) => {
      if (docStats) setCreatorStats(docStats);
    });
    const unsubBoosts = subscribeToUserEarnedBoosts(currentUserId, (list) => {
      setEarnedBoosts(list.filter((b) => b.source?.startsWith('creator_')));
    });
    runSync(false);
    return () => {
      unsub();
      unsubBoosts();
    };
  }, [currentUserId]);

  useEffect(() => {
    if (subPage !== 'leaderboard') return;
    setLoadingLeaderboard(true);
    const unsub = subscribeToCreatorWeeklyLeaderboardTop50(weekKey, (entries) => {
      setWeeklyLeaders(entries);
      setLoadingLeaderboard(false);
    });
    return () => unsub();
  }, [subPage, weekKey]);

  const weeklyScore = Math.max(0, creatorStats?.scoreSemaine ?? 0);
  const videosCount = Math.max(0, creatorStats?.videosPubliees ?? myVideos.length);
  const totalViews = Math.max(0, creatorStats?.totalViews ?? 0);
  const totalLikes = Math.max(0, creatorStats?.totalLikes ?? 0);
  const totalComments = Math.max(0, creatorStats?.totalComments ?? 0);
  const livesCount = Math.max(0, creatorStats?.livesCount ?? 0);
  const claimedIds = creatorStats?.weekKey === weekKey && Array.isArray(creatorStats?.claimedChallengeIds)
    ? creatorStats.claimedChallengeIds
    : [];

  const totalPoints = Math.max(
    0,
    ambassadorDoc?.totalPoints ?? userProfile?.totalPoints ?? 0
  );

  const currentTier = getCreatorTierForScore(weeklyScore);
  const nextTier = getNextCreatorTier(weeklyScore);
  const missingScore = nextTier ? Math.max(0, nextTier.minScore - weeklyScore) : 0;
  const progressPct = nextTier
    ? Math.min(100, Math.round((weeklyScore / Math.max(1, nextTier.minScore)) * 100))
    : 100;

  const getChallengeValue = (challenge: CreatorChallengeDefinition): number => {
    switch (challenge.metric) {
      case 'videosPubliees':
        return videosCount;
      case 'totalViews':
        return totalViews;
      case 'totalLikes':
        return totalLikes;
      case 'livesCount':
        return livesCount;
      default:
        return 0;
    }
  };

  const handleClaimChallenge = async (challenge: CreatorChallengeDefinition) => {
    if (claimingId || !currentUserId) return;
    setClaimingId(challenge.id);
    try {
      const res = await claimCreatorChallengeReward({
        userId: currentUserId,
        challengeId: challenge.id,
        rewardPoints: challenge.rewardPoints
      });
      if (res.claimed) {
        showTempToast(`Défi validé ! +${challenge.rewardPoints} points ajoutés à ton score !`);
        await runSync(true);
      } else {
        showTempToast('Ce défi a déjà été validé cette semaine.');
      }
    } catch (err: any) {
      showTempToast(err?.message || 'Impossible de valider ce défi.');
    } finally {
      setClaimingId(null);
    }
  };

  const handleBoostMyVideo = async (
    perk: { tierId: string; tierName: string; durationDays: number },
    video: WorkerMyMediaItem
  ) => {
    const mediaId = video.mediaId || video.id;
    if (!mediaId || boostingVideoId || !currentUserId) return;
    setBoostingVideoId(mediaId);
    try {
      const res = await boostCreatorVideoWithPerk({
        userId: currentUserId,
        mediaId,
        mediaTitle: video.title || video.caption || 'Vidéo AUDIS',
        durationDays: perk.durationDays,
        tierId: perk.tierId,
        tierName: perk.tierName
      });
      showTempToast(res.message);
      if (res.ok) {
        setSelectingPerkTierId(null);
        await runSync(true);
      }
    } finally {
      setBoostingVideoId(null);
    }
  };

  // =========================================================================
  // SOUS-PAGE : MES PERFORMANCES CRÉATEUR
  // =========================================================================
  if (subPage === 'performances') {
    return (
      <div className="space-y-4 pb-20">
        <div className="flex items-center justify-between pb-3 border-b border-zinc-800">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSubPage('main')}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full bg-zinc-950 border border-zinc-800 text-zinc-200 hover:text-white cursor-pointer"
            >
              <ArrowLeft size={18} />
            </button>
            <div>
              <h2 className="text-base font-black text-white">Mes performances</h2>
              <p className="text-[11px] text-amber-400 font-semibold">Données réelles de tes vidéos &amp; lives AUDIS</p>
            </div>
          </div>
          <button
            type="button"
            disabled={syncing}
            onClick={() => runSync(false)}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-zinc-950 border border-zinc-800 text-amber-400 hover:text-white cursor-pointer"
            aria-label="Actualiser les statistiques"
          >
            <RefreshCw size={15} className={syncing ? 'animate-spin' : ''} />
          </button>
        </div>

        {/* Metrics Summary */}
        <div className="grid grid-cols-2 gap-2.5">
          <div className="p-3.5 rounded-2xl bg-zinc-950 border border-zinc-800">
            <span className="text-[11px] text-zinc-400 block">Vidéos publiées</span>
            <span className="text-2xl font-black text-white">{videosCount}</span>
            <span className="text-[10px] text-amber-400 block mt-0.5">{CREATOR_STAR_SCORE_WEIGHTS.video} pts / vidéo</span>
          </div>
          <div className="p-3.5 rounded-2xl bg-zinc-950 border border-zinc-800">
            <span className="text-[11px] text-zinc-400 block">Vues cumulées</span>
            <span className="text-2xl font-black text-amber-400">{totalViews}</span>
            <span className="text-[10px] text-zinc-400 block mt-0.5">{CREATOR_STAR_SCORE_WEIGHTS.view} pt / vue réelle</span>
          </div>
          <div className="p-3.5 rounded-2xl bg-zinc-950 border border-zinc-800">
            <span className="text-[11px] text-zinc-400 block">Mentions J&apos;aime</span>
            <span className="text-2xl font-black text-white">{totalLikes}</span>
            <span className="text-[10px] text-zinc-400 block mt-0.5">{CREATOR_STAR_SCORE_WEIGHTS.like} pts / j&apos;aime</span>
          </div>
          <div className="p-3.5 rounded-2xl bg-zinc-950 border border-zinc-800">
            <span className="text-[11px] text-zinc-400 block">Commentaires &amp; Lives</span>
            <span className="text-2xl font-black text-white">{totalComments} / {livesCount}</span>
            <span className="text-[10px] text-zinc-400 block mt-0.5">
              {CREATOR_STAR_SCORE_WEIGHTS.comment} pts/comm. • {CREATOR_STAR_SCORE_WEIGHTS.live} pts/live
            </span>
          </div>
        </div>

        {/* Creator Videos List */}
        <div className="space-y-2.5">
          <h3 className="text-xs font-black uppercase tracking-wider text-amber-400 px-1">
            Tes vidéos publiées ({myVideos.length})
          </h3>
          {myVideos.length === 0 ? (
            <div className="p-7 rounded-2xl bg-zinc-950 border border-zinc-800 text-center space-y-2">
              <Video size={32} className="mx-auto text-zinc-600" />
              <p className="text-sm font-bold text-white">Aucune vidéo publiée pour le moment</p>
              <p className="text-xs text-zinc-400">
                Publie ta première vidéo ou lance un Live pour commencer à accumuler ton score Creator Stars !
              </p>
            </div>
          ) : (
            myVideos.map((vid) => (
              <div
                key={vid.mediaId || vid.id}
                className="p-3.5 rounded-2xl bg-zinc-950 border border-zinc-800 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-amber-400/15 border border-amber-400/35 flex items-center justify-center text-amber-400 shrink-0">
                    <Play size={16} />
                  </div>
                  <div className="min-w-0">
                    <h4 className="text-xs font-extrabold text-white truncate">
                      {vid.title || vid.caption || 'Vidéo AUDIS'}
                    </h4>
                    <div className="flex items-center gap-3 mt-1 text-[10px] text-zinc-400">
                      <span className="flex items-center gap-1">
                        <Eye size={11} className="text-amber-400" /> {vid.viewCount || 0}
                      </span>
                      <span className="flex items-center gap-1">
                        <Heart size={11} className="text-zinc-300" /> {vid.likeCount || 0}
                      </span>
                      <span className="flex items-center gap-1">
                        <MessageCircle size={11} className="text-zinc-300" /> {vid.commentCount || 0}
                      </span>
                    </div>
                  </div>
                </div>
                {(vid.isProBoosted || vid.isBoosted) && (
                  <span className="px-2 py-0.5 rounded-full text-[9px] font-black bg-amber-400 text-black shrink-0">
                    Mise en avant
                  </span>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    );
  }

  // =========================================================================
  // SOUS-PAGE : DÉFIS DE LA SEMAINE
  // =========================================================================
  if (subPage === 'challenges') {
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
            <h2 className="text-base font-black text-white">Défis de la semaine</h2>
            <p className="text-[11px] text-amber-400 font-semibold">{weekLabel} • Bonus de points réels</p>
          </div>
        </div>

        {toastMsg && (
          <div className="p-2.5 rounded-xl bg-amber-400/15 border border-amber-400/40 text-amber-300 text-xs font-bold text-center">
            {toastMsg}
          </div>
        )}

        <div className="space-y-3">
          {WEEKLY_CREATOR_CHALLENGES.map((chal) => {
            const currentVal = getChallengeValue(chal);
            const pct = Math.min(100, Math.round((currentVal / Math.max(1, chal.targetCount)) * 100));
            const isCompleted = currentVal >= chal.targetCount;
            const isClaimed = claimedIds.includes(chal.id);

            return (
              <div
                key={chal.id}
                className={`p-4 rounded-2xl border space-y-3 ${
                  isClaimed
                    ? 'bg-zinc-900 border-amber-400/40'
                    : isCompleted
                      ? 'bg-zinc-900 border-amber-400'
                      : 'bg-zinc-950 border-zinc-800'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-black text-white">{chal.title}</h4>
                    <p className="text-xs text-zinc-400">{chal.description}</p>
                  </div>
                  <span className="px-2.5 py-1 rounded-full text-[10px] font-black bg-amber-400/15 text-amber-400 border border-amber-400/40 shrink-0">
                    +{chal.rewardPoints} pts
                  </span>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-zinc-300 font-semibold">Progression</span>
                    <span className="font-black text-amber-400">
                      {Math.min(currentVal, chal.targetCount)} / {chal.targetCount}
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-black border border-zinc-800 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-amber-400 transition-all duration-500"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>

                {isClaimed ? (
                  <div className="flex items-center gap-1.5 text-xs font-black text-amber-400">
                    <CheckCircle2 size={15} />
                    <span>Récompense réclamée cette semaine</span>
                  </div>
                ) : isCompleted ? (
                  <button
                    type="button"
                    disabled={claimingId === chal.id}
                    onClick={() => handleClaimChallenge(chal)}
                    className="min-h-[44px] w-full py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-black text-xs font-black cursor-pointer"
                  >
                    {claimingId === chal.id ? 'Validation...' : `Réclamer +${chal.rewardPoints} pts`}
                  </button>
                ) : (
                  <div className="text-[11px] text-zinc-400 font-semibold">
                    Encore {Math.max(0, chal.targetCount - currentVal)} pour compléter ce défi
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // =========================================================================
  // SOUS-PAGE : CLASSEMENT HEBDOMADAIRE CREATOR STARS (TOP 50)
  // =========================================================================
  if (subPage === 'leaderboard') {
    const myRankIndex = weeklyLeaders.findIndex((item) => item.userId === currentUserId);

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
            <h2 className="text-base font-black text-white">Classement Hebdo Creator Stars</h2>
            <p className="text-[11px] text-amber-400 font-semibold">{weekLabel} • Top 50 Créateurs AUDIS</p>
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-zinc-950 border border-amber-400/40 flex items-center justify-between">
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-amber-400 block">
              Ta position cette semaine
            </span>
            <span className="text-sm font-black text-white">
              {myRankIndex >= 0 ? `#${myRankIndex + 1} sur ${weeklyLeaders.length}` : 'Non classé pour le moment'}
            </span>
          </div>
          <div className="text-right">
            <span className="text-xs font-black text-amber-400 block">{weeklyScore} pts</span>
            <span className="text-[11px] text-zinc-400">{currentTier.name}</span>
          </div>
        </div>

        {loadingLeaderboard ? (
          <div className="py-12 text-center text-xs text-zinc-400">Chargement du classement Creator Stars...</div>
        ) : weeklyLeaders.length === 0 ? (
          <div className="p-8 rounded-3xl bg-zinc-950 border border-zinc-800 text-center space-y-2">
            <Trophy size={28} className="mx-auto text-amber-400/70" />
            <p className="text-xs font-bold text-white">
              Aucun créateur classé cette semaine. Publie une vidéo pour ouvrir le classement !
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {weeklyLeaders.map((entry, idx) => {
              const rank = idx + 1;
              const isMe = entry.userId === currentUserId;
              const avatar = entry.photoURL ? getWorkerMediaUrl(entry.photoURL, currentUserId) : '';
              return (
                <div
                  key={entry.id}
                  className={`p-3 rounded-2xl border flex items-center justify-between gap-3 ${
                    isMe ? 'bg-zinc-900 border-amber-400' : 'bg-zinc-950 border-zinc-800'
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
                      <img src={avatar} alt={entry.displayName} referrerPolicy="no-referrer" className="w-9 h-9 rounded-full object-cover bg-zinc-900 border border-zinc-800 shrink-0" />
                    ) : (
                      <div className="w-9 h-9 rounded-full bg-zinc-900 border border-zinc-800 flex items-center justify-center text-xs font-black text-white shrink-0">
                        {(entry.displayName || 'C').charAt(0).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-extrabold text-white truncate">
                          {entry.displayName || 'Créateur AUDIS'}
                        </span>
                        {isMe && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-400 text-[9px] font-black text-black">
                            Toi
                          </span>
                        )}
                      </div>
                      <span className="text-[10px] text-amber-400 font-semibold">
                        {entry.niveauCreator || 'Starter'} • {entry.videosPubliees || 0} vidéo(s)
                      </span>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="text-xs font-black text-white block">{entry.score || 0} pts</span>
                    <span className="text-[10px] text-zinc-400">{entry.totalViews || 0} vues</span>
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
  // SOUS-PAGE : RÉCOMPENSES & MISE EN AVANT RÉELLE DE MES VIDÉOS
  // =========================================================================
  if (subPage === 'rewards') {
    const unlocked = CREATOR_STAR_TIERS.filter((t) => weeklyScore >= t.minScore && t.minScore > 0);
    const locked = CREATOR_STAR_TIERS.filter((t) => weeklyScore < t.minScore);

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
            <h2 className="text-base font-black text-white">Récompenses Creator Stars</h2>
            <p className="text-[11px] text-amber-400 font-semibold">Boosts réels pour tes vidéos AUDIS</p>
          </div>
        </div>

        {toastMsg && (
          <div className="p-2.5 rounded-xl bg-amber-400/15 border border-amber-400/40 text-amber-300 text-xs font-bold text-center">
            {toastMsg}
          </div>
        )}

        {/* Section interactive : Booster l'une de mes vraies vidéos */}
        <div className="p-4 rounded-2xl bg-zinc-950 border border-amber-400/35 space-y-3">
          <div className="flex items-center gap-2 text-amber-400">
            <Zap size={16} />
            <h3 className="text-xs font-black uppercase tracking-wider">
              Booster une de mes vraies vidéos
            </h3>
          </div>
          <p className="text-xs text-zinc-300 leading-relaxed">
            Dès le statut <strong className="text-amber-400">Star (250 pts)</strong>, débloque une mise en avant réelle dans le fil vidéo AUDIS sur l&apos;une de tes propres vidéos publiées.
          </p>

          <div className="space-y-2">
            {CREATOR_BOOST_PERKS.map((perk) => {
              const isUnlocked = weeklyScore >= perk.minScore;
              const appliedDoc = earnedBoosts.find((b) => b.source === `creator_${perk.tierId}`);
              const isSelecting = selectingPerkTierId === perk.tierId;

              return (
                <div key={perk.tierId} className="p-3 rounded-xl bg-black border border-zinc-800 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <span className="text-xs font-black text-white block">
                        Boost Vidéo {perk.tierName} ({perk.durationDays} jours)
                      </span>
                      <span className="text-[10px] text-zinc-400">
                        Palier requis : {perk.minScore} pts de score créateur
                      </span>
                    </div>
                    {appliedDoc?.appliedServiceId ? (
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-amber-400 text-black shrink-0">
                        Actif
                      </span>
                    ) : isUnlocked ? (
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-amber-400/15 text-amber-300 border border-amber-400/40 shrink-0">
                        Débloqué
                      </span>
                    ) : (
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-zinc-900 text-zinc-500 border border-zinc-800 shrink-0">
                        Verrouillé
                      </span>
                    )}
                  </div>

                  {appliedDoc?.appliedServiceTitle ? (
                    <div className="p-2.5 rounded-lg bg-amber-400/10 border border-amber-400/30 text-xs text-amber-200 flex items-center gap-2">
                      <CheckCircle2 size={14} className="text-amber-400 shrink-0" />
                      <span className="truncate">Vidéo boostée : <strong className="text-white">{appliedDoc.appliedServiceTitle}</strong></span>
                    </div>
                  ) : isUnlocked && (
                    <button
                      type="button"
                      onClick={() => setSelectingPerkTierId(isSelecting ? null : perk.tierId)}
                      className="min-h-[44px] w-full py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-black text-xs font-black cursor-pointer"
                    >
                      {isSelecting ? 'Fermer la liste' : 'Choisir une de mes vidéos à mettre en avant'}
                    </button>
                  )}

                  {isSelecting && (
                    <div className="p-2.5 rounded-xl bg-zinc-950 border border-zinc-800 space-y-2">
                      {myVideos.length === 0 ? (
                        <p className="text-xs text-zinc-400">
                          Tu n&apos;as encore aucune vidéo publiée. Publie d&apos;abord une vidéo depuis le fil pour la booster.
                        </p>
                      ) : (
                        <div className="space-y-1.5 max-h-44 overflow-y-auto">
                          {myVideos.map((vid) => {
                            const mediaId = vid.mediaId || vid.id;
                            return (
                              <button
                                key={mediaId}
                                type="button"
                                disabled={Boolean(boostingVideoId)}
                                onClick={() => handleBoostMyVideo(perk, vid)}
                                className="min-h-[44px] w-full p-2.5 rounded-xl bg-black hover:bg-zinc-900 border border-zinc-800 flex items-center justify-between text-left cursor-pointer"
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <Play size={14} className="text-amber-400 shrink-0" />
                                  <span className="text-xs font-bold text-white truncate">
                                    {vid.title || vid.caption || 'Vidéo AUDIS'}
                                  </span>
                                </div>
                                <span className="text-[10px] font-black text-amber-400 shrink-0 ml-2">
                                  {boostingVideoId === mediaId ? '...' : 'Booster'}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div className="space-y-2.5">
          {CREATOR_STAR_TIERS.map((tier) => {
            const isUnlocked = weeklyScore >= tier.minScore;
            const isCurrent = currentTier.id === tier.id;
            return (
              <div
                key={tier.id}
                className={`p-3.5 rounded-2xl border ${
                  isCurrent
                    ? 'bg-zinc-900 border-amber-400'
                    : isUnlocked
                      ? 'bg-zinc-900/60 border-amber-400/35'
                      : 'bg-zinc-950 border-zinc-800 opacity-85'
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
                  <span className="text-[11px] font-bold text-amber-400">
                    {tier.minScore} pts score
                  </span>
                </div>
                <ul className="mt-1.5 space-y-0.5 pl-5">
                  {tier.rewards.map((rw, i) => (
                    <li key={i} className="text-[11px] text-zinc-300 list-disc">
                      {rw}
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>

        <div className="p-4 rounded-2xl bg-zinc-950 border border-zinc-800 space-y-2">
          <span className="text-xs font-black text-white block">Bilan des avantages créateur</span>
          <p className="text-xs text-zinc-400">
            {unlocked.length > 0
              ? `Tu as déjà débloqué ${unlocked.length} niveau(x) au-delà du Starter !`
              : `Continue de publier des vidéos et de relever les défis pour débloquer ${CREATOR_STAR_TIERS[1].name} (${CREATOR_STAR_TIERS[1].minScore} pts).`}
          </p>
          {locked.length > 0 && (
            <div className="flex items-center gap-2 text-xs text-amber-400 pt-1">
              <ShieldCheck size={14} />
              <span>Prochain palier : {locked[0].name} à {locked[0].minScore} pts</span>
            </div>
          )}
        </div>
      </div>
    );
  }

  // =========================================================================
  // PAGE PRINCIPALE : PROGRAMME CREATOR STARS (NOIR / BLANC / GRIS + OR)
  // =========================================================================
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
              Creator Stars AUDIS • {weekLabel}
            </span>
            <h2 className="text-base font-black text-white">Statut {currentTier.name}</h2>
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
            src={creatorHeroImg}
            alt="Creator Stars AUDIS"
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
              <Flame size={11} />
              <span>Performance Vidéo Réelle</span>
            </span>
            <p className="text-sm font-black text-white leading-snug">
              Publie des vidéos, relève les défis et booste tes vraies créations.
            </p>
          </div>
        </div>
      </div>

      {toastMsg && (
        <div className="p-2.5 rounded-xl bg-amber-400/15 border border-amber-400/40 text-amber-300 text-xs font-bold text-center">
          {toastMsg}
        </div>
      )}

      {/* Hero Creator Score Card */}
      <div className="p-4 rounded-3xl bg-zinc-950 border border-amber-400/35 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <span className="text-[11px] font-semibold text-zinc-400 block">Score Creator Stars</span>
            <span className="text-3xl font-black text-white">{weeklyScore}</span>
          </div>
          <div className="text-right">
            <span className="text-[11px] font-semibold text-zinc-400 block">Points Ambassadeur</span>
            <span className="text-xl font-black text-amber-400">{totalPoints} pts</span>
          </div>
        </div>

        {/* Barre de progression vers le niveau suivant */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-bold text-zinc-200">
              {nextTier
                ? `Prochain statut : ${nextTier.name} (${nextTier.minScore} pts)`
                : 'Statut maximum AUDIS Icon atteint !'}
            </span>
            <span className="font-black text-amber-400">
              {nextTier ? `${weeklyScore}/${nextTier.minScore}` : '100%'}
            </span>
          </div>
          <div className="w-full h-2.5 rounded-full bg-black overflow-hidden border border-zinc-800">
            <div
              className="h-full rounded-full bg-amber-400 transition-all duration-500"
              style={{ width: `${progressPct}%` }}
            />
          </div>
          {nextTier && (
            <p className="text-[10px] text-zinc-400">
              Encore {missingScore} point(s) de score créateur pour atteindre le statut {nextTier.name}.
            </p>
          )}
        </div>
      </div>

      {/* 4 Mini Compteurs réels */}
      <div className="grid grid-cols-4 gap-2">
        <div className="p-2.5 rounded-2xl bg-zinc-950 border border-zinc-800 text-center">
          <span className="text-base font-black text-white block">{videosCount}</span>
          <span className="text-[10px] text-zinc-400 font-semibold">Vidéos</span>
        </div>
        <div className="p-2.5 rounded-2xl bg-zinc-950 border border-zinc-800 text-center">
          <span className="text-base font-black text-amber-400 block">{totalViews}</span>
          <span className="text-[10px] text-zinc-400 font-semibold">Vues</span>
        </div>
        <div className="p-2.5 rounded-2xl bg-zinc-950 border border-zinc-800 text-center">
          <span className="text-base font-black text-white block">{totalLikes}</span>
          <span className="text-[10px] text-zinc-400 font-semibold">J&apos;aime</span>
        </div>
        <div className="p-2.5 rounded-2xl bg-zinc-950 border border-zinc-800 text-center">
          <span className="text-base font-black text-white block">{livesCount}</span>
          <span className="text-[10px] text-zinc-400 font-semibold">Lives</span>
        </div>
      </div>

      {/* Navigation vers les 4 sous-pages réelles */}
      <div className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={() => setSubPage('performances')}
          className="min-h-[76px] p-3.5 rounded-2xl bg-zinc-950 hover:bg-zinc-900 border border-zinc-800 text-left space-y-1 cursor-pointer transition-colors"
        >
          <div className="flex items-center justify-between">
            <Video size={18} className="text-amber-400" />
            <ChevronRight size={15} className="text-zinc-500" />
          </div>
          <span className="text-xs font-black text-white block">Mes performances</span>
          <span className="text-[10px] text-zinc-400">{videosCount} vidéo(s) • {totalViews} vues</span>
        </button>

        <button
          type="button"
          onClick={() => setSubPage('challenges')}
          className="min-h-[76px] p-3.5 rounded-2xl bg-zinc-950 hover:bg-zinc-900 border border-zinc-800 text-left space-y-1 cursor-pointer transition-colors"
        >
          <div className="flex items-center justify-between">
            <Target size={18} className="text-amber-400" />
            <ChevronRight size={15} className="text-zinc-500" />
          </div>
          <span className="text-xs font-black text-white block">Défis de la semaine</span>
          <span className="text-[10px] text-zinc-400">{claimedIds.length}/{WEEKLY_CREATOR_CHALLENGES.length} validé(s)</span>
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
          <span className="text-xs font-black text-white block">Classement Hebdo</span>
          <span className="text-[10px] text-zinc-400">Top 50 Créateurs</span>
        </button>

        <button
          type="button"
          onClick={() => setSubPage('rewards')}
          className="min-h-[76px] p-3.5 rounded-2xl bg-zinc-950 hover:bg-zinc-900 border border-zinc-800 text-left space-y-1 cursor-pointer transition-colors"
        >
          <div className="flex items-center justify-between">
            <Gift size={18} className="text-amber-400" />
            <ChevronRight size={15} className="text-zinc-500" />
          </div>
          <span className="text-xs font-black text-white block">Récompenses &amp; Boost</span>
          <span className="text-[10px] text-zinc-400">Starter à AUDIS Icon</span>
        </button>
      </div>

      {/* Statuts Creator Stars */}
      <div className="p-4 rounded-2xl bg-zinc-950 border border-zinc-800 space-y-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Star size={16} className="text-amber-400" />
            <h3 className="text-xs font-black uppercase tracking-wider text-white">
              Statuts Creator Stars
            </h3>
          </div>
          <button
            type="button"
            onClick={() => runSync(false)}
            disabled={syncing}
            className="min-h-[36px] text-[11px] font-bold text-amber-400 hover:text-amber-300 flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw size={12} className={syncing ? 'animate-spin' : ''} />
            <span>Actualiser</span>
          </button>
        </div>

        <div className="space-y-2">
          {CREATOR_STAR_TIERS.map((tier) => {
            const isUnlocked = weeklyScore >= tier.minScore;
            const isCurrent = currentTier.id === tier.id;
            return (
              <div
                key={tier.id}
                className={`p-3 rounded-xl border ${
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
                  <span className="text-[11px] font-bold text-amber-400">{tier.minScore} pts</span>
                </div>
                <p className="text-[11px] text-zinc-400 mt-1 pl-5">{tier.rewards[0]}</p>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export default CreatorStarsView;

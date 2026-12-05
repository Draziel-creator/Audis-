import React, { useEffect, useState } from 'react';
import {
  Users,
  UserPlus,
  UserCheck,
  UserMinus,
  Ban,
  Eye,
  Smartphone,
  Award,
  Check,
  Search,
  ShieldCheck,
  WifiOff,
  RefreshCw
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { computeSmartMatchScore, lottoShuffle } from '../../utils/smartSearch';
import {
  useNetworkStatus,
  checkRealInternetConnection,
  OFFLINE_ERROR_MESSAGE
} from '../../utils/network';
import {
  HydratedFriendUser,
  subscribeToFollowLists,
  subscribeToBlockedIds,
  hydrateUserProfilesByIds,
  fetchRealSuggestions,
  followUser,
  unfollowUser,
  removeFollower,
  blockUser,
  findContactsOnAudis
} from '../../services/friendsService';
import friendsHeroImg from '../../assets/images/friends_community_hero_1795425732572.jpg';

type FriendsTab = 'followers' | 'following' | 'suggestions';

interface FriendsViewProps {
  onOpenUserProfile: (userId: string) => void;
  externalSearchQuery?: string;
  shuffleSeed?: number;
}

export const FriendsView: React.FC<FriendsViewProps> = ({
  onOpenUserProfile,
  externalSearchQuery = '',
  shuffleSeed = 0
}) => {
  const { currentUser, userProfile, openAuthModal } = useAuth();
  const { isLightTheme, resolvedBgHex } = useTheme();
  const { isOnline, recheck } = useNetworkStatus();
  const [activeTab, setActiveTab] = useState<FriendsTab>('followers');

  const [followerIds, setFollowerIds] = useState<string[]>([]);
  const [followingIds, setFollowingIds] = useState<string[]>([]);
  const [blockedIds, setBlockedIds] = useState<Set<string>>(new Set());

  const [followersList, setFollowersList] = useState<HydratedFriendUser[]>([]);
  const [followingList, setFollowingList] = useState<HydratedFriendUser[]>([]);
  const [suggestionsList, setSuggestionsList] = useState<HydratedFriendUser[]>([]);
  const [contactMatches, setContactMatches] = useState<HydratedFriendUser[]>([]);
  const [contactsFeedback, setContactsFeedback] = useState<string | null>(null);
  const [loadingContacts, setLoadingContacts] = useState(false);

  const [loadingLists, setLoadingLists] = useState(true);
  const [loadingSuggestions, setLoadingSuggestions] = useState(true);
  const [offlineError, setOfflineError] = useState(false);
  const [retryNonce, setRetryNonce] = useState(0);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 2600);
  };

  // Real-time listeners on follows & blocked collections
  useEffect(() => {
    if (!currentUser?.uid) {
      setFollowerIds([]);
      setFollowingIds([]);
      setFollowersList([]);
      setFollowingList([]);
      setLoadingLists(false);
      return;
    }

    setLoadingLists(true);
    const unsubFollows = subscribeToFollowLists(currentUser.uid, (fIds, gIds) => {
      setFollowerIds(fIds);
      setFollowingIds(gIds);
    });

    const unsubBlocked = subscribeToBlockedIds(currentUser.uid, (allBlocked) => {
      setBlockedIds(allBlocked);
    });

    return () => {
      unsubFollows();
      unsubBlocked();
    };
  }, [currentUser?.uid]);

  // Hydrate Abonnés & Abonnements from Firestore `users` whenever follow/blocked sets change
  useEffect(() => {
    let active = true;
    async function hydrate() {
      if (!currentUser?.uid) {
        setLoadingLists(false);
        return;
      }
      const [hydratedFollowers, hydratedFollowing] = await Promise.all([
        hydrateUserProfilesByIds(followerIds, currentUser.uid, { excludeSet: blockedIds }),
        hydrateUserProfilesByIds(followingIds, currentUser.uid, { excludeSet: blockedIds })
      ]);
      if (active) {
        setFollowersList(hydratedFollowers);
        setFollowingList(hydratedFollowing);
        setLoadingLists(false);
      }
    }
    hydrate();
    return () => {
      active = false;
    };
  }, [currentUser?.uid, followerIds, followingIds, blockedIds]);

  // Reload real suggestions cleanly whenever following/followers/blocked changes
  useEffect(() => {
    let active = true;
    async function loadSug() {
      setLoadingSuggestions(true);
      setOfflineError(false);
      const online = await checkRealInternetConnection(3000);
      if (!online) {
        if (active) {
          setOfflineError(true);
          setLoadingSuggestions(false);
          setLoadingLists(false);
        }
        return;
      }
      try {
        const list = await fetchRealSuggestions(currentUser?.uid, {
          followingIds,
          followerIds,
          blockedIds,
          maxResults: 30
        });
        if (active) {
          setSuggestionsList(lottoShuffle(list));
          setLoadingSuggestions(false);
        }
      } catch {
        const stillOnline = await checkRealInternetConnection(2500, true);
        if (active) {
          if (!stillOnline) setOfflineError(true);
          setLoadingSuggestions(false);
        }
      }
    }
    loadSug();
    return () => {
      active = false;
    };
  }, [currentUser?.uid, followingIds, followerIds, blockedIds, shuffleSeed, retryNonce]);

  useEffect(() => {
    if (isOnline && offlineError) {
      setOfflineError(false);
      setRetryNonce((n) => n + 1);
    }
  }, [isOnline, offlineError]);

  const handleAddFriend = async (target: HydratedFriendUser) => {
    if (!currentUser) {
      openAuthModal('Connectez-vous pour ajouter des amis sur AUDIS');
      return;
    }
    setBusyUserId(target.uid);
    const ok = await followUser(currentUser.uid, target.uid, userProfile);
    setBusyUserId(null);
    if (ok) {
      // Remove immediately from Suggestions and Contact Matches (onSnapshot also updates Abonnements)
      setSuggestionsList((prev) => prev.filter((u) => u.uid !== target.uid));
      setContactMatches((prev) => prev.filter((u) => u.uid !== target.uid));
      showToast(`${target.displayName} ajouté à vos abonnements`);
    }
  };

  const handleUnfollow = async (target: HydratedFriendUser) => {
    if (!currentUser) return;
    setBusyUserId(target.uid);
    const ok = await unfollowUser(currentUser.uid, target.uid);
    setBusyUserId(null);
    if (ok) {
      showToast(`Vous ne suivez plus ${target.displayName}`);
    }
  };

  const handleRemoveFollower = async (target: HydratedFriendUser) => {
    if (!currentUser) return;
    setBusyUserId(target.uid);
    const ok = await removeFollower(currentUser.uid, target.uid);
    setBusyUserId(null);
    if (ok) {
      showToast(`${target.displayName} retiré de vos abonnés`);
    }
  };

  const handleBlock = async (target: HydratedFriendUser) => {
    if (!currentUser) return;
    setBusyUserId(target.uid);
    const ok = await blockUser(currentUser.uid, target.uid);
    setBusyUserId(null);
    if (ok) {
      setSuggestionsList((prev) => prev.filter((u) => u.uid !== target.uid));
      setContactMatches((prev) => prev.filter((u) => u.uid !== target.uid));
      showToast(`${target.displayName} a été bloqué`);
    }
  };

  const handleFindContacts = async () => {
    if (!currentUser) {
      openAuthModal('Connectez-vous pour retrouver vos contacts sur AUDIS');
      return;
    }
    setLoadingContacts(true);
    setContactsFeedback(null);

    const res = await findContactsOnAudis(currentUser.uid, {
      followingIds,
      blockedIds
    });

    setLoadingContacts(false);

    if (res.status === 'denied') {
      setContactsFeedback("Permission refusée. Vous pouvez réessayer à tout moment.");
      return;
    }
    if (res.status === 'unsupported') {
      setContactsFeedback(
        "L'accès direct au répertoire téléphone est disponible sur mobile Android/Chrome compatible."
      );
      return;
    }
    if (res.status === 'empty' || res.matches.length === 0) {
      setContactMatches([]);
      setContactsFeedback('Aucun de vos contacts sélectionnés n’a encore de compte AUDIS.');
      return;
    }

    const followingSet = new Set(followingIds);
    const unfollowedMatches = res.matches.filter((m) => !followingSet.has(m.uid));
    setContactMatches(unfollowedMatches);
    if (unfollowedMatches.length === 0) {
      setContactsFeedback('Vous suivez déjà tous vos contacts trouvés sur AUDIS.');
    }
  };

  const effectiveQuery = (externalSearchQuery || searchTerm).trim();

  const filterBySearch = (list: HydratedFriendUser[]) => {
    if (!effectiveQuery) return list;
    return list
      .map((u) => ({
        user: u,
        score: computeSmartMatchScore(effectiveQuery, [
          u.displayName,
          u.businessName || '',
          u.username || '',
          u.city || '',
          u.campus || ''
        ])
      }))
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score)
      .map((entry) => entry.user);
  };

  const filteredFollowers = filterBySearch(followersList);
  const filteredFollowing = filterBySearch(followingList);
  const filteredSuggestions = filterBySearch(suggestionsList);

  const renderAvatar = (u: HydratedFriendUser) => {
    if (u.avatarUrl) {
      return (
        <img
          src={u.avatarUrl}
          alt={u.displayName}
          referrerPolicy="no-referrer"
          className="w-12 h-12 rounded-full object-cover bg-zinc-800 border border-zinc-700 shrink-0"
        />
      );
    }
    return (
      <div className="w-12 h-12 rounded-full bg-zinc-800 border border-zinc-700 flex items-center justify-center text-sm font-black text-amber-400 shrink-0">
        {u.displayName.charAt(0).toUpperCase()}
      </div>
    );
  };

  return (
    <div className="px-3.5 sm:px-4 pt-3 pb-10 md:grid md:grid-cols-12 md:gap-6 items-start space-y-4 md:space-y-0">
      {/* LEFT COLUMN ON TABLET/PC: Hero + 3 Tabs + Search */}
      <div className="md:col-span-5 lg:col-span-4 md:sticky md:top-20 space-y-4">
      {/* Editorial Hero Header */}
      <div
        className={`rounded-3xl border overflow-hidden shadow-xl ${
          isLightTheme ? 'bg-slate-50 border-slate-200' : 'bg-zinc-950 border-zinc-800'
        }`}
      >
        <div className="grid grid-cols-12 items-stretch">
          <div className="col-span-5 sm:col-span-4 relative aspect-[3/4] max-h-48 sm:max-h-56 bg-zinc-900">
            <img
              src={friendsHeroImg}
              alt="Communauté Amis AUDIS"
              className="w-full h-full object-cover object-top"
            />
            <div
              className="absolute inset-0 pointer-events-none"
              style={{
                background: isLightTheme
                  ? `linear-gradient(to right, transparent 60%, ${resolvedBgHex || '#ffffff'} 100%)`
                  : 'linear-gradient(to right, transparent 55%, rgba(9,9,11,0.9) 100%)'
              }}
            />
          </div>
          <div className="col-span-7 sm:col-span-8 p-4 sm:p-5 flex flex-col justify-between">
            <div className="space-y-1.5">
              <div
                className={`flex items-center gap-1.5 text-[11px] font-black uppercase tracking-widest ${
                  isLightTheme ? 'text-amber-700' : 'text-amber-400'
                }`}
              >
                <Users size={13} />
                <span>Espace Amis</span>
              </div>
              <h2 className="text-lg sm:text-xl font-black text-white leading-tight tracking-tight">
                Votre réseau en temps réel
              </h2>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Suivez des créateurs et vendeurs instantanément sans attente ni confirmation.
              </p>
            </div>

            <div
              className={`flex items-center gap-4 pt-3 border-t mt-3 ${
                isLightTheme ? 'border-slate-200' : 'border-zinc-900'
              }`}
            >
              <button
                type="button"
                onClick={() => setActiveTab('followers')}
                className="text-left cursor-pointer"
              >
                <span className="text-base font-black text-white block leading-none">
                  {followersList.length}
                </span>
                <span className="text-[11px] text-zinc-400">Abonnés</span>
              </button>
              <div className={`h-6 w-px ${isLightTheme ? 'bg-slate-200' : 'bg-zinc-800'}`} />
              <button
                type="button"
                onClick={() => setActiveTab('following')}
                className="text-left cursor-pointer"
              >
                <span className="text-base font-black text-white block leading-none">
                  {followingList.length}
                </span>
                <span className="text-[11px] text-zinc-400">Abonnements</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* 3 Tabs Strictly: Abonnés | Abonnements | Suggestions */}
      <div
        className={`grid grid-cols-3 gap-1.5 p-1 rounded-2xl border ${
          isLightTheme ? 'bg-slate-100 border-slate-200' : 'bg-zinc-950 border-zinc-800'
        }`}
      >
        <button
          type="button"
          onClick={() => setActiveTab('followers')}
          className={`min-h-[44px] px-2 rounded-xl text-xs font-black transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
            activeTab === 'followers'
              ? 'bg-amber-400 text-black shadow-md'
              : isLightTheme
                ? 'text-slate-700 hover:text-slate-950'
                : 'text-zinc-400 hover:text-white'
          }`}
        >
          <span>Abonnés</span>
          <span className={activeTab === 'followers' ? 'text-black/75' : 'text-zinc-500'}>
            ({followersList.length})
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('following')}
          className={`min-h-[44px] px-2 rounded-xl text-xs font-black transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
            activeTab === 'following'
              ? 'bg-amber-400 text-black shadow-md'
              : isLightTheme
                ? 'text-slate-700 hover:text-slate-950'
                : 'text-zinc-400 hover:text-white'
          }`}
        >
          <span>Abonnements</span>
          <span className={activeTab === 'following' ? 'text-black/75' : 'text-zinc-500'}>
            ({followingList.length})
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('suggestions')}
          className={`min-h-[44px] px-2 rounded-xl text-xs font-black transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
            activeTab === 'suggestions'
              ? 'bg-amber-400 text-black shadow-md'
              : isLightTheme
                ? 'text-slate-700 hover:text-slate-950'
                : 'text-zinc-400 hover:text-white'
          }`}
        >
          <span>Suggestions</span>
        </button>
      </div>

      {/* Search Bar inside Espace Amis */}
      <div className="relative">
        <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-500" />
        <input
          type="text"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          placeholder="Rechercher par nom..."
          className="w-full min-h-[44px] pl-9 pr-4 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-amber-400 transition-colors"
        />
      </div>
      </div>

      {/* RIGHT COLUMN ON TABLET/PC: Offline Alert + Active Tab List */}
      <div className="md:col-span-7 lg:col-span-8 space-y-3">

      {(offlineError || !isOnline) && (
        <div
          className={`p-4 rounded-2xl border flex items-center justify-between gap-3 ${
            isLightTheme ? 'bg-rose-50 border-rose-200 text-rose-900' : 'bg-zinc-900 border-rose-500/40 text-zinc-100'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <WifiOff size={18} className="text-rose-500 shrink-0" />
            <span className="text-xs font-semibold leading-snug">{OFFLINE_ERROR_MESSAGE}</span>
          </div>
          <button
            type="button"
            onClick={async () => {
              const ok = await recheck();
              if (ok) {
                setOfflineError(false);
                setRetryNonce((n) => n + 1);
              }
            }}
            className="shrink-0 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw size={12} />
            <span>Réessayer</span>
          </button>
        </div>
      )}

      {/* =========================================================================
          TAB 1: ABONNÉS
         ========================================================================= */}
      {activeTab === 'followers' && (
        <div className="space-y-2.5">
          {!currentUser ? (
            <div className="p-6 rounded-2xl bg-zinc-950 border border-zinc-800 text-center space-y-3">
              <p className="text-xs text-zinc-300">
                Connectez-vous pour voir vos abonnés en temps réel.
              </p>
              <button
                type="button"
                onClick={() => openAuthModal('Connectez-vous pour voir vos abonnés')}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-black text-xs font-black cursor-pointer"
              >
                Se connecter
              </button>
            </div>
          ) : loadingLists ? (
            <div className="space-y-2.5">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-20 rounded-2xl bg-zinc-900/70 border border-zinc-800 animate-pulse" />
              ))}
            </div>
          ) : filteredFollowers.length === 0 ? (
            <div className="py-12 px-5 rounded-2xl bg-zinc-950 border border-zinc-800 text-center space-y-2.5">
              <Users size={28} className="mx-auto text-zinc-600" />
              <p className="text-xs text-zinc-300 font-medium leading-relaxed max-w-xs mx-auto">
                Tu n&apos;as pas encore d&apos;abonnés. Partage ton profil pour te faire découvrir.
              </p>
            </div>
          ) : (
            filteredFollowers.map((person) => {
              const iFollowBack = followingIds.includes(person.uid);
              const isBusy = busyUserId === person.uid;
              return (
                <div
                  key={person.uid}
                  className="p-3.5 rounded-2xl bg-zinc-950 border border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <button
                    type="button"
                    onClick={() => onOpenUserProfile(person.uid)}
                    className="flex items-center gap-3 min-w-0 text-left cursor-pointer group"
                  >
                    {renderAvatar(person)}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-sm font-bold text-white truncate group-hover:underline">
                          {person.displayName}
                        </span>
                        {(person.isPro || person.isPremium) && (
                          <span title="Membre Pro Vérifié" className="text-blue-400 shrink-0 inline-flex items-center">
                            <ShieldCheck size={14} strokeWidth={2.6} />
                          </span>
                        )}
                        {person.ambassadorBadge && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-amber-400/15 border border-amber-400/40 text-amber-300 text-[9px] font-black">
                            <Award size={9} />
                            <span>{person.ambassadorBadge}</span>
                          </span>
                        )}
                      </div>
                      {person.city && (
                        <span className="text-[11px] text-zinc-400 block truncate mt-0.5">
                          {person.city}
                        </span>
                      )}
                    </div>
                  </button>

                  {/* 3 Actions + optional follow-back */}
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      onClick={() => onOpenUserProfile(person.uid)}
                      className="min-h-[40px] px-3 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 text-[11px] font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Eye size={13} />
                      <span>Voir le profil</span>
                    </button>

                    {!iFollowBack && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleAddFriend(person)}
                        className="min-h-[40px] px-3 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-black text-[11px] font-black flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        <UserPlus size={13} />
                        <span>Ajouter</span>
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleRemoveFollower(person)}
                      className="min-h-[40px] px-3 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-300 text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <UserMinus size={13} />
                      <span>Retirer</span>
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleBlock(person)}
                      className="min-h-[40px] px-3 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-400 hover:text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <Ban size={13} />
                      <span>Bloquer</span>
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* =========================================================================
          TAB 2: ABONNEMENTS
         ========================================================================= */}
      {activeTab === 'following' && (
        <div className="space-y-2.5">
          {!currentUser ? (
            <div className="p-6 rounded-2xl bg-zinc-950 border border-zinc-800 text-center space-y-3">
              <p className="text-xs text-zinc-300">
                Connectez-vous pour voir vos abonnements.
              </p>
              <button
                type="button"
                onClick={() => openAuthModal('Connectez-vous pour voir vos abonnements')}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-black text-xs font-black cursor-pointer"
              >
                Se connecter
              </button>
            </div>
          ) : loadingLists ? (
            <div className="space-y-2.5">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-20 rounded-2xl bg-zinc-900/70 border border-zinc-800 animate-pulse" />
              ))}
            </div>
          ) : filteredFollowing.length === 0 ? (
            <div className="py-12 px-5 rounded-2xl bg-zinc-950 border border-zinc-800 text-center space-y-3">
              <UserCheck size={28} className="mx-auto text-zinc-600" />
              <p className="text-xs text-zinc-300 font-medium leading-relaxed max-w-xs mx-auto">
                Tu ne suis personne pour l&apos;instant. Découvre des personnes dans Suggestions.
              </p>
              <button
                type="button"
                onClick={() => setActiveTab('suggestions')}
                className="min-h-[44px] px-5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-black text-xs font-black cursor-pointer"
              >
                Voir Suggestions
              </button>
            </div>
          ) : (
            filteredFollowing.map((person) => {
              const isBusy = busyUserId === person.uid;
              return (
                <div
                  key={person.uid}
                  className="p-3.5 rounded-2xl bg-zinc-950 border border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <button
                    type="button"
                    onClick={() => onOpenUserProfile(person.uid)}
                    className="flex items-center gap-3 min-w-0 text-left cursor-pointer group"
                  >
                    {renderAvatar(person)}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-sm font-bold text-white truncate group-hover:underline">
                          {person.displayName}
                        </span>
                        {(person.isPro || person.isPremium) && (
                          <span title="Membre Pro Vérifié" className="text-blue-400 shrink-0 inline-flex items-center">
                            <ShieldCheck size={14} strokeWidth={2.6} />
                          </span>
                        )}
                        {person.ambassadorBadge && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-amber-400/15 border border-amber-400/40 text-amber-300 text-[9px] font-black">
                            <Award size={9} />
                            <span>{person.ambassadorBadge}</span>
                          </span>
                        )}
                      </div>
                      {person.city && (
                        <span className="text-[11px] text-zinc-400 block truncate mt-0.5">
                          {person.city}
                        </span>
                      )}
                    </div>
                  </button>

                  {/* 3 Actions: Voir le profil, Se désabonner, Bloquer */}
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      onClick={() => onOpenUserProfile(person.uid)}
                      className="min-h-[40px] px-3 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 text-[11px] font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Eye size={13} />
                      <span>Voir le profil</span>
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleUnfollow(person)}
                      className="min-h-[40px] px-3 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <UserMinus size={13} />
                      <span>Se désabonner</span>
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleBlock(person)}
                      className="min-h-[40px] px-3 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-400 hover:text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <Ban size={13} />
                      <span>Bloquer</span>
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* =========================================================================
          TAB 3: SUGGESTIONS (Contacts téléphone + Utilisateurs réels Firebase)
         ========================================================================= */}
      {activeTab === 'suggestions' && (
        <div className="space-y-4">
          {/* Phone Contacts Discovery Button */}
          <div className="p-3.5 rounded-2xl bg-zinc-950 border border-zinc-800 space-y-2.5">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex-1 min-w-0 space-y-0.5">
                <h3 className="text-xs font-black text-white">Contacts du téléphone</h3>
                <p className="text-[11px] text-zinc-400 leading-relaxed">
                  Affiche uniquement vos contacts qui ont déjà un compte AUDIS.
                </p>
              </div>
              <button
                type="button"
                disabled={loadingContacts}
                onClick={handleFindContacts}
                className={`w-full sm:w-auto justify-center min-h-[42px] px-3.5 py-2 rounded-xl border text-xs font-black flex items-center gap-2 shrink-0 cursor-pointer disabled:opacity-50 ${
                  isLightTheme
                    ? 'bg-amber-50 hover:bg-amber-100 border-amber-500 text-amber-800'
                    : 'bg-zinc-900 hover:bg-zinc-800 border-amber-400/50 text-amber-400'
                }`}
              >
                <Smartphone size={14} className="shrink-0" />
                <span>{loadingContacts ? 'Recherche...' : 'Trouver mes amis dans mes contacts'}</span>
              </button>
            </div>

            {contactsFeedback && (
              <p className="text-[11px] text-zinc-400 bg-zinc-900/70 px-3 py-2 rounded-xl border border-zinc-800">
                {contactsFeedback}
              </p>
            )}

            {contactMatches.length > 0 && (
              <div className="space-y-2 pt-1">
                {contactMatches.map((person) => (
                  <div
                    key={person.uid}
                    className="p-2.5 rounded-xl bg-zinc-900 border border-zinc-800 flex items-center justify-between gap-2.5"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenUserProfile(person.uid)}
                      className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
                    >
                      {renderAvatar(person)}
                      <div className="min-w-0">
                        <span className="text-xs font-bold text-white block truncate">
                          {person.displayName}
                        </span>
                        <span className="text-[10px] text-amber-400 font-semibold">
                          Contact sur AUDIS
                        </span>
                      </div>
                    </button>

                    <button
                      type="button"
                      disabled={busyUserId === person.uid}
                      onClick={() => handleAddFriend(person)}
                      className="min-h-[40px] px-4 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-black text-xs font-black flex items-center gap-1 shrink-0 cursor-pointer"
                    >
                      <UserPlus size={13} />
                      <span>Ajouter</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Real Firebase User Suggestions */}
          {loadingSuggestions ? (
            <div className="space-y-2.5">
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className="h-20 rounded-2xl bg-zinc-900/70 border border-zinc-800 animate-pulse" />
              ))}
            </div>
          ) : filteredSuggestions.length === 0 ? (
            <div className="py-10 px-4 rounded-2xl bg-zinc-950 border border-zinc-800 text-center space-y-2">
              <Check size={24} className="mx-auto text-amber-400" />
              <p className="text-xs text-zinc-400">
                Aucune nouvelle suggestion pour le moment.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredSuggestions.map((person) => {
                const isBusy = busyUserId === person.uid;
                return (
                  <div
                    key={person.uid}
                    className="p-3.5 rounded-2xl bg-zinc-950 border border-zinc-800 flex items-center justify-between gap-3"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenUserProfile(person.uid)}
                      className="flex items-center gap-3 min-w-0 text-left cursor-pointer group flex-1"
                    >
                      {renderAvatar(person)}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-sm font-bold text-white truncate group-hover:underline">
                            {person.displayName}
                          </span>
                          {(person.isPro || person.isPremium) && (
                            <span title="Membre Pro Vérifié" className="text-blue-400 shrink-0 inline-flex items-center">
                              <ShieldCheck size={14} strokeWidth={2.6} />
                            </span>
                          )}
                          {person.ambassadorBadge && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-amber-400/15 border border-amber-400/40 text-amber-300 text-[9px] font-black">
                              <Award size={9} />
                              <span>{person.ambassadorBadge}</span>
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 text-[11px] text-zinc-400 mt-0.5">
                          {person.followsMe && (
                            <span className="text-amber-400 font-semibold">Te suit</span>
                          )}
                          {person.city && <span className="truncate">{person.city}</span>}
                        </div>
                      </div>
                    </button>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onOpenUserProfile(person.uid)}
                        className="min-h-[40px] px-2.5 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 text-[11px] font-bold hidden sm:flex items-center gap-1 cursor-pointer"
                      >
                        <Eye size={13} />
                        <span>Profil</span>
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleAddFriend(person)}
                        className="min-h-[44px] px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 active:scale-95 text-black text-xs font-black flex items-center gap-1.5 cursor-pointer transition-all disabled:opacity-50"
                      >
                        <UserPlus size={14} />
                        <span>{isBusy ? '...' : 'Ajouter'}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Subtle Toast */}
      {toastMessage && (
        <div className="fixed bottom-24 md:bottom-6 left-1/2 md:left-[calc(50%+3rem)] -translate-x-1/2 z-50 px-4 py-2.5 rounded-full bg-zinc-900 border border-amber-400/50 text-white text-xs font-bold shadow-2xl">
          {toastMessage}
        </div>
      )}
      </div>
    </div>
  );
};

export default FriendsView;

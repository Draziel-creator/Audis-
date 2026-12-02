import React, { useEffect, useState } from 'react';
import { X, Search, UserPlus, Check, Award } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  HydratedFriendUser,
  fetchUserFollowersList,
  fetchUserFollowingList,
  subscribeToFollowCounts,
  subscribeToFollowLists,
  followUser,
  unfollowUser
} from '../../services/friendsService';

interface FollowListModalProps {
  isOpen: boolean;
  targetUserId: string;
  targetUserName?: string;
  initialTab: 'followers' | 'following';
  onClose: () => void;
  onOpenUserProfile?: (userId: string) => void;
}

export const FollowListModal: React.FC<FollowListModalProps> = ({
  isOpen,
  targetUserId,
  targetUserName,
  initialTab,
  onClose,
  onOpenUserProfile
}) => {
  const { currentUser, userProfile, openAuthModal } = useAuth();
  const [activeTab, setActiveTab] = useState<'followers' | 'following'>(initialTab);
  const [searchQuery, setSearchQuery] = useState('');
  const [followers, setFollowers] = useState<HydratedFriendUser[]>([]);
  const [following, setFollowing] = useState<HydratedFriendUser[]>([]);
  const [counts, setCounts] = useState({ followersCount: 0, followingCount: 0 });
  const [myFollowingIds, setMyFollowingIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [busyUid, setBusyUid] = useState<string | null>(null);

  useEffect(() => {
    setActiveTab(initialTab);
    setSearchQuery('');
  }, [initialTab, targetUserId, isOpen]);

  // Real-time counts for the inspected profile from Firestore `follows`
  useEffect(() => {
    if (!isOpen || !targetUserId) return;
    return subscribeToFollowCounts(targetUserId, setCounts);
  }, [isOpen, targetUserId]);

  // Real-time tracking of which users current viewer follows
  useEffect(() => {
    if (!isOpen || !currentUser?.uid) {
      setMyFollowingIds(new Set());
      return;
    }
    return subscribeToFollowLists(currentUser.uid, (_fIds, gIds) => {
      setMyFollowingIds(new Set(gIds));
    });
  }, [isOpen, currentUser?.uid]);

  // Load hydrated followers & following lists from Firestore `follows`
  useEffect(() => {
    if (!isOpen || !targetUserId) return;
    let active = true;
    async function load() {
      setLoading(true);
      const [fList, gList] = await Promise.all([
        fetchUserFollowersList(targetUserId, currentUser?.uid),
        fetchUserFollowingList(targetUserId, currentUser?.uid)
      ]);
      if (active) {
        setFollowers(fList);
        setFollowing(gList);
        setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [isOpen, targetUserId, currentUser?.uid, counts.followersCount, counts.followingCount]);

  if (!isOpen) return null;

  const activeList = activeTab === 'followers' ? followers : following;
  const qLower = searchQuery.trim().toLowerCase();
  const filteredList = !qLower
    ? activeList
    : activeList.filter(
        (u) =>
          u.displayName.toLowerCase().includes(qLower) ||
          (u.businessName || '').toLowerCase().includes(qLower) ||
          (u.username || '').toLowerCase().includes(qLower)
      );

  const handleToggleRowFollow = async (person: HydratedFriendUser) => {
    if (!currentUser) {
      openAuthModal('Connectez-vous pour suivre ce membre');
      return;
    }
    if (person.uid === currentUser.uid) return;
    setBusyUid(person.uid);
    const currentlyFollowing = myFollowingIds.has(person.uid);
    if (currentlyFollowing) {
      await unfollowUser(currentUser.uid, person.uid);
    } else {
      await followUser(currentUser.uid, person.uid, userProfile);
    }
    setBusyUid(null);
  };

  return (
    <div
      className="fixed inset-0 z-[60] bg-black/85 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md bg-zinc-950 border-t sm:border border-zinc-800 rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col h-[82vh] sm:max-h-[82vh] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="p-4 border-b border-zinc-800 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-sm font-black text-white truncate">
              {targetUserName || 'Communauté'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-zinc-900 border border-zinc-800 text-zinc-400 hover:text-white flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        {/* Sub-tabs: Abonnés | Abonnements */}
        <div className="grid grid-cols-2 border-b border-zinc-800 bg-zinc-950">
          <button
            type="button"
            onClick={() => setActiveTab('followers')}
            className={`min-h-[44px] py-2.5 text-xs font-black transition-all cursor-pointer relative ${
              activeTab === 'followers' ? 'text-white' : 'text-zinc-500 hover:text-zinc-300'
            }`}
          >
            <span>Abonnés ({counts.followersCount})</span>
            {activeTab === 'followers' && (
              <span className="absolute bottom-0 left-4 right-4 h-0.5 bg-amber-400 rounded-full" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('following')}
            className={`min-h-[44px] py-2.5 text-xs font-black transition-all cursor-pointer relative ${
              activeTab === 'following' ? 'text-white' : 'text-zinc-500 hover:text-zinc-300'
            }`}
          >
            <span>Abonnements ({counts.followingCount})</span>
            {activeTab === 'following' && (
              <span className="absolute bottom-0 left-4 right-4 h-0.5 bg-amber-400 rounded-full" />
            )}
          </button>
        </div>

        {/* Instant Live Search Bar */}
        <div className="p-3.5 border-b border-zinc-900">
          <div className="relative">
            <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Rechercher par nom..."
              className="w-full min-h-[42px] pl-9 pr-4 py-2 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-amber-400"
            />
          </div>
        </div>

        {/* List Content */}
        <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5">
          {loading ? (
            <div className="space-y-2">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-14 rounded-2xl bg-zinc-900/70 border border-zinc-800 animate-pulse" />
              ))}
            </div>
          ) : filteredList.length === 0 ? (
            <div className="py-12 px-4 text-center text-xs text-zinc-400">
              {qLower
                ? `Aucun résultat pour « ${searchQuery} »`
                : activeTab === 'followers'
                  ? 'Aucun abonné pour le moment'
                  : 'Ne suit personne pour le moment'}
            </div>
          ) : (
            filteredList.map((person) => {
              const isSelf = currentUser?.uid === person.uid;
              const isFollowed = myFollowingIds.has(person.uid);
              const isBusy = busyUid === person.uid;

              return (
                <div
                  key={person.uid}
                  className="p-2.5 rounded-2xl bg-zinc-900/70 border border-zinc-800 flex items-center justify-between gap-3"
                >
                  <button
                    type="button"
                    onClick={() => {
                      if (onOpenUserProfile) {
                        onClose();
                        onOpenUserProfile(person.uid);
                      }
                    }}
                    className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer group"
                  >
                    {person.avatarUrl ? (
                      <img
                        src={person.avatarUrl}
                        alt={person.displayName}
                        referrerPolicy="no-referrer"
                        className="w-11 h-11 rounded-full object-cover bg-zinc-800 border border-zinc-700 shrink-0"
                      />
                    ) : (
                      <div className="w-11 h-11 rounded-full bg-zinc-800 border border-zinc-700 flex items-center justify-center text-sm font-black text-amber-400 shrink-0">
                        {person.displayName.charAt(0).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs font-bold text-white truncate group-hover:underline">
                          {person.displayName}
                        </span>
                        {person.ambassadorBadge && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-amber-400/15 border border-amber-400/40 text-amber-300 text-[9px] font-black">
                            <Award size={9} />
                            <span>{person.ambassadorBadge}</span>
                          </span>
                        )}
                      </div>
                      {person.city && (
                        <span className="text-[11px] text-zinc-400 block truncate">
                          {person.city}
                        </span>
                      )}
                    </div>
                  </button>

                  {!isSelf && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleToggleRowFollow(person)}
                      className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-black flex items-center gap-1.5 shrink-0 cursor-pointer transition-all disabled:opacity-50 ${
                        isFollowed
                          ? 'bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700'
                          : 'bg-amber-400 hover:bg-amber-300 text-black'
                      }`}
                    >
                      {isFollowed ? (
                        <>
                          <Check size={12} className="text-amber-400" />
                          <span>Suivi</span>
                        </>
                      ) : (
                        <>
                          <UserPlus size={12} />
                          <span>Suivre</span>
                        </>
                      )}
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};

export default FollowListModal;

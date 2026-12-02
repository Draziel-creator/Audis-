import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { X, UserPlus, Check, Users } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  HydratedFriendUser,
  fetchRealSuggestions,
  followUser,
  subscribeToBlockedIds,
  subscribeToFollowLists
} from '../../services/friendsService';

interface ReelsFriendsSliderProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenUserProfile: (userId: string) => void;
}

export const ReelsFriendsSlider: React.FC<ReelsFriendsSliderProps> = ({
  isOpen,
  onClose,
  onOpenUserProfile
}) => {
  const { currentUser, userProfile, openAuthModal } = useAuth();
  const [cards, setCards] = useState<HydratedFriendUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [followedInSlider, setFollowedInSlider] = useState<Record<string, boolean>>({});
  const [followingIds, setFollowingIds] = useState<string[]>([]);
  const [followerIds, setFollowerIds] = useState<string[]>([]);
  const [blockedIds, setBlockedIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!isOpen || !currentUser?.uid) return;
    const u1 = subscribeToFollowLists(currentUser.uid, (fIds, gIds) => {
      setFollowerIds(fIds);
      setFollowingIds(gIds);
    });
    const u2 = subscribeToBlockedIds(currentUser.uid, (allBlocked) => {
      setBlockedIds(allBlocked);
    });
    return () => {
      u1();
      u2();
    };
  }, [isOpen, currentUser?.uid]);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    async function load() {
      setLoading(true);
      setFollowedInSlider({});
      const users = await fetchRealSuggestions(currentUser?.uid, {
        followingIds,
        followerIds,
        blockedIds,
        maxResults: 12,
        includeFollowerCounts: true
      });
      if (active) {
        setCards(users);
        setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [isOpen, currentUser?.uid]);

  if (!isOpen) return null;

  const handleFollowCard = async (person: HydratedFriendUser) => {
    if (!currentUser) {
      openAuthModal('Connectez-vous pour suivre cette personne');
      return;
    }
    if (followedInSlider[person.uid]) return;
    const ok = await followUser(currentUser.uid, person.uid, userProfile);
    if (ok) {
      setFollowedInSlider((prev) => ({ ...prev, [person.uid]: true }));
      // Disappear after 1 second as requested
      setTimeout(() => {
        setCards((prev) => prev.filter((c) => c.uid !== person.uid));
      }, 1000);
    }
  };

  return (
    <motion.div
      initial={{ x: '100%', opacity: 0 }}
      animate={{ x: 0, opacity: 1 }}
      exit={{ x: '100%', opacity: 0 }}
      transition={{ type: 'spring', stiffness: 280, damping: 28 }}
      className="absolute inset-x-0 bottom-20 z-40 px-3 pointer-events-auto"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="rounded-3xl bg-zinc-950/95 backdrop-blur-xl border border-zinc-800 shadow-2xl p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="w-7 h-7 rounded-full bg-amber-400/15 border border-amber-400/40 text-amber-400 flex items-center justify-center">
              <Users size={14} />
            </span>
            <div>
              <h3 className="text-sm font-black text-white">Découvre des personnes</h3>
              <p className="text-[11px] text-zinc-400">
                Créateurs et vendeurs actifs sur AUDIS
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="w-8 h-8 rounded-full bg-zinc-900 border border-zinc-800 text-zinc-400 hover:text-white flex items-center justify-center cursor-pointer"
          >
            <X size={15} />
          </button>
        </div>

        {loading ? (
          <div className="flex gap-3 overflow-x-auto no-scrollbar py-1">
            {[1, 2, 3].map((n) => (
              <div key={n} className="w-36 h-44 rounded-2xl bg-zinc-900 border border-zinc-800 shrink-0 animate-pulse" />
            ))}
          </div>
        ) : cards.length === 0 ? (
          <div className="py-5 text-center text-xs text-zinc-400">
            Toutes les suggestions disponibles ont été ajoutées.
          </div>
        ) : (
          <div className="flex items-stretch gap-3 overflow-x-auto no-scrollbar snap-x snap-mandatory py-1">
            {cards.map((person) => {
              const isAdded = Boolean(followedInSlider[person.uid]);
              return (
                <div
                  key={person.uid}
                  className="w-36 shrink-0 snap-start rounded-2xl bg-zinc-900 border border-zinc-800 p-3 flex flex-col items-center text-center gap-2.5"
                >
                  <button
                    type="button"
                    onClick={() => onOpenUserProfile(person.uid)}
                    className="flex flex-col items-center gap-2 cursor-pointer group w-full"
                  >
                    {person.avatarUrl ? (
                      <img
                        src={person.avatarUrl}
                        alt={person.displayName}
                        referrerPolicy="no-referrer"
                        className="w-16 h-16 rounded-full object-cover bg-zinc-800 border-2 border-zinc-700 group-hover:border-amber-400 transition-colors"
                      />
                    ) : (
                      <div className="w-16 h-16 rounded-full bg-zinc-800 border-2 border-zinc-700 flex items-center justify-center text-lg font-black text-amber-400">
                        {person.displayName.charAt(0).toUpperCase()}
                      </div>
                    )}

                    <div className="w-full min-w-0">
                      <span className="text-xs font-bold text-white block truncate">
                        {person.displayName}
                      </span>
                      <span className="text-[11px] text-zinc-400 block mt-0.5">
                        {person.followersCount ?? 0} abonnés
                      </span>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleFollowCard(person)}
                    className={`w-full min-h-[38px] rounded-xl text-xs font-black flex items-center justify-center gap-1 cursor-pointer transition-all mt-auto ${
                      isAdded
                        ? 'bg-zinc-800 text-zinc-300 border border-zinc-700'
                        : 'bg-amber-400 hover:bg-amber-300 text-black active:scale-95'
                    }`}
                  >
                    {isAdded ? (
                      <>
                        <Check size={13} className="text-amber-400" />
                        <span>Suivi</span>
                      </>
                    ) : (
                      <>
                        <UserPlus size={13} />
                        <span>Ajouter</span>
                      </>
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </motion.div>
  );
};

export default ReelsFriendsSlider;

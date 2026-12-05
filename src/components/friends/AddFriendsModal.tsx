import React, { useEffect, useState } from 'react';
import { X, UserPlus, Check, Smartphone, Users, Award } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  HydratedFriendUser,
  fetchRealSuggestions,
  followUser,
  findContactsOnAudis,
  markFriendsModalDismissedToday,
  subscribeToBlockedIds,
  subscribeToFollowLists
} from '../../services/friendsService';

interface AddFriendsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenUserProfile?: (userId: string) => void;
}

export const AddFriendsModal: React.FC<AddFriendsModalProps> = ({
  isOpen,
  onClose,
  onOpenUserProfile
}) => {
  const { currentUser, userProfile, openAuthModal } = useAuth();
  const [suggestions, setSuggestions] = useState<HydratedFriendUser[]>([]);
  const [contactMatches, setContactMatches] = useState<HydratedFriendUser[]>([]);
  const [contactsNotice, setContactsNotice] = useState<string | null>(null);
  const [loadingContacts, setLoadingContacts] = useState(false);
  const [loading, setLoading] = useState(true);

  const [followingIds, setFollowingIds] = useState<string[]>([]);
  const [followerIds, setFollowerIds] = useState<string[]>([]);
  const [blockedIds, setBlockedIds] = useState<Set<string>>(new Set());
  // Tracks cards added inside this modal so the card stays visible with "Suivi"
  const [addedInModalMap, setAddedInModalMap] = useState<Record<string, boolean>>({});
  const [busyUid, setBusyUid] = useState<string | null>(null);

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
      const list = await fetchRealSuggestions(currentUser?.uid, {
        followingIds,
        followerIds,
        blockedIds,
        maxResults: 12
      });
      if (active) {
        setSuggestions(list);
        setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [isOpen, currentUser?.uid]);

  if (!isOpen) return null;

  const handleClose = async () => {
    await markFriendsModalDismissedToday(currentUser?.uid);
    onClose();
  };

  const handleAddClick = async (person: HydratedFriendUser) => {
    if (!currentUser) {
      openAuthModal('Connectez-vous pour ajouter vos amis sur AUDIS');
      return;
    }
    if (addedInModalMap[person.uid] || followingIds.includes(person.uid)) return;
    setBusyUid(person.uid);
    const ok = await followUser(currentUser.uid, person.uid, userProfile);
    setBusyUid(null);
    if (ok) {
      setAddedInModalMap((prev) => ({ ...prev, [person.uid]: true }));
    }
  };

  const handleFindContacts = async () => {
    if (!currentUser) {
      openAuthModal('Connectez-vous pour rechercher vos contacts');
      return;
    }
    setLoadingContacts(true);
    setContactsNotice(null);

    const res = await findContactsOnAudis(currentUser.uid, {
      followingIds,
      blockedIds
    });

    setLoadingContacts(false);

    if (res.status === 'denied') {
      setContactsNotice("Permission d'accès aux contacts refusée.");
      return;
    }
    if (res.status === 'unsupported') {
      setContactsNotice(
        "L'accès au répertoire téléphone est disponible sur appareil Android/Chrome compatible."
      );
      return;
    }
    if (res.status === 'empty' || res.matches.length === 0) {
      setContactMatches([]);
      setContactsNotice("Aucun contact trouvé ayant déjà un compte AUDIS.");
      return;
    }

    setContactMatches(res.matches);
  };

  // Combine contact matches first (deduped), then general suggestions
  const seenUids = new Set<string>();
  const combinedList: Array<HydratedFriendUser & { isContactMatch?: boolean }> = [];

  contactMatches.forEach((c) => {
    if (!seenUids.has(c.uid)) {
      seenUids.add(c.uid);
      combinedList.push({ ...c, isContactMatch: true });
    }
  });
  suggestions.forEach((s) => {
    if (!seenUids.has(s.uid)) {
      seenUids.add(s.uid);
      combinedList.push(s);
    }
  });

  return (
    <div
      className="fixed inset-0 z-[60] bg-black/80 backdrop-blur-sm flex items-center justify-center px-4 pb-4"
      style={{ paddingTop: 'max(var(--safe-top, 0px), 16px)' }}
      onClick={handleClose}
    >
      <div
        className="w-full max-w-md bg-zinc-950 border border-zinc-800 rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-zinc-800 flex items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-1.5 text-amber-400 text-[11px] font-black uppercase tracking-wider">
              <Users size={13} />
              <span>Communauté AUDIS</span>
            </div>
            <h2 className="text-base sm:text-lg font-black text-white leading-snug">
              Ajoute tes amis pour ne rien manquer
            </h2>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Fermer"
            className="w-10 h-10 rounded-full bg-zinc-900 border border-zinc-800 text-zinc-400 hover:text-white flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Phone Contacts CTA */}
        <div className="px-4 pt-3.5 pb-2 space-y-2">
          <button
            type="button"
            disabled={loadingContacts}
            onClick={handleFindContacts}
            className="w-full min-h-[44px] px-4 py-2.5 rounded-2xl bg-zinc-900 hover:bg-zinc-800 border border-amber-400/50 text-amber-400 text-xs font-black flex items-center justify-center gap-2 cursor-pointer transition-colors disabled:opacity-50"
          >
            <Smartphone size={15} />
            <span>
              {loadingContacts ? 'Recherche en cours...' : 'Trouver mes amis dans mes contacts'}
            </span>
          </button>

          {contactsNotice && (
            <p className="text-[11px] text-zinc-400 text-center px-2">{contactsNotice}</p>
          )}
        </div>

        {/* Real Users List */}
        <div className="flex-1 overflow-y-auto px-4 py-2 space-y-2.5">
          {loading ? (
            <div className="space-y-2.5 py-2">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-16 rounded-2xl bg-zinc-900/70 border border-zinc-800 animate-pulse" />
              ))}
            </div>
          ) : combinedList.length === 0 ? (
            <div className="py-10 text-center text-xs text-zinc-400">
              Aucun nouveau profil suggéré pour l&apos;instant.
            </div>
          ) : (
            combinedList.map((person) => {
              const isFollowed =
                Boolean(addedInModalMap[person.uid]) || followingIds.includes(person.uid);
              const isBusy = busyUid === person.uid;

              return (
                <div
                  key={person.uid}
                  className="p-3 rounded-2xl bg-zinc-900/80 border border-zinc-800 flex items-center justify-between gap-3"
                >
                  <button
                    type="button"
                    onClick={() => {
                      if (onOpenUserProfile) {
                        handleClose();
                        onOpenUserProfile(person.uid);
                      }
                    }}
                    className="flex items-center gap-3 min-w-0 text-left flex-1 cursor-pointer"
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
                        <span className="text-xs font-bold text-white truncate">
                          {person.displayName}
                        </span>
                        {person.ambassadorBadge && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-amber-400/15 border border-amber-400/40 text-amber-300 text-[9px] font-black">
                            <Award size={9} />
                            <span>{person.ambassadorBadge}</span>
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-zinc-400 block truncate">
                        {person.isContactMatch
                          ? 'Dans vos contacts • sur AUDIS'
                          : person.city || 'Membre AUDIS'}
                      </span>
                    </div>
                  </button>

                  <button
                    type="button"
                    disabled={isBusy || isFollowed}
                    onClick={() => handleAddClick(person)}
                    className={`min-h-[40px] px-4 py-1.5 rounded-xl text-xs font-black flex items-center gap-1.5 shrink-0 transition-all ${
                      isFollowed
                        ? 'bg-zinc-800 text-zinc-300 border border-zinc-700 cursor-default'
                        : 'bg-amber-400 hover:bg-amber-300 text-black cursor-pointer active:scale-95'
                    }`}
                  >
                    {isFollowed ? (
                      <>
                        <Check size={13} className="text-amber-400" />
                        <span>Suivi</span>
                      </>
                    ) : (
                      <>
                        <UserPlus size={13} />
                        <span>{isBusy ? '...' : 'Ajouter'}</span>
                      </>
                    )}
                  </button>
                </div>
              );
            })
          )}
        </div>

        {/* Footer Dismiss */}
        <div className="p-4 border-t border-zinc-800">
          <button
            type="button"
            onClick={handleClose}
            className="w-full min-h-[44px] rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 text-xs font-bold cursor-pointer"
          >
            Fermer
          </button>
        </div>
      </div>
    </div>
  );
};

export default AddFriendsModal;

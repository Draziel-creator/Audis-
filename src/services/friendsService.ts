import {
  db,
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  addDoc,
  query,
  where,
  limit,
  onSnapshot,
  serverTimestamp,
  arrayUnion,
  arrayRemove,
  handleFirestoreError,
  OperationType
} from '../firebase/firebase';
import { UserProfile } from '../types';
import { getWorkerMediaUrl } from './r2StorageService';
import { trackFilleulAmbassadorActivity, resolveAmbassadorBadgeLabel } from './ambassadorService';

export interface HydratedFriendUser {
  uid: string;
  displayName: string;
  username?: string;
  businessName?: string;
  photoURL?: string;
  avatarUrl?: string;
  isPremium?: boolean;
  isPro?: boolean;
  ambassadorBadge?: string | null;
  city?: string;
  campus?: string;
  accountType?: string;
  followersCount?: number;
  followsMe?: boolean;
  followedAtMs?: number;
}

export interface ContactsLookupResult {
  status: 'ok' | 'unsupported' | 'denied' | 'empty';
  matches: HydratedFriendUser[];
  scannedContactsCount: number;
}

const LOCAL_DISMISS_DAY_KEY = 'audis_friends_modal_dismiss_day';
const LOCAL_WATCHED_COUNT_KEY = 'audis_watched_reels_count';

export function getTodayDayKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function resolveUserAvatarUrl(u: Partial<UserProfile> | null | undefined, viewerUid?: string): string {
  if (!u) return '';
  const raw = u.profileImageKey || u.photoKey || u.photoURL || u.photoBase64 || '';
  if (!raw) return '';
  return getWorkerMediaUrl(raw, viewerUid) || raw;
}

export function resolveUserDisplayName(u: Partial<UserProfile> | null | undefined): string {
  if (!u) return 'Membre AUDIS';
  const name = u.displayName?.trim() || u.businessName?.trim() || u.username?.trim();
  return name || 'Membre AUDIS';
}

export function getFollowDocId(followerId: string, followingId: string): string {
  return `${followerId}_${followingId}`;
}

export function getBlockDocId(blockerId: string, blockedId: string): string {
  return `${blockerId}_${blockedId}`;
}

/**
 * Checks whether a block exists in EITHER direction (A blocked B OR B blocked A)
 */
export async function isPairBlocked(uidA: string, uidB: string): Promise<boolean> {
  if (!uidA || !uidB || uidA === uidB) return false;
  try {
    const [abSnap, baSnap] = await Promise.all([
      getDoc(doc(db, 'blocked', getBlockDocId(uidA, uidB))),
      getDoc(doc(db, 'blocked', getBlockDocId(uidB, uidA)))
    ]);
    return abSnap.exists() || baSnap.exists();
  } catch {
    return false;
  }
}

/**
 * Subscribes in real time to ALL UIDs blocked by `myUid` or who blocked `myUid`.
 */
export function subscribeToBlockedIds(
  myUid: string,
  onData: (blockedIds: Set<string>, blockedByMe: Set<string>) => void
): () => void {
  if (!myUid) {
    onData(new Set(), new Set());
    return () => {};
  }

  let byMe = new Set<string>();
  let targetingMe = new Set<string>();

  const emit = () => {
    const combined = new Set<string>([...byMe, ...targetingMe]);
    onData(combined, new Set(byMe));
  };

  const q1 = query(collection(db, 'blocked'), where('blockerId', '==', myUid));
  const q2 = query(collection(db, 'blocked'), where('blockedId', '==', myUid));

  const unsub1 = onSnapshot(
    q1,
    (snap) => {
      const next = new Set<string>();
      snap.forEach((d) => {
        const bid = d.data()?.blockedId;
        if (typeof bid === 'string' && bid) next.add(bid);
      });
      byMe = next;
      emit();
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'blocked')
  );

  const unsub2 = onSnapshot(
    q2,
    (snap) => {
      const next = new Set<string>();
      snap.forEach((d) => {
        const bid = d.data()?.blockerId;
        if (typeof bid === 'string' && bid) next.add(bid);
      });
      targetingMe = next;
      emit();
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'blocked')
  );

  return () => {
    unsub1();
    unsub2();
  };
}

/**
 * Subscribes in real time to followers (`followingId == uid`) and following (`followerId == uid`)
 * directly from the canonical Firestore `follows` collection.
 */
export function subscribeToFollowLists(
  uid: string,
  onData: (followerIds: string[], followingIds: string[]) => void
): () => void {
  if (!uid) {
    onData([], []);
    return () => {};
  }

  let followerIds: string[] = [];
  let followingIds: string[] = [];

  const emit = () => {
    onData(followerIds, followingIds);
  };

  const qFollowers = query(collection(db, 'follows'), where('followingId', '==', uid));
  const qFollowing = query(collection(db, 'follows'), where('followerId', '==', uid));

  const unsubFollowers = onSnapshot(
    qFollowers,
    (snap) => {
      const list: Array<{ id: string; ms: number }> = [];
      snap.forEach((d) => {
        const data = d.data();
        if (typeof data?.followerId === 'string' && data.followerId) {
          const ms =
            data.date?.toMillis?.() ||
            data.createdAt?.toMillis?.() ||
            0;
          list.push({ id: data.followerId, ms });
        }
      });
      list.sort((a, b) => b.ms - a.ms);
      followerIds = Array.from(new Set(list.map((item) => item.id)));
      emit();
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'follows')
  );

  const unsubFollowing = onSnapshot(
    qFollowing,
    (snap) => {
      const list: Array<{ id: string; ms: number }> = [];
      snap.forEach((d) => {
        const data = d.data();
        if (typeof data?.followingId === 'string' && data.followingId) {
          const ms =
            data.date?.toMillis?.() ||
            data.createdAt?.toMillis?.() ||
            0;
          list.push({ id: data.followingId, ms });
        }
      });
      list.sort((a, b) => b.ms - a.ms);
      followingIds = Array.from(new Set(list.map((item) => item.id)));
      emit();
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'follows')
  );

  return () => {
    unsubFollowers();
    unsubFollowing();
  };
}

/**
 * Live subscriber count & following count for ANY user profile.
 */
export function subscribeToFollowCounts(
  targetUid: string,
  onData: (counts: { followersCount: number; followingCount: number }) => void
): () => void {
  if (!targetUid) {
    onData({ followersCount: 0, followingCount: 0 });
    return () => {};
  }

  let followersCount = 0;
  let followingCount = 0;

  const emit = () => onData({ followersCount, followingCount });

  const qFollowers = query(collection(db, 'follows'), where('followingId', '==', targetUid));
  const qFollowing = query(collection(db, 'follows'), where('followerId', '==', targetUid));

  const unsub1 = onSnapshot(
    qFollowers,
    (snap) => {
      followersCount = snap.size;
      emit();
    },
    () => {}
  );

  const unsub2 = onSnapshot(
    qFollowing,
    (snap) => {
      followingCount = snap.size;
      emit();
    },
    () => {}
  );

  return () => {
    unsub1();
    unsub2();
  };
}

/**
 * Hydrates an array of UIDs from Firestore `users` docs, filtering out invalid/deleted profiles.
 */
export async function hydrateUserProfilesByIds(
  uids: string[],
  viewerUid?: string,
  options?: { excludeSet?: Set<string>; includeFollowerCounts?: boolean }
): Promise<HydratedFriendUser[]> {
  const uniqueIds = Array.from(
    new Set(
      uids.filter((id) => typeof id === 'string' && id.trim().length > 0 && !options?.excludeSet?.has(id))
    )
  );
  if (uniqueIds.length === 0) return [];

  const results = await Promise.all(
    uniqueIds.map(async (uid): Promise<HydratedFriendUser | null> => {
      try {
        const snap = await getDoc(doc(db, 'users', uid));
        if (!snap.exists()) return null;
        const data = snap.data() as UserProfile;
        const avatarUrl = resolveUserAvatarUrl(data, viewerUid);
        const displayName = resolveUserDisplayName(data);

        let followersCount = Array.isArray(data.followers) ? data.followers.length : 0;
        if (options?.includeFollowerCounts) {
          try {
            const fSnap = await getDocs(query(collection(db, 'follows'), where('followingId', '==', uid)));
            followersCount = fSnap.size;
          } catch {}
        }

        return {
          uid,
          displayName,
          username: data.username,
          businessName: data.businessName,
          photoURL: data.photoURL,
          avatarUrl,
          isPremium: Boolean(data.isPremium),
          isPro: Boolean(data.isPro || data.isPremium),
          ambassadorBadge: resolveAmbassadorBadgeLabel(data),
          city: data.city || data.university || data.campus || '',
          campus: data.campus || data.university || '',
          accountType: data.accountType,
          followersCount
        };
      } catch {
        return null;
      }
    })
  );

  return results.filter((item): item is HydratedFriendUser => item !== null);
}

/**
 * Fetches hydrated followers list (`followingId == targetUid`) directly from `follows`.
 */
export async function fetchUserFollowersList(
  targetUid: string,
  viewerUid?: string
): Promise<HydratedFriendUser[]> {
  if (!targetUid) return [];
  try {
    const snap = await getDocs(query(collection(db, 'follows'), where('followingId', '==', targetUid)));
    const ids: string[] = [];
    snap.forEach((d) => {
      const fid = d.data()?.followerId;
      if (typeof fid === 'string' && fid) ids.push(fid);
    });
    return hydrateUserProfilesByIds(ids, viewerUid);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'follows');
    return [];
  }
}

/**
 * Fetches hydrated following list (`followerId == targetUid`) directly from `follows`.
 */
export async function fetchUserFollowingList(
  targetUid: string,
  viewerUid?: string
): Promise<HydratedFriendUser[]> {
  if (!targetUid) return [];
  try {
    const snap = await getDocs(query(collection(db, 'follows'), where('followerId', '==', targetUid)));
    const ids: string[] = [];
    snap.forEach((d) => {
      const fid = d.data()?.followingId;
      if (typeof fid === 'string' && fid) ids.push(fid);
    });
    return hydrateUserProfilesByIds(ids, viewerUid);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'follows');
    return [];
  }
}

/**
 * Instant TikTok-style Follow:
 * - Zero pending / accept / reject requests
 * - Writes `follows/{followerId}_{followingId}` immediately
 * - Best-effort arrayUnion on `users` for backward compatibility
 * - Sends notification `"{name} t'a ajouté"` to `user_notifications`
 * - Tracks affiliate condition `personnesSuivies` if applicable
 */
export async function followUser(
  currentUid: string,
  targetUid: string,
  currentProfile?: Partial<UserProfile> | null
): Promise<boolean> {
  if (!currentUid || !targetUid || currentUid === targetUid) return false;

  const blocked = await isPairBlocked(currentUid, targetUid);
  if (blocked) {
    return false;
  }

  try {
    const followRef = doc(db, 'follows', getFollowDocId(currentUid, targetUid));
    await setDoc(followRef, {
      followerId: currentUid,
      followingId: targetUid,
      date: serverTimestamp(),
      createdAt: serverTimestamp()
    });

    // Keep users.following & users.followers synced best-effort for legacy filters
    await Promise.allSettled([
      updateDoc(doc(db, 'users', currentUid), {
        following: arrayUnion(targetUid)
      }),
      updateDoc(doc(db, 'users', targetUid), {
        followers: arrayUnion(currentUid)
      })
    ]);

    // Track referral anti-fake condition (personnesSuivies >= 3)
    if (currentProfile?.parrainId) {
      const nextFollowing = Array.from(new Set([...(currentProfile.following || []), targetUid]));
      trackFilleulAmbassadorActivity(currentUid, 'follow', targetUid, {
        ...(currentProfile as UserProfile),
        following: nextFollowing
      }).catch(() => {});
    }

    // Create real notification "{Name} t'a ajouté" (no acceptance required)
    const senderName = resolveUserDisplayName(currentProfile);
    const senderPhoto = resolveUserAvatarUrl(currentProfile, currentUid);
    addDoc(collection(db, 'user_notifications'), {
      recipientUid: targetUid,
      senderId: currentUid,
      callerId: currentUid,
      senderName,
      senderPhoto,
      channelName: `follow_${currentUid}_${targetUid}`,
      type: 'follow',
      title: 'Nouvel abonné',
      body: `${senderName} t'a ajouté`,
      read: false,
      createdAt: serverTimestamp()
    }).catch(() => {});

    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'follows');
    return false;
  }
}

/**
 * Instant Unfollow: removes `follows/{followerId}_{followingId}` immediately.
 */
export async function unfollowUser(currentUid: string, targetUid: string): Promise<boolean> {
  if (!currentUid || !targetUid || currentUid === targetUid) return false;
  try {
    await deleteDoc(doc(db, 'follows', getFollowDocId(currentUid, targetUid)));
    await Promise.allSettled([
      updateDoc(doc(db, 'users', currentUid), {
        following: arrayRemove(targetUid)
      }),
      updateDoc(doc(db, 'users', targetUid), {
        followers: arrayRemove(currentUid)
      })
    ]);
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, 'follows');
    return false;
  }
}

/**
 * Remove a follower ("Retirer" in Abonnés tab): deletes `follows/{followerUid}_{myUid}`.
 */
export async function removeFollower(myUid: string, followerUid: string): Promise<boolean> {
  if (!myUid || !followerUid || myUid === followerUid) return false;
  try {
    await deleteDoc(doc(db, 'follows', getFollowDocId(followerUid, myUid)));
    await Promise.allSettled([
      updateDoc(doc(db, 'users', myUid), {
        followers: arrayRemove(followerUid)
      }),
      updateDoc(doc(db, 'users', followerUid), {
        following: arrayRemove(myUid)
      })
    ]);
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, 'follows');
    return false;
  }
}

/**
 * Toggle follow state canonically against `follows` collection.
 * Returns `true` if now following, `false` if unfollowed or blocked.
 */
export async function toggleFollowCanonical(
  currentUid: string,
  targetUid: string,
  currentProfile?: Partial<UserProfile> | null
): Promise<boolean> {
  if (!currentUid || !targetUid || currentUid === targetUid) return false;
  const followRef = doc(db, 'follows', getFollowDocId(currentUid, targetUid));
  const snap = await getDoc(followRef);
  if (snap.exists()) {
    await unfollowUser(currentUid, targetUid);
    return false;
  } else {
    const ok = await followUser(currentUid, targetUid, currentProfile);
    return ok;
  }
}

/**
 * Block a user:
 * - Writes `blocked/{myUid}_{targetUid}`
 * - Deletes BOTH `follows/{myUid}_{targetUid}` and `follows/{targetUid}_{myUid}`
 * - Updates users arrays best-effort
 */
export async function blockUser(myUid: string, targetUid: string): Promise<boolean> {
  if (!myUid || !targetUid || myUid === targetUid) return false;
  try {
    await setDoc(doc(db, 'blocked', getBlockDocId(myUid, targetUid)), {
      blockerId: myUid,
      blockedId: targetUid,
      date: serverTimestamp(),
      createdAt: serverTimestamp()
    });

    await Promise.allSettled([
      deleteDoc(doc(db, 'follows', getFollowDocId(myUid, targetUid))),
      deleteDoc(doc(db, 'follows', getFollowDocId(targetUid, myUid))),
      updateDoc(doc(db, 'users', myUid), {
        following: arrayRemove(targetUid),
        followers: arrayRemove(targetUid),
        blockedUsers: arrayUnion(targetUid)
      }),
      updateDoc(doc(db, 'users', targetUid), {
        following: arrayRemove(myUid),
        followers: arrayRemove(myUid)
      })
    ]);
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'blocked');
    return false;
  }
}

/**
 * Fetches real Firestore user suggestions:
 * - Excludes self, already-followed users, and anyone blocked in either direction
 * - Keeps real users with valid profile info, prioritizing users who follow me back or have avatars/activity
 */
export async function fetchRealSuggestions(
  myUid: string | undefined,
  options: {
    followingIds?: string[];
    followerIds?: string[];
    blockedIds?: Set<string>;
    maxResults?: number;
    includeFollowerCounts?: boolean;
  } = {}
): Promise<HydratedFriendUser[]> {
  const followingSet = new Set(options.followingIds || []);
  const followerSet = new Set(options.followerIds || []);
  const blockedSet = options.blockedIds || new Set<string>();
  const maxResults = options.maxResults ?? 20;

  try {
    const snap = await getDocs(query(collection(db, 'users'), limit(80)));
    const candidates: Array<{
      user: HydratedFriendUser;
      score: number;
    }> = [];

    snap.forEach((docSnap) => {
      const uid = docSnap.id;
      if (myUid && uid === myUid) return;
      if (followingSet.has(uid)) return;
      if (blockedSet.has(uid)) return;

      const data = docSnap.data() as UserProfile;
      const rawName = (data.displayName || data.businessName || data.username || '').trim();
      if (!rawName || rawName.toLowerCase() === 'utilisateur') return;

      const avatarUrl = resolveUserAvatarUrl(data, myUid);
      const followsMe = followerSet.has(uid);
      const followersCount = Array.isArray(data.followers) ? data.followers.length : 0;

      // Real signal priority: follows me back > has avatar > pro/ambassador > follower count
      let score = 0;
      if (followsMe) score += 100;
      if (avatarUrl) score += 20;
      if (data.isPro || data.isPremium) score += 10;
      if (data.isAmbassador || data.ambassadorBadgeLabel) score += 8;
      score += Math.min(followersCount, 25);

      candidates.push({
        score,
        user: {
          uid,
          displayName: rawName,
          username: data.username,
          businessName: data.businessName,
          photoURL: data.photoURL,
          avatarUrl,
          isPremium: Boolean(data.isPremium),
          isPro: Boolean(data.isPro || data.isPremium),
          ambassadorBadge: resolveAmbassadorBadgeLabel(data),
          city: data.city || data.university || data.campus || '',
          campus: data.campus || data.university || '',
          accountType: data.accountType,
          followersCount,
          followsMe
        }
      });
    });

    candidates.sort((a, b) => b.score - a.score);
    const top = candidates.slice(0, maxResults).map((c) => c.user);

    if (options.includeFollowerCounts && top.length > 0) {
      await Promise.all(
        top.map(async (u) => {
          try {
            const fSnap = await getDocs(query(collection(db, 'follows'), where('followingId', '==', u.uid)));
            u.followersCount = fSnap.size;
          } catch {}
        })
      );
    }

    return top;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'users');
    return [];
  }
}

/**
 * Normalizes a phone string into comparable formats (stripped digits & trailing 9 digits)
 */
function extractPhoneMatchKeys(rawPhone: string): string[] {
  const digits = (rawPhone || '').replace(/\D/g, '');
  if (digits.length < 7) return [];
  const keys = [digits];
  if (digits.length >= 9) keys.push(digits.slice(-9));
  if (digits.length >= 8) keys.push(digits.slice(-8));
  return Array.from(new Set(keys));
}

/**
 * Requests device phone contacts permission (Android Chrome / WebView / Capacitor bridge)
 * NEVER uses Gmail/Google Workspace OAuth.
 * Compares phone numbers strictly against Firebase `users` documents and returns ONLY
 * contacts who already have an AUDIS account.
 */
export async function findContactsOnAudis(
  myUid: string,
  options: { followingIds?: string[]; blockedIds?: Set<string> } = {}
): Promise<ContactsLookupResult> {
  try {
    let rawContacts: Array<{ name?: string[]; tel?: string[] } | { name?: string; phone?: string; tel?: string }> = [];

    const win = window as any;
    const nav = navigator as any;

    if (nav?.contacts && typeof nav.contacts.select === 'function') {
      try {
        rawContacts = await nav.contacts.select(['name', 'tel'], { multiple: true });
      } catch (err: any) {
        const msg = String(err?.name || err?.message || '').toLowerCase();
        if (msg.includes('abort') || msg.includes('denied') || msg.includes('notallowed') || msg.includes('security')) {
          return { status: 'denied', matches: [], scannedContactsCount: 0 };
        }
        return { status: 'unsupported', matches: [], scannedContactsCount: 0 };
      }
    } else if (win?.Android && typeof win.Android.getContacts === 'function') {
      try {
        const res = win.Android.getContacts();
        rawContacts = typeof res === 'string' ? JSON.parse(res) : Array.isArray(res) ? res : [];
      } catch {
        return { status: 'denied', matches: [], scannedContactsCount: 0 };
      }
    } else {
      return { status: 'unsupported', matches: [], scannedContactsCount: 0 };
    }

    if (!Array.isArray(rawContacts) || rawContacts.length === 0) {
      return { status: 'empty', matches: [], scannedContactsCount: 0 };
    }

    const phoneKeysMap = new Map<string, string>();
    rawContacts.forEach((contact: any) => {
      const tels: string[] = Array.isArray(contact.tel)
        ? contact.tel
        : [contact.phone || contact.tel].filter(Boolean);
      const contactLabel = Array.isArray(contact.name)
        ? contact.name[0]
        : contact.name;

      tels.forEach((tel) => {
        extractPhoneMatchKeys(String(tel)).forEach((key) => {
          if (!phoneKeysMap.has(key)) {
            phoneKeysMap.set(key, String(contactLabel || ''));
          }
        });
      });
    });

    if (phoneKeysMap.size === 0) {
      return { status: 'empty', matches: [], scannedContactsCount: rawContacts.length };
    }

    const blockedSet = options.blockedIds || new Set<string>();
    const usersSnap = await getDocs(query(collection(db, 'users'), limit(300)));
    const matchedUsers: HydratedFriendUser[] = [];

    usersSnap.forEach((docSnap) => {
      const uid = docSnap.id;
      if (uid === myUid) return;
      if (blockedSet.has(uid)) return;

      const data = docSnap.data() as UserProfile;
      const candidatePhones = [data.phone, data.moneyNumber].filter((p): p is string => Boolean(p && p.trim()));
      const isMatch = candidatePhones.some((phone) =>
        extractPhoneMatchKeys(phone).some((k) => phoneKeysMap.has(k))
      );

      if (isMatch) {
        matchedUsers.push({
          uid,
          displayName: resolveUserDisplayName(data),
          username: data.username,
          businessName: data.businessName,
          photoURL: data.photoURL,
          avatarUrl: resolveUserAvatarUrl(data, myUid),
          isPremium: Boolean(data.isPremium),
          isPro: Boolean(data.isPro || data.isPremium),
          ambassadorBadge: resolveAmbassadorBadgeLabel(data),
          city: data.city || data.university || data.campus || '',
          accountType: data.accountType
        });
      }
    });

    return {
      status: 'ok',
      matches: matchedUsers,
      scannedContactsCount: rawContacts.length
    };
  } catch {
    return { status: 'unsupported', matches: [], scannedContactsCount: 0 };
  }
}

/**
 * Daily Prompt Logic:
 * - Shows at most once per calendar day if dismissed via "Fermer"
 * - Reads Firebase `friendsModalLastDismissedAt` + localStorage fallback
 */
export function hasDismissedFriendsModalToday(userProfile?: UserProfile | null): boolean {
  const today = getTodayDayKey();
  if (userProfile?.friendsModalLastDismissedAt === today) return true;
  try {
    if (localStorage.getItem(LOCAL_DISMISS_DAY_KEY) === today) return true;
  } catch {}
  return false;
}

export async function markFriendsModalDismissedToday(uid?: string): Promise<void> {
  const today = getTodayDayKey();
  try {
    localStorage.setItem(LOCAL_DISMISS_DAY_KEY, today);
  } catch {}
  if (uid) {
    try {
      await updateDoc(doc(db, 'users', uid), {
        friendsModalLastDismissedAt: today
      });
    } catch {}
  }
}

/**
 * Tracks cumulative watched Reels videos and triggers horizontal friend discovery
 * every 50 videos watched (`count > 0 && count % 50 === 0`).
 */
export async function incrementWatchedReelsCount(
  uid?: string,
  profileCount?: number
): Promise<{ count: number; shouldShowDiscovery: boolean }> {
  let localCount = 0;
  try {
    const raw = localStorage.getItem(LOCAL_WATCHED_COUNT_KEY);
    localCount = raw ? Math.max(0, parseInt(raw, 10) || 0) : 0;
  } catch {}

  const base = Math.max(localCount, Number(profileCount || 0));
  const nextCount = base + 1;

  try {
    localStorage.setItem(LOCAL_WATCHED_COUNT_KEY, String(nextCount));
  } catch {}

  if (uid) {
    try {
      await updateDoc(doc(db, 'users', uid), {
        watchedVideosCount: nextCount
      });
    } catch {}
  }

  return {
    count: nextCount,
    shouldShowDiscovery: nextCount > 0 && nextCount % 50 === 0
  };
}

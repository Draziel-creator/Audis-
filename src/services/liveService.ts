/**
 * AUDIS / Joka Live Streaming Service — 100% Direct Firebase Firestore + Daily.co (Daily.js)
 * Database: ai-studio-9574ae11-92a4-451f-8ba7-13cdfb8a4c94 (via src/firebase/firebase.ts)
 */

import {
  auth,
  db,
  firebaseConfig,
  collection,
  doc,
  addDoc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  limit,
  onSnapshot,
  runTransaction,
  serverTimestamp,
  increment,
  arrayUnion,
} from '../firebase/firebase';
import { LiveCommentItem, LiveStreamItem, ServiceItem, UserProfile } from '../types';
import { containsProfanity, sanitizeLiveComment } from '../utils/profanityFilter';
import { toggleFollowCanonical } from './friendsService';
import { uploadMediaToWorker, resolveOwnerIdentity, resolveUserLocation } from './r2StorageService';

const RECOVERY_STORAGE_KEY = 'joka_live_host_recovery_v4';
export const DAILY_DOMAIN = 'audis.daily.co';
export const DAILY_WORKER_URL =
  import.meta.env.VITE_DAILY_WORKER_URL || 'https://daily.jokajoko141.workers.dev/';

export function buildDailyRoomName(vendeurId: string): string {
  const cleanId = String(vendeurId || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '');
  return `joka-${cleanId}`;
}

export function buildDailyRoomUrl(vendeurId: string): string {
  return `https://${DAILY_DOMAIN}/${buildDailyRoomName(vendeurId)}`;
}

async function resolveDailyRoomFromWorker(
  sellerId: string
): Promise<{ roomName: string; roomUrl: string }> {
  const cleanId = String(sellerId || '').trim();
  const fallbackName = buildDailyRoomName(cleanId);
  const fallbackUrl = buildDailyRoomUrl(cleanId);

  if (!cleanId) {
    throw new Error('Identifiant vendeur requis pour ouvrir la salle live.');
  }

  const resp = await fetch(DAILY_WORKER_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sellerId: cleanId }),
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(
      `Erreur Worker Daily (${resp.status})${errText ? ` : ${errText}` : ''}`
    );
  }

  const data = await resp.json().catch(() => ({} as any));
  const rawUrl = String(
    data?.url || data?.roomUrl || data?.room_url || data?.room?.url || ''
  ).trim();
  const roomName = String(
    data?.name || data?.roomName || data?.room?.name || fallbackName
  ).trim();
  const roomUrl = rawUrl.startsWith('https://') ? rawUrl : fallbackUrl;

  return { roomName, roomUrl };
}

export async function ensureSellerDailyRoom(
  vendeurId: string,
  _displayName: string
): Promise<{ roomName: string; roomUrl: string; token?: string }> {
  const cleanVendeurId = String(vendeurId || '').trim();
  const { roomName, roomUrl } = await resolveDailyRoomFromWorker(cleanVendeurId);

  // Best-effort cache in Firestore daily_rooms/{vendeurId} if authenticated
  if (auth.currentUser?.uid === cleanVendeurId) {
    try {
      const roomDocRef = doc(db, 'daily_rooms', cleanVendeurId);
      const existing = await getDoc(roomDocRef).catch(() => null);
      await setDoc(
        roomDocRef,
        {
          vendeurId: cleanVendeurId,
          roomName,
          roomUrl,
          domain: DAILY_DOMAIN,
          ...(existing && existing.exists() ? {} : { createdAt: serverTimestamp() }),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    } catch (err) {
      console.warn('daily_rooms sync note:', err);
    }
  }

  return { roomName, roomUrl };
}

export async function fetchSellerDailyRoomAndToken(
  vendeurId: string,
  _displayName: string
): Promise<{ roomName: string; roomUrl: string; token?: string }> {
  const cleanVendeurId = String(vendeurId || '').trim();
  return resolveDailyRoomFromWorker(cleanVendeurId);
}

export interface StartLiveInput {
  liveId?: string;
  vendeurId: string;
  vendeurNom: string;
  ownerUsername?: string;
  sellerPhoto?: string;
  isVerified?: boolean;
  title: string;
  description: string;
  thumbnailUrl: string;
  type: 'normal' | 'vente';
  productIds: string[];
  produit?: string;
  prix?: number;
  roomName?: string;
  roomUrl?: string;
  liveMaxEndMs?: number;
}

export interface LiveSessionInfo {
  liveId: string;
  vendeurId: string;
  roomName: string;
  roomUrl: string;
  token?: string;
}

export interface LiveSpeakerRequest {
  userId: string;
  userName: string;
  userPhoto?: string;
  status: 'pending' | 'approved' | 'denied' | 'revoked';
  approvedUntilMs?: number;
  createdAt?: any;
  updatedAt?: any;
}

export interface LiveViewerItem {
  userId: string;
  name: string;
  photo: string;
  joinedAt?: any;
}

export interface LiveGiftCatalogItem {
  id: string;
  name: string;
  icon: string;
}

export interface LiveGiftRecord {
  id: string;
  fromUserId: string;
  fromUserName: string;
  giftName: string;
  giftIcon: string;
  createdAt?: any;
}

export const LIVE_GIFTS_CATALOG: LiveGiftCatalogItem[] = [
  { id: 'rose', name: 'Rose', icon: '🌹' },
  { id: 'heart', name: 'Cœur', icon: '💖' },
  { id: 'coffee', name: 'Café', icon: '☕' },
  { id: 'star', name: 'Étoile', icon: '⭐' },
  { id: 'diamond', name: 'Diamant', icon: '💎' },
  { id: 'crown', name: 'Couronne', icon: '👑' },
  { id: 'lion', name: 'Lion', icon: '🦁' },
  { id: 'rocket', name: 'Fusée', icon: '🚀' },
  { id: 'trophy', name: 'Trophée', icon: '🏆' },
  { id: 'fire', name: 'Flamme', icon: '🔥' },
];

export function formatLiveCompactCount(count: number): string {
  const n = Number(count) || 0;
  if (n >= 1_000_000) {
    const val = n / 1_000_000;
    return `${val.toFixed(val >= 10 ? 0 : 1).replace(/\.0$/, '')}M`;
  }
  if (n >= 1_000) {
    const val = n / 1_000;
    return `${val.toFixed(val >= 10 ? 0 : 1).replace(/\.0$/, '')}k`;
  }
  return String(Math.max(0, Math.floor(n)));
}

export function formatLiveDurationSeconds(totalSeconds: number): string {
  const sec = Math.max(0, Math.floor(totalSeconds));
  const h = String(Math.floor(sec / 3600)).padStart(2, '0');
  const m = String(Math.floor((sec % 3600) / 60)).padStart(2, '0');
  const s = String(sec % 60).padStart(2, '0');
  return `${h}:${m}:${s}`;
}

// ---------------- DIRECT FIRESTORE LIVE LIFECYCLE ----------------

export function reserveFirestoreLiveId(): string {
  return doc(collection(db, 'lives')).id;
}

export async function startFirestoreLive(input: StartLiveInput): Promise<LiveSessionInfo> {
  const vendeurId = String(input.vendeurId || '').trim();
  if (!vendeurId) {
    throw new Error('Identifiant vendeur requis pour démarrer le live.');
  }

  const liveRef = input.liveId
    ? doc(db, 'lives', String(input.liveId).trim())
    : doc(collection(db, 'lives'));
  const liveId = liveRef.id;
  const roomName = input.roomName || buildDailyRoomName(vendeurId);
  const roomUrl = input.roomUrl || buildDailyRoomUrl(vendeurId);

  await setDoc(liveRef, {
    liveId,
    streamName: roomName,
    roomName,
    roomUrl,
    dailyDomain: DAILY_DOMAIN,
    vendeurId,
    vendeurNom: input.vendeurNom || 'Vendeur',
    produit: input.produit || input.title,
    prix: Number(input.prix) || 0,
    userId: vendeurId,
    ownerId: vendeurId,
    hostId: vendeurId,
    sellerId: vendeurId,
    sellerName: input.vendeurNom || 'Vendeur',
    ownerUsername: input.ownerUsername || '',
    ownerDisplayName: input.vendeurNom || 'Vendeur',
    sellerPhoto: input.sellerPhoto || '',
    isVerified: Boolean(input.isVerified),
    title: input.title,
    description: input.description || '',
    thumbnailUrl: input.thumbnailUrl || '',
    type: input.type,
    productIds: Array.isArray(input.productIds) ? input.productIds : [],
    status: 'live',
    isPaused: false,
    viewerCount: 0,
    maxViewerCount: 0,
    likeCount: 0,
    likes: 0,
    giftCount: 0,
    commentCount: 0,
    shareCount: 0,
    durationSeconds: 0,
    mutedUsers: [],
    blockedUsers: [],
    liveMaxEndMs: Number(input.liveMaxEndMs) || 0,
    startedAt: serverTimestamp(),
    createdAt: serverTimestamp(),
  });

  const info: LiveSessionInfo = {
    liveId,
    vendeurId,
    roomName,
    roomUrl,
  };
  saveHostRecoverySession({
    ...info,
    userId: vendeurId,
    updatedAtMs: Date.now(),
  });
  return info;
}

export async function deleteFirestoreLive(liveId: string): Promise<void> {
  clearHostRecoverySession();
  if (!liveId) return;
  await deleteDoc(doc(db, 'lives', liveId));
}

export async function endFirestoreLive(liveId: string, durationSeconds?: number): Promise<void> {
  clearHostRecoverySession();
  if (!liveId) return;
  const liveRef = doc(db, 'lives', liveId);
  await updateDoc(liveRef, {
    status: 'terminé',
    durationSeconds: Math.max(0, Math.floor(Number(durationSeconds) || 0)),
    endedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }).catch(() => {});
}

export async function setFirestoreLivePause(liveId: string, paused: boolean): Promise<void> {
  if (!liveId) return;
  await updateDoc(doc(db, 'lives', liveId), {
    isPaused: Boolean(paused),
    updatedAt: serverTimestamp(),
  });
}

export function pauseHostLiveOnUnload(liveId: string, idToken?: string | null): void {
  if (!liveId) return;
  const databaseId = firebaseConfig.firestoreDatabaseId || '(default)';
  const endpoint = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/${databaseId}/documents/lives/${encodeURIComponent(liveId)}?updateMask.fieldPaths=isPaused`;

  if (idToken && typeof fetch === 'function') {
    try {
      fetch(endpoint, {
        method: 'PATCH',
        keepalive: true,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          fields: {
            isPaused: { booleanValue: true },
          },
        }),
      }).catch(() => {});
    } catch {
      // ignore unload fetch failures
    }
  }

  updateDoc(doc(db, 'lives', liveId), { isPaused: true }).catch(() => {});
}

export async function checkExistingHostLive(vendeurId: string): Promise<LiveStreamItem | null> {
  if (!vendeurId) return null;
  try {
    const q = query(
      collection(db, 'lives'),
      where('vendeurId', '==', vendeurId),
      where('status', '==', 'live')
    );
    const snap = await getDocs(q);
    if (snap.empty) return null;

    const now = Date.now();
    let activeLive: LiveStreamItem | null = null;
    for (const d of snap.docs) {
      const data = d.data();
      const maxEnd = Number(data?.liveMaxEndMs) || 0;
      const startedMs = data?.startedAt?.toMillis?.() || data?.createdAt?.toMillis?.() || 0;
      const isExpired =
        (maxEnd > 0 && maxEnd <= now) ||
        (startedMs > 0 && now - startedMs > 4 * 3600 * 1000) ||
        isLegacyStuckLiveDoc(data);

      if (isExpired) {
        await deleteDoc(doc(db, 'lives', d.id)).catch(() => {});
      } else if (!activeLive) {
        activeLive = normalizeLiveDoc(d.id, data);
      }
    }
    return activeLive;
  } catch (err) {
    console.warn('checkExistingHostLive note:', err);
    return null;
  }
}

export function isLegacyStuckLiveDoc(d: any): boolean {
  const roomUrl = String(d?.roomUrl || '');
  return !roomUrl.startsWith('https://audis.daily.co/joka-');
}

export async function cleanupStuckLegacyLives(): Promise<number> {
  const user = auth.currentUser;
  if (!user) return 0;
  let deleted = 0;
  try {
    const q = query(collection(db, 'lives'), where('status', '==', 'live'));
    const snap = await getDocs(q);
    for (const d of snap.docs) {
      const data = d.data();
      if (!isLegacyStuckLiveDoc(data)) continue;
      const canDelete =
        user.email === 'jokajoko141@gmail.com' ||
        data.vendeurId === user.uid ||
        data.hostId === user.uid ||
        data.userId === user.uid;
      if (canDelete) {
        try {
          await deleteDoc(doc(db, 'lives', d.id));
          deleted += 1;
        } catch {}
      }
    }
  } catch (err) {
    console.warn('cleanupStuckLegacyLives note:', err);
  }
  return deleted;
}

export function subscribeToActiveLives(
  onData: (lives: LiveStreamItem[]) => void
): () => void {
  const q = query(collection(db, 'lives'), where('status', '==', 'live'));
  return onSnapshot(
    q,
    (snap) => {
      const items: LiveStreamItem[] = [];
      const user = auth.currentUser;
      snap.forEach((d) => {
        const raw = d.data();
        if (isLegacyStuckLiveDoc(raw)) {
          if (
            user &&
            (user.email === 'jokajoko141@gmail.com' ||
              raw.vendeurId === user.uid ||
              raw.hostId === user.uid ||
              raw.userId === user.uid)
          ) {
            deleteDoc(doc(db, 'lives', d.id)).catch(() => {});
          }
          return;
        }
        items.push(normalizeLiveDoc(d.id, raw));
      });
      items.sort((a, b) => (b.viewerCount || 0) - (a.viewerCount || 0));
      onData(items);
    },
    (err) => {
      console.warn('subscribeToActiveLives note:', err);
      onData([]);
    }
  );
}

// ---------------- 60-SECOND HOST RECOVERY ----------------

export interface HostRecoverySession extends LiveSessionInfo {
  userId: string;
  updatedAtMs: number;
}

export function saveHostRecoverySession(session: HostRecoverySession): void {
  try {
    localStorage.setItem(RECOVERY_STORAGE_KEY, JSON.stringify(session));
  } catch {}
}

export function touchHostRecoveryHeartbeat(): void {
  try {
    const raw = localStorage.getItem(RECOVERY_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    parsed.updatedAtMs = Date.now();
    localStorage.setItem(RECOVERY_STORAGE_KEY, JSON.stringify(parsed));
  } catch {}
}

export function clearHostRecoverySession(): void {
  try {
    localStorage.removeItem(RECOVERY_STORAGE_KEY);
  } catch {}
}

export async function checkRecoverableHostLive(userId: string): Promise<HostRecoverySession | null> {
  if (!userId) return null;
  try {
    const raw = localStorage.getItem(RECOVERY_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as HostRecoverySession;
    if (parsed.userId !== userId) return null;
    if (Date.now() - (parsed.updatedAtMs || 0) > 60_000) {
      clearHostRecoverySession();
      return null;
    }
    const snap = await getDoc(doc(db, 'lives', parsed.liveId));
    if (!snap.exists()) {
      clearHostRecoverySession();
      return null;
    }
    const status = snap.data()?.status;
    if (
      status === 'terminé' ||
      status === 'ended' ||
      status === 'ready_to_publish' ||
      status === 'published_replay'
    ) {
      clearHostRecoverySession();
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

// ---------------- NORMALIZER & REAL-TIME FIRESTORE SUBSCRIPTIONS ----------------

export function normalizeLiveDoc(docId: string, d: any): LiveStreamItem {
  const hostUid = String(
    d?.vendeurId || d?.userId || d?.hostId || d?.ownerId || d?.sellerId || ''
  );
  const resolvedLiveId = String(d?.liveId || docId);
  const roomName = String(d?.roomName || buildDailyRoomName(hostUid || resolvedLiveId));
  const roomUrl = String(d?.roomUrl || buildDailyRoomUrl(hostUid || resolvedLiveId));
  return {
    id: docId,
    liveId: resolvedLiveId,
    streamName: roomName,
    roomName,
    roomUrl,
    dailyDomain: String(d?.dailyDomain || DAILY_DOMAIN),
    vendeurId: hostUid,
    vendeurNom: String(d?.vendeurNom || d?.ownerDisplayName || d?.sellerName || ''),
    produit: String(d?.produit || d?.title || ''),
    prix: typeof d?.prix === 'number' ? d.prix : Number(d?.prix) || 0,
    userId: hostUid,
    ownerId: hostUid,
    hostId: hostUid,
    sellerId: hostUid,
    sellerName: String(
      d?.vendeurNom || d?.ownerDisplayName || d?.sellerName || d?.ownerUsername || ''
    ),
    ownerUsername: d?.ownerUsername || '',
    ownerDisplayName: d?.vendeurNom || d?.ownerDisplayName || d?.sellerName || '',
    sellerPhoto: d?.sellerPhoto || d?.hostPhoto || '',
    sellerBusinessName: d?.sellerBusinessName || '',
    isVerified: Boolean(d?.isVerified),
    title: String(d?.title || d?.produit || 'Live AUDIS'),
    description: String(d?.description || ''),
    thumbnailUrl: String(d?.thumbnailUrl || ''),
    type: d?.type === 'vente' || d?.type === 'produits' ? 'vente' : 'normal',
    productIds: Array.isArray(d?.productIds) ? d.productIds.map(String) : [],
    playbackUrl: String(d?.replayUrl || d?.playbackUrl || ''),
    replayUrl: String(d?.replayUrl || ''),
    status: (d?.status || 'live') as LiveStreamItem['status'],
    isPaused: Boolean(d?.isPaused),
    viewerCount: Number(d?.viewerCount) || 0,
    maxViewerCount: Number(d?.maxViewerCount) || 0,
    likeCount: Number(d?.likeCount ?? d?.likes) || 0,
    likes: Number(d?.likeCount ?? d?.likes) || 0,
    giftCount: Number(d?.giftCount) || 0,
    commentCount: Number(d?.commentCount) || 0,
    shareCount: Number(d?.shareCount) || 0,
    durationSeconds: Number(d?.durationSeconds) || 0,
    liveMaxEndMs: Number(d?.liveMaxEndMs) || 0,
    pinnedComment: d?.pinnedComment || null,
    pinnedProductId: String(d?.pinnedProductId || ''),
    mutedUsers: Array.isArray(d?.mutedUsers) ? d.mutedUsers.map(String) : [],
    blockedUsers: Array.isArray(d?.blockedUsers) ? d.blockedUsers.map(String) : [],
    linkedProduct: d?.linkedProduct,
    startedAt: d?.startedAt,
    createdAt: d?.createdAt,
    endedAt: d?.endedAt,
  };
}

export function subscribeToLiveDocument(
  liveId: string,
  onData: (live: LiveStreamItem | null) => void
): () => void {
  return onSnapshot(doc(db, 'lives', liveId), (snap) => {
    if (!snap.exists()) {
      onData(null);
      return;
    }
    onData(normalizeLiveDoc(snap.id, snap.data()));
  });
}

export function subscribeToLiveViewers(
  liveId: string,
  onData: (viewers: LiveViewerItem[]) => void
): () => void {
  const q = query(collection(db, 'lives', liveId, 'viewers'), orderBy('joinedAt', 'desc'));
  return onSnapshot(q, (snap) => {
    const items: LiveViewerItem[] = [];
    snap.forEach((d) => {
      const data = d.data();
      items.push({
        userId: String(data.userId || d.id),
        name: String(data.name || 'Membre'),
        photo: String(data.photo || ''),
        joinedAt: data.joinedAt,
      });
    });
    onData(items);
  });
}

export function subscribeToLiveComments(
  liveId: string,
  onData: (comments: LiveCommentItem[]) => void
): () => void {
  const q = query(
    collection(db, 'lives', liveId, 'comments'),
    orderBy('createdAt', 'asc'),
    limit(100)
  );
  return onSnapshot(q, (snap) => {
    const items: LiveCommentItem[] = [];
    snap.forEach((d) => {
      const data = d.data();
      items.push({
        id: d.id,
        liveId,
        userId: String(data.userId || ''),
        userName: String(data.userName || 'Membre'),
        userPhoto: String(data.userPhoto || ''),
        text: String(data.text || ''),
        isGift: Boolean(data.isGift || data.systemType === 'gift'),
        isSystem: Boolean(data.isSystem),
        systemType: data.systemType || 'chat',
        giftType: data.giftType,
        createdAt: data.createdAt,
      });
    });
    onData(items);
  });
}

export function subscribeToLiveGifts(
  liveId: string,
  onData: (gifts: LiveGiftRecord[]) => void
): () => void {
  const q = query(collection(db, 'lives', liveId, 'gifts'), orderBy('createdAt', 'desc'));
  return onSnapshot(q, (snap) => {
    const items: LiveGiftRecord[] = [];
    snap.forEach((d) => {
      const data = d.data();
      items.push({
        id: d.id,
        fromUserId: String(data.fromUserId || ''),
        fromUserName: String(data.fromUserName || 'Membre'),
        giftName: String(data.giftName || ''),
        giftIcon: String(data.giftIcon || '🎁'),
        createdAt: data.createdAt,
      });
    });
    onData(items);
  });
}

export function subscribeToUserHasLikedLive(
  liveId: string,
  userId: string,
  onData: (hasLiked: boolean) => void
): () => void {
  if (!userId) {
    onData(false);
    return () => {};
  }
  return onSnapshot(doc(db, 'lives', liveId, 'likes', userId), (snap) => {
    onData(snap.exists());
  });
}

// ---------------- VIEWERS / COMMENTS / LIKES / GIFTS / SHARE ----------------

export async function joinLiveAsViewer(
  liveId: string,
  viewer: { userId: string; name: string; photo: string }
): Promise<void> {
  if (!liveId || !viewer.userId) return;
  const liveRef = doc(db, 'lives', liveId);
  const viewerRef = doc(db, 'lives', liveId, 'viewers', viewer.userId);

  const existing = await getDoc(viewerRef);
  await setDoc(viewerRef, {
    userId: viewer.userId,
    name: viewer.name || 'Membre',
    photo: viewer.photo || '',
    joinedAt: serverTimestamp(),
  });

  if (!existing.exists()) {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(liveRef);
      if (!snap.exists()) return;
      const cur = Number(snap.data()?.viewerCount) || 0;
      const maxV = Number(snap.data()?.maxViewerCount) || 0;
      const next = cur + 1;
      tx.update(liveRef, {
        viewerCount: next,
        maxViewerCount: Math.max(next, maxV),
      });
    });

    await addLiveSystemMessage(
      liveId,
      viewer.userId,
      viewer.name,
      `${viewer.name} vient de rejoindre • Bienvenue à ${viewer.name}`,
      'join'
    );
  }
}

export async function leaveLiveAsViewer(liveId: string, userId: string): Promise<void> {
  if (!liveId || !userId) return;
  const liveRef = doc(db, 'lives', liveId);
  const viewerRef = doc(db, 'lives', liveId, 'viewers', userId);
  try {
    const snap = await getDoc(viewerRef);
    if (!snap.exists()) return;
    await deleteDoc(viewerRef);
    await runTransaction(db, async (tx) => {
      const lSnap = await tx.get(liveRef);
      if (!lSnap.exists()) return;
      const cur = Number(lSnap.data()?.viewerCount) || 0;
      tx.update(liveRef, { viewerCount: Math.max(0, cur - 1) });
    });
  } catch (e) {
    console.warn('leaveLiveAsViewer note:', e);
  }
}

export async function addLiveSystemMessage(
  liveId: string,
  userId: string,
  userName: string,
  text: string,
  systemType: 'join' | 'follow' | 'gift' | 'like'
): Promise<void> {
  await addDoc(collection(db, 'lives', liveId, 'comments'), {
    userId,
    userName,
    userPhoto: '',
    text,
    isSystem: true,
    isGift: systemType === 'gift',
    systemType,
    createdAt: serverTimestamp(),
  });
}

export async function sendLiveComment(
  liveId: string,
  payload: { userId: string; userName: string; userPhoto: string; text: string }
): Promise<void> {
  const trimmed = payload.text.trim();
  if (!trimmed) return;
  if (containsProfanity(trimmed)) {
    throw new Error('Message bloqué par le filtre anti-insultes.');
  }

  const liveRef = doc(db, 'lives', liveId);
  const liveSnap = await getDoc(liveRef);
  const muted: string[] = Array.isArray(liveSnap.data()?.mutedUsers) ? liveSnap.data()!.mutedUsers : [];
  if (muted.includes(payload.userId)) {
    throw new Error("Vous avez été mis en sourdine par l'hôte.");
  }

  await addDoc(collection(db, 'lives', liveId, 'comments'), {
    userId: payload.userId,
    userName: payload.userName || 'Membre',
    userPhoto: payload.userPhoto || '',
    text: sanitizeLiveComment(trimmed),
    isSystem: false,
    systemType: 'chat',
    createdAt: serverTimestamp(),
  });
  await updateDoc(liveRef, { commentCount: increment(1) });
}

export async function sendLiveLikeTransaction(
  liveId: string,
  userId: string,
  userName: string,
  hostId?: string
): Promise<void> {
  if (!liveId || !userId) return;
  const liveRef = doc(db, 'lives', liveId);
  const likeRef = doc(db, 'lives', liveId, 'likes', userId);
  let isFirstLike = false;
  let resolvedHostId = String(hostId || '').trim();

  await runTransaction(db, async (tx) => {
    const likeSnap = await tx.get(likeRef);
    const liveSnap = await tx.get(liveRef);
    if (!liveSnap.exists()) return;

    const liveData = liveSnap.data();
    if (!resolvedHostId) {
      resolvedHostId = String(
        liveData?.vendeurId || liveData?.hostId || liveData?.userId || liveData?.ownerId || ''
      ).trim();
    }

    isFirstLike = !likeSnap.exists();
    tx.set(
      likeRef,
      {
        userId,
        count: increment(1),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
    const curLikes = Number(liveData?.likeCount ?? liveData?.likes) || 0;
    tx.update(liveRef, { likeCount: curLikes + 1, likes: curLikes + 1 });
  });

  if (resolvedHostId) {
    await updateDoc(doc(db, 'users', resolvedHostId), {
      liveLikesTotal: increment(1),
    }).catch(() => {});
  }

  if (isFirstLike) {
    await addLiveSystemMessage(liveId, userId, userName, `${userName} a aimé le live ❤️`, 'like');
  }
}

export async function sendLiveGift(
  liveId: string,
  fromUserId: string,
  fromUserName: string,
  gift: LiveGiftCatalogItem
): Promise<void> {
  const liveRef = doc(db, 'lives', liveId);
  await addDoc(collection(db, 'lives', liveId, 'gifts'), {
    fromUserId,
    fromUserName,
    giftName: gift.name,
    giftIcon: gift.icon,
    createdAt: serverTimestamp(),
  });
  await updateDoc(liveRef, { giftCount: increment(1) });
  await addLiveSystemMessage(
    liveId,
    fromUserId,
    fromUserName,
    `${fromUserName} a offert ${gift.icon} ${gift.name}`,
    'gift'
  );
}

export async function incrementLiveShareCount(liveId: string): Promise<void> {
  await updateDoc(doc(db, 'lives', liveId), { shareCount: increment(1) }).catch(() => {});
}

// ---------------- FOLLOWS COLLECTION (REAL-TIME) ----------------

export function subscribeToFollowerCount(userId: string, onData: (count: number) => void): () => void {
  if (!userId) {
    onData(0);
    return () => {};
  }
  const q = query(collection(db, 'follows'), where('followingId', '==', userId));
  return onSnapshot(q, (snap) => onData(snap.size));
}

export function subscribeToFollowRelation(
  currentUserId: string,
  targetUserId: string,
  onData: (label: "S'abonner" | 'Abonné' | "S'abonner en retour" | 'self') => void
): () => void {
  if (!currentUserId || !targetUserId || currentUserId === targetUserId) {
    onData('self');
    return () => {};
  }

  let meFollowsTarget = false;
  let targetFollowsMe = false;

  const emit = () => {
    if (meFollowsTarget) onData('Abonné');
    else if (targetFollowsMe) onData("S'abonner en retour");
    else onData("S'abonner");
  };

  const unsub1 = onSnapshot(doc(db, 'follows', `${currentUserId}_${targetUserId}`), (s) => {
    meFollowsTarget = s.exists();
    emit();
  });
  const unsub2 = onSnapshot(doc(db, 'follows', `${targetUserId}_${currentUserId}`), (s) => {
    targetFollowsMe = s.exists();
    emit();
  });

  return () => {
    unsub1();
    unsub2();
  };
}

export async function toggleLiveFollow(
  currentUserId: string,
  currentUserName: string,
  targetUserId: string,
  liveId?: string
): Promise<void> {
  if (!currentUserId || !targetUserId || currentUserId === targetUserId) return;
  const followed = await toggleFollowCanonical(currentUserId, targetUserId);
  if (followed && liveId) {
    await addLiveSystemMessage(
      liveId,
      currentUserId,
      currentUserName,
      `${currentUserName} vient de s'abonner`,
      'follow'
    ).catch(() => {});
  }
}

export async function publishArchivedLiveReplay(input: {
  userId: string;
  userProfile?: UserProfile | null;
  title: string;
  videoFile: File | Blob;
  thumbnailFile?: File | Blob | null;
}): Promise<LiveStreamItem> {
  const cleanUid = String(input.userId || '').trim();
  if (!cleanUid) throw new Error('Connexion requise pour publier un ancien live.');
  const cleanTitle = String(input.title || '').trim() || 'Replay Live AUDIS';
  const { ownerUsername, ownerDisplayName } = resolveOwnerIdentity(input.userProfile, { uid: cleanUid });
  const { region, country } = resolveUserLocation(input.userProfile);

  const videoRes = await uploadMediaToWorker({
    file: input.videoFile,
    userId: cleanUid,
    kind: 'live-replay',
    title: cleanTitle,
    caption: cleanTitle,
    region,
    country,
    ownerUsername,
    ownerDisplayName,
    fileName: `archive_live_${Date.now()}.mp4`,
  });

  let thumbUrl = '';
  if (input.thumbnailFile) {
    const thumbRes = await uploadMediaToWorker({
      file: input.thumbnailFile,
      userId: cleanUid,
      kind: 'live-thumbnail',
      title: cleanTitle,
      caption: cleanTitle,
      region,
      country,
      ownerUsername,
      ownerDisplayName,
      fileName: `archive_live_thumb_${Date.now()}.jpg`,
    });
    thumbUrl = thumbRes.fileUrl;
  }

  const liveRef = doc(collection(db, 'lives'));
  const liveId = liveRef.id;
  const roomName = buildDailyRoomName(cleanUid);
  const roomUrl = buildDailyRoomUrl(cleanUid);
  const sellerPhoto =
    input.userProfile?.profileImageKey ||
    input.userProfile?.photoKey ||
    input.userProfile?.photoURL ||
    '';

  const docPayload = {
    liveId,
    streamName: roomName,
    roomName,
    roomUrl,
    dailyDomain: DAILY_DOMAIN,
    vendeurId: cleanUid,
    vendeurNom: ownerDisplayName || 'Vendeur AUDIS',
    userId: cleanUid,
    ownerId: cleanUid,
    hostId: cleanUid,
    sellerId: cleanUid,
    sellerName: ownerDisplayName || 'Vendeur AUDIS',
    ownerUsername,
    ownerDisplayName: ownerDisplayName || 'Vendeur AUDIS',
    sellerPhoto,
    isVerified: Boolean(input.userProfile?.isVerified || input.userProfile?.isPro || input.userProfile?.isPremium),
    title: cleanTitle,
    produit: cleanTitle,
    description: '',
    thumbnailUrl: thumbUrl,
    replayUrl: videoRes.fileUrl,
    mp4Url: videoRes.fileUrl,
    playbackUrl: videoRes.fileUrl,
    type: 'normal',
    productIds: [],
    status: 'published_replay',
    isPaused: false,
    viewerCount: 0,
    maxViewerCount: 0,
    likeCount: 0,
    likes: 0,
    giftCount: 0,
    commentCount: 0,
    shareCount: 0,
    durationSeconds: 0,
    mutedUsers: [],
    blockedUsers: [],
    createdAt: serverTimestamp(),
    endedAt: serverTimestamp(),
  };

  await setDoc(liveRef, docPayload);

  return normalizeLiveDoc(liveId, {
    ...docPayload,
    createdAt: new Date().toISOString(),
  });
}

// ---------------- MODERATION / PINNING / PRODUCTS ----------------

export async function pinLiveComment(
  liveId: string,
  comment: { id: string; userId: string; userName: string; text: string } | null
): Promise<void> {
  await updateDoc(doc(db, 'lives', liveId), { pinnedComment: comment });
}

export async function pinLiveProduct(liveId: string, productId: string): Promise<void> {
  await updateDoc(doc(db, 'lives', liveId), { pinnedProductId: productId });
}

export async function muteLiveViewer(liveId: string, targetUserId: string): Promise<void> {
  await updateDoc(doc(db, 'lives', liveId), {
    mutedUsers: arrayUnion(targetUserId),
  });
}

export async function blockLiveViewer(liveId: string, targetUserId: string): Promise<void> {
  await updateDoc(doc(db, 'lives', liveId), {
    blockedUsers: arrayUnion(targetUserId),
  });
  await leaveLiveAsViewer(liveId, targetUserId);
}

export async function removeLiveViewer(liveId: string, targetUserId: string): Promise<void> {
  await leaveLiveAsViewer(liveId, targetUserId);
}

export async function reportLiveOrComment(payload: {
  liveId: string;
  reporterId: string;
  reason: string;
  commentId?: string;
  commentText?: string;
}): Promise<void> {
  await addDoc(collection(db, 'live_reports'), {
    ...payload,
    type: payload.commentId ? 'comment' : 'live',
    createdAt: serverTimestamp(),
  });
}

export async function fetchProductsByIds(productIds: string[]): Promise<ServiceItem[]> {
  if (!productIds || productIds.length === 0) return [];
  const results: ServiceItem[] = [];
  for (const id of productIds) {
    try {
      const snap = await getDoc(doc(db, 'services', id));
      if (snap.exists()) {
        results.push({ id: snap.id, ...snap.data() } as ServiceItem);
      }
    } catch {}
  }
  return results;
}

// ---------------- DEMANDER LA PAROLE (MICRO SPECTATEUR 60s) ----------------

export async function requestToSpeakInLive(
  liveId: string,
  user: { userId: string; userName: string; userPhoto?: string }
): Promise<void> {
  if (!liveId || !user.userId) return;
  await setDoc(doc(db, 'lives', liveId, 'speakerRequests', user.userId), {
    userId: user.userId,
    userName: user.userName || 'Spectateur',
    userPhoto: user.userPhoto || '',
    status: 'pending',
    approvedUntilMs: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
}

export async function approveSpeakerRequest(
  liveId: string,
  targetUserId: string,
  durationSec = 60
): Promise<void> {
  if (!liveId || !targetUserId) return;
  await updateDoc(doc(db, 'lives', liveId, 'speakerRequests', targetUserId), {
    status: 'approved',
    approvedUntilMs: Date.now() + durationSec * 1000,
    updatedAt: serverTimestamp(),
  });
}

export async function denySpeakerRequest(
  liveId: string,
  targetUserId: string
): Promise<void> {
  if (!liveId || !targetUserId) return;
  await updateDoc(doc(db, 'lives', liveId, 'speakerRequests', targetUserId), {
    status: 'denied',
    approvedUntilMs: 0,
    updatedAt: serverTimestamp(),
  });
}

export async function revokeSpeakerMic(
  liveId: string,
  targetUserId: string
): Promise<void> {
  if (!liveId || !targetUserId) return;
  await updateDoc(doc(db, 'lives', liveId, 'speakerRequests', targetUserId), {
    status: 'revoked',
    approvedUntilMs: 0,
    updatedAt: serverTimestamp(),
  });
}

export function subscribeToLiveSpeakerRequests(
  liveId: string,
  onData: (requests: LiveSpeakerRequest[]) => void
): () => void {
  if (!liveId) {
    onData([]);
    return () => {};
  }
  const q = query(
    collection(db, 'lives', liveId, 'speakerRequests'),
    orderBy('createdAt', 'desc')
  );
  return onSnapshot(
    q,
    (snap) => {
      const items: LiveSpeakerRequest[] = [];
      snap.forEach((d) => {
        const data = d.data();
        items.push({
          userId: String(data.userId || d.id),
          userName: String(data.userName || 'Spectateur'),
          userPhoto: String(data.userPhoto || ''),
          status: (data.status || 'pending') as LiveSpeakerRequest['status'],
          approvedUntilMs: Number(data.approvedUntilMs) || 0,
          createdAt: data.createdAt,
          updatedAt: data.updatedAt,
        });
      });
      onData(items);
    },
    () => onData([])
  );
}

export function subscribeToMySpeakerRequest(
  liveId: string,
  userId: string,
  onData: (req: LiveSpeakerRequest | null) => void
): () => void {
  if (!liveId || !userId) {
    onData(null);
    return () => {};
  }
  return onSnapshot(
    doc(db, 'lives', liveId, 'speakerRequests', userId),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const data = snap.data();
      onData({
        userId: String(data.userId || snap.id),
        userName: String(data.userName || 'Spectateur'),
        userPhoto: String(data.userPhoto || ''),
        status: (data.status || 'pending') as LiveSpeakerRequest['status'],
        approvedUntilMs: Number(data.approvedUntilMs) || 0,
        createdAt: data.createdAt,
        updatedAt: data.updatedAt,
      });
    },
    () => onData(null)
  );
}


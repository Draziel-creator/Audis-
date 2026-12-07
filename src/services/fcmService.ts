/**
 * AUDIS Device Push & FCM Manager
 * - Retrieves & syncs real native Android FCM registration tokens (via AudisPush Capacitor plugin)
 * - Cleans up legacy synthetic fallback tokens when a real FCM token is obtained
 * - Automatically dispatches high-priority FCM push notifications for chat messages & incoming calls
 *   so recipients are alerted even when the app is completely closed
 */

import {
  auth,
  db,
  doc,
  getDoc,
  setDoc,
  arrayUnion,
  arrayRemove,
  serverTimestamp
} from '../firebase/firebase';

const FCM_TOKEN_STORAGE_PREFIX = 'audis_fcm_token_v2_';
const REAL_FCM_CACHE_TTL_MS = 2 * 60 * 1000;
const metaEnv = (typeof import.meta !== 'undefined' && (import.meta as any).env) || {};

export const AUDIS_PUSH_WORKER_URL: string = String(
  metaEnv.VITE_AUDIS_PUSH_WORKER_URL || 'https://audis-push.jokajoko141.workers.dev'
)
  .trim()
  .replace(/\/+$/, '');

let tokenListenerAttached = false;
let pushWorkerUnavailableThisSession = false;

const recipientTokenCache = new Map<string, { tokens: string[]; fetchedAt: number }>();

export function isRealFcmToken(token: unknown): token is string {
  if (typeof token !== 'string') return false;
  const trimmed = token.trim();
  if (trimmed.length < 40) return false;
  // Filter out legacy client-generated placeholder IDs ("fcm_<uid>_...")
  if (trimmed.startsWith('fcm_')) return false;
  return true;
}

function generateLocalDeviceId(userId: string): string {
  const safeUid = typeof userId === 'string' ? userId : 'audis';
  const randPart1 = Math.random().toString(36).substring(2, 10);
  const randPart2 = Math.random().toString(36).substring(2, 12);
  const timestamp = Date.now().toString(36);
  const cleanUid = safeUid.replace(/[^a-zA-Z0-9]/g, '').slice(0, 8);
  return `fcm_${cleanUid}_${randPart1}${timestamp}_${randPart2}`;
}

async function persistFcmToken(
  userId: string,
  token: string,
  isNativeReal: boolean,
  legacyTokenToRemove?: string
): Promise<void> {
  if (!token || !auth.currentUser || auth.currentUser.uid !== userId) return;
  try {
    const userRef = doc(db, 'users', userId);
    const updatePayload: Record<string, any> = {
      uid: userId,
      lastFcmSyncAt: serverTimestamp()
    };

    if (isNativeReal && isRealFcmToken(token)) {
      updatePayload.fcmToken = token;
      updatePayload.fcmTokens = arrayUnion(token);
      updatePayload.fcmNative = true;
    } else {
      // Keep local device marker without polluting fcmTokens with fake tokens
      updatePayload.devicePushId = token;
    }

    await setDoc(userRef, updatePayload, { merge: true });

    if (
      isNativeReal &&
      legacyTokenToRemove &&
      legacyTokenToRemove !== token &&
      legacyTokenToRemove.startsWith('fcm_')
    ) {
      await setDoc(
        userRef,
        { fcmTokens: arrayRemove(legacyTokenToRemove) },
        { merge: true }
      ).catch(() => {});
    }
  } catch (err) {
    console.warn('[fcmService] Firestore FCM sync note:', err);
  }
}

export async function getOrCreateDeviceFcmToken(userId: string): Promise<string> {
  if (!userId || typeof userId !== 'string') return '';

  const storageKey = `${FCM_TOKEN_STORAGE_PREFIX}${userId}`;
  let previousStored = '';
  try {
    previousStored = localStorage.getItem(storageKey) || '';
  } catch {}

  if (typeof window !== 'undefined' && !tokenListenerAttached) {
    tokenListenerAttached = true;
    window.addEventListener('audis-fcm-token', (ev: Event) => {
      const freshToken = (ev as CustomEvent<{ token?: string }>).detail?.token?.trim();
      const uid = auth.currentUser?.uid;
      if (freshToken && isRealFcmToken(freshToken) && uid) {
        let oldTok = '';
        try {
          oldTok = localStorage.getItem(`${FCM_TOKEN_STORAGE_PREFIX}${uid}`) || '';
          localStorage.setItem(`${FCM_TOKEN_STORAGE_PREFIX}${uid}`, freshToken);
        } catch {}
        void persistFcmToken(uid, freshToken, true, oldTok);
      }
    });
  }

  let token = '';
  let isNativeReal = false;

  // 1. Retrieve real native Android FCM registration token when running inside Capacitor APK
  try {
    const cap = typeof window !== 'undefined' ? (window as any).Capacitor : null;
    if (cap?.isNativePlatform?.() && cap?.Plugins?.AudisPush?.getFcmToken) {
      const res = await cap.Plugins.AudisPush.getFcmToken();
      const candidate = typeof res?.token === 'string' ? res.token.trim() : '';
      if (isRealFcmToken(candidate)) {
        token = candidate;
        isNativeReal = true;
        try {
          localStorage.setItem(storageKey, token);
        } catch {}
      }
    }
  } catch {}

  // 2. Fallback to cached real token if still valid
  if (!token && isRealFcmToken(previousStored)) {
    token = previousStored;
    isNativeReal = true;
  }

  // 3. Web/preview local identifier (does NOT pollute fcmTokens array)
  if (!token) {
    token = previousStored || generateLocalDeviceId(userId);
    try {
      localStorage.setItem(storageKey, token);
    } catch {}
  }

  await persistFcmToken(userId, token, isNativeReal, previousStored);
  return token;
}

async function fetchRecipientRealFcmTokens(recipientUids: string[]): Promise<string[]> {
  const uniqueUids = Array.from(
    new Set(recipientUids.filter((u): u is string => typeof u === 'string' && u.trim().length > 0))
  ).slice(0, 25);

  if (uniqueUids.length === 0) return [];

  const now = Date.now();
  const collected = new Set<string>();
  const toFetch: string[] = [];

  for (const uid of uniqueUids) {
    const cached = recipientTokenCache.get(uid);
    if (cached && now - cached.fetchedAt < REAL_FCM_CACHE_TTL_MS) {
      cached.tokens.forEach((t) => collected.add(t));
    } else {
      toFetch.push(uid);
    }
  }

  if (toFetch.length > 0) {
    await Promise.all(
      toFetch.map(async (uid) => {
        try {
          const snap = await getDoc(doc(db, 'users', uid));
          const tokens: string[] = [];
          if (snap.exists()) {
            const data = snap.data() as any;
            if (Array.isArray(data?.fcmTokens)) {
              for (const t of data.fcmTokens) {
                if (isRealFcmToken(t) && !tokens.includes(t.trim())) {
                  tokens.push(t.trim());
                }
              }
            }
            if (isRealFcmToken(data?.fcmToken) && !tokens.includes(data.fcmToken.trim())) {
              tokens.push(data.fcmToken.trim());
            }
          }
          recipientTokenCache.set(uid, { tokens, fetchedAt: now });
          tokens.forEach((t) => collected.add(t));
        } catch {
          // Ignore transient single-user read errors
        }
      })
    );
  }

  return Array.from(collected);
}

/**
 * Dispatches an FCM HTTP v1 push via the AUDIS Push Worker so closed apps receive
 * instant system notifications. Non-blocking: never fails message/call sending.
 */
export async function dispatchFcmPushToUsers(params: {
  recipientUids: string[];
  title: string;
  body: string;
  type: 'chat_message' | 'incoming_call' | 'system' | 'follow';
  chatId?: string;
  url?: string;
  senderId?: string;
  senderName?: string;
  senderPhoto?: string;
  imageUrl?: string;
  channelName?: string;
  meetingId?: string;
  isVideo?: boolean;
}): Promise<void> {
  if (pushWorkerUnavailableThisSession || !AUDIS_PUSH_WORKER_URL) return;
  const user = auth.currentUser;
  if (!user) return;

  const targets = params.recipientUids.filter((u) => u && u !== user.uid);
  if (targets.length === 0) return;

  try {
    const tokens = await fetchRecipientRealFcmTokens(targets);
    if (tokens.length === 0) return;

    const idToken = await user.getIdToken();
    const dataPayload: Record<string, string> = {
      type: params.type,
      title: String(params.title || 'AUDIS').slice(0, 120),
      body: String(params.body || 'Nouvelle notification AUDIS').slice(0, 240),
      url: params.url || (params.chatId ? `/?chatId=${encodeURIComponent(params.chatId)}` : '/'),
      senderId: params.senderId || user.uid,
      senderName: String(params.senderName || '').slice(0, 80)
    };
    if (params.chatId) dataPayload.chatId = params.chatId;
    if (params.senderPhoto && params.senderPhoto.startsWith('http')) {
      dataPayload.senderPhoto = params.senderPhoto;
    }
    if (params.imageUrl && params.imageUrl.startsWith('http')) {
      dataPayload.imageUrl = params.imageUrl;
    }
    if (params.channelName) dataPayload.channelName = params.channelName;
    if (params.meetingId) dataPayload.meetingId = params.meetingId;
    if (typeof params.isVideo === 'boolean') dataPayload.isVideo = params.isVideo ? 'true' : 'false';

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 6000);
    try {
      const res = await fetch(`${AUDIS_PUSH_WORKER_URL}/api/push/send`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`
        },
        body: JSON.stringify({
          tokens,
          title: dataPayload.title,
          body: dataPayload.body,
          imageUrl: dataPayload.imageUrl || undefined,
          data: dataPayload
        }),
        signal: controller.signal
      });
      if (res.status === 404 || res.status === 501) {
        pushWorkerUnavailableThisSession = true;
      }
    } finally {
      clearTimeout(timeoutId);
    }
  } catch {
    // Non-blocking: avoid spamming errors if push worker DNS is not yet deployed
    pushWorkerUnavailableThisSession = true;
  }
}

/**
 * Automatically called whenever a user sends a chat message (1-on-1 or group)
 * so every recipient receives a native FCM notification even if the app is closed.
 */
export async function sendFcmMessagePush(params: {
  recipientUids: string[];
  chatId: string;
  chatTitle?: string;
  isGroup?: boolean;
  senderId: string;
  senderName: string;
  senderPhoto?: string;
  messagePreview: string;
  imageUrl?: string;
}): Promise<void> {
  if (!params.chatId || !params.recipientUids?.length) return;
  if (!auth.currentUser) return;

  const cleanSender = (params.senderName || 'Membre AUDIS').trim();
  const title =
    params.isGroup && params.chatTitle
      ? `${params.chatTitle}`
      : cleanSender;
  const body =
    params.isGroup && params.chatTitle
      ? `${cleanSender} : ${params.messagePreview || 'Nouveau message'}`
      : params.messagePreview || 'Nouveau message';

  await dispatchFcmPushToUsers({
    recipientUids: params.recipientUids,
    title,
    body,
    type: 'chat_message',
    chatId: params.chatId,
    url: `/?chatId=${encodeURIComponent(params.chatId)}`,
    senderId: params.senderId,
    senderName: cleanSender,
    senderPhoto: params.senderPhoto,
    imageUrl: params.imageUrl
  });
}

/**
 * Sends a real-time call push notification with all required payload properties:
 * - channelName
 * - meetingId
 * - callerName
 * - callerId
 * - isVideo
 */
export async function sendFcmCallPush(params: {
  receiverId: string;
  callerId: string;
  callerName: string;
  channelName: string;
  meetingId?: string;
  isVideo: boolean;
}): Promise<void> {
  const { receiverId, callerId, callerName, channelName, meetingId, isVideo } = params;
  if (!receiverId || !callerId || !channelName || typeof receiverId !== 'string' || typeof channelName !== 'string') return;
  if (!auth.currentUser) return;

  const fcmPayload = {
    type: 'incoming_call',
    channelName,
    callerId,
    callerName: callerName || 'Membre AUDIS',
    isVideo: Boolean(isVideo),
    ...(meetingId ? { meetingId } : {}),
    timestamp: Date.now()
  };

  try {
    // 1. Sync push payload onto permanent deterministic room document 'calls/{channelName}'
    const notifRef = doc(db, 'calls', channelName);
    await setDoc(notifRef, {
      fcmPayload,
      ...(meetingId ? { meetingId } : {}),
      pushSentAt: serverTimestamp()
    }, { merge: true });

    // 2. Log in receiver's user notification inbox
    await setDoc(doc(db, 'user_notifications', `${receiverId}_${channelName}`), {
      recipientUid: receiverId,
      ...fcmPayload,
      title: `${callerName || 'Un contact'} t'appelle`,
      body: `Appel ${isVideo ? 'vidéo' : 'vocal'} entrant AUDIS - Cliquez pour décrocher`,
      createdAt: serverTimestamp(),
      read: false
    });

    // 3. Deliver high-priority FCM push so the call alerts even when app is closed
    void dispatchFcmPushToUsers({
      recipientUids: [receiverId],
      title: `${callerName || 'Un contact'} t'appelle`,
      body: `Appel ${isVideo ? 'vidéo' : 'vocal'} entrant AUDIS`,
      type: 'incoming_call',
      channelName,
      meetingId,
      isVideo: Boolean(isVideo),
      senderId: callerId,
      senderName: callerName || 'Membre AUDIS',
      url: '/'
    });
  } catch (err) {
    console.warn('[fcmService] Erreur envoi push FCM appel:', err);
  }
}

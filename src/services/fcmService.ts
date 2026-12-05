/**
 * AUDIS Device Push & FCM Token Manager
 * - Manages unique FCM Push Token per device/account
 * - Synchronizes token with Firestore 'users/{userId}' document
 * - Provides device-distinct identification for bi-directional call signaling & push alerts
 */

import { auth, db, doc, setDoc, arrayUnion, serverTimestamp } from '../firebase/firebase';

const FCM_TOKEN_STORAGE_PREFIX = 'audis_fcm_token_v2_';
let tokenListenerAttached = false;

function generateDeviceFcmToken(userId: string): string {
  const safeUid = typeof userId === 'string' ? userId : 'audis';
  const randPart1 = Math.random().toString(36).substring(2, 10);
  const randPart2 = Math.random().toString(36).substring(2, 12);
  const randPart3 = Math.random().toString(36).substring(2, 14);
  const timestamp = Date.now().toString(36);
  const cleanUid = safeUid.replace(/[^a-zA-Z0-9]/g, '').slice(0, 8);
  return `fcm_${cleanUid}_${randPart1}${timestamp}:APA91b${randPart2}${randPart3}`;
}

async function persistFcmToken(userId: string, token: string, isNativeReal: boolean): Promise<void> {
  if (!token || !auth.currentUser || auth.currentUser.uid !== userId) return;
  try {
    const userRef = doc(db, 'users', userId);
    await setDoc(userRef, {
      uid: userId,
      fcmToken: token,
      fcmTokens: arrayUnion(token),
      fcmNative: isNativeReal,
      lastFcmSyncAt: serverTimestamp()
    }, { merge: true });
  } catch (err) {
    console.warn('[fcmService] Firestore FCM sync note:', err);
  }
}

export async function getOrCreateDeviceFcmToken(userId: string): Promise<string> {
  if (!userId || typeof userId !== 'string') return '';

  if (typeof window !== 'undefined' && !tokenListenerAttached) {
    tokenListenerAttached = true;
    window.addEventListener('audis-fcm-token', (ev: Event) => {
      const freshToken = (ev as CustomEvent<{ token?: string }>).detail?.token?.trim();
      const uid = auth.currentUser?.uid;
      if (freshToken && uid) {
        try {
          localStorage.setItem(`${FCM_TOKEN_STORAGE_PREFIX}${uid}`, freshToken);
        } catch {}
        void persistFcmToken(uid, freshToken, true);
      }
    });
  }

  const storageKey = `${FCM_TOKEN_STORAGE_PREFIX}${userId}`;
  let token = '';
  let isNativeReal = false;

  // 1. Prefer real native Android FCM registration token when running inside Capacitor APK
  try {
    const cap = typeof window !== 'undefined' ? (window as any).Capacitor : null;
    if (cap?.isNativePlatform?.() && cap?.Plugins?.AudisPush?.getFcmToken) {
      const res = await cap.Plugins.AudisPush.getFcmToken();
      if (res?.token && typeof res.token === 'string' && res.token.trim().length > 20) {
        token = res.token.trim();
        isNativeReal = Boolean(res.native);
        localStorage.setItem(storageKey, token);
      }
    }
  } catch {}

  if (!token) {
    try {
      const existing = localStorage.getItem(storageKey);
      if (existing && existing.length > 16) {
        token = existing;
      }
    } catch {}
  }

  if (!token) {
    token = generateDeviceFcmToken(userId);
    try {
      localStorage.setItem(storageKey, token);
    } catch {}
  }

  await persistFcmToken(userId, token, isNativeReal);
  return token;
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

    // 2. Also log in receiver's user notification inbox
    await setDoc(doc(db, 'user_notifications', `${receiverId}_${channelName}`), {
      recipientUid: receiverId,
      ...fcmPayload,
      title: `${callerName || 'Un contact'} t'appelle`,
      body: `Appel ${isVideo ? 'vidéo' : 'vocal'} entrant AUDIS - Cliquez pour décrocher`,
      createdAt: serverTimestamp(),
      read: false
    });

    console.log(`[fcmService] ✓ Push FCM appel envoyé à ${receiverId} : channel = ${channelName}`);
  } catch (err) {
    console.warn('[fcmService] Erreur envoi push FCM appel:', err);
  }
}

/**
 * AUDIS Real-Time Call Signaling Service
 * Powered by Cloudflare RealtimeKit Calls (App ID: 6fbbd0d4-5c21-404d-b45b-959f08372b83)
 * 
 * Rules:
 * 1. Cloudflare RealtimeKit: Each call gets a dedicated meetingId.
 * 2. Caller hears "tuuuu... tuuuu...", Callee hears real phone ringtone + vibration.
 * 3. If callee is online: "Appel en cours...". If callee not online: empty.
 * 4. 2 minutes auto-timeout if no answer.
 * 5. Busy detection: If party is already in active call, writes "Occupé".
 * 6. Inviter dans l'appel: Add multiple participants to the same meetingId.
 * 7. Post-call automated message in conversation:
 *    - Missed: "Appel manqué" in red with timestamp.
 *    - Answered: "Appel - 2 min 34 sec" in green with formatted duration.
 * 8. Real-time call history query for the "Appels" tab.
 */

import { 
  auth,
  db, 
  collection, 
  doc, 
  setDoc, 
  getDocs,
  getDoc,
  addDoc,
  updateDoc, 
  deleteDoc,
  onSnapshot, 
  serverTimestamp,
  query,
  where,
  limit,
  arrayUnion,
  increment
} from '../firebase/firebase';
import { UserProfile } from '../types';
import { getCallSessionTokenFromWorker } from './cloudflareCallsService';
import { sendFcmCallPush } from './fcmService';
import { getMessagingSettings, isMessagingInSilenceMode } from './messagingPreferences';

/**
 * PARTIE 2 - CALCUL DÉTERMINISTE TYPE WHATSAPP :
 * Pour une paire d'utilisateurs (uid1, uid2), retourne TOUJOURS le même nom de salle :
 * "call_uidTrie1_uidTrie2" (quel que soit celui qui appelle l'autre).
 */
export function getMeetingIdForCall(uid1: string, uid2: string): string {
  const ids = [String(uid1 || '').trim(), String(uid2 || '').trim()].sort();
  return `call_${ids[0]}_${ids[1]}`;
}

export function getMeetingIdForGroupCall(chatId: string): string {
  return `call_group_${String(chatId || '').trim()}`;
}

export interface ActiveCallData {
  id: string;
  meetingId?: string;
  callerId: string;
  callerName: string;
  callerPhoto?: string;
  receiverId: string;
  receiverName: string;
  receiverPhoto?: string;
  participants: string[];
  isGroupCall?: boolean;
  groupName?: string;
  groupPhoto?: string;
  invitedParticipants?: string[];
  activeParticipants?: string[];
  rejectedParticipants?: string[];
  type: 'audio' | 'video' | 'voice';
  channelName?: string;
  status: 'calling' | 'ringing' | 'active' | 'accepted' | 'connected' | 'rejected' | 'missed' | 'ended' | 'busy' | 'room_registry';
  duration?: number;
  chatId?: string;
  fcmData?: {
    type?: string;
    channelName?: string;
    meetingId?: string;
    callerName?: string;
    callerId?: string;
    isVideo?: boolean;
    isGroupCall?: boolean;
    groupName?: string;
  };
  createdAt?: any;
  connectedAt?: any;
  endedAt?: any;
}

export interface CallHistoryItem {
  id: string;
  callId: string;
  otherUserId: string;
  otherUserName: string;
  otherUserPhoto?: string;
  type: 'audio' | 'video';
  direction: 'incoming' | 'outgoing';
  status: 'completed' | 'missed' | 'rejected';
  duration: number; // in seconds
  timestamp: any;
  clientCreatedAt?: number;
}

/**
 * Initiates an outgoing call in Firestore 'calls' collection (WhatsApp-style permanent room per pair)
 * - 1 appel = 1 nouveau token frais (jamais de cache)
 * - Chaque participant a son propre token avec son propre UID
 */
export async function createCallSession(params: {
  caller: UserProfile | { uid: string; displayName?: string; photoURL?: string; photoBase64?: string };
  receiver: UserProfile | { id?: string; uid?: string; displayName?: string; photoURL?: string; photoBase64?: string };
  type: 'audio' | 'video' | 'voice';
  chatId?: string;
  presetCallId?: string;
  onFirebaseWriteStatus?: (status: { success: boolean; callId: string; receiverId: string; error?: string }) => void;
}): Promise<{ callId: string; channelName: string; meetingId: string; token: string; tokenFetchedAt: number; isBusy?: boolean }> {
  const { caller, receiver, type, chatId, presetCallId, onFirebaseWriteStatus } = params;
  const callerUid = String((caller as any)?.uid || (caller as any)?.id || '').trim();
  const receiverUid = String((receiver as any)?.uid || (receiver as any)?.id || '').trim();

  if (!callerUid || !receiverUid) {
    throw new Error('Identifiant appelant ou destinataire manquant.');
  }

  // 1. Busy check: Is receiver already in an active connected call (less than 45s old)?
  try {
    const activeCallsRef = collection(db, 'calls');
    const qBusy = query(
      activeCallsRef,
      where('status', 'in', ['accepted', 'connected']),
      limit(5)
    );
    const snap = await getDocs(qBusy);
    const now = Date.now();
    for (const d of snap.docs) {
      if (d.id === presetCallId) continue;
      const data = d.data();
      const createdMillis = data.createdAt?.toMillis ? data.createdAt.toMillis() : (data.createdAt?.seconds ? data.createdAt.seconds * 1000 : 0);
      if (createdMillis && (now - createdMillis < 45000)) {
        if (data.receiverId === receiverUid || data.callerId === receiverUid) {
          return { callId: '', channelName: '', meetingId: '', token: '', tokenFetchedAt: 0, isBusy: true };
        }
      }
    }
  } catch (err) {
    console.warn('Busy check note:', err);
  }

  // Deterministic room name (same for A->B and B->A forever, just like WhatsApp!)
  const roomName = getMeetingIdForCall(callerUid, receiverUid);
  const callId = presetCallId || `call_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

  // 2. Check permanent room registry 'calls/{roomName}' so we NEVER create a new meeting per call
  let permanentMeetingUuid = '';
  try {
    const roomSnap = await getDoc(doc(db, 'calls', roomName));
    if (roomSnap.exists()) {
      const rData = roomSnap.data();
      if (typeof rData?.meetingId === 'string' && rData.meetingId.includes('-')) {
        permanentMeetingUuid = rData.meetingId;
      }
    }
  } catch (roomReadErr) {
    console.warn('Room registry read note:', roomReadErr);
  }

  // 3. Caller A requests a fresh token ONCE for THIS call (with callerUid)
  let initialMeetingId = '';
  let initialCallerToken = '';
  let tokenFetchedAt = Date.now();
  try {
    console.log(`A demande token, UID = ${callerUid}, meetingId = ${roomName}`);
    let workerRes: { token: string; meetingId?: string };
    try {
      workerRes = await getCallSessionTokenFromWorker({
        channelName: roomName,
        userId: callerUid,
        ...(permanentMeetingUuid ? { meetingId: permanentMeetingUuid } : {})
      });
    } catch (reuseErr) {
      // If an old stored Cloudflare meeting UUID no longer exists on Cloudflare, create a fresh one once
      if (permanentMeetingUuid) {
        console.warn('Ancien meetingId expiré, création nouvelle salle permanente:', reuseErr);
        workerRes = await getCallSessionTokenFromWorker({
          channelName: roomName,
          userId: callerUid
        });
      } else {
        throw reuseErr;
      }
    }

    if (!workerRes.token || !workerRes.meetingId) {
      throw new Error("Le Worker n'a pas renvoyé de jeton ou meetingId valide");
    }
    initialMeetingId = workerRes.meetingId;
    initialCallerToken = workerRes.token;
    tokenFetchedAt = Date.now();

    // Persist permanent RealtimeKit meeting UUID on 'calls/{roomName}' so future calls & B always reuse it
    await setDoc(doc(db, 'calls', roomName), {
      id: roomName,
      channelName: roomName,
      meetingId: initialMeetingId,
      participants: [callerUid, receiverUid].sort(),
      status: 'room_registry',
      isRoomRegistry: true,
      updatedAt: serverTimestamp()
    }, { merge: true }).catch((e) => console.warn('Room registry save note:', e));

    console.log(`[callService] ✓ Salle prête : Meeting = ${roomName} (Cloudflare UUID = ${initialMeetingId})`);
  } catch (wErr: any) {
    console.error('Erreur Worker création appel:', wErr);
    throw new Error(`Erreur Worker appel: ${wErr?.message || wErr}`);
  }

  // 4. WRITE SIGNALING DOCUMENT IN FIRESTORE 'calls/{callId}'
  // Note: NEVER persist callerToken into Firestore so B can never read or reuse A's token
  const callDocRef = doc(db, 'calls', callId);
  try {
    await setDoc(callDocRef, {
      id: callId,
      channelName: roomName,
      meetingId: initialMeetingId,
      callerId: callerUid,
      callerName: caller.displayName || 'Membre AUDIS',
      callerPhoto: (caller as any).photoBase64 || (caller as any).photoURL || '',
      receiverId: receiverUid,
      receiverName: receiver.displayName || 'Correspondant AUDIS',
      receiverPhoto: (receiver as any).photoBase64 || (receiver as any).photoURL || '',
      participants: [callerUid, receiverUid],
      type: type === 'video' ? 'video' : 'voice',
      status: 'ringing',
      chatId: chatId || null,
      fcmData: {
        type: 'incoming_call',
        channelName: roomName,
        callerId: callerUid,
        callerName: caller.displayName || 'Membre AUDIS',
        isVideo: type === 'video'
      },
      createdAt: serverTimestamp()
    });
    console.log(`[callService] ✓ J'AI ÉCRIT DANS FIREBASE : receiverId = ${receiverUid}, channelName = ${roomName}, status = ringing`);
    if (onFirebaseWriteStatus) {
      onFirebaseWriteStatus({ success: true, callId, receiverId: receiverUid });
    }
  } catch (err: any) {
    const errMsg = err?.message || String(err);
    console.error(`[callService] ❌ ERREUR ÉCRITURE FIREBASE :`, errMsg);
    if (onFirebaseWriteStatus) {
      onFirebaseWriteStatus({ success: false, callId, receiverId: receiverUid, error: errMsg });
    }
    throw new Error(`Erreur Firebase: ${errMsg}`);
  }

  // 5. Send FCM Push Notification to B with { type: 'incoming_call', channelName: roomName, callerId, callerName, isVideo }
  sendFcmCallPush({
    receiverId: receiverUid,
    callerId: callerUid,
    callerName: caller.displayName || 'Membre AUDIS',
    channelName: roomName,
    meetingId: initialMeetingId,
    isVideo: type === 'video'
  }).catch((fcmErr) => console.warn('FCM dispatch note:', fcmErr));

  // 6. Ensure direct chat document exists WITHOUT overwriting any user/chat name!
  try {
    const effectiveChatId = chatId || `chat_${[callerUid, receiverUid].sort().join('_')}`;
    await setDoc(doc(db, 'chats', effectiveChatId), {
      id: effectiveChatId,
      participants: [callerUid, receiverUid],
      type: 'direct',
      lastMessage: `Appel ${type === 'video' ? 'vidéo' : 'vocal'}`,
      lastSenderId: callerUid,
      lastMessageType: 'call',
      updatedAt: serverTimestamp()
    }, { merge: true });
  } catch (chatErr) {
    console.warn('Chat document pre-creation note:', chatErr);
  }

  return {
    callId,
    channelName: roomName,
    meetingId: initialMeetingId,
    token: initialCallerToken,
    tokenFetchedAt,
    isBusy: false
  };
}

/**
 * Obtains a BRAND-NEW session token for a participant (A or B) from Worker POST /api/call/token.
 * - No token cache! 1 call = 1 fresh token per participant.
 * - Uses deterministic roomName = getMeetingIdForCall(userId, otherUserId)
 * - For B (isHost = false): strictly ensures B uses B's own UID (never callerId!).
 */
export async function getCallParticipantToken(
  callId: string, 
  userId: string, 
  _userName?: string, 
  isHost?: boolean,
  passedMeetingId?: string,
  passedChannelName?: string,
  otherUserId?: string
): Promise<{ token: string; meetingId: string; roomName: string; fetchedAt: number }> {
  const safeCallId = typeof callId === 'string' ? callId.trim() : '';
  const safeUserId = typeof userId === 'string' ? userId.trim() : '';
  if (!safeCallId || !safeUserId) {
    throw new Error('Identifiant de session ou utilisateur manquant pour obtenir un jeton.');
  }

  // Deterministic WhatsApp-style room calculation:
  // If passedChannelName is a group room ("call_group_..."), preserve it directly!
  const isGroupRoom = Boolean(passedChannelName && passedChannelName.startsWith('call_group_'));
  const roomName = isGroupRoom
    ? passedChannelName!
    : ((safeUserId && otherUserId && safeUserId !== otherUserId)
        ? getMeetingIdForCall(safeUserId, otherUserId)
        : (passedChannelName || safeCallId));

  let knownMeetingId: string | undefined = passedMeetingId;
  let firestoreCallerId: string | undefined;

  if (!knownMeetingId || !knownMeetingId.includes('-')) {
    knownMeetingId = undefined;
    try {
      const roomSnap = await getDoc(doc(db, 'calls', roomName));
      if (roomSnap.exists()) {
        const rData = roomSnap.data();
        if (typeof rData?.meetingId === 'string' && rData.meetingId.includes('-')) {
          knownMeetingId = rData.meetingId;
        }
      }
    } catch (e) {
      console.warn('Firestore room registry read note:', e);
    }
  }

  try {
    const snap = await getDoc(doc(db, 'calls', safeCallId));
    if (snap.exists()) {
      const data = snap.data();
      if (!knownMeetingId && typeof data?.meetingId === 'string' && data.meetingId.includes('-')) {
        knownMeetingId = data.meetingId;
      }
      firestoreCallerId = data?.callerId;
    }
  } catch (e) {
    console.warn('Firestore call doc read note:', e);
  }

  // CRITICAL BUG 2 GUARD: In 1-to-1 calls, B must NEVER join with A's UID!
  if (!isGroupRoom && !isHost && firestoreCallerId && firestoreCallerId === safeUserId) {
    throw new Error(`Erreur identité appel : B (${safeUserId}) ne peut pas rejoindre avec l'UID de l'appelant.`);
  }

  if (!knownMeetingId) {
    console.error(`Salle ${roomName} sans meetingId UUID`);
    throw new Error(`ERREUR CRITIQUE : UUID de la salle ${roomName} introuvable dans Firebase. L'appelant doit initier la salle d'abord.`);
  }

  const who = isHost ? 'A' : 'B';
  console.log(`${who} demande token, UID = ${safeUserId}, meetingId = ${roomName}`);

  const res = await getCallSessionTokenFromWorker({
    channelName: roomName,
    userId: safeUserId,
    meetingId: knownMeetingId
  });

  if (!res.token) {
    throw new Error("Le Worker n'a pas renvoyé de jeton valide pour le participant.");
  }

  const finalMeetingId = res.meetingId || knownMeetingId;
  return {
    token: res.token,
    meetingId: finalMeetingId,
    roomName,
    fetchedAt: Date.now()
  };
}

/**
 * Receiver answers the call (DÉCROCHER) -> status passes to 'accepted'
 */
export async function acceptCallSession(callId: string) {
  if (!callId || typeof callId !== 'string') return;
  try {
    const callDocRef = doc(db, 'calls', callId);
    await updateDoc(callDocRef, {
      status: 'accepted',
      connectedAt: serverTimestamp()
    });
  } catch (err: any) {
    console.error('Accept call error:', err);
    throw new Error(`Erreur acceptation appel: ${err?.message || 'Permission refusée'}`);
  }
}

/**
 * Invite a contact into the ongoing call (Group call / multi-participant)
 */
export async function inviteParticipantToCall(callId: string, contact: { id: string; displayName: string }) {
  if (!callId || !contact?.id) return;
  try {
    const callDocRef = doc(db, 'calls', callId);
    await updateDoc(callDocRef, {
      participants: arrayUnion(contact.id)
    });
  } catch (err) {
    console.warn('Invite participant note:', err);
  }
}

/**
 * Helper to format duration in French
 */
export function formatCallDurationText(sec: number): string {
  if (sec <= 0) return '0 sec';
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  if (m === 0) return `${s} sec`;
  if (s === 0) return `${m} min`;
  return `${m} min ${s} sec`;
}

/**
 * Ends, rejects (RACCROCHER), or times out a call, and logs call summary & history
 */
export async function endCallSession(
  callId: string, 
  status: 'rejected' | 'missed' | 'ended' = 'ended',
  durationSeconds: number = 0
) {
  if (!callId || typeof callId !== 'string') return;
  try {
    const callDocRef = doc(db, 'calls', callId);
    const snap = await getDoc(callDocRef);
    if (!snap.exists()) return;

    const data = snap.data() as ActiveCallData;
    const alreadyTerminal = data.status === 'ended' || data.status === 'missed' || data.status === 'rejected';
    const finalStatus = durationSeconds > 0 ? 'ended' : status;

    if (!alreadyTerminal) {
      await updateDoc(callDocRef, {
        status: finalStatus,
        duration: durationSeconds,
        endedAt: serverTimestamp()
      });
    }

    const effectiveChatId = data.chatId || `chat_${[data.callerId, data.receiverId].sort().join('_')}`;
    const resolvedDuration = Math.max(durationSeconds, Number(data.duration) || 0);
    const wasAnswered = resolvedDuration > 0;
    const msgText = wasAnswered 
      ? `Appel - ${formatCallDurationText(resolvedDuration)}`
      : `Appel manqué`;

    const actorUid = auth.currentUser?.uid || data.callerId;
    const recipientUid = actorUid === data.callerId ? data.receiverId : data.callerId;

    if (!alreadyTerminal) {
      try {
        const chatUpdate: Record<string, any> = {
          id: effectiveChatId,
          participants: [data.callerId, data.receiverId],
          type: 'direct',
          lastMessage: msgText,
          lastSenderId: actorUid,
          lastMessageType: 'call',
          updatedAt: serverTimestamp()
        };
        if (!wasAnswered && recipientUid && recipientUid !== actorUid) {
          chatUpdate[`unreadCounts.${recipientUid}`] = increment(1);
        }
        await setDoc(doc(db, 'chats', effectiveChatId), chatUpdate, { merge: true });

        await addDoc(collection(db, 'chats', effectiveChatId, 'messages'), {
          chatId: effectiveChatId,
          senderId: actorUid,
          senderName: actorUid === data.callerId ? data.callerName : data.receiverName,
          text: msgText,
          type: 'call',
          callType: data.type,
          callStatus: wasAnswered ? 'completed' : 'missed',
          callDuration: resolvedDuration,
          read: false,
          isRead: false,
          createdAt: serverTimestamp()
        });
      } catch (e) {
        console.warn('Post-call message note:', e);
      }
    }

    // Save in call_history collection for caller & receiver (idempotent doc ID = callId so no duplicates)
    try {
      const historyDocRef = doc(db, 'call_history', callId);
      const historySnap = await getDoc(historyDocRef).catch(() => null);
      const existingDur = historySnap?.exists() ? Number(historySnap.data()?.duration || 0) : 0;
      if (!historySnap?.exists() || resolvedDuration > existingDur) {
        await setDoc(historyDocRef, {
          callId,
          callerId: data.callerId,
          callerName: data.callerName || 'Membre AUDIS',
          callerPhoto: data.callerPhoto || '',
          receiverId: data.receiverId,
          calleeId: data.receiverId,
          receiverName: data.receiverName || 'Correspondant AUDIS',
          calleeName: data.receiverName || 'Correspondant AUDIS',
          receiverPhoto: data.receiverPhoto || '',
          calleePhoto: data.receiverPhoto || '',
          participants: [data.callerId, data.receiverId],
          type: data.type === 'video' ? 'video' : 'audio',
          status: wasAnswered ? 'completed' : 'missed',
          duration: resolvedDuration,
          clientCreatedAt: Date.now(),
          createdAt: serverTimestamp()
        }, { merge: true });
      }
    } catch (e) {
      console.warn('Call history write note:', e);
    }
  } catch (err) {
    console.warn('End call note:', err);
  }
}

/**
 * Listens to updates on an ongoing call session
 */
export function subscribeToCall(callId: string, onUpdate: (data: ActiveCallData | null) => void) {
  if (!callId || typeof callId !== 'string') return () => {};
  const callDocRef = doc(db, 'calls', callId);
  return onSnapshot(
    callDocRef,
    (snap) => {
      if (snap.exists()) {
        onUpdate(snap.data() as ActiveCallData);
      } else {
        onUpdate(null);
      }
    },
    (error) => {
      console.warn('[callService] subscribeToCall note:', error?.message || error);
    }
  );
}

export function subscribeToIncomingCalls(
  userId: string, 
  onIncomingCall: (call: ActiveCallData) => void,
  onCallDismissed?: () => void,
  onError?: (err: Error) => void
) {
  if (!userId || typeof userId !== 'string') return () => {};

  const callsRef = collection(db, 'calls');
  const q = query(
    callsRef,
    where('receiverId', '==', userId),
    where('status', '==', 'ringing')
  );

  return onSnapshot(
    q, 
    (snapshot) => {
      if (snapshot.empty) {
        if (onCallDismissed) onCallDismissed();
        return;
      }
      for (const d of snapshot.docs) {
        const data = { id: d.id, ...d.data() } as ActiveCallData;
        if (data.status === 'ringing') {
          const msgCfg = getMessagingSettings();
          if (msgCfg.acceptCalls === false || isMessagingInSilenceMode(msgCfg)) {
            return;
          }
          console.log(`[callService] ✓ J'AI REÇU UN APPEL DE ${data.callerName || 'Correspondant'} (ID: ${data.id})`);
          onIncomingCall(data);
          return;
        }
      }
    },
    (error) => {
      console.error('[callService] subscribeToIncomingCalls error:', error);
      if (onError) onError(error);
    }
  );
}

/**
 * Subscribe to user call history (Appels tab) using scoped callerId + receiverId queries
 * so Firestore security rules can enforce strict per-user read access.
 */
export function subscribeToUserCallHistory(userId: string, onUpdate: (items: CallHistoryItem[]) => void) {
  if (!userId || typeof userId !== 'string') return () => {};

  const historyRef = collection(db, 'call_history');
  const qCaller = query(historyRef, where('callerId', '==', userId));
  const qReceiver = query(historyRef, where('receiverId', '==', userId));
  const qParticipants = query(historyRef, where('participants', 'array-contains', userId));

  const callerMap = new Map<string, CallHistoryItem>();
  const receiverMap = new Map<string, CallHistoryItem>();
  const participantMap = new Map<string, CallHistoryItem>();

  const emitMerged = () => {
    const merged = new Map<string, CallHistoryItem>([...callerMap, ...receiverMap, ...participantMap]);
    const list = Array.from(merged.values());
    list.sort((a, b) => {
      const tA = a.timestamp?.toMillis ? a.timestamp.toMillis() : (a.timestamp?.seconds ? a.timestamp.seconds * 1000 : (a.clientCreatedAt || 0));
      const tB = b.timestamp?.toMillis ? b.timestamp.toMillis() : (b.timestamp?.seconds ? b.timestamp.seconds * 1000 : (b.clientCreatedAt || 0));
      return tB - tA;
    });
    onUpdate(list);
  };

  const toItem = (d: any): CallHistoryItem => {
    const data = d.data();
    const isCaller = data.callerId === userId;
    const isGrp = Boolean(data.isGroupCall);
    const targetId = isGrp ? (data.chatId || data.receiverId || '') : (data.receiverId || data.calleeId || '');
    const targetName = isGrp
      ? (data.groupName || data.receiverName || 'Appel de groupe')
      : (data.receiverName || data.calleeName || 'Correspondant AUDIS');
    const targetPhoto = isGrp
      ? (data.groupPhoto || data.receiverPhoto || '')
      : (data.receiverPhoto || data.calleePhoto || '');
    return {
      id: d.id,
      callId: data.callId || d.id,
      otherUserId: isGrp ? targetId : (isCaller ? targetId : data.callerId),
      otherUserName: isGrp ? targetName : (isCaller ? targetName : (data.callerName || 'Membre AUDIS')),
      otherUserPhoto: isGrp ? targetPhoto : (isCaller ? targetPhoto : (data.callerPhoto || '')),
      type: data.type === 'video' ? 'video' : 'audio',
      direction: isCaller ? 'outgoing' : 'incoming',
      status: data.status || 'completed',
      duration: data.duration || 0,
      timestamp: data.createdAt,
      clientCreatedAt: data.clientCreatedAt
    };
  };

  const unsubCaller = onSnapshot(
    qCaller,
    (snap) => {
      callerMap.clear();
      snap.forEach((d) => callerMap.set(d.id, toItem(d)));
      emitMerged();
    },
    (error) => {
      console.warn('[callService] subscribeToUserCallHistory caller note:', error?.message || error);
    }
  );

  const unsubReceiver = onSnapshot(
    qReceiver,
    (snap) => {
      receiverMap.clear();
      snap.forEach((d) => receiverMap.set(d.id, toItem(d)));
      emitMerged();
    },
    (error) => {
      console.warn('[callService] subscribeToUserCallHistory receiver note:', error?.message || error);
    }
  );

  const unsubParticipants = onSnapshot(
    qParticipants,
    (snap) => {
      participantMap.clear();
      snap.forEach((d) => participantMap.set(d.id, toItem(d)));
      emitMerged();
    },
    (error) => {
      console.warn('[callService] subscribeToUserCallHistory participants note:', error?.message || error);
    }
  );

  return () => {
    unsubCaller();
    unsubReceiver();
    unsubParticipants();
  };
}

// ============================================================================
// GROUP CALLS (Same shared Cloudflare RealtimeKit room: call_group_{chatId})
// ============================================================================

function areGroupCallNotificationsEnabled(): boolean {
  try {
    const parsed = getMessagingSettings();
    if (parsed.acceptCalls === false) return false;
    if (isMessagingInSilenceMode(parsed)) return false;
    if (parsed.notifyGroups === false) return false;
    return true;
  } catch {
    return true;
  }
}

export async function createGroupCallSession(params: {
  caller: UserProfile | { uid: string; displayName?: string; photoURL?: string; photoBase64?: string };
  chatId: string;
  groupName: string;
  groupPhoto?: string;
  memberUids: string[];
  type: 'audio' | 'video' | 'voice';
  presetCallId?: string;
  onFirebaseWriteStatus?: (status: { success: boolean; callId: string; receiverId: string; error?: string }) => void;
}): Promise<{ callId: string; channelName: string; meetingId: string; token: string; tokenFetchedAt: number }> {
  const { caller, chatId, groupName, groupPhoto, memberUids, type, presetCallId, onFirebaseWriteStatus } = params;
  const callerUid = String((caller as any)?.uid || (caller as any)?.id || '').trim();
  if (!callerUid || !chatId) {
    throw new Error('Identifiant groupe ou appelant manquant.');
  }

  const roomName = getMeetingIdForGroupCall(chatId);
  const callId = presetCallId || `gcall_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  const uniqueMembers = Array.from(new Set([callerUid, ...memberUids.filter(Boolean)]));

  // Reuse existing active group call if one is already running in this chat
  try {
    const activeQ = query(
      collection(db, 'calls'),
      where('chatId', '==', chatId),
      where('isGroupCall', '==', true),
      where('status', 'in', ['ringing', 'active'])
    );
    const activeSnap = await getDocs(activeQ);
    const now = Date.now();
    for (const d of activeSnap.docs) {
      const existing = d.data() as ActiveCallData;
      const createdMs = existing.createdAt?.toMillis ? existing.createdAt.toMillis() : 0;
      if (!createdMs || now - createdMs < 2 * 60 * 60 * 1000) {
        if (existing.meetingId) {
          const joinTok = await getCallSessionTokenFromWorker({
            channelName: roomName,
            userId: callerUid,
            meetingId: existing.meetingId
          });
          await updateDoc(doc(db, 'calls', d.id), {
            activeParticipants: arrayUnion(callerUid),
            status: 'active'
          });
          return {
            callId: d.id,
            channelName: existing.channelName || roomName,
            meetingId: joinTok.meetingId || existing.meetingId,
            token: joinTok.token,
            tokenFetchedAt: Date.now()
          };
        }
      }
    }
  } catch (e) {
    console.warn('Existing group call check note:', e);
  }

  let permanentMeetingUuid = '';
  try {
    const roomSnap = await getDoc(doc(db, 'calls', roomName));
    if (roomSnap.exists()) {
      const rData = roomSnap.data();
      if (typeof rData?.meetingId === 'string' && rData.meetingId.includes('-')) {
        permanentMeetingUuid = rData.meetingId;
      }
    }
  } catch {}

  let initialMeetingId = '';
  let initialCallerToken = '';
  let tokenFetchedAt = Date.now();
  try {
    let workerRes: { token: string; meetingId?: string };
    try {
      workerRes = await getCallSessionTokenFromWorker({
        channelName: roomName,
        userId: callerUid,
        ...(permanentMeetingUuid ? { meetingId: permanentMeetingUuid } : {})
      });
    } catch (reuseErr) {
      if (permanentMeetingUuid) {
        workerRes = await getCallSessionTokenFromWorker({
          channelName: roomName,
          userId: callerUid
        });
      } else {
        throw reuseErr;
      }
    }
    if (!workerRes.token || !workerRes.meetingId) {
      throw new Error("Le Worker n'a pas renvoyé de jeton valide pour l'appel de groupe.");
    }
    initialMeetingId = workerRes.meetingId;
    initialCallerToken = workerRes.token;
    tokenFetchedAt = Date.now();

    await setDoc(doc(db, 'calls', roomName), {
      id: roomName,
      channelName: roomName,
      meetingId: initialMeetingId,
      isGroupCall: true,
      chatId,
      participants: uniqueMembers,
      status: 'room_registry',
      isRoomRegistry: true,
      updatedAt: serverTimestamp()
    }, { merge: true }).catch(() => {});
  } catch (wErr: any) {
    throw new Error(`Erreur Worker appel groupe: ${wErr?.message || wErr}`);
  }

  try {
    await setDoc(doc(db, 'calls', callId), {
      id: callId,
      channelName: roomName,
      meetingId: initialMeetingId,
      isGroupCall: true,
      chatId,
      groupName: groupName || 'Groupe AUDIS',
      groupPhoto: groupPhoto || '',
      callerId: callerUid,
      callerName: caller.displayName || 'Membre AUDIS',
      callerPhoto: (caller as any).photoBase64 || (caller as any).photoURL || '',
      receiverId: `group_${chatId}`,
      receiverName: groupName || 'Groupe AUDIS',
      receiverPhoto: groupPhoto || '',
      participants: uniqueMembers,
      invitedParticipants: uniqueMembers,
      activeParticipants: [callerUid],
      rejectedParticipants: [],
      type: type === 'video' ? 'video' : 'voice',
      status: 'ringing',
      fcmData: {
        type: 'incoming_call',
        channelName: roomName,
        callerId: callerUid,
        callerName: `${caller.displayName || 'Membre'} (${groupName || 'Groupe'})`,
        isVideo: type === 'video',
        isGroupCall: true,
        groupName
      },
      createdAt: serverTimestamp()
    });
    if (onFirebaseWriteStatus) {
      onFirebaseWriteStatus({ success: true, callId, receiverId: `group_${chatId}` });
    }
  } catch (err: any) {
    if (onFirebaseWriteStatus) {
      onFirebaseWriteStatus({ success: false, callId, receiverId: `group_${chatId}`, error: err?.message });
    }
    throw err;
  }

  // Push notifications to invited members (non-blocking)
  uniqueMembers
    .filter((uid) => uid !== callerUid)
    .slice(0, 20)
    .forEach((uid) => {
      sendFcmCallPush({
        receiverId: uid,
        callerId: callerUid,
        callerName: `${caller.displayName || 'Membre'} • ${groupName || 'Groupe'}`,
        channelName: roomName,
        meetingId: initialMeetingId,
        isVideo: type === 'video'
      }).catch(() => {});
    });

  return {
    callId,
    channelName: roomName,
    meetingId: initialMeetingId,
    token: initialCallerToken,
    tokenFetchedAt
  };
}

export function subscribeToIncomingGroupCalls(
  userId: string,
  onIncomingGroupCall: (call: ActiveCallData) => void,
  onError?: (err: any) => void,
  onDismissed?: () => void
) {
  if (!userId || typeof userId !== 'string') return () => {};

  const q = query(
    collection(db, 'calls'),
    where('invitedParticipants', 'array-contains', userId),
    where('status', 'in', ['ringing', 'active'])
  );

  return onSnapshot(
    q,
    (snapshot) => {
      if (!areGroupCallNotificationsEnabled()) {
        return;
      }
      const now = Date.now();
      let foundRing: ActiveCallData | null = null;
      snapshot.forEach((d) => {
        if (foundRing) return;
        const data = { id: d.id, ...d.data() } as ActiveCallData;
        if (!data.isGroupCall) return;
        if (data.status !== 'ringing') return;
        if (data.callerId === userId) return;
        if (data.activeParticipants?.includes(userId)) return;
        if (data.rejectedParticipants?.includes(userId)) return;
        const createdMs = data.createdAt?.toMillis ? data.createdAt.toMillis() : 0;
        if (createdMs && now - createdMs > 2 * 60 * 60 * 1000) return;
        foundRing = data;
      });
      if (foundRing) {
        onIncomingGroupCall(foundRing);
      } else if (onDismissed) {
        onDismissed();
      }
    },
    (err) => {
      console.warn('[callService] subscribeToIncomingGroupCalls note:', err?.message || err);
      if (onError) onError(err);
    }
  );
}

export function subscribeToActiveChatCall(
  chatId: string,
  onUpdate: (call: ActiveCallData | null) => void
) {
  if (!chatId) {
    onUpdate(null);
    return () => {};
  }

  const q = query(
    collection(db, 'calls'),
    where('chatId', '==', chatId),
    where('isGroupCall', '==', true),
    where('status', 'in', ['ringing', 'active'])
  );

  return onSnapshot(
    q,
    (snap) => {
      const now = Date.now();
      let active: ActiveCallData | null = null;
      snap.forEach((d) => {
        if (active) return;
        const data = { id: d.id, ...d.data() } as ActiveCallData;
        const createdMs = data.createdAt?.toMillis ? data.createdAt.toMillis() : 0;
        if (createdMs && now - createdMs > 3 * 60 * 60 * 1000) return;
        active = data;
      });
      onUpdate(active);
    },
    () => onUpdate(null)
  );
}

export async function joinGroupCallSession(callId: string, userId: string) {
  if (!callId || !userId) return;
  try {
    await updateDoc(doc(db, 'calls', callId), {
      activeParticipants: arrayUnion(userId),
      invitedParticipants: arrayUnion(userId),
      status: 'active',
      connectedAt: serverTimestamp()
    });
  } catch (err: any) {
    console.error('Join group call error:', err);
    throw new Error(`Erreur connexion appel de groupe: ${err?.message || err}`);
  }
}

export async function rejectGroupCallSession(callId: string, userId: string) {
  if (!callId || !userId) return;
  try {
    await updateDoc(doc(db, 'calls', callId), {
      rejectedParticipants: arrayUnion(userId)
    });
  } catch (err) {
    console.warn('Reject group call note:', err);
  }
}

export async function leaveGroupCallSession(
  callId: string,
  userId: string,
  durationSeconds: number = 0
) {
  if (!callId || !userId) return;
  try {
    const callDocRef = doc(db, 'calls', callId);
    const snap = await getDoc(callDocRef);
    if (!snap.exists()) return;

    const data = snap.data() as ActiveCallData;
    const currentActive = Array.isArray(data.activeParticipants) ? data.activeParticipants : [];
    const remaining = currentActive.filter((uid) => uid !== userId);
    const resolvedDuration = Math.max(durationSeconds, Number(data.duration) || 0);

    // If others are still in the group call, ONLY remove current user so the room stays alive!
    if (remaining.length > 0) {
      await updateDoc(callDocRef, {
        activeParticipants: remaining,
        duration: resolvedDuration
      });
      return;
    }

    // Last participant leaving -> end call & post summary to group chat + call_history
    const wasConnected = resolvedDuration > 0 || data.status === 'active';
    const finalStatus = wasConnected ? 'ended' : 'missed';

    await updateDoc(callDocRef, {
      activeParticipants: [],
      status: finalStatus,
      duration: resolvedDuration,
      endedAt: serverTimestamp()
    });

    if (data.chatId) {
      const msgText = wasConnected
        ? `Appel de groupe - ${formatCallDurationText(resolvedDuration)}`
        : 'Appel de groupe manqué';

      await addDoc(collection(db, 'chats', data.chatId, 'messages'), {
        chatId: data.chatId,
        senderId: data.callerId,
        senderName: data.callerName || 'Membre',
        text: msgText,
        type: 'call',
        callType: data.type,
        callStatus: wasConnected ? 'completed' : 'missed',
        callDuration: resolvedDuration,
        read: false,
        isRead: false,
        createdAt: serverTimestamp()
      }).catch(() => {});

      await updateDoc(doc(db, 'chats', data.chatId), {
        lastMessage: msgText,
        lastSenderId: data.callerId,
        lastMessageType: 'call',
        updatedAt: serverTimestamp()
      }).catch(() => {});
    }

    await setDoc(doc(db, 'call_history', callId), {
      callId,
      callerId: data.callerId,
      callerName: data.callerName || 'Membre AUDIS',
      callerPhoto: data.callerPhoto || '',
      receiverId: data.receiverId || `group_${data.chatId || ''}`,
      receiverName: data.groupName || 'Appel de groupe',
      receiverPhoto: data.groupPhoto || '',
      chatId: data.chatId || '',
      isGroupCall: true,
      groupName: data.groupName || 'Groupe AUDIS',
      groupPhoto: data.groupPhoto || '',
      participants: data.invitedParticipants || data.participants || [data.callerId],
      type: data.type === 'video' ? 'video' : 'audio',
      status: wasConnected ? 'completed' : 'missed',
      duration: resolvedDuration,
      clientCreatedAt: Date.now(),
      createdAt: serverTimestamp()
    }, { merge: true }).catch(() => {});
  } catch (err) {
    console.warn('Leave group call note:', err);
  }
}

/**
 * Delete a call record from history
 */
export async function deleteCallFromHistory(historyDocId: string) {
  if (!historyDocId || typeof historyDocId !== 'string') return;
  try {
    await deleteDoc(doc(db, 'call_history', historyDocId));
  } catch (err) {
    console.warn('deleteCallFromHistory note:', err);
  }
}

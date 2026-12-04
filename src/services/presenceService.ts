/**
 * Real-Time Presence & Online Status Service for AUDIS
 * Tracks actual user activity, connection state, and provides formatted "En ligne" / "En ligne il y a X min" / "Vu à..." labels.
 */

import { auth, db, doc, updateDoc, serverTimestamp } from '../firebase/firebase';
import { checkRealInternetConnection } from '../utils/network';

let presenceInterval: any = null;

/**
 * Initializes presence tracking for the logged-in user
 */
export function initUserPresence(userId: string) {
  if (!userId || typeof userId !== 'string' || typeof window === 'undefined') return () => {};

  const userDocRef = doc(db, 'users', userId);

  const setOnline = async (online: boolean) => {
    if (!auth.currentUser || auth.currentUser.uid !== userId) return;
    if (online) {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        try {
          await updateDoc(userDocRef, { isOnline: false, lastSeen: serverTimestamp() });
        } catch {}
        return;
      }
      const reallyOnline = await checkRealInternetConnection(2500, true).catch(() => false);
      if (!reallyOnline) {
        try {
          await updateDoc(userDocRef, { isOnline: false, lastSeen: serverTimestamp() });
        } catch {}
        return;
      }
    }
    try {
      await updateDoc(userDocRef, {
        isOnline: online,
        lastSeen: serverTimestamp()
      });
    } catch {
      // Quiet fail if offline or transient error
    }
  };

  // Immediate mark online only if visible AND genuinely online
  if (document.visibilityState === 'visible' && navigator.onLine !== false) {
    void setOnline(true);
  }

  // Heartbeat every 25s while window is visible & connected
  if (presenceInterval) clearInterval(presenceInterval);
  presenceInterval = setInterval(() => {
    if (document.visibilityState === 'visible' && navigator.onLine !== false) {
      void setOnline(true);
    }
  }, 25000);

  const handleVisibilityChange = () => {
    if (document.visibilityState === 'visible' && navigator.onLine !== false) {
      void setOnline(true);
    } else {
      void setOnline(false);
    }
  };

  const handleOnline = () => {
    if (document.visibilityState === 'visible') {
      void setOnline(true);
    }
  };

  const handleOffline = () => {
    void setOnline(false);
  };

  const handleNetworkStatusEvent = (ev: Event) => {
    const detail = (ev as CustomEvent<{ online?: boolean }>).detail;
    if (detail?.online === false) {
      void setOnline(false);
    } else if (detail?.online === true && document.visibilityState === 'visible') {
      void setOnline(true);
    }
  };

  const handleUnload = () => {
    void setOnline(false);
  };

  window.addEventListener('visibilitychange', handleVisibilityChange);
  window.addEventListener('online', handleOnline);
  window.addEventListener('offline', handleOffline);
  window.addEventListener('audis-network-status', handleNetworkStatusEvent as EventListener);
  window.addEventListener('pagehide', handleUnload);
  window.addEventListener('beforeunload', handleUnload);

  return () => {
    if (presenceInterval) clearInterval(presenceInterval);
    window.removeEventListener('visibilitychange', handleVisibilityChange);
    window.removeEventListener('online', handleOnline);
    window.removeEventListener('offline', handleOffline);
    window.removeEventListener('audis-network-status', handleNetworkStatusEvent as EventListener);
    window.removeEventListener('pagehide', handleUnload);
    window.removeEventListener('beforeunload', handleUnload);
    void setOnline(false);
  };
}

/**
 * Computes human-friendly real-time presence text:
 * - "En ligne" when truly active in the last 90s
 * - "En ligne il y a X min" when seen within the last 59 minutes
 * - "Vu aujourd'hui à HH:mm" / "Vu hier à HH:mm" / "Vu le DD/MM à HH:mm"
 */
export function formatPresenceStatus(isOnline?: boolean, lastSeen?: any): {
  text: string;
  isOnline: boolean;
} {
  if (!lastSeen && !isOnline) {
    return { text: 'Hors ligne', isOnline: false };
  }

  let lastSeenMs = 0;
  if (lastSeen?.toMillis) {
    lastSeenMs = lastSeen.toMillis();
  } else if (lastSeen?.seconds) {
    lastSeenMs = lastSeen.seconds * 1000;
  } else if (typeof lastSeen === 'number') {
    lastSeenMs = lastSeen;
  } else if (lastSeen) {
    const parsed = new Date(lastSeen).getTime();
    lastSeenMs = Number.isFinite(parsed) ? parsed : 0;
  }

  const now = Date.now();
  const diffMs = Math.max(0, now - lastSeenMs);

  // Truly online: flagged online AND heartbeat received within the last 90 seconds
  if (isOnline && (lastSeenMs === 0 || diffMs <= 90 * 1000)) {
    return { text: 'En ligne', isOnline: true };
  }

  if (!lastSeenMs) {
    return { text: 'Hors ligne', isOnline: false };
  }

  const diffMins = Math.floor(diffMs / 60000);
  if (diffMins < 1) {
    return { text: "En ligne à l'instant", isOnline: false };
  }
  if (diffMins < 60) {
    return { text: `En ligne il y a ${diffMins} min`, isOnline: false };
  }

  const lastDate = new Date(lastSeenMs);
  const nowDate = new Date(now);
  const hours = String(lastDate.getHours()).padStart(2, '0');
  const minutes = String(lastDate.getMinutes()).padStart(2, '0');
  const timeStr = `${hours}:${minutes}`;

  const isSameDay =
    lastDate.getDate() === nowDate.getDate() &&
    lastDate.getMonth() === nowDate.getMonth() &&
    lastDate.getFullYear() === nowDate.getFullYear();

  if (isSameDay) {
    return { text: `Vu aujourd'hui à ${timeStr}`, isOnline: false };
  }

  const yesterday = new Date(now - 24 * 60 * 60 * 1000);
  const isYesterday =
    lastDate.getDate() === yesterday.getDate() &&
    lastDate.getMonth() === yesterday.getMonth() &&
    lastDate.getFullYear() === yesterday.getFullYear();

  if (isYesterday) {
    return { text: `Vu hier à ${timeStr}`, isOnline: false };
  }

  const day = String(lastDate.getDate()).padStart(2, '0');
  const month = String(lastDate.getMonth() + 1).padStart(2, '0');
  return { text: `Vu le ${day}/${month} à ${timeStr}`, isOnline: false };
}

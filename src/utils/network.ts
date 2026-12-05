import { useState, useEffect, useCallback } from 'react';
import { MEDIA_WORKER_URL } from '../services/r2StorageService';

export const OFFLINE_ERROR_MESSAGE =
  'Pas de connexion internet. Vérifie ta connexion et réessaie.';

export type ConnectionQuality = 'online' | 'slow' | 'offline';

const NETWORK_STATUS_EVENT = 'audis-network-status';
const SLOW_LATENCY_MS = 1800;
const REQUIRED_CONSECUTIVE_FAILURES = 2;

let inflightCheck: Promise<boolean> | null = null;
let lastCheckTimestamp = 0;
let lastCheckResult = typeof navigator !== 'undefined' ? navigator.onLine !== false : true;
let lastQuality: ConnectionQuality = lastCheckResult ? 'online' : 'offline';
let consecutiveFailures = 0;

function isBrowserReportingSlowConnection(): boolean {
  try {
    const conn = (navigator as any)?.connection || (navigator as any)?.mozConnection || (navigator as any)?.webkitConnection;
    if (!conn) return false;
    const eff = String(conn.effectiveType || '').toLowerCase();
    if (eff === 'slow-2g' || eff === '2g') return true;
    if (typeof conn.rtt === 'number' && conn.rtt >= 1400) return true;
    if (typeof conn.downlink === 'number' && conn.downlink > 0 && conn.downlink < 0.35) return true;
  } catch {}
  return false;
}

export function emitNetworkStatus(online: boolean, quality?: ConnectionQuality): void {
  const resolvedQuality: ConnectionQuality = quality ?? (online ? (isBrowserReportingSlowConnection() ? 'slow' : 'online') : 'offline');
  lastCheckResult = online;
  lastQuality = resolvedQuality;
  lastCheckTimestamp = Date.now();
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(NETWORK_STATUS_EVENT, {
        detail: { online, slow: resolvedQuality === 'slow', quality: resolvedQuality }
      })
    );
  }
}

export function isLikelyNetworkError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return true;
  }
  const msg = String((err as any)?.message || err || '').toLowerCase();
  const code = String((err as any)?.code || '').toLowerCase();
  const name = String((err as any)?.name || '').toLowerCase();

  return (
    name === 'aborterror' ||
    code === 'unavailable' ||
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('network request failed') ||
    msg.includes('load failed') ||
    msg.includes('err_internet_disconnected') ||
    msg.includes('err_network_changed') ||
    msg.includes('err_name_not_resolved') ||
    msg.includes('offline') ||
    msg.includes('client is offline') ||
    msg.includes('timeout') ||
    msg.includes('network')
  );
}

async function probeUrl(url: string, timeoutMs: number): Promise<number> {
  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    await fetch(url, {
      method: 'GET',
      mode: 'no-cors',
      cache: 'no-store',
      signal: controller.signal
    });
    return Date.now() - started;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Verifies real internet connectivity distinguishing 3 states:
 * - 'online': fast / normal internet
 * - 'slow': internet connected but weak/slow (high latency, 2G, or single transient timeout) -> stays isOnline = true!
 * - 'offline': truly disconnected (navigator.onLine === false OR 2 consecutive total probe failures)
 */
export async function checkRealInternetConnection(
  timeoutMs = 6000,
  forceFresh = false
): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    consecutiveFailures = REQUIRED_CONSECUTIVE_FAILURES;
    emitNetworkStatus(false, 'offline');
    return false;
  }

  const effectiveTimeout = Math.max(timeoutMs, 5000);
  const now = Date.now();
  if (!forceFresh && now - lastCheckTimestamp < 2500) {
    return lastCheckResult;
  }

  if (inflightCheck) {
    return inflightCheck;
  }

  inflightCheck = (async () => {
    try {
      const ts = Date.now();
      const latencyMs = await Promise.any([
        probeUrl(`${MEDIA_WORKER_URL}/?ping=${ts}`, effectiveTimeout),
        probeUrl(`https://www.gstatic.com/generate_204?t=${ts}`, effectiveTimeout)
      ]);
      consecutiveFailures = 0;
      const slow = latencyMs >= SLOW_LATENCY_MS || isBrowserReportingSlowConnection();
      emitNetworkStatus(true, slow ? 'slow' : 'online');
      return true;
    } catch {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        consecutiveFailures = REQUIRED_CONSECUTIVE_FAILURES;
        emitNetworkStatus(false, 'offline');
        return false;
      }
      consecutiveFailures += 1;
      if (consecutiveFailures >= REQUIRED_CONSECUTIVE_FAILURES) {
        emitNetworkStatus(false, 'offline');
        return false;
      }
      // Single probe timeout while OS still reports online -> treat as weak/slow, NOT disconnected!
      emitNetworkStatus(true, 'slow');
      return true;
    } finally {
      inflightCheck = null;
    }
  })();

  return inflightCheck;
}

export function useNetworkStatus(): {
  isOnline: boolean;
  isSlow: boolean;
  connectionQuality: ConnectionQuality;
  checking: boolean;
  recheck: () => Promise<boolean>;
} {
  const [connectionQuality, setConnectionQuality] = useState<ConnectionQuality>(() => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return 'offline';
    }
    return lastQuality;
  });
  const [checking, setChecking] = useState<boolean>(false);

  const recheck = useCallback(async () => {
    setChecking(true);
    try {
      const ok = await checkRealInternetConnection(6000, true);
      setConnectionQuality(ok ? lastQuality : 'offline');
      return ok;
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    // Non-intrusive initial check
    void recheck();

    const handleOffline = () => {
      consecutiveFailures = REQUIRED_CONSECUTIVE_FAILURES;
      emitNetworkStatus(false, 'offline');
      setConnectionQuality('offline');
    };

    const handleOnline = () => {
      consecutiveFailures = 0;
      void recheck();
    };

    const handleFocusOrVisibility = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      void checkRealInternetConnection(6000, false);
    };

    const handleStatusEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<{ online?: boolean; quality?: ConnectionQuality }>).detail;
      if (detail?.quality) {
        setConnectionQuality(detail.quality);
      } else if (typeof detail?.online === 'boolean') {
        setConnectionQuality(detail.online ? 'online' : 'offline');
      }
    };

    const conn = (navigator as any)?.connection;
    const handleConnChange = () => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        handleOffline();
        return;
      }
      if (isBrowserReportingSlowConnection() && lastCheckResult) {
        emitNetworkStatus(true, 'slow');
      } else {
        void checkRealInternetConnection(6000, true);
      }
    };

    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    window.addEventListener('focus', handleFocusOrVisibility);
    document.addEventListener('visibilitychange', handleFocusOrVisibility);
    window.addEventListener(NETWORK_STATUS_EVENT, handleStatusEvent as EventListener);
    try {
      conn?.addEventListener?.('change', handleConnChange);
    } catch {}

    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('focus', handleFocusOrVisibility);
      document.removeEventListener('visibilitychange', handleFocusOrVisibility);
      window.removeEventListener(NETWORK_STATUS_EVENT, handleStatusEvent as EventListener);
      try {
        conn?.removeEventListener?.('change', handleConnChange);
      } catch {}
    };
  }, [recheck]);

  // While offline or slow, quietly poll so banner/pill auto-dismisses as soon as connection stabilizes
  useEffect(() => {
    if (connectionQuality === 'online') return;
    const delayMs = connectionQuality === 'offline' ? 5000 : 12000;
    const interval = setInterval(() => {
      void checkRealInternetConnection(6000, true);
    }, delayMs);
    return () => clearInterval(interval);
  }, [connectionQuality]);

  return {
    isOnline: connectionQuality !== 'offline',
    isSlow: connectionQuality === 'slow',
    connectionQuality,
    checking,
    recheck
  };
}

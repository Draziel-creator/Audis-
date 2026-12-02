import { useState, useEffect, useCallback } from 'react';
import { MEDIA_WORKER_URL } from '../services/r2StorageService';

export const OFFLINE_ERROR_MESSAGE =
  'Pas de connexion internet. Vérifie ta connexion et réessaie.';

const NETWORK_STATUS_EVENT = 'audis-network-status';

let inflightCheck: Promise<boolean> | null = null;
let lastCheckTimestamp = 0;
let lastCheckResult = typeof navigator !== 'undefined' ? navigator.onLine !== false : true;

export function emitNetworkStatus(online: boolean): void {
  lastCheckResult = online;
  lastCheckTimestamp = Date.now();
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(NETWORK_STATUS_EVENT, { detail: { online } }));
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

async function probeUrl(url: string, timeoutMs: number): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    await fetch(url, {
      method: 'GET',
      mode: 'no-cors',
      cache: 'no-store',
      signal: controller.signal
    });
    return true;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Verifies real internet connectivity using navigator.onLine plus lightweight active probes.
 * Never relies solely on navigator.onLine (which can report true behind captive/disconnected Wi-Fi).
 */
export async function checkRealInternetConnection(
  timeoutMs = 3500,
  forceFresh = false
): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    emitNetworkStatus(false);
    return false;
  }

  const now = Date.now();
  if (!forceFresh && now - lastCheckTimestamp < 1200) {
    return lastCheckResult;
  }

  if (inflightCheck) {
    return inflightCheck;
  }

  inflightCheck = (async () => {
    try {
      const ts = Date.now();
      await Promise.any([
        probeUrl(`${MEDIA_WORKER_URL}/?ping=${ts}`, timeoutMs),
        probeUrl(`https://www.gstatic.com/generate_204?t=${ts}`, timeoutMs)
      ]);
      emitNetworkStatus(true);
      return true;
    } catch {
      emitNetworkStatus(false);
      return false;
    } finally {
      inflightCheck = null;
    }
  })();

  return inflightCheck;
}

export function useNetworkStatus(): {
  isOnline: boolean;
  checking: boolean;
  recheck: () => Promise<boolean>;
} {
  const [isOnline, setIsOnline] = useState<boolean>(() => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return false;
    }
    return lastCheckResult;
  });
  const [checking, setChecking] = useState<boolean>(false);

  const recheck = useCallback(async () => {
    setChecking(true);
    try {
      const ok = await checkRealInternetConnection(3500, true);
      setIsOnline(ok);
      return ok;
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    recheck();

    const handleOffline = () => {
      emitNetworkStatus(false);
      setIsOnline(false);
    };

    const handleOnline = () => {
      recheck();
    };

    const handleFocusOrVisibility = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      recheck();
    };

    const handleStatusEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<{ online?: boolean }>).detail;
      if (typeof detail?.online === 'boolean') {
        setIsOnline(detail.online);
      }
    };

    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    window.addEventListener('focus', handleFocusOrVisibility);
    document.addEventListener('visibilitychange', handleFocusOrVisibility);
    window.addEventListener(NETWORK_STATUS_EVENT, handleStatusEvent as EventListener);

    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('focus', handleFocusOrVisibility);
      document.removeEventListener('visibilitychange', handleFocusOrVisibility);
      window.removeEventListener(NETWORK_STATUS_EVENT, handleStatusEvent as EventListener);
    };
  }, [recheck]);

  // While offline, quietly poll every 5s so the alert banner auto-dismisses as soon as internet returns
  useEffect(() => {
    if (isOnline) return;
    const interval = setInterval(() => {
      checkRealInternetConnection(3000, true).then((ok) => {
        if (ok) setIsOnline(true);
      });
    }, 5000);
    return () => clearInterval(interval);
  }, [isOnline]);

  return { isOnline, checking, recheck };
}

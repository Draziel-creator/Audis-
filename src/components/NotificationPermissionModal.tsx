import React, { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Bell, CheckCircle, X, Settings } from 'lucide-react';
import {
  getNotificationPermissionStatus,
  requestNotificationPermissionDetailed,
  openNativeNotificationSettings,
  shouldPromptNotificationToday,
  markNotificationPromptedToday,
  clearNotificationDailyPromptLock
} from '../services/notificationService';
import { getOrCreateDeviceFcmToken } from '../services/fcmService';
import { auth } from '../firebase/firebase';

/**
 * Notification-ONLY permission prompt (NEVER asks for camera or microphone).
 * - Appears on first open on both Web and Android APK.
 * - If declined or dismissed, automatically re-prompts once every calendar day
 *   whenever the user opens the app, until notifications are granted.
 * - On Android 13+, if the OS blocks further popups after 2 refusals, opens
 *   the native AUDIS Notification Settings screen in one tap.
 */
export const NotificationPermissionModal: React.FC = () => {
  const [show, setShow] = useState(false);
  const [isNative, setIsNative] = useState(false);
  const [permanentlyDenied, setPermanentlyDenied] = useState(false);
  const [webBlockedHint, setWebBlockedHint] = useState(false);
  const [requesting, setRequesting] = useState(false);
  const [grantedToast, setGrantedToast] = useState(false);

  const syncTokenNow = useCallback(() => {
    const uid = auth.currentUser?.uid;
    if (uid) {
      void getOrCreateDeviceFcmToken(uid);
    }
  }, []);

  const evaluateAndMaybePrompt = useCallback(async (fromResume = false) => {
    // Only check environments capable of notifications (native APK or browser Notification API)
    const cap = typeof window !== 'undefined' ? (window as any).Capacitor : null;
    const isNativeApp = Boolean(cap?.isNativePlatform?.());
    if (!isNativeApp && (typeof window === 'undefined' || !('Notification' in window))) {
      return;
    }

    const check = await getNotificationPermissionStatus();
    setIsNative(check.isNative);
    setPermanentlyDenied(check.permanentlyDenied);

    if (check.status === 'granted') {
      clearNotificationDailyPromptLock();
      syncTokenNow();
      setShow((wasOpen) => {
        if (wasOpen && fromResume) {
          setGrantedToast(true);
          setTimeout(() => setGrantedToast(false), 3000);
        }
        return false;
      });
      return;
    }

    // Re-prompt automatically on first open and every new calendar day until accepted
    if (shouldPromptNotificationToday()) {
      setShow(true);
    }
  }, [syncTokenNow]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void evaluateAndMaybePrompt(false);
    }, 1200);

    const handleResume = () => {
      if (document.visibilityState === 'visible') {
        void evaluateAndMaybePrompt(true);
      }
    };

    document.addEventListener('visibilitychange', handleResume);
    window.addEventListener('focus', handleResume);

    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', handleResume);
      window.removeEventListener('focus', handleResume);
    };
  }, [evaluateAndMaybePrompt]);

  const handleAccept = async () => {
    if (requesting) return;
    setRequesting(true);
    try {
      if (isNative && permanentlyDenied) {
        markNotificationPromptedToday();
        await openNativeNotificationSettings();
        return;
      }

      const res = await requestNotificationPermissionDetailed();
      if (res.granted) {
        setShow(false);
        setWebBlockedHint(false);
        setGrantedToast(true);
        setTimeout(() => setGrantedToast(false), 3000);
        syncTokenNow();
        return;
      }

      if (res.permanentlyDenied) {
        setPermanentlyDenied(true);
        if (isNative) {
          // Keep modal open with 1-tap button to system notification settings
          return;
        } else {
          // Browser blocked notifications permanently — show brief guidance
          setWebBlockedHint(true);
          return;
        }
      }

      // Refused this time: remember today so we ask again tomorrow automatically
      markNotificationPromptedToday();
      setShow(false);
    } finally {
      setRequesting(false);
    }
  };

  const handleDismiss = () => {
    markNotificationPromptedToday();
    setShow(false);
    setWebBlockedHint(false);
  };

  return (
    <>
      <AnimatePresence>
        {show && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center px-4 pb-4 bg-black/70 backdrop-blur-sm"
            style={{ paddingTop: 'max(var(--safe-top, 0px), 16px)' }}
          >
            <motion.div
              initial={{ scale: 0.92, opacity: 0, y: 18 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.92, opacity: 0, y: 18 }}
              className="w-full max-w-sm rounded-3xl bg-zinc-900 border border-zinc-700/80 p-5 shadow-2xl relative space-y-4 text-center overflow-hidden"
            >
              <div className="absolute -top-12 -right-12 w-32 h-32 bg-blue-500/20 rounded-full blur-2xl pointer-events-none" />

              <button
                type="button"
                onClick={handleDismiss}
                className="absolute top-3.5 right-3.5 p-1.5 rounded-full text-zinc-400 hover:text-white transition-colors cursor-pointer"
                aria-label="Fermer"
              >
                <X size={16} />
              </button>

              <div className="w-14 h-14 rounded-2xl bg-blue-600 flex items-center justify-center text-white mx-auto shadow-lg shadow-blue-600/30">
                <Bell size={26} />
              </div>

              <div className="space-y-1.5">
                <h3 className="text-base font-extrabold text-white tracking-tight">
                  Activer les notifications AUDIS
                </h3>
                <p className="text-xs text-zinc-300 leading-relaxed">
                  Reçois instantanément tes messages, appels, commandes et alertes de boost, même quand l&apos;application est fermée.
                </p>
                {isNative && permanentlyDenied && (
                  <p className="text-[11px] text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-xl px-3 py-2 leading-snug">
                    Les notifications sont désactivées dans les réglages Android. Ouvre les paramètres pour les réactiver en un clic.
                  </p>
                )}
                {!isNative && webBlockedHint && (
                  <p className="text-[11px] text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-xl px-3 py-2 leading-snug">
                    Autorise les notifications via l&apos;icône cadenas de la barre d&apos;adresse de ton navigateur.
                  </p>
                )}
              </div>

              <div className="space-y-2 pt-1">
                <button
                  type="button"
                  disabled={requesting}
                  onClick={handleAccept}
                  className="w-full py-3 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 active:scale-[0.98] disabled:opacity-60 text-white font-bold text-xs shadow-lg shadow-blue-600/30 transition-all cursor-pointer flex items-center justify-center gap-2"
                >
                  {isNative && permanentlyDenied ? (
                    <>
                      <Settings size={14} />
                      <span>Ouvrir les paramètres</span>
                    </>
                  ) : (
                    <>
                      <Bell size={14} />
                      <span>{requesting ? 'Activation...' : 'Autoriser les notifications'}</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleDismiss}
                  className="w-full py-2 text-xs text-zinc-400 hover:text-zinc-200 transition-colors cursor-pointer"
                >
                  Plus tard
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Confirmation Toast */}
      <AnimatePresence>
        {grantedToast && (
          <motion.div
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            style={{ top: 'max(var(--safe-top, 0px), 16px)' }}
            className="fixed left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-2xl bg-emerald-600 text-white text-xs font-bold shadow-xl flex items-center gap-2 border border-emerald-400/40"
          >
            <CheckCircle size={15} />
            <span>Notifications AUDIS activées !</span>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};

export default NotificationPermissionModal;

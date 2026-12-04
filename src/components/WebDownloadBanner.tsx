import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Download, Smartphone, X, ShieldCheck } from 'lucide-react';
import LogoAUDIS from './LogoAUDIS';
import { CANONICAL_APK_DOWNLOAD_URL, CANONICAL_APK_FILENAME } from '../utils/publicUrl';

/**
 * Détecte si l'utilisateur est déjà dans une application mobile (PWA installée, standalone, TWA ou WebView)
 */
export function isAppOrStandalone(): boolean {
  if (typeof window === 'undefined') return false;

  // 0. Capacitor Native APK
  if ((window as any).Capacitor?.isNativePlatform?.()) return true;

  // 1. PWA Standalone display mode
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches;
  if (isStandalone) return true;

  // 2. iOS Standalone mode
  if ((window.navigator as any).standalone === true) return true;

  // 3. Explicit app query or localStorage marker
  const urlParams = new URLSearchParams(window.location.search);
  if (urlParams.get('app') === 'true' || urlParams.get('mode') === 'app') return true;
  if (localStorage.getItem('audis_mode') === 'app') return true;

  // 4. Android WebView / Capacitor user agent inspection
  const ua = window.navigator.userAgent.toLowerCase();
  if (ua.includes('wv') || ua.includes('audisapp') || ua.includes('capacitor') || ua.includes('cordova')) {
    return true;
  }

  return false;
}

export const WebDownloadBanner: React.FC = () => {
  const [isApp, setIsApp] = useState(true); // default true to avoid flash on mobile app
  const [showPopup, setShowPopup] = useState(false);
  const [downloadSuccessToast, setDownloadSuccessToast] = useState(false);

  // Draggable button state
  const [position, setPosition] = useState<{ x: number; y: number } | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const dragStartRef = useRef<{ startX: number; startY: number; posX: number; posY: number }>({
    startX: 0,
    startY: 0,
    posX: 0,
    posY: 0
  });
  const hasMovedRef = useRef(false);

  useEffect(() => {
    const runningInApp = isAppOrStandalone();
    setIsApp(runningInApp);

    if (!runningInApp) {
      // Check if user already dismissed popup in this session
      const dismissed = sessionStorage.getItem('audis_web_app_popup_dismissed');
      if (!dismissed) {
        const timer = setTimeout(() => {
          setShowPopup(true);
        }, 3000); // Exatement 3 secondes comme demandé
        return () => clearTimeout(timer);
      }
    }
  }, []);

  // Si on est dans l'application, NE RIEN AFFICHER (Contrainte formelle de l'utilisateur)
  if (isApp) {
    return null;
  }

  const handleDownloadApk = () => {
    // Lance directement le téléchargement de app-debug.apk sans ouvrir de nouvelle page
    const link = document.createElement('a');
    link.href = CANONICAL_APK_DOWNLOAD_URL;
    link.download = CANONICAL_APK_FILENAME;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    setDownloadSuccessToast(true);
    setTimeout(() => setDownloadSuccessToast(false), 3500);
    setShowPopup(false);
  };

  const handleDismissPopup = () => {
    setShowPopup(false);
    sessionStorage.setItem('audis_web_app_popup_dismissed', 'true');
  };

  // Drag handlers for floating button
  const handleTouchStart = (e: React.TouchEvent | React.MouseEvent) => {
    const clientX = 'touches' in e ? e.touches[0].clientX : (e as React.MouseEvent).clientX;
    const clientY = 'touches' in e ? e.touches[0].clientY : (e as React.MouseEvent).clientY;

    const currentX = position ? position.x : (window.innerWidth - 170);
    const currentY = position ? position.y : (window.innerHeight - 100);

    dragStartRef.current = {
      startX: clientX,
      startY: clientY,
      posX: currentX,
      posY: currentY
    };
    hasMovedRef.current = false;
    setIsDragging(true);
  };

  const handleTouchMove = (e: React.TouchEvent | React.MouseEvent) => {
    if (!isDragging) return;
    const clientX = 'touches' in e ? e.touches[0].clientX : (e as React.MouseEvent).clientX;
    const clientY = 'touches' in e ? e.touches[0].clientY : (e as React.MouseEvent).clientY;

    const deltaX = clientX - dragStartRef.current.startX;
    const deltaY = clientY - dragStartRef.current.startY;

    if (Math.abs(deltaX) > 5 || Math.abs(deltaY) > 5) {
      hasMovedRef.current = true;
    }

    const newX = Math.min(Math.max(10, dragStartRef.current.posX + deltaX), window.innerWidth - 160);
    const newY = Math.min(Math.max(10, dragStartRef.current.posY + deltaY), window.innerHeight - 70);

    setPosition({ x: newX, y: newY });
  };

  const handleTouchEnd = () => {
    setIsDragging(false);
  };

  const handleFloatingClick = (e: React.MouseEvent) => {
    if (hasMovedRef.current) {
      e.preventDefault();
      return;
    }
    handleDownloadApk();
  };

  return (
    <>
      {/* 1. POPUP APRÈS 3 SECONDES (SITE WEB UNIQUEMENT) */}
      <AnimatePresence>
        {showPopup && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-300">
            <motion.div
              initial={{ scale: 0.9, opacity: 0, y: 20 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.9, opacity: 0, y: 20 }}
              className="relative w-full max-w-sm bg-gradient-to-b from-zinc-900 via-zinc-900 to-zinc-950 border border-zinc-700/80 rounded-3xl p-6 text-white shadow-2xl overflow-hidden"
            >
              {/* Glow background accent */}
              <div className="absolute -top-12 -right-12 w-36 h-36 bg-blue-500/20 rounded-full blur-3xl pointer-events-none" />

              <button
                onClick={handleDismissPopup}
                className="absolute top-4 right-4 p-2 rounded-full bg-zinc-800/80 hover:bg-zinc-700 text-zinc-400 hover:text-white transition-colors"
              >
                <X size={16} />
              </button>

              <div className="flex flex-col items-center text-center space-y-3">
                <div className="w-16 h-16 rounded-2xl bg-zinc-800 border border-zinc-700/80 flex items-center justify-center shadow-lg relative">
                  <LogoAUDIS size={38} color="#38bdf8" />
                  <span className="absolute -bottom-1 -right-1 p-1 rounded-full bg-blue-500 text-white shadow">
                    <Smartphone size={12} />
                  </span>
                </div>

                <div>
                  <h3 className="text-base font-extrabold tracking-tight text-white flex items-center justify-center gap-1.5">
                    Téléchargez l&apos;application AUDIS
                  </h3>
                  <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
                    Installez l&apos;application officielle pour une navigation plus fluide, des alertes de commandes instantanées et des discussions sécurisées.
                  </p>
                </div>

                <div className="w-full space-y-2 pt-2">
                  <button
                    onClick={handleDownloadApk}
                    className="w-full py-3.5 px-4 rounded-2xl bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 hover:from-blue-500 hover:to-purple-500 text-white font-bold text-xs shadow-lg shadow-blue-600/30 active:scale-[0.98] transition-all flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Download size={16} />
                    <span>Télécharger l&apos;APP (APK)</span>
                  </button>

                  <button
                    onClick={handleDismissPopup}
                    className="w-full py-2.5 px-4 rounded-xl bg-zinc-800/80 hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200 font-semibold text-xs transition-colors cursor-pointer"
                  >
                    Continuer sur le Web
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* 2. BOUTON FLOTTANT DRAGGABLE FIXE "TÉLÉCHARGER L'APP" (SITE WEB UNIQUEMENT) */}
      <div
        onMouseDown={handleTouchStart}
        onMouseMove={handleTouchMove}
        onMouseUp={handleTouchEnd}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onClick={handleFloatingClick}
        style={{
          position: 'fixed',
          left: position ? `${position.x}px` : 'auto',
          right: position ? 'auto' : '16px',
          top: position ? `${position.y}px` : 'auto',
          bottom: position ? 'auto' : '88px',
          zIndex: 45
        }}
        className="touch-none select-none cursor-grab active:cursor-grabbing group shadow-2xl"
      >
        <div className="px-3.5 py-2.5 rounded-full bg-gradient-to-r from-blue-600 via-indigo-600 to-blue-700 hover:from-blue-500 hover:to-indigo-500 text-white font-bold text-xs border border-blue-400/30 flex items-center gap-2 shadow-xl shadow-blue-900/40 hover:scale-105 active:scale-95 transition-transform backdrop-blur-md">
          <div className="w-5 h-5 rounded-full bg-white/20 flex items-center justify-center">
            <Download size={12} className="animate-bounce" />
          </div>
          <span className="tracking-wide">Télécharger l&apos;APP</span>
        </div>
      </div>

      {/* Toast confirmation de téléchargement */}
      <AnimatePresence>
        {downloadSuccessToast && (
          <motion.div
            initial={{ opacity: 0, y: 50 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 50 }}
            className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[110] px-4 py-2.5 rounded-2xl bg-emerald-600 text-white font-bold text-xs shadow-2xl border border-emerald-400 flex items-center gap-2"
          >
            <ShieldCheck size={16} />
            <span>Téléchargement de l&apos;APK AUDIS en cours...</span>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};

export default WebDownloadBanner;

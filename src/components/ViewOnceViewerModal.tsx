import React, { useState, useEffect, useRef } from 'react';
import { X, Eye, ShieldAlert } from 'lucide-react';

export interface ViewOnceViewerModalProps {
  isOpen: boolean;
  mediaUrl: string;
  mediaType: 'image' | 'video';
  senderName?: string;
  caption?: string;
  onClose: () => void;
}

async function toggleNativeSecureScreen(enabled: boolean) {
  try {
    const plugin = (window as any)?.Capacitor?.Plugins?.AudisSecurity;
    if (plugin && typeof plugin.setSecureScreen === 'function') {
      await plugin.setSecureScreen({ enabled });
    }
  } catch {
    // Web browser fallback handled below
  }
}

export const ViewOnceViewerModal: React.FC<ViewOnceViewerModalProps> = ({
  isOpen,
  mediaUrl,
  mediaType,
  senderName,
  caption,
  onClose
}) => {
  const [captureWarning, setCaptureWarning] = useState<string | null>(null);
  const [isBlurredForSecurity, setIsBlurredForSecurity] = useState(false);
  const warningTimerRef = useRef<any>(null);

  const triggerBlockedCaptureWarning = () => {
    setIsBlurredForSecurity(true);
    setCaptureWarning('Capture bloquée pour cette vue unique');
    if (warningTimerRef.current) clearTimeout(warningTimerRef.current);
    warningTimerRef.current = setTimeout(() => {
      setCaptureWarning(null);
      setIsBlurredForSecurity(false);
    }, 2800);
  };

  useEffect(() => {
    if (!isOpen) return;

    // Enable OS-level FLAG_SECURE ONLY while View Once is open
    void toggleNativeSecureScreen(true);

    const handleKeyDown = (e: KeyboardEvent) => {
      const key = (e.key || '').toLowerCase();
      const isPrintScreen = e.key === 'PrintScreen' || e.code === 'PrintScreen' || e.keyCode === 44;
      const isMacScreenshot = e.metaKey && e.shiftKey && ['3', '4', '5', '6'].includes(key);
      const isWinSnip = (e.metaKey || e.ctrlKey) && e.shiftKey && key === 's';
      const isSaveOrPrint = (e.ctrlKey || e.metaKey) && (key === 's' || key === 'p' || key === 'u');

      if (isPrintScreen || isMacScreenshot || isWinSnip || isSaveOrPrint) {
        e.preventDefault();
        e.stopPropagation();
        if (isPrintScreen && navigator.clipboard?.writeText) {
          navigator.clipboard.writeText('').catch(() => {});
        }
        triggerBlockedCaptureWarning();
      }
      if (e.key === 'Escape') {
        onClose();
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'PrintScreen' || e.code === 'PrintScreen' || e.keyCode === 44) {
        if (navigator.clipboard?.writeText) {
          navigator.clipboard.writeText('').catch(() => {});
        }
        triggerBlockedCaptureWarning();
      }
    };

    const handleVisibility = () => {
      if (document.hidden) {
        triggerBlockedCaptureWarning();
      }
    };

    const handleBlur = () => {
      triggerBlockedCaptureWarning();
    };

    const handleNativeCaptureAttempt = () => {
      triggerBlockedCaptureWarning();
    };

    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('keyup', handleKeyUp, true);
    window.addEventListener('blur', handleBlur);
    window.addEventListener('audis-screenshot-attempt', handleNativeCaptureAttempt);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      // Immediately restore normal screenshots across the entire app on exit
      void toggleNativeSecureScreen(false);
      if (warningTimerRef.current) clearTimeout(warningTimerRef.current);
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('keyup', handleKeyUp, true);
      window.removeEventListener('blur', handleBlur);
      window.removeEventListener('audis-screenshot-attempt', handleNativeCaptureAttempt);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [isOpen]);

  if (!isOpen || !mediaUrl) return null;

  return (
    <div
      className="fixed inset-0 z-[85] bg-black flex flex-col select-none animate-in fade-in"
      style={{ WebkitTouchCallout: 'none', WebkitUserSelect: 'none', userSelect: 'none' }}
      onContextMenu={(e) => {
        e.preventDefault();
        triggerBlockedCaptureWarning();
      }}
      onDragStart={(e) => e.preventDefault()}
    >
      {/* Top Bar: NO download button */}
      <header className="px-4 py-3 flex items-center justify-between bg-gradient-to-b from-black/90 to-transparent z-20">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-8 h-8 rounded-full bg-emerald-500/20 border border-emerald-500/50 flex items-center justify-center text-emerald-300 font-black text-xs shrink-0">
            1
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold text-white truncate flex items-center gap-1.5">
              <span>{senderName || 'Membre AUDIS'}</span>
              <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[9px] font-bold uppercase tracking-wider flex items-center gap-1">
                <Eye size={10} />
                Vue unique
              </span>
            </p>
            <p className="text-[10px] text-zinc-400">
              Disparaît dès que vous fermez • capture bloquée
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-9 h-9 rounded-full bg-zinc-900 border border-zinc-700 text-white hover:bg-zinc-800 flex items-center justify-center cursor-pointer"
          title="Fermer"
        >
          <X size={18} />
        </button>
      </header>

      {/* Capture Blocked Toast/Banner */}
      {captureWarning && (
        <div className="mx-auto mt-2 z-30 px-4 py-2 rounded-full bg-rose-600 text-white text-xs font-bold flex items-center gap-2 shadow-2xl animate-in fade-in">
          <ShieldAlert size={15} />
          <span>{captureWarning}</span>
        </div>
      )}

      {/* Protected Media Canvas */}
      <div
        className="flex-1 relative flex items-center justify-center p-4 overflow-hidden"
        onClick={onClose}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className={`relative max-w-full max-h-full flex items-center justify-center transition-all duration-150 ${
            isBlurredForSecurity ? 'blur-2xl opacity-10 scale-95' : ''
          }`}
        >
          {mediaType === 'video' ? (
            <video
              src={mediaUrl}
              autoPlay
              playsInline
              controls
              controlsList="nodownload noplaybackrate"
              disablePictureInPicture
              onContextMenu={(e) => {
                e.preventDefault();
                triggerBlockedCaptureWarning();
              }}
              className="max-w-full max-h-[76vh] rounded-2xl bg-black select-none"
            />
          ) : (
            <img
              src={mediaUrl}
              alt="Vue unique AUDIS"
              draggable={false}
              onContextMenu={(e) => {
                e.preventDefault();
                triggerBlockedCaptureWarning();
              }}
              className="max-w-full max-h-[78vh] object-contain rounded-2xl select-none pointer-events-none"
            />
          )}
        </div>
      </div>

      {/* Caption */}
      {caption && (
        <div className="px-5 py-4 bg-gradient-to-t from-black/95 to-transparent text-center z-20">
          <p className="text-xs sm:text-sm text-white font-medium leading-relaxed max-w-xl mx-auto">
            {caption}
          </p>
        </div>
      )}
    </div>
  );
};

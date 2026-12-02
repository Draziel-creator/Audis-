import React, { useState, useEffect, useRef } from 'react';
import { Shield, AlertTriangle, Eye, Lock, Download, X } from 'lucide-react';

interface WatermarkPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  imageUrl: string;
  hdUrl?: string;
  isUnlocked: boolean;
  buyerName: string;
  buyerPhone?: string;
  title: string;
}

export const WatermarkPreviewModal: React.FC<WatermarkPreviewModalProps> = ({
  isOpen,
  onClose,
  imageUrl,
  hdUrl,
  isUnlocked,
  buyerName,
  buyerPhone,
  title
}) => {
  const [warningAccepted, setWarningAccepted] = useState(isUnlocked);
  const [screenCaptureDetected, setScreenCaptureDetected] = useState(false);
  const [offsetY, setOffsetY] = useState(0);

  // Animated moving watermark effect to prevent clean screenshots
  useEffect(() => {
    if (!isOpen || isUnlocked) return;
    const interval = setInterval(() => {
      setOffsetY((prev) => (prev + 3) % 180);
    }, 100);
    return () => clearInterval(interval);
  }, [isOpen, isUnlocked]);

  // Anti-screenshot heuristics: PrintScreen detection & window blur
  useEffect(() => {
    if (!isOpen || isUnlocked) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'PrintScreen' || (e.ctrlKey && e.key === 'p') || (e.metaKey && e.shiftKey && (e.key === '3' || e.key === '4'))) {
        setScreenCaptureDetected(true);
        setTimeout(() => setScreenCaptureDetected(false), 1400);
      }
    };

    const handleVisibility = () => {
      if (document.hidden) {
        setScreenCaptureDetected(true);
        setTimeout(() => setScreenCaptureDetected(false), 1400);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [isOpen, isUnlocked]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/90 backdrop-blur-md">
      <div 
        className="relative w-full max-w-xl max-h-[92vh] overflow-y-auto rounded-3xl bg-zinc-950 border border-zinc-800 shadow-2xl flex flex-col"
        onContextMenu={(e) => e.preventDefault()}
      >
        {/* Header */}
        <div className="p-4 border-b border-zinc-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Shield className="text-emerald-400" size={18} />
            <h3 className="text-sm font-bold text-white truncate max-w-[280px]">
              {isUnlocked ? 'Fichier HD Haute Définition' : 'Aperçu Sécurisé avec Filigrane'}
            </h3>
          </div>
          <button 
            onClick={onClose}
            className="p-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white transition-colors cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        {/* Warning Interstitial if not unlocked and not yet accepted */}
        {!isUnlocked && !warningAccepted ? (
          <div className="p-6 space-y-4 text-center">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-500/20 border border-amber-500/30 flex items-center justify-center text-amber-400">
              <AlertTriangle size={32} />
            </div>
            <h4 className="text-base font-extrabold text-white">
              Avertissement de Protection Intellectuelle
            </h4>
            <div className="p-3.5 rounded-2xl bg-amber-950/40 border border-amber-500/40 text-amber-200 text-xs text-left space-y-2">
              <p className="font-semibold">
                ⚠️ Capture d&apos;écran formellement interdite.
              </p>
              <p className="text-[11px] text-amber-200/90 leading-relaxed">
                Toute tentative de vol ou de reproduction non autorisée entraîne le <strong className="text-white">bannissement immédiat et irrévocable du compte</strong>. Le fichier original en haute définition (4000px) demeure scellé dans le serveur jusqu&apos;au déblocage du paiement.
              </p>
            </div>
            <button
              onClick={() => setWarningAccepted(true)}
              className="w-full py-3 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold text-xs shadow-lg shadow-emerald-900/40 transition-all cursor-pointer"
            >
              J&apos;ai compris — Voir l&apos;aperçu protégé
            </button>
          </div>
        ) : (
          /* Preview Display */
          <div className="p-4 space-y-4">
            {screenCaptureDetected ? (
              <div className="w-full h-80 rounded-2xl bg-black border border-rose-500 flex flex-col items-center justify-center text-rose-500 space-y-2 animate-pulse">
                <AlertTriangle size={36} />
                <span className="text-sm font-extrabold tracking-wide uppercase">
                  Tentative de capture détectée
                </span>
                <span className="text-[10px] text-zinc-400">
                  L&apos;écran a été masqué par mesure de sécurité
                </span>
              </div>
            ) : (
              <div className="relative w-full h-80 sm:h-96 rounded-2xl overflow-hidden bg-zinc-900 border border-zinc-800 flex items-center justify-center select-none">
                {/* Image */}
                <img
                  src={isUnlocked && hdUrl ? hdUrl : imageUrl}
                  alt={title}
                  draggable={false}
                  onContextMenu={(e) => e.preventDefault()}
                  className={`w-full h-full object-contain pointer-events-none ${
                    !isUnlocked ? 'filter blur-[1px]' : ''
                  }`}
                />

                {/* Dynamic animated moving watermark overlay */}
                {!isUnlocked && (
                  <div className="absolute inset-0 pointer-events-none flex flex-col justify-between p-4 overflow-hidden">
                    {/* Diagonal repeated watermark */}
                    <div 
                      className="absolute inset-0 flex items-center justify-center -rotate-25 opacity-40 text-center pointer-events-none transition-transform"
                      style={{ transform: `rotate(-25deg) translateY(${offsetY - 90}px)` }}
                    >
                      <div className="space-y-4">
                        <div className="text-xl sm:text-2xl font-black text-rose-500 uppercase tracking-widest bg-black/60 px-4 py-1.5 rounded-xl border border-rose-500/50 shadow-2xl">
                          AUDIS — Aperçu Non Payé
                        </div>
                        <div className="text-xs font-bold text-amber-300 font-mono bg-black/80 px-3 py-1 rounded-lg">
                          Client: {buyerName || 'Utilisateur'} {buyerPhone ? `(${buyerPhone})` : ''}
                        </div>
                        <div className="text-[10px] text-zinc-400 font-semibold tracking-wider">
                          DOCUMENT PROTÉGÉ PAR ESCROW AUDIS • REPRODUCTION ILLÉGALE
                        </div>
                      </div>
                    </div>

                    {/* Corner badge */}
                    <div className="z-10 self-end">
                      <span className="px-2 py-1 rounded-lg bg-black/70 backdrop-blur-md text-[10px] font-bold text-zinc-300 border border-white/10 flex items-center gap-1">
                        <Lock size={10} className="text-amber-400" />
                        <span>Fichier HD Scellé</span>
                      </span>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Bottom Actions */}
            {isUnlocked ? (
              <div className="space-y-2">
                <div className="p-3 rounded-2xl bg-emerald-950/40 border border-emerald-500/40 text-emerald-200 text-xs flex items-center gap-2">
                  <Shield size={16} className="text-emerald-400 shrink-0" />
                  <span>
                    Félicitations ! Le paiement a été validé. Le fichier en pleine résolution HD (4000px) est débloqué.
                  </span>
                </div>
                {hdUrl && (
                  <a
                    href={hdUrl}
                    download={`AUDIS-${title.replace(/\s+/g, '_')}.png`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full py-3.5 px-4 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-extrabold text-xs shadow-lg shadow-emerald-900/40 flex items-center justify-center gap-2 cursor-pointer transition-all"
                  >
                    <Download size={15} />
                    <span>Télécharger le Fichier Original HD</span>
                  </a>
                )}
              </div>
            ) : (
              <p className="text-[11px] text-zinc-400 text-center leading-relaxed">
                Le fichier original sans filigrane sera instantanément téléchargeable dès que vous aurez vérifié et confirmé la commande avec le code vendeur.
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default WatermarkPreviewModal;

import React from 'react';

interface CoffeePauseOverlayProps {
  isHost?: boolean;
  onResume?: () => void;
}

export const CoffeePauseOverlay: React.FC<CoffeePauseOverlayProps> = ({ isHost, onResume }) => {
  return (
    <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-black/60 backdrop-blur-xl px-6 text-center select-none animate-in fade-in">
      <div className="relative w-32 h-32 flex items-center justify-center">
        <svg viewBox="0 0 120 120" className="w-28 h-28 drop-shadow-2xl">
          <defs>
            <linearGradient id="cupGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="100%" stopColor="#D4D4D8" />
            </linearGradient>
          </defs>

          {/* Animated Rising Steam Paths */}
          <path
            d="M42 44 C36 33, 48 25, 42 14"
            fill="none"
            stroke="rgba(255,255,255,0.85)"
            strokeWidth="2.4"
            strokeLinecap="round"
            className="animate-pulse"
          />
          <path
            d="M60 41 C54 28, 66 20, 60 9"
            fill="none"
            stroke="rgba(255,255,255,0.92)"
            strokeWidth="2.6"
            strokeLinecap="round"
            className="animate-pulse"
            style={{ animationDelay: '350ms' }}
          />
          <path
            d="M78 44 C72 33, 84 25, 78 14"
            fill="none"
            stroke="rgba(255,255,255,0.75)"
            strokeWidth="2.4"
            strokeLinecap="round"
            className="animate-pulse"
            style={{ animationDelay: '700ms' }}
          />

          {/* Cup Body */}
          <path
            d="M32 52 H86 L82 82 C80 91 71 96 59 96 C47 96 38 91 36 82 Z"
            fill="url(#cupGrad)"
          />

          {/* Coffee Surface */}
          <ellipse cx="59" cy="52" rx="27" ry="5" fill="#4A2C1D" />

          {/* Cup Handle */}
          <path
            d="M85 57 C97 57, 98 77, 83 78"
            fill="none"
            stroke="#F4F4F5"
            strokeWidth="4.2"
            strokeLinecap="round"
          />

          {/* Saucer */}
          <path
            d="M22 98 Q59 108 96 98"
            fill="none"
            stroke="rgba(255,255,255,0.88)"
            strokeWidth="3.2"
            strokeLinecap="round"
          />
        </svg>
      </div>

      <p className="mt-2 text-base font-extrabold text-white tracking-wide">
        Live en pause
      </p>
      <p className="mt-1 text-xs text-zinc-300">
        L&apos;hôte a mis le live en pause • Reprise imminente
      </p>

      {isHost && onResume && (
        <button
          type="button"
          onClick={onResume}
          className="mt-5 px-5 py-2.5 rounded-full bg-white text-black font-black text-xs shadow-xl hover:scale-105 active:scale-95 transition-transform cursor-pointer"
        >
          Reprendre le live
        </button>
      )}
    </div>
  );
};

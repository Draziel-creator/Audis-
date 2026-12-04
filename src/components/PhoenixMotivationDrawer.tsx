import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Flame, ChevronDown, ChevronUp, Sun, TrendingUp, RefreshCw, X } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';

const MOTIVATION_QUOTES = [
  "Tu as en toi une énergie capable de transformer n'importe quelle journée en victoire financière. Ose publier et proposer tes talents !",
  "Chaque grand entrepreneur a commencé par son premier service rendu avec passion. Sois fier de ton travail aujourd'hui !",
  "Le secret de la réussite sur AUDIS : la rapidité de réponse, la courtoisie et la fierté dans ce que tu livres.",
  "Il n'y a pas de petites sommes : 5 000 FC par-ci, 10 000 FC par-là, et à la fin du mois tu es le roi de ton campus !",
  "Aujourd'hui est une opportunité en or. Quelqu'un sur ce réseau a désespérément besoin de ce que tu sais faire. Aide-le !",
  "Le travail paie toujours. Sois régulier, garde ton badge actif et inspire les autres par ton professionnalisme !",
  "Sois le Phoenix qui s'élève au-dessus des doutes. Tes compétences méritent d'être rémunérées à leur juste valeur."
];

const DAILY_TIPS = [
  "💡 Répondre en moins de 10 minutes multiplie par 3 tes chances de conclure une vente.",
  "📸 Ajoute jusqu'à 5 photos nettes : les annonces avec plusieurs images génèrent 4 fois plus de clics.",
  "🤝 Demande poliment un avis 5 étoiles à chaque client satisfait pour booster ton profil.",
  "✨ Partage ton lien de parrainage avec 3 amis pour obtenir le statut Ambassadeur et propulser tes offres."
];

const EXPANDED_DURATION_MS = 10_000;
const REEXPAND_INTERVAL_MS = 30 * 60 * 1000;

export const PhoenixMotivationDrawer: React.FC = () => {
  const { isLightTheme } = useTheme();
  const [isOpen, setIsOpen] = useState(false);
  const [isCompact, setIsCompact] = useState(false);
  const [quoteIndex, setQuoteIndex] = useState(0);
  const [tipIndex, setTipIndex] = useState(0);
  const [startY, setStartY] = useState(0);

  useEffect(() => {
    let shrinkTimeout: ReturnType<typeof setTimeout> | null = null;

    const scheduleShrink = () => {
      if (shrinkTimeout) clearTimeout(shrinkTimeout);
      setIsCompact(false);
      shrinkTimeout = setTimeout(() => {
        setIsCompact(true);
      }, EXPANDED_DURATION_MS);
    };

    scheduleShrink();

    const cycleInterval = setInterval(() => {
      scheduleShrink();
    }, REEXPAND_INTERVAL_MS);

    return () => {
      if (shrinkTimeout) clearTimeout(shrinkTimeout);
      clearInterval(cycleInterval);
    };
  }, []);

  const handleNextBoost = () => {
    setQuoteIndex((prev) => (prev + 1) % MOTIVATION_QUOTES.length);
    setTipIndex((prev) => (prev + 1) % DAILY_TIPS.length);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    setStartY(e.touches[0].clientY);
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    const endY = e.changedTouches[0].clientY;
    const diff = endY - startY;
    if (diff > 40 && !isOpen) {
      setIsOpen(true);
    } else if (diff < -40 && isOpen) {
      setIsOpen(false);
    }
  };

  return (
    <div 
      className="fixed top-0 left-0 md:left-20 lg:left-60 right-0 z-40 max-w-md mx-auto pointer-events-none"
      style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      {/* 1. PULL-DOWN HANDLE AT THE VERY TOP: Full for 10s, shrinks to ~3mm x 3mm arrow, re-expands every 30min */}
      <div className="flex justify-center pt-0.5">
        <button
          type="button"
          onClick={() => setIsOpen(!isOpen)}
          className={
            isCompact && !isOpen
              ? `pointer-events-auto w-[14px] h-[14px] rounded-b-md border-b border-x backdrop-blur-md flex items-center justify-center shadow-md transition-all duration-300 cursor-pointer select-none active:scale-90 ${
                  isLightTheme
                    ? 'bg-amber-500/85 border-amber-700 text-slate-950'
                    : 'bg-gradient-to-b from-amber-500/35 to-orange-500/40 border-amber-400/50 text-amber-300 shadow-amber-950/30'
                }`
              : `pointer-events-auto group px-3 py-1 rounded-b-xl border-b border-x backdrop-blur-md text-[10px] font-bold flex items-center gap-1.5 shadow-lg transition-all duration-300 cursor-pointer select-none active:scale-95 ${
                  isLightTheme
                    ? 'bg-amber-100/95 border-amber-400 hover:border-amber-500 text-amber-900 shadow-amber-900/10'
                    : 'bg-gradient-to-r from-amber-500/20 via-orange-500/25 to-amber-500/20 border-amber-500/30 hover:border-amber-400 text-amber-300 shadow-amber-950/20'
                }`
          }
          title="Tirez vers le bas pour révéler le Boost Phoenix"
          aria-label="Glisser pour le Boost Phoenix"
        >
          {isCompact && !isOpen ? (
            <ChevronDown size={11} className="animate-bounce shrink-0" />
          ) : (
            <>
              <Flame size={12} className={`group-hover:scale-110 transition-transform ${isLightTheme ? 'text-amber-700' : 'text-amber-400'}`} />
              <span>Glisser pour le Boost Phoenix</span>
              {isOpen ? <ChevronUp size={12} /> : <ChevronDown size={12} className="animate-bounce" />}
            </>
          )}
        </button>
      </div>

      {/* 2. EXPANDED PHOENIX MOTIVATION DRAWER */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ y: -300, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: -300, opacity: 0 }}
            transition={{ type: 'spring', damping: 25, stiffness: 280 }}
            className={`mx-3 mt-1 rounded-3xl border p-5 shadow-2xl backdrop-blur-xl space-y-4 relative overflow-hidden ${
              isLightTheme
                ? 'bg-white/95 border-amber-300 text-slate-900'
                : 'bg-gradient-to-b from-zinc-900 via-amber-950/30 to-zinc-900 border-amber-500/40 text-zinc-100'
            }`}
          >
            {/* Ambient Background Flame Glow */}
            <div className="absolute -top-16 -right-16 w-36 h-36 bg-orange-500/15 rounded-full blur-3xl pointer-events-none" />
            <div className="absolute -bottom-16 -left-16 w-36 h-36 bg-amber-500/15 rounded-full blur-3xl pointer-events-none" />

            {/* Header */}
            <div className="flex items-center justify-between border-b border-amber-500/20 pb-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-amber-500 to-orange-600 flex items-center justify-center text-black font-black shadow-md shadow-amber-500/30">
                  <Flame size={18} className="fill-black" />
                </div>
                <div>
                  <h3 className={`text-xs font-black tracking-wide uppercase ${
                    isLightTheme
                      ? 'text-amber-800'
                      : 'text-transparent bg-clip-text bg-gradient-to-r from-amber-300 via-orange-300 to-amber-200'
                  }`}>
                    Système Phoenix & Joyeux 🔥
                  </h3>
                  <span className="text-[10px] text-zinc-400">Rappels motivants & boost d&apos;énergie</span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="p-1 rounded-full text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors cursor-pointer"
                aria-label="Fermer"
              >
                <X size={16} />
              </button>
            </div>

            {/* Motivational Quote Box */}
            <div className="p-3.5 rounded-2xl bg-zinc-950/70 border border-amber-500/20 space-y-2">
              <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-amber-400">
                <Sun size={12} />
                <span>Affirmation Positive du Jour</span>
              </div>
              <p className="text-xs text-zinc-200 leading-relaxed font-medium italic">
                &ldquo;{MOTIVATION_QUOTES[quoteIndex]}&rdquo;
              </p>
            </div>

            {/* Revenue Tip Box */}
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-start gap-2.5">
              <TrendingUp size={16} className="text-amber-400 shrink-0 mt-0.5" />
              <p className="text-[11px] text-amber-200 leading-snug font-medium">
                {DAILY_TIPS[tipIndex]}
              </p>
            </div>

            {/* Action Buttons */}
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={handleNextBoost}
                className="flex-1 py-2.5 px-3 rounded-xl bg-gradient-to-r from-amber-500 via-orange-500 to-amber-600 hover:from-amber-400 hover:to-orange-500 active:scale-98 text-black font-extrabold text-xs shadow-lg shadow-amber-500/20 transition-all flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <RefreshCw size={13} />
                <span>Nouveau Boost</span>
              </button>

              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="py-2.5 px-4 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 hover:text-white text-xs font-bold transition-colors cursor-pointer"
              >
                Replier
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default PhoenixMotivationDrawer;

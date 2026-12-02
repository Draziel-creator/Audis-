import React, { useState, useEffect } from 'react';
import { Search, User, ShieldCheck, X } from 'lucide-react';
import { LogoAUDIS } from './LogoAUDIS';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import { getWorkerMediaUrl } from '../services/r2StorageService';

export type HomeSearchSection = 'for_you' | 'reels' | 'live' | 'friends';

interface HeaderProps {
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  onProfileClick: () => void;
  onLogoClick?: () => void;
  activeHomeSubTab?: HomeSearchSection;
}

const SECTION_TYPEWRITER_PHRASES: Record<HomeSearchSection, string[]> = {
  for_you: [
    "Rechercher un produit ou service...",
    "Téléphones, PC, écouteurs & accessoires...",
    "Chaussures, vêtements, parfums & mode...",
    "Saisie TFC, Mémoires & Impression...",
    "Réparation, livraison, coiffure & design...",
    "Boutiques pro & bonnes affaires..."
  ],
  reels: [
    "Rechercher un Réel ou une vidéo...",
    "Vidéos tendances, campus & humour...",
    "Démonstrations produits & tutoriels...",
    "Créateurs, sons & moments forts..."
  ],
  live: [
    "Rechercher un Live en direct...",
    "Boutiques en direct & ventes flash...",
    "Émissions campus, débats & conseils...",
    "Vendeurs et créateurs en Live..."
  ],
  friends: [
    "Rechercher un ami ou profil...",
    "Étudiants, vendeurs & boutiques Pro...",
    "Trouver un camarade ou contact...",
    "Découvrir de nouveaux profils AUDIS..."
  ]
};

export const Header: React.FC<HeaderProps> = ({
  searchQuery,
  setSearchQuery,
  onProfileClick,
  onLogoClick,
  activeHomeSubTab = 'for_you'
}) => {
  const { currentUser, userProfile, openAuthModal } = useAuth();
  const { t } = useLanguage();
  const { isLightTheme, resolvedBgHex, resolvedBgRgb } = useTheme();

  const phrases = SECTION_TYPEWRITER_PHRASES[activeHomeSubTab] || SECTION_TYPEWRITER_PHRASES.for_you;

  // Typewriter effect state
  const [currentPhraseIndex, setCurrentPhraseIndex] = useState(0);
  const [displayedText, setDisplayedText] = useState("");
  const [isDeleting, setIsDeleting] = useState(false);

  // Reset typewriter cleanly whenever user switches Accueil sub-tab
  useEffect(() => {
    setCurrentPhraseIndex(0);
    setDisplayedText("");
    setIsDeleting(false);
  }, [activeHomeSubTab]);

  useEffect(() => {
    // If user has focused or typed, disable typewriter
    if (searchQuery) return;

    const fullPhrase = phrases[currentPhraseIndex % phrases.length];
    const speed = isDeleting ? 28 : 65;
    let pauseTimer: ReturnType<typeof setTimeout> | null = null;

    const timer = setTimeout(() => {
      if (!isDeleting) {
        if (displayedText.length < fullPhrase.length) {
          setDisplayedText(fullPhrase.slice(0, displayedText.length + 1));
        } else {
          pauseTimer = setTimeout(() => setIsDeleting(true), 1700);
        }
      } else {
        if (displayedText.length > 0) {
          setDisplayedText(fullPhrase.slice(0, displayedText.length - 1));
        } else {
          setIsDeleting(false);
          setCurrentPhraseIndex((prev) => (prev + 1) % phrases.length);
        }
      }
    }, speed);

    return () => {
      clearTimeout(timer);
      if (pauseTimer) clearTimeout(pauseTimer);
    };
  }, [displayedText, isDeleting, currentPhraseIndex, searchQuery, phrases]);

  const handleAvatarClick = () => {
    if (!currentUser) {
      openAuthModal("Connectez-vous pour accéder à votre profil étudiant");
    } else {
      onProfileClick();
    }
  };

  // Avatar source priority: Worker profileImageKey/photoKey -> photoURL -> legacy photoBase64 -> Firebase Auth photoURL
  const rawAvatar = userProfile?.profileImageKey || userProfile?.photoKey || userProfile?.photoURL || userProfile?.photoBase64 || currentUser?.photoURL || '';
  const avatarSrc = getWorkerMediaUrl(rawAvatar, currentUser?.uid);
  const isPremium = Boolean(userProfile?.isPremium || userProfile?.isPro);

  return (
    <header 
      className={`sticky top-0 z-40 w-full backdrop-blur-xl border-b transition-all ${
        isLightTheme
          ? 'border-slate-200/90'
          : 'border-zinc-800/80'
      }`}
      style={{
        paddingTop: 'max(env(safe-area-inset-top), 8px)',
        backgroundColor: `rgba(${resolvedBgRgb}, 0.94)`
      }}
    >
      <div className="w-full max-w-md sm:max-w-2xl md:max-w-4xl lg:max-w-6xl xl:max-w-7xl mx-auto px-3.5 sm:px-6 lg:px-8 pb-2.5 pt-1.5 flex items-center justify-between gap-3 sm:gap-6">
        
        {/* Left: LogoAUDIS 32px + Wordmark */}
        <button 
          onClick={onLogoClick} 
          className="flex items-center gap-1.5 shrink-0 group text-left cursor-pointer focus:outline-none"
          title="AUDIS Accueil"
        >
          <div
            className={`w-8 h-8 rounded-xl border flex items-center justify-center group-hover:scale-105 group-hover:border-blue-500/60 transition-all shadow-sm ${
              isLightTheme
                ? 'bg-slate-100 border-slate-300 text-slate-900'
                : 'bg-zinc-900 border-zinc-700/80 text-zinc-100'
            }`}
          >
            <LogoAUDIS size={24} />
          </div>
          <div className="hidden min-[380px]:flex flex-col">
            <span
              className={`text-sm font-extrabold tracking-tight leading-none ${
                isLightTheme ? 'text-slate-900' : 'text-white'
              }`}
            >
              AUDIS
            </span>
            <span
              className={`text-[9px] font-bold tracking-wider uppercase leading-tight ${
                isLightTheme ? 'text-blue-700' : 'text-blue-400'
              }`}
            >
              CAMPUS & PRO
            </span>
          </div>
        </button>

        {/* Center: Search Bar with Typewriter Placeholder */}
        <div className="relative flex-1 min-w-0">
          <div className="relative flex items-center w-full">
            <Search 
              size={15} 
              className={`absolute left-3 pointer-events-none transition-colors group-focus-within:text-blue-500 ${
                isLightTheme ? 'text-slate-600' : 'text-zinc-400'
              }`}
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={displayedText || t.searchPlaceholder}
              className={`w-full pl-9 pr-8 py-2 border rounded-full text-xs focus:outline-none focus:ring-1 focus:ring-blue-500/30 transition-all truncate ${
                isLightTheme
                  ? 'bg-white border-slate-300 text-slate-900 placeholder-slate-500 focus:border-blue-600'
                  : 'bg-zinc-900/90 hover:bg-zinc-900 focus:bg-zinc-900 border-zinc-800 focus:border-blue-500/80 text-zinc-100 placeholder-zinc-500'
              }`}
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery("")}
                className={`absolute right-2.5 p-1 rounded-full focus:outline-none cursor-pointer ${
                  isLightTheme ? 'text-slate-600 hover:text-slate-900' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <X size={13} />
              </button>
            )}
          </div>
        </div>

        {/* Right: Compte Avatar */}
        <div className="flex items-center gap-2">
          <button
            onClick={handleAvatarClick}
            className={`relative shrink-0 p-0.5 rounded-full ring-2 hover:ring-blue-500 transition-all cursor-pointer focus:outline-none ${
              isLightTheme ? 'ring-slate-300' : 'ring-zinc-800'
            }`}
            title={currentUser ? (currentUser.displayName || 'Profil') : 'Se connecter'}
          >
            {avatarSrc ? (
              <img
                src={avatarSrc}
                alt={currentUser?.displayName || 'Avatar'}
                referrerPolicy="no-referrer"
                className="w-8 h-8 rounded-full object-cover bg-zinc-800"
              />
            ) : (
              <div
                className={`w-8 h-8 rounded-full flex items-center justify-center border ${
                  isLightTheme
                    ? 'bg-slate-100 text-slate-700 border-slate-300'
                    : 'bg-zinc-900 text-zinc-400 border-zinc-700'
                }`}
              >
                <User size={16} />
              </div>
            )}

            {/* Blue check badge for PRO users */}
            {isPremium && (
              <span 
                className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-blue-600 border-2 flex items-center justify-center text-white shadow-sm"
                style={{ borderColor: resolvedBgHex, color: '#ffffff' }}
                title="Membre Pro Vérifié"
              >
                <ShieldCheck size={9} strokeWidth={3} />
              </span>
            )}
          </button>
        </div>

      </div>
    </header>
  );
};

export default Header;

import React, { useState, useEffect } from 'react';
import { Home, MessageSquare, Plus, Heart, Settings, Sparkles, Film, User, Wallet } from 'lucide-react';
import { motion } from 'motion/react';
import { NavTab } from '../types';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import { LogoAUDIS } from './LogoAUDIS';
import { getMessagingSettings, MESSAGING_SETTINGS_EVENT } from '../services/messagingPreferences';

interface BottomNavProps {
  activeTab: NavTab;
  setActiveTab: (tab: NavTab) => void;
  unreadCount?: number;
  onOpenPublishChoice?: () => void;
  onOpenProfile?: () => void;
  onOpenFinance?: () => void;
  onSelectVideos?: () => void;
  showMobileBar?: boolean;
}

export const BottomNav: React.FC<BottomNavProps> = ({
  activeTab,
  setActiveTab,
  unreadCount = 0,
  onOpenPublishChoice,
  onOpenProfile,
  onOpenFinance,
  onSelectVideos,
  showMobileBar = true
}) => {
  const { currentUser, openAuthModal } = useAuth();
  const { t } = useLanguage();
  const { isLightTheme, resolvedSurfaceHex, resolvedBgRgb } = useTheme();
  const [badgeEnabled, setBadgeEnabled] = useState<boolean>(() => getMessagingSettings().badgeCountEnabled !== false);

  useEffect(() => {
    const sync = () => setBadgeEnabled(getMessagingSettings().badgeCountEnabled !== false);
    window.addEventListener(MESSAGING_SETTINGS_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(MESSAGING_SETTINGS_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const handleMagicClick = () => {
    if (!currentUser) {
      openAuthModal("Connectez-vous pour publier sur AUDIS");
    } else if (onOpenPublishChoice) {
      onOpenPublishChoice();
    } else {
      setActiveTab('publish');
    }
  };

  const navItems = [
    { id: 'home' as NavTab, label: t.forYou || 'Pour Vous', icon: Home },
    { 
      id: 'messages' as NavTab, 
      label: 'Messages', 
      icon: MessageSquare, 
      badge: badgeEnabled && unreadCount > 0 ? (unreadCount > 99 ? '99+' : unreadCount) : null 
    },
    { id: 'publish' as NavTab, label: '+', isMagic: true },
    { id: 'favorites' as NavTab, label: 'Favoris', icon: Heart },
    { id: 'settings' as NavTab, label: t.settingsTitle || 'Paramètres', icon: Settings },
  ];

  const desktopSidebarItems = [
    {
      id: 'home' as NavTab,
      label: 'Accueil',
      icon: Home,
      onClick: () => setActiveTab('home'),
    },
    {
      id: 'videos' as NavTab,
      label: 'Vidéos / Réels',
      icon: Film,
      onClick: () => {
        if (onSelectVideos) onSelectVideos();
        else setActiveTab('videos');
      },
    },
    {
      id: 'messages' as NavTab,
      label: 'Messages',
      icon: MessageSquare,
      badge: badgeEnabled && unreadCount > 0 ? (unreadCount > 99 ? '99+' : unreadCount) : null,
      onClick: () => {
        if (!currentUser) {
          openAuthModal("Connectez-vous pour accéder à vos messages");
          return;
        }
        setActiveTab('messages');
      },
    },
    {
      id: 'favorites' as NavTab,
      label: 'Favoris',
      icon: Heart,
      onClick: () => {
        if (!currentUser) {
          openAuthModal("Connectez-vous pour voir vos annonces favorites");
          return;
        }
        setActiveTab('favorites');
      },
    },
    {
      id: 'finance' as NavTab,
      label: 'Finance',
      icon: Wallet,
      onClick: () => {
        if (!currentUser) {
          openAuthModal("Connectez-vous pour accéder à vos finances");
          return;
        }
        if (onOpenFinance) onOpenFinance();
        else setActiveTab('finance');
      },
    },
    {
      id: 'profile' as NavTab,
      label: 'Compte / Profil',
      icon: User,
      onClick: () => {
        if (!currentUser) {
          openAuthModal("Connectez-vous pour accéder à votre profil");
          return;
        }
        if (onOpenProfile) onOpenProfile();
        else setActiveTab('profile');
      },
    },
    {
      id: 'settings' as NavTab,
      label: t.settingsTitle || 'Paramètres',
      icon: Settings,
      onClick: () => setActiveTab('settings'),
    },
  ];

  return (
    <>
      {/* 1. LEFT VERTICAL NAVIGATION BAR FOR TABLET & PC (TikTok PC Style) */}
      <aside
        className={`hidden md:flex fixed left-0 top-0 bottom-0 md:w-20 lg:w-60 z-40 border-r flex-col justify-between py-4 px-2.5 lg:px-4 backdrop-blur-2xl transition-colors ${
          isLightTheme
            ? 'border-slate-200 shadow-[4px_0_24px_rgba(15,23,42,0.06)]'
            : 'border-zinc-800/80 shadow-[4px_0_28px_rgba(0,0,0,0.45)]'
        }`}
        style={{ backgroundColor: `rgba(${resolvedBgRgb}, 0.96)` }}
        aria-label="Navigation principale"
      >
        <div className="space-y-4">
          {/* Brand Logo Header */}
          <button
            type="button"
            onClick={() => setActiveTab('home')}
            className="w-full flex items-center justify-center lg:justify-start gap-2.5 px-1.5 py-1.5 rounded-2xl cursor-pointer transition-opacity hover:opacity-90"
          >
            <LogoAUDIS size={36} />
            <div className="hidden lg:flex flex-col text-left leading-none">
              <span
                className={`text-lg font-black tracking-tight ${
                  isLightTheme ? 'text-slate-900' : 'text-white'
                }`}
              >
                AUDIS
              </span>
              <span
                className={`text-[9px] font-bold tracking-widest uppercase mt-0.5 ${
                  isLightTheme ? 'text-slate-500' : 'text-zinc-500'
                }`}
              >
                CAMPUS & PRO
              </span>
            </div>
          </button>

          {/* Prominent Publish CTA (TikTok style) */}
          <motion.button
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.97 }}
            type="button"
            onClick={handleMagicClick}
            className="w-full h-11 lg:h-12 rounded-2xl bg-gradient-to-tr from-blue-600 via-indigo-600 to-purple-600 flex items-center justify-center lg:justify-start gap-2.5 px-0 lg:px-4 text-white font-black text-sm shadow-[0_8px_22px_rgba(79,70,229,0.38)] cursor-pointer transition-all"
            style={{ color: '#ffffff' }}
            title="Publier un produit, service ou vidéo"
          >
            <Plus size={20} strokeWidth={2.7} className="shrink-0" />
            <span className="hidden lg:inline truncate">Publier</span>
            <Sparkles size={13} className="hidden lg:inline ml-auto text-yellow-300 animate-pulse shrink-0" />
          </motion.button>

          {/* Vertical Menu Items */}
          <nav className="space-y-1.5 pt-1">
            {desktopSidebarItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={item.onClick}
                  title={item.label}
                  className={`relative w-full flex items-center justify-center lg:justify-start gap-3 px-2 lg:px-3.5 py-2.5 lg:py-3 rounded-2xl text-sm font-bold transition-all cursor-pointer ${
                    isActive
                      ? isLightTheme
                        ? 'bg-blue-600/12 text-blue-700 border border-blue-500/25 shadow-sm'
                        : 'bg-blue-600/20 text-blue-400 border border-blue-500/30 shadow-sm'
                      : isLightTheme
                        ? 'text-slate-700 hover:bg-slate-200/70 hover:text-slate-950 border border-transparent'
                        : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100 border border-transparent'
                  }`}
                >
                  <div className="relative shrink-0">
                    <Icon size={21} strokeWidth={isActive ? 2.4 : 2} />
                    {item.badge && (
                      <span
                        className="absolute -top-1.5 -right-2 min-w-[17px] h-[17px] px-1 rounded-full bg-rose-600 border-2 text-[9px] font-extrabold text-white flex items-center justify-center shadow"
                        style={{ borderColor: resolvedSurfaceHex, color: '#ffffff' }}
                      >
                        {item.badge}
                      </span>
                    )}
                  </div>
                  <span className="hidden lg:inline truncate">{item.label}</span>
                  {isActive && (
                    <span
                      className={`hidden lg:block ml-auto w-1.5 h-1.5 rounded-full ${
                        isLightTheme ? 'bg-blue-700' : 'bg-blue-400'
                      }`}
                    />
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Footer Compact Tagline */}
        <div
          className={`hidden lg:flex flex-col gap-1 px-3 py-2.5 rounded-2xl border text-[10px] leading-relaxed ${
            isLightTheme
              ? 'bg-slate-100/80 border-slate-200 text-slate-600'
              : 'bg-zinc-900/60 border-zinc-800/80 text-zinc-500'
          }`}
        >
          <span className={`font-black uppercase tracking-wider ${isLightTheme ? 'text-slate-800' : 'text-zinc-300'}`}>
            AUDIS Desktop & Tablette
          </span>
          <span>Affichage adaptatif automatique multi-écrans.</span>
        </div>
      </aside>

      {/* 2. BOTTOM FLOATING NAV BAR FOR PHONE ONLY (< md) */}
      {showMobileBar && (
        <div 
          className="md:hidden fixed bottom-0 left-0 right-0 z-40 pointer-events-none flex justify-center px-1.5 sm:px-3"
          style={{ paddingBottom: 'max(env(safe-area-inset-bottom), 10px)' }}
        >
          <nav 
            className={`pointer-events-auto w-full max-w-full sm:max-w-2xl h-[68px] rounded-[28px] backdrop-blur-2xl border flex items-center justify-between px-1.5 sm:px-5 py-1.5 transition-all ${
              isLightTheme
                ? 'border-slate-300 shadow-[0_12px_36px_rgba(15,23,42,0.16)]'
                : 'border-zinc-800/90 shadow-[0_12px_40px_rgba(0,0,0,0.65)]'
            }`}
            style={{ backgroundColor: `rgba(${resolvedBgRgb}, 0.94)` }}
          >
            {navItems.map((item) => {
              if (item.isMagic) {
                return (
                  <div key="magic-button" className="relative -top-4 flex flex-col items-center">
                    <motion.button
                      whileHover={{ scale: 1.08 }}
                      whileTap={{ scale: 0.92 }}
                      onClick={handleMagicClick}
                      className="w-14 h-14 rounded-full bg-gradient-to-tr from-blue-600 via-indigo-500 to-purple-600 p-[2px] shadow-[0_8px_25px_rgba(79,70,229,0.55)] cursor-pointer focus:outline-none"
                      aria-label="Publier un service"
                    >
                      <div className="w-full h-full rounded-full bg-gradient-to-tr from-blue-600 to-indigo-600 flex items-center justify-center text-white relative overflow-hidden" style={{ color: '#ffffff' }}>
                        <Plus size={28} strokeWidth={2.6} className="transition-transform group-hover:rotate-90 duration-300" />
                        <Sparkles size={11} className="absolute top-2 right-2 text-yellow-300 animate-pulse" />
                      </div>
                    </motion.button>
                    <span
                      className={`text-[10px] font-bold mt-0.5 tracking-wide ${
                        isLightTheme ? 'text-blue-700' : 'text-blue-400'
                      }`}
                    >
                      Publier
                    </span>
                  </div>
                );
              }

              const Icon = item.icon!;
              const isActive = activeTab === item.id;

              return (
                <button
                  key={item.id}
                  onClick={() => {
                    if (item.id === 'favorites' && !currentUser) {
                      openAuthModal("Connectez-vous pour voir vos annonces favorites");
                      return;
                    }
                    if (item.id === 'messages' && !currentUser) {
                      openAuthModal("Connectez-vous pour accéder à vos messages");
                      return;
                    }
                    setActiveTab(item.id);
                  }}
                  className="relative flex-1 flex flex-col items-center justify-center py-1.5 cursor-pointer focus:outline-none transition-colors"
                >
                  <div className="relative">
                    <Icon
                      size={20}
                      strokeWidth={isActive ? 2.4 : 1.9}
                      className={`transition-colors duration-200 ${
                        isActive
                          ? isLightTheme
                            ? 'text-blue-700'
                            : 'text-blue-400'
                          : isLightTheme
                            ? 'text-slate-700 hover:text-slate-950'
                            : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    />

                    {/* Red Unread Count Badge */}
                    {item.badge && (
                      <span
                        className="absolute -top-1.5 -right-2.5 min-w-[17px] h-[17px] px-1 rounded-full bg-rose-600 border-2 text-[10px] font-extrabold text-white flex items-center justify-center shadow-md animate-bounce"
                        style={{ borderColor: resolvedSurfaceHex, color: '#ffffff' }}
                      >
                        {item.badge}
                      </span>
                    )}
                  </div>

                  <span
                    className={`text-[10px] mt-1 transition-colors ${
                      isActive
                        ? isLightTheme
                          ? 'text-blue-700 font-bold'
                          : 'text-blue-400 font-semibold'
                        : isLightTheme
                          ? 'text-slate-700 font-semibold'
                          : 'text-zinc-400 font-medium'
                    }`}
                  >
                    {item.label}
                  </span>

                  {/* Active pill dot indicator */}
                  {isActive && (
                    <motion.div
                      layoutId="activeTabIndicator"
                      className={`absolute -bottom-1 w-1 h-1 rounded-full ${
                        isLightTheme ? 'bg-blue-700' : 'bg-blue-400'
                      }`}
                      transition={{ type: 'spring', damping: 25, stiffness: 350 }}
                    />
                  )}
                </button>
              );
            })}
          </nav>
        </div>
      )}
    </>
  );
};

export default BottomNav;

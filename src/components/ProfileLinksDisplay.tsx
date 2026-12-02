import React, { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Link2, ChevronDown, AlertCircle } from 'lucide-react';
import { UserProfileLink } from '../types';
import { useTheme } from '../context/ThemeContext';
import {
  normalizeAndValidateProfileUrl,
  sanitizeProfileLinks,
} from '../utils/profileLinks';

interface ProfileLinksDisplayProps {
  links?: UserProfileLink[] | null;
  align?: 'center' | 'left';
  className?: string;
}

export const ProfileLinksDisplay: React.FC<ProfileLinksDisplayProps> = ({
  links,
  align = 'center',
  className = '',
}) => {
  const { isLightTheme } = useTheme();
  const [isExpanded, setIsExpanded] = useState(false);
  const [brokenError, setBrokenError] = useState<string | null>(null);

  const validLinks = useMemo(() => sanitizeProfileLinks(links), [links]);

  // 0 liens = rien du tout (pas de titre, pas d'espace vide)
  if (validLinks.length === 0) {
    return null;
  }

  const firstLink = validLinks[0];
  const extraLinks = validLinks.slice(1);
  const hasMoreLinks = extraLinks.length > 0;

  const linkAccentClass = isLightTheme
    ? 'text-blue-600 hover:text-blue-700'
    : 'text-sky-400 hover:text-sky-300';

  const handleLinkClick = (
    e: React.MouseEvent<HTMLAnchorElement>,
    rawUrl: string
  ) => {
    const check = normalizeAndValidateProfileUrl(rawUrl);
    if (!check.valid || !check.url) {
      e.preventDefault();
      setBrokenError('Ce lien ne marche pas');
      setTimeout(() => setBrokenError(null), 3000);
      return;
    }
    setBrokenError(null);
  };

  return (
    <div
      className={`mt-2 ${
        align === 'center' ? 'flex flex-col items-center text-center' : 'flex flex-col items-start text-left'
      } ${className}`}
    >
      {/* 1er lien toujours visible en entier + bouton "...plus" inline si 2 à 5 liens */}
      <div
        className={`flex flex-wrap items-center gap-x-2.5 gap-y-1 max-w-full ${
          align === 'center' ? 'justify-center' : 'justify-start'
        }`}
      >
        <a
          href={firstLink.url}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => handleLinkClick(e, firstLink.url)}
          className={`inline-flex items-center gap-1.5 text-[13px] font-bold transition-colors hover:underline active:underline cursor-pointer max-w-[230px] ${linkAccentClass}`}
          title={firstLink.url}
        >
          <Link2 size={13} className="shrink-0" />
          <span className="truncate">{firstLink.title}</span>
        </a>

        {hasMoreLinks && (
          <button
            type="button"
            onClick={() => setIsExpanded((prev) => !prev)}
            aria-expanded={isExpanded}
            className={`inline-flex items-center gap-1 text-xs font-semibold transition-colors cursor-pointer px-1.5 py-0.5 rounded-lg ${
              isLightTheme
                ? 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/70'
                : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/70'
            }`}
          >
            <span>...plus</span>
            <ChevronDown
              size={13}
              className={`transition-transform duration-200 ${
                isExpanded ? 'rotate-180' : ''
              }`}
            />
          </button>
        )}
      </div>

      {/* Poche dépliable pour les liens 2 à 5 */}
      <AnimatePresence initial={false}>
        {hasMoreLinks && isExpanded && (
          <motion.div
            initial={{ opacity: 0, height: 0, y: -4 }}
            animate={{ opacity: 1, height: 'auto', y: 0 }}
            exit={{ opacity: 0, height: 0, y: -4 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
            className="overflow-hidden w-full max-w-xs mt-1.5"
          >
            <div
              className={`flex flex-col gap-1.5 py-2 px-3 rounded-xl border ${
                isLightTheme
                  ? 'bg-slate-100/80 border-slate-200'
                  : 'bg-zinc-900/75 border-zinc-800/90'
              } ${align === 'center' ? 'items-center' : 'items-start'}`}
            >
              {extraLinks.map((item) => (
                <a
                  key={item.id}
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => handleLinkClick(e, item.url)}
                  className={`inline-flex items-center gap-1.5 text-[12.5px] font-bold transition-colors hover:underline active:underline cursor-pointer max-w-full ${linkAccentClass}`}
                  title={item.url}
                >
                  <Link2 size={12} className="shrink-0" />
                  <span className="truncate">{item.title}</span>
                </a>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Message d'erreur si lien cassé */}
      <AnimatePresence>
        {brokenError && (
          <motion.p
            initial={{ opacity: 0, y: -2 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-red-400"
          >
            <AlertCircle size={12} />
            <span>{brokenError}</span>
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  );
};

export default ProfileLinksDisplay;

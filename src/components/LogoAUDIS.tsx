import React from 'react';
import { useTheme } from '../context/ThemeContext';

interface LogoAUDISProps {
  className?: string;
  size?: number;
  variant?: 'white' | 'black' | 'auto';
  color?: string;
}

/**
 * Official AUDIS Logo Component.
 * Automatically picks dark logo on light/white themes and white logo on dark themes when variant === 'auto'.
 */
export const LogoAUDIS: React.FC<LogoAUDISProps> = ({ 
  className = "w-8 h-8", 
  size = 32,
  variant = 'auto'
}) => {
  const { isLightTheme } = useTheme();
  const useBlackLogo = variant === 'black' || (variant === 'auto' && isLightTheme);

  const src = useBlackLogo
    ? '/logo-audis-black.png'
    : '/logo-audis-transparent.png';

  return (
    <div 
      className={`relative inline-flex items-center justify-center shrink-0 select-none ${className}`}
      style={{ width: size, height: size }}
    >
      <img
        src={src}
        alt="AUDIS Logo"
        width={size}
        height={size}
        className="w-full h-full object-contain filter drop-shadow-sm transition-transform"
        loading="eager"
        decoding="async"
      />
    </div>
  );
};

export default LogoAUDIS;

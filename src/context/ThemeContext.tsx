import React, { createContext, useContext, useState, useEffect, useMemo } from 'react';
import { ThemeType } from '../types';
import { getRelativeLuminance } from '../components/CustomColorPickerModal';
export { getRelativeLuminance };

const CUSTOM_COLOR_KEY = 'audis_custom_theme_color';

interface ThemeContextType {
  theme: ThemeType;
  setTheme: (theme: ThemeType) => void;
  customColor: string;
  setCustomColor: (hex: string) => void;
  isLightTheme: boolean;
  resolvedBgHex: string;
  resolvedBgRgb: string;
  resolvedSurfaceHex: string;
}

const ThemeContext = createContext<ThemeContextType>({
  theme: 'dark',
  setTheme: () => {},
  customColor: '#7C3AED',
  setCustomColor: () => {},
  isLightTheme: false,
  resolvedBgHex: '#09090b',
  resolvedBgRgb: '9, 9, 11',
  resolvedSurfaceHex: '#18181b'
});

function parseHex(hex: string): [number, number, number] {
  const clean = (hex || '#7C3AED').replace('#', '').trim();
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return [124, 58, 237];
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16)
  ];
}

function mixRgbTuple(
  a: [number, number, number],
  b: [number, number, number],
  weightB: number
): [number, number, number] {
  return [
    Math.round(a[0] * (1 - weightB) + b[0] * weightB),
    Math.round(a[1] * (1 - weightB) + b[1] * weightB),
    Math.round(a[2] * (1 - weightB) + b[2] * weightB)
  ];
}

function tupleToHex([r, g, b]: [number, number, number]): string {
  const toHex = (n: number) => Math.max(0, Math.min(255, n)).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function tupleToRgbString([r, g, b]: [number, number, number]): string {
  return `${r}, ${g}, ${b}`;
}

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [theme, setThemeState] = useState<ThemeType>(() => {
    return (localStorage.getItem('audis_theme') as ThemeType) || 'dark';
  });

  const [customColor, setCustomColorState] = useState<string>(() => {
    return localStorage.getItem(CUSTOM_COLOR_KEY) || '#7C3AED';
  });

  const resolvedTokens = useMemo(() => {
    if (theme === 'light') {
      return {
        isLight: true,
        bgHex: '#f8fafc',
        bgRgb: '248, 250, 252',
        surface1: '#ffffff',
        surface2: '#f1f5f9',
        surface3: '#e2e8f0',
        border: 'rgba(15, 23, 42, 0.16)',
        textPrimary: '#0f172a',
        textSecondary: '#1e293b',
        textMuted: '#475569',
        inputBg: '#ffffff',
        inputBorder: '#cbd5e1',
        accent: '#2563eb',
        accentContrast: '#ffffff'
      };
    }

    if (theme === 'blue') {
      return {
        isLight: false,
        bgHex: '#020617',
        bgRgb: '2, 6, 23',
        surface1: '#0b1329',
        surface2: '#121f42',
        surface3: '#1e293b',
        border: '#1e293b',
        textPrimary: '#f8fafc',
        textSecondary: '#e2e8f0',
        textMuted: '#94a3b8',
        inputBg: '#0b1329',
        inputBorder: '#1e293b',
        accent: '#38bdf8',
        accentContrast: '#020617'
      };
    }

    if (theme === 'crimson') {
      return {
        isLight: false,
        bgHex: '#120205',
        bgRgb: '18, 2, 5',
        surface1: '#24070e',
        surface2: '#3b0e17',
        surface3: '#5b1624',
        border: '#5b1624',
        textPrimary: '#fff1f2',
        textSecondary: '#ffe4e6',
        textMuted: '#fda4af',
        inputBg: '#24070e',
        inputBorder: '#5b1624',
        accent: '#f43f5e',
        accentContrast: '#ffffff'
      };
    }

    if (theme === 'violet') {
      return {
        isLight: false,
        bgHex: '#0a0214',
        bgRgb: '10, 2, 20',
        surface1: '#17062e',
        surface2: '#2a0c4f',
        surface3: '#4c1d95',
        border: '#4c1d95',
        textPrimary: '#faf5ff',
        textSecondary: '#f3e8ff',
        textMuted: '#d8b4fe',
        inputBg: '#17062e',
        inputBorder: '#4c1d95',
        accent: '#a855f7',
        accentContrast: '#ffffff'
      };
    }

    if (theme === 'custom') {
      const rgb = parseHex(customColor);
      const rawLum = getRelativeLuminance(customColor);
      const preliminaryLight = rawLum > 0.20;
      const bgTuple = preliminaryLight
        ? mixRgbTuple(rgb, [248, 250, 252], 0.35)
        : mixRgbTuple(rgb, [9, 9, 11], 0.68);
      const bgHex = tupleToHex(bgTuple);
      const resolvedLum = getRelativeLuminance(bgHex);
      const isLight = resolvedLum > 0.185;

      const surface1Tuple = isLight
        ? mixRgbTuple(rgb, [255, 255, 255], 0.76)
        : mixRgbTuple(rgb, [18, 18, 24], 0.56);
      const surface2Tuple = isLight
        ? mixRgbTuple(rgb, [241, 245, 249], 0.70)
        : mixRgbTuple(rgb, [32, 32, 42], 0.45);
      const surface3Tuple = isLight
        ? mixRgbTuple(rgb, [226, 232, 240], 0.62)
        : mixRgbTuple(rgb, [48, 48, 62], 0.40);

      return {
        isLight,
        bgHex,
        bgRgb: tupleToRgbString(bgTuple),
        surface1: tupleToHex(surface1Tuple),
        surface2: tupleToHex(surface2Tuple),
        surface3: tupleToHex(surface3Tuple),
        border: isLight ? 'rgba(15, 23, 42, 0.16)' : 'rgba(255, 255, 255, 0.16)',
        textPrimary: isLight ? '#0f172a' : '#f8fafc',
        textSecondary: isLight ? '#1e293b' : '#e2e8f0',
        textMuted: isLight ? '#475569' : '#cbd5e1',
        inputBg: isLight ? 'rgba(255, 255, 255, 0.94)' : 'rgba(10, 10, 16, 0.65)',
        inputBorder: isLight ? 'rgba(15, 23, 42, 0.24)' : 'rgba(255, 255, 255, 0.22)',
        accent: customColor,
        accentContrast: isLight ? '#0f172a' : '#ffffff'
      };
    }

    // Default dark theme
    return {
      isLight: false,
      bgHex: '#09090b',
      bgRgb: '9, 9, 11',
      surface1: '#18181b',
      surface2: '#27272a',
      surface3: '#3f3f46',
      border: '#27272a',
      textPrimary: '#f4f4f5',
      textSecondary: '#e4e4e7',
      textMuted: '#a1a1aa',
      inputBg: '#18181b',
      inputBorder: '#3f3f46',
      accent: '#38bdf8',
      accentContrast: '#09090b'
    };
  }, [theme, customColor]);

  useEffect(() => {
    const root = document.documentElement;
    const body = document.body;

    const allThemeClasses = [
      'theme-dark',
      'theme-light',
      'theme-blue',
      'theme-crimson',
      'theme-violet',
      'theme-custom',
      'theme-custom-light',
      'theme-custom-dark',
      'theme-light-mode'
    ];
    root.classList.remove(...allThemeClasses);
    body.classList.remove(...allThemeClasses);

    root.classList.add(`theme-${theme}`);
    body.classList.add(`theme-${theme}`);

    if (theme === 'custom') {
      root.classList.add(resolvedTokens.isLight ? 'theme-custom-light' : 'theme-custom-dark');
      body.classList.add(resolvedTokens.isLight ? 'theme-custom-light' : 'theme-custom-dark');
    }

    if (resolvedTokens.isLight) {
      root.classList.add('theme-light-mode');
      body.classList.add('theme-light-mode');
      root.classList.remove('dark');
      root.setAttribute('data-theme-mode', 'light');
      body.setAttribute('data-theme-mode', 'light');
    } else {
      root.classList.add('dark');
      root.setAttribute('data-theme-mode', 'dark');
      body.setAttribute('data-theme-mode', 'dark');
    }

    root.style.setProperty('--audis-bg', resolvedTokens.bgHex);
    root.style.setProperty('--audis-bg-rgb', resolvedTokens.bgRgb);
    root.style.setProperty('--audis-surface-1', resolvedTokens.surface1);
    root.style.setProperty('--audis-surface-2', resolvedTokens.surface2);
    root.style.setProperty('--audis-surface-3', resolvedTokens.surface3);
    root.style.setProperty('--audis-border', resolvedTokens.border);
    root.style.setProperty('--audis-text-primary', resolvedTokens.textPrimary);
    root.style.setProperty('--audis-text-secondary', resolvedTokens.textSecondary);
    root.style.setProperty('--audis-text-muted', resolvedTokens.textMuted);
    root.style.setProperty('--audis-input-bg', resolvedTokens.inputBg);
    root.style.setProperty('--audis-input-border', resolvedTokens.inputBorder);
    root.style.setProperty('--audis-accent', resolvedTokens.accent);
    root.style.setProperty('--audis-accent-contrast', resolvedTokens.accentContrast);
    root.style.setProperty(
      '--audis-accent-text',
      resolvedTokens.isLight ? '#1d4ed8' : '#38bdf8'
    );

    localStorage.setItem('audis_theme', theme);
    localStorage.setItem(CUSTOM_COLOR_KEY, customColor);
  }, [theme, customColor, resolvedTokens]);

  const setTheme = (newTheme: ThemeType) => {
    setThemeState(newTheme);
  };

  const setCustomColor = (hex: string) => {
    setCustomColorState(hex.toUpperCase());
    setThemeState('custom');
  };

  return (
    <ThemeContext.Provider
      value={{
        theme,
        setTheme,
        customColor,
        setCustomColor,
        isLightTheme: resolvedTokens.isLight,
        resolvedBgHex: resolvedTokens.bgHex,
        resolvedBgRgb: resolvedTokens.bgRgb,
        resolvedSurfaceHex: resolvedTokens.surface1
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = () => useContext(ThemeContext);

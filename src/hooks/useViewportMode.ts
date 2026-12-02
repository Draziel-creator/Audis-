import { useState, useEffect } from 'react';

export type ViewportDeviceType = 'phone' | 'tablet' | 'desktop';

export interface ViewportMode {
  width: number;
  deviceType: ViewportDeviceType;
  isPhone: boolean;
  isTablet: boolean;
  isDesktop: boolean;
  /** True on both tablet (>= 768px) and PC/desktop (>= 1024px) */
  isWideScreen: boolean;
}

const getViewportMode = (): ViewportMode => {
  if (typeof window === 'undefined') {
    return {
      width: 390,
      deviceType: 'phone',
      isPhone: true,
      isTablet: false,
      isDesktop: false,
      isWideScreen: false,
    };
  }

  const width = window.innerWidth;
  const isPhone = width < 768;
  const isTablet = width >= 768 && width < 1024;
  const isDesktop = width >= 1024;
  const deviceType: ViewportDeviceType = isDesktop ? 'desktop' : isTablet ? 'tablet' : 'phone';

  return {
    width,
    deviceType,
    isPhone,
    isTablet,
    isDesktop,
    isWideScreen: width >= 768,
  };
};

/**
 * Détection automatique et réactive de l'appareil selon la largeur d'écran :
 * - < 768px : Téléphone (1 colonne, nav bar en bas)
 * - 768px à 1023px : Tablette (2 colonnes, nav bar verticale à gauche)
 * - >= 1024px : PC / Grand écran (2 colonnes, nav bar verticale complète à gauche)
 */
export const useViewportMode = (): ViewportMode => {
  const [viewport, setViewport] = useState<ViewportMode>(getViewportMode);

  useEffect(() => {
    const update = () => {
      const next = getViewportMode();
      setViewport((prev) =>
        prev.width === next.width && prev.deviceType === next.deviceType ? prev : next
      );
    };

    update();
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
    };
  }, []);

  return viewport;
};

export default useViewportMode;

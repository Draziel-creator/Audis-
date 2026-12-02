import React from 'react';

interface JokaWatermarkOverlayProps {
  visible?: boolean;
  compact?: boolean;
}

/**
 * In-app video playback is strictly clean without any watermark overlay.
 * The animated AUDIS signature is added exclusively when downloading a video
 * whose owner enabled the download signature switch.
 */
export const JokaWatermarkOverlay: React.FC<JokaWatermarkOverlayProps> = () => {
  return null;
};

export default JokaWatermarkOverlay;

import React, { useState, useRef } from 'react';
import { X, Play, Pause, Volume2, VolumeX, Download, Loader2 } from 'lucide-react';
import { getShapeById, getShapeMaskStyle } from './VideoShapesData';
import { downloadChatMedia } from '../utils/mediaDownload';

export interface ShapeVideoPlayerModalProps {
  isOpen: boolean;
  videoUrl: string;
  shapeId: string;
  senderName?: string;
  fileName?: string;
  onClose: () => void;
  onToast?: (text: string, type?: 'ok' | 'err') => void;
}

export const ShapeVideoPlayerModal: React.FC<ShapeVideoPlayerModalProps> = ({
  isOpen,
  videoUrl,
  shapeId,
  senderName,
  fileName,
  onClose,
  onToast
}) => {
  const [isPlaying, setIsPlaying] = useState(true);
  const [isMuted, setIsMuted] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  if (!isOpen || !videoUrl) return null;

  const shape = getShapeById(shapeId);

  const togglePlay = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      v.play().catch(() => {});
      setIsPlaying(true);
    } else {
      v.pause();
      setIsPlaying(false);
    }
  };

  const toggleMute = () => {
    const v = videoRef.current;
    if (!v) return;
    v.muted = !v.muted;
    setIsMuted(v.muted);
  };

  const handleDownload = async () => {
    if (downloading) return;
    setDownloading(true);
    const res = await downloadChatMedia({
      url: videoUrl,
      kind: 'video',
      fileName: fileName || `AUDIS_video_${shapeId}_${Date.now()}.webm`
    });
    setDownloading(false);
    if (res.ok) {
      onToast?.(res.label || 'Vidéo enregistrée', 'ok');
    } else {
      onToast?.(res.error || 'Téléchargement impossible.', 'err');
    }
  };

  return (
    <div
      className="fixed inset-0 z-[75] bg-black/95 backdrop-blur-md flex flex-col animate-in fade-in"
      onClick={onClose}
    >
      {/* Top Bar */}
      <header
        className="flex items-center justify-between px-4 py-3 bg-gradient-to-b from-black/80 to-transparent"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-zinc-900 border border-zinc-700 text-white hover:bg-zinc-800 flex items-center justify-center cursor-pointer"
            title="Fermer"
          >
            <X size={18} />
          </button>
          <div className="min-w-0">
            <p className="text-xs font-bold text-white truncate">
              {senderName || 'Audio-Vidéo AUDIS'}
            </p>
            <p className="text-[10px] text-zinc-400 truncate">
              Forme : {shape?.name || shapeId}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleDownload}
          disabled={downloading}
          className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
        >
          {downloading ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
          <span>Télécharger</span>
        </button>
      </header>

      {/* Center Shaped Video */}
      <div
        className="flex-1 flex flex-col items-center justify-center p-4 gap-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          onClick={togglePlay}
          className="relative w-72 h-72 sm:w-96 sm:h-96 cursor-pointer flex items-center justify-center"
        >
          <div
            className="w-full h-full bg-zinc-900 overflow-hidden"
            style={getShapeMaskStyle(shapeId)}
          >
            <video
              ref={videoRef}
              src={videoUrl}
              autoPlay
              loop
              playsInline
              onEnded={() => setIsPlaying(false)}
              className="w-full h-full object-cover"
            />
          </div>

          {shape && (
            <svg
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              className="pointer-events-none absolute inset-0 w-full h-full"
            >
              <path d={shape.path} fill="none" stroke="#60a5fa" strokeWidth="2" />
            </svg>
          )}

          {!isPlaying && (
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <div className="w-16 h-16 rounded-full bg-black/70 border border-white/30 flex items-center justify-center text-white shadow-2xl">
                <Play size={28} className="ml-1 fill-white" />
              </div>
            </div>
          )}
        </div>

        {/* Bottom Controls */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={togglePlay}
            className="px-4 py-2 rounded-2xl bg-zinc-900 border border-zinc-700 text-white text-xs font-bold flex items-center gap-2 hover:bg-zinc-800 cursor-pointer"
          >
            {isPlaying ? <Pause size={16} /> : <Play size={16} />}
            <span>{isPlaying ? 'Pause' : 'Lire'}</span>
          </button>

          <button
            type="button"
            onClick={toggleMute}
            className="p-2.5 rounded-2xl bg-zinc-900 border border-zinc-700 text-white hover:bg-zinc-800 cursor-pointer"
            title={isMuted ? 'Activer le son' : 'Couper le son'}
          >
            {isMuted ? <VolumeX size={16} /> : <Volume2 size={16} />}
          </button>
        </div>
      </div>
    </div>
  );
};

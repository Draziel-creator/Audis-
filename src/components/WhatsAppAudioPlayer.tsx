import React, { useEffect, useRef, useState } from 'react';
import { Play, Pause, Mic, Check, CheckCheck } from 'lucide-react';

export interface WhatsAppAudioPlayerProps {
  src: string;
  duration?: number;
  senderName?: string;
  senderPhoto?: string;
  isOwn?: boolean;
  isRead?: boolean;
  compact?: boolean;
  slim?: boolean;
  onPlayStart?: () => void;
  onPlayEnd?: () => void;
  className?: string;
}

const SPEED_STEPS = [1, 1.5, 2, 3, 4] as const;
const WAVE_BAR_COUNT = 28;
const STATIC_BAR_HEIGHTS = [
  28, 42, 65, 38, 82, 54, 92, 46, 70, 34, 88, 60, 44, 76,
  95, 52, 36, 68, 84, 48, 72, 39, 90, 58, 42, 66, 48, 30
];

function formatAudioTime(seconds?: number): string {
  if (!seconds || !Number.isFinite(seconds) || seconds < 0) return '0:00';
  const totalSec = Math.floor(seconds);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export const WhatsAppAudioPlayer: React.FC<WhatsAppAudioPlayerProps> = ({
  src,
  duration = 0,
  senderName = 'Audio',
  senderPhoto,
  isOwn = false,
  isRead = false,
  compact = false,
  slim = false,
  onPlayStart,
  onPlayEnd,
  className = ''
}) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const rafRef = useRef<number | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [speedIndex, setSpeedIndex] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [totalDuration, setTotalDuration] = useState<number>(duration || 0);
  const [hasError, setHasError] = useState(false);

  const playbackRate = SPEED_STEPS[speedIndex];

  useEffect(() => {
    setHasError(false);
    setIsPlaying(false);
    setCurrentTime(0);
    setTotalDuration(duration || 0);
  }, [src, duration]);

  useEffect(() => {
    const audio = audioRef.current;
    if (audio) {
      audio.playbackRate = playbackRate;
    }
  }, [playbackRate]);

  useEffect(() => {
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (audioRef.current) {
        audioRef.current.pause();
      }
    };
  }, []);

  const syncProgress = () => {
    const audio = audioRef.current;
    if (!audio) return;
    setCurrentTime(audio.currentTime || 0);
    if (!audio.paused && !audio.ended) {
      rafRef.current = requestAnimationFrame(syncProgress);
    }
  };

  const togglePlay = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const audio = audioRef.current;
    if (!audio || !src) return;

    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      onPlayEnd?.();
    } else {
      try {
        setHasError(false);
        audio.playbackRate = playbackRate;
        await audio.play();
        setIsPlaying(true);
        onPlayStart?.();
        rafRef.current = requestAnimationFrame(syncProgress);
      } catch (err) {
        console.warn('[WhatsAppAudioPlayer] Playback error:', err);
        setHasError(true);
        setIsPlaying(false);
      }
    }
  };

  const cycleSpeed = (e: React.MouseEvent) => {
    e.stopPropagation();
    setSpeedIndex((prev) => (prev + 1) % SPEED_STEPS.length);
  };

  const handleSeek = (e: React.MouseEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const audio = audioRef.current;
    const effectiveDur =
      audio && Number.isFinite(audio.duration) && audio.duration > 0
        ? audio.duration
        : totalDuration;
    if (!audio || !effectiveDur || effectiveDur <= 0) return;

    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    audio.currentTime = ratio * effectiveDur;
    setCurrentTime(audio.currentTime);
  };

  const effectiveDuration =
    audioRef.current && Number.isFinite(audioRef.current.duration) && audioRef.current.duration > 0
      ? audioRef.current.duration
      : totalDuration;

  const progressRatio =
    effectiveDuration > 0 ? Math.min(1, Math.max(0, currentTime / effectiveDuration)) : 0;
  const activeBars = Math.round(progressRatio * WAVE_BAR_COUNT);
  const displayTime = isPlaying || currentTime > 0 ? currentTime : effectiveDuration;

  const activeBarColor = isOwn ? 'bg-emerald-300' : 'bg-blue-400';
  const inactiveBarColor = isOwn ? 'bg-white/30' : 'bg-zinc-600';

  if (slim) {
    return (
      <div
        className={`flex items-center gap-2 select-none h-8 min-w-[175px] max-w-[235px] ${className}`}
        onClick={(e) => e.stopPropagation()}
      >
        <audio
          ref={audioRef}
          src={src}
          preload="metadata"
          onLoadedMetadata={(e) => {
            const d = e.currentTarget.duration;
            if (Number.isFinite(d) && d > 0) {
              setTotalDuration(d);
            }
          }}
          onTimeUpdate={(e) => {
            setCurrentTime(e.currentTarget.currentTime || 0);
          }}
          onEnded={() => {
            setIsPlaying(false);
            setCurrentTime(0);
            if (rafRef.current) cancelAnimationFrame(rafRef.current);
            onPlayEnd?.();
          }}
          onPause={() => {
            setIsPlaying(false);
            if (rafRef.current) cancelAnimationFrame(rafRef.current);
          }}
          onError={() => {
            setHasError(true);
            setIsPlaying(false);
          }}
        />

        <button
          type="button"
          onClick={togglePlay}
          aria-label={isPlaying ? 'Mettre en pause le message vocal' : 'Lire le message vocal'}
          className="w-7 h-7 rounded-full flex items-center justify-center shrink-0 transition-transform active:scale-90 cursor-pointer bg-blue-500 hover:bg-blue-400 text-white"
        >
          {isPlaying ? (
            <Pause size={12} className="fill-current" />
          ) : (
            <Play size={12} className="fill-current ml-0.5" />
          )}
        </button>

        <div
          onClick={handleSeek}
          role="slider"
          aria-label="Progression du vocal"
          aria-valuemin={0}
          aria-valuemax={Math.round(effectiveDuration || 0)}
          aria-valuenow={Math.round(currentTime)}
          className="flex-1 min-w-0 h-4 flex items-center gap-[1.5px] cursor-pointer"
        >
          {STATIC_BAR_HEIGHTS.slice(0, 20).map((heightPct, idx) => {
            const threshold = Math.round(progressRatio * 20);
            const isActive = idx < threshold;
            return (
              <span
                key={idx}
                style={{ height: `${Math.max(22, Math.min(82, heightPct * 0.8))}%` }}
                className={`flex-1 rounded-full transition-colors duration-100 ${
                  isActive ? 'bg-blue-400' : 'bg-zinc-600'
                }`}
              />
            );
          })}
        </div>

        <span className="text-[10px] font-semibold tabular-nums text-zinc-400 shrink-0">
          {hasError ? 'Erreur' : formatAudioTime(displayTime)}
        </span>

        <button
          type="button"
          onClick={cycleSpeed}
          title="Changer la vitesse de lecture"
          className="px-1.5 py-0.5 rounded-full text-[9px] font-extrabold tabular-nums bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700 cursor-pointer shrink-0"
        >
          {playbackRate}x
        </button>
      </div>
    );
  }

  return (
    <div
      className={`flex items-center gap-2.5 select-none ${
        compact ? 'min-w-[215px] max-w-[270px]' : 'min-w-[245px] max-w-[310px]'
      } ${className}`}
      onClick={(e) => e.stopPropagation()}
    >
      <audio
        ref={audioRef}
        src={src}
        preload="metadata"
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) {
            setTotalDuration(d);
          }
        }}
        onTimeUpdate={(e) => {
          setCurrentTime(e.currentTarget.currentTime || 0);
        }}
        onEnded={() => {
          setIsPlaying(false);
          setCurrentTime(0);
          if (rafRef.current) cancelAnimationFrame(rafRef.current);
          onPlayEnd?.();
        }}
        onPause={() => {
          setIsPlaying(false);
          if (rafRef.current) cancelAnimationFrame(rafRef.current);
        }}
        onError={() => {
          setHasError(true);
          setIsPlaying(false);
        }}
      />

      {/* Play / Pause Button (>= 44px touch target) */}
      <button
        type="button"
        onClick={togglePlay}
        aria-label={isPlaying ? 'Mettre en pause le message vocal' : 'Lire le message vocal'}
        className={`w-11 h-11 rounded-full flex items-center justify-center shrink-0 transition-transform active:scale-95 cursor-pointer ${
          isOwn
            ? 'bg-white/20 hover:bg-white/30 text-white'
            : 'bg-emerald-500 hover:bg-emerald-400 text-black'
        }`}
      >
        {isPlaying ? (
          <Pause size={18} className="fill-current" />
        ) : (
          <Play size={18} className="fill-current ml-0.5" />
        )}
      </button>

      {/* Waveform + Timing Row */}
      <div className="flex-1 min-w-0 flex flex-col gap-1">
        <div
          onClick={handleSeek}
          role="slider"
          aria-label="Progression du vocal"
          aria-valuemin={0}
          aria-valuemax={Math.round(effectiveDuration || 0)}
          aria-valuenow={Math.round(currentTime)}
          className="h-7 flex items-center gap-[2px] cursor-pointer"
        >
          {STATIC_BAR_HEIGHTS.map((heightPct, idx) => {
            const isActive = idx < activeBars;
            return (
              <span
                key={idx}
                style={{ height: `${heightPct}%` }}
                className={`flex-1 rounded-full transition-colors duration-100 ${
                  isActive ? activeBarColor : inactiveBarColor
                }`}
              />
            );
          })}
        </div>

        <div className="flex items-center justify-between gap-2 text-[10px] leading-none">
          <span
            className={`font-semibold tabular-nums ${
              isOwn ? 'text-white/85' : 'text-zinc-400'
            }`}
          >
            {hasError ? 'Audio indisponible' : formatAudioTime(displayTime)}
          </span>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={cycleSpeed}
              title="Changer la vitesse de lecture"
              className={`min-h-[26px] min-w-[34px] px-1.5 py-0.5 rounded-full text-[10px] font-extrabold tabular-nums transition-colors cursor-pointer ${
                isOwn
                  ? 'bg-black/25 hover:bg-black/40 text-white'
                  : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700'
              }`}
            >
              {playbackRate}x
            </button>

            {isOwn && (
              <span className="inline-flex items-center">
                {isRead ? (
                  <CheckCheck size={13} className="text-sky-300" />
                ) : (
                  <Check size={13} className="text-white/70" />
                )}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Avatar + Mic Indicator (WhatsApp style) */}
      {!compact && (
        <div className="relative shrink-0">
          {senderPhoto ? (
            <img
              src={senderPhoto}
              alt={senderName}
              className="w-9 h-9 rounded-full object-cover border border-white/15 bg-zinc-800"
            />
          ) : (
            <div className="w-9 h-9 rounded-full bg-zinc-800 border border-zinc-700 flex items-center justify-center text-xs font-bold text-zinc-200">
              {senderName?.charAt(0)?.toUpperCase() || 'A'}
            </div>
          )}
          <span
            className={`absolute -bottom-0.5 -left-1 w-4 h-4 rounded-full flex items-center justify-center border ${
              isOwn
                ? 'bg-emerald-500 border-emerald-700 text-black'
                : 'bg-emerald-500 border-zinc-900 text-black'
            }`}
          >
            <Mic size={9} strokeWidth={2.8} />
          </span>
        </div>
      )}
    </div>
  );
};

export default WhatsAppAudioPlayer;

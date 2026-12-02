import React, { useState, useRef, useEffect } from 'react';
import {
  X,
  Download,
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  ZoomOut,
  CheckCircle2,
  AlertCircle,
  Loader2
} from 'lucide-react';
import { downloadChatMedia } from '../utils/mediaDownload';

export interface ViewerImageItem {
  id: string;
  url: string;
  isGif?: boolean;
  caption?: string;
  senderName?: string;
  timeLabel?: string;
  fileName?: string;
}

export interface ChatMediaViewerModalProps {
  isOpen: boolean;
  images: ViewerImageItem[];
  initialIndex: number;
  onClose: () => void;
  onDownloaded?: (ok: boolean, msg: string) => void;
}

export const ChatMediaViewerModal: React.FC<ChatMediaViewerModalProps> = ({
  isOpen,
  images,
  initialIndex,
  onClose,
  onDownloaded
}) => {
  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [downloading, setDownloading] = useState(false);
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const lastTapRef = useRef<number>(0);
  const pinchStartDistRef = useRef<number | null>(null);
  const pinchStartScaleRef = useRef<number>(1);
  const dragStartRef = useRef<{ x: number; y: number; initX: number; initY: number; time: number } | null>(null);

  useEffect(() => {
    setCurrentIndex(Math.max(0, Math.min(initialIndex, Math.max(0, images.length - 1))));
    setScale(1);
    setOffset({ x: 0, y: 0 });
    setToast(null);
  }, [initialIndex, isOpen, images.length]);

  if (!isOpen || images.length === 0) return null;

  const activeItem = images[currentIndex] || images[0];

  const resetZoom = () => {
    setScale(1);
    setOffset({ x: 0, y: 0 });
  };

  const goPrev = () => {
    if (currentIndex > 0) {
      setCurrentIndex((i) => i - 1);
      resetZoom();
    }
  };

  const goNext = () => {
    if (currentIndex < images.length - 1) {
      setCurrentIndex((i) => i + 1);
      resetZoom();
    }
  };

  const handleDownload = async () => {
    if (!activeItem?.url || downloading) return;
    setDownloading(true);
    setToast(null);
    const res = await downloadChatMedia({
      url: activeItem.url,
      kind: 'image',
      fileName: activeItem.fileName
    });
    setDownloading(false);
    if (res.ok) {
      setToast({ type: 'ok', text: res.label });
      if (onDownloaded) onDownloaded(true, res.label);
      setTimeout(() => setToast(null), 3000);
    } else {
      const errText = res.error || 'Téléchargement impossible.';
      setToast({ type: 'err', text: errText });
      if (onDownloaded) onDownloaded(false, errText);
    }
  };

  const getDistance = (t1: React.Touch, t2: React.Touch) => {
    const dx = t1.clientX - t2.clientX;
    const dy = t1.clientY - t2.clientY;
    return Math.hypot(dx, dy);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      pinchStartDistRef.current = getDistance(e.touches[0], e.touches[1]);
      pinchStartScaleRef.current = scale;
      dragStartRef.current = null;
      return;
    }

    if (e.touches.length === 1) {
      const now = Date.now();
      if (now - lastTapRef.current < 260) {
        if (scale > 1.1) {
          resetZoom();
        } else {
          setScale(2.4);
          setOffset({ x: 0, y: 0 });
        }
        lastTapRef.current = 0;
        return;
      }
      lastTapRef.current = now;

      dragStartRef.current = {
        x: e.touches[0].clientX,
        y: e.touches[0].clientY,
        initX: offset.x,
        initY: offset.y,
        time: now
      };
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length === 2 && pinchStartDistRef.current) {
      const dist = getDistance(e.touches[0], e.touches[1]);
      const ratio = dist / pinchStartDistRef.current;
      const nextScale = Math.max(1, Math.min(4, pinchStartScaleRef.current * ratio));
      setScale(nextScale);
      if (nextScale <= 1.02) {
        setOffset({ x: 0, y: 0 });
      }
      return;
    }

    if (e.touches.length === 1 && dragStartRef.current) {
      const dx = e.touches[0].clientX - dragStartRef.current.x;
      const dy = e.touches[0].clientY - dragStartRef.current.y;
      if (scale > 1.05) {
        setOffset({
          x: dragStartRef.current.initX + dx,
          y: dragStartRef.current.initY + dy
        });
      }
    }
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (pinchStartDistRef.current && e.touches.length < 2) {
      pinchStartDistRef.current = null;
    }

    if (dragStartRef.current && e.changedTouches.length === 1 && scale <= 1.05) {
      const dx = e.changedTouches[0].clientX - dragStartRef.current.x;
      const dy = e.changedTouches[0].clientY - dragStartRef.current.y;
      const absX = Math.abs(dx);
      const absY = Math.abs(dy);

      if (absX > 55 && absX > absY * 1.2) {
        if (dx < 0) goNext();
        else goPrev();
      } else if (dy > 90 && absY > absX * 1.3) {
        onClose();
      }
    }
    dragStartRef.current = null;
  };

  return (
    <div
      className="fixed inset-0 z-[70] bg-black/97 backdrop-blur-md flex flex-col select-none animate-in fade-in"
      onClick={() => {
        if (scale <= 1.05) onClose();
      }}
    >
      {/* Top Bar */}
      <header
        className="relative z-20 flex items-center justify-between px-3 py-3 bg-gradient-to-b from-black/90 to-transparent"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-zinc-900/80 border border-zinc-700/80 text-white hover:bg-zinc-800 flex items-center justify-center cursor-pointer"
            title="Fermer"
          >
            <X size={18} />
          </button>
          <div className="min-w-0">
            <p className="text-xs font-bold text-white truncate flex items-center gap-1.5">
              <span>{activeItem.senderName || 'Image AUDIS'}</span>
              {activeItem.isGif && (
                <span className="px-1.5 py-0.5 rounded bg-zinc-800 border border-zinc-700 text-[9px] font-black text-white tracking-wider">
                  GIF
                </span>
              )}
            </p>
            <p className="text-[10px] text-zinc-400">
              {activeItem.timeLabel ? `${activeItem.timeLabel} • ` : ''}
              {currentIndex + 1} / {images.length}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              const next = Math.max(1, Number((scale - 0.5).toFixed(2)));
              setScale(next);
              if (next <= 1) setOffset({ x: 0, y: 0 });
            }}
            className="p-2 rounded-xl bg-zinc-900/80 border border-zinc-800 text-zinc-300 hover:text-white cursor-pointer"
            title="Dézoomer"
          >
            <ZoomOut size={15} />
          </button>
          <button
            type="button"
            onClick={() => setScale((s) => Math.min(4, Number((s + 0.5).toFixed(2))))}
            className="p-2 rounded-xl bg-zinc-900/80 border border-zinc-800 text-zinc-300 hover:text-white cursor-pointer"
            title="Zoomer"
          >
            <ZoomIn size={15} />
          </button>
          <button
            type="button"
            onClick={handleDownload}
            disabled={downloading}
            className="px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-xs font-bold flex items-center gap-1.5 shadow-lg cursor-pointer"
            title="Télécharger l'image"
          >
            {downloading ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
            <span>Télécharger</span>
          </button>
        </div>
      </header>

      {/* Toast Feedback */}
      {toast && (
        <div
          onClick={(e) => e.stopPropagation()}
          className={`mx-auto mt-1 z-30 px-3.5 py-2 rounded-full text-xs font-bold flex items-center gap-2 shadow-xl ${
            toast.type === 'ok'
              ? 'bg-emerald-600 text-white'
              : 'bg-rose-600 text-white'
          }`}
        >
          {toast.type === 'ok' ? <CheckCircle2 size={14} /> : <AlertCircle size={14} />}
          <span>{toast.text}</span>
        </div>
      )}

      {/* Main Zoomable Image Canvas */}
      <div
        className="flex-1 relative flex items-center justify-center overflow-hidden touch-none"
        onClick={(e) => e.stopPropagation()}
        onDoubleClick={() => {
          if (scale > 1.1) resetZoom();
          else setScale(2.3);
        }}
        onWheel={(e) => {
          const delta = e.deltaY < 0 ? 0.25 : -0.25;
          const next = Math.max(1, Math.min(4, Number((scale + delta).toFixed(2))));
          setScale(next);
          if (next <= 1) setOffset({ x: 0, y: 0 });
        }}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
      >
        <img
          src={activeItem.url}
          alt="Image plein écran"
          draggable={false}
          style={{
            transform: `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${scale})`,
            transition: pinchStartDistRef.current || dragStartRef.current ? 'none' : 'transform 160ms ease-out'
          }}
          className="max-w-full max-h-full object-contain select-none pointer-events-none"
        />

        {/* Desktop Left/Right Arrows */}
        {currentIndex > 0 && (
          <button
            type="button"
            onClick={goPrev}
            className="hidden sm:flex absolute left-4 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-zinc-900/80 border border-zinc-700 text-white hover:bg-zinc-800 items-center justify-center cursor-pointer shadow-xl"
            title="Image précédente"
          >
            <ChevronLeft size={20} />
          </button>
        )}
        {currentIndex < images.length - 1 && (
          <button
            type="button"
            onClick={goNext}
            className="hidden sm:flex absolute right-4 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-zinc-900/80 border border-zinc-700 text-white hover:bg-zinc-800 items-center justify-center cursor-pointer shadow-xl"
            title="Image suivante"
          >
            <ChevronRight size={20} />
          </button>
        )}
      </div>

      {/* Bottom Thumbnail Strip if multiple images */}
      {images.length > 1 && (
        <div
          className="relative z-20 px-4 py-3 flex items-center justify-center gap-2 overflow-x-auto bg-gradient-to-t from-black/90 to-transparent"
          onClick={(e) => e.stopPropagation()}
        >
          {images.map((img, idx) => (
            <button
              key={img.id || idx}
              type="button"
              onClick={() => {
                setCurrentIndex(idx);
                resetZoom();
              }}
              className={`w-11 h-11 rounded-lg overflow-hidden border-2 transition-all shrink-0 cursor-pointer ${
                idx === currentIndex ? 'border-blue-500 scale-105' : 'border-zinc-700 opacity-60 hover:opacity-100'
              }`}
            >
              <img src={img.url} alt="" className="w-full h-full object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

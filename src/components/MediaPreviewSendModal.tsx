import React, { useState, useEffect } from 'react';
import { X, Send, Eye, FileText, Film, Image as ImageIcon, Loader2 } from 'lucide-react';

export interface MediaPreviewSendModalProps {
  isOpen: boolean;
  file: File | null;
  mediaKind: 'image' | 'video' | 'file';
  isGif?: boolean;
  initialCaption?: string;
  sending?: boolean;
  recipientLabel?: string;
  onClose: () => void;
  onSend: (options: { file: File; caption: string; viewOnce: boolean }) => void;
}

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '0 Ko';
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} Mo`;
}

export const MediaPreviewSendModal: React.FC<MediaPreviewSendModalProps> = ({
  isOpen,
  file,
  mediaKind,
  isGif = false,
  initialCaption = '',
  sending = false,
  recipientLabel,
  onClose,
  onSend
}) => {
  const [caption, setCaption] = useState(initialCaption);
  const [viewOnce, setViewOnce] = useState(false); // Always UNCHECKED by default
  const [localUrl, setLocalUrl] = useState<string | null>(null);

  useEffect(() => {
    setCaption(initialCaption || '');
    setViewOnce(false); // Reset to unchecked every time modal opens
  }, [file, isOpen, initialCaption]);

  useEffect(() => {
    if (!file || !isOpen) {
      setLocalUrl(null);
      return;
    }
    if (mediaKind === 'image' || mediaKind === 'video') {
      const url = URL.createObjectURL(file);
      setLocalUrl(url);
      return () => {
        try {
          URL.revokeObjectURL(url);
        } catch {}
      };
    }
    setLocalUrl(null);
  }, [file, mediaKind, isOpen]);

  if (!isOpen || !file) return null;

  const canUseViewOnce = mediaKind === 'image' || mediaKind === 'video';
  const ext = file.name.split('.').pop()?.toUpperCase() || 'FICHIER';

  return (
    <div
      className="fixed inset-0 z-[75] bg-black/95 backdrop-blur-md flex flex-col animate-in fade-in"
      onClick={() => {
        if (!sending) onClose();
      }}
    >
      {/* Top Bar */}
      <header
        className="px-4 py-3 flex items-center justify-between border-b border-zinc-800/80 bg-zinc-950/90 shrink-0"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            disabled={sending}
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-zinc-900 border border-zinc-700 text-white hover:bg-zinc-800 flex items-center justify-center cursor-pointer"
            title="Annuler"
          >
            <X size={18} />
          </button>
          <div className="min-w-0">
            <p className="text-xs font-bold text-white truncate flex items-center gap-1.5">
              {mediaKind === 'image' ? (
                <ImageIcon size={14} className="text-blue-400 shrink-0" />
              ) : mediaKind === 'video' ? (
                <Film size={14} className="text-purple-400 shrink-0" />
              ) : (
                <FileText size={14} className="text-emerald-400 shrink-0" />
              )}
              <span>
                {isGif
                  ? 'Aperçu du GIF'
                  : mediaKind === 'image'
                  ? 'Aperçu de la photo'
                  : mediaKind === 'video'
                  ? 'Aperçu de la vidéo'
                  : 'Aperçu du fichier'}
              </span>
            </p>
            {recipientLabel && (
              <p className="text-[10px] text-zinc-400 truncate">Pour {recipientLabel}</p>
            )}
          </div>
        </div>

        {isGif && (
          <span className="px-2 py-0.5 rounded-lg bg-zinc-800 border border-zinc-700 text-[10px] font-black text-white tracking-wider">
            GIF
          </span>
        )}
      </header>

      {/* Preview Canvas */}
      <div
        className="flex-1 flex items-center justify-center p-4 overflow-hidden min-h-0"
        onClick={(e) => e.stopPropagation()}
      >
        {mediaKind === 'image' && localUrl && (
          <div className="relative max-w-full max-h-full flex items-center justify-center">
            <img
              src={localUrl}
              alt="Aperçu avant envoi"
              className="max-w-full max-h-[65vh] object-contain rounded-2xl shadow-2xl"
            />
            {isGif && (
              <span className="absolute bottom-3 left-3 px-2 py-0.5 rounded bg-black/75 text-[10px] font-extrabold text-white tracking-wider">
                GIF
              </span>
            )}
          </div>
        )}

        {mediaKind === 'video' && localUrl && (
          <video
            src={localUrl}
            controls
            playsInline
            className="max-w-full max-h-[65vh] rounded-2xl bg-black shadow-2xl"
          />
        )}

        {mediaKind === 'file' && (
          <div className="w-full max-w-sm rounded-3xl bg-zinc-900 border border-zinc-800 p-6 flex flex-col items-center text-center gap-3 shadow-2xl">
            <div className="w-16 h-16 rounded-2xl bg-blue-600/20 border border-blue-500/40 flex flex-col items-center justify-center text-blue-400">
              <FileText size={28} />
              <span className="text-[9px] font-black tracking-wider mt-0.5">{ext.slice(0, 5)}</span>
            </div>
            <div className="min-w-0 w-full">
              <p className="text-sm font-bold text-white break-words">{file.name}</p>
              <p className="text-xs text-zinc-400 mt-1">{formatBytes(file.size)}</p>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Controls: View Once (ONLY image/video) + Caption + Send */}
      <footer
        className="p-3 sm:p-4 bg-zinc-950/95 border-t border-zinc-800 space-y-2.5 shrink-0"
        onClick={(e) => e.stopPropagation()}
      >
        {canUseViewOnce && (
          <label className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-2xl bg-zinc-900 border border-zinc-800 cursor-pointer select-none hover:border-zinc-700 transition-colors">
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                className={`w-6 h-6 rounded-full border-2 flex items-center justify-center text-[11px] font-black transition-colors ${
                  viewOnce
                    ? 'border-emerald-400 bg-emerald-500/20 text-emerald-300'
                    : 'border-zinc-500 text-zinc-400'
                }`}
              >
                1
              </span>
              <div className="min-w-0">
                <p className="text-xs font-bold text-white flex items-center gap-1.5">
                  <span>Vue unique</span>
                  <Eye size={13} className={viewOnce ? 'text-emerald-400' : 'text-zinc-500'} />
                </p>
                <p className="text-[10px] text-zinc-400 truncate">
                  Voir une seule fois • téléchargement et capture bloqués
                </p>
              </div>
            </div>
            <input
              type="checkbox"
              checked={viewOnce}
              onChange={(e) => setViewOnce(e.target.checked)}
              className="w-4 h-4 accent-emerald-500 cursor-pointer shrink-0"
            />
          </label>
        )}

        <div className="flex items-center gap-2">
          <input
            type="text"
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !sending) {
                e.preventDefault();
                onSend({ file, caption: caption.trim(), viewOnce: canUseViewOnce ? viewOnce : false });
              }
            }}
            placeholder="Ajouter une légende..."
            className="flex-1 px-4 py-2.5 rounded-2xl bg-zinc-900 border border-zinc-800 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-blue-500"
          />

          <button
            type="button"
            disabled={sending}
            onClick={() =>
              onSend({ file, caption: caption.trim(), viewOnce: canUseViewOnce ? viewOnce : false })
            }
            className="px-4 py-2.5 rounded-2xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-xs font-bold flex items-center gap-2 shadow-xl cursor-pointer shrink-0"
          >
            {sending ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
            <span>Envoyer</span>
          </button>
        </div>
      </footer>
    </div>
  );
};

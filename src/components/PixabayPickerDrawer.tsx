import React, { useState, useEffect, useCallback } from 'react';
import { X, Search, Image as ImageIcon, Film, Loader2, Check, Layers, Plus } from 'lucide-react';
import {
  PIXABAY_CATEGORIES,
  PixabayImageItem,
  PixabayVideoItem,
  searchPixabayImages,
  searchPixabayVideos
} from '../services/pixabayService';

export type StudioLibraryInsertMode = 'sequence' | 'overlay' | 'thumbnail';

export interface StudioLibrarySelection {
  kind: 'image' | 'video';
  url: string;
  mode: StudioLibraryInsertMode;
  label?: string;
}

interface PixabayPickerDrawerProps {
  isOpen: boolean;
  selectedImageUrl?: string;
  onSelectImage: (imageUrl: string) => void;
  onSelectMedia?: (selection: StudioLibrarySelection) => void;
  defaultMode?: StudioLibraryInsertMode;
  onClose: () => void;
}

export const PixabayPickerDrawer: React.FC<PixabayPickerDrawerProps> = ({
  isOpen,
  selectedImageUrl,
  onSelectImage,
  onSelectMedia,
  defaultMode = 'sequence',
  onClose
}) => {
  const [mediaTab, setMediaTab] = useState<'images' | 'videos'>('images');
  const [insertMode, setInsertMode] = useState<StudioLibraryInsertMode>(defaultMode);
  const [selectedCat, setSelectedCat] = useState<string>('all');
  const [searchText, setSearchText] = useState<string>('');
  const [debouncedQuery, setDebouncedQuery] = useState<string>('');
  const [images, setImages] = useState<PixabayImageItem[]>([]);
  const [videos, setVideos] = useState<PixabayVideoItem[]>([]);
  const [page, setPage] = useState<number>(1);
  const [hasMore, setHasMore] = useState<boolean>(true);
  const [loading, setLoading] = useState<boolean>(false);
  const [loadingMore, setLoadingMore] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setInsertMode(defaultMode);
    }
  }, [isOpen, defaultMode]);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(searchText.trim()), 400);
    return () => clearTimeout(t);
  }, [searchText]);

  const loadPage = useCallback(
    async (pageNum: number, append: boolean) => {
      if (append) setLoadingMore(true);
      else setLoading(true);
      setError(null);

      try {
        const catMeta = PIXABAY_CATEGORIES.find((c) => c.id === selectedCat);
        const activeQuery = debouncedQuery || catMeta?.query || 'studio neon';

        if (mediaTab === 'images') {
          const res = await searchPixabayImages({
            query: activeQuery,
            category:
              selectedCat === 'backgrounds' ||
              selectedCat === 'fashion' ||
              selectedCat === 'music' ||
              selectedCat === 'nature'
                ? selectedCat
                : 'all',
            page: pageNum,
            perPage: 18
          });
          setImages((prev) => {
            if (!append) return res.images;
            const seen = new Set(prev.map((i) => i.id));
            return [...prev, ...res.images.filter((i) => !seen.has(i.id))];
          });
          setPage(pageNum);
          setHasMore(res.hasMore);
        } else {
          const res = await searchPixabayVideos({
            query: activeQuery,
            page: pageNum,
            perPage: 12
          });
          setVideos((prev) => {
            if (!append) return res.videos;
            const seen = new Set(prev.map((v) => v.id));
            return [...prev, ...res.videos.filter((v) => !seen.has(v.id))];
          });
          setPage(pageNum);
          setHasMore(res.hasMore);
        }
      } catch (err: any) {
        setError(err?.message || 'Impossible de charger Bibliothèque AUDIS.');
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [debouncedQuery, selectedCat, mediaTab]
  );

  useEffect(() => {
    if (!isOpen) return;
    loadPage(1, false);
  }, [isOpen, mediaTab, selectedCat, debouncedQuery, loadPage]);

  if (!isOpen) return null;

  const handlePick = (kind: 'image' | 'video', url: string, label?: string) => {
    if (onSelectMedia) {
      onSelectMedia({ kind, url, mode: insertMode, label });
    } else if (kind === 'image') {
      onSelectImage(url);
    }
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[80] bg-black/65 backdrop-blur-xs flex flex-col justify-end"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl mx-auto h-[78vh] bg-zinc-950 border-t border-zinc-800 rounded-t-3xl flex flex-col overflow-hidden shadow-2xl animate-in slide-in-from-bottom duration-200"
      >
        <div className="pt-2.5 pb-1 flex justify-center shrink-0">
          <div className="w-10 h-1 rounded-full bg-zinc-700" />
        </div>

        <div className="px-4 py-2 border-b border-zinc-800 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-400 flex items-center justify-center">
              {mediaTab === 'images' ? <ImageIcon size={16} /> : <Film size={16} />}
            </div>
            <div>
              <h3 className="text-sm font-black text-white leading-tight">Bibliothèque AUDIS</h3>
              <p className="text-[10px] text-zinc-400">
                Images &amp; clips vidéo STUDIO à ajouter sur votre timeline
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full bg-zinc-900 text-zinc-400 hover:text-white cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Media Type + Insert Target Mode */}
        <div className="px-4 pt-3 pb-2 space-y-2 shrink-0">
          <div className="grid grid-cols-2 gap-1.5 p-1 bg-zinc-900 rounded-2xl border border-zinc-800">
            <button
              type="button"
              onClick={() => setMediaTab('images')}
              className={`py-1.5 px-3 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer ${
                mediaTab === 'images' ? 'bg-emerald-500 text-black' : 'text-zinc-400 hover:text-white'
              }`}
            >
              <ImageIcon size={13} />
              <span>Images AUDIS</span>
            </button>
            <button
              type="button"
              onClick={() => setMediaTab('videos')}
              className={`py-1.5 px-3 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer ${
                mediaTab === 'videos' ? 'bg-emerald-500 text-black' : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Film size={13} />
              <span>Vidéos AUDIS</span>
            </button>
          </div>

          {onSelectMedia && (
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() => setInsertMode('sequence')}
                className={`py-1.5 px-2 rounded-xl text-[11px] font-bold border flex items-center justify-center gap-1 cursor-pointer ${
                  insertMode === 'sequence'
                    ? 'bg-cyan-500/20 border-cyan-400 text-cyan-300'
                    : 'bg-zinc-900 border-zinc-800 text-zinc-400'
                }`}
              >
                <Plus size={12} />
                <span>À la suite</span>
              </button>
              <button
                type="button"
                onClick={() => setInsertMode('overlay')}
                className={`py-1.5 px-2 rounded-xl text-[11px] font-bold border flex items-center justify-center gap-1 cursor-pointer ${
                  insertMode === 'overlay'
                    ? 'bg-purple-500/20 border-purple-400 text-purple-300'
                    : 'bg-zinc-900 border-zinc-800 text-zinc-400'
                }`}
              >
                <Layers size={12} />
                <span>Superposition</span>
              </button>
              <button
                type="button"
                onClick={() => setInsertMode('thumbnail')}
                disabled={mediaTab === 'videos'}
                className={`py-1.5 px-2 rounded-xl text-[11px] font-bold border flex items-center justify-center gap-1 cursor-pointer disabled:opacity-40 ${
                  insertMode === 'thumbnail'
                    ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                    : 'bg-zinc-900 border-zinc-800 text-zinc-400'
                }`}
              >
                <ImageIcon size={12} />
                <span>Couverture</span>
              </button>
            </div>
          )}

          <div className="relative">
            <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-400" />
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Rechercher dans Bibliothèque AUDIS..."
              className="w-full pl-9 pr-8 py-2.5 rounded-2xl bg-zinc-900 border border-zinc-800 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {PIXABAY_CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCat(cat.id)}
                className={`px-3 py-1.5 rounded-full text-[11px] font-bold shrink-0 border cursor-pointer ${
                  selectedCat === cat.id && !debouncedQuery
                    ? 'bg-emerald-500 text-black border-emerald-400'
                    : 'bg-zinc-900 text-zinc-300 border-zinc-800'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>
        </div>

        <div
          onScroll={(e) => {
            if (!hasMore || loading || loadingMore) return;
            const el = e.currentTarget;
            if (el.scrollHeight - el.scrollTop - el.clientHeight < 180) {
              loadPage(page + 1, true);
            }
          }}
          className="flex-1 overflow-y-auto px-4 pb-6"
        >
          {loading ? (
            <div className="grid grid-cols-3 gap-2 py-2">
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <div key={n} className="aspect-[9/14] rounded-2xl bg-zinc-900 animate-pulse border border-zinc-800" />
              ))}
            </div>
          ) : error ? (
            <div className="p-6 text-center text-xs text-rose-300">{error}</div>
          ) : mediaTab === 'images' ? (
            images.length === 0 ? (
              <div className="py-12 text-center text-xs text-zinc-500">
                Aucun visuel trouvé dans Bibliothèque AUDIS.
              </div>
            ) : (
              <>
                <div className="grid grid-cols-3 gap-2">
                  {images.map((img) => {
                    const url = img.webformatURL || img.largeImageURL;
                    const chosen = selectedImageUrl === img.webformatURL || selectedImageUrl === img.largeImageURL;
                    return (
                      <button
                        key={img.id}
                        type="button"
                        onClick={() => handlePick('image', url, img.tags)}
                        className={`relative aspect-[9/14] rounded-2xl overflow-hidden border cursor-pointer group ${
                          chosen ? 'border-emerald-400 ring-2 ring-emerald-400/60' : 'border-zinc-800'
                        }`}
                      >
                        <img
                          src={img.previewURL || img.webformatURL}
                          alt={img.tags}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                        />
                        {chosen && (
                          <div className="absolute top-2 right-2 w-6 h-6 rounded-full bg-emerald-500 text-black flex items-center justify-center shadow">
                            <Check size={14} strokeWidth={3} />
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
                {loadingMore && (
                  <div className="py-4 flex items-center justify-center gap-2 text-xs text-zinc-400">
                    <Loader2 size={14} className="animate-spin text-emerald-400" />
                    <span>Chargement...</span>
                  </div>
                )}
              </>
            )
          ) : videos.length === 0 ? (
            <div className="py-12 text-center text-xs text-zinc-500">
              Aucune vidéo trouvée dans Bibliothèque AUDIS.
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2">
                {videos.map((vid) => (
                  <button
                    key={vid.id}
                    type="button"
                    onClick={() => handlePick('video', vid.videoUrl, vid.tags)}
                    className="relative aspect-[9/12] rounded-2xl overflow-hidden border border-zinc-800 hover:border-emerald-400 cursor-pointer group bg-zinc-900 text-left"
                  >
                    <video
                      src={vid.videoUrl}
                      poster={vid.previewImage}
                      muted
                      playsInline
                      loop
                      onMouseEnter={(e) => e.currentTarget.play().catch(() => {})}
                      onMouseLeave={(e) => {
                        e.currentTarget.pause();
                        e.currentTarget.currentTime = 0;
                      }}
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-black/90 to-transparent p-2">
                      <span className="text-[10px] font-bold text-white line-clamp-1">
                        {vid.tags || 'Clip STUDIO'}
                      </span>
                      <span className="text-[9px] text-emerald-300 font-semibold">
                        {vid.duration}s
                      </span>
                    </div>
                  </button>
                ))}
              </div>
              {loadingMore && (
                <div className="py-4 flex items-center justify-center gap-2 text-xs text-zinc-400">
                  <Loader2 size={14} className="animate-spin text-emerald-400" />
                  <span>Chargement...</span>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};

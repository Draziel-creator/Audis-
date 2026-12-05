import React, { useState, useEffect, useCallback } from 'react';
import { Heart, Compass, ShoppingBag, Video, Play, Bookmark, ShieldCheck, WifiOff, RefreshCw } from 'lucide-react';
import {
  db,
  collection,
  query,
  where,
  onSnapshot,
  doc,
  getDoc,
  deleteDoc,
  handleFirestoreError,
  OperationType
} from '../firebase/firebase';
import { ServiceItem, VideoItem } from '../types';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import ServiceCard from '../components/ServiceCard';
import { getWorkerMediaUrl } from '../services/r2StorageService';
import { formatCount } from '../services/videoService';
import {
  useNetworkStatus,
  checkRealInternetConnection,
  OFFLINE_ERROR_MESSAGE,
  isLikelyNetworkError
} from '../utils/network';

interface FavoritesScreenProps {
  onSelectService: (serviceId: string) => void;
  onGoHome: () => void;
  onOpenVideo?: (video: VideoItem) => void;
}

interface FavoritedVideoEntry {
  docId: string;
  video: VideoItem;
}

export const FavoritesScreen: React.FC<FavoritesScreenProps> = ({
  onSelectService,
  onGoHome,
  onOpenVideo
}) => {
  const { currentUser, openAuthModal } = useAuth();
  const { t } = useLanguage();
  const { isLightTheme } = useTheme();
  const { isOnline, recheck } = useNetworkStatus();

  const [activeTab, setActiveTab] = useState<'products' | 'videos'>('products');
  const [favoritedServices, setFavoritedServices] = useState<ServiceItem[]>([]);
  const [favoritedVideos, setFavoritedVideos] = useState<FavoritedVideoEntry[]>([]);
  const [favoriteDocIds, setFavoriteDocIds] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [offlineError, setOfflineError] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);

  const handleRetry = useCallback(async () => {
    setOfflineError(false);
    setLoading(true);
    const ok = await recheck();
    if (!ok) {
      setOfflineError(true);
      setLoading(false);
      return;
    }
    setReloadNonce((n) => n + 1);
  }, [recheck]);

  useEffect(() => {
    if (!currentUser) {
      setFavoritedServices([]);
      setFavoritedVideos([]);
      setOfflineError(false);
      setLoading(false);
      return;
    }

    let isCancelled = false;
    setLoading(true);
    setOfflineError(false);

    checkRealInternetConnection(3000).then((online) => {
      if (!isCancelled && !online) {
        setOfflineError(true);
      }
    });

    const favRef = collection(db, 'favorites');
    const q = query(favRef, where('userId', '==', currentUser.uid));

    const unsubscribe = onSnapshot(
      q,
      async (snapshot) => {
        if (isCancelled) return;
        setOfflineError(false);
        const docMap: Record<string, string> = {};
        const serviceIds: string[] = [];
        const videoEntries: FavoritedVideoEntry[] = [];

        snapshot.forEach((d) => {
          const data = d.data();
          if (data.kind === 'video') {
            const snapVid = data.videoSnapshot || {};
            const vidId = String(snapVid.id || data.mediaId || data.serviceId || d.id);
            const mediaId = String(snapVid.mediaId || data.mediaId || data.serviceId || vidId);
            const resolvedUrl =
              snapVid.url ||
              getWorkerMediaUrl(snapVid.r2Key || snapVid.videoKey || snapVid.videoUrl || '', currentUser.uid);

            videoEntries.push({
              docId: d.id,
              video: {
                id: vidId,
                mediaId,
                r2Key: snapVid.r2Key || '',
                videoKey: snapVid.videoKey || snapVid.r2Key || '',
                url: resolvedUrl,
                videoUrl: resolvedUrl,
                thumbnailUrl: snapVid.thumbnailUrl || '',
                title: snapVid.title || 'Vidéo AUDIS',
                description: snapVid.description || snapVid.title || '',
                sellerId: snapVid.sellerId || snapVid.ownerId || '',
                ownerId: snapVid.ownerId || snapVid.sellerId || '',
                sellerName: snapVid.sellerName || snapVid.ownerDisplayName || 'Créateur',
                ownerDisplayName: snapVid.ownerDisplayName || snapVid.sellerName || '',
                ownerUsername: snapVid.ownerUsername || '',
                ownerAvatarKey: snapVid.ownerAvatarKey || '',
                sellerPhoto: snapVid.sellerPhoto || '',
                aspectRatio: snapVid.aspectRatio || '9:16',
                likeCount: Number(snapVid.likeCount || 0),
                likes: Number(snapVid.likeCount || 0),
                commentCount: Number(snapVid.commentCount || 0),
                commentsCount: Number(snapVid.commentCount || 0),
                favoritesCount: 1,
                shareCount: Number(snapVid.shareCount || 0),
                sharesCount: Number(snapVid.shareCount || 0),
                hashtags: [],
                visibility: 'public',
                isVerified: Boolean(snapVid.isVerified),
                isPro: Boolean(snapVid.isPro),
                creatorStarsBadge: snapVid.creatorStarsBadge || undefined,
                createdAt: data.createdAt || new Date().toISOString()
              }
            });
          } else if (data.serviceId) {
            serviceIds.push(data.serviceId);
            docMap[data.serviceId] = d.id;
          }
        });

        setFavoriteDocIds(docMap);
        setFavoritedVideos(videoEntries);

        const items: ServiceItem[] = [];
        for (const sId of serviceIds) {
          try {
            const sSnap = await getDoc(doc(db, 'services', sId));
            if (sSnap.exists()) {
              items.push({ id: sSnap.id, ...sSnap.data() } as ServiceItem);
            }
          } catch (err) {
            if (isLikelyNetworkError(err)) {
              const online = await checkRealInternetConnection(2500, true);
              if (!online && !isCancelled) setOfflineError(true);
            }
            console.warn('Favorite service fetch note:', err);
          }
        }

        if (!isCancelled) {
          setFavoritedServices(items);
          setLoading(false);
        }
      },
      async (error) => {
        const online = await checkRealInternetConnection(2500, true);
        if (!online) {
          if (!isCancelled) {
            setOfflineError(true);
            setLoading(false);
          }
          return;
        }
        handleFirestoreError(error, OperationType.LIST, 'favorites');
        if (!isCancelled) setLoading(false);
      }
    );

    return () => {
      isCancelled = true;
      unsubscribe();
    };
  }, [currentUser, reloadNonce]);

  useEffect(() => {
    if (isOnline && offlineError) {
      setOfflineError(false);
      setReloadNonce((n) => n + 1);
    }
  }, [isOnline, offlineError]);

  const handleToggleFavorite = async (serviceId: string) => {
    const docId = favoriteDocIds[serviceId];
    if (docId) {
      try {
        await deleteDoc(doc(db, 'favorites', docId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `favorites/${docId}`);
      }
    }
  };

  const handleRemoveVideoFavorite = async (docId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      setFavoritedVideos((prev) => prev.filter((item) => item.docId !== docId));
      await deleteDoc(doc(db, 'favorites', docId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `favorites/${docId}`);
    }
  };

  if (!currentUser) {
    return (
      <div
        className="flex-1 w-full max-w-md mx-auto p-6 text-center text-zinc-400"
        style={{ paddingTop: 'calc(var(--safe-top, 0px) + 64px)' }}
      >
        <div className="w-16 h-16 mx-auto mb-4 rounded-3xl bg-zinc-900 border border-zinc-800 flex items-center justify-center text-rose-500 shadow-xl">
          <Heart size={28} className="fill-rose-500" />
        </div>
        <h3 className="text-base font-bold text-white">{t.loginRequiredTitle}</h3>
        <p className="text-xs text-zinc-400 mt-1 max-w-xs mx-auto">
          Connectez-vous pour retrouver toutes vos offres, produits et vidéos sauvegardés.
        </p>
        <button
          type="button"
          onClick={() => openAuthModal("Connectez-vous pour retrouver vos favoris")}
          className="mt-5 px-6 py-3 rounded-2xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs shadow-lg shadow-blue-600/30 cursor-pointer transition-all"
        >
          {t.googleSignIn}
        </button>
      </div>
    );
  }

  const totalCount = favoritedServices.length + favoritedVideos.length;

  return (
    <div
      className="flex-1 w-full max-w-md sm:max-w-2xl md:max-w-6xl lg:max-w-7xl mx-auto pb-28 md:pb-12 px-4 md:grid md:grid-cols-12 md:gap-6 items-start space-y-4 md:space-y-0"
      style={{ paddingTop: 'max(var(--safe-top, 0px), 14px)' }}
    >
      {/* LEFT COLUMN ON TABLET/PC: Header + Compartiments */}
      <div className="md:col-span-4 lg:col-span-3 md:sticky md:top-6 space-y-3">
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-zinc-800">
          <div className="flex items-center gap-2">
            <h2 className="text-lg sm:text-xl font-bold text-white tracking-tight flex items-center gap-1.5">
              <Heart size={18} className="text-rose-500 fill-rose-500" />
              <span>{t.favoritesTitle}</span>
            </h2>
            {totalCount > 0 && (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/15 text-rose-400 border border-rose-500/30">
                {totalCount}
              </span>
            )}
          </div>
        </div>

        {/* 2 Compartiments : Produits | Vidéos */}
        <div
          className={`grid grid-cols-2 md:grid-cols-1 gap-2 p-1 rounded-2xl border ${
            isLightTheme ? 'bg-slate-100 border-slate-200' : 'bg-zinc-900/80 border-zinc-800'
          }`}
        >
        <button
          type="button"
          onClick={() => setActiveTab('products')}
          className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-extrabold transition-all cursor-pointer ${
            activeTab === 'products'
              ? 'bg-blue-600 text-white shadow-md'
              : isLightTheme
                ? 'text-slate-700 hover:text-slate-950'
                : 'text-zinc-400 hover:text-white'
          }`}
        >
          <ShoppingBag size={14} />
          <span>Produits</span>
          <span
            className={`px-1.5 py-0.2 rounded-full text-[10px] font-black ${
              activeTab === 'products'
                ? 'bg-white/20 text-white'
                : isLightTheme
                  ? 'bg-slate-200 text-slate-800'
                  : 'bg-zinc-800 text-zinc-400'
            }`}
          >
            {favoritedServices.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('videos')}
          className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-extrabold transition-all cursor-pointer ${
            activeTab === 'videos'
              ? 'bg-amber-500 text-black shadow-md'
              : isLightTheme
                ? 'text-slate-700 hover:text-slate-950'
                : 'text-zinc-400 hover:text-white'
          }`}
        >
          <Video size={14} />
          <span>Vidéos</span>
          <span
            className={`px-1.5 py-0.2 rounded-full text-[10px] font-black ${
              activeTab === 'videos'
                ? 'bg-black/20 text-black'
                : isLightTheme
                  ? 'bg-slate-200 text-slate-800'
                  : 'bg-zinc-800 text-zinc-400'
            }`}
          >
            {favoritedVideos.length}
          </span>
        </button>
      </div>
      </div>

      {/* RIGHT COLUMN ON TABLET/PC: Favorited Items Grid */}
      <div className="md:col-span-8 lg:col-span-9">

      {(offlineError || !isOnline) && totalCount === 0 && !loading ? (
        <div
          className={`py-14 px-5 rounded-3xl border text-center space-y-3 ${
            isLightTheme ? 'bg-slate-50 border-slate-200' : 'bg-zinc-900/70 border-zinc-800'
          }`}
        >
          <div className="w-14 h-14 mx-auto rounded-2xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center text-rose-500">
            <WifiOff size={24} />
          </div>
          <p className={`text-xs font-bold max-w-xs mx-auto ${isLightTheme ? 'text-slate-800' : 'text-zinc-200'}`}>
            {OFFLINE_ERROR_MESSAGE}
          </p>
          <button
            type="button"
            onClick={handleRetry}
            className="px-5 py-2.5 rounded-2xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs shadow-lg cursor-pointer inline-flex items-center gap-2"
          >
            <RefreshCw size={14} />
            <span>Réessayer</span>
          </button>
        </div>
      ) : loading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 sm:gap-4">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div
              key={n}
              className="h-60 rounded-2xl bg-zinc-900/60 border border-zinc-800 animate-pulse"
            />
          ))}
        </div>
      ) : activeTab === 'products' ? (
        favoritedServices.length > 0 ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 sm:gap-4">
            {favoritedServices.map((service) => (
              <ServiceCard
                key={service.id}
                service={service}
                isFavorite={true}
                onToggleFavorite={() => handleToggleFavorite(service.id)}
                onClick={() => onSelectService(service.id)}
              />
            ))}
          </div>
        ) : (
          <div className="py-16 px-4 text-center">
            <div className="w-16 h-16 mx-auto mb-3 rounded-3xl bg-zinc-900 border border-zinc-800 flex items-center justify-center text-zinc-500 shadow-inner">
              <ShoppingBag size={26} className="text-zinc-600" />
            </div>
            <h3 className="text-sm font-bold text-zinc-200">Aucun produit favori</h3>
            <p className="text-xs text-zinc-400 mt-1 max-w-xs mx-auto">
              Appuyez sur le cœur d&apos;un produit ou service pour le retrouver ici.
            </p>
            <button
              type="button"
              onClick={onGoHome}
              className="mt-5 px-5 py-2.5 rounded-2xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white font-bold text-xs shadow-lg shadow-blue-600/30 cursor-pointer transition-all inline-flex items-center gap-2"
            >
              <Compass size={14} />
              <span>{t.exploreBtn}</span>
            </button>
          </div>
        )
      ) : favoritedVideos.length > 0 ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 sm:gap-4">
          {favoritedVideos.map(({ docId, video }) => {
            const videoSrc =
              video.url ||
              getWorkerMediaUrl(video.r2Key || video.videoKey || video.videoUrl, currentUser.uid);
            const ownerHandle =
              video.ownerUsername || video.ownerDisplayName || video.sellerName;
            return (
              <div
                key={docId}
                onClick={() => onOpenVideo?.(video)}
                className="audis-media-overlay group relative aspect-[9/16] rounded-2xl overflow-hidden bg-zinc-900 border border-zinc-800/80 shadow-lg cursor-pointer hover:border-amber-400/60 transition-all"
              >
                {video.thumbnailUrl ? (
                  <img
                    src={video.thumbnailUrl}
                    alt={video.title}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <video
                    src={videoSrc}
                    muted
                    playsInline
                    preload="metadata"
                    className="w-full h-full object-cover"
                  />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent" />

                {/* Likes count */}
                <div className="absolute top-2.5 left-2.5 flex items-center gap-1 px-2 py-0.5 rounded-full bg-black/50 backdrop-blur-md text-[10px] text-white font-bold">
                  <Heart size={10} className="text-rose-500 fill-rose-500" />
                  <span>{formatCount(video.likeCount ?? video.likes)}</span>
                </div>

                {/* Un-favorite button */}
                <button
                  type="button"
                  onClick={(e) => handleRemoveVideoFavorite(docId, e)}
                  title="Retirer des favoris"
                  className="absolute top-2.5 right-2.5 w-7 h-7 rounded-full bg-black/55 hover:bg-black/80 backdrop-blur-md flex items-center justify-center text-amber-400 cursor-pointer transition-transform active:scale-90"
                >
                  <Bookmark size={13} className="fill-amber-400" />
                </button>

                {/* Center Play icon */}
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                  <div className="w-10 h-10 rounded-full bg-black/45 backdrop-blur-md border border-white/20 flex items-center justify-center text-white group-hover:scale-110 transition-transform">
                    <Play size={16} className="translate-x-0.5 fill-white" />
                  </div>
                </div>

                {/* Bottom creator & title */}
                <div className="absolute bottom-2.5 left-2.5 right-2.5 space-y-1 text-white">
                  {ownerHandle && (
                    <div className="flex items-center gap-1">
                      <span className="text-[11px] font-black truncate max-w-[125px]">
                        @{ownerHandle}
                      </span>
                      {video.isVerified && (
                        <ShieldCheck size={12} className="text-blue-400 shrink-0" />
                      )}
                    </div>
                  )}
                  <p className="text-[11px] font-semibold text-zinc-200 line-clamp-2 leading-tight">
                    {video.title}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="py-16 px-4 text-center">
          <div className="w-16 h-16 mx-auto mb-3 rounded-3xl bg-zinc-900 border border-zinc-800 flex items-center justify-center text-zinc-500 shadow-inner">
            <Video size={26} className="text-zinc-600" />
          </div>
          <h3 className="text-sm font-bold text-zinc-200">Aucune vidéo favorite</h3>
          <p className="text-xs text-zinc-400 mt-1 max-w-xs mx-auto">
            Enregistrez des Réels avec l&apos;icône Signet pour les revoir ici à tout moment.
          </p>
          <button
            type="button"
            onClick={onGoHome}
            className="mt-5 px-5 py-2.5 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-black font-bold text-xs shadow-lg cursor-pointer transition-all inline-flex items-center gap-2"
          >
            <Compass size={14} />
            <span>Découvrir les Réels</span>
          </button>
        </div>
      )}
      </div>
    </div>
  );
};

export default FavoritesScreen;

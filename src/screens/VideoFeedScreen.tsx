import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Heart,
  MessageCircle,
  Bookmark,
  Share2,
  MoreVertical,
  Plus,
  Home,
  Play,
  ShoppingBag,
  Check,
  Send,
  Mic,
  MicOff,
  X,
  Copy,
  Download,
  Flag,
  EyeOff,
  Sparkles,
  Music2,
  Zap,
  Award,
  Paperclip,
  Languages,
  User,
  Eye,
  Loader2,
  ChevronDown,
  ChevronUp,
  ShieldCheck,
  WifiOff,
  RefreshCw
} from 'lucide-react';
import { VideoItem, VideoCommentItem, LinkedProductInfo, StatusItem, LanguageType, ServiceItem, SubscriptionRecord } from '../types';
import { useAuth } from '../context/AuthContext';
import {
  useNetworkStatus,
  checkRealInternetConnection,
  OFFLINE_ERROR_MESSAGE,
  isLikelyNetworkError
} from '../utils/network';
import { buildCanonicalVideoUrl } from '../utils/publicUrl';
import { useLanguage } from '../context/LanguageContext';
import {
  fetchUserMediaLikes,
  fetchUserVideoFavorites,
  toggleVideoLike,
  toggleVideoFavorite,
  fetchVideoComments,
  addVideoComment,
  fetchUserCommentLikes,
  toggleCommentLike,
  fetchMediaShareCounts,
  incrementMediaShareCount,
  formatCount
} from '../services/videoService';
import {
  getFeed,
  getMediaById,
  sendView,
  sendShare,
  sendReport,
  getStatusList
} from '../services/workerService';
import {
  uploadMediaToWorker,
  getWorkerMediaUrl,
  resolveOwnerIdentity,
  resolveUserLocation,
  getSupportedAudioMimeType,
  getAudioExtensionForMime,
  extractR2Key,
  parseWatermarkFlag
} from '../services/r2StorageService';
import { downloadVideoWithOptionalOutro } from '../utils/jokaOutroDownload';
import { WhatsAppAudioPlayer } from '../components/WhatsAppAudioPlayer';
import { SubscriptionModalContext } from '../components/SubscriptionModal';
import {
  computeEffectiveServicePricing,
  trackFilleulAmbassadorActivity
} from '../services/ambassadorService';
import {
  subscribeToUserSubscription,
  hasFreeProBonusBoost,
  applyFreeProBonusBoost
} from '../services/subscriptionService';
import { translateTextWithAi } from '../services/audisAiService';
import { StatusViewerModal } from '../components/StatusViewerModal';
import { db, doc, getDoc, setDoc, serverTimestamp } from '../firebase/firebase';
import {
  subscribeToFollowLists,
  subscribeToBlockedIds,
  incrementWatchedReelsCount
} from '../services/friendsService';
import ReelsFriendsSlider from '../components/friends/ReelsFriendsSlider';
import {
  getVideoStudioMetadata,
  getBatchVideoStudioMetadata,
  toSafeVideoDocId,
  VideoStudioMetadata
} from '../services/musicService';
import { formatExactPrice } from '../utils/currency';

const COMMERCIAL_FILTER_STYLES: Record<string, string> = {
  none: 'none',
  studio: 'contrast(1.15) brightness(1.05) saturate(1.1)',
  gold: 'sepia(0.2) contrast(1.1) brightness(1.08)',
  dark: 'contrast(1.3) brightness(0.95)',
  warm: 'hue-rotate(-10deg) saturate(1.2)',
  cool: 'hue-rotate(15deg) contrast(1.1)'
};

const LANGUAGE_LABELS: Record<LanguageType, string> = {
  fr: 'Français',
  en: 'English',
  sw: 'Kiswahili',
  ln: 'Lingala',
  es: 'Español'
};

interface CachedUserMeta {
  photoUrl: string;
  isPro: boolean;
  isVerified: boolean;
  creatorStarsBadge: string;
  displayName: string;
  moneyNumber?: string;
}

interface VideoFeedScreenProps {
  initialVideoIndex?: number;
  initialSelectedVideo?: VideoItem | null;
  initialVideoId?: string | null;
  onGoToHome: () => void;
  onOpenPublishVideo: () => void;
  onOpenProductCheckout: (
    productId: string,
    productInfo?: LinkedProductInfo,
    sellerId?: string,
    sellerName?: string,
    orderSource?: 'video' | 'reel'
  ) => void;
  onOpenSellerProfile: (sellerId: string) => void;
  onOpenSubscription?: (ctx?: SubscriptionModalContext) => void;
}

const getTimestampMs = (val: any): number => {
  if (!val) return 0;
  if (typeof val?.toMillis === 'function') return val.toMillis();
  if (typeof val === 'number') return val;
  if (typeof val === 'string') {
    const parsed = Date.parse(val);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
};

const isLikelySameLanguage = (text: string, targetLang: LanguageType): boolean => {
  const clean = text.toLowerCase().replace(/#[a-z0-9_]+/gi, '').trim();
  if (!clean || clean.length < 4) return false;
  const words = clean.split(/\s+/);
  const hints: Record<LanguageType, string[]> = {
    fr: ['le', 'la', 'les', 'de', 'des', 'du', 'un', 'une', 'et', 'pour', 'avec', 'dans', 'sur', 'est', 'cette', 'vous', 'nous', 'très', 'prix', 'produit', 'vidéo', 'bonjour', 'merci', 'disponible'],
    en: ['the', 'is', 'are', 'and', 'for', 'with', 'this', 'that', 'you', 'from', 'your', 'our', 'new', 'best', 'buy', 'price', 'video', 'hello', 'thanks', 'available'],
    sw: ['na', 'ya', 'wa', 'kwa', 'ni', 'hii', 'sana', 'bei', 'bidhaa', 'karibu', 'asante', 'habari', 'leo', 'kila', 'nzuri', 'fanya'],
    ln: ['na', 'ya', 'po', 'te', 'ezali', 'mpo', 'sika', 'kitoko', 'mingi', 'mbote', 'matondo', 'talo', 'biloko', 'soki', 'bino'],
    es: ['el', 'la', 'los', 'las', 'de', 'del', 'para', 'con', 'por', 'una', 'este', 'esta', 'muy', 'precio', 'producto', 'hola', 'gracias', 'disponible']
  };
  const targetHints = hints[targetLang] || [];
  let matches = 0;
  for (const w of words) {
    if (targetHints.includes(w.replace(/[^a-zàâäéèêëîïôöùûüçñ]/gi, ''))) {
      matches++;
    }
  }
  const hasFrenchAccents = /[éèêëàâçùûîïô]/i.test(clean);
  if (targetLang === 'fr' && (matches >= 2 || (hasFrenchAccents && matches >= 1))) return true;
  if (targetLang !== 'fr' && matches >= 2) return true;
  if (words.length <= 4 && matches >= 1) return true;
  return false;
};

export const VideoFeedScreen: React.FC<VideoFeedScreenProps> = ({
  initialVideoIndex = 0,
  initialSelectedVideo = null,
  initialVideoId = null,
  onGoToHome,
  onOpenPublishVideo,
  onOpenProductCheckout,
  onOpenSellerProfile,
  onOpenSubscription
}) => {
  const { currentUser, userProfile, openAuthModal, toggleFollowUser } = useAuth();
  const { language } = useLanguage();
  const { isOnline, recheck } = useNetworkStatus();

  const REELS_CACHE_KEY = 'audis_reels_feed_cache_v1';
  const readCachedReels = (): VideoItem[] => {
    try {
      const raw = localStorage.getItem(REELS_CACHE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter((v) => v && (v.id || v.mediaId)) : [];
    } catch {
      return [];
    }
  };

  const [activeTab, setActiveTab] = useState<'foryou' | 'following'>('foryou');
  const [videos, setVideos] = useState<VideoItem[]>(() => {
    const cached = readCachedReels();
    if (initialSelectedVideo) {
      const targetKey = initialSelectedVideo.mediaId || initialSelectedVideo.id;
      const filtered = cached.filter(
        (v) => v.id !== initialSelectedVideo.id && (v.mediaId || v.id) !== targetKey
      );
      return [initialSelectedVideo, ...filtered];
    }
    return cached;
  });
  const [currentIndex, setCurrentIndex] = useState(() => {
    if (initialSelectedVideo) return 0;
    const cached = readCachedReels();
    if (initialVideoId && cached.length > 0) {
      const idx = cached.findIndex((v) => v.id === initialVideoId || v.mediaId === initialVideoId);
      if (idx >= 0) return idx;
    }
    return initialVideoIndex;
  });
  const [isPlaying, setIsPlaying] = useState(true);
  const [isMuted, setIsMuted] = useState(false);
  const [loading, setLoading] = useState(() => {
    if (initialSelectedVideo) return false;
    return readCachedReels().length === 0;
  });

  // Persistent interaction maps
  const [likedMap, setLikedMap] = useState<Record<string, boolean>>({});
  const [likesCountMap, setLikesCountMap] = useState<Record<string, number>>({});
  const [favoritedMap, setFavoritedMap] = useState<Record<string, boolean>>({});
  const [favsCountMap, setFavsCountMap] = useState<Record<string, number>>({});
  const [sharesCountMap, setSharesCountMap] = useState<Record<string, number>>({});
  const [followedMap, setFollowedMap] = useState<Record<string, boolean>>({});
  const [justFollowedMap, setJustFollowedMap] = useState<Record<string, boolean>>({});
  const [blockedIdsSet, setBlockedIdsSet] = useState<Set<string>>(new Set());
  const [showReelsFriendsSlider, setShowReelsFriendsSlider] = useState<boolean>(false);
  const [workerError, setWorkerError] = useState<string | null>(null);
  const [offlineError, setOfflineError] = useState<boolean>(false);
  const [reportsCountMap, setReportsCountMap] = useState<Record<string, number>>({});
  const viewLoggedMapRef = useRef<Record<string, boolean>>({});
  const [selectedHashtag, setSelectedHashtag] = useState<string>('');
  const [descExpanded, setDescExpanded] = useState<boolean>(false);
  const [downloadProgress, setDownloadProgress] = useState<{ percent: number; label: string } | null>(null);

  // Description translation state
  const [translatedDescMap, setTranslatedDescMap] = useState<Record<string, string>>({});
  const [showTranslatedDescMap, setShowTranslatedDescMap] = useState<Record<string, boolean>>({});
  const [translatingVideoId, setTranslatingVideoId] = useState<string | null>(null);

  // Creator profiles, real photos, PRO & Creator Stars badges, and 24h Statuses
  const userMetaCacheRef = useRef<Record<string, CachedUserMeta>>({});
  const [userMetaMap, setUserMetaMap] = useState<Record<string, CachedUserMeta>>({});
  const [brokenAvatarKeys, setBrokenAvatarKeys] = useState<Record<string, boolean>>({});
  const [creatorStatusesMap, setCreatorStatusesMap] = useState<Record<string, StatusItem[]>>({});
  const [creatorActionModal, setCreatorActionModal] = useState<{
    userId: string;
    name: string;
    photoUrl: string;
    statuses: StatusItem[];
  } | null>(null);
  const [statusViewerState, setStatusViewerState] = useState<{
    isOpen: boolean;
    statuses: StatusItem[];
  }>({ isOpen: false, statuses: [] });

  // Smooth vertical TikTok sliding state
  const slideContainerRef = useRef<HTMLDivElement | null>(null);
  const touchStartYRef = useRef<number>(0);
  const touchStartTimeRef = useRef<number>(0);
  const wheelLockRef = useRef<boolean>(false);
  const [dragOffsetY, setDragOffsetY] = useState<number>(0);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [slideAnimateOffsetPx, setSlideAnimateOffsetPx] = useState<number>(0);
  const [isAnimatingTransition, setIsAnimatingTransition] = useState<boolean>(false);

  // Comments & Replies & Comment Likes & Image Comments
  const [showComments, setShowComments] = useState(false);
  const [comments, setComments] = useState<VideoCommentItem[]>([]);
  const [loadingComments, setLoadingComments] = useState(false);
  const [commentInput, setCommentInput] = useState('');
  const [replyingTo, setReplyingTo] = useState<VideoCommentItem | null>(null);
  const [likedCommentsMap, setLikedCommentsMap] = useState<Record<string, boolean>>({});
  const [expandedRepliesMap, setExpandedRepliesMap] = useState<Record<string, number>>({});
  const [sendingAudioComment, setSendingAudioComment] = useState(false);
  const [sendingImageComment, setSendingImageComment] = useState(false);
  const [commentError, setCommentError] = useState<string | null>(null);
  const [commentImageLightbox, setCommentImageLightbox] = useState<string | null>(null);
  const commentImageInputRef = useRef<HTMLInputElement | null>(null);

  // Audio Voice Comment recording
  const [isRecordingAudio, setIsRecordingAudio] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordingTimerRef = useRef<any>(null);
  const recordingStartMsRef = useRef<number>(0);
  const recordingMimeRef = useRef<string>('');

  // Share & More options modals
  const [showShareModal, setShowShareModal] = useState(false);
  const [showMoreModal, setShowMoreModal] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [userSubscription, setUserSubscription] = useState<SubscriptionRecord | null>(null);

  useEffect(() => {
    if (!currentUser?.uid) {
      setUserSubscription(null);
      return;
    }
    return subscribeToUserSubscription(currentUser.uid, setUserSubscription);
  }, [currentUser?.uid]);

  const videoRefsMap = useRef<Record<number, HTMLVideoElement | null>>({});
  const blurVideoRefsMap = useRef<Record<number, HTMLVideoElement | null>>({});
  const seqClipVideoRef = useRef<HTMLVideoElement | null>(null);
  const musicAudioRef = useRef<HTMLAudioElement | null>(null);
  const [isFastForwarding, setIsFastForwarding] = useState(false);
  const [videoCurrentTime, setVideoCurrentTime] = useState(0);
  const [videoDuration, setVideoDuration] = useState(0);
  const [isScrubbingProgress, setIsScrubbingProgress] = useState(false);
  const [centerHeartBursts, setCenterHeartBursts] = useState<Array<{ id: number; videoId: string }>>([]);
  const heartBurstSeqRef = useRef(0);
  const likedGuardRef = useRef<Record<string, boolean>>({});
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const singleTapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isLongPressActiveRef = useRef<boolean>(false);
  const pointerDownPosRef = useRef<{ x: number; y: number } | null>(null);
  const pointerMovedRef = useRef<boolean>(false);
  const lastTapTimeRef = useRef<number>(0);
  const activeGesturePointerIdRef = useRef<number | null>(null);
  const fetchedStudioIdsRef = useRef<Set<string>>(new Set());
  const [studioMetaMap, setStudioMetaMap] = useState<Record<string, VideoStudioMetadata>>({});
  const [activeFeedSeqIndex, setActiveFeedSeqIndex] = useState<number>(-1);
  const [basketModalState, setBasketModalState] = useState<{
    products: LinkedProductInfo[];
    sellerId: string;
    sellerName: string;
    sellerMoneyNumber?: string;
    videoId: string;
    orderSource: 'video' | 'reel';
  } | null>(null);
  const [pinnedServicesMap, setPinnedServicesMap] = useState<Record<string, ServiceItem>>({});
  const fetchedPinnedIdsRef = useRef<Set<string>>(new Set());
  const [orderingProductId, setOrderingProductId] = useState<string | null>(null);
  const [orderedSuccessInfo, setOrderedSuccessInfo] = useState<{
    orderNumber: string;
    productTitle: string;
    priceLabel: string;
    sellerMoneyNumber: string;
  } | null>(null);
  const [copiedSellerMoney, setCopiedSellerMoney] = useState<boolean>(false);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 2500);
  };

  // Hydrate real Firestore photo, isPro, and Creator Stars tier (excluding Starter)
  const resolveAndCacheUsersMeta = useCallback(
    async (userIds: (string | undefined)[]) => {
      const uniqueMissing = Array.from(
        new Set(
          userIds
            .filter((id): id is string => Boolean(id && id.trim()))
            .filter((id) => !(id in userMetaCacheRef.current))
        )
      );
      if (uniqueMissing.length === 0) return;

      const updates: Record<string, CachedUserMeta> = {};
      await Promise.all(
        uniqueMissing.map(async (uid) => {
          const placeholder: CachedUserMeta = {
            photoUrl: '',
            isPro: false,
            isVerified: false,
            creatorStarsBadge: '',
            displayName: ''
          };
          userMetaCacheRef.current[uid] = placeholder;
          try {
            const [userSnap, creatorSnap] = await Promise.all([
              getDoc(doc(db, 'users', uid)),
              getDoc(doc(db, 'creatorStats', uid)).catch(() => null)
            ]);
            const uData: any = userSnap.exists() ? userSnap.data() : {};
            const cData: any = creatorSnap && creatorSnap.exists() ? creatorSnap.data() : {};
            const rawPhoto =
              uData.profileImageKey ||
              uData.photoKey ||
              uData.photoURL ||
              uData.photoBase64 ||
              '';
            const resolvedPhoto = rawPhoto ? getWorkerMediaUrl(rawPhoto, currentUser?.uid) : '';
            const rawTier = String(cData?.niveauCreator || uData?.niveauCreator || '').trim();
            const creatorStarsBadge =
              rawTier && rawTier.toLowerCase() !== 'starter' ? rawTier : '';
            const isPro = Boolean(uData.isPro || uData.isPremium);
            const meta: CachedUserMeta = {
              photoUrl: resolvedPhoto,
              isPro,
              isVerified: Boolean(uData.isVerified || isPro),
              creatorStarsBadge,
              displayName: String(uData.displayName || uData.username || ''),
              moneyNumber: String(uData.moneyNumber || '')
            };
            userMetaCacheRef.current[uid] = meta;
            updates[uid] = meta;
          } catch {}
        })
      );
      if (Object.keys(updates).length > 0) {
        setUserMetaMap((prev) => ({ ...prev, ...updates }));
      }
    },
    [currentUser?.uid]
  );

  // Hydrate creator 24h statuses so the TikTok blue ring around creator avatar is strictly real
  const resolveCreatorsStatuses = useCallback(
    async (creatorIds: string[]) => {
      const uniqueIds = Array.from(new Set(creatorIds.filter(Boolean))).slice(0, 25);
      if (uniqueIds.length === 0) return;
      try {
        const statuses = await getStatusList(currentUser?.uid || 'anonymous', uniqueIds);
        const now = Date.now();
        const grouped: Record<string, StatusItem[]> = {};
        for (const s of statuses) {
          const expiresMs = s.expiresAt ? Date.parse(String(s.expiresAt)) : now + 1000;
          if (Number.isFinite(expiresMs) && expiresMs <= now) continue;
          const ownerUid = String(s.ownerId || s.userId || '');
          if (!ownerUid) continue;
          if (!grouped[ownerUid]) grouped[ownerUid] = [];
          grouped[ownerUid].push(s);
        }
        setCreatorStatusesMap((prev) => ({ ...prev, ...grouped }));
      } catch {}
    },
    [currentUser?.uid]
  );

  useEffect(() => {
    setDescExpanded(false);
  }, [currentIndex]);

  // 1. Fetch videos + Firestore likes/favorites/shares persistence
  const loadWorkerFeed = async () => {
    try {
      setWorkerError(null);
      setOfflineError(false);
      const online = await checkRealInternetConnection(3500);
      if (!online) {
        setOfflineError(true);
        setLoading(false);
        return;
      }
      const { region, country } = resolveUserLocation(userProfile);
      const res = await getFeed({
        userId: currentUser?.uid || '',
        seed: String(Date.now()),
        region,
        country,
        hashtag: selectedHashtag || undefined,
        limit: 20
      });
      let list = res.feed || [];

      if (blockedIdsSet.size > 0) {
        list = list.filter(
          (v) => !blockedIdsSet.has(v.sellerId) && !blockedIdsSet.has(v.ownerId || '')
        );
      }

      if (activeTab === 'following') {
        const followingIds = new Set([
          ...Object.keys(followedMap).filter((id) => followedMap[id]),
          ...(userProfile?.following || [])
        ]);
        list = list.filter((v) => followingIds.has(v.sellerId) || followingIds.has(v.ownerId || ''));
      }

      // If opened directly on a favorited video or deep-link /video/:id, focus directly on that video
      let targetStartIndex = initialVideoIndex;
      if (initialSelectedVideo && activeTab === 'foryou' && !selectedHashtag) {
        const targetCanonicalId = initialSelectedVideo.mediaId || initialSelectedVideo.id;
        const foundIdx = list.findIndex(
          (v) => v.id === initialSelectedVideo.id || (v.mediaId || v.id) === targetCanonicalId
        );
        if (foundIdx >= 0) {
          targetStartIndex = foundIdx;
        } else {
          list = [initialSelectedVideo, ...list];
          targetStartIndex = 0;
        }
      } else if (initialVideoId && activeTab === 'foryou' && !selectedHashtag) {
        const foundIdx = list.findIndex(
          (v) => v.id === initialVideoId || v.mediaId === initialVideoId
        );
        if (foundIdx >= 0) {
          targetStartIndex = foundIdx;
        } else {
          const deepLinkedVideo = await getMediaById(initialVideoId, currentUser?.uid);
          if (deepLinkedVideo) {
            list = [deepLinkedVideo, ...list];
            targetStartIndex = 0;
          }
        }
      }

      const rawMediaIds = list.map((v) => v.mediaId || v.id).filter(Boolean);
      const batchMeta = await getBatchVideoStudioMetadata(rawMediaIds).catch(
        () => ({} as Record<string, VideoStudioMetadata>)
      );
      if (Object.keys(batchMeta).length > 0) {
        Object.keys(batchMeta).forEach((k) => fetchedStudioIdsRef.current.add(k));
        setStudioMetaMap((prev) => ({ ...prev, ...batchMeta }));
      }

      // Enforce visibility === 'followers' strictly on Pour Vous & deep links
      const allowedFollowingSet = new Set([
        ...Object.keys(followedMap).filter((id) => followedMap[id]),
        ...(userProfile?.following || [])
      ]);
      list = list.filter((v) => {
        const key = v.mediaId || v.id;
        const safeKey = key ? toSafeVideoDocId(key) : '';
        const meta = (safeKey && batchMeta[safeKey]) || (key && batchMeta[key]) || undefined;
        const effVis = meta?.visibility || v.visibility || 'public';
        if (effVis !== 'followers') return true;
        const creatorId = v.ownerId || v.sellerId || '';
        if (currentUser?.uid && creatorId === currentUser.uid) return true;
        return allowedFollowingSet.has(creatorId) || allowedFollowingSet.has(v.sellerId);
      });

      // Recompute exact clicked video index AFTER visibility filtering so the user ALWAYS lands on the exact clicked Reel
      if (initialSelectedVideo && activeTab === 'foryou' && !selectedHashtag) {
        const targetCanonicalId = initialSelectedVideo.mediaId || initialSelectedVideo.id;
        const targetR2 = initialSelectedVideo.r2Key || initialSelectedVideo.videoKey || '';
        const postIdx = list.findIndex(
          (v) =>
            v.id === initialSelectedVideo.id ||
            (v.mediaId || v.id) === targetCanonicalId ||
            (targetR2 && (v.r2Key === targetR2 || v.videoKey === targetR2))
        );
        if (postIdx >= 0) {
          targetStartIndex = postIdx;
        } else {
          list = [initialSelectedVideo, ...list];
          targetStartIndex = 0;
        }
      } else if (initialVideoId && activeTab === 'foryou' && !selectedHashtag) {
        const postIdx = list.findIndex(
          (v) => v.id === initialVideoId || v.mediaId === initialVideoId
        );
        if (postIdx >= 0) {
          targetStartIndex = postIdx;
        }
      }

      if (activeTab === 'foryou' && !selectedHashtag && list.length > 0) {
        try {
          localStorage.setItem(REELS_CACHE_KEY, JSON.stringify(list.slice(0, 20)));
        } catch {}
      }

      setVideos(list);
      setCurrentIndex(Math.min(Math.max(0, targetStartIndex), Math.max(0, list.length - 1)));
      setLoading(false);

      // Hydrate persistent likes, favorites, shares, creator metadata, and creator statuses
      const mediaIds = list.map((v) => v.mediaId || v.id).filter(Boolean);
      const creatorIds = list.map((v) => v.ownerId || v.sellerId).filter(Boolean);

      const [persistedLikes, persistedFavs, persistedShares] = await Promise.all([
        currentUser?.uid ? fetchUserMediaLikes(currentUser.uid) : Promise.resolve(new Set<string>()),
        currentUser?.uid ? fetchUserVideoFavorites(currentUser.uid) : Promise.resolve(new Set<string>()),
        fetchMediaShareCounts(mediaIds)
      ]);

      const nextLikesCount: Record<string, number> = {};
      const nextFavsCount: Record<string, number> = {};
      const nextSharesCount: Record<string, number> = {};
      const nextLiked: Record<string, boolean> = {};
      const nextFav: Record<string, boolean> = {};

      list.forEach((v) => {
        const canonicalId = v.mediaId || v.id;
        const workerLiked = Boolean(currentUser && v.likedBy?.includes(currentUser.uid));
        const isLiked = persistedLikes.has(canonicalId) || persistedLikes.has(v.id) || workerLiked;
        const baseLikes = Number(v.likeCount ?? v.likes ?? 0);
        nextLiked[v.id] = isLiked;
        nextLikesCount[v.id] = isLiked && baseLikes === 0 ? 1 : baseLikes;

        const workerFav = Boolean(currentUser && v.favoritedBy?.includes(currentUser.uid));
        const isFav = persistedFavs.has(canonicalId) || persistedFavs.has(v.id) || workerFav;
        const baseFavs = Number(v.favoritesCount || 0);
        nextFav[v.id] = isFav;
        nextFavsCount[v.id] = isFav && baseFavs === 0 ? 1 : baseFavs;

        const workerShares = Number(v.shareCount ?? v.sharesCount ?? 0);
        const firestoreShares = Number(persistedShares[canonicalId] ?? persistedShares[v.id] ?? 0);
        nextSharesCount[v.id] = Math.max(workerShares, firestoreShares);
      });

      setLikesCountMap(nextLikesCount);
      setFavsCountMap(nextFavsCount);
      setSharesCountMap(nextSharesCount);
      likedGuardRef.current = nextLiked;
      setLikedMap(nextLiked);
      setFavoritedMap(nextFav);

      resolveAndCacheUsersMeta(creatorIds);
      resolveCreatorsStatuses(creatorIds);
    } catch (err: any) {
      console.error('[VideoFeedScreen] Worker Feed Error:', err);
      const stillOnline = isLikelyNetworkError(err)
        ? await checkRealInternetConnection(2500, true)
        : await checkRealInternetConnection(2500);
      if (!stillOnline) {
        setOfflineError(true);
        setWorkerError(null);
      } else {
        setOfflineError(false);
        setWorkerError(err?.message || 'Service temporairement indisponible');
      }
      setLoading(false);
    }
  };

  // Canonical real-time follows & blocked listeners
  useEffect(() => {
    if (!currentUser?.uid) {
      setFollowedMap({});
      setBlockedIdsSet(new Set());
      return;
    }
    const unsubFollows = subscribeToFollowLists(currentUser.uid, (_fIds, gIds) => {
      const nextMap: Record<string, boolean> = {};
      gIds.forEach((id) => {
        nextMap[id] = true;
      });
      setFollowedMap(nextMap);
    });
    const unsubBlocked = subscribeToBlockedIds(currentUser.uid, (allBlocked) => {
      setBlockedIdsSet(allBlocked);
    });
    return () => {
      unsubFollows();
      unsubBlocked();
    };
  }, [currentUser?.uid]);

  useEffect(() => {
    setLoading(true);
    loadWorkerFeed();
  }, [activeTab, currentUser?.uid, selectedHashtag, initialSelectedVideo?.id, initialVideoId]);

  // Auto-reload immediately when internet returns after offline failure
  useEffect(() => {
    if (isOnline && offlineError) {
      setOfflineError(false);
      setLoading(true);
      loadWorkerFeed();
    }
  }, [isOnline, offlineError]);

  // Auto-refresh poll every 10 seconds if feed is empty (only when online and no server error)
  useEffect(() => {
    if (videos.length === 0 && !loading && !workerError && !offlineError && isOnline) {
      const interval = setInterval(() => {
        loadWorkerFeed();
      }, 10000);
      return () => clearInterval(interval);
    }
  }, [videos.length, loading, workerError, offlineError, isOnline]);

  // 1-second view reporting + 50-video friend discovery slider
  useEffect(() => {
    const vid = videos[currentIndex];
    const vidId = vid?.mediaId || vid?.id;
    if (!vidId || !isPlaying) return;
    if (viewLoggedMapRef.current[vidId]) return;

    const timer = setTimeout(() => {
      if (!viewLoggedMapRef.current[vidId]) {
        viewLoggedMapRef.current[vidId] = true;
        sendView(vidId, currentUser?.uid || 'anonymous');
        if (currentUser?.uid && userProfile?.parrainId) {
          trackFilleulAmbassadorActivity(currentUser.uid, 'video_view', vidId, userProfile).catch(() => {});
        }
        incrementWatchedReelsCount(currentUser?.uid, userProfile?.watchedVideosCount)
          .then(({ shouldShowDiscovery }) => {
            if (shouldShowDiscovery) {
              setShowReelsFriendsSlider(true);
            }
          })
          .catch(() => {});
      }
    }, 1000);

    return () => clearTimeout(timer);
  }, [currentIndex, videos, isPlaying, currentUser?.uid, userProfile?.parrainId, userProfile?.watchedVideosCount]);

  const currentVideo = videos[currentIndex] || null;

  const getEffectiveVideo = (v: VideoItem): VideoItem & Partial<VideoStudioMetadata> => {
    const key = v.mediaId || v.id;
    const safeKey = key ? toSafeVideoDocId(key) : '';
    const meta = (safeKey && studioMetaMap[safeKey]) || (key && studioMetaMap[key]) || undefined;
    return {
      ...v,
      ...(meta || {}),
      musicTrack: meta?.musicTrack ?? v.musicTrack,
      muteOriginalAudio: meta?.muteOriginalAudio ?? v.muteOriginalAudio,
      originalVolume: meta?.originalVolume ?? v.originalVolume,
      musicVolume: meta?.musicVolume ?? v.musicVolume,
      composerMode: meta?.composerMode ?? v.composerMode,
      visibility: meta?.visibility ?? v.visibility,
      thumbnailUrl: meta?.thumbnailUrl || v.thumbnailUrl,
      subtitles: meta?.subtitles ?? v.subtitles,
      videoFilters: meta?.videoFilters ?? v.videoFilters,
      speed: meta?.speed ?? v.speed,
      trimStart: meta?.trimStart ?? v.trimStart,
      trimEnd: meta?.trimEnd ?? v.trimEnd,
      timelineClips:
        meta?.timelineClips && meta.timelineClips.length > 0 ? meta.timelineClips : v.timelineClips,
      overlayClips:
        meta?.overlayClips && meta.overlayClips.length > 0 ? meta.overlayClips : v.overlayClips,
      pinnedProducts:
        meta?.pinnedProducts && meta.pinnedProducts.length > 0 ? meta.pinnedProducts : v.pinnedProducts,
      textOverlays:
        meta?.textOverlays && meta.textOverlays.length > 0 ? meta.textOverlays : v.textOverlays,
      commercialBadges:
        meta?.commercialBadges && meta.commercialBadges.length > 0
          ? meta.commercialBadges
          : v.commercialBadges
    };
  };

  const effectiveVideo = currentVideo ? getEffectiveVideo(currentVideo) : null;

  const getPlaybackUrl = (v: VideoItem): string =>
    v.url || getWorkerMediaUrl(v.r2Key || v.videoKey || v.videoUrl, currentUser?.uid);

  const currentVideoPlaybackUrl = currentVideo ? getPlaybackUrl(currentVideo) : '';

  useEffect(() => {
    setActiveFeedSeqIndex(-1);
  }, [currentIndex]);

  // Fetch studio metadata for current & adjacent videos
  useEffect(() => {
    [currentIndex - 1, currentIndex, currentIndex + 1].forEach((idx) => {
      const item = videos[idx];
      const rawKey = item ? item.mediaId || item.id : '';
      const key = rawKey ? toSafeVideoDocId(rawKey) : '';
      if (!key || fetchedStudioIdsRef.current.has(key)) return;
      fetchedStudioIdsRef.current.add(key);
      getVideoStudioMetadata(key)
        .then((meta) => {
          if (meta) {
            setStudioMetaMap((prev) => ({ ...prev, [key]: meta }));
          }
        })
        .catch(() => {});
    });
  }, [currentIndex, videos]);

  useEffect(() => {
    if (!currentVideo) return;
    resolveAndCacheUsersMeta([currentVideo.ownerId, currentVideo.sellerId]);
  }, [currentVideo?.ownerId, currentVideo?.sellerId, resolveAndCacheUsersMeta]);

  // Pause background video cleanly if creator action modal, status viewer, or basket modal is open
  const isOverlayPausingVideo = Boolean(creatorActionModal || statusViewerState.isOpen);

  // Advance sequence image clips cleanly after main video ends
  useEffect(() => {
    const seqClips = effectiveVideo?.timelineClips || [];
    if (activeFeedSeqIndex < 0 || seqClips.length === 0) return;
    if (activeFeedSeqIndex >= seqClips.length) {
      setActiveFeedSeqIndex(-1);
      return;
    }
    const clip = seqClips[activeFeedSeqIndex];
    if (!clip || clip.kind !== 'image') return;
    const ms = Math.max(1500, Number(clip.durationSec || 3) * 1000);
    const timer = setTimeout(() => {
      if (activeFeedSeqIndex + 1 < seqClips.length) {
        setActiveFeedSeqIndex((i) => i + 1);
      } else {
        setActiveFeedSeqIndex(-1);
      }
    }, ms);
    return () => clearTimeout(timer);
  }, [activeFeedSeqIndex, effectiveVideo?.timelineClips]);

  // Reset 2x fast-forward and progress when slide changes or overlay opens, and cleanup timers on unmount
  useEffect(() => {
    setVideoCurrentTime(0);
    setVideoDuration(0);
    setIsScrubbingProgress(false);
  }, [currentIndex]);

  useEffect(() => {
    isLongPressActiveRef.current = false;
    setIsFastForwarding(false);
  }, [currentIndex, showComments, showShareModal, showMoreModal, isOverlayPausingVideo]);

  useEffect(() => {
    const cancelHold = () => {
      if (longPressTimerRef.current) {
        clearTimeout(longPressTimerRef.current);
        longPressTimerRef.current = null;
      }
      if (isLongPressActiveRef.current) {
        isLongPressActiveRef.current = false;
        setIsFastForwarding(false);
      }
      activeGesturePointerIdRef.current = null;
    };
    window.addEventListener('blur', cancelHold);
    return () => {
      window.removeEventListener('blur', cancelHold);
      if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
      if (singleTapTimerRef.current) clearTimeout(singleTapTimerRef.current);
    };
  }, []);

  // Control video + music audio playback across the 3-slide window
  useEffect(() => {
    const shouldPlayActive = isPlaying && !isOverlayPausingVideo;
    const baseSpeed = Number(effectiveVideo?.speed || 1);
    const speedVal = isFastForwarding
      ? 2
      : Number.isFinite(baseSpeed) && baseSpeed > 0
        ? baseSpeed
        : 1;
    const hasExternalMusic = Boolean(
      effectiveVideo?.musicTrack?.audioUrl && effectiveVideo?.musicTrack?.source !== 'original'
    );
    const shouldMuteOriginal = isMuted || Boolean(effectiveVideo?.muteOriginalAudio);
    const origVol = effectiveVideo?.muteOriginalAudio
      ? 0
      : effectiveVideo?.originalVolume != null
        ? Math.max(0, Math.min(1, Number(effectiveVideo.originalVolume)))
        : hasExternalMusic
          ? 0.28
          : 1;
    const musVol =
      effectiveVideo?.musicVolume != null
        ? Math.max(0, Math.min(1, Number(effectiveVideo.musicVolume)))
        : 0.92;

    Object.entries(videoRefsMap.current).forEach(([idxStr, el]) => {
      if (!el) return;
      const idx = Number(idxStr);
      if (idx === currentIndex) {
        el.playbackRate = speedVal;
        el.muted = shouldMuteOriginal;
        el.volume = origVol;
        if (shouldPlayActive && activeFeedSeqIndex === -1) {
          el.play().catch(() => {});
        } else {
          el.pause();
        }
      } else {
        try {
          el.pause();
        } catch {}
      }
    });

    Object.entries(blurVideoRefsMap.current).forEach(([idxStr, el]) => {
      if (!el) return;
      const idx = Number(idxStr);
      if (idx === currentIndex) {
        el.playbackRate = speedVal;
        if (shouldPlayActive && activeFeedSeqIndex === -1) {
          el.play().catch(() => {});
        } else {
          el.pause();
        }
      } else {
        try {
          el.pause();
        } catch {}
      }
    });

    if (seqClipVideoRef.current) {
      seqClipVideoRef.current.playbackRate = speedVal;
    }

    const audioEl = musicAudioRef.current;
    if (audioEl) {
      const audioSrc = effectiveVideo?.musicTrack?.audioUrl || '';
      if (audioSrc) {
        if (audioEl.src !== audioSrc) {
          audioEl.src = audioSrc;
          audioEl.currentTime = 0;
        }
        audioEl.playbackRate = speedVal;
        audioEl.muted = isMuted;
        audioEl.volume = musVol;
        if (shouldPlayActive) {
          audioEl.play().catch(() => {});
        } else {
          audioEl.pause();
        }
      } else {
        audioEl.pause();
        if (audioEl.getAttribute('src')) {
          audioEl.removeAttribute('src');
        }
      }
    }
  }, [
    currentIndex,
    isPlaying,
    isFastForwarding,
    isMuted,
    isOverlayPausingVideo,
    activeFeedSeqIndex,
    currentVideo?.videoUrl,
    effectiveVideo?.musicTrack?.audioUrl,
    effectiveVideo?.musicTrack?.source,
    effectiveVideo?.muteOriginalAudio,
    effectiveVideo?.originalVolume,
    effectiveVideo?.musicVolume,
    effectiveVideo?.speed,
    videos.length
  ]);

  useEffect(() => {
    const prodIds = new Set<string>();
    const activeVid = videos[currentIndex];
    if (activeVid) {
      const studioMeta = studioMetaMap[toSafeVideoDocId(activeVid.mediaId || activeVid.id)];
      const pinned = studioMeta?.pinnedProducts || activeVid.pinnedProducts || [];
      pinned.forEach((p) => { if (p?.id) prodIds.add(p.id); });
      if (activeVid.attachedProductId) prodIds.add(activeVid.attachedProductId);
    }
    basketModalState?.products.forEach((p) => { if (p?.id) prodIds.add(p.id); });

    const toFetch = Array.from(prodIds).filter((id) => !fetchedPinnedIdsRef.current.has(id));
    if (toFetch.length === 0) return;

    toFetch.forEach((id) => fetchedPinnedIdsRef.current.add(id));
    Promise.all(
      toFetch.map(async (id) => {
        try {
          const snap = await getDoc(doc(db, 'services', id));
          if (snap.exists()) {
            return { ...(snap.data() as ServiceItem), id: snap.id };
          }
        } catch {}
        return null;
      })
    ).then((results) => {
      const updates: Record<string, ServiceItem> = {};
      results.forEach((srv) => {
        if (srv) updates[srv.id] = srv;
      });
      if (Object.keys(updates).length > 0) {
        setPinnedServicesMap((prev) => ({ ...prev, ...updates }));
      }
    });
  }, [videos, currentIndex, studioMetaMap, basketModalState]);

  const handleQuickBasketOrder = async (
    product: LinkedProductInfo,
    sellerId: string,
    sellerName: string,
    sellerMoney?: string,
    orderSource: 'video' | 'reel' = 'video'
  ) => {
    if (!currentUser) {
      openAuthModal('Connectez-vous pour commander ce produit');
      return;
    }
    setOrderingProductId(product.id);
    try {
      let resolvedMoney = sellerMoney || userMetaMap[sellerId]?.moneyNumber || '';
      if (!resolvedMoney && sellerId) {
        try {
          const uSnap = await getDoc(doc(db, 'users', sellerId));
          if (uSnap.exists()) {
            resolvedMoney = String((uSnap.data() as any)?.moneyNumber || '');
          }
        } catch {}
      }

      let liveService = pinnedServicesMap[product.id];
      if (!liveService && product.id) {
        try {
          const sSnap = await getDoc(doc(db, 'services', product.id));
          if (sSnap.exists()) {
            liveService = { ...(sSnap.data() as ServiceItem), id: sSnap.id };
            setPinnedServicesMap((prev) => ({ ...prev, [sSnap.id]: liveService! }));
          }
        } catch {}
      }

      const pricing = computeEffectiveServicePricing(
        liveService || {
          id: product.id,
          price: Number(product.price || 0),
          currency: product.currency || 'USD',
          ambassadorDiscountPercent: product.ambassadorDiscountPercent,
          ownerId: sellerId
        },
        userProfile,
        sellerId === currentUser.uid
      );

      const orderDocId = 'CMD' + Math.floor(100000 + Math.random() * 900000);
      const priceVal = pricing.finalPrice;
      const currencyVal = liveService?.currency || product.currency || 'USD';

      await setDoc(doc(db, 'orders', orderDocId), {
        orderId: orderDocId,
        orderNumber: orderDocId,
        source: orderSource,
        productId: product.id,
        serviceId: product.id,
        serviceTitle: product.title,
        productName: product.title,
        serviceImage: product.imageUrl || product.imageKey || '',
        productImage: product.imageUrl || product.imageKey || '',
        serviceType: product.type === 'Service' ? 'Service' : 'Produit',
        fulfillmentType: 'physical',
        vendeurId: sellerId,
        sellerId,
        sellerName,
        clientId: currentUser.uid,
        buyerId: currentUser.uid,
        buyerName: userProfile?.displayName || currentUser.displayName || 'Client',
        buyerEmail: currentUser.email || '',
        buyerPhone: userProfile?.phone || '',
        vendeurMoneyNumber: resolvedMoney,
        quantity: 1,
        productPrice: priceVal,
        amount: priceVal,
        ...(pricing.appliedDiscountPct > 0
          ? {
              ambassadorDiscountPercent: pricing.appliedDiscountPct,
              ambassadorDiscountAmount: pricing.discountAmount
            }
          : {}),
        currency: currencyVal,
        status: 'commande_laissee',
        date: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });

      setOrderedSuccessInfo({
        orderNumber: orderDocId,
        productTitle: product.title,
        priceLabel: formatExactPrice(priceVal, currencyVal),
        sellerMoneyNumber: resolvedMoney
      });
      setCopiedSellerMoney(false);
    } catch (err) {
      console.error('Quick basket order error:', err);
      showToast('Erreur lors de la commande, réessayez');
    } finally {
      setOrderingProductId(null);
    }
  };

  // Smooth animated slide navigation
  const animateToSlide = useCallback(
    (direction: 'next' | 'prev') => {
      if (isAnimatingTransition) return;
      if (direction === 'next' && currentIndex >= videos.length - 1) return;
      if (direction === 'prev' && currentIndex <= 0) return;

      const containerHeight =
        slideContainerRef.current?.clientHeight || window.innerHeight || 720;

      setIsDragging(false);
      setDragOffsetY(0);
      setIsAnimatingTransition(true);
      setSlideAnimateOffsetPx(direction === 'next' ? -containerHeight : containerHeight);

      setTimeout(() => {
        setIsAnimatingTransition(false);
        setSlideAnimateOffsetPx(0);
        setCurrentIndex((i) => (direction === 'next' ? i + 1 : i - 1));
        setIsPlaying(true);
      }, 310);
    },
    [currentIndex, videos.length, isAnimatingTransition]
  );

  // Keyboard navigation
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (showComments || showShareModal || showMoreModal || commentImageLightbox) return;
      if (e.key === 'ArrowDown') animateToSlide('next');
      if (e.key === 'ArrowUp') animateToSlide('prev');
      if (e.key === ' ') {
        e.preventDefault();
        setIsPlaying((p) => !p);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [animateToSlide, showComments, showShareModal, showMoreModal, commentImageLightbox]);

  // Touch drag tracking for authentic smooth TikTok swipe
  const handleTouchStart = (e: React.TouchEvent) => {
    if (showComments || showShareModal || showMoreModal || creatorActionModal || statusViewerState.isOpen || commentImageLightbox || isAnimatingTransition) {
      return;
    }
    touchStartYRef.current = e.touches[0].clientY;
    touchStartTimeRef.current = Date.now();
    setIsDragging(true);
    setDragOffsetY(0);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!isDragging || isAnimatingTransition || isLongPressActiveRef.current) return;
    const rawDelta = e.touches[0].clientY - touchStartYRef.current;
    // Apply rubber-band resistance at feed boundaries (first or last video)
    if ((currentIndex === 0 && rawDelta > 0) || (currentIndex >= videos.length - 1 && rawDelta < 0)) {
      setDragOffsetY(rawDelta * 0.25);
    } else {
      setDragOffsetY(rawDelta);
    }
  };

  const handleTouchEnd = () => {
    if (!isDragging) return;
    setIsDragging(false);
    const containerHeight =
      slideContainerRef.current?.clientHeight || window.innerHeight || 720;
    const elapsed = Math.max(1, Date.now() - touchStartTimeRef.current);
    const velocity = Math.abs(dragOffsetY) / elapsed;
    const passedThreshold = Math.abs(dragOffsetY) > containerHeight * 0.14 || (velocity > 0.35 && Math.abs(dragOffsetY) > 32);

    if (passedThreshold && dragOffsetY < 0 && currentIndex < videos.length - 1) {
      animateToSlide('next');
    } else if (passedThreshold && dragOffsetY > 0 && currentIndex > 0) {
      animateToSlide('prev');
    } else if (Math.abs(dragOffsetY) > 4) {
      // Snap cleanly back to rest
      setIsAnimatingTransition(true);
      setSlideAnimateOffsetPx(0);
      setDragOffsetY(0);
      setTimeout(() => setIsAnimatingTransition(false), 260);
    } else {
      setDragOffsetY(0);
    }
  };

  const handleWheelSlide = (e: React.WheelEvent) => {
    if (showComments || showShareModal || showMoreModal || isAnimatingTransition || wheelLockRef.current) {
      return;
    }
    if (Math.abs(e.deltaY) < 35) return;
    wheelLockRef.current = true;
    if (e.deltaY > 0) {
      animateToSlide('next');
    } else {
      animateToSlide('prev');
    }
    setTimeout(() => {
      wheelLockRef.current = false;
    }, 450);
  };

  // Like Toggle with persistent Firestore + Worker sync
  const handleToggleLike = async (vid: VideoItem) => {
    if (!currentUser) {
      openAuthModal('Connectez-vous pour liker cette vidéo');
      return;
    }

    const vidId = vid.id;
    const workerMediaId = vid.mediaId || vid.id;
    const isCurrentlyLiked = !!likedMap[vidId];
    const newLiked = !isCurrentlyLiked;

    likedGuardRef.current[vidId] = newLiked;
    setLikedMap((prev) => ({ ...prev, [vidId]: newLiked }));
    setLikesCountMap((prev) => ({
      ...prev,
      [vidId]: Math.max(0, (prev[vidId] ?? vid.likeCount ?? vid.likes ?? 0) + (newLiked ? 1 : -1))
    }));

    await toggleVideoLike(vidId, currentUser.uid, isCurrentlyLiked, workerMediaId);
  };

  // TikTok Double-Tap Like: triggers big heart animation & adds +1 ONLY if not already liked
  const handleDoubleTapLike = async (vid: VideoItem) => {
    const vidId = vid.id;
    const burstId = ++heartBurstSeqRef.current;
    setCenterHeartBursts((prev) => [...prev.slice(-3), { id: burstId, videoId: vidId }]);
    setTimeout(() => {
      setCenterHeartBursts((prev) => prev.filter((item) => item.id !== burstId));
    }, 850);

    if (!currentUser) {
      openAuthModal('Connectez-vous pour liker cette vidéo');
      return;
    }

    if (likedGuardRef.current[vidId] || likedMap[vidId]) {
      return;
    }

    likedGuardRef.current[vidId] = true;
    const workerMediaId = vid.mediaId || vid.id;
    setLikedMap((prev) => ({ ...prev, [vidId]: true }));
    setLikesCountMap((prev) => ({
      ...prev,
      [vidId]: Math.max(0, (prev[vidId] ?? vid.likeCount ?? vid.likes ?? 0) + 1)
    }));

    await toggleVideoLike(vidId, currentUser.uid, false, workerMediaId);
  };

  // Unified TikTok 3-gesture handler: 1 tap = Play/Pause, 2 rapid taps = Heart +1, Long press = 2x speed
  const handleVideoStagePointerDown = (e: React.PointerEvent, isActiveSlide: boolean) => {
    if (!isActiveSlide) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    activeGesturePointerIdRef.current = e.pointerId;
    pointerDownPosRef.current = { x: e.clientX, y: e.clientY };
    pointerMovedRef.current = false;
    isLongPressActiveRef.current = false;

    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }

    longPressTimerRef.current = setTimeout(() => {
      longPressTimerRef.current = null;
      if (singleTapTimerRef.current) {
        clearTimeout(singleTapTimerRef.current);
        singleTapTimerRef.current = null;
      }
      lastTapTimeRef.current = 0;
      isLongPressActiveRef.current = true;
      setIsFastForwarding(true);
    }, 320);
  };

  const handleVideoStagePointerMove = (e: React.PointerEvent) => {
    if (activeGesturePointerIdRef.current !== e.pointerId || !pointerDownPosRef.current) return;
    const dx = Math.abs(e.clientX - pointerDownPosRef.current.x);
    const dy = Math.abs(e.clientY - pointerDownPosRef.current.y);
    if (dx > 12 || dy > 12) {
      pointerMovedRef.current = true;
      if (!isLongPressActiveRef.current && longPressTimerRef.current) {
        clearTimeout(longPressTimerRef.current);
        longPressTimerRef.current = null;
      }
    }
  };

  const handleVideoStagePointerUp = (
    e: React.PointerEvent,
    slideVid: VideoItem,
    isActiveSlide: boolean
  ) => {
    if (activeGesturePointerIdRef.current !== e.pointerId) return;
    activeGesturePointerIdRef.current = null;
    pointerDownPosRef.current = null;

    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }

    if (isLongPressActiveRef.current) {
      isLongPressActiveRef.current = false;
      setIsFastForwarding(false);
      return;
    }

    if (!isActiveSlide || pointerMovedRef.current) return;

    const now = Date.now();
    if (now - lastTapTimeRef.current <= 270) {
      if (singleTapTimerRef.current) {
        clearTimeout(singleTapTimerRef.current);
        singleTapTimerRef.current = null;
      }
      lastTapTimeRef.current = 0;
      handleDoubleTapLike(slideVid);
      return;
    }

    lastTapTimeRef.current = now;
    if (singleTapTimerRef.current) {
      clearTimeout(singleTapTimerRef.current);
    }
    singleTapTimerRef.current = setTimeout(() => {
      singleTapTimerRef.current = null;
      lastTapTimeRef.current = 0;
      setIsPlaying((p) => !p);
    }, 270);
  };

  const handleVideoStagePointerCancel = (e: React.PointerEvent) => {
    if (activeGesturePointerIdRef.current !== e.pointerId) return;
    activeGesturePointerIdRef.current = null;
    pointerDownPosRef.current = null;
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    if (isLongPressActiveRef.current) {
      isLongPressActiveRef.current = false;
      setIsFastForwarding(false);
    }
  };

  const formatDurationLabel = (secs: number) => {
    if (!Number.isFinite(secs) || secs < 0) return '0:00';
    const total = Math.floor(secs);
    const m = Math.floor(total / 60);
    const s = total % 60;
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  const seekActiveVideoFromPointer = (
    e: React.PointerEvent<HTMLDivElement>,
    tStart: number,
    tEnd: number
  ) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width) return;
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const vidEl = videoRefsMap.current[currentIndex];
    const blurEl = blurVideoRefsMap.current[currentIndex];
    const rawDuration = vidEl && Number.isFinite(vidEl.duration) && vidEl.duration > 0
      ? vidEl.duration
      : videoDuration;
    if (!rawDuration || rawDuration <= 0) return;

    const minT = Math.max(0, tStart);
    const maxT = tEnd > minT + 0.5 ? Math.min(rawDuration, tEnd) : rawDuration;
    const targetTime = minT + ratio * Math.max(0.1, maxT - minT);

    if (vidEl) vidEl.currentTime = targetTime;
    if (blurEl) blurEl.currentTime = targetTime;
    setVideoCurrentTime(targetTime);
  };

  // Bookmark / Favorite Toggle with persistent Firestore snapshot
  const handleToggleFavorite = async (vid: VideoItem) => {
    if (!currentUser) {
      openAuthModal('Connectez-vous pour ajouter cette vidéo à vos favoris');
      return;
    }

    const vidId = vid.id;
    const isCurrentlyFav = !!favoritedMap[vidId];
    const newFav = !isCurrentlyFav;

    setFavoritedMap((prev) => ({ ...prev, [vidId]: newFav }));
    setFavsCountMap((prev) => ({
      ...prev,
      [vidId]: Math.max(0, (prev[vidId] || 0) + (newFav ? 1 : -1))
    }));

    showToast(newFav ? 'Ajouté à vos favoris' : 'Retiré de vos favoris');
    await toggleVideoFavorite(vidId, currentUser.uid, isCurrentlyFav, vid);
  };

  // Canonical Instant Follow Toggle -> real followers counter on Profile
  const handleToggleFollow = async (targetUserId: string) => {
    if (!targetUserId) return;
    if (!currentUser) {
      openAuthModal('Connectez-vous pour suivre cette personne');
      return;
    }
    if (targetUserId === currentUser.uid) return;

    const nextState = await toggleFollowUser(targetUserId);
    setFollowedMap((prev) => ({ ...prev, [targetUserId]: nextState }));
    if (nextState) {
      setJustFollowedMap((prev) => ({ ...prev, [targetUserId]: true }));
      setTimeout(() => {
        setJustFollowedMap((prev) => ({ ...prev, [targetUserId]: false }));
      }, 1400);
    }
    showToast(nextState ? 'Abonnement confirmé' : 'Désabonné');
  };

  // Real share recorder (increments UI + Worker + Firestore media_stats)
  const handleRecordShare = async (vid: VideoItem) => {
    const vidId = vid.id;
    const workerMediaId = vid.mediaId || vid.id;
    const baseCount = sharesCountMap[vidId] ?? vid.shareCount ?? vid.sharesCount ?? 0;
    const optimisticNext = baseCount + 1;

    setSharesCountMap((prev) => ({ ...prev, [vidId]: optimisticNext }));
    setVideos((prev) =>
      prev.map((item) =>
        item.id === vidId ? { ...item, shareCount: optimisticNext, sharesCount: optimisticNext } : item
      )
    );

    sendShare(workerMediaId, currentUser?.uid || 'anonymous');
    const savedCount = await incrementMediaShareCount(
      workerMediaId,
      currentUser?.uid || 'anonymous',
      baseCount
    );
    setSharesCountMap((prev) => ({ ...prev, [vidId]: Math.max(optimisticNext, savedCount) }));
  };

  const handleCopyLink = async () => {
    if (!currentVideo) return;
    await handleRecordShare(currentVideo);
    const shareUrl = buildCanonicalVideoUrl(currentVideo.mediaId || currentVideo.id);
    try {
      await navigator.clipboard.writeText(shareUrl);
    } catch {}
    showToast('Lien AUDIS de la vidéo copié !');
    setShowShareModal(false);
    setShowMoreModal(false);
  };

  // Translate description button inside ...plus / description
  const handleTranslateDescription = async (vid: VideoItem, fullText: string) => {
    if (!fullText.trim()) return;
    const vidId = vid.id;
    if (isLikelySameLanguage(fullText, language)) {
      showToast('Déjà dans ta langue');
      return;
    }
    if (translatedDescMap[vidId]) {
      setShowTranslatedDescMap((prev) => ({ ...prev, [vidId]: !prev[vidId] }));
      return;
    }
    setTranslatingVideoId(vidId);
    try {
      const targetLangName = LANGUAGE_LABELS[language] || 'Français';
      const translated = await translateTextWithAi(fullText, targetLangName);
      setTranslatedDescMap((prev) => ({ ...prev, [vidId]: translated }));
      setShowTranslatedDescMap((prev) => ({ ...prev, [vidId]: true }));
    } catch {
      showToast('Traduction indisponible');
    } finally {
      setTranslatingVideoId(null);
    }
  };

  // Open comments modal + fetch comment likes + fetch author badges/photos
  const handleOpenComments = async () => {
    if (!currentVideo) return;
    const workerMediaId = currentVideo.mediaId || currentVideo.id;
    setCommentError(null);
    setExpandedRepliesMap({});
    setReplyingTo(null);
    setShowComments(true);
    setLoadingComments(true);

    const [list, likedSet] = await Promise.all([
      fetchVideoComments(workerMediaId),
      currentUser?.uid
        ? fetchUserCommentLikes(currentUser.uid, workerMediaId)
        : Promise.resolve(new Set<string>())
    ]);

    const sortedList = [...list].sort(
      (a, b) => getTimestampMs(b.createdAt) - getTimestampMs(a.createdAt)
    );
    const likedObj: Record<string, boolean> = {};
    likedSet.forEach((cid) => {
      likedObj[cid] = true;
    });

    setComments(sortedList);
    setLikedCommentsMap(likedObj);
    setLoadingComments(false);
    resolveAndCacheUsersMeta(sortedList.map((c) => c.userId));
  };

  // Resolve parentId to root parent comment so replies NEVER detach as bottom top-level items
  const resolveRootParentId = (targetComment: VideoCommentItem | null): string | undefined => {
    if (!targetComment) return undefined;
    if (!targetComment.parentId) return targetComment.id;
    const parentExists = comments.find((c) => c.id === targetComment.parentId);
    return parentExists ? parentExists.parentId || parentExists.id : targetComment.parentId;
  };

  // Send text comment
  const handleSendTextComment = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!commentInput.trim() || !currentVideo) return;
    if (!currentUser) {
      openAuthModal('Connectez-vous pour commenter cette vidéo');
      return;
    }

    const text = commentInput.trim();
    setCommentInput('');
    setCommentError(null);
    const { ownerDisplayName } = resolveOwnerIdentity(userProfile, currentUser);
    const workerMediaId = currentVideo.mediaId || currentVideo.id;
    const rootParentId = resolveRootParentId(replyingTo);
    const myMeta = userMetaCacheRef.current[currentUser.uid];
    const myRawTier = String(userProfile?.niveauCreator || '').trim();
    const myCreatorStars =
      myMeta?.creatorStarsBadge ||
      (myRawTier && myRawTier.toLowerCase() !== 'starter' ? myRawTier : '') ||
      undefined;
    const myIsPro = Boolean(userProfile?.isPro || userProfile?.isPremium || myMeta?.isPro);

    const newC = await addVideoComment(workerMediaId, {
      userId: currentUser.uid,
      userName: ownerDisplayName || userProfile?.displayName || currentUser.displayName || '',
      userPhoto: getWorkerMediaUrl(
        userProfile?.profileImageKey || userProfile?.photoKey || userProfile?.photoURL || currentUser.photoURL || '',
        currentUser.uid
      ),
      isPro: myIsPro,
      creatorStarsBadge: myCreatorStars,
      text,
      parentId: rootParentId,
      replyToName: replyingTo?.userName
    });

    setComments((prev) => [newC, ...prev]);
    if (rootParentId) {
      setExpandedRepliesMap((prev) => ({
        ...prev,
        [rootParentId]: Math.max(5, (prev[rootParentId] || 0) + 1)
      }));
    }
    setVideos((prev) =>
      prev.map((v) =>
        v.id === currentVideo.id
          ? {
              ...v,
              commentCount: (v.commentCount ?? v.commentsCount ?? 0) + 1,
              commentsCount: (v.commentCount ?? v.commentsCount ?? 0) + 1
            }
          : v
      )
    );
    setReplyingTo(null);
  };

  // Send Image Comment via Paperclip ("Épingle") button
  const handleSelectCommentImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !currentVideo) return;
    if (!currentUser) {
      openAuthModal('Connectez-vous pour envoyer une image en commentaire');
      return;
    }

    const workerMediaId = currentVideo.mediaId || currentVideo.id;
    const { ownerUsername, ownerDisplayName } = resolveOwnerIdentity(userProfile, currentUser);
    const { region, country } = resolveUserLocation(userProfile);
    const rootParentId = resolveRootParentId(replyingTo);
    const myMeta = userMetaCacheRef.current[currentUser.uid];
    const myRawTier = String(userProfile?.niveauCreator || '').trim();
    const myCreatorStars =
      myMeta?.creatorStarsBadge ||
      (myRawTier && myRawTier.toLowerCase() !== 'starter' ? myRawTier : '') ||
      undefined;
    const myIsPro = Boolean(userProfile?.isPro || userProfile?.isPremium || myMeta?.isPro);

    setSendingImageComment(true);
    setCommentError(null);

    try {
      const uploadPayloadBase = {
        file,
        userId: currentUser.uid,
        caption: commentInput.trim() || currentVideo.title || '',
        price: 0,
        region,
        country,
        ownerUsername,
        ownerDisplayName,
        ownerAvatarKey: extractR2Key(userProfile?.profileImageKey || userProfile?.photoKey || userProfile?.photoURL || ''),
        fileName: file.name || `comment_img_${Date.now()}.jpg`
      };

      let res;
      try {
        res = await uploadMediaToWorker({
          ...uploadPayloadBase,
          kind: 'comment-image'
        });
      } catch (firstErr: any) {
        if (String(firstErr?.message || '').includes('400')) {
          res = await uploadMediaToWorker({
            ...uploadPayloadBase,
            kind: 'message-image'
          });
        } else {
          throw firstErr;
        }
      }

      const captionText = commentInput.trim();
      if (captionText) setCommentInput('');

      const newC = await addVideoComment(workerMediaId, {
        userId: currentUser.uid,
        userName: ownerDisplayName || userProfile?.displayName || currentUser.displayName || '',
        userPhoto: getWorkerMediaUrl(
          userProfile?.profileImageKey || userProfile?.photoKey || userProfile?.photoURL || currentUser.photoURL || '',
          currentUser.uid
        ),
        isPro: myIsPro,
        creatorStarsBadge: myCreatorStars,
        text: captionText,
        imageUrl: res.fileUrl,
        imageKey: res.r2Key || res.key,
        mediaId: res.mediaId,
        r2Key: res.r2Key,
        size: res.size,
        parentId: rootParentId,
        replyToName: replyingTo?.userName
      });

      setComments((prev) => [newC, ...prev]);
      if (rootParentId) {
        setExpandedRepliesMap((prev) => ({
          ...prev,
          [rootParentId]: Math.max(5, (prev[rootParentId] || 0) + 1)
        }));
      }
      setVideos((prev) =>
        prev.map((v) =>
          v.id === currentVideo.id
            ? {
                ...v,
                commentCount: (v.commentCount ?? v.commentsCount ?? 0) + 1,
                commentsCount: (v.commentCount ?? v.commentsCount ?? 0) + 1
              }
            : v
        )
      );
      setReplyingTo(null);
      showToast('Image envoyée en commentaire');
    } catch (uploadErr: any) {
      setCommentError(uploadErr?.message || 'Échec envoi de l’image');
      showToast('Échec envoi image');
    } finally {
      setSendingImageComment(false);
    }
  };

  // Toggle Like on a Comment (persisted in comment_likes + media_comments)
  const handleToggleCommentLike = async (comment: VideoCommentItem) => {
    if (!currentVideo) return;
    if (!currentUser) {
      openAuthModal('Connectez-vous pour aimer ce commentaire');
      return;
    }

    const workerMediaId = currentVideo.mediaId || currentVideo.id;
    const isCurrentlyLiked = !!likedCommentsMap[comment.id];
    const optimisticLiked = !isCurrentlyLiked;
    const optimisticLikes = Math.max(0, (comment.likes || 0) + (optimisticLiked ? 1 : -1));

    setLikedCommentsMap((prev) => ({ ...prev, [comment.id]: optimisticLiked }));
    setComments((prev) =>
      prev.map((item) => (item.id === comment.id ? { ...item, likes: optimisticLikes } : item))
    );

    const res = await toggleCommentLike(
      comment.id,
      workerMediaId,
      currentUser.uid,
      isCurrentlyLiked,
      comment.likes || 0
    );
    setComments((prev) =>
      prev.map((item) => (item.id === comment.id ? { ...item, likes: res.likes } : item))
    );
  };

  // Group comments: Top-level comments sorted newest first + nested replies map
  const { topLevelComments, repliesByParentId } = useMemo(() => {
    const idSet = new Set(comments.map((c) => c.id));
    const roots: VideoCommentItem[] = [];
    const repliesMap: Record<string, VideoCommentItem[]> = {};

    for (const c of comments) {
      if (c.parentId && idSet.has(c.parentId)) {
        if (!repliesMap[c.parentId]) repliesMap[c.parentId] = [];
        repliesMap[c.parentId].push(c);
      } else {
        roots.push(c);
      }
    }

    roots.sort((a, b) => getTimestampMs(b.createdAt) - getTimestampMs(a.createdAt));
    Object.values(repliesMap).forEach((arr) => {
      arr.sort((a, b) => getTimestampMs(b.createdAt) - getTimestampMs(a.createdAt));
    });

    return { topLevelComments: roots, repliesByParentId: repliesMap };
  }, [comments]);

  // Audio Voice Comment Recording -> Worker -> R2
  const startRecordingAudioComment = async () => {
    if (!currentUser) {
      openAuthModal('Connectez-vous pour envoyer un commentaire audio');
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setCommentError('Microphone indisponible sur cet appareil.');
      showToast('Microphone inaccessible');
      return;
    }

    setCommentError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
      });
      const chosenMime = getSupportedAudioMimeType();
      recordingMimeRef.current = chosenMime;
      const mediaRecorder = chosenMime
        ? new MediaRecorder(stream, { mimeType: chosenMime })
        : new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];

      mediaRecorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) audioChunksRef.current.push(e.data);
      };

      mediaRecorder.onstop = async () => {
        const finalMime =
          mediaRecorder.mimeType || recordingMimeRef.current || audioChunksRef.current[0]?.type || 'audio/webm';
        const audioBlob = new Blob(audioChunksRef.current, { type: finalMime });
        if (!currentVideo) return;
        if (audioBlob.size <= 0) {
          setCommentError('Enregistrement vide. Maintenez plus longtemps.');
          return;
        }
        const measuredDuration = Math.max(
          1,
          Math.round((Date.now() - recordingStartMsRef.current) / 1000)
        );
        const ext = getAudioExtensionForMime(finalMime);
        const { ownerUsername, ownerDisplayName } = resolveOwnerIdentity(userProfile, currentUser);
        const { region, country } = resolveUserLocation(userProfile);
        const workerMediaId = currentVideo.mediaId || currentVideo.id;
        const rootParentId = resolveRootParentId(replyingTo);
        const myMeta = userMetaCacheRef.current[currentUser.uid];
        const myRawTier = String(userProfile?.niveauCreator || '').trim();
        const myCreatorStars =
          myMeta?.creatorStarsBadge ||
          (myRawTier && myRawTier.toLowerCase() !== 'starter' ? myRawTier : '') ||
          undefined;
        const myIsPro = Boolean(userProfile?.isPro || userProfile?.isPremium || myMeta?.isPro);

        setSendingAudioComment(true);
        setCommentError(null);
        try {
          showToast('Envoi du commentaire vocal...');
          const res = await uploadMediaToWorker({
            file: audioBlob,
            userId: currentUser.uid,
            kind: 'comment-audio',
            caption: currentVideo.title || '',
            price: 0,
            region,
            country,
            ownerUsername,
            ownerDisplayName,
            ownerAvatarKey: extractR2Key(userProfile?.profileImageKey || userProfile?.photoKey || userProfile?.photoURL || ''),
            fileName: `comment_${Date.now()}.${ext}`
          });
          const newC = await addVideoComment(workerMediaId, {
            userId: currentUser.uid,
            userName: ownerDisplayName || userProfile?.displayName || currentUser.displayName || '',
            userPhoto: getWorkerMediaUrl(
              userProfile?.profileImageKey || userProfile?.photoKey || userProfile?.photoURL || currentUser.photoURL || '',
              currentUser.uid
            ),
            isPro: myIsPro,
            creatorStarsBadge: myCreatorStars,
            audioUrl: res.fileUrl,
            audioKey: res.key,
            r2Key: res.r2Key,
            mediaId: res.mediaId,
            audioDuration: measuredDuration,
            size: res.size,
            parentId: rootParentId,
            replyToName: replyingTo?.userName
          });
          setComments((prev) => [newC, ...prev]);
          if (rootParentId) {
            setExpandedRepliesMap((prev) => ({
              ...prev,
              [rootParentId]: Math.max(5, (prev[rootParentId] || 0) + 1)
            }));
          }
          setVideos((prev) =>
            prev.map((v) =>
              v.id === currentVideo.id
                ? {
                    ...v,
                    commentCount: (v.commentCount ?? v.commentsCount ?? 0) + 1,
                    commentsCount: (v.commentCount ?? v.commentsCount ?? 0) + 1
                  }
                : v
            )
          );
          setReplyingTo(null);
          showToast('Commentaire vocal envoyé !');
        } catch (uploadErr: any) {
          console.error('Voice comment Worker upload error:', uploadErr);
          const msg = uploadErr?.message || 'Échec envoi du commentaire vocal';
          setCommentError(msg);
          showToast('Échec envoi du commentaire vocal');
        } finally {
          setSendingAudioComment(false);
          audioChunksRef.current = [];
        }
      };

      recordingStartMsRef.current = Date.now();
      mediaRecorder.start(200);
      setIsRecordingAudio(true);
      setRecordingSeconds(0);

      if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = setInterval(() => {
        setRecordingSeconds((s) => s + 1);
      }, 1000);
    } catch (err) {
      console.warn('Audio comment recorder note:', err);
      setCommentError('Permission refusée, clique à nouveau pour autoriser');
      showToast('Permission refusée, clique à nouveau pour autoriser');
    }
  };

  const stopRecordingAudioComment = () => {
    if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
    if (mediaRecorderRef.current && isRecordingAudio) {
      if (mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      mediaRecorderRef.current.stream.getTracks().forEach((t) => t.stop());
    }
    setIsRecordingAudio(false);
  };

  // Render badges helper: strictly Name -> Classic Blue ShieldCheck (if Pro) -> Creator Stars (if earned)
  const renderUserBadges = (isPro?: boolean, creatorStarsBadge?: string) => (
    <>
      {isPro && (
        <span title="Membre Pro Vérifié" className="text-blue-400 shrink-0 inline-flex items-center">
          <ShieldCheck size={14} strokeWidth={2.6} />
        </span>
      )}
      {creatorStarsBadge && (
        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded-full bg-amber-400/20 border border-amber-400/50 text-amber-300 font-black text-[9px] tracking-wide shrink-0">
          <Award size={9} className="text-amber-400 shrink-0" />
          <span>{creatorStarsBadge}</span>
        </span>
      )}
    </>
  );

  // Render a single comment item (used for both top-level and nested replies)
  const renderCommentRow = (c: VideoCommentItem, isReply = false) => {
    const cMeta = userMetaMap[c.userId];
    const resolvedPhoto = cMeta?.photoUrl || c.userPhoto || '';
    const isBroken = brokenAvatarKeys[`c_${c.id}`];
    const cIsPro = Boolean(cMeta?.isPro ?? c.isPro);
    const cCreatorStars = cMeta?.creatorStarsBadge || c.creatorStarsBadge || '';
    const isLikedComment = !!likedCommentsMap[c.id];
    const activeVidRef = videoRefsMap.current[currentIndex];
    const activeBlurRef = blurVideoRefsMap.current[currentIndex];

    return (
      <div
        key={c.id}
        className={`flex items-start gap-2.5 text-xs ${isReply ? 'pl-8 pt-2' : ''}`}
      >
        <button
          type="button"
          onClick={() => {
            if (c.userId) {
              setShowComments(false);
              onOpenSellerProfile(c.userId);
            }
          }}
          className="shrink-0 mt-0.5 cursor-pointer"
          title={`Voir le profil de ${c.userName}`}
        >
          {resolvedPhoto && !isBroken ? (
            <img
              src={resolvedPhoto}
              alt={c.userName}
              onError={() => setBrokenAvatarKeys((prev) => ({ ...prev, [`c_${c.id}`]: true }))}
              className={`${isReply ? 'w-6 h-6' : 'w-8 h-8'} rounded-full object-cover border border-zinc-800 bg-zinc-800`}
            />
          ) : (
            <div
              className={`${isReply ? 'w-6 h-6 text-[10px]' : 'w-8 h-8 text-xs'} rounded-full bg-zinc-800 border border-zinc-700 flex items-center justify-center font-bold text-zinc-200`}
            >
              {c.userName?.charAt(0)?.toUpperCase() || 'U'}
            </div>
          )}
        </button>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => {
                if (c.userId) {
                  setShowComments(false);
                  onOpenSellerProfile(c.userId);
                }
              }}
              className="font-bold text-zinc-200 hover:underline text-[11px] truncate max-w-[140px] cursor-pointer text-left"
            >
              {c.userName}
            </button>
            {renderUserBadges(cIsPro, cCreatorStars)}
            <span className="text-[10px] text-zinc-500">
              {typeof c.createdAt === 'string'
                ? new Date(c.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                : typeof c.createdAt?.toDate === 'function'
                  ? c.createdAt.toDate().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                  : ''}
            </span>
          </div>

          {c.replyToName && (
            <span className="text-[10px] text-blue-400 font-semibold block">
              En réponse à @{c.replyToName}
            </span>
          )}

          {c.text && (
            <p className="text-zinc-300 mt-0.5 leading-relaxed break-words">{c.text}</p>
          )}

          {/* Comment Image as compact square thumbnail -> click opens fullscreen lightbox */}
          {(c.imageUrl || c.imageKey) && (
            <button
              type="button"
              onClick={() =>
                setCommentImageLightbox(
                  getWorkerMediaUrl(c.imageKey || c.imageUrl || '', currentUser?.uid)
                )
              }
              className="mt-1.5 block rounded-xl overflow-hidden border border-zinc-700/80 hover:border-blue-400 transition-colors cursor-pointer"
              title="Agrandir l'image"
            >
              <img
                src={getWorkerMediaUrl(c.imageKey || c.imageUrl || '', currentUser?.uid)}
                alt="Image commentaire"
                className="w-14 h-14 object-cover bg-zinc-900"
              />
            </button>
          )}

          {/* Compact TikTok-height Voice Comment Player */}
          {(c.audioUrl || c.audioKey || c.r2Key) && (
            <div className="mt-1.5 px-2.5 py-1 rounded-2xl bg-zinc-900 border border-zinc-800 w-fit max-w-full">
              <WhatsAppAudioPlayer
                src={getWorkerMediaUrl(c.r2Key || c.audioKey || c.audioUrl, currentUser?.uid)}
                duration={c.audioDuration}
                senderName={c.userName}
                senderPhoto={resolvedPhoto}
                slim
                onPlayStart={() => {
                  if (activeVidRef) activeVidRef.pause();
                  if (activeBlurRef) activeBlurRef.pause();
                }}
                onPlayEnd={() => {
                  if (isPlaying && activeVidRef) activeVidRef.play().catch(() => {});
                  if (isPlaying && activeBlurRef) activeBlurRef.play().catch(() => {});
                }}
              />
            </div>
          )}

          <button
            type="button"
            onClick={() => setReplyingTo(c)}
            className="text-[10px] text-zinc-400 hover:text-white font-semibold mt-1 cursor-pointer"
          >
            Répondre
          </button>
        </div>

        {/* Clickable Comment Like Button with Persistent Memory */}
        <button
          type="button"
          onClick={() => handleToggleCommentLike(c)}
          className="flex flex-col items-center p-1 cursor-pointer group shrink-0"
          aria-label="Aimer le commentaire"
        >
          <Heart
            size={14}
            className={`transition-all ${
              isLikedComment
                ? 'text-rose-500 fill-rose-500 scale-110'
                : 'text-zinc-500 group-hover:text-rose-400'
            }`}
          />
          {c.likes > 0 && (
            <span
              className={`text-[9px] font-bold mt-0.5 ${
                isLikedComment ? 'text-rose-400' : 'text-zinc-500'
              }`}
            >
              {formatCount(c.likes)}
            </span>
          )}
        </button>
      </div>
    );
  };

  if (loading && videos.length === 0) {
    // Seamless instant black canvas (no "Chargement AUDIS Réels..." blocking screen)
    return (
      <div className="audis-media-overlay fixed inset-0 md:left-20 lg:left-60 z-30 bg-black" />
    );
  }

  if (!currentVideo) {
    const showOfflineState = offlineError || !isOnline;
    return (
      <div className="audis-media-overlay fixed inset-0 md:left-20 lg:left-60 z-30 bg-black flex flex-col items-center justify-center p-6 text-center select-none">
        <header
          className="absolute top-0 inset-x-0 pt-4 px-4 flex items-center justify-between z-30"
          style={{ paddingTop: 'max(var(--safe-top, 0px), 16px)' }}
        >
          <div className="w-10" />
          <div className="flex items-center gap-6 text-sm font-bold">
            <button
              type="button"
              onClick={() => setActiveTab('following')}
              className={`transition-colors cursor-pointer ${
                activeTab === 'following' ? 'text-white border-b-2 border-white pb-1 font-black' : 'text-zinc-400'
              }`}
            >
              Suivi
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('foryou')}
              className={`transition-colors cursor-pointer ${
                activeTab === 'foryou' ? 'text-white border-b-2 border-white pb-1 font-black' : 'text-zinc-400'
              }`}
            >
              Pour Vous
            </button>
          </div>
          <button
            type="button"
            onClick={onGoToHome}
            className="p-2.5 rounded-full bg-black/40 backdrop-blur-md text-white border border-white/20 hover:bg-white/10 transition-colors cursor-pointer"
            title="Aller à la page d'accueil"
          >
            <Home size={18} />
          </button>
        </header>

        {showOfflineState ? (
          <>
            <div className="w-16 h-16 rounded-3xl bg-rose-500/15 border border-rose-500/35 flex items-center justify-center text-rose-400 mb-3 shadow-2xl">
              <WifiOff size={28} />
            </div>
            <h3 className="text-base font-black text-white">Pas de connexion internet</h3>
            <p className="text-xs text-zinc-300 max-w-xs leading-relaxed mt-1">
              {OFFLINE_ERROR_MESSAGE}
            </p>
            <div className="flex items-center gap-3 pt-6">
              <button
                type="button"
                onClick={async () => {
                  setLoading(true);
                  const ok = await recheck();
                  if (ok) {
                    setOfflineError(false);
                    await loadWorkerFeed();
                  } else {
                    setOfflineError(true);
                    setLoading(false);
                  }
                }}
                className="px-5 py-3 rounded-2xl bg-blue-600 hover:bg-blue-500 text-white font-black text-xs shadow-xl active:scale-95 transition-all cursor-pointer inline-flex items-center gap-2"
              >
                <RefreshCw size={14} />
                <span>Réessayer</span>
              </button>
              <button
                type="button"
                onClick={onGoToHome}
                className="px-4 py-3 rounded-2xl bg-zinc-900 hover:bg-zinc-800 text-zinc-300 font-bold text-xs border border-zinc-800 active:scale-95 transition-all cursor-pointer"
              >
                Services & Produits
              </button>
            </div>
          </>
        ) : (
          <>
            {workerError && (
              <div className="mb-4 max-w-sm px-4 py-3 rounded-2xl bg-rose-950/80 border border-rose-600/70 text-rose-200 text-xs text-left shadow-2xl flex flex-col gap-1">
                <span className="font-bold text-rose-400 flex items-center gap-1.5">
                  <span>⚠️</span> Chargement momentanément indisponible
                </span>
                <span className="text-[11px] leading-relaxed break-words">{workerError}</span>
              </div>
            )}

            <div className="w-16 h-16 rounded-3xl bg-zinc-900 border border-zinc-800 flex items-center justify-center text-blue-400 mb-3 shadow-2xl">
              <Sparkles size={28} />
            </div>
            <h3 className="text-base font-black text-white">En attente de vidéos</h3>
            <p className="text-xs text-zinc-400 max-w-xs leading-relaxed mt-1">
              {activeTab === 'following'
                ? 'Aucune vidéo des boutiques que vous suivez. Basculez sur Pour Vous ou suivez de nouvelles boutiques !'
                : 'Le flux se mettra à jour automatiquement dès qu\'une nouvelle vidéo sera publiée ou validée par le serveur.'}
            </p>
            <div className="flex items-center gap-3 pt-6">
              {workerError ? (
                <button
                  type="button"
                  onClick={() => {
                    setLoading(true);
                    loadWorkerFeed();
                  }}
                  className="px-5 py-3 rounded-2xl bg-blue-600 hover:bg-blue-500 text-white font-black text-xs shadow-xl active:scale-95 transition-all cursor-pointer inline-flex items-center gap-2"
                >
                  <RefreshCw size={14} />
                  <span>Réessayer</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onOpenPublishVideo}
                  className="px-5 py-3 rounded-2xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white font-black text-xs shadow-xl active:scale-95 transition-all cursor-pointer"
                >
                  + Publier une vidéo
                </button>
              )}
              <button
                type="button"
                onClick={onGoToHome}
                className="px-4 py-3 rounded-2xl bg-zinc-900 hover:bg-zinc-800 text-zinc-300 font-bold text-xs border border-zinc-800 active:scale-95 transition-all cursor-pointer"
              >
                Services & Produits
              </button>
            </div>
          </>
        )}
      </div>
    );
  }

  const totalTranslateY = isAnimatingTransition ? slideAnimateOffsetPx : dragOffsetY;

  return (
    <div
      ref={slideContainerRef}
      className="audis-media-overlay fixed inset-0 md:left-20 lg:left-60 z-30 bg-black select-none overflow-hidden flex flex-col"
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onWheel={handleWheelSlide}
    >
      {/* Toast Notification */}
      {toastMessage && (
        <div className="absolute top-16 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full bg-zinc-900/90 border border-zinc-700/80 backdrop-blur-md shadow-2xl text-xs font-semibold text-white">
          {toastMessage}
        </div>
      )}

      {/* Hidden Synchronized Music Audio Layer */}
      <audio ref={musicAudioRef} loop playsInline className="hidden" />

      {/* =========================================================================
          TOP BAR: Clean TikTok header — ONLY "Suivi | Pour Vous" + Home button
         ========================================================================= */}
      <header
        className="absolute top-0 left-0 right-0 z-40 pt-4 px-4 pb-2 flex items-center justify-between pointer-events-auto bg-gradient-to-b from-black/60 via-black/20 to-transparent"
        style={{ paddingTop: 'max(var(--safe-top, 0px), 16px)' }}
      >
        <div className="w-10" />
        <div className="flex items-center gap-4 text-sm font-black drop-shadow-md">
          <button
            type="button"
            onClick={() => setActiveTab('following')}
            className={`transition-all pb-1 cursor-pointer ${
              activeTab === 'following'
                ? 'text-white border-b-2 border-white font-extrabold scale-105'
                : 'text-white/60 hover:text-white font-semibold'
            }`}
          >
            Suivi
          </button>
          <span className="text-white/40 text-xs">|</span>
          <button
            type="button"
            onClick={() => setActiveTab('foryou')}
            className={`transition-all pb-1 cursor-pointer ${
              activeTab === 'foryou'
                ? 'text-white border-b-2 border-white font-extrabold scale-105'
                : 'text-white/60 hover:text-white font-semibold'
            }`}
          >
            Pour Vous
          </button>
        </div>
        <button
          type="button"
          onClick={onGoToHome}
          className="w-10 h-10 rounded-full bg-black/40 backdrop-blur-md border border-white/20 flex items-center justify-center text-white hover:bg-black/60 active:scale-95 transition-all shadow-lg cursor-pointer"
          title="Aller sur la page des services"
        >
          <Home size={19} />
        </button>
      </header>

      {/* =========================================================================
          SMOOTH TIKTOK VERTICAL SLIDING VIEWPORT (Renders prev, current, next slides)
         ========================================================================= */}
      <div
        className="relative w-full h-full flex-1"
        style={{
          transform: `translate3d(0, ${totalTranslateY}px, 0)`,
          transition: isAnimatingTransition
            ? 'transform 310ms cubic-bezier(0.22, 1, 0.36, 1)'
            : 'none'
        }}
      >
        {[currentIndex - 1, currentIndex, currentIndex + 1].map((slideIdx) => {
          const slideVid = videos[slideIdx];
          if (!slideVid) return null;
          const relOffset = slideIdx - currentIndex;
          const isActiveSlide = relOffset === 0;
          const slideEffective = getEffectiveVideo(slideVid);
          const slideUrl = getPlaybackUrl(slideVid);
          const slideCreatorId = slideVid.ownerId || slideVid.sellerId;
          const creatorMeta = userMetaMap[slideCreatorId];
          const creatorDisplayName =
            creatorMeta?.displayName ||
            slideVid.ownerUsername ||
            slideVid.ownerDisplayName ||
            slideVid.sellerBusinessName ||
            slideVid.sellerName ||
            'AUDIS';
          const creatorPhotoRaw =
            creatorMeta?.photoUrl ||
            (slideVid.ownerAvatarKey || slideVid.sellerPhoto
              ? getWorkerMediaUrl(slideVid.ownerAvatarKey || slideVid.sellerPhoto, currentUser?.uid)
              : '');
          const isCreatorAvatarBroken = brokenAvatarKeys[`v_${slideCreatorId}`];
          const creatorStatuses = creatorStatusesMap[slideCreatorId] || [];
          const hasActiveStatus = creatorStatuses.length > 0;
          const slideIsPro = Boolean(creatorMeta?.isPro ?? slideVid.isPro);
          const slideCreatorStars = creatorMeta?.creatorStarsBadge || slideVid.creatorStarsBadge || '';
          const isSlideLiked = !!likedMap[slideVid.id];
          const slideLikesCount = likesCountMap[slideVid.id] ?? slideVid.likeCount ?? slideVid.likes ?? 0;
          const isSlideFav = !!favoritedMap[slideVid.id];
          const slideFavsCount = favsCountMap[slideVid.id] ?? slideVid.favoritesCount ?? 0;
          const slideSharesCount =
            sharesCountMap[slideVid.id] ?? slideVid.shareCount ?? slideVid.sharesCount ?? 0;
          const isCreatorFollowed = Boolean(
            followedMap[slideCreatorId] || followedMap[slideVid.sellerId]
          );
          const showJustChecked = Boolean(justFollowedMap[slideCreatorId]);

          const attachedProduct: LinkedProductInfo | null =
            slideVid.linkedProduct ||
            (slideVid.attachedProductId || slideVid.attachedProductTitle
              ? {
                  id: slideVid.attachedProductId || slideVid.id,
                  title: slideVid.attachedProductTitle || 'Produit',
                  price: Number(slideVid.attachedProductPrice || 0),
                  currency: 'USD',
                  imageKey: slideVid.attachedProductImageKey,
                  imageUrl: slideVid.attachedProductImageKey
                    ? getWorkerMediaUrl(slideVid.attachedProductImageKey, currentUser?.uid)
                    : undefined,
                  type: 'Produit'
                }
              : null);

          const productThumbUrl = attachedProduct
            ? getWorkerMediaUrl(
                attachedProduct.imageKey ||
                  attachedProduct.imageUrl ||
                  slideVid.attachedProductImageKey ||
                  '',
                currentUser?.uid
              )
            : '';

          const fullDescText = [
            slideVid.description || slideVid.title || slideVid.caption || '',
            slideVid.title && slideVid.description && slideVid.description !== slideVid.title
              ? slideVid.title
              : ''
          ]
            .filter(Boolean)
            .join(' ')
            .trim();

          const videoHashtags = Array.isArray(slideVid.hashtags) ? slideVid.hashtags : [];
          const canExpand =
            fullDescText.length > 42 ||
            fullDescText.includes('\n') ||
            videoHashtags.length > 0;
          const isShowingTranslated = Boolean(
            showTranslatedDescMap[slideVid.id] && translatedDescMap[slideVid.id]
          );
          const displayDesc = isShowingTranslated
            ? translatedDescMap[slideVid.id]
            : fullDescText;
          const alreadyUserLang = isLikelySameLanguage(fullDescText, language);

          const track = slideEffective.musicTrack;
          const isPosterOwnOrOriginal =
            !track ||
            track.source === 'original' ||
            !track.artistPhoto ||
            (Boolean(track.artistId) && track.artistId === slideCreatorId);
          const discImg = isPosterOwnOrOriginal
            ? creatorPhotoRaw || track?.coverUrl || ''
            : track?.artistPhoto || track?.coverUrl || creatorPhotoRaw || '';
          const fallbackLetter = (
            isPosterOwnOrOriginal ? slideVid.sellerName || 'A' : track?.artist || 'M'
          )
            .charAt(0)
            .toUpperCase();
          const musicLabel = track
            ? `${track.artist} — ${track.title}`
            : `Son original — ${slideVid.ownerDisplayName || slideVid.sellerName || 'AUDIS'}`;

          return (
            <div
              key={`${slideVid.id}_${slideIdx}`}
              className="absolute inset-0 w-full h-full bg-black overflow-hidden md:flex md:items-center md:justify-center md:gap-6 md:px-6 md:pt-14 md:pb-4"
              style={{
                transform: `translate3d(0, ${relOffset * 100}%, 0)`
              }}
            >
              {/* Centered 9:16 TikTok Player Card on Tablet / PC, Fullscreen on Phone */}
              <div className="relative w-full h-full md:w-[400px] lg:w-[440px] md:h-full md:max-h-[760px] md:rounded-3xl md:overflow-hidden md:border md:border-zinc-800 md:shadow-2xl shrink-0 bg-black">
              {/* Video Tap / Double-Tap / Long-Press Container */}
              <div
                className="relative w-full h-full flex items-center justify-center bg-black overflow-hidden cursor-pointer select-none"
                style={{ WebkitTouchCallout: 'none', touchAction: 'pan-y' }}
                onPointerDown={(e) => handleVideoStagePointerDown(e, isActiveSlide)}
                onPointerMove={handleVideoStagePointerMove}
                onPointerUp={(e) => handleVideoStagePointerUp(e, slideVid, isActiveSlide)}
                onPointerCancel={handleVideoStagePointerCancel}
                onPointerLeave={handleVideoStagePointerCancel}
                onContextMenu={(e) => e.preventDefault()}
                onDragStart={(e) => e.preventDefault()}
              >
                {slideVid.aspectRatio === '16:9' && (
                  <div className="absolute inset-0 overflow-hidden pointer-events-none">
                    <video
                      ref={(el) => {
                        blurVideoRefsMap.current[slideIdx] = el;
                      }}
                      src={slideUrl}
                      loop
                      muted
                      playsInline
                      preload="auto"
                      className="w-full h-full object-cover scale-125 filter blur-2xl opacity-50"
                    />
                    <div className="absolute inset-0 bg-black/35" />
                  </div>
                )}

                {(() => {
                  const seqClips = slideEffective.timelineClips || [];
                  const activeSeqClip =
                    isActiveSlide && activeFeedSeqIndex >= 0 && seqClips[activeFeedSeqIndex]
                      ? seqClips[activeFeedSeqIndex]
                      : null;

                  return (
                    <>
                      <video
                        ref={(el) => {
                          videoRefsMap.current[slideIdx] = el;
                        }}
                        src={slideUrl}
                        poster={slideEffective.thumbnailUrl || undefined}
                        loop={seqClips.length === 0}
                        muted={isMuted || Boolean(slideEffective.muteOriginalAudio)}
                        playsInline
                        preload="auto"
                        onLoadedMetadata={(e) => {
                          if (!isActiveSlide) return;
                          const d = e.currentTarget.duration;
                          if (Number.isFinite(d) && d > 0) setVideoDuration(d);
                        }}
                        onEnded={() => {
                          if (isActiveSlide && seqClips.length > 0) {
                            setActiveFeedSeqIndex(0);
                          }
                        }}
                        onTimeUpdate={(e) => {
                          if (!isActiveSlide || activeFeedSeqIndex >= 0) return;
                          const vidEl = e.currentTarget;
                          if (!isScrubbingProgress) {
                            setVideoCurrentTime(vidEl.currentTime);
                          }
                          if (Number.isFinite(vidEl.duration) && vidEl.duration > 0) {
                            setVideoDuration(vidEl.duration);
                          }
                          const tStart = Number(slideEffective.trimStart || 0);
                          const tEnd = Number(slideEffective.trimEnd || 0);
                          if (tEnd > tStart + 0.5 && vidEl.currentTime >= tEnd) {
                            if (seqClips.length > 0) {
                              vidEl.pause();
                              setActiveFeedSeqIndex(0);
                            } else {
                              vidEl.currentTime = tStart;
                            }
                          }
                        }}
                        style={{
                          filter: COMMERCIAL_FILTER_STYLES[slideEffective.videoFilters || 'none'] || 'none'
                        }}
                        className={`relative z-10 ${
                          slideVid.aspectRatio === '9:16'
                            ? 'w-full h-full object-cover'
                            : 'w-full max-h-[85vh] object-contain shadow-2xl rounded-2xl sm:rounded-none'
                        } ${activeSeqClip ? 'opacity-0 pointer-events-none' : 'opacity-100'}`}
                      />

                      {activeSeqClip && (
                        <div className="absolute inset-0 z-15 bg-black flex items-center justify-center">
                          {activeSeqClip.kind === 'video' ? (
                            <video
                              ref={seqClipVideoRef}
                              src={activeSeqClip.url}
                              autoPlay
                              playsInline
                              muted={isMuted || Boolean(slideEffective.muteOriginalAudio)}
                              onEnded={() => {
                                if (activeFeedSeqIndex + 1 < seqClips.length) {
                                  setActiveFeedSeqIndex((i) => i + 1);
                                } else {
                                  setActiveFeedSeqIndex(-1);
                                }
                              }}
                              className="w-full h-full object-contain"
                            />
                          ) : (
                            <img
                              src={activeSeqClip.url}
                              alt={activeSeqClip.label || 'Media'}
                              className="w-full h-full object-contain"
                            />
                          )}
                        </div>
                      )}
                    </>
                  );
                })()}

                {/* Overlay Clips (Picture-in-Picture images/videos placed on Studio timeline) */}
                {slideEffective.overlayClips?.map((ov) => (
                  <div
                    key={ov.id}
                    className="absolute z-20 pointer-events-none rounded-xl overflow-hidden border border-white/40 shadow-2xl bg-black/40"
                    style={{
                      left: `${ov.xPct ?? 72}%`,
                      top: `${ov.yPct ?? 62}%`,
                      transform: `translate(-50%, -50%) scale(${ov.scale ?? 1})`,
                      width: '104px',
                      height: '132px'
                    }}
                  >
                    {ov.kind === 'video' ? (
                      <video
                        src={ov.url}
                        autoPlay
                        loop
                        muted
                        playsInline
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <img
                        src={ov.url}
                        alt={ov.label || 'Overlay'}
                        className="w-full h-full object-cover"
                      />
                    )}
                  </div>
                ))}

                {/* Text Overlays from Studio (supports dragged xPct/yPct coordinates) */}
                {slideEffective.textOverlays?.map((ov, idx) => {
                  const hasCustomCoords = ov.xPct != null && ov.yPct != null;
                  return (
                    <div
                      key={`${ov.text}_${idx}`}
                      className={`absolute z-20 text-center pointer-events-none ${
                        hasCustomCoords
                          ? 'max-w-[80%]'
                          : ov.position === 'top'
                            ? 'inset-x-6 top-20'
                            : ov.position === 'middle'
                              ? 'inset-x-6 top-1/2 -translate-y-1/2'
                              : 'inset-x-6 bottom-44'
                      }`}
                      style={
                        hasCustomCoords
                          ? {
                              left: `${ov.xPct}%`,
                              top: `${ov.yPct}%`,
                              transform: 'translate(-50%, -50%)'
                            }
                          : undefined
                      }
                    >
                      <span
                        className="inline-block px-3.5 py-1.5 rounded-xl bg-black/45 backdrop-blur-xs font-extrabold text-sm sm:text-base drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)]"
                        style={{ color: ov.color || '#ffffff' }}
                      >
                        {ov.text}
                      </span>
                    </div>
                  );
                })}

                {/* Commercial Badges */}
                {slideEffective.commercialBadges && slideEffective.commercialBadges.length > 0 && (
                  <div className="absolute top-16 left-3 z-20 flex flex-col gap-1 pointer-events-none">
                    {slideEffective.commercialBadges.slice(0, 2).map((badge) => (
                      <span
                        key={badge}
                        className="px-2.5 py-1 rounded-full bg-amber-400 text-black text-[10px] font-black uppercase tracking-wider shadow-lg w-fit"
                      >
                        {badge}
                      </span>
                    ))}
                  </div>
                )}

                {/* Subtitles */}
                {slideEffective.subtitles && (
                  <div className="absolute bottom-40 inset-x-8 z-20 text-center pointer-events-none">
                    <span className="inline-block px-3 py-1 rounded-lg bg-black/65 text-white text-xs font-bold leading-snug">
                      {slideEffective.subtitles}
                    </span>
                  </div>
                )}

                {/* Top Speed x2 Indicator Badge during Long Press */}
                {isActiveSlide && isFastForwarding && (
                  <div className="absolute top-14 left-1/2 -translate-x-1/2 z-30 pointer-events-none">
                    <div className="px-3 py-1 rounded-full bg-black/75 backdrop-blur-md border border-white/25 text-white text-xs font-black tracking-wider flex items-center gap-1.5 shadow-xl">
                      <Zap size={12} className="text-amber-400 fill-amber-400" />
                      <span>x2</span>
                    </div>
                  </div>
                )}

                {/* Center Big Animated Heart Burst on Double-Tap */}
                <AnimatePresence>
                  {centerHeartBursts
                    .filter((b) => b.videoId === slideVid.id)
                    .map((burst) => (
                      <motion.div
                        key={burst.id}
                        initial={{ scale: 0.35, opacity: 0, rotate: -14 }}
                        animate={{
                          scale: [0.35, 1.28, 1.0, 1.18],
                          opacity: [0, 1, 1, 0],
                          rotate: [-14, 8, -4, 0],
                          y: [0, -8, -14, -36]
                        }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.78, times: [0, 0.28, 0.55, 1], ease: 'easeOut' }}
                        className="absolute inset-0 z-30 flex items-center justify-center pointer-events-none"
                      >
                        <Heart
                          size={96}
                          strokeWidth={1.5}
                          className="text-rose-500 fill-rose-500 drop-shadow-[0_6px_28px_rgba(244,63,94,0.75)]"
                        />
                      </motion.div>
                    ))}
                </AnimatePresence>

                {/* Pause Overlay */}
                {isActiveSlide && !isPlaying && (
                  <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/25 pointer-events-none">
                    <div className="w-16 h-16 rounded-full bg-black/50 backdrop-blur-md border border-white/20 flex items-center justify-center text-white shadow-2xl scale-110">
                      <Play size={28} className="translate-x-0.5 text-white fill-white" />
                    </div>
                  </div>
                )}
              </div>

              {/* =====================================================================
                  RIGHT-SIDE ACTION BUTTONS (Avatar with Blue Status Circle, +, Like, Comment, Fav, Share, More)
                 ===================================================================== */}
              <div
                className="absolute right-3 bottom-24 z-30 flex flex-col items-center gap-4 pointer-events-auto select-none"
                onClick={(e) => e.stopPropagation()}
              >
                {/* 1. Creator Avatar + Blue Status Ring + Follow "+" Badge */}
                <div className="relative flex flex-col items-center">
                  <button
                    type="button"
                    onClick={() => {
                      if (hasActiveStatus) {
                        setCreatorActionModal({
                          userId: slideCreatorId,
                          name: creatorDisplayName,
                          photoUrl: creatorPhotoRaw,
                          statuses: creatorStatuses
                        });
                      } else {
                        onOpenSellerProfile(slideCreatorId);
                      }
                    }}
                    className={`rounded-full transition-transform active:scale-90 cursor-pointer ${
                      hasActiveStatus
                        ? 'p-[2.5px] bg-gradient-to-tr from-blue-600 via-sky-400 to-cyan-400 shadow-[0_0_16px_rgba(59,130,246,0.75)]'
                        : 'p-0'
                    }`}
                  >
                    <div
                      className={`w-11 h-11 rounded-full overflow-hidden bg-zinc-800 flex items-center justify-center shadow-2xl ${
                        hasActiveStatus ? 'border-2 border-black' : 'border-2 border-white/90'
                      }`}
                    >
                      {creatorPhotoRaw && !isCreatorAvatarBroken ? (
                        <img
                          src={creatorPhotoRaw}
                          alt={creatorDisplayName}
                          onError={() =>
                            setBrokenAvatarKeys((prev) => ({ ...prev, [`v_${slideCreatorId}`]: true }))
                          }
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <span className="text-sm font-black text-white">
                          {creatorDisplayName.charAt(0).toUpperCase() || 'A'}
                        </span>
                      )}
                    </div>
                  </button>

                  {(!isCreatorFollowed || showJustChecked) && currentUser?.uid !== slideCreatorId && (
                    <button
                      type="button"
                      onClick={() => handleToggleFollow(slideCreatorId)}
                      className={`absolute -bottom-1.5 w-5 h-5 rounded-full flex items-center justify-center shadow-lg transition-all hover:scale-110 active:scale-90 cursor-pointer ${
                        showJustChecked
                          ? 'bg-emerald-500 text-white'
                          : 'bg-amber-400 hover:bg-amber-300 text-black'
                      }`}
                      title={showJustChecked ? 'Abonné' : 'Suivre'}
                    >
                      {showJustChecked ? (
                        <Check size={12} strokeWidth={3} />
                      ) : (
                        <Plus size={12} strokeWidth={3} />
                      )}
                    </button>
                  )}
                </div>

                {/* 2. Like Button (Persistent red heart) */}
                <button
                  type="button"
                  onClick={() => handleToggleLike(slideVid)}
                  className="flex flex-col items-center gap-1 group cursor-pointer"
                >
                  <div className="w-11 h-11 rounded-full bg-black/35 backdrop-blur-md border border-white/15 flex items-center justify-center transition-all group-active:scale-80">
                    <Heart
                      size={23}
                      strokeWidth={1.8}
                      className={`transition-all duration-200 ${
                        isSlideLiked
                          ? 'text-rose-500 fill-rose-500 scale-110'
                          : 'text-white group-hover:text-rose-400'
                      }`}
                    />
                  </div>
                  <span className="text-[11px] font-bold text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.8)]">
                    {formatCount(slideLikesCount)}
                  </span>
                </button>

                {/* 3. Comment Button */}
                <button
                  type="button"
                  onClick={handleOpenComments}
                  className="flex flex-col items-center gap-1 group cursor-pointer"
                >
                  <div className="w-11 h-11 rounded-full bg-black/35 backdrop-blur-md border border-white/15 flex items-center justify-center transition-all group-active:scale-80 text-white group-hover:text-blue-300">
                    <MessageCircle size={22} strokeWidth={1.8} />
                  </div>
                  <span className="text-[11px] font-bold text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.8)]">
                    {formatCount(slideVid.commentCount ?? slideVid.commentsCount)}
                  </span>
                </button>

                {/* 4. Bookmark / Favoris Button */}
                <button
                  type="button"
                  onClick={() => handleToggleFavorite(slideVid)}
                  className="flex flex-col items-center gap-1 group cursor-pointer"
                >
                  <div className="w-11 h-11 rounded-full bg-black/35 backdrop-blur-md border border-white/15 flex items-center justify-center transition-all group-active:scale-80">
                    <Bookmark
                      size={21}
                      strokeWidth={1.8}
                      className={`transition-all duration-200 ${
                        isSlideFav
                          ? 'text-amber-400 fill-amber-400 scale-110'
                          : 'text-white group-hover:text-amber-300'
                      }`}
                    />
                  </div>
                  <span className="text-[11px] font-bold text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.8)]">
                    {formatCount(slideFavsCount)}
                  </span>
                </button>

                {/* 5. Share Button (Real persistent share count) */}
                <button
                  type="button"
                  onClick={() => setShowShareModal(true)}
                  className="flex flex-col items-center gap-1 group cursor-pointer"
                >
                  <div className="w-11 h-11 rounded-full bg-black/35 backdrop-blur-md border border-white/15 flex items-center justify-center transition-all group-active:scale-80 text-white group-hover:text-emerald-400">
                    <Share2 size={21} strokeWidth={1.8} />
                  </div>
                  <span className="text-[11px] font-bold text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.8)]">
                    {formatCount(slideSharesCount)}
                  </span>
                </button>

                {/* 6. Three Dots Menu Button */}
                <button
                  type="button"
                  onClick={() => setShowMoreModal(true)}
                  className="w-11 h-11 rounded-full bg-black/35 backdrop-blur-md border border-white/15 flex items-center justify-center text-white hover:text-zinc-300 active:scale-80 transition-all cursor-pointer"
                >
                  <MoreVertical size={20} strokeWidth={1.8} />
                </button>
              </div>

              {/* =====================================================================
                  BOTTOM METADATA (Product Card, @Name + PRO + Creator Stars, Description + Traduire)
                 ===================================================================== */}
              <div
                className="absolute left-3 right-16 bottom-18 z-30 pointer-events-auto space-y-2 text-white"
                onClick={(e) => e.stopPropagation()}
              >
                {selectedHashtag && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedHashtag('');
                        setCurrentIndex(0);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-blue-600/90 hover:bg-blue-500 text-white text-[11px] font-bold shadow cursor-pointer"
                    >
                      <span>#{selectedHashtag}</span>
                      <X size={12} />
                    </button>
                  </div>
                )}

                {(() => {
                  const pinnedList: LinkedProductInfo[] =
                    slideEffective.pinnedProducts && slideEffective.pinnedProducts.length > 0
                      ? slideEffective.pinnedProducts
                      : attachedProduct
                        ? [attachedProduct]
                        : [];

                  if (pinnedList.length === 0) return null;

                  const firstProd = pinnedList[0];
                  const hydratedFirst = pinnedServicesMap[firstProd.id];
                  const firstPricing = computeEffectiveServicePricing(
                    hydratedFirst || {
                      id: firstProd.id,
                      price: Number(firstProd.price || 0),
                      currency: firstProd.currency || 'USD',
                      ambassadorDiscountPercent: firstProd.ambassadorDiscountPercent,
                      ownerId: slideCreatorId
                    },
                    userProfile,
                    currentUser?.uid === slideCreatorId
                  );
                  const slideOrderSource: 'video' | 'reel' =
                    slideVid.kind === 'reel' || slideEffective.composerMode === 'creator'
                      ? 'reel'
                      : 'video';
                  const firstThumb =
                    firstProd.imageUrl ||
                    (firstProd.imageKey ? getWorkerMediaUrl(firstProd.imageKey, currentUser?.uid) : '') ||
                    productThumbUrl;

                  return (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setOrderedSuccessInfo(null);
                          setBasketModalState({
                            products: pinnedList,
                            sellerId: slideCreatorId,
                            sellerName: creatorDisplayName,
                            sellerMoneyNumber: creatorMeta?.moneyNumber || '',
                            videoId: slideVid.mediaId || slideVid.id,
                            orderSource: slideOrderSource
                          });
                        }}
                        className="flex items-center gap-2.5 px-3 py-2 rounded-2xl bg-black/25 hover:bg-black/40 backdrop-blur-md border border-white/35 shadow-xl transition-all active:scale-95 cursor-pointer max-w-[300px] text-left"
                      >
                        <div className="relative w-9 h-9 rounded-xl bg-white/10 border border-white/25 flex items-center justify-center shrink-0 overflow-hidden">
                          {firstThumb ? (
                            <img
                              src={firstThumb}
                              alt={firstProd.title}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <ShoppingBag size={16} className="text-amber-300" />
                          )}
                          <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-amber-400 text-black text-[9px] font-black flex items-center justify-center shadow">
                            {pinnedList.length}
                          </span>
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <ShoppingBag size={12} className="text-amber-300 shrink-0" />
                            <p className="text-xs font-extrabold text-white truncate">
                              {pinnedList.length > 1
                                ? `${pinnedList.length} produits dans cette vidéo`
                                : firstProd.title}
                            </p>
                            {firstPricing.appliedDiscountPct > 0 && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-400 text-black text-[9px] font-black shrink-0">
                                -{firstPricing.appliedDiscountPct}%
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 mt-0.5">
                            <span className="text-[11px] font-mono font-bold text-emerald-300">
                              {formatExactPrice(firstPricing.finalPrice, hydratedFirst?.currency || firstProd.currency || 'USD')}
                            </span>
                            {firstPricing.appliedDiscountPct > 0 && (
                              <span className="text-[10px] font-mono text-white/50 line-through">
                                {formatExactPrice(firstPricing.basePrice, hydratedFirst?.currency || firstProd.currency || 'USD')}
                              </span>
                            )}
                            <span className="text-[10px] font-black uppercase text-amber-300 tracking-wider">
                              &bull; Panier
                            </span>
                          </div>
                        </div>
                      </button>
                    </div>
                  );
                })()}

                {/* Exact Badge Order: @Name + PRO (if Pro) + Creator Stars (if earned) + Follow button */}
                <div className="flex items-center gap-2 flex-wrap w-fit">
                  <div
                    onClick={() => onOpenSellerProfile(slideCreatorId)}
                    className="flex items-center gap-1.5 flex-wrap cursor-pointer hover:underline"
                  >
                    <span className="font-extrabold text-sm tracking-tight drop-shadow-md">
                      @{creatorDisplayName}
                    </span>
                    {renderUserBadges(slideIsPro, slideCreatorStars)}
                    {slideVid.isBoosted &&
                      slideVid.boostIsActive !== false &&
                      (!slideVid.boostEndDate ||
                        new Date(slideVid.boostEndDate).getTime() > Date.now()) && (
                        <span className="px-1.5 py-0.2 rounded-full bg-amber-500/25 border border-amber-400/40 text-amber-300 font-black text-[9px] uppercase tracking-wider">
                          Boosté
                        </span>
                      )}
                  </div>

                  {currentUser?.uid !== slideCreatorId && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleToggleFollow(slideCreatorId);
                      }}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-black flex items-center gap-1 transition-all cursor-pointer shadow-md ${
                        isCreatorFollowed
                          ? 'bg-zinc-900/90 border border-zinc-700 text-zinc-200'
                          : 'bg-amber-400 hover:bg-amber-300 text-black'
                      }`}
                    >
                      {isCreatorFollowed ? (
                        <>
                          <Check size={11} className="text-amber-400" />
                          <span>Abonné</span>
                        </>
                      ) : (
                        <>
                          <Plus size={11} strokeWidth={3} />
                          <span>Suivre</span>
                        </>
                      )}
                    </button>
                  )}
                </div>

                {/* Description + #hashtags + ...plus + Traduire button */}
                {(fullDescText || videoHashtags.length > 0) && (
                  <div className="text-xs leading-relaxed text-zinc-100 drop-shadow-md">
                    {!descExpanded || !isActiveSlide ? (
                      <div className="flex items-baseline gap-1.5">
                        <p className="line-clamp-1 font-medium text-zinc-100 min-w-0">
                          {displayDesc}{' '}
                          {videoHashtags.length > 0 && (
                            <span className="text-blue-300 font-bold">
                              {videoHashtags.map((h) => (h.startsWith('#') ? h : `#${h}`)).join(' ')}
                            </span>
                          )}
                        </p>
                        {canExpand && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setDescExpanded(true);
                            }}
                            className="shrink-0 font-extrabold text-white/95 hover:text-white cursor-pointer"
                          >
                            ...plus
                          </button>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-2 p-2.5 rounded-2xl bg-black/55 backdrop-blur-md border border-white/10 max-h-44 overflow-y-auto">
                        {displayDesc && (
                          <p className="font-medium text-zinc-100 whitespace-pre-wrap break-words">
                            {displayDesc}
                          </p>
                        )}
                        {videoHashtags.length > 0 && (
                          <div className="flex items-center gap-1.5 flex-wrap text-[11px] font-bold text-blue-300">
                            {videoHashtags.map((h) => {
                              const clean = h.replace(/^#/, '');
                              return (
                                <button
                                  key={h}
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setSelectedHashtag(clean);
                                    setCurrentIndex(0);
                                  }}
                                  className="hover:underline cursor-pointer"
                                >
                                  #{clean}
                                </button>
                              );
                            })}
                          </div>
                        )}
                        <div className="flex items-center justify-between gap-3 pt-1 border-t border-white/10">
                          {fullDescText && (
                            <button
                              type="button"
                              disabled={translatingVideoId === slideVid.id || alreadyUserLang}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleTranslateDescription(slideVid, fullDescText);
                              }}
                              className={`inline-flex items-center gap-1.5 text-[11px] font-extrabold transition-colors ${
                                alreadyUserLang
                                  ? 'text-zinc-400 cursor-default'
                                  : 'text-sky-300 hover:text-sky-200 cursor-pointer'
                              }`}
                            >
                              {translatingVideoId === slideVid.id ? (
                                <>
                                  <Loader2 size={12} className="animate-spin" />
                                  <span>Traduction...</span>
                                </>
                              ) : alreadyUserLang ? (
                                <>
                                  <Languages size={12} />
                                  <span>Déjà dans ta langue</span>
                                </>
                              ) : isShowingTranslated ? (
                                <>
                                  <Languages size={12} />
                                  <span>Voir l&apos;original</span>
                                </>
                              ) : (
                                <>
                                  <Languages size={12} />
                                  <span>Traduire</span>
                                </>
                              )}
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setDescExpanded(false);
                            }}
                            className="text-[11px] font-extrabold text-zinc-300 hover:text-white cursor-pointer ml-auto"
                          >
                            moins
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

              </div>

              {/* =====================================================================
                  MUSIC TICKER ALIGNED ON SAME HORIZONTAL LINE AS SPINNING DISC,
                  STRICTLY RIGHT OF CENTER "+" PUBLISH BUTTON
                 ===================================================================== */}
              <div
                onClick={(e) => e.stopPropagation()}
                className="absolute left-[calc(50%+34px)] right-[64px] bottom-[22px] z-30 flex items-center gap-1.5 text-[11px] font-bold text-white/95 drop-shadow overflow-hidden pointer-events-auto"
              >
                <Music2
                  size={13}
                  className={`${isActiveSlide && isPlaying ? 'animate-spin' : ''} text-amber-300 shrink-0`}
                  style={{ animationDuration: '4s' }}
                />
                <div className="flex-1 min-w-0 overflow-hidden">
                  <span className={musicLabel.length > 16 ? 'animate-reels-marquee' : 'truncate block'}>
                    {musicLabel}
                  </span>
                </div>
              </div>

              {/* =====================================================================
                  BOTTOM-RIGHT SPINNING CIRCULAR DISC (Same horizontal baseline as ticker)
                 ===================================================================== */}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setIsMuted((m) => !m);
                  showToast(isMuted ? 'Son activé' : 'Son coupé');
                }}
                title={musicLabel}
                className="absolute right-3 bottom-3.5 z-30 w-11 h-11 rounded-full bg-gradient-to-tr from-zinc-900 via-zinc-800 to-zinc-950 p-[7px] border border-white/25 shadow-2xl flex items-center justify-center cursor-pointer"
              >
                <div
                  className={`w-full h-full rounded-full overflow-hidden bg-zinc-800 flex items-center justify-center border border-white/20 ${
                    isActiveSlide && isPlaying ? 'animate-spin' : ''
                  }`}
                  style={{ animationDuration: '5s' }}
                >
                  {discImg ? (
                    <img src={discImg} alt="Disque musique" className="w-full h-full object-cover" />
                  ) : (
                    <span className="text-[10px] font-black text-white">{fallbackLetter}</span>
                  )}
                </div>
              </button>

              {/* Edge-to-edge ultra-thin Reels progress bar (2px at rest with hidden timer; thickens + timer ONLY while scrubbing) */}
              {(() => {
                const trimStartSec = Math.max(0, Number(slideEffective.trimStart || 0));
                const trimEndRaw = Number(slideEffective.trimEnd || 0);
                const effDuration = isActiveSlide && videoDuration > 0 ? videoDuration : 0;
                const maxSec =
                  trimEndRaw > trimStartSec + 0.5 && effDuration > 0
                    ? Math.min(effDuration, trimEndRaw)
                    : effDuration;
                const spanSec = Math.max(0.1, maxSec - trimStartSec);
                const curSec = isActiveSlide ? Math.max(trimStartSec, videoCurrentTime) : 0;
                const progressPct =
                  effDuration > 0
                    ? Math.max(0, Math.min(100, ((curSec - trimStartSec) / spanSec) * 100))
                    : 0;

                return (
                  <div
                    className="absolute left-0 right-0 bottom-0 z-40 select-none pointer-events-auto"
                    style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
                    onClick={(e) => e.stopPropagation()}
                    onTouchStart={(e) => e.stopPropagation()}
                    onTouchMove={(e) => e.stopPropagation()}
                    onTouchEnd={(e) => e.stopPropagation()}
                  >
                    {isActiveSlide && isScrubbingProgress && effDuration > 0 && (
                      <div className="mb-3 flex justify-center pointer-events-none">
                        <span className="px-2.5 py-1 rounded-full bg-black/75 backdrop-blur-md border border-white/20 text-[11px] font-mono font-bold text-white shadow-lg tabular-nums">
                          {formatDurationLabel(Math.max(0, curSec - trimStartSec))} / {formatDurationLabel(spanSec)}
                        </span>
                      </div>
                    )}
                    <div
                      role="slider"
                      aria-label="Progression de la vidéo"
                      aria-valuemin={0}
                      aria-valuemax={Math.round(spanSec)}
                      aria-valuenow={Math.round(Math.max(0, curSec - trimStartSec))}
                      onPointerDown={(e) => {
                        if (!isActiveSlide) return;
                        e.stopPropagation();
                        e.currentTarget.setPointerCapture?.(e.pointerId);
                        setIsScrubbingProgress(true);
                        seekActiveVideoFromPointer(e, trimStartSec, trimEndRaw);
                      }}
                      onPointerMove={(e) => {
                        if (!isActiveSlide || !isScrubbingProgress) return;
                        e.stopPropagation();
                        seekActiveVideoFromPointer(e, trimStartSec, trimEndRaw);
                      }}
                      onPointerUp={(e) => {
                        if (!isActiveSlide) return;
                        e.stopPropagation();
                        if (isScrubbingProgress) {
                          seekActiveVideoFromPointer(e, trimStartSec, trimEndRaw);
                          setIsScrubbingProgress(false);
                        }
                      }}
                      onPointerCancel={(e) => {
                        e.stopPropagation();
                        setIsScrubbingProgress(false);
                      }}
                      className="w-full pt-3 pb-0.5 flex items-end cursor-pointer touch-none"
                    >
                      <div
                        className={`relative w-full overflow-visible transition-all duration-100 ${
                          isActiveSlide && isScrubbingProgress ? 'h-[6px] bg-white/30' : 'h-[2px] bg-white/20'
                        }`}
                      >
                        <div
                          className={`h-full transition-[width] duration-75 ${
                            isActiveSlide && isScrubbingProgress ? 'bg-white shadow-[0_0_10px_rgba(255,255,255,0.85)]' : 'bg-white/85'
                          }`}
                          style={{ width: `${progressPct}%` }}
                        />
                        {isActiveSlide && isScrubbingProgress && (
                          <div
                            className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full bg-white shadow-lg"
                            style={{ left: `${progressPct}%` }}
                          />
                        )}
                      </div>
                    </div>
                  </div>
                );
              })()}
              </div>

              {/* TikTok PC Right-Side Companion Panel (Navigation + Infos Créateur + Produit) */}
              {(() => {
                const desktopPinnedList: LinkedProductInfo[] =
                  slideEffective.pinnedProducts && slideEffective.pinnedProducts.length > 0
                    ? slideEffective.pinnedProducts
                    : attachedProduct
                      ? [attachedProduct]
                      : [];
                const desktopFirstProd = desktopPinnedList[0];
                const desktopHydratedFirst = desktopFirstProd ? pinnedServicesMap[desktopFirstProd.id] : undefined;
                const desktopPricing = desktopFirstProd
                  ? computeEffectiveServicePricing(
                      desktopHydratedFirst || {
                        price: Number(desktopFirstProd.price || 0),
                        ambassadorDiscountPercent: desktopFirstProd.ambassadorDiscountPercent
                      },
                      userProfile,
                      currentUser?.uid === slideCreatorId
                    )
                  : null;
                const desktopOrderSource: 'video' | 'reel' =
                  slideVid.kind === 'reel' || slideEffective.composerMode === 'creator'
                    ? 'reel'
                    : 'video';
                const desktopThumb = desktopFirstProd
                  ? desktopFirstProd.imageUrl ||
                    (desktopFirstProd.imageKey
                      ? getWorkerMediaUrl(desktopFirstProd.imageKey, currentUser?.uid)
                      : '') ||
                    productThumbUrl
                  : '';

                return (
                  <aside
                    onClick={(e) => e.stopPropagation()}
                    className="hidden lg:flex flex-col justify-between w-80 xl:w-96 h-full max-h-[760px] rounded-3xl bg-zinc-950/95 border border-zinc-800 p-5 space-y-4 pointer-events-auto text-white shadow-2xl"
                  >
                    {/* Top: Prev / Next Slide Controls */}
                    <div className="flex items-center justify-between pb-3 border-b border-zinc-800/80">
                      <span className="text-xs font-mono font-bold text-zinc-400">
                        Vidéo {currentIndex + 1} / {videos.length}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={currentIndex <= 0}
                          onClick={() => animateToSlide('prev')}
                          className="p-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-white disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer transition-colors"
                          title="Vidéo précédente"
                        >
                          <ChevronUp size={16} />
                        </button>
                        <button
                          type="button"
                          disabled={currentIndex >= videos.length - 1}
                          onClick={() => animateToSlide('next')}
                          className="p-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-white disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer transition-colors"
                          title="Vidéo suivante"
                        >
                          <ChevronDown size={16} />
                        </button>
                      </div>
                    </div>

                    {/* Middle: Creator + Description + Product Card */}
                    <div className="flex-1 overflow-y-auto space-y-4 pr-1">
                      <button
                        type="button"
                        onClick={() => onOpenSellerProfile(slideCreatorId)}
                        className="w-full flex items-center gap-3 p-2.5 rounded-2xl bg-zinc-900/70 hover:bg-zinc-900 border border-zinc-800 transition-colors text-left cursor-pointer"
                      >
                        {creatorPhotoRaw && !isCreatorAvatarBroken ? (
                          <img
                            src={creatorPhotoRaw}
                            alt={creatorDisplayName}
                            onError={() =>
                              setBrokenAvatarKeys((prev) => ({ ...prev, [`v_${slideCreatorId}`]: true }))
                            }
                            className="w-11 h-11 rounded-full object-cover border border-zinc-700 shrink-0"
                          />
                        ) : (
                          <div className="w-11 h-11 rounded-full bg-zinc-800 border border-zinc-700 flex items-center justify-center font-black text-sm text-white shrink-0">
                            {creatorDisplayName.charAt(0).toUpperCase()}
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-extrabold text-sm text-white truncate">
                              @{creatorDisplayName}
                            </span>
                            {renderUserBadges(slideIsPro, slideCreatorStars)}
                          </div>
                          <span className="text-[11px] text-zinc-400">Voir la boutique / le profil</span>
                        </div>
                      </button>

                      {(displayDesc || videoHashtags.length > 0) && (
                        <div className="space-y-2">
                          {displayDesc && (
                            <p className="text-xs text-zinc-200 leading-relaxed whitespace-pre-wrap break-words">
                              {displayDesc}
                            </p>
                          )}
                          {videoHashtags.length > 0 && (
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {videoHashtags.map((h) => {
                                const clean = h.replace(/^#/, '');
                                return (
                                  <button
                                    key={h}
                                    type="button"
                                    onClick={() => {
                                      setSelectedHashtag(clean);
                                      setCurrentIndex(0);
                                    }}
                                    className="text-[11px] font-bold text-blue-400 hover:underline cursor-pointer"
                                  >
                                    #{clean}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}

                      {desktopFirstProd && desktopPricing && (
                        <div className="p-3.5 rounded-2xl bg-zinc-900 border border-amber-500/30 space-y-3">
                          <div className="flex items-center gap-3">
                            <div className="w-14 h-14 rounded-xl bg-zinc-950 border border-zinc-800 overflow-hidden flex items-center justify-center shrink-0">
                              {desktopThumb ? (
                                <img
                                  src={desktopThumb}
                                  alt={desktopFirstProd.title}
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <ShoppingBag size={20} className="text-amber-400" />
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-extrabold text-white truncate">
                                {desktopPinnedList.length > 1
                                  ? `${desktopPinnedList.length} produits liés`
                                  : desktopFirstProd.title}
                              </p>
                              <p className="text-sm font-mono font-black text-emerald-400 mt-0.5">
                                {formatExactPrice(
                                  desktopPricing.finalPrice,
                                  desktopHydratedFirst?.currency || desktopFirstProd.currency || 'USD'
                                )}
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setOrderedSuccessInfo(null);
                              setBasketModalState({
                                products: desktopPinnedList,
                                sellerId: slideCreatorId,
                                sellerName: creatorDisplayName,
                                sellerMoneyNumber: creatorMeta?.moneyNumber || '',
                                videoId: slideVid.mediaId || slideVid.id,
                                orderSource: desktopOrderSource
                              });
                            }}
                            className="w-full py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-black font-black text-xs flex items-center justify-center gap-2 cursor-pointer transition-colors"
                          >
                            <ShoppingBag size={14} />
                            <span>Voir / Commander</span>
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Bottom: Quick Comments Action */}
                    <button
                      type="button"
                      onClick={() => setShowComments(true)}
                      className="w-full py-3 rounded-2xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-white font-bold text-xs flex items-center justify-center gap-2 cursor-pointer transition-colors"
                    >
                      <MessageCircle size={15} className="text-blue-400" />
                      <span>Ouvrir les Commentaires</span>
                    </button>
                  </aside>
                );
              })()}
            </div>
          );
        })}
      </div>

      {/* =========================================================================
          BOTTOM BAR: TRANSPARENT HOLLOW WHITE OUTLINE "+" PUBLISH BUTTON
         ========================================================================= */}
      <footer
        className="md:hidden absolute bottom-3 left-0 right-0 z-40 flex items-center justify-center pointer-events-none pb-safe"
        style={{ paddingBottom: 'max(env(safe-area-inset-bottom, 0px), 10px)' }}
      >
        <button
          type="button"
          onClick={onOpenPublishVideo}
          className="pointer-events-auto w-12 h-12 rounded-full bg-transparent border-[1.75px] border-white/90 hover:border-white text-white flex items-center justify-center hover:scale-105 active:scale-95 transition-all cursor-pointer shadow-[0_2px_14px_rgba(0,0,0,0.45)]"
          title="Publier une vidéo"
          aria-label="Publier une vidéo"
        >
          <Plus size={24} strokeWidth={2.5} />
        </button>
      </footer>

      {/* Download Progress Banner */}
      {downloadProgress && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 w-72 max-w-[90vw] p-3 rounded-2xl bg-zinc-950/95 border border-blue-500/40 shadow-2xl space-y-1.5">
          <div className="flex items-center justify-between text-[11px] font-bold text-white">
            <span>{downloadProgress.label}</span>
            <span className="text-blue-400 font-mono">{downloadProgress.percent}%</span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-zinc-800 overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-blue-500 to-cyan-400 transition-all duration-200"
              style={{ width: `${downloadProgress.percent}%` }}
            />
          </div>
        </div>
      )}

      {/* =========================================================================
          CREATOR STATUS / PROFILE 2-OPTION MODAL (Only when creator has active status)
         ========================================================================= */}
      {creatorActionModal && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-4"
          onClick={() => setCreatorActionModal(null)}
        >
          <div
            className="w-full max-w-sm rounded-3xl bg-zinc-950 border border-zinc-800 p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="p-[2px] rounded-full bg-gradient-to-tr from-blue-600 via-sky-400 to-cyan-400">
                  <div className="w-11 h-11 rounded-full overflow-hidden bg-zinc-800 border-2 border-zinc-950 flex items-center justify-center">
                    {creatorActionModal.photoUrl ? (
                      <img
                        src={creatorActionModal.photoUrl}
                        alt={creatorActionModal.name}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <span className="text-sm font-black text-white">
                        {creatorActionModal.name.charAt(0).toUpperCase() || 'A'}
                      </span>
                    )}
                  </div>
                </div>
                <div>
                  <p className="text-sm font-black text-white">@{creatorActionModal.name}</p>
                  <p className="text-[11px] text-sky-400 font-semibold">
                    {creatorActionModal.statuses.length} statut(s) actif(s)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCreatorActionModal(null)}
                className="p-1.5 rounded-full text-zinc-400 hover:text-white cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  const list = creatorActionModal.statuses;
                  const first = list[0];
                  const grouped: StatusItem = {
                    ...first,
                    userName: creatorActionModal.name || first.userName,
                    userPhoto: creatorActionModal.photoUrl || first.userPhoto,
                    slides: list.map((s) => ({
                      id: s.mediaId || s.id,
                      type: s.type,
                      mediaUrl: s.url || s.mediaUrl,
                      mediaKey: s.mediaKey,
                      r2Key: s.r2Key,
                      mediaId: s.mediaId || s.id,
                      audioDuration: s.audioDuration,
                      caption: s.caption,
                      text: s.text,
                      backgroundStyle: s.backgroundStyle,
                      createdAt: s.createdAt
                    }))
                  };
                  setCreatorActionModal(null);
                  setStatusViewerState({ isOpen: true, statuses: [grouped] });
                }}
                className="w-full py-3.5 px-4 rounded-2xl bg-blue-600 hover:bg-blue-500 text-white font-extrabold text-xs flex items-center justify-center gap-2 shadow-lg cursor-pointer transition-all"
              >
                <Eye size={16} />
                <span>Voir le Statut</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const targetId = creatorActionModal.userId;
                  setCreatorActionModal(null);
                  onOpenSellerProfile(targetId);
                }}
                className="w-full py-3.5 px-4 rounded-2xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-100 font-extrabold text-xs flex items-center justify-center gap-2 cursor-pointer transition-all"
              >
                <User size={16} />
                <span>Voir le Profil</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Real StatusViewerModal for Creator Statut */}
      {statusViewerState.isOpen && statusViewerState.statuses.length > 0 && (
        <StatusViewerModal
          isOpen={statusViewerState.isOpen}
          onClose={() => setStatusViewerState({ isOpen: false, statuses: [] })}
          statuses={statusViewerState.statuses}
          initialIndex={0}
        />
      )}

      {/* =========================================================================
          COMMENTS BOTTOM SHEET (Newest first, clickable likes w/ memory, nested replies, slim audio, image paperclip)
         ========================================================================= */}
      {showComments && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex flex-col justify-end"
          onClick={() => setShowComments(false)}
        >
          <div
            className="w-full max-w-lg mx-auto h-[68vh] bg-zinc-950 border-t border-zinc-800 rounded-t-3xl flex flex-col shadow-2xl p-4"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between pb-3 border-b border-zinc-800">
              <span className="text-xs font-black uppercase text-zinc-300 tracking-wider">
                {comments.length} Commentaires
              </span>
              <button
                type="button"
                onClick={() => setShowComments(false)}
                className="p-1 rounded-full text-zinc-400 hover:text-white cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {/* Comments List */}
            <div className="flex-1 overflow-y-auto py-3 space-y-4">
              {loadingComments ? (
                <div className="text-center py-10 text-xs text-zinc-500">
                  Chargement des commentaires...
                </div>
              ) : topLevelComments.length === 0 ? (
                <div className="text-center py-12 text-zinc-500 text-xs space-y-1">
                  <p className="font-bold text-zinc-300">Aucun commentaire pour l&apos;instant</p>
                  <p>Soyez le premier à commenter, envoyer un vocal ou une image !</p>
                </div>
              ) : (
                topLevelComments.map((parent) => {
                  const replies = repliesByParentId[parent.id] || [];
                  const visibleCount = expandedRepliesMap[parent.id] || 0;
                  const visibleReplies = visibleCount > 0 ? replies.slice(0, visibleCount) : [];
                  const hasMoreReplies = replies.length > visibleCount;

                  return (
                    <div key={parent.id} className="space-y-1">
                      {renderCommentRow(parent, false)}

                      {/* Nested Replies Toggle & List */}
                      {replies.length > 0 && (
                        <div className="pl-10 space-y-1.5">
                          {visibleCount === 0 ? (
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedRepliesMap((prev) => ({
                                  ...prev,
                                  [parent.id]: 5
                                }))
                              }
                              className="inline-flex items-center gap-1.5 text-[11px] font-bold text-zinc-400 hover:text-zinc-200 cursor-pointer py-0.5"
                            >
                              <span className="w-5 h-[1px] bg-zinc-700" />
                              <span>
                                {replies.length}{' '}
                                {replies.length === 1 ? 'réponse' : 'réponses'}
                              </span>
                              <ChevronDown size={13} />
                            </button>
                          ) : (
                            <>
                              <div className="space-y-2 border-l border-zinc-800 pl-2">
                                {visibleReplies.map((r) => renderCommentRow(r, true))}
                              </div>
                              <div className="flex items-center gap-4 pt-1">
                                {hasMoreReplies && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedRepliesMap((prev) => ({
                                        ...prev,
                                        [parent.id]: (prev[parent.id] || 5) + 5
                                      }))
                                    }
                                    className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-400 hover:text-blue-300 cursor-pointer"
                                  >
                                    <span>Voir plus</span>
                                    <ChevronDown size={12} />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedRepliesMap((prev) => ({
                                      ...prev,
                                      [parent.id]: 0
                                    }))
                                  }
                                  className="inline-flex items-center gap-1 text-[11px] font-bold text-zinc-400 hover:text-zinc-200 cursor-pointer"
                                >
                                  <span>Voir moins</span>
                                  <ChevronUp size={12} />
                                </button>
                              </div>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {/* Status / Error Banner */}
            {(sendingAudioComment || sendingImageComment || commentError || isRecordingAudio) && (
              <div
                className={`px-3 py-1.5 rounded-xl text-[11px] flex items-center justify-between mb-1 ${
                  commentError
                    ? 'bg-rose-500/15 border border-rose-500/30 text-rose-300'
                    : isRecordingAudio
                      ? 'bg-rose-500/15 border border-rose-500/30 text-rose-200'
                      : 'bg-blue-500/15 border border-blue-500/30 text-blue-200'
                }`}
              >
                <span>
                  {commentError ||
                    (isRecordingAudio
                      ? `Enregistrement vocal (${recordingSeconds}s)... appuyez sur stop pour envoyer`
                      : sendingImageComment
                        ? 'Envoi de l’image en cours...'
                        : 'Envoi du commentaire vocal...')}
                </span>
                {commentError && (
                  <button
                    type="button"
                    onClick={() => setCommentError(null)}
                    className="text-rose-200 hover:text-white ml-2"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>
            )}

            {/* Replying Banner */}
            {replyingTo && (
              <div className="px-3 py-1.5 bg-zinc-900 border-t border-zinc-800 rounded-t-xl flex items-center justify-between text-xs text-zinc-400">
                <span>
                  Réponse à <strong className="text-blue-400">@{replyingTo.userName}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => setReplyingTo(null)}
                  className="text-zinc-500 hover:text-white"
                >
                  <X size={14} />
                </button>
              </div>
            )}

            {/* Input Bar: Paperclip (Image) + Text Input + Voice/Send */}
            <form onSubmit={handleSendTextComment} className="pt-2 border-t border-zinc-800 flex items-center gap-2">
              <input
                ref={commentImageInputRef}
                type="file"
                accept="image/*"
                onChange={handleSelectCommentImage}
                className="hidden"
              />
              <button
                type="button"
                disabled={sendingImageComment || isRecordingAudio}
                onClick={() => commentImageInputRef.current?.click()}
                className="w-9 h-9 rounded-full bg-zinc-900 border border-zinc-800 hover:border-blue-500 text-zinc-300 hover:text-blue-400 flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-50"
                title="Joindre une image"
                aria-label="Joindre une image"
              >
                {sendingImageComment ? (
                  <Loader2 size={15} className="animate-spin text-blue-400" />
                ) : (
                  <Paperclip size={15} />
                )}
              </button>

              <input
                type="text"
                value={commentInput}
                onChange={(e) => setCommentInput(e.target.value)}
                placeholder="Ajouter un commentaire..."
                disabled={isRecordingAudio}
                className="flex-1 px-4 py-2.5 rounded-full bg-zinc-900 border border-zinc-800 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-blue-500"
              />

              {commentInput.trim() ? (
                <button
                  type="submit"
                  className="w-10 h-10 rounded-full bg-blue-600 hover:bg-blue-500 text-white flex items-center justify-center shrink-0 shadow-lg cursor-pointer"
                >
                  <Send size={15} />
                </button>
              ) : isRecordingAudio ? (
                <button
                  type="button"
                  onClick={stopRecordingAudioComment}
                  className="w-10 h-10 rounded-full bg-rose-600 hover:bg-rose-500 text-white flex items-center justify-center shrink-0 shadow-lg cursor-pointer animate-pulse"
                  title="Arrêter et envoyer vocal"
                >
                  <MicOff size={16} />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={startRecordingAudioComment}
                  className="w-10 h-10 rounded-full bg-zinc-900 border border-zinc-800 hover:border-blue-500 text-zinc-300 hover:text-blue-400 flex items-center justify-center shrink-0 cursor-pointer"
                  title="Commenter en vocal"
                >
                  <Mic size={16} />
                </button>
              )}
            </form>
          </div>
        </div>
      )}

      {/* Fullscreen Lightbox for Comment Image */}
      {commentImageLightbox && (
        <div
          className="fixed inset-0 z-[60] bg-black/95 flex items-center justify-center p-4"
          onClick={() => setCommentImageLightbox(null)}
        >
          <button
            type="button"
            onClick={() => setCommentImageLightbox(null)}
            className="absolute top-4 right-4 w-10 h-10 rounded-full bg-zinc-900/80 border border-white/20 text-white flex items-center justify-center cursor-pointer"
          >
            <X size={20} />
          </button>
          <img
            src={commentImageLightbox}
            alt="Image commentaire"
            onClick={(e) => e.stopPropagation()}
            className="max-w-full max-h-[88vh] rounded-2xl object-contain shadow-2xl"
          />
        </div>
      )}

      {/* =========================================================================
          SHARE MODAL (Real share links + Copier le lien, each incrementing real share counter)
         ========================================================================= */}
      {showShareModal && currentVideo && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex flex-col justify-end"
          onClick={() => setShowShareModal(false)}
        >
          <div
            className="w-full max-w-lg mx-auto bg-zinc-950 border-t border-zinc-800 rounded-t-3xl p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-2 border-b border-zinc-800">
              <span className="text-xs font-black uppercase text-white tracking-wider">
                Partager la vidéo
              </span>
              <button
                type="button"
                onClick={() => setShowShareModal(false)}
                className="text-zinc-400 hover:text-white cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {(() => {
              const shareUrl = buildCanonicalVideoUrl(currentVideo.mediaId || currentVideo.id);
              const shareText = encodeURIComponent(
                `Regarde cette vidéo sur AUDIS : "${currentVideo.title || 'AUDIS Reels'}"\n${shareUrl}`
              );
              const encodedUrl = encodeURIComponent(shareUrl);
              return (
                <div className="grid grid-cols-2 gap-3">
                  <a
                    href={`https://api.whatsapp.com/send?text=${shareText}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => {
                      handleRecordShare(currentVideo);
                      setShowShareModal(false);
                    }}
                    className="flex items-center justify-center gap-2 p-3 rounded-2xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-400 font-bold text-xs cursor-pointer transition-all"
                  >
                    <div className="w-8 h-8 rounded-full bg-emerald-600 text-white flex items-center justify-center shadow-md shrink-0">
                      <Share2 size={15} />
                    </div>
                    <span>WhatsApp</span>
                  </a>

                  <a
                    href={`https://t.me/share/url?url=${encodedUrl}&text=${encodeURIComponent(currentVideo.title || 'Vidéo AUDIS')}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => {
                      handleRecordShare(currentVideo);
                      setShowShareModal(false);
                    }}
                    className="flex items-center justify-center gap-2 p-3 rounded-2xl bg-sky-600/20 hover:bg-sky-600/30 border border-sky-500/40 text-sky-400 font-bold text-xs cursor-pointer transition-all"
                  >
                    <div className="w-8 h-8 rounded-full bg-sky-600 text-white flex items-center justify-center shadow-md shrink-0">
                      <Send size={15} />
                    </div>
                    <span>Telegram</span>
                  </a>

                  <a
                    href={`https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => {
                      handleRecordShare(currentVideo);
                      setShowShareModal(false);
                    }}
                    className="flex items-center justify-center gap-2 p-3 rounded-2xl bg-blue-600/20 hover:bg-blue-600/30 border border-blue-500/40 text-blue-400 font-bold text-xs cursor-pointer transition-all"
                  >
                    <div className="w-8 h-8 rounded-full bg-blue-600 text-white flex items-center justify-center shadow-md shrink-0">
                      <Share2 size={15} />
                    </div>
                    <span>Facebook</span>
                  </a>

                  <button
                    type="button"
                    onClick={handleCopyLink}
                    className="flex items-center justify-center gap-2 p-3 rounded-2xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 font-bold text-xs cursor-pointer transition-all"
                  >
                    <div className="w-8 h-8 rounded-full bg-zinc-800 text-white flex items-center justify-center shadow-md shrink-0">
                      <Copy size={15} />
                    </div>
                    <span>Copier le lien</span>
                  </button>
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* =========================================================================
          MORE OPTIONS THREE-DOTS MODAL
         ========================================================================= */}
      {showMoreModal && currentVideo && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex flex-col justify-end"
          onClick={() => setShowMoreModal(false)}
        >
          <div
            className="w-full max-w-lg mx-auto bg-zinc-950 border-t border-zinc-800 rounded-t-3xl p-5 shadow-2xl space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-2 border-b border-zinc-800">
              <div className="flex items-center gap-2">
                <span className="text-xs font-black uppercase text-white tracking-wider">Options Vidéo</span>
                <span className="text-[11px] text-zinc-400 font-medium">({currentVideo.sellerName})</span>
              </div>
              <button
                type="button"
                onClick={() => setShowMoreModal(false)}
                className="text-zinc-400 hover:text-white cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="divide-y divide-zinc-800/80 text-xs text-zinc-200">
              {currentUser?.uid &&
                (currentVideo.ownerId === currentUser.uid || currentVideo.sellerId === currentUser.uid) && (() => {
                  const freeProBonus = hasFreeProBonusBoost(userSubscription, userProfile);
                  return (
                    <button
                      type="button"
                      onClick={async () => {
                        const workerMediaId = currentVideo.mediaId || currentVideo.id;
                        setShowMoreModal(false);
                        if (freeProBonus.active) {
                          try {
                            const res = await applyFreeProBonusBoost({
                              userId: currentUser.uid,
                              scope: 'single_video',
                              targetVideoId: workerMediaId,
                              sub: userSubscription,
                              userProfile
                            });
                            showToast(res.message);
                          } catch (err: any) {
                            showToast(err?.message || 'Erreur lors du boost Pro');
                          }
                        } else {
                          onOpenSubscription?.({
                            initialPack: 'boost',
                            initialBoostScope: 'single_video',
                            targetVideoId: workerMediaId,
                            targetVideoTitle: currentVideo.title || currentVideo.description || 'Vidéo'
                          });
                        }
                      }}
                      className="w-full py-3 px-2 flex items-center gap-3 hover:bg-zinc-900 rounded-xl cursor-pointer text-amber-400 font-bold"
                    >
                      <Zap size={17} />
                      <span>
                        {freeProBonus.active
                          ? `Boost Pro Gratuit (${freeProBonus.daysLeft}j restants)`
                          : 'Booster cette vidéo - à partir de 1$'}
                      </span>
                    </button>
                  );
                })()}

              <button
                type="button"
                disabled={Boolean(downloadProgress)}
                onClick={async () => {
                  if (!currentVideo || downloadProgress) return;
                  const targetVideo = currentVideo;
                  const targetUrl = currentVideoPlaybackUrl;
                  setShowMoreModal(false);
                  const shouldSign = parseWatermarkFlag(targetVideo.watermark);
                  setDownloadProgress({
                    percent: 5,
                    label: shouldSign ? 'Signature AUDIS en préparation...' : 'Téléchargement en cours...'
                  });
                  try {
                    await downloadVideoWithOptionalOutro({
                      videoUrl: targetUrl,
                      ownerUsername: targetVideo.ownerUsername,
                      ownerDisplayName: targetVideo.ownerDisplayName || targetVideo.sellerName,
                      includeSignature: shouldSign,
                      onProgress: (percent, label) => setDownloadProgress({ percent, label })
                    });
                    showToast(
                      shouldSign ? 'Vidéo téléchargée avec signature AUDIS' : 'Vidéo téléchargée'
                    );
                  } catch {
                    showToast('Échec du téléchargement');
                  } finally {
                    setTimeout(() => setDownloadProgress(null), 900);
                  }
                }}
                className="w-full py-3 px-2 flex items-center gap-3 hover:bg-zinc-900 rounded-xl cursor-pointer disabled:opacity-50"
              >
                <Download size={17} className="text-blue-400" />
                <span>Télécharger la vidéo</span>
              </button>

              <button
                type="button"
                onClick={() => handleToggleFavorite(currentVideo)}
                className="w-full py-3 px-2 flex items-center gap-3 hover:bg-zinc-900 rounded-xl cursor-pointer"
              >
                <Bookmark size={17} className="text-amber-400" />
                <span>
                  {favoritedMap[currentVideo.id] ? 'Retirer des Favoris' : 'Ajouter aux Favoris'}
                </span>
              </button>

              <button
                type="button"
                onClick={handleCopyLink}
                className="w-full py-3 px-2 flex items-center gap-3 hover:bg-zinc-900 rounded-xl cursor-pointer"
              >
                <Copy size={17} className="text-zinc-400" />
                <span>Copier le lien</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  showToast('Cette vidéo ne vous sera plus proposée');
                  setShowMoreModal(false);
                  animateToSlide('next');
                }}
                className="w-full py-3 px-2 flex items-center gap-3 hover:bg-zinc-900 rounded-xl cursor-pointer"
              >
                <EyeOff size={17} className="text-zinc-400" />
                <span>Ne plus voir / Pas intéressé</span>
              </button>

              <button
                type="button"
                onClick={async () => {
                  const vidId = currentVideo.id;
                  const workerMediaId = currentVideo.mediaId || currentVideo.id;
                  const currentReports =
                    reportsCountMap[vidId] ?? currentVideo.reportCount ?? currentVideo.reports ?? 0;
                  const nextReports = currentReports + 1;
                  setReportsCountMap((prev) => ({ ...prev, [vidId]: nextReports }));
                  setShowMoreModal(false);

                  sendReport(workerMediaId, currentUser?.uid || 'anonymous', 'Contenu signalé');

                  if (nextReports >= 5) {
                    showToast('Vidéo masquée définitivement (5 signalements atteints)');
                    setVideos((prev) => prev.filter((v) => v.id !== vidId));
                    if (currentIndex >= videos.length - 1 && currentIndex > 0) {
                      setCurrentIndex(currentIndex - 1);
                    }
                  } else {
                    showToast(`Signalement transmis (${nextReports}/5)`);
                  }
                }}
                className="w-full py-3 px-2 flex items-center gap-3 hover:bg-zinc-900 rounded-xl cursor-pointer text-rose-400"
              >
                <Flag size={17} />
                <span>Signaler cette vidéo</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          TRANSPARENT PINNED-PRODUCTS BASKET MODAL (1-Click Order)
         ========================================================================= */}
      {basketModalState && (
        <div
          className="fixed inset-0 z-50 bg-black/35 backdrop-blur-md flex items-end sm:items-center justify-center p-4"
          onClick={() => {
            setBasketModalState(null);
            setOrderedSuccessInfo(null);
          }}
        >
          <div
            className="w-full max-w-md rounded-3xl bg-black/30 backdrop-blur-xl border border-white/25 p-5 shadow-2xl space-y-4 text-white max-h-[82vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-2.5 border-b border-white/15">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-full bg-white/10 border border-white/25 flex items-center justify-center">
                  <ShoppingBag size={15} className="text-amber-300" />
                </div>
                <div>
                  <p className="text-xs font-black uppercase tracking-wider text-white">
                    Panier de la vidéo ({basketModalState.products.length})
                  </p>
                  <p className="text-[11px] text-white/75 font-semibold">
                    Boutique @{basketModalState.sellerName}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setBasketModalState(null);
                  setOrderedSuccessInfo(null);
                }}
                className="p-1.5 rounded-full bg-white/10 hover:bg-white/20 text-white cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            {orderedSuccessInfo && (
              <div className="p-3.5 rounded-2xl bg-emerald-500/20 border border-emerald-400/50 backdrop-blur-md space-y-2">
                <div className="flex items-center gap-2 text-emerald-200 font-black text-xs">
                  <Check size={15} className="shrink-0" />
                  <span>Commande {orderedSuccessInfo.orderNumber} enregistrée !</span>
                </div>
                <p className="text-[11px] text-white/90">
                  <strong>{orderedSuccessInfo.productTitle}</strong> ({orderedSuccessInfo.priceLabel})
                </p>
                {orderedSuccessInfo.sellerMoneyNumber ? (
                  <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-black/30 border border-white/20">
                    <div className="text-[11px]">
                      <span className="text-white/70 block">Mobile Money vendeur :</span>
                      <span className="font-mono font-bold text-amber-300">
                        {orderedSuccessInfo.sellerMoneyNumber}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(orderedSuccessInfo.sellerMoneyNumber);
                        setCopiedSellerMoney(true);
                        setTimeout(() => setCopiedSellerMoney(false), 2000);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-[11px] font-bold text-white cursor-pointer"
                    >
                      {copiedSellerMoney ? 'Copié' : 'Copier'}
                    </button>
                  </div>
                ) : (
                  <p className="text-[11px] text-white/80">
                    Le vendeur a reçu votre commande dans son espace.
                  </p>
                )}
              </div>
            )}

            <div className="flex-1 overflow-y-auto space-y-2.5 pr-1">
              {basketModalState.products.map((prod) => {
                const hydrated = pinnedServicesMap[prod.id];
                const mergedProd: LinkedProductInfo = hydrated
                  ? {
                      ...prod,
                      price: hydrated.price,
                      currency: hydrated.currency || prod.currency,
                      ambassadorDiscountPercent: hydrated.ambassadorDiscountPercent
                    }
                  : prod;
                const prodPricing = computeEffectiveServicePricing(
                  hydrated || {
                    id: prod.id,
                    price: Number(prod.price || 0),
                    currency: prod.currency || 'USD',
                    ambassadorDiscountPercent: prod.ambassadorDiscountPercent,
                    ownerId: basketModalState.sellerId
                  },
                  userProfile,
                  currentUser?.uid === basketModalState.sellerId
                );
                const thumb =
                  prod.imageUrl ||
                  (prod.imageKey ? getWorkerMediaUrl(prod.imageKey, currentUser?.uid) : '');
                const isOrderingThis = orderingProductId === prod.id;
                return (
                  <div
                    key={prod.id}
                    className="flex items-center gap-3 p-2.5 rounded-2xl bg-white/10 border border-white/20 backdrop-blur-md"
                  >
                    <div
                      onClick={() => {
                        setBasketModalState(null);
                        onOpenProductCheckout(
                          prod.id,
                          mergedProd,
                          basketModalState.sellerId,
                          basketModalState.sellerName,
                          basketModalState.orderSource
                        );
                      }}
                      className="w-14 h-14 rounded-xl bg-black/30 border border-white/15 overflow-hidden shrink-0 flex items-center justify-center cursor-pointer"
                    >
                      {thumb ? (
                        <img src={thumb} alt={prod.title} className="w-full h-full object-cover" />
                      ) : (
                        <ShoppingBag size={20} className="text-amber-300" />
                      )}
                    </div>

                    <div
                      onClick={() => {
                        setBasketModalState(null);
                        onOpenProductCheckout(
                          prod.id,
                          mergedProd,
                          basketModalState.sellerId,
                          basketModalState.sellerName,
                          basketModalState.orderSource
                        );
                      }}
                      className="flex-1 min-w-0 cursor-pointer"
                    >
                      <div className="flex items-center gap-1.5">
                        <p className="text-xs font-extrabold text-white truncate">{prod.title}</p>
                        {prodPricing.appliedDiscountPct > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-400 text-black text-[9px] font-black shrink-0">
                            -{prodPricing.appliedDiscountPct}%
                          </span>
                        )}
                      </div>
                      <div className="flex items-baseline gap-1.5 mt-0.5 font-mono">
                        <span className="text-xs font-bold text-emerald-300">
                          {formatExactPrice(prodPricing.finalPrice, mergedProd.currency || 'USD')}
                        </span>
                        {prodPricing.appliedDiscountPct > 0 && (
                          <span className="text-[10px] text-white/50 line-through">
                            {formatExactPrice(prodPricing.basePrice, mergedProd.currency || 'USD')}
                          </span>
                        )}
                      </div>
                      <span className="text-[10px] text-white/65 underline">Voir fiche produit</span>
                    </div>

                    <button
                      type="button"
                      disabled={isOrderingThis}
                      onClick={() =>
                        handleQuickBasketOrder(
                          mergedProd,
                          basketModalState.sellerId,
                          basketModalState.sellerName,
                          basketModalState.sellerMoneyNumber,
                          basketModalState.orderSource
                        )
                      }
                      className="px-3.5 py-2 rounded-xl bg-transparent hover:bg-white/15 border border-amber-300/80 text-amber-200 font-black text-xs shrink-0 cursor-pointer transition-all active:scale-95 disabled:opacity-50"
                    >
                      {isOrderingThis ? (
                        <Loader2 size={14} className="animate-spin" />
                      ) : (
                        'Commander'
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          HORIZONTAL SLIDER AFTER EVERY 50 VIDEOS: "Découvre des personnes"
         ========================================================================= */}
      <ReelsFriendsSlider
        isOpen={showReelsFriendsSlider}
        onClose={() => setShowReelsFriendsSlider(false)}
        onOpenUserProfile={(uid) => {
          setShowReelsFriendsSlider(false);
          onOpenSellerProfile(uid);
        }}
      />
    </div>
  );
};

export default VideoFeedScreen;

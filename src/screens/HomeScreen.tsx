import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Sparkles,
  Filter,
  Plus,
  Flame,
  Video,
  Radio,
  Play,
  ShieldCheck,
  Users,
  ShoppingBag,
  Heart,
  Search,
  ChevronRight,
  Upload,
  X,
  ImagePlus,
  WifiOff,
  RefreshCw
} from 'lucide-react';
import {
  db,
  collection,
  onSnapshot,
  query,
  orderBy,
  where,
  addDoc,
  deleteDoc,
  doc,
  getDocs,
  serverTimestamp,
  handleFirestoreError,
  OperationType
} from '../firebase/firebase';
import { ServiceItem, VideoItem, LiveStreamItem, UserProfile } from '../types';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import ServiceCard from '../components/ServiceCard';
import { seedInitialServicesIfEmpty } from '../utils/seedData';
import {
  useNetworkStatus,
  checkRealInternetConnection,
  OFFLINE_ERROR_MESSAGE,
  isLikelyNetworkError
} from '../utils/network';
import { isServiceBoosted } from '../utils/referral';
import { fetchPastLives, formatCount } from '../services/videoService';
import {
  getFeed,
  getGrid,
  getTrendingHashtags,
  TrendingHashtagItem
} from '../services/workerService';
import { getWorkerMediaUrl, resolveUserLocation } from '../services/r2StorageService';
import { AUDIS_CATEGORIES } from '../constants/categories';
import { formatLiveCompactCount, publishArchivedLiveReplay, subscribeToActiveLives } from '../services/liveService';
import FriendsView from '../components/friends/FriendsView';
import {
  computeSmartMatchScore,
  getSmartSearchSuggestions,
  lottoShuffle,
  markSponsoredSlideSeen,
  normalizeSearchText,
  orderSponsoredSlidesForCycle
} from '../utils/smartSearch';

export type HomeSubTab = 'for_you' | 'reels' | 'live' | 'friends';

interface HomeScreenProps {
  searchQuery: string;
  onSearchChange?: (query: string) => void;
  activeSubTab?: HomeSubTab;
  onSubTabChange?: (tab: HomeSubTab) => void;
  onSelectService: (serviceId: string) => void;
  onOpenPublish: () => void;
  onOpenVideoFeed?: (videoIndex?: number, selectedVideo?: VideoItem) => void;
  onOpenLiveBroadcast?: () => void;
  onOpenLiveStream?: (live: LiveStreamItem) => void;
  onOpenUserProfile?: (userId: string, initialTab?: 'all' | 'products') => void;
}

interface SponsoredSlideItem {
  id: string;
  kind: 'account' | 'product';
  ownerId: string;
  serviceId?: string;
  ownerName: string;
  ownerPhoto: string;
  isPro: boolean;
  bannerUrl: string;
  title: string;
  subtitle: string;
  searchFields: string[];
}

const CATEGORIES: Array<{ id: string; label: string; icon?: React.ComponentType<any> }> = [
  { id: 'all', label: 'Tout', icon: Flame },
  ...AUDIS_CATEGORIES.map((cat) => ({ id: cat, label: cat })),
];

const CATEGORY_KEYWORD_MAP: Record<string, string[]> = {
  Produits: ['produit', 'articles', 'boutique', 'vente', 'neuf', 'occasion'],
  Service: ['service', 'prestation', 'devoir', 'saisie', 'impression', 'cours', 'design', 'traduction', 'reparation', 'livraison'],
  Téléphone: ['telephone', 'smartphone', 'iphone', 'samsung', 'tecno', 'infinix', 'redmi', 'chargeur', 'coque'],
  Machine: ['machine', 'pc', 'laptop', 'ordinateur', 'hp', 'dell', 'lenovo', 'macbook', 'imprimante'],
  Électronique: ['electronique', 'ecouteur', 'airpods', 'casque', 'baffle', 'tv', 'tele', 'camera', 'tech'],
  Mode: ['mode', 'vetement', 'habit', 'chaussure', 'sneakers', 'basket', 'robe', 'pantalon', 'sac', 'montre', 'bijou'],
  Beauté: ['beaute', 'soin', 'parfum', 'maquillage', 'cosmetique', 'creme', 'coiffure', 'perruque', 'meche'],
  Maison: ['maison', 'cuisine', 'meuble', 'canape', 'lit', 'matelas', 'frigo', 'marmite', 'decor'],
  Alimentation: ['alimentation', 'nourriture', 'repas', 'boisson', 'jus', 'gateau', 'snack', 'pizza', 'restaurant'],
  Sport: ['sante', 'sport', 'fitness', 'gym', 'ballon', 'maillot', 'bien etre'],
  Véhicules: ['vehicule', 'voiture', 'moto', 'velo', 'piece', 'pneu', 'transport'],
  Devoir: ['devoir', 'tfc', 'tfe', 'memoire', 'these', 'rapport', 'recherche'],
  Saisie: ['saisie', 'frappe', 'word', 'excel', 'powerpoint', 'texte', 'dactylo'],
  Impression: ['impression', 'reliure', 'photocopie', 'imprimerie', 'scan'],
  Cours: ['cours', 'repetition', 'tutorat', 'formation', 'encadrement', 'math', 'anglais'],
  Design: ['design', 'logo', 'affiche', 'flyer', 'graphisme', 'montage', 'photo'],
  Traduction: ['traduction', 'traduire', 'anglais', 'francais', 'swahili'],
  Logement: ['logement', 'immobilier', 'chambre', 'maison', 'appartement', 'studio', 'parcelle', 'location']
};

const isFutureDateIso = (val?: string | null): boolean => {
  if (!val) return false;
  const parsed = Date.parse(val);
  return Number.isFinite(parsed) && parsed > Date.now();
};

export const HomeScreen: React.FC<HomeScreenProps> = ({
  searchQuery,
  onSearchChange,
  activeSubTab,
  onSubTabChange,
  onSelectService,
  onOpenPublish,
  onOpenVideoFeed,
  onOpenLiveBroadcast,
  onOpenLiveStream,
  onOpenUserProfile
}) => {
  const { currentUser, userProfile, openAuthModal } = useAuth();
  const { t } = useLanguage();
  const { isLightTheme } = useTheme();
  const { isOnline, recheck } = useNetworkStatus();

  const [internalSubTab, setInternalSubTab] = useState<HomeSubTab>('for_you');
  const homeSubTab = activeSubTab ?? internalSubTab;
  const setHomeSubTab = (tab: HomeSubTab) => {
    setInternalSubTab(tab);
    onSubTabChange?.(tab);
  };

  // Services data
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [loadingServices, setLoadingServices] = useState<boolean>(true);
  const [catalogOfflineError, setCatalogOfflineError] = useState<boolean>(false);
  const [mediaOfflineError, setMediaOfflineError] = useState<boolean>(false);
  const [reloadNonce, setReloadNonce] = useState<number>(0);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [favoriteServiceIds, setFavoriteServiceIds] = useState<Set<string>>(new Set());
  const [favoritesDocMap, setFavoritesDocMap] = useState<Record<string, string>>({});
  const [boostedAccounts, setBoostedAccounts] = useState<Array<UserProfile & { uid: string }>>([]);

  // Session-level Lotto rank seed (regenerates on every refresh / mount)
  const [lottoSeed] = useState<number>(() => Math.floor(Math.random() * 1_000_000) + Date.now());
  const lottoRanksRef = useRef<Record<string, number>>({});
  const [visibleCatalogCount, setVisibleCatalogCount] = useState<number>(20);
  const catalogSentinelRef = useRef<HTMLDivElement | null>(null);

  // Sponsored Mirror Slider state
  const [sponsoredIndex, setSponsoredIndex] = useState<number>(0);
  const sponsorTouchStartX = useRef<number>(0);
  const [sponsorTick, setSponsorTick] = useState<number>(0);

  // Reels & Lives data + Trending Hashtags (Videos/Réels ONLY)
  const [reelsList, setReelsList] = useState<VideoItem[]>([]);
  const [workerServices, setWorkerServices] = useState<ServiceItem[]>([]);
  const [trendingHashtags, setTrendingHashtags] = useState<TrendingHashtagItem[]>([]);
  const [selectedReelHashtag, setSelectedReelHashtag] = useState<string>('');
  const [activeLives, setActiveLives] = useState<LiveStreamItem[]>([]);
  const [pastLives, setPastLives] = useState<LiveStreamItem[]>([]);
  const [loadingMedia, setLoadingMedia] = useState<boolean>(false);

  // "Publier un Ancien Live" Modal state
  const [showArchiveLiveModal, setShowArchiveLiveModal] = useState(false);
  const [archiveLiveTitle, setArchiveLiveTitle] = useState('');
  const [archiveVideoFile, setArchiveVideoFile] = useState<File | null>(null);
  const [archiveThumbFile, setArchiveThumbFile] = useState<File | null>(null);
  const [archivePublishing, setArchivePublishing] = useState(false);
  const [archiveError, setArchiveError] = useState<string | null>(null);

  // 2x2 Reels Grid single-preview control: strictly 1 video moves for 5s at a time
  const [activePreviewIndex, setActivePreviewIndex] = useState<number | null>(null);
  const previewVideoRefs = useRef<Record<number, HTMLVideoElement | null>>({});
  const previewTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const stopAllGridPreviews = () => {
    if (previewTimerRef.current) {
      clearTimeout(previewTimerRef.current);
      previewTimerRef.current = null;
    }
    Object.values(previewVideoRefs.current).forEach((el) => {
      if (el) {
        try {
          el.pause();
        } catch {}
      }
    });
    setActivePreviewIndex(null);
  };

  const triggerGridPreview = (idx: number) => {
    if (previewTimerRef.current) {
      clearTimeout(previewTimerRef.current);
      previewTimerRef.current = null;
    }
    Object.entries(previewVideoRefs.current).forEach(([keyStr, el]) => {
      if (!el) return;
      if (Number(keyStr) !== idx) {
        try {
          el.pause();
        } catch {}
      }
    });
    setActivePreviewIndex(idx);
    const targetEl = previewVideoRefs.current[idx];
    if (targetEl) {
      try {
        targetEl.muted = true;
        targetEl.play().catch(() => {});
      } catch {}
    }
    previewTimerRef.current = setTimeout(() => {
      const playingEl = previewVideoRefs.current[idx];
      if (playingEl) {
        try {
          playingEl.pause();
        } catch {}
      }
      setActivePreviewIndex((curr) => (curr === idx ? null : curr));
      previewTimerRef.current = null;
    }, 5000);
  };

  // Seed data check on initial mount
  useEffect(() => {
    seedInitialServicesIfEmpty();
  }, []);

  // 1. Listener for Services & Products
  useEffect(() => {
    let isCancelled = false;
    setLoadingServices(true);
    setCatalogOfflineError(false);

    checkRealInternetConnection(3000).then((online) => {
      if (!isCancelled && !online) {
        setCatalogOfflineError(true);
      }
    });

    const servicesRef = collection(db, 'services');
    const q = query(servicesRef, orderBy('createdAt', 'desc'));

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        if (isCancelled) return;
        const items: ServiceItem[] = [];
        snapshot.forEach((doc) => {
          items.push({ id: doc.id, ...doc.data() } as ServiceItem);
        });
        setServices(items);
        setCatalogOfflineError(false);
        setLoadingServices(false);
      },
      async (error) => {
        const online = await checkRealInternetConnection(2500, true);
        if (!online) {
          if (!isCancelled) {
            setCatalogOfflineError(true);
            setLoadingServices(false);
          }
          return;
        }
        handleFirestoreError(error, OperationType.LIST, 'services');
        if (!isCancelled) setLoadingServices(false);
      }
    );

    return () => {
      isCancelled = true;
      unsubscribe();
    };
  }, [reloadNonce]);

  // 1b. Real-time listener for Whole-Account Boosted Sellers (users with active boostIsActive)
  useEffect(() => {
    const usersQ = query(collection(db, 'users'), where('boostIsActive', '==', true));
    const unsubscribe = onSnapshot(
      usersQ,
      (snapshot) => {
        const list: Array<UserProfile & { uid: string }> = [];
        snapshot.forEach((docSnap) => {
          const data = docSnap.data() as UserProfile;
          if (isFutureDateIso(data.boostEndDate || data.boostUntil)) {
            list.push({ ...data, uid: docSnap.id });
          }
        });
        setBoostedAccounts(list);
      },
      () => {
        // Ignore gracefully if restricted
      }
    );
    return () => unsubscribe();
  }, []);

  // 2. Fetch Services Grid, Reels Grid, Hashtags (Reels ONLY), & Lives via Official Worker Brain
  useEffect(() => {
    let isMounted = true;
    const { region, country } = resolveUserLocation(userProfile);

    const loadData = async () => {
      const freshSeed = String(Date.now());
      if (homeSubTab === 'for_you') {
        try {
          const online = await checkRealInternetConnection(3000);
          if (!online) {
            if (isMounted) setCatalogOfflineError(true);
            return;
          }
          const serviceGrid = await getGrid({
            userId: currentUser?.uid || '',
            type: 'service',
            seed: freshSeed,
            region,
            country
          });
          if (isMounted && serviceGrid.feed.length > 0) {
            const mappedFromWorker: ServiceItem[] = serviceGrid.feed.map((item) => {
              const raw = item as any;
              return {
                id: item.id,
                mediaId: item.mediaId || item.id,
                r2Key: item.r2Key,
                ownerId: item.ownerId || item.sellerId || '',
                ownerName: item.ownerDisplayName || item.ownerUsername || item.sellerName || '',
                ownerUsername: item.ownerUsername,
                ownerDisplayName: item.ownerDisplayName,
                ownerPhoto: item.sellerPhoto || '',
                ownerIsPremium: Boolean(raw.ownerIsPremium || raw.isPro || raw.isPremium),
                ownerIsPro: Boolean(raw.ownerIsPro || raw.isPro || raw.isPremium),
                title: item.title || item.caption || 'Produit',
                description: item.description || item.caption || '',
                imageUrl: item.imageUrl || item.url || item.videoUrl || '',
                type: 'Produit',
                category: 'Produits',
                price: typeof item.price === 'number' ? item.price : 0,
                currency: item.currency || 'USD',
                status: 'actif',
                stock: typeof raw.stock === 'number' ? raw.stock : undefined,
                likes: item.likeCount ?? item.likes ?? 0,
                region: item.region,
                country: item.country,
                isBoosted: item.isProBoosted || item.isBoosted,
                boostIsActive: raw.boostIsActive,
                boostStartDate: raw.boostStartDate,
                boostEndDate: raw.boostEndDate || raw.boostUntil,
                boostUntil: raw.boostUntil || raw.boostEndDate,
                createdAt: item.createdAt
              };
            });
            setWorkerServices(mappedFromWorker);
            setCatalogOfflineError(false);
          }
        } catch (err) {
          if (isLikelyNetworkError(err)) {
            const online = await checkRealInternetConnection(2500, true);
            if (!online && isMounted) setCatalogOfflineError(true);
          }
        }
      } else if (homeSubTab === 'reels') {
        setLoadingMedia(true);
        setMediaOfflineError(false);
        try {
          const online = await checkRealInternetConnection(3000);
          if (!online) {
            if (isMounted) {
              setMediaOfflineError(true);
              setLoadingMedia(false);
            }
            return;
          }
          const [gridRes, tagsRes] = await Promise.all([
            selectedReelHashtag
              ? getFeed({
                  userId: currentUser?.uid || '',
                  seed: freshSeed,
                  region,
                  country,
                  hashtag: selectedReelHashtag,
                  limit: 24
                })
              : getGrid({
                  userId: currentUser?.uid || '',
                  type: 'reel',
                  seed: freshSeed,
                  region,
                  country
                }),
            getTrendingHashtags()
          ]);
          if (isMounted) {
            setReelsList(lottoShuffle(gridRes.feed || []));
            setTrendingHashtags(tagsRes);
            setMediaOfflineError(false);
          }
        } catch (err) {
          console.warn('[HomeScreen] Worker Reels Grid error:', err);
          const online = await checkRealInternetConnection(2500, true);
          if (isMounted) {
            if (!online) setMediaOfflineError(true);
            setReelsList([]);
          }
        } finally {
          if (isMounted) setLoadingMedia(false);
        }
      } else if (homeSubTab === 'live') {
        setLoadingMedia(true);
        setMediaOfflineError(false);
        try {
          const online = await checkRealInternetConnection(3000);
          if (!online) {
            if (isMounted) {
              setMediaOfflineError(true);
              setLoadingMedia(false);
            }
            return;
          }
          const replays = await fetchPastLives();
          if (isMounted) {
            setPastLives(lottoShuffle(replays));
            setMediaOfflineError(false);
          }
        } catch (err) {
          console.warn('[HomeScreen] fetchPastLives error:', err);
          const online = await checkRealInternetConnection(2500, true);
          if (isMounted && !online) {
            setMediaOfflineError(true);
          }
        } finally {
          if (isMounted) setLoadingMedia(false);
        }
      }
    };

    loadData();

    let unsubLives: (() => void) | null = null;
    if (homeSubTab === 'live') {
      unsubLives = subscribeToActiveLives((lives) => {
        if (isMounted) {
          setActiveLives(lottoShuffle(lives));
          setLoadingMedia(false);
        }
      });
    }

    return () => {
      isMounted = false;
      if (unsubLives) unsubLives();
    };
  }, [homeSubTab, currentUser?.uid, selectedReelHashtag, reloadNonce]);

  useEffect(() => {
    if (isOnline && (catalogOfflineError || mediaOfflineError)) {
      setCatalogOfflineError(false);
      setMediaOfflineError(false);
      setReloadNonce((n) => n + 1);
    }
  }, [isOnline, catalogOfflineError, mediaOfflineError]);

  // 3. Listener for Favorites of current user
  useEffect(() => {
    if (!currentUser) {
      setFavoriteServiceIds(new Set());
      setFavoritesDocMap({});
      return;
    }

    const favRef = collection(db, 'favorites');
    const q = query(favRef, where('userId', '==', currentUser.uid));

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const idSet = new Set<string>();
        const docMap: Record<string, string> = {};
        snapshot.forEach((docSnap) => {
          const data = docSnap.data();
          if (data.serviceId) {
            idSet.add(data.serviceId);
            docMap[data.serviceId] = docSnap.id;
          }
        });
        setFavoriteServiceIds(idSet);
        setFavoritesDocMap(docMap);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'favorites');
      }
    );

    return () => unsubscribe();
  }, [currentUser]);

  // Toggle favorite function
  const handleToggleFavorite = async (serviceId: string, currentStatus: boolean) => {
    if (!currentUser) return;
    try {
      if (currentStatus) {
        const docId = favoritesDocMap[serviceId];
        if (docId) {
          await deleteDoc(doc(db, 'favorites', docId));
        } else {
          const q = query(
            collection(db, 'favorites'),
            where('userId', '==', currentUser.uid),
            where('serviceId', '==', serviceId)
          );
          const snap = await getDocs(q);
          snap.forEach(async (d) => await deleteDoc(d.ref));
        }
      } else {
        await addDoc(collection(db, 'favorites'), {
          userId: currentUser.uid,
          serviceId: serviceId,
          createdAt: serverTimestamp()
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'favorites');
    }
  };

  // Merge Firestore services with Worker-only items using strict deduplication (1 produit = 1 case)
  const combinedServices = useMemo(() => {
    const knownIds = new Set<string>();
    const knownMediaIds = new Set<string>();
    const knownKeys = new Set<string>();
    const knownUrls = new Set<string>();
    const knownOwnerTitles = new Set<string>();

    const registerItem = (s: ServiceItem) => {
      if (s.id) knownIds.add(s.id);
      if (s.mediaId) knownMediaIds.add(s.mediaId);
      s.mediaIds?.forEach((mid) => mid && knownMediaIds.add(mid));
      if (s.r2Key) knownKeys.add(s.r2Key);
      if (s.videoKey) knownKeys.add(s.videoKey);
      if (s.sliderImageKey) knownKeys.add(s.sliderImageKey);
      s.imageKeys?.forEach((k) => k && knownKeys.add(k));
      if (s.imageUrl) knownUrls.add(s.imageUrl);
      if (s.sliderImageUrl) knownUrls.add(s.sliderImageUrl);
      s.images?.forEach((u) => u && knownUrls.add(u));
      const normTitle = normalizeSearchText(s.title);
      if (s.ownerId && normTitle) {
        knownOwnerTitles.add(`${s.ownerId}|${normTitle}`);
      }
    };

    services.forEach(registerItem);

    if (workerServices.length === 0) return services;

    const extras: ServiceItem[] = [];
    for (const ws of workerServices) {
      const normTitle = normalizeSearchText(ws.title);
      const ownerTitleKey = ws.ownerId && normTitle ? `${ws.ownerId}|${normTitle}` : '';
      const isDuplicate =
        (ws.id && knownIds.has(ws.id)) ||
        (ws.mediaId && knownMediaIds.has(ws.mediaId)) ||
        (ws.r2Key && knownKeys.has(ws.r2Key)) ||
        (ws.imageUrl && knownUrls.has(ws.imageUrl)) ||
        (ownerTitleKey && knownOwnerTitles.has(ownerTitleKey));

      if (!isDuplicate) {
        extras.push(ws);
        registerItem(ws);
      }
    }

    return [...services, ...extras];
  }, [services, workerServices]);

  // Assign a fresh random Lotto rank per session for every product ID
  const getLottoRank = (id: string) => {
    if (lottoRanksRef.current[id] === undefined) {
      lottoRanksRef.current[id] = Math.random();
    }
    return lottoRanksRef.current[id];
  };

  // Match category flexibly across category, type, title, and description
  const matchesSelectedCategory = (item: ServiceItem): boolean => {
    if (selectedCategory === 'all') return true;
    const catNorm = normalizeSearchText(item.category);
    const typeNorm = normalizeSearchText(item.type);
    const selNorm = normalizeSearchText(selectedCategory);

    if (catNorm === selNorm || catNorm.includes(selNorm) || typeNorm === selNorm) {
      return true;
    }

    const keywords = CATEGORY_KEYWORD_MAP[selectedCategory] || [];
    if (keywords.length === 0) return false;
    const itemBlob = normalizeSearchText(
      `${item.category || ''} ${item.type || ''} ${item.title || ''} ${item.description || ''}`
    );
    return keywords.some((kw) => itemBlob.includes(kw));
  };

  // Filter & Smart-Score catalog items for "Pour Vous", then Lotto-randomize on refresh
  const filteredServices = useMemo(() => {
    const trimmedQ = searchQuery.trim();
    const scored = combinedServices
      .filter(matchesSelectedCategory)
      .map((item) => {
        const score = trimmedQ
          ? computeSmartMatchScore(trimmedQ, [
              item.title,
              item.description,
              item.category,
              item.type,
              item.businessName,
              item.ownerName,
              item.city,
              item.university
            ])
          : 1;
        return { item, score };
      })
      .filter((entry) => entry.score > 0);

    scored.sort((a, b) => {
      if (trimmedQ && b.score !== a.score) {
        return b.score - a.score;
      }
      const getStatusWeight = (status?: string) => {
        if (status === 'en_pause') return 1;
        if (status === 'termine') return 2;
        return 0;
      };
      const statusDiff = getStatusWeight(a.item.status) - getStatusWeight(b.item.status);
      if (statusDiff !== 0) return statusDiff;
      return getLottoRank(a.item.id) - getLottoRank(b.item.id);
    });

    return scored.map((entry) => entry.item);
  }, [combinedServices, selectedCategory, searchQuery, lottoSeed]);

  // Reset incremental infinite-scroll count when filters/search change
  useEffect(() => {
    setVisibleCatalogCount(20);
  }, [selectedCategory, searchQuery]);

  // Infinite scroll observer for Pour Vous catalog
  useEffect(() => {
    if (homeSubTab !== 'for_you') return;
    const sentinel = catalogSentinelRef.current;
    if (!sentinel || visibleCatalogCount >= filteredServices.length) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisibleCatalogCount((prev) => Math.min(prev + 16, filteredServices.length));
        }
      },
      { rootMargin: '260px' }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [homeSubTab, visibleCatalogCount, filteredServices.length]);

  const visibleCatalogServices = useMemo(
    () => filteredServices.slice(0, visibleCatalogCount),
    [filteredServices, visibleCatalogCount]
  );

  // Build Sponsored Mirror Slider items (Whole-Account Boosts + Boosted Single Products, strictly honoring active expiry)
  const sponsoredSlides = useMemo(() => {
    const items: SponsoredSlideItem[] = [];
    const seenSlideIds = new Set<string>();

    // 1. Whole-account boosts -> clicking opens seller profile directly on 'products' tab
    for (const acc of boostedAccounts) {
      if (!isFutureDateIso(acc.boostEndDate || acc.boostUntil)) continue;
      const sellerServices = combinedServices.filter((s) => s.ownerId === acc.uid);
      const firstProd = sellerServices[0];
      const rawBanner =
        acc.shopSliderImageKey ||
        acc.shopSliderImageUrl ||
        acc.coverUrl ||
        firstProd?.sliderImageKey ||
        firstProd?.sliderImageUrl ||
        firstProd?.imageKeys?.[0] ||
        firstProd?.imageUrl ||
        acc.profileImageKey ||
        acc.photoKey ||
        acc.photoURL ||
        '';
      const bannerUrl = getWorkerMediaUrl(rawBanner, currentUser?.uid) || '';
      if (!bannerUrl) continue;

      const ownerName = acc.businessName || acc.displayName || acc.username || 'Boutique Pro';
      const ownerPhoto =
        getWorkerMediaUrl(
          acc.profileImageKey || acc.photoKey || acc.photoURL || acc.photoBase64 || '',
          currentUser?.uid
        ) || '';

      const slideId = `account_${acc.uid}`;
      seenSlideIds.add(slideId);
      items.push({
        id: slideId,
        kind: 'account',
        ownerId: acc.uid,
        ownerName,
        ownerPhoto,
        isPro: Boolean(acc.isPro || acc.isPremium),
        bannerUrl,
        title: ownerName,
        subtitle:
          sellerServices.length > 0
            ? `Boutique complète (${sellerServices.length} offres)`
            : 'Boutique sponsorisée • Voir les produits',
        searchFields: [
          ownerName,
          acc.bio || '',
          acc.city || '',
          ...sellerServices.flatMap((s) => [s.title, s.category, s.description])
        ]
      });
    }

    // 2. Single-product boosts -> clicking opens exact ServiceDetailScreen
    for (const svc of combinedServices) {
      if (!isServiceBoosted(svc)) continue;
      if (svc.status === 'en_pause' || svc.status === 'termine') continue;
      const rawBanner =
        svc.sliderImageKey ||
        svc.sliderImageUrl ||
        svc.imageKeys?.[0] ||
        svc.imageUrl ||
        '';
      const bannerUrl = getWorkerMediaUrl(rawBanner, currentUser?.uid) || '';
      if (!bannerUrl) continue;

      const slideId = `product_${svc.id}`;
      if (seenSlideIds.has(slideId)) continue;
      seenSlideIds.add(slideId);

      const numericPrice =
        typeof svc.price === 'number' && !isNaN(svc.price) ? svc.price : Number(svc.price) || 0;
      const formattedPrice =
        svc.currency === 'USD'
          ? `${numericPrice} $`
          : `${new Intl.NumberFormat('fr-FR').format(numericPrice)} FC`;

      items.push({
        id: slideId,
        kind: 'product',
        ownerId: svc.ownerId,
        serviceId: svc.id,
        ownerName: svc.businessName || svc.ownerName || 'Vendeur AUDIS',
        ownerPhoto: getWorkerMediaUrl(svc.ownerPhoto || '', currentUser?.uid) || '',
        isPro: Boolean(svc.ownerIsPremium || svc.ownerIsPro),
        bannerUrl,
        title: svc.title,
        subtitle: `${formattedPrice} • ${svc.category || 'Offre sponsorisée'}`,
        searchFields: [
          svc.title,
          svc.description,
          svc.category,
          svc.businessName || '',
          svc.ownerName || '',
          svc.city || ''
        ]
      });
    }

    // Filter Sponsored slides dynamically when searchQuery is entered
    const trimmedQ = searchQuery.trim();
    const filtered = trimmedQ
      ? items.filter((slide) => computeSmartMatchScore(trimmedQ, slide.searchFields) > 0)
      : items;

    // Persistent cycle rotation so all active ads rotate cleanly across page refreshes
    return orderSponsoredSlidesForCycle(filtered);
  }, [boostedAccounts, combinedServices, searchQuery, currentUser?.uid]);

  useEffect(() => {
    setSponsoredIndex(0);
  }, [sponsoredSlides.length, searchQuery]);

  // Mark currently visible Sponsored slide as seen in persistent cycle queue
  useEffect(() => {
    const currentSlide = sponsoredSlides[sponsoredIndex];
    if (homeSubTab === 'for_you' && currentSlide) {
      markSponsoredSlideSeen(currentSlide.id, sponsoredSlides.map((s) => s.id));
    }
  }, [sponsoredIndex, sponsoredSlides, homeSubTab]);

  // Auto-advance Sponsored Mirror Slider every 5 seconds
  useEffect(() => {
    if (homeSubTab !== 'for_you' || sponsoredSlides.length <= 1) return;
    const timer = setInterval(() => {
      setSponsoredIndex((prev) => (prev + 1) % sponsoredSlides.length);
    }, 5000);
    return () => clearInterval(timer);
  }, [homeSubTab, sponsoredSlides.length, sponsorTick]);

  // Smart suggestions when exact catalog search returns 0
  const searchSuggestions = useMemo(() => {
    if (!searchQuery.trim() || filteredServices.length > 0) return [];
    const pool = combinedServices.flatMap((s) => [s.title, s.category, s.businessName || s.ownerName || '']);
    return getSmartSearchSuggestions(searchQuery, pool, 4);
  }, [searchQuery, filteredServices.length, combinedServices]);

  // Filter Reels based on smart search (for "Réels")
  const filteredReels = useMemo(() => {
    const q = searchQuery.trim();
    if (!q) return reelsList;
    return reelsList
      .map((v) => ({
        v,
        score: computeSmartMatchScore(q, [
          v.title,
          v.description,
          v.sellerName,
          v.ownerUsername,
          v.ownerDisplayName,
          ...(v.hashtags || [])
        ])
      }))
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score)
      .map((entry) => entry.v);
  }, [reelsList, searchQuery]);

  // Filter Lives based on smart search (for "Live")
  const filteredActiveLives = useMemo(() => {
    const q = searchQuery.trim();
    if (!q) return activeLives;
    return activeLives
      .map((l) => ({
        l,
        score: computeSmartMatchScore(q, [l.title, l.description, l.sellerName, l.ownerUsername, l.ownerDisplayName])
      }))
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score)
      .map((entry) => entry.l);
  }, [activeLives, searchQuery]);

  const filteredPastLives = useMemo(() => {
    const q = searchQuery.trim();
    if (!q) return pastLives;
    return pastLives
      .map((l) => ({
        l,
        score: computeSmartMatchScore(q, [l.title, l.description, l.sellerName, l.ownerUsername, l.ownerDisplayName])
      }))
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score)
      .map((entry) => entry.l);
  }, [pastLives, searchQuery]);

  // Auto-start ONLY the first top video for 5s when entering Réels 2x2 grid; stop all when leaving
  useEffect(() => {
    if (homeSubTab !== 'reels') {
      stopAllGridPreviews();
      return;
    }
    if (!loadingMedia && filteredReels.length > 0) {
      triggerGridPreview(0);
    } else {
      stopAllGridPreviews();
    }
    return () => {
      stopAllGridPreviews();
    };
  }, [homeSubTab, loadingMedia, filteredReels.length, selectedReelHashtag]);

  // Keep DOM video elements strictly synchronized with activePreviewIndex
  useEffect(() => {
    Object.entries(previewVideoRefs.current).forEach(([keyStr, el]) => {
      if (!el) return;
      const idx = Number(keyStr);
      if (homeSubTab === 'reels' && activePreviewIndex === idx) {
        el.muted = true;
        el.play().catch(() => {});
      } else {
        try {
          el.pause();
        } catch {}
      }
    });
  }, [activePreviewIndex, homeSubTab]);

  return (
    <div className="flex-1 w-full max-w-md sm:max-w-2xl md:max-w-4xl lg:max-w-6xl xl:max-w-7xl mx-auto pb-28">
      {/* =========================================================================
          TOP NAVIGATION TABS: Pour Vous | Réels | Live | Amis
         ========================================================================= */}
      <div
        className={`px-4 pt-3 pb-2 flex items-center justify-between border-b ${
          isLightTheme ? 'border-slate-200' : 'border-zinc-900'
        }`}
      >
        <div className="flex items-center gap-5 sm:gap-6">
          {/* Tab 1: Pour Vous */}
          <button
            type="button"
            onClick={() => setHomeSubTab('for_you')}
            className={`text-base sm:text-lg font-black tracking-tight transition-all cursor-pointer relative pb-1 ${
              homeSubTab === 'for_you'
                ? isLightTheme
                  ? 'text-slate-950'
                  : 'text-white'
                : isLightTheme
                  ? 'text-slate-500 hover:text-slate-900'
                  : 'text-zinc-500 hover:text-zinc-300'
            }`}
          >
            <span>{t.forYou}</span>
            {homeSubTab === 'for_you' && (
              <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-blue-600 rounded-full" />
            )}
          </button>

          {/* Tab 2: Réels */}
          <button
            type="button"
            onClick={() => setHomeSubTab('reels')}
            className={`text-base sm:text-lg font-black tracking-tight transition-all cursor-pointer relative pb-1 flex items-center gap-1.5 ${
              homeSubTab === 'reels'
                ? isLightTheme
                  ? 'text-slate-950'
                  : 'text-white'
                : isLightTheme
                  ? 'text-slate-500 hover:text-slate-900'
                  : 'text-zinc-500 hover:text-zinc-300'
            }`}
          >
            <Video
              size={16}
              className={
                homeSubTab === 'reels'
                  ? isLightTheme
                    ? 'text-blue-600'
                    : 'text-blue-400'
                  : 'text-zinc-500'
              }
            />
            <span>Réels</span>
            {homeSubTab === 'reels' && (
              <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-blue-600 rounded-full" />
            )}
          </button>

          {/* Tab 3: Live */}
          <button
            type="button"
            onClick={() => setHomeSubTab('live')}
            className={`text-base sm:text-lg font-black tracking-tight transition-all cursor-pointer relative pb-1 flex items-center gap-1.5 ${
              homeSubTab === 'live'
                ? isLightTheme
                  ? 'text-slate-950'
                  : 'text-white'
                : isLightTheme
                  ? 'text-slate-500 hover:text-slate-900'
                  : 'text-zinc-500 hover:text-zinc-300'
            }`}
          >
            <Radio size={16} className={homeSubTab === 'live' ? 'text-rose-500 animate-pulse' : 'text-zinc-500'} />
            <span>Live</span>
            {homeSubTab === 'live' && (
              <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-rose-500 rounded-full" />
            )}
          </button>

          {/* Tab 4: Amis */}
          <button
            type="button"
            onClick={() => setHomeSubTab('friends')}
            className={`text-base sm:text-lg font-black tracking-tight transition-all cursor-pointer relative pb-1 flex items-center gap-1.5 ${
              homeSubTab === 'friends'
                ? isLightTheme
                  ? 'text-slate-950'
                  : 'text-white'
                : isLightTheme
                  ? 'text-slate-500 hover:text-slate-900'
                  : 'text-zinc-500 hover:text-zinc-300'
            }`}
          >
            <Users
              size={16}
              className={
                homeSubTab === 'friends'
                  ? isLightTheme
                    ? 'text-slate-950'
                    : 'text-white'
                  : 'text-zinc-500'
              }
            />
            <span>Amis</span>
            {homeSubTab === 'friends' && (
              <span
                className={`absolute bottom-0 left-0 right-0 h-0.5 rounded-full ${
                  isLightTheme ? 'bg-slate-950' : 'bg-white'
                }`}
              />
            )}
          </button>
        </div>

        {/* Live location badge */}
        <span
          className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border hidden sm:inline-block ${
            isLightTheme
              ? 'text-slate-700 bg-slate-100 border-slate-300'
              : 'text-zinc-400 bg-zinc-800/80 border-zinc-700/60'
          }`}
        >
          {resolveUserLocation(userProfile).region}
        </span>
      </div>

      {/* =========================================================================
          VIEW 1: POUR VOUS (Products & Services Catalog)
         ========================================================================= */}
      {homeSubTab === 'for_you' && (
        <div className="px-3.5 sm:px-4 pt-2.5 md:grid md:grid-cols-12 md:gap-6 items-start space-y-3 md:space-y-0">
          {/* LEFT COLUMN ON TABLET/PC: Categories + Sponsored Mirror Slider */}
          <div className="md:col-span-4 lg:col-span-3 md:sticky md:top-20 space-y-3">
            {/* Filter Chips Horizontal Carousel on Phone / Vertical Sidebar on Tablet-PC */}
            <div className="py-1 md:p-3 md:rounded-2xl md:border md:border-zinc-800/80 md:bg-zinc-900/40 overflow-x-auto md:overflow-visible no-scrollbar flex md:flex-col items-center md:items-stretch gap-1.5 sm:gap-2">
              {CATEGORIES.map((chip) => {
                const isSelected = selectedCategory === chip.id;
                const ChipIcon = chip.icon;
                return (
                  <button
                    key={chip.id}
                    onClick={() => setSelectedCategory(chip.id)}
                    className={`shrink-0 px-3.5 py-1.5 md:py-2 rounded-full md:rounded-xl text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5 md:w-full ${
                      isSelected
                        ? 'bg-blue-600 text-white shadow-md shadow-blue-600/30 ring-1 ring-blue-400'
                        : isLightTheme
                          ? 'bg-slate-100 text-slate-800 hover:text-slate-950 border border-slate-200 hover:border-slate-300'
                          : 'bg-zinc-900/90 text-zinc-400 hover:text-zinc-200 border border-zinc-800 hover:border-zinc-700'
                    }`}
                  >
                    {ChipIcon && (
                      <ChipIcon
                        size={12}
                        className={isSelected ? 'text-white' : isLightTheme ? 'text-blue-600' : 'text-blue-400'}
                      />
                    )}
                    <span>{chip.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Sponsored Mirror-Effect Slider directly below Filters */}
            {sponsoredSlides.length > 0 && (() => {
              const activeSlide = sponsoredSlides[sponsoredIndex % sponsoredSlides.length] || sponsoredSlides[0];
              return (
                <div className="pt-1 pb-2 md:pb-0">
                <div
                  onTouchStart={(e) => {
                    sponsorTouchStartX.current = e.touches[0].clientX;
                  }}
                  onTouchEnd={(e) => {
                    const diff = e.changedTouches[0].clientX - sponsorTouchStartX.current;
                    if (sponsoredSlides.length <= 1) return;
                    if (diff < -35) {
                      setSponsoredIndex((prev) => (prev + 1) % sponsoredSlides.length);
                      setSponsorTick((t) => t + 1);
                    } else if (diff > 35) {
                      setSponsoredIndex((prev) => (prev - 1 + sponsoredSlides.length) % sponsoredSlides.length);
                      setSponsorTick((t) => t + 1);
                    }
                  }}
                  onClick={() => {
                    if (activeSlide.kind === 'account') {
                      onOpenUserProfile?.(activeSlide.ownerId, 'products');
                    } else if (activeSlide.serviceId) {
                      onSelectService(activeSlide.serviceId);
                    }
                  }}
                  className="audis-media-overlay relative w-full h-36 sm:h-44 rounded-2xl overflow-hidden border border-white/15 bg-zinc-900 shadow-[0_14px_34px_rgba(0,0,0,0.55)] cursor-pointer group select-none"
                >
                  {/* Main Banner Background */}
                  <img
                    src={activeSlide.bannerUrl}
                    alt={activeSlide.title}
                    className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-500"
                  />

                  {/* Subtle Mirror-Reflection Sheen & Contrast Scrim */}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/35 to-black/20 pointer-events-none" />
                  <div
                    className="absolute inset-0 pointer-events-none opacity-45"
                    style={{
                      background:
                        'linear-gradient(125deg, rgba(255,255,255,0.22) 0%, rgba(255,255,255,0.03) 28%, transparent 55%, rgba(255,255,255,0.08) 100%)'
                    }}
                  />

                  {/* Top-left Sponsorisé Tag */}
                  <div className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-full bg-black/65 backdrop-blur-md border border-white/15 text-[10px] font-bold tracking-wide text-amber-300 flex items-center gap-1 shadow">
                    <Sparkles size={10} className="text-amber-400" />
                    <span>Sponsorisé</span>
                  </div>

                  {/* Top-right Dots Indicator */}
                  {sponsoredSlides.length > 1 && (
                    <div className="absolute top-3 right-3 flex items-center gap-1">
                      {sponsoredSlides.slice(0, 8).map((sl, i) => (
                        <button
                          key={sl.id}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSponsoredIndex(i);
                            setSponsorTick((t) => t + 1);
                          }}
                          aria-label={`Annonce sponsorisée ${i + 1}`}
                          className={`h-1.5 rounded-full transition-all cursor-pointer ${
                            i === sponsoredIndex % sponsoredSlides.length
                              ? 'w-4 bg-white shadow'
                              : 'w-1.5 bg-white/40 hover:bg-white/70'
                          }`}
                        />
                      ))}
                    </div>
                  )}

                  {/* Bottom Mirror Glass Dock: Circular Photo + Shop Name + Classic Pro ShieldCheck + Offer */}
                  <div className="absolute bottom-0 left-0 right-0 p-3 backdrop-blur-md bg-white/[0.08] border-t border-white/15 flex items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {activeSlide.ownerPhoto ? (
                        <img
                          src={activeSlide.ownerPhoto}
                          alt={activeSlide.ownerName}
                          referrerPolicy="no-referrer"
                          className="w-9 h-9 rounded-full object-cover border border-white/40 shadow shrink-0 bg-zinc-800"
                        />
                      ) : (
                        <div className="w-9 h-9 rounded-full bg-zinc-800 border border-white/30 flex items-center justify-center text-xs font-black text-white shrink-0">
                          {activeSlide.ownerName.charAt(0).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="flex items-center gap-1 min-w-0">
                          <span className="text-xs font-extrabold text-white truncate drop-shadow">
                            {activeSlide.ownerName}
                          </span>
                          {activeSlide.isPro && (
                            <span title="Membre Pro Vérifié" className="text-blue-400 shrink-0 inline-flex items-center">
                              <ShieldCheck size={13} strokeWidth={2.6} />
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] font-semibold text-zinc-200 truncate">
                          {activeSlide.kind === 'product' ? activeSlide.title : activeSlide.subtitle}
                        </p>
                      </div>
                    </div>

                    <span className="shrink-0 px-2.5 py-1 rounded-full bg-white/90 text-black text-[10px] font-black flex items-center gap-0.5 shadow">
                      <span>{activeSlide.kind === 'account' ? 'Boutique' : 'Voir'}</span>
                      <ChevronRight size={11} />
                    </span>
                  </div>
                </div>
              </div>
            );
          })()}
          </div>

          {/* RIGHT COLUMN ON TABLET/PC: Active Search Indicator + Catalog Grid */}
          <div className="md:col-span-8 lg:col-span-9 space-y-3">
            {/* Active Search Indicator */}
            {searchQuery && (
              <div className="py-1 flex items-center justify-between text-xs text-zinc-400">
                <span>Résultats pour &ldquo;<strong className="text-white">{searchQuery}</strong>&rdquo;</span>
                <span className="text-blue-400 font-semibold">{filteredServices.length} trouvés</span>
              </div>
            )}

            {/* Grid of Services/Products (Infinite scroll below slider) */}
            <div className="pt-1">
              {loadingServices ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
                {[1, 2, 3, 4, 5, 6].map((n) => (
                  <div
                    key={n}
                    className="h-64 rounded-2xl bg-zinc-900/60 border border-zinc-800/80 animate-pulse flex flex-col p-2.5"
                  >
                    <div className="aspect-[4/3] w-full rounded-xl bg-zinc-800/70" />
                    <div className="mt-3 h-3 w-4/5 rounded bg-zinc-800/70" />
                    <div className="mt-1.5 h-3 w-1/2 rounded bg-zinc-800/70" />
                    <div className="mt-auto h-4 w-1/3 rounded bg-zinc-800/70" />
                  </div>
                ))}
              </div>
            ) : visibleCatalogServices.length > 0 ? (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
                  {visibleCatalogServices.map((service) => (
                    <ServiceCard
                      key={service.id}
                      service={service}
                      isFavorite={favoriteServiceIds.has(service.id)}
                      onToggleFavorite={handleToggleFavorite}
                      onClick={() => onSelectService(service.id)}
                    />
                  ))}
                </div>
                {visibleCatalogCount < filteredServices.length && (
                  <div ref={catalogSentinelRef} className="h-12 flex items-center justify-center text-[11px] text-zinc-500">
                    Chargement de plus d&apos;offres...
                  </div>
                )}
              </>
            ) : (catalogOfflineError || !isOnline) && visibleCatalogServices.length === 0 ? (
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
                  onClick={async () => {
                    const ok = await recheck();
                    if (ok) {
                      setCatalogOfflineError(false);
                      setReloadNonce((n) => n + 1);
                    }
                  }}
                  className="px-5 py-2.5 rounded-2xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs shadow-lg cursor-pointer inline-flex items-center gap-2"
                >
                  <RefreshCw size={14} />
                  <span>Réessayer</span>
                </button>
              </div>
            ) : (
              <div className="py-16 px-4 text-center space-y-3">
                <div className="w-16 h-16 mx-auto rounded-3xl bg-zinc-900 border border-zinc-800 flex items-center justify-center text-zinc-500 shadow-inner">
                  <Filter size={24} />
                </div>
                <h3 className="text-sm font-bold text-zinc-200">Aucun résultat exact trouvé</h3>
                <p className="text-xs text-zinc-400 max-w-xs mx-auto">
                  Modifiez votre recherche ou explorez une autre catégorie.
                </p>
                {searchSuggestions.length > 0 && onSearchChange && (
                  <div className="pt-2 space-y-1.5">
                    <span className="text-[11px] text-zinc-400 block">Suggestions proches :</span>
                    <div className="flex flex-wrap items-center justify-center gap-1.5">
                      {searchSuggestions.map((sug) => (
                        <button
                          key={sug}
                          type="button"
                          onClick={() => onSearchChange(sug)}
                          className="px-3 py-1 rounded-full bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs text-blue-400 font-semibold cursor-pointer"
                        >
                          {sug}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          VIEW 2: RÉELS (2x2 Video Grid with Muted Autoplay Video Previews)
         ========================================================================= */}
      {homeSubTab === 'reels' && (
        <div className="px-3.5 sm:px-4 pt-3 md:grid md:grid-cols-12 md:gap-6 items-start space-y-4 md:space-y-0">
          {/* LEFT COLUMN ON TABLET/PC: Hashtags + Quick Player CTA */}
          <div className="md:col-span-4 lg:col-span-3 md:sticky md:top-20 space-y-3">
            {/* Trending Hashtags Carousel (Videos / Réels ONLY - Never products or lives) */}
            {(trendingHashtags.length > 0 || selectedReelHashtag) && (
              <div className="overflow-x-auto md:overflow-visible no-scrollbar flex md:flex-wrap items-center gap-1.5 md:p-3 md:rounded-2xl md:border md:border-zinc-800/80 md:bg-zinc-900/40">
                <button
                  type="button"
                  onClick={() => setSelectedReelHashtag('')}
                  className={`shrink-0 px-3 py-1 rounded-full text-xs font-bold transition-all cursor-pointer ${
                    !selectedReelHashtag
                      ? 'bg-blue-600 text-white shadow'
                      : 'bg-zinc-900 text-zinc-400 hover:text-white border border-zinc-800'
                  }`}
                >
                  Tout
                </button>
                {trendingHashtags.map((item) => {
                  const cleanTag = item.hashtag.replace(/^#/, '');
                  const active = selectedReelHashtag.toLowerCase() === cleanTag.toLowerCase();
                  return (
                    <button
                      key={item.hashtag}
                      type="button"
                      onClick={() => setSelectedReelHashtag(active ? '' : cleanTag)}
                      className={`shrink-0 px-3 py-1 rounded-full text-xs font-bold transition-all cursor-pointer ${
                        active
                          ? 'bg-blue-600 text-white shadow'
                          : 'bg-zinc-900 text-blue-300 hover:text-white border border-zinc-800'
                      }`}
                    >
                      #{cleanTag}
                    </button>
                  );
                })}
              </div>
            )}

            <div className="hidden md:block p-4 rounded-2xl border border-zinc-800/80 bg-zinc-900/40 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-black text-white">
                <Play size={14} className="text-blue-400" />
                <span>Mode Réels TikTok</span>
              </div>
              <p className="text-[11px] text-zinc-400 leading-relaxed">
                Ouvrez le lecteur vertical plein écran ou cliquez directement sur une vidéo à droite.
              </p>
              <button
                type="button"
                onClick={() => onOpenVideoFeed && onOpenVideoFeed(0)}
                className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold cursor-pointer transition-colors"
                style={{ color: '#ffffff' }}
              >
                Lancer le lecteur vidéo
              </button>
            </div>
          </div>

          {/* RIGHT COLUMN ON TABLET/PC: Reels Grid */}
          <div className="md:col-span-8 lg:col-span-9 space-y-3">
            {/* Active Search Indicator for Reels */}
            {searchQuery && (
              <div className="py-1 flex items-center justify-between text-xs text-zinc-400">
                <span>Vidéos pour &ldquo;<strong className="text-white">{searchQuery}</strong>&rdquo;</span>
                <span className="text-blue-400 font-semibold">{filteredReels.length} vidéos</span>
              </div>
            )}

            {/* 2x2 Grid (2 per row on mobile, 3-4 on larger screens) */}
            {loadingMedia ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="aspect-[9/16] rounded-2xl bg-zinc-900/60 border border-zinc-800 animate-pulse" />
                ))}
              </div>
            ) : filteredReels.length > 0 ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
              {filteredReels.map((vid, idx) => {
                const ownerHandle = vid.ownerUsername || vid.ownerDisplayName || vid.sellerBusinessName || vid.sellerName;
                const isPreviewActive = activePreviewIndex === idx;
                return (
                <div
                  key={vid.id}
                  onTouchStart={() => triggerGridPreview(idx)}
                  onPointerDown={() => triggerGridPreview(idx)}
                  onMouseEnter={() => triggerGridPreview(idx)}
                  onClick={() => {
                    stopAllGridPreviews();
                    if (onOpenVideoFeed) onOpenVideoFeed(idx, vid);
                  }}
                  className={`audis-media-overlay group relative aspect-[9/16] rounded-2xl overflow-hidden bg-zinc-900 border shadow-lg cursor-pointer transition-all hover:scale-[1.01] ${
                    isPreviewActive ? 'border-blue-500/80 ring-1 ring-blue-500/40' : 'border-zinc-800/80 hover:border-blue-500/60'
                  }`}
                >
                  {/* Only activePreviewIndex moves for 5s; all others stay fixed static thumbnails */}
                  <video
                    ref={(el) => {
                      previewVideoRefs.current[idx] = el;
                    }}
                    src={vid.url || getWorkerMediaUrl(vid.r2Key || vid.videoKey || vid.videoUrl, currentUser?.uid)}
                    poster={vid.thumbnailUrl || undefined}
                    loop
                    muted
                    playsInline
                    preload="metadata"
                    className={`w-full h-full object-cover transition-transform duration-300 ${
                      isPreviewActive ? 'scale-[1.02]' : ''
                    }`}
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent" />

                  {/* Play icon overlay */}
                  <div className="absolute top-2.5 right-2.5 w-7 h-7 rounded-full bg-black/40 backdrop-blur-md flex items-center justify-center text-white/90">
                    <Play size={12} className="translate-x-0.5 fill-white" />
                  </div>

                  {/* Likes badge */}
                  <div className="absolute top-2.5 left-2.5 flex items-center gap-1 px-2 py-0.5 rounded-full bg-black/40 backdrop-blur-md text-[10px] text-white font-bold">
                    <Heart size={10} className="text-rose-500 fill-rose-500" />
                    <span>{formatCount(vid.likeCount ?? vid.likes)}</span>
                  </div>

                  {/* Bottom details */}
                  <div className="absolute bottom-2.5 left-2.5 right-2.5 space-y-1 text-white">
                    {ownerHandle && (
                      <div className="flex items-center gap-1">
                        <span className="text-[11px] font-black truncate max-w-[120px]">
                          @{ownerHandle}
                        </span>
                        {(vid.isVerified || (vid as any).isPro || (vid as any).isPremium) && (
                          <ShieldCheck size={12} strokeWidth={2.6} className="text-blue-400 shrink-0" />
                        )}
                      </div>
                    )}
                    <p className="text-[11px] font-semibold text-zinc-200 line-clamp-2 leading-tight">
                      {vid.title}
                    </p>
                    {vid.hashtags && vid.hashtags.length > 0 && (
                      <span className="text-[10px] text-blue-300 font-bold truncate block">
                        {vid.hashtags.slice(0, 2).join(' ')}
                      </span>
                    )}
                  </div>
                </div>
              );
              })}
            </div>
          ) : mediaOfflineError || !isOnline ? (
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
                onClick={async () => {
                  const ok = await recheck();
                  if (ok) {
                    setMediaOfflineError(false);
                    setReloadNonce((n) => n + 1);
                  }
                }}
                className="px-5 py-2.5 rounded-2xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs shadow-lg cursor-pointer inline-flex items-center gap-2"
              >
                <RefreshCw size={14} />
                <span>Réessayer</span>
              </button>
            </div>
          ) : (
            <div className="py-16 text-center text-zinc-500 text-xs space-y-3">
              <div className="w-12 h-12 mx-auto rounded-2xl bg-zinc-900 border border-zinc-800 flex items-center justify-center text-zinc-400">
                <Video size={20} />
              </div>
              <p className="font-bold text-white text-sm">Aucune vidéo pour le moment</p>
              <p className="text-[11px] text-zinc-400 max-w-xs mx-auto">
                Soyez le premier vendeur à poster une vidéo commerciale.
              </p>
              <button
                type="button"
                onClick={onOpenPublish}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs shadow-md cursor-pointer"
              >
                + Publier la première vidéo
              </button>
            </div>
          )}
          </div>
        </div>
      )}

      {/* =========================================================================
          VIEW 3: LIVE (Live Shopping, Active Carousel & Past Replays)
         ========================================================================= */}
      {homeSubTab === 'live' && (
        <div className="px-3.5 sm:px-4 pt-3 md:grid md:grid-cols-12 md:gap-6 items-start space-y-6 md:space-y-0">
          {/* LEFT COLUMN ON TABLET/PC: Launch Live + Active Lives */}
          <div className="md:col-span-5 lg:col-span-4 md:sticky md:top-20 space-y-5">
          {/* "Lancer un Live" Banner */}
          <div className="p-4 rounded-3xl bg-gradient-to-r from-rose-900/40 via-red-900/30 to-zinc-900 border border-rose-500/40 shadow-xl flex items-center justify-between">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse" />
                <h3 className="text-sm font-black text-white uppercase tracking-wider">
                  Lancez votre Live Commerce
                </h3>
              </div>
              <p className="text-[11px] text-zinc-300 max-w-xs">
                Présentez vos produits ou formations en direct et vendez directement aux spectateurs.
              </p>
            </div>

            <div className="flex flex-col gap-2 shrink-0">
              <button
                type="button"
                onClick={onOpenLiveBroadcast}
                className="px-4 py-2.5 rounded-2xl bg-gradient-to-r from-rose-600 to-red-600 hover:from-rose-500 hover:to-red-500 text-white font-black text-xs shadow-lg flex items-center justify-center gap-1.5 cursor-pointer hover:scale-105 active:scale-95 transition-transform"
              >
                <Plus size={16} strokeWidth={3} />
                <span>Lancer un Live</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!currentUser) {
                    openAuthModal('Connectez-vous pour publier un ancien live');
                    return;
                  }
                  setArchiveError(null);
                  setShowArchiveLiveModal(true);
                }}
                className={`px-3.5 py-2 rounded-2xl border font-bold text-[11px] flex items-center justify-center gap-1.5 cursor-pointer ${
                  isLightTheme
                    ? 'bg-white hover:bg-slate-100 border-slate-300 text-slate-900'
                    : 'bg-zinc-900/90 hover:bg-zinc-800 border-white/15 text-zinc-100'
                }`}
              >
                <Upload size={13} />
                <span>Publier un Ancien Live</span>
              </button>
            </div>
          </div>

          {(mediaOfflineError || !isOnline) && filteredActiveLives.length === 0 && filteredPastLives.length === 0 && (
            <div
              className={`p-5 rounded-3xl border text-center space-y-3 ${
                isLightTheme ? 'bg-slate-50 border-slate-200' : 'bg-zinc-900/70 border-zinc-800'
              }`}
            >
              <div className="w-12 h-12 mx-auto rounded-2xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center text-rose-500">
                <WifiOff size={20} />
              </div>
              <p className={`text-xs font-bold max-w-xs mx-auto ${isLightTheme ? 'text-slate-800' : 'text-zinc-200'}`}>
                {OFFLINE_ERROR_MESSAGE}
              </p>
              <button
                type="button"
                onClick={async () => {
                  const ok = await recheck();
                  if (ok) {
                    setMediaOfflineError(false);
                    setReloadNonce((n) => n + 1);
                  }
                }}
                className="px-4 py-2 rounded-2xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs shadow cursor-pointer inline-flex items-center gap-2"
              >
                <RefreshCw size={13} />
                <span>Réessayer</span>
              </button>
            </div>
          )}

          {/* Active Lives Section (horizontal smooth scrolling) */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Radio size={16} className="text-rose-500 animate-pulse" />
                <h4 className="text-xs font-black uppercase text-white tracking-wider">
                  Lives en cours ({filteredActiveLives.length})
                </h4>
              </div>
            </div>

            {filteredActiveLives.length > 0 ? (
              <div className="flex md:grid md:grid-cols-1 lg:grid-cols-2 items-center gap-3 overflow-x-auto md:overflow-visible py-1 no-scrollbar">
                {filteredActiveLives.map((live) => (
                  <div
                    key={live.id}
                    onClick={() => onOpenLiveStream && onOpenLiveStream(live)}
                    className="audis-media-overlay relative w-64 md:w-full aspect-[9/14] rounded-2xl overflow-hidden bg-zinc-900 border-2 border-rose-500/80 shadow-2xl shrink-0 cursor-pointer group hover:scale-[1.02] transition-transform"
                  >
                    <img
                      src={(live as any).url || getWorkerMediaUrl(live.thumbnailUrl || (live as any).r2Key, currentUser?.uid) || 'https://images.unsplash.com/photo-1593642632823-8f785ba67e45?w=500'}
                      alt={live.title}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent" />

                    {/* Red LIVE Badge */}
                    <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-black uppercase tracking-wider animate-pulse">
                      <Radio size={11} />
                      <span>DIRECT</span>
                    </div>

                    {/* Spectateurs */}
                    <div className="absolute top-2.5 right-2.5 flex items-center gap-1 px-2 py-0.5 rounded-full bg-black/60 backdrop-blur-md text-white text-[10px] font-bold">
                      <Users size={11} className="text-blue-400" />
                      <span>{formatLiveCompactCount(live.viewerCount)}</span>
                    </div>

                    {/* Bottom Details */}
                    <div className="absolute bottom-2.5 left-2.5 right-2.5 space-y-1 text-white">
                      <div className="flex items-center gap-1.5">
                        {live.sellerPhoto ? (
                          <img src={getWorkerMediaUrl(live.sellerPhoto, currentUser?.uid) || live.sellerPhoto} alt="" className="w-5 h-5 rounded-full object-cover border border-white" />
                        ) : (
                          <div className="w-5 h-5 rounded-full bg-rose-600 text-white text-[9px] font-bold flex items-center justify-center border border-white">
                            {(live.ownerDisplayName || live.ownerUsername || live.sellerName || 'A').charAt(0).toUpperCase()}
                          </div>
                        )}
                        {(live.ownerDisplayName || live.ownerUsername || live.sellerName) && (
                          <div className="flex items-center gap-1 min-w-0">
                            <span className="text-[11px] font-black truncate">
                              {live.ownerDisplayName || live.ownerUsername || live.sellerName}
                            </span>
                            {(live.isVerified || (live as any).isPro || (live as any).isPremium) && (
                              <ShieldCheck size={12} strokeWidth={2.6} className="text-blue-400 shrink-0" />
                            )}
                          </div>
                        )}
                      </div>
                      <p className="text-[11px] font-bold line-clamp-2 leading-tight">
                        {live.title}
                      </p>
                      {live.linkedProduct && (
                        <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/30 text-amber-300 text-[10px] font-bold border border-amber-400/30">
                          <ShoppingBag size={10} />
                          <span>{live.linkedProduct.price}$ direct</span>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="py-8 text-center text-zinc-500 text-xs">
                Aucun live en cours pour le moment.
              </div>
            )}
          </div>
          </div>

          {/* RIGHT COLUMN ON TABLET/PC: Lives Replay */}
          <div className="md:col-span-7 lg:col-span-8 space-y-3 pt-2 md:pt-0">
            <h4 className="text-xs font-black uppercase text-white tracking-wider flex items-center gap-2">
              <span>Lives Replay (Diffusions passées)</span>
              <span className="text-[10px] font-normal text-zinc-400">({filteredPastLives.length})</span>
            </h4>

            {filteredPastLives.length > 0 ? (
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
                {filteredPastLives.map((replay) => (
                  <div
                    key={replay.id}
                    onClick={() => onOpenLiveStream && onOpenLiveStream(replay)}
                    className="flex gap-3 p-2.5 rounded-2xl bg-zinc-900/70 hover:bg-zinc-800/80 border border-zinc-800 transition-colors cursor-pointer group"
                  >
                    {/* Thumbnail */}
                    <div className="audis-media-overlay relative w-36 aspect-[16/9] rounded-xl overflow-hidden bg-black shrink-0">
                      <img
                        src={(replay as any).url || getWorkerMediaUrl(replay.thumbnailUrl || (replay as any).r2Key, currentUser?.uid) || 'https://images.unsplash.com/photo-1490481651871-ab68de25d43d?w=300'}
                        alt={replay.title}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                      />
                      <div className="absolute inset-0 bg-black/20 flex items-center justify-center">
                        <div className="w-7 h-7 rounded-full bg-black/60 flex items-center justify-center text-white">
                          <Play size={12} className="translate-x-0.5 fill-white" />
                        </div>
                      </div>
                      <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.2 rounded bg-black/80 text-[9px] font-mono font-bold text-white">
                        REPLAY
                      </span>
                    </div>

                    {/* Info */}
                    <div className="flex-1 min-w-0 space-y-1">
                      <h5 className="text-xs font-bold text-white line-clamp-2 leading-snug group-hover:text-blue-400 transition-colors">
                        {replay.title}
                      </h5>
                      <div className="flex items-center gap-1.5 text-[11px] text-zinc-400">
                        <span className="truncate">{replay.sellerName}</span>
                        {replay.isVerified && <ShieldCheck size={12} className="text-blue-400" />}
                      </div>
                      <div className="flex items-center gap-2 text-[10px] text-zinc-500">
                        <span>{formatLiveCompactCount(replay.viewerCount)} vues</span>
                        <span>&bull;</span>
                        <span>
                          {replay.createdAt?.toDate
                            ? replay.createdAt.toDate().toLocaleDateString('fr-FR')
                            : typeof replay.createdAt === 'string' && replay.createdAt
                              ? new Date(replay.createdAt).toLocaleDateString('fr-FR')
                              : 'Récent'}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="py-6 text-center text-zinc-500 text-xs">
                Aucune rediffusion enregistrée pour le moment.
              </div>
            )}
          </div>
        </div>
      )}

      {/* =========================================================================
          VIEW 4: AMIS (Espace Amis Unifié)
         ========================================================================= */}
      {homeSubTab === 'friends' && (
        <FriendsView
          externalSearchQuery={searchQuery}
          shuffleSeed={lottoSeed}
          onOpenUserProfile={(uid) => {
            if (onOpenUserProfile) onOpenUserProfile(uid);
          }}
        />
      )}

      {/* Modal: Publier un Ancien Live */}
      {showArchiveLiveModal && (
        <div
          onClick={() => !archivePublishing && setShowArchiveLiveModal(false)}
          className="fixed inset-0 z-[90] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl bg-zinc-950 border border-zinc-800 p-5 space-y-4 text-white shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black">Publier un Ancien Live</h3>
              <button
                type="button"
                disabled={archivePublishing}
                onClick={() => setShowArchiveLiveModal(false)}
                className="p-1.5 rounded-full bg-zinc-900 text-zinc-400 hover:text-white cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="text-[11px] font-bold text-zinc-300 block mb-1">Titre du replay *</label>
                <input
                  type="text"
                  value={archiveLiveTitle}
                  onChange={(e) => setArchiveLiveTitle(e.target.value)}
                  placeholder="Ex: Présentation collection & promo"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-white focus:outline-none focus:border-rose-500"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-zinc-300 block mb-1">Vidéo du live (.mp4) *</label>
                <label className="w-full py-4 px-3 rounded-2xl border border-dashed border-zinc-700 bg-zinc-900/60 hover:bg-zinc-900 flex flex-col items-center justify-center gap-1 cursor-pointer text-center">
                  <Upload size={18} className="text-rose-400" />
                  <span className="text-xs font-bold text-zinc-200 truncate max-w-full">
                    {archiveVideoFile ? archiveVideoFile.name : 'Sélectionner la vidéo depuis votre appareil'}
                  </span>
                  <input
                    type="file"
                    accept="video/*"
                    onChange={(e) => setArchiveVideoFile(e.target.files?.[0] || null)}
                    className="hidden"
                  />
                </label>
              </div>

              <div>
                <label className="text-[11px] font-bold text-zinc-300 block mb-1">Miniature (optionnel)</label>
                <label className="w-full py-3 px-3 rounded-2xl border border-dashed border-zinc-700 bg-zinc-900/60 hover:bg-zinc-900 flex items-center justify-center gap-2 cursor-pointer">
                  <ImagePlus size={16} className="text-zinc-400" />
                  <span className="text-xs font-bold text-zinc-300 truncate">
                    {archiveThumbFile ? archiveThumbFile.name : 'Choisir une image de couverture'}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => setArchiveThumbFile(e.target.files?.[0] || null)}
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            {archiveError && (
              <p className="text-xs text-rose-400 font-semibold">{archiveError}</p>
            )}

            <button
              type="button"
              disabled={archivePublishing}
              onClick={async () => {
                if (!currentUser) return;
                if (!archiveLiveTitle.trim()) {
                  setArchiveError('Veuillez saisir un titre.');
                  return;
                }
                if (!archiveVideoFile) {
                  setArchiveError('Veuillez choisir une vidéo à publier.');
                  return;
                }
                setArchivePublishing(true);
                setArchiveError(null);
                try {
                  const created = await publishArchivedLiveReplay({
                    userId: currentUser.uid,
                    userProfile,
                    title: archiveLiveTitle.trim(),
                    videoFile: archiveVideoFile,
                    thumbnailFile: archiveThumbFile,
                  });
                  setPastLives((prev) => [created, ...prev]);
                  setArchiveLiveTitle('');
                  setArchiveVideoFile(null);
                  setArchiveThumbFile(null);
                  setShowArchiveLiveModal(false);
                } catch (err: any) {
                  setArchiveError(err?.message || 'Échec de la publication du replay.');
                } finally {
                  setArchivePublishing(false);
                }
              }}
              className="w-full py-3 rounded-2xl bg-gradient-to-r from-rose-600 to-red-600 hover:from-rose-500 hover:to-red-500 disabled:opacity-60 text-white font-black text-xs cursor-pointer"
            >
              {archivePublishing ? 'Publication en cours...' : 'Publier dans Lives Replay'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default HomeScreen;

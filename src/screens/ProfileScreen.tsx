import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { formatExactPrice } from '../utils/currency';
import {
  ShieldCheck,
  Sparkles,
  Award,
  Users,
  MapPin,
  GraduationCap,
  CheckCircle,
  Trash2,
  Plus,
  Settings,
  X,
  Zap,
  Camera,
  Gift,
  Copy,
  Check,
  MessageCircle,
  AlertCircle,
  Building2,
  Pencil,
  Wallet,
  ChevronRight,
  ChevronDown,
  ArrowLeft,
  Video,
  ShoppingBag,
  Radio,
  Eye,
  Heart,
  Flame,
  Play,
  Pause,
  Music2,
  Lock,
  UserPlus,
  Menu,
  LogOut,
  Loader2,
  Info,
  Phone,
  Mail,
  Star,
  UserCheck,
  PenLine,
  Store,
  WifiOff,
  RefreshCw
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import {
  useNetworkStatus,
  checkRealInternetConnection,
  OFFLINE_ERROR_MESSAGE
} from '../utils/network';
import {
  db,
  collection,
  query,
  where,
  onSnapshot,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  setDoc,
  addDoc,
  updateDoc,
  updateProfile,
  deleteField,
  serverTimestamp,
  handleFirestoreError,
  OperationType
} from '../firebase/firebase';
import {
  ServiceItem,
  ReferralItem,
  UserProfile,
  SubscriptionRecord,
  ArtistMusicItem,
  ReviewItem
} from '../types';
import {
  isReferredBadgeActive,
  ensureUserReferralCode,
  applyReferralCodeForExistingUser,
  isServiceBoosted
} from '../utils/referral';
import { computeEffectiveServicePricing } from '../services/ambassadorService';
import {
  uploadMediaToWorker,
  compressImageFile,
  getWorkerMediaUrl,
  resolveOwnerIdentity,
  resolveUserLocation
} from '../services/r2StorageService';
import {
  getMyMedia,
  deleteWorkerMedia,
  boostMedia,
  getBoostStatus,
  WorkerMyMediaItem,
  BoostStatusResponse
} from '../services/workerService';
import { SubscriptionModalContext } from '../components/SubscriptionModal';
import {
  subscribeToUserSubscription,
  checkAndExpireUserBoosts,
  hasActiveAccountBoost,
  hasActiveLivePro,
  hasFreeProBonusBoost,
  applyFreeProBonusBoost
} from '../services/subscriptionService';
import AmbassadorHubModal from './AmbassadorHubModal';
import ProfileLinksDisplay from '../components/ProfileLinksDisplay';
import {
  buildShareableInviteUrl,
  hydrateReferralsWithUserProfiles,
  isProfessionalAccount,
  resolveAmbassadorBadgeLabel,
  trackFilleulAmbassadorActivity
} from '../services/ambassadorService';
import {
  subscribeToFollowCounts,
  subscribeToFollowLists,
  subscribeToBlockedIds
} from '../services/friendsService';
import FollowListModal from '../components/friends/FollowListModal';
import AddFriendsModal from '../components/friends/AddFriendsModal';
import {
  subscribeUserMusics,
  deleteArtistMusic,
  formatMusicDuration
} from '../services/musicService';
import { formatCount } from '../services/videoService';
import { PRO_BUSINESS_CATEGORIES } from '../data/universities';
import { normalizeSearchText } from '../utils/smartSearch';

type ContentFilterTab = 'all' | 'videos' | 'musics' | 'products' | 'lives';

interface ProfileScreenProps {
  targetUserId?: string;
  initialMediaTab?: ContentFilterTab;
  onBack?: () => void;
  onGoToSettings: () => void;
  onSelectService: (serviceId: string) => void;
  onOpenPublish: () => void;
  onEditService?: (service: ServiceItem) => void;
  onOpenFinance?: () => void;
  onOpenProCheckout?: () => void;
  onOpenAdminJoka?: () => void;
  onOpenUploadPreuvePro?: (type?: 'activation_3mois' | 'renouvellement_mensuel') => void;
  onOpenSubscription?: (ctx?: SubscriptionModalContext) => void;
  onOpenUserProfile?: (userId: string) => void;
  onOpenChat?: (chatId: string) => void;
  onOpenVideoFeed?: (videoIndex?: number) => void;
}

type UnifiedFeedItem =
  | {
      feedType: 'video';
      uid: string;
      sortTime: number;
      video: WorkerMyMediaItem;
    }
  | {
      feedType: 'music';
      uid: string;
      sortTime: number;
      music: ArtistMusicItem;
    }
  | {
      feedType: 'worker_product';
      uid: string;
      sortTime: number;
      media: WorkerMyMediaItem;
    }
  | {
      feedType: 'service_product';
      uid: string;
      sortTime: number;
      service: ServiceItem;
    }
  | {
      feedType: 'live';
      uid: string;
      sortTime: number;
      media: WorkerMyMediaItem;
    };

function parseTimestampMs(raw: any): number {
  if (!raw) return 0;
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return raw < 1e12 ? raw * 1000 : raw;
  }
  if (typeof raw?.toMillis === 'function') {
    try {
      return raw.toMillis();
    } catch {
      return 0;
    }
  }
  if (typeof raw?.seconds === 'number') {
    return raw.seconds * 1000;
  }
  if (typeof raw === 'string') {
    const parsed = Date.parse(raw);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

function formatStatNumber(value: number): string {
  const safe = Math.max(0, Number(value) || 0);
  if (safe < 10000) {
    return safe.toLocaleString('fr-FR');
  }
  return formatCount(safe).toUpperCase();
}

const PAGE_BATCH_SIZE = 15;

export const ProfileScreen: React.FC<ProfileScreenProps> = ({
  targetUserId,
  initialMediaTab = 'all',
  onBack,
  onGoToSettings,
  onSelectService,
  onOpenPublish,
  onEditService,
  onOpenFinance,
  onOpenProCheckout,
  onOpenAdminJoka,
  onOpenUploadPreuvePro,
  onOpenSubscription,
  onOpenUserProfile,
  onOpenChat
}) => {
  const { currentUser, userProfile, openAuthModal, logOut, updateProfileInfo, toggleFollowUser } = useAuth();
  const { isLightTheme, resolvedBgHex, resolvedBgRgb } = useTheme();
  const { isOnline, recheck } = useNetworkStatus();

  const viewedUid = targetUserId || currentUser?.uid || '';
  const isPublicView = Boolean(targetUserId && targetUserId !== currentUser?.uid);
  const isOwnProfile = Boolean(!isPublicView && currentUser);

  const themeSurfaceHex = resolvedBgHex;
  const themeCloudRgb = resolvedBgRgb;

  // Owner Firestore services (integrated cleanly into Produits / Tout — never as "Mes Annonces sur le campus")
  const [myServices, setMyServices] = useState<ServiceItem[]>([]);
  const [loadingServices, setLoadingServices] = useState(true);
  const [serviceToDelete, setServiceToDelete] = useState<ServiceItem | null>(null);
  const [deletingService, setDeletingService] = useState(false);

  // Referral state
  const [referrals, setReferrals] = useState<ReferralItem[]>([]);
  const [loadingReferrals, setLoadingReferrals] = useState<boolean>(true);
  const [copiedCode, setCopiedCode] = useState<boolean>(false);
  const [copiedId, setCopiedId] = useState<boolean>(false);
  const [copiedLink, setCopiedLink] = useState<boolean>(false);

  // Late claim referral state
  const [lateReferralCode, setLateReferralCode] = useState('');
  const [claiming, setClaiming] = useState(false);
  const [claimError, setClaimError] = useState<string | null>(null);
  const [claimSuccess, setClaimSuccess] = useState<string | null>(null);

  // Collapsible pouches — ALL collapsed by default
  const [isReferralOpen, setIsReferralOpen] = useState(false);
  const [isInfosOpen, setIsInfosOpen] = useState(false);
  const [isReviewsOpen, setIsReviewsOpen] = useState(false);
  const [isBioExpanded, setIsBioExpanded] = useState(false);

  // Public viewed user state + visitor interactions
  const [viewedUserDoc, setViewedUserDoc] = useState<UserProfile | null>(null);
  const [loadingViewedProfile, setLoadingViewedProfile] = useState<boolean>(Boolean(targetUserId));
  const [isFollowingViewed, setIsFollowingViewed] = useState<boolean>(false);
  const [isBlockedPair, setIsBlockedPair] = useState<boolean>(false);
  const [contactingUser, setContactingUser] = useState<boolean>(false);

  // Stars & Reviews state (both Public & Private read-only)
  const [reviews, setReviews] = useState<ReviewItem[]>([]);
  const [reviewsLoaded, setReviewsLoaded] = useState<boolean>(false);
  const [reviewFilter, setReviewFilter] = useState<'all' | 'seller' | 'services'>('all');
  const [userRating, setUserRating] = useState<number>(0);
  const [commentText, setCommentText] = useState<string>('');
  const [submittingReview, setSubmittingReview] = useState<boolean>(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [reviewSuccessMessage, setReviewSuccessMessage] = useState<string | null>(null);
  const reviewsPouchRef = useRef<HTMLDivElement | null>(null);
  const contentsSectionRef = useRef<HTMLDivElement | null>(null);

  // Floating cover actions modals
  const [isAddFriendsOpen, setIsAddFriendsOpen] = useState(false);
  const [isMenuDrawerOpen, setIsMenuDrawerOpen] = useState(false);
  const [isEditProfileOpen, setIsEditProfileOpen] = useState(false);

  // Inline Edit Profile modal fields
  const [editDisplayName, setEditDisplayName] = useState('');
  const [editUsername, setEditUsername] = useState('');
  const [editBio, setEditBio] = useState('');
  const [editCity, setEditCity] = useState('');
  const [editUniversity, setEditUniversity] = useState('');
  const [editFaculty, setEditFaculty] = useState('');
  const [editBusinessName, setEditBusinessName] = useState('');
  const [editBusinessCategory, setEditBusinessCategory] = useState('');
  const [editMoneyNumber, setEditMoneyNumber] = useState('');
  const [savingEditProfile, setSavingEditProfile] = useState(false);
  const [editProfileSavedToast, setEditProfileSavedToast] = useState(false);

  // Profile image upload state
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const coverInputRef = useRef<HTMLInputElement>(null);

  // Owner Worker Media & PRO Boost State
  const [ownerMediaTab, setOwnerMediaTab] = useState<ContentFilterTab>(initialMediaTab);
  const [myVideos, setMyVideos] = useState<WorkerMyMediaItem[]>([]);
  const [myProductsMedia, setMyProductsMedia] = useState<WorkerMyMediaItem[]>([]);
  const [myLivesMedia, setMyLivesMedia] = useState<WorkerMyMediaItem[]>([]);
  const [myMusics, setMyMusics] = useState<ArtistMusicItem[]>([]);
  const [playingMusicId, setPlayingMusicId] = useState<string | null>(null);
  const profileAudioRef = useRef<HTMLAudioElement | null>(null);
  const [loadingOwnerMedia, setLoadingOwnerMedia] = useState(false);
  const [mediaOfflineError, setMediaOfflineError] = useState(false);
  const [profileOfflineError, setProfileOfflineError] = useState(false);
  const [boostStatus, setBoostStatus] = useState<BoostStatusResponse>({
    boosted: false,
    single: false,
    all: false,
    boosts: []
  });
  const [boostingId, setBoostingId] = useState<string | null>(null);
  const [deletingMediaId, setDeletingMediaId] = useState<string | null>(null);
  const [boostFeedback, setBoostFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [playingMediaItem, setPlayingMediaItem] = useState<WorkerMyMediaItem | null>(null);
  const [userSubscription, setUserSubscription] = useState<SubscriptionRecord | null>(null);
  const [showAmbassadorHub, setShowAmbassadorHub] = useState<boolean>(false);
  const [followCounts, setFollowCounts] = useState({ followersCount: 0, followingCount: 0 });
  const [followModalTab, setFollowModalTab] = useState<'followers' | 'following' | null>(null);

  // Infinite scroll pagination
  const [visibleCount, setVisibleCount] = useState<number>(PAGE_BATCH_SIZE);
  const [loadingMoreItems, setLoadingMoreItems] = useState(false);
  const loadMoreSentinelRef = useRef<HTMLDivElement | null>(null);

  // Reset tab & view state when switching viewed user or initialMediaTab
  useEffect(() => {
    setOwnerMediaTab(initialMediaTab || 'all');
    setIsReviewsOpen(false);
    setIsInfosOpen(false);
    setIsReferralOpen(false);
    setReviewsLoaded(false);
    setReviewFilter('all');
    setUserRating(0);
    setCommentText('');
    setReviewError(null);
    setReviewSuccessMessage(null);
    setVisibleCount(PAGE_BATCH_SIZE);
  }, [viewedUid, initialMediaTab]);

  // Live viewed user profile document (for public profiles and synced rating/reviewCount)
  useEffect(() => {
    if (!viewedUid) {
      setViewedUserDoc(null);
      setLoadingViewedProfile(false);
      return;
    }
    if (!isPublicView && userProfile) {
      setViewedUserDoc(userProfile);
      setLoadingViewedProfile(false);
      return;
    }
    setLoadingViewedProfile(true);
    setProfileOfflineError(false);
    checkRealInternetConnection(3000).then((online) => {
      if (!online) setProfileOfflineError(true);
    });
    const unsub = onSnapshot(
      doc(db, 'users', viewedUid),
      (snap) => {
        setProfileOfflineError(false);
        if (snap.exists()) {
          setViewedUserDoc({ uid: snap.id, ...snap.data() } as UserProfile);
        } else {
          setViewedUserDoc(null);
        }
        setLoadingViewedProfile(false);
      },
      async (err) => {
        const online = await checkRealInternetConnection(2500, true);
        if (!online) setProfileOfflineError(true);
        console.warn('Viewed profile listener note:', err);
        setLoadingViewedProfile(false);
      }
    );
    return () => unsub();
  }, [viewedUid, isPublicView, userProfile]);

  // Live followers / following counts + follow status + block guard
  useEffect(() => {
    if (!viewedUid) {
      setFollowCounts({ followersCount: 0, followingCount: 0 });
      setIsFollowingViewed(false);
      setIsBlockedPair(false);
      return;
    }
    const unsubCounts = subscribeToFollowCounts(viewedUid, setFollowCounts);
    const unsubFollowMe =
      isPublicView && currentUser?.uid
        ? subscribeToFollowLists(currentUser.uid, (_fIds, gIds) => {
            setIsFollowingViewed(gIds.includes(viewedUid));
          })
        : () => {};
    const unsubBlocked =
      isPublicView && currentUser?.uid
        ? subscribeToBlockedIds(currentUser.uid, (allBlocked) => {
            setIsBlockedPair(allBlocked.has(viewedUid));
          })
        : () => {};

    return () => {
      unsubCounts();
      unsubFollowMe();
      unsubBlocked();
    };
  }, [viewedUid, isPublicView, currentUser?.uid]);

  // Real-time listener for profile reviews (both Private read-only & Public rating)
  useEffect(() => {
    if (!viewedUid) {
      setReviews([]);
      setReviewsLoaded(false);
      return;
    }
    const revQ = query(collection(db, 'reviews'), where('sellerId', '==', viewedUid));
    const unsubscribe = onSnapshot(
      revQ,
      (snap) => {
        const revList: ReviewItem[] = [];
        snap.forEach((d) => {
          revList.push({ id: d.id, ...d.data() } as ReviewItem);
        });
        revList.sort((a, b) => {
          const timeA = parseTimestampMs(a.createdAt);
          const timeB = parseTimestampMs(b.createdAt);
          return timeB - timeA;
        });
        setReviews(revList);
        setReviewsLoaded(true);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'reviews');
        setReviewsLoaded(true);
      }
    );
    return () => unsubscribe();
  }, [viewedUid]);

  // Pre-fill visitor's existing shop/profile review if already rated (1 review per visitor)
  useEffect(() => {
    if (!isPublicView || !currentUser || reviews.length === 0) return;
    const existing = reviews.find(
      (r) => r.buyerId === currentUser.uid && (!r.serviceId || r.reviewType === 'seller')
    );
    if (existing) {
      setUserRating(existing.rating || 0);
      setCommentText(existing.comment || '');
    }
  }, [reviews, currentUser, isPublicView]);

  // Sync edit form when opening Edit Profile modal
  useEffect(() => {
    if (!isEditProfileOpen) return;
    setEditDisplayName(userProfile?.displayName || currentUser?.displayName || '');
    setEditUsername((userProfile?.username || '').replace(/^@+/, ''));
    setEditBio(userProfile?.bio || '');
    setEditCity(userProfile?.city || '');
    setEditUniversity(userProfile?.university || userProfile?.campus || '');
    setEditFaculty(userProfile?.faculty || '');
    setEditBusinessName(userProfile?.businessName || '');
    setEditBusinessCategory(userProfile?.businessCategory || PRO_BUSINESS_CATEGORIES[0]);
    setEditMoneyNumber(userProfile?.moneyNumber || userProfile?.phone || '');
    setEditProfileSavedToast(false);
  }, [isEditProfileOpen, userProfile, currentUser]);

  const handleSaveEditProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    setSavingEditProfile(true);
    try {
      const cleanUsername = editUsername.replace(/^@+/, '').replace(/\s+/g, '').toLowerCase();
      const payload: Partial<UserProfile> = {
        displayName: editDisplayName.trim() || currentUser.displayName || 'Membre AUDIS',
        username: cleanUsername || undefined,
        bio: editBio.trim(),
        city: editCity.trim() || undefined,
        university: editUniversity.trim() || undefined,
        campus: editUniversity.trim() || undefined,
        faculty: editFaculty.trim() || undefined,
        businessName: isProfessionalAccount(userProfile?.accountType)
          ? editBusinessName.trim() || undefined
          : undefined,
        businessCategory: isProfessionalAccount(userProfile?.accountType)
          ? editBusinessCategory || undefined
          : undefined,
        moneyNumber: editMoneyNumber.trim() || undefined
      };
      await updateProfileInfo(payload);
      try {
        if (payload.displayName) {
          await updateProfile(currentUser, { displayName: payload.displayName });
        }
      } catch {}
      setEditProfileSavedToast(true);
      setTimeout(() => {
        setEditProfileSavedToast(false);
        setIsEditProfileOpen(false);
      }, 900);
    } catch (err) {
      console.error('Error updating profile:', err);
    } finally {
      setSavingEditProfile(false);
    }
  };

  const handleAvatarFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !currentUser) return;
    setUploadingAvatar(true);
    try {
      const { ownerUsername, ownerDisplayName } = resolveOwnerIdentity(userProfile, currentUser);
      const { region, country } = resolveUserLocation(userProfile);
      const compressedFile = await compressImageFile(file, 600, 0.85);
      const res = await uploadMediaToWorker({
        file: compressedFile,
        userId: currentUser.uid,
        kind: 'profile',
        caption: 'Photo de profil',
        region,
        country,
        ownerUsername,
        ownerDisplayName
      });
      await updateDoc(doc(db, 'users', currentUser.uid), {
        photoURL: res.fileUrl,
        photoKey: res.r2Key,
        profileImageKey: res.r2Key,
        profileImageId: res.mediaId,
        photoBase64: deleteField()
      });
      try {
        await updateProfile(currentUser, { photoURL: res.fileUrl });
      } catch (authErr) {
        console.warn('Auth profile photo update note:', authErr);
      }
      await updateProfileInfo({
        photoURL: res.fileUrl,
        photoKey: res.r2Key,
        profileImageKey: res.r2Key,
        profileImageId: res.mediaId,
        photoBase64: undefined
      });
      if (userProfile?.parrainId) {
        trackFilleulAmbassadorActivity(currentUser.uid, 'profile_update', undefined, {
          ...userProfile,
          photoURL: res.fileUrl,
          photoKey: res.r2Key
        }).catch(() => {});
      }
    } catch (err) {
      console.error('Avatar Worker upload error:', err);
    } finally {
      setUploadingAvatar(false);
      if (avatarInputRef.current) avatarInputRef.current.value = '';
    }
  };

  const handleCoverFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !currentUser) return;
    setUploadingCover(true);
    try {
      const { ownerUsername, ownerDisplayName } = resolveOwnerIdentity(userProfile, currentUser);
      const { region, country } = resolveUserLocation(userProfile);
      const compressedFile = await compressImageFile(file, 1280, 0.85);
      const res = await uploadMediaToWorker({
        file: compressedFile,
        userId: currentUser.uid,
        kind: 'cover',
        caption: 'Photo de couverture',
        region,
        country,
        ownerUsername,
        ownerDisplayName,
        ownerAvatarKey: userProfile?.photoKey || userProfile?.photoURL || ''
      });
      await updateDoc(doc(db, 'users', currentUser.uid), {
        coverUrl: res.fileUrl,
        coverKey: res.r2Key,
        coverImageKey: res.r2Key,
        coverImageId: res.mediaId,
        coverBase64: deleteField()
      });
      await updateProfileInfo({
        coverUrl: res.fileUrl,
        coverKey: res.r2Key,
        coverImageKey: res.r2Key,
        coverImageId: res.mediaId,
        coverBase64: undefined
      });
    } catch (err) {
      console.error('Cover Worker upload error:', err);
    } finally {
      setUploadingCover(false);
      if (coverInputRef.current) coverInputRef.current.value = '';
    }
  };

  // Load viewed user's published products/services (integrated into Produits & Tout)
  useEffect(() => {
    if (!viewedUid) {
      setMyServices([]);
      setLoadingServices(false);
      return;
    }

    setLoadingServices(true);
    const servicesRef = collection(db, 'services');
    const q = query(servicesRef, where('ownerId', '==', viewedUid));

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const items: ServiceItem[] = [];
        snapshot.forEach((d) => {
          items.push({ id: d.id, ...d.data() } as ServiceItem);
        });
        setMyServices(items);
        setLoadingServices(false);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'services');
        setLoadingServices(false);
      }
    );

    return () => unsubscribe();
  }, [viewedUid]);

  // Referrals listener for current user ONLY (never in public mode)
  useEffect(() => {
    if (!currentUser || isPublicView) {
      setReferrals([]);
      setLoadingReferrals(false);
      return;
    }

    if (userProfile && !userProfile.referralCode) {
      ensureUserReferralCode(userProfile);
    }

    setLoadingReferrals(true);
    const refQ = query(
      collection(db, 'referrals'),
      where('parrainId', '==', currentUser.uid)
    );

    const unsubscribe = onSnapshot(
      refQ,
      async (snapshot) => {
        const list: ReferralItem[] = [];
        snapshot.forEach((d) => {
          const r = { id: d.id, ...d.data() } as ReferralItem;
          if (r.filleulId !== currentUser.uid) {
            list.push(r);
          }
        });
        list.sort((a, b) => {
          const timeA = a.createdAt?.toMillis ? a.createdAt.toMillis() : 0;
          const timeB = b.createdAt?.toMillis ? b.createdAt.toMillis() : 0;
          return timeB - timeA;
        });
        setReferrals(list);
        setLoadingReferrals(false);
        try {
          const hydrated = await hydrateReferralsWithUserProfiles(list);
          setReferrals(hydrated);
        } catch {}
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'referrals');
        setLoadingReferrals(false);
      }
    );

    return () => unsubscribe();
  }, [currentUser, userProfile, isPublicView]);

  // Load viewed user's Worker media (Vidéos, Produits, Lives) + PRO boost status (own profile only)
  const loadOwnerWorkerMedia = useCallback(async (uid: string, publicMode: boolean = false) => {
    setLoadingOwnerMedia(true);
    setMediaOfflineError(false);
    try {
      const online = await checkRealInternetConnection(3000);
      if (!online) {
        setMediaOfflineError(true);
        setLoadingOwnerMedia(false);
        return;
      }
      const [videosList, reelsList, prodImgs, prodVids, liveReplays, liveThumbs, bStatus] = await Promise.all([
        getMyMedia(uid, 'feed-video'),
        getMyMedia(uid, 'reel'),
        getMyMedia(uid, 'product-image'),
        getMyMedia(uid, 'product-video'),
        getMyMedia(uid, 'live-replay'),
        getMyMedia(uid, 'live-thumbnail'),
        publicMode ? Promise.resolve({ boosted: false, single: false, all: false, boosts: [] }) : getBoostStatus(uid)
      ]);

      const dedupe = (arr: WorkerMyMediaItem[]) => {
        const seen = new Set<string>();
        return arr.filter((item) => {
          const k = item.mediaId || item.r2Key || item.id;
          if (!k || seen.has(k)) return false;
          seen.add(k);
          return true;
        });
      };

      setMyVideos(dedupe([...videosList, ...reelsList]));
      setMyProductsMedia(dedupe([...prodVids, ...prodImgs]));
      setMyLivesMedia(dedupe([...liveReplays, ...liveThumbs]));
      setBoostStatus(bStatus);
      setMediaOfflineError(false);
    } catch (err) {
      console.warn('Worker media load note:', err);
      const online = await checkRealInternetConnection(2500, true);
      if (!online) setMediaOfflineError(true);
    } finally {
      setLoadingOwnerMedia(false);
    }
  }, []);

  useEffect(() => {
    if (isOnline && (mediaOfflineError || profileOfflineError) && viewedUid) {
      setMediaOfflineError(false);
      setProfileOfflineError(false);
      loadOwnerWorkerMedia(viewedUid, isPublicView);
    }
  }, [isOnline, mediaOfflineError, profileOfflineError, viewedUid, isPublicView, loadOwnerWorkerMedia]);

  useEffect(() => {
    if (!viewedUid) {
      setMyVideos([]);
      setMyProductsMedia([]);
      setMyLivesMedia([]);
      setMyMusics([]);
      setUserSubscription(null);
      return;
    }
    loadOwnerWorkerMedia(viewedUid, isPublicView);
    if (!isPublicView) {
      checkAndExpireUserBoosts(viewedUid).catch(() => {});
    }
    const unsubSub = !isPublicView
      ? subscribeToUserSubscription(viewedUid, setUserSubscription)
      : () => {};
    const unsubMusics = subscribeUserMusics(viewedUid, setMyMusics);

    // Refresh video likeCount dynamically when user returns to tab/window
    const handleFocusRefresh = () => {
      if (document.visibilityState === 'visible') {
        loadOwnerWorkerMedia(viewedUid, isPublicView);
      }
    };
    window.addEventListener('focus', handleFocusRefresh);
    document.addEventListener('visibilitychange', handleFocusRefresh);

    return () => {
      unsubSub();
      unsubMusics();
      window.removeEventListener('focus', handleFocusRefresh);
      document.removeEventListener('visibilitychange', handleFocusRefresh);
    };
  }, [viewedUid, isPublicView, loadOwnerWorkerMedia]);

  useEffect(() => {
    return () => {
      if (profileAudioRef.current) {
        profileAudioRef.current.pause();
      }
    };
  }, []);

  const handleToggleProfileMusicPreview = (music: ArtistMusicItem) => {
    if (!profileAudioRef.current) {
      profileAudioRef.current = new Audio();
      profileAudioRef.current.onended = () => setPlayingMusicId(null);
    }
    const audio = profileAudioRef.current;
    if (playingMusicId === music.id) {
      audio.pause();
      setPlayingMusicId(null);
      return;
    }
    audio.src = music.audioUrl;
    audio.play().catch(() => {});
    setPlayingMusicId(music.id);
  };

  const handleDeleteMyMusic = async (music: ArtistMusicItem) => {
    if (!currentUser) return;
    setDeletingMediaId(music.id);
    try {
      if (playingMusicId === music.id && profileAudioRef.current) {
        profileAudioRef.current.pause();
        setPlayingMusicId(null);
      }
      await deleteArtistMusic(music, currentUser.uid);
      setBoostFeedback({ type: 'ok', text: 'Musique supprimée avec succès.' });
    } catch {
      setBoostFeedback({ type: 'err', text: 'Impossible de supprimer cette musique.' });
    } finally {
      setDeletingMediaId(null);
    }
  };

  const handleBoostAllVideos = async () => {
    if (!currentUser) return;
    setBoostingId('ALL');
    setBoostFeedback(null);
    const res = await boostMedia({ userId: currentUser.uid, mode: 'all', days: 30 });
    if (res.ok) {
      setBoostFeedback({
        type: 'ok',
        text: res.message || 'Toutes vos vidéos sont boostées (+70 score) pour 30 jours !'
      });
      await loadOwnerWorkerMedia(currentUser.uid);
    } else {
      setBoostFeedback({
        type: 'err',
        text: res.message || 'Impossible d’activer le boost global.'
      });
    }
    setBoostingId(null);
  };

  const handleBoostSingleVideo = async (mediaId: string) => {
    if (!currentUser || !mediaId) return;
    setBoostingId(mediaId);
    setBoostFeedback(null);
    const res = await boostMedia({ userId: currentUser.uid, mediaId, mode: 'single', days: 1 });
    if (res.ok) {
      setBoostFeedback({ type: 'ok', text: res.message || 'Vidéo boostée (+120 score) pendant 24h !' });
      await loadOwnerWorkerMedia(currentUser.uid);
    } else {
      setBoostFeedback({ type: 'err', text: res.message || 'Impossible de booster cette vidéo.' });
    }
    setBoostingId(null);
  };

  const handleFreeProBoost = async (
    scope: 'single_product' | 'single_video' | 'whole_account',
    targetId?: string
  ) => {
    if (!currentUser) return;
    const loadingKey = scope === 'whole_account' ? 'ALL' : targetId || 'ALL';
    setBoostingId(loadingKey);
    setBoostFeedback(null);
    try {
      const res = await applyFreeProBonusBoost({
        userId: currentUser.uid,
        scope,
        targetProductId: scope === 'single_product' ? targetId : undefined,
        targetVideoId: scope === 'single_video' ? targetId : undefined,
        sub: userSubscription,
        userProfile: activeProfile
      });
      setBoostFeedback({ type: 'ok', text: res.message });
      if (scope === 'single_video' || scope === 'whole_account') {
        await loadOwnerWorkerMedia(currentUser.uid);
      }
    } catch (err: any) {
      setBoostFeedback({
        type: 'err',
        text: err?.message || 'Impossible d’activer le boost gratuit Pro.'
      });
    } finally {
      setBoostingId(null);
    }
  };

  const handleDeleteWorkerMediaItem = async (item: WorkerMyMediaItem) => {
    if (!currentUser) return;
    const targetId = item.mediaId || item.id;
    setDeletingMediaId(targetId);
    const ok = await deleteWorkerMedia(targetId, currentUser.uid);
    if (ok) {
      setMyVideos((prev) => prev.filter((x) => (x.mediaId || x.id) !== targetId));
      setMyProductsMedia((prev) => prev.filter((x) => (x.mediaId || x.id) !== targetId));
      setMyLivesMedia((prev) => prev.filter((x) => (x.mediaId || x.id) !== targetId));
      setBoostFeedback({ type: 'ok', text: 'Média supprimé avec succès.' });
    } else {
      setBoostFeedback({ type: 'err', text: 'Suppression refusée ou média introuvable.' });
    }
    setDeletingMediaId(null);
  };

  const handleConfirmDeleteService = async () => {
    if (!serviceToDelete) return;
    const targetId = serviceToDelete.id;
    setDeletingService(true);
    try {
      setMyServices((prev) => prev.filter((s) => s.id !== targetId));
      await deleteDoc(doc(db, 'services', targetId));
      setServiceToDelete(null);
    } catch (err) {
      console.error('Error deleting service definitively from Firebase:', err);
      handleFirestoreError(err, OperationType.DELETE, `services/${targetId}`);
    } finally {
      setDeletingService(false);
    }
  };

  const handleUpdateServiceStatus = async (
    serviceId: string,
    newStatus: 'en_cours' | 'en_pause' | 'termine',
    e: React.MouseEvent
  ) => {
    e.stopPropagation();
    try {
      await updateDoc(doc(db, 'services', serviceId), {
        status: newStatus
      });
    } catch (err) {
      console.error('Error updating service status:', err);
      handleFirestoreError(err, OperationType.UPDATE, `services/${serviceId}`);
    }
  };

  const activeProfile: UserProfile | null = isPublicView
    ? viewedUserDoc
    : userProfile || viewedUserDoc;
  const isGuest = !currentUser;
  const isOwner = Boolean(
    currentUser && !isPublicView && (!activeProfile?.uid || currentUser.uid === activeProfile.uid)
  );
  const accountBoost = isOwnProfile ? hasActiveAccountBoost(userSubscription, activeProfile) : { active: false, daysLeft: 0 };
  const freeProBonus = isOwnProfile ? hasFreeProBonusBoost(userSubscription, activeProfile) : { active: false, daysLeft: 0 };
  const isProLifetime = Boolean(activeProfile?.proLifetime || (isOwnProfile && userSubscription?.proLifetime));
  const isLivePro = isOwnProfile ? hasActiveLivePro(userSubscription, activeProfile) : Boolean(activeProfile?.isPro);
  const isPro = Boolean(activeProfile?.isPro || activeProfile?.isPremium || isLivePro || isProLifetime);

  // Real-time Profile "J'aime": Vidéos + Likes reçus en Live
  const totalVideoLikes = useMemo(() => {
    return myVideos.reduce((sum, vid) => sum + Math.max(0, Number(vid.likeCount ?? 0)), 0);
  }, [myVideos]);
  const totalProfileLikes = totalVideoLikes + Math.max(0, Number(activeProfile?.liveLikesTotal || 0));

  // Live Star Rating calculation (exact old calculation preserved across all `reviews` of user)
  const ratedReviews = useMemo(
    () => reviews.filter((r) => typeof r.rating === 'number' && r.rating > 0),
    [reviews]
  );
  const liveReviewCount = reviewsLoaded
    ? ratedReviews.length
    : Number(activeProfile?.reviewCount || 0);
  const liveRating = reviewsLoaded
    ? ratedReviews.length > 0
      ? parseFloat(
          (
            ratedReviews.reduce((acc, r) => acc + Number(r.rating || 0), 0) / ratedReviews.length
          ).toFixed(1)
        )
      : 0
    : Number(activeProfile?.rating || 0);

  const existingSellerReview = currentUser && isPublicView
    ? reviews.find(
        (r) => r.buyerId === currentUser.uid && (!r.serviceId || r.reviewType === 'seller')
      )
    : null;

  const sellerReviewsOnly = useMemo(
    () => reviews.filter((r) => r.reviewType === 'seller' || !r.serviceId),
    [reviews]
  );
  const serviceReviewsOnly = useMemo(
    () => reviews.filter((r) => Boolean(r.serviceId)),
    [reviews]
  );
  const displayedReviews =
    reviewFilter === 'seller'
      ? sellerReviewsOnly
      : reviewFilter === 'services'
        ? serviceReviewsOnly
        : reviews;

  const handleFollowViewedUser = async () => {
    if (!currentUser) {
      openAuthModal("Connectez-vous pour suivre ce profil AUDIS");
      return;
    }
    if (!viewedUid || !isPublicView) return;
    const newStatus = await toggleFollowUser(viewedUid);
    setIsFollowingViewed(newStatus);
  };

  const handleContactViewedUser = async () => {
    if (!currentUser) {
      openAuthModal("Connectez-vous pour discuter avec ce membre AUDIS");
      return;
    }
    if (!viewedUid || currentUser.uid === viewedUid) return;

    setContactingUser(true);
    try {
      const chatsRef = collection(db, 'chats');
      const q = query(chatsRef, where('participants', 'array-contains', currentUser.uid));
      const snap = await getDocs(q);

      let targetChatId = '';
      snap.forEach((d) => {
        const data = d.data();
        const parts = (data.participants || []) as string[];
        if (data.type !== 'group' && parts.includes(viewedUid)) {
          targetChatId = d.id;
        }
      });

      if (!targetChatId) {
        const targetLabel = activeProfile?.businessName || activeProfile?.displayName || '';
        const initialText = `Bonjour ${targetLabel}, je viens de visiter votre profil AUDIS.`;
        const newChat = await addDoc(chatsRef, {
          participants: [currentUser.uid, viewedUid],
          lastMessage: initialText,
          lastSenderId: currentUser.uid,
          updatedAt: serverTimestamp(),
          unreadCounts: {
            [currentUser.uid]: 0,
            [viewedUid]: 1
          }
        });
        targetChatId = newChat.id;

        await addDoc(collection(db, 'chats', targetChatId, 'messages'), {
          senderId: currentUser.uid,
          text: initialText,
          read: false,
          isRead: false,
          createdAt: serverTimestamp()
        });
      }

      onOpenChat?.(targetChatId);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'chats');
    } finally {
      setContactingUser(false);
    }
  };

  const handlePostSellerReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      openAuthModal("Connectez-vous pour noter ce profil");
      return;
    }
    if (!viewedUid || currentUser.uid === viewedUid) {
      setReviewError("Vous ne pouvez pas vous noter vous-même.");
      return;
    }
    if (!userRating || userRating < 1 || userRating > 5) {
      setReviewError("Veuillez choisir une note entre 1 et 5 étoiles.");
      return;
    }
    if (!commentText.trim()) {
      setReviewError("Veuillez rédiger un commentaire pour votre avis.");
      return;
    }

    setSubmittingReview(true);
    setReviewError(null);
    try {
      const reviewDocId = `seller_${viewedUid}_${currentUser.uid}`;
      const reviewPayload = {
        id: reviewDocId,
        sellerId: viewedUid,
        buyerId: currentUser.uid,
        buyerName: userProfile?.displayName || currentUser.displayName || 'Membre AUDIS',
        buyerPhoto:
          userProfile?.profileImageKey ||
          userProfile?.photoKey ||
          userProfile?.photoURL ||
          userProfile?.photoBase64 ||
          currentUser.photoURL ||
          '',
        rating: userRating,
        comment: commentText.trim(),
        reviewType: 'seller',
        createdAt: serverTimestamp()
      };

      // Deterministic ID ensures 1 review per visitor per profile (update if already exists)
      await setDoc(doc(db, 'reviews', reviewDocId), reviewPayload, { merge: true });

      // Recalculate average rating across all reviews of this user (exact legacy calculation)
      const allSellerReviewsQ = query(collection(db, 'reviews'), where('sellerId', '==', viewedUid));
      const snap = await getDocs(allSellerReviewsQ);
      let totalRating = 0;
      let count = 0;
      snap.forEach((docSnap) => {
        const d = docSnap.data();
        if (typeof d.rating === 'number' && d.rating > 0) {
          totalRating += d.rating;
          count++;
        }
      });

      const calculatedRating = count > 0 ? parseFloat((totalRating / count).toFixed(1)) : 0;

      await updateDoc(doc(db, 'users', viewedUid), {
        rating: calculatedRating,
        reviewCount: count
      });

      setViewedUserDoc((prev) =>
        prev ? { ...prev, rating: calculatedRating, reviewCount: count } : prev
      );
      setReviewSuccessMessage(
        existingSellerReview
          ? 'Votre avis a été mis à jour avec succès !'
          : 'Merci ! Votre avis a été publié avec succès.'
      );
      setTimeout(() => setReviewSuccessMessage(null), 4000);
    } catch (err) {
      console.error('Error posting review:', err);
      handleFirestoreError(err, OperationType.CREATE, 'reviews');
    } finally {
      setSubmittingReview(false);
    }
  };

  // Remaining days calculation for PRO (owner view)
  let remainingDays = 0;
  if (!isPublicView) {
    if (userSubscription?.endDate) {
      const expiresMs = new Date(userSubscription.endDate).getTime();
      if (!isNaN(expiresMs)) {
        remainingDays = Math.max(0, Math.ceil((expiresMs - Date.now()) / (1000 * 60 * 60 * 24)));
      }
    } else if (activeProfile?.proExpiresAt) {
      const expiresMs = activeProfile.proExpiresAt.toMillis
        ? activeProfile.proExpiresAt.toMillis()
        : typeof activeProfile.proExpiresAt === 'number'
          ? activeProfile.proExpiresAt
          : new Date(activeProfile.proExpiresAt).getTime();
      remainingDays = Math.max(0, Math.ceil((expiresMs - Date.now()) / (1000 * 60 * 60 * 24)));
    } else if (isPro) {
      remainingDays = 30;
    }
  }

  const rawAvatar =
    activeProfile?.profileImageKey ||
    activeProfile?.photoKey ||
    activeProfile?.photoURL ||
    activeProfile?.photoBase64 ||
    (!isPublicView ? currentUser?.photoURL : '') ||
    '';
  const avatarSrc = getWorkerMediaUrl(rawAvatar, currentUser?.uid);
  const rawCover =
    activeProfile?.coverImageKey ||
    activeProfile?.coverKey ||
    activeProfile?.coverUrl ||
    activeProfile?.coverBase64 ||
    '';
  const coverSrc = getWorkerMediaUrl(rawCover, currentUser?.uid);

  const myReferralCode =
    userProfile?.referralCode || (currentUser ? currentUser.uid.slice(0, 6).toUpperCase() : 'AUDISPRO');
  const referralLink = buildShareableInviteUrl(
    myReferralCode,
    isProfessionalAccount(userProfile?.accountType) ? 'vendeur' : 'client'
  );

  const handleCopyCode = () => {
    navigator.clipboard.writeText(myReferralCode);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const handleCopyId = () => {
    if (currentUser?.uid) {
      navigator.clipboard.writeText(currentUser.uid);
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 2000);
    }
  };

  const handleCopyLink = () => {
    navigator.clipboard.writeText(referralLink);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleShareWhatsApp = () => {
    const text = `Rejoins-moi sur AUDIS, la plateforme internationale de services et commerces ! Inscris-toi avec mon code "${myReferralCode}" (ou mon ID: ${currentUser?.uid}) et obtiens tes 3 premières annonces boostées gratuitement : ${referralLink}`;
    window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`, '_blank');
  };

  const handleClaimReferral = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile) return;
    if (!lateReferralCode.trim()) {
      setClaimError('Veuillez saisir un code ou un ID de parrain.');
      return;
    }

    setClaiming(true);
    setClaimError(null);
    setClaimSuccess(null);

    const result = await applyReferralCodeForExistingUser(userProfile, lateReferralCode.trim());
    if (result.success) {
      setClaimSuccess(result.message);
      setLateReferralCode('');
      try {
        const userSnap = await getDoc(doc(db, 'users', userProfile.uid));
        if (userSnap.exists()) {
          updateProfileInfo(userSnap.data() as Partial<UserProfile>);
        }
      } catch (err) {
        console.warn('Profile refresh note:', err);
      }
    } else {
      setClaimError(result.message);
    }
    setClaiming(false);
  };

  const isReferredStudent = isReferredBadgeActive(activeProfile);
  const earnedAmbBadge = resolveAmbassadorBadgeLabel(activeProfile);
  const validatedReferrals = referrals.filter(
    (r) => r.filleulId !== currentUser?.uid && (r.statut === 'valide' || r.status === 'validated')
  );
  const isProAccountRole = isProfessionalAccount(activeProfile?.accountType);

  const primaryDisplayName =
    isProAccountRole && activeProfile?.businessName
      ? activeProfile.businessName
      : activeProfile?.displayName ||
        (!isPublicView ? currentUser?.displayName : undefined) ||
        (!isPublicView && currentUser?.email ? currentUser.email.split('@')[0] : 'Profil AUDIS');

  const rawHandle = (
    activeProfile?.username ||
    activeProfile?.displayName ||
    (!isPublicView ? currentUser?.displayName : undefined) ||
    (!isPublicView && currentUser?.email ? currentUser.email.split('@')[0] : 'audis')
  )
    .replace(/^@+/, '')
    .replace(/\s+/g, '')
    .toLowerCase();

  // Unified, newest-first chronological list across Videos, Musics, Products (Worker + Firestore Services), Lives
  const sortedVideos = useMemo<UnifiedFeedItem[]>(() => {
    return [...myVideos]
      .map((video) => ({
        feedType: 'video' as const,
        uid: `vid_${video.mediaId || video.id}`,
        sortTime: parseTimestampMs(video.createdAt),
        video
      }))
      .sort((a, b) => b.sortTime - a.sortTime);
  }, [myVideos]);

  const sortedMusics = useMemo<UnifiedFeedItem[]>(() => {
    return [...myMusics]
      .map((music) => ({
        feedType: 'music' as const,
        uid: `mus_${music.id}`,
        sortTime: parseTimestampMs(music.createdAt),
        music
      }))
      .sort((a, b) => b.sortTime - a.sortTime);
  }, [myMusics]);

  const sortedProducts = useMemo<UnifiedFeedItem[]>(() => {
    const knownMediaIds = new Set<string>();
    const knownKeys = new Set<string>();
    const knownUrls = new Set<string>();
    const knownTitles = new Set<string>();

    myServices.forEach((s) => {
      if (s.id) knownMediaIds.add(s.id);
      if (s.mediaId) knownMediaIds.add(s.mediaId);
      s.mediaIds?.forEach((mid) => mid && knownMediaIds.add(mid));
      if (s.r2Key) knownKeys.add(s.r2Key);
      if (s.videoKey) knownKeys.add(s.videoKey);
      if (s.sliderImageKey) knownKeys.add(s.sliderImageKey);
      s.imageKeys?.forEach((k) => k && knownKeys.add(k));
      if (s.imageUrl) knownUrls.add(s.imageUrl);
      if (s.sliderImageUrl) knownUrls.add(s.sliderImageUrl);
      s.images?.forEach((u) => u && knownUrls.add(u));
      const norm = normalizeSearchText(s.title);
      if (norm) knownTitles.add(norm);
    });

    const dedupedWorkerItems: UnifiedFeedItem[] = [];
    for (const media of myProductsMedia) {
      const mId = media.mediaId || media.id;
      const norm = normalizeSearchText(media.title || media.caption);
      const isDuplicate =
        (mId && knownMediaIds.has(mId)) ||
        (media.r2Key && knownKeys.has(media.r2Key)) ||
        (media.url && knownUrls.has(media.url)) ||
        (norm && knownTitles.has(norm));
      if (isDuplicate) continue;
      if (mId) knownMediaIds.add(mId);
      if (media.r2Key) knownKeys.add(media.r2Key);
      if (media.url) knownUrls.add(media.url);
      if (norm) knownTitles.add(norm);

      dedupedWorkerItems.push({
        feedType: 'worker_product' as const,
        uid: `wp_${mId}`,
        sortTime: parseTimestampMs(media.createdAt),
        media
      });
    }

    const serviceItems: UnifiedFeedItem[] = myServices.map((service) => ({
      feedType: 'service_product' as const,
      uid: `sp_${service.id}`,
      sortTime: parseTimestampMs(service.createdAt),
      service
    }));
    return [...dedupedWorkerItems, ...serviceItems].sort((a, b) => b.sortTime - a.sortTime);
  }, [myProductsMedia, myServices]);

  const sortedLives = useMemo<UnifiedFeedItem[]>(() => {
    return [...myLivesMedia]
      .map((media) => ({
        feedType: 'live' as const,
        uid: `liv_${media.mediaId || media.id}`,
        sortTime: parseTimestampMs(media.createdAt),
        media
      }))
      .sort((a, b) => b.sortTime - a.sortTime);
  }, [myLivesMedia]);

  // "Tout" = Videos + Musics + Products mixed strictly by newest date first
  const sortedAllContent = useMemo<UnifiedFeedItem[]>(() => {
    return [...sortedVideos, ...sortedMusics, ...sortedProducts, ...sortedLives].sort(
      (a, b) => b.sortTime - a.sortTime
    );
  }, [sortedVideos, sortedMusics, sortedProducts, sortedLives]);

  const activeFeedItems = useMemo<UnifiedFeedItem[]>(() => {
    switch (ownerMediaTab) {
      case 'videos':
        return sortedVideos;
      case 'musics':
        return sortedMusics;
      case 'products':
        return sortedProducts;
      case 'lives':
        return sortedLives;
      case 'all':
      default:
        return sortedAllContent;
    }
  }, [ownerMediaTab, sortedAllContent, sortedVideos, sortedMusics, sortedProducts, sortedLives]);

  // Reset pagination batch when switching filter tab
  useEffect(() => {
    setVisibleCount(PAGE_BATCH_SIZE);
  }, [ownerMediaTab]);

  const displayedItems = useMemo(
    () => activeFeedItems.slice(0, visibleCount),
    [activeFeedItems, visibleCount]
  );
  const hasMoreItems = visibleCount < activeFeedItems.length;

  // Infinite scroll IntersectionObserver
  useEffect(() => {
    const sentinel = loadMoreSentinelRef.current;
    if (!sentinel || !hasMoreItems) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && hasMoreItems && !loadingMoreItems) {
          setLoadingMoreItems(true);
          requestAnimationFrame(() => {
            setVisibleCount((prev) => prev + PAGE_BATCH_SIZE);
            setLoadingMoreItems(false);
          });
        }
      },
      { rootMargin: '260px 0px' }
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMoreItems, loadingMoreItems, activeFeedItems.length]);

  const renderGridTile = (entry: UnifiedFeedItem) => {
    if (entry.feedType === 'video' || entry.feedType === 'live') {
      const item = entry.feedType === 'video' ? entry.video : entry.media;
      const isVid = item.kind.includes('video') || item.kind.includes('replay') || entry.feedType === 'video';
      const targetId = item.mediaId || item.id;
      const mediaSrc = item.url || getWorkerMediaUrl(item.r2Key, currentUser?.uid);

      return (
        <div
          key={entry.uid}
          onClick={() => setPlayingMediaItem({ ...item, url: mediaSrc })}
          className="audis-media-overlay relative aspect-[3/4] bg-zinc-900 overflow-hidden cursor-pointer group select-none"
        >
          {isVid ? (
            <video
              src={mediaSrc}
              muted
              playsInline
              preload="metadata"
              className="w-full h-full object-cover"
            />
          ) : (
            <img
              src={mediaSrc}
              alt={item.title || item.caption || 'Média'}
              className="w-full h-full object-cover"
            />
          )}

          <div
            className="absolute inset-x-0 bottom-0 h-16 pointer-events-none"
            style={{ background: 'linear-gradient(to top, rgba(0,0,0,0.72), rgba(0,0,0,0))' }}
          />

          {(item.isProBoosted || item.isBoosted) && (
            <span className="absolute top-1.5 left-1.5 z-10 px-1.5 py-0.5 rounded bg-amber-400 text-black text-[9px] font-black uppercase shadow">
              Boosté
            </span>
          )}

          {entry.feedType === 'live' && (
            <span className="absolute top-1.5 left-1.5 z-10 px-1.5 py-0.5 rounded bg-rose-600 text-[9px] font-black uppercase shadow" style={{ color: '#ffffff' }}>
              LIVE
            </span>
          )}

          <div
            className="absolute bottom-1.5 left-2 right-2 flex items-center justify-between text-[11px] font-bold pointer-events-none"
            style={{ color: '#ffffff' }}
          >
            <span className="flex items-center gap-1 drop-shadow">
              <Play size={11} className="fill-white" />
              <span>{formatCount(item.viewCount)}</span>
            </span>
            <span className="flex items-center gap-1 drop-shadow">
              <Heart size={10} className="fill-white/90" />
              <span>{formatCount(item.likeCount)}</span>
            </span>
          </div>

          {/* Quick Boost & Delete hover/tap corner actions (Owner private mode ONLY) */}
          {!isPublicView && (
            <div
              className="absolute top-1.5 right-1.5 z-10 flex items-center gap-1"
              onClick={(e) => e.stopPropagation()}
            >
              {entry.feedType === 'video' && (
                <button
                  type="button"
                  disabled={boostingId === targetId}
                  onClick={() => {
                    if (freeProBonus.active && !item.isBoosted) {
                      handleFreeProBoost('single_video', targetId);
                    } else if (accountBoost.active && !item.isBoosted) {
                      handleBoostSingleVideo(targetId);
                    } else {
                      onOpenSubscription?.({
                        initialPack: 'boost',
                        initialBoostScope: 'single_video',
                        targetVideoId: targetId,
                        targetVideoTitle: item.title || item.caption || 'Vidéo'
                      });
                    }
                  }}
                  title={freeProBonus.active ? 'Booster gratuitement (Pro)' : 'Booster cette vidéo'}
                  className="p-1.5 rounded-full bg-black/55 backdrop-blur-sm hover:bg-amber-500 hover:text-black transition-colors cursor-pointer"
                  style={{ color: item.isBoosted ? '#fbbf24' : '#ffffff' }}
                >
                  <Zap size={12} />
                </button>
              )}
              <button
                type="button"
                disabled={deletingMediaId === targetId}
                onClick={() => handleDeleteWorkerMediaItem(item)}
                title="Supprimer"
                className="p-1.5 rounded-full bg-black/55 backdrop-blur-sm hover:bg-rose-600 transition-colors cursor-pointer"
                style={{ color: '#ffffff' }}
              >
                <Trash2 size={12} />
              </button>
            </div>
          )}
        </div>
      );
    }

    if (entry.feedType === 'music') {
      const music = entry.music;
      const isPlayingTrack = playingMusicId === music.id;

      return (
        <div
          key={entry.uid}
          onClick={() => handleToggleProfileMusicPreview(music)}
          className="audis-media-overlay relative aspect-[3/4] bg-gradient-to-br from-indigo-950 via-purple-950 to-zinc-950 overflow-hidden cursor-pointer group select-none"
        >
          {music.photoUrl ? (
            <img
              src={music.photoUrl}
              alt={music.title}
              className="w-full h-full object-cover opacity-80 group-hover:scale-105 transition-transform duration-300"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center">
              <Music2 size={32} className="text-purple-300/70" />
            </div>
          )}

          <div
            className="absolute inset-0 pointer-events-none"
            style={{ background: 'linear-gradient(to top, rgba(0,0,0,0.82) 0%, rgba(0,0,0,0.18) 55%, rgba(0,0,0,0.25) 100%)' }}
          />

          <span
            className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-purple-600/90 text-[9px] font-black uppercase flex items-center gap-1"
            style={{ color: '#ffffff' }}
          >
            <Music2 size={9} />
            <span>Son</span>
          </span>

          {!isPublicView && (
            <button
              type="button"
              disabled={deletingMediaId === music.id}
              onClick={(e) => {
                e.stopPropagation();
                handleDeleteMyMusic(music);
              }}
              title="Supprimer cette musique"
              className="absolute top-1.5 right-1.5 z-10 p-1.5 rounded-full bg-black/55 backdrop-blur-sm hover:bg-rose-600 transition-colors cursor-pointer"
              style={{ color: '#ffffff' }}
            >
              <Trash2 size={12} />
            </button>
          )}

          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <div
              className={`w-10 h-10 rounded-full flex items-center justify-center border border-white/30 backdrop-blur-sm transition-transform ${
                isPlayingTrack ? 'bg-purple-600 scale-110' : 'bg-black/50'
              }`}
              style={{ color: '#ffffff' }}
            >
              {isPlayingTrack ? <Pause size={16} /> : <Play size={16} className="translate-x-0.5 fill-white" />}
            </div>
          </div>

          <div className="absolute bottom-1.5 inset-x-2 pointer-events-none" style={{ color: '#ffffff' }}>
            <p className="text-[11px] font-bold truncate leading-tight drop-shadow">{music.title}</p>
            <p className="text-[9px] opacity-80 truncate">
              {music.artistName}
              {music.duration ? ` • ${formatMusicDuration(music.duration)}` : ''}
            </p>
          </div>
        </div>
      );
    }

    if (entry.feedType === 'worker_product') {
      const item = entry.media;
      const isVid = item.kind.includes('video');
      const targetId = item.mediaId || item.id;
      const mediaSrc = item.url || getWorkerMediaUrl(item.r2Key, currentUser?.uid);

      return (
        <div
          key={entry.uid}
          onClick={() => setPlayingMediaItem({ ...item, url: mediaSrc })}
          className="audis-media-overlay relative aspect-[3/4] bg-zinc-900 overflow-hidden cursor-pointer group select-none"
        >
          {isVid ? (
            <video src={mediaSrc} muted playsInline preload="metadata" className="w-full h-full object-cover" />
          ) : (
            <img src={mediaSrc} alt={item.title || 'Produit'} className="w-full h-full object-cover" />
          )}

          <div
            className="absolute inset-x-0 bottom-0 h-16 pointer-events-none"
            style={{ background: 'linear-gradient(to top, rgba(0,0,0,0.8), rgba(0,0,0,0))' }}
          />

          <span
            className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-emerald-600/90 text-[9px] font-black uppercase flex items-center gap-1"
            style={{ color: '#ffffff' }}
          >
            <ShoppingBag size={9} />
            <span>Produit</span>
          </span>

          {!isPublicView && (
            <button
              type="button"
              disabled={deletingMediaId === targetId}
              onClick={(e) => {
                e.stopPropagation();
                handleDeleteWorkerMediaItem(item);
              }}
              title="Supprimer"
              className="absolute top-1.5 right-1.5 z-10 p-1.5 rounded-full bg-black/55 backdrop-blur-sm hover:bg-rose-600 transition-colors cursor-pointer"
              style={{ color: '#ffffff' }}
            >
              <Trash2 size={12} />
            </button>
          )}

          <div className="absolute bottom-1.5 inset-x-2 pointer-events-none" style={{ color: '#ffffff' }}>
            <p className="text-[11px] font-bold truncate leading-tight drop-shadow">
              {item.title || item.caption || 'Produit'}
            </p>
            {typeof item.price === 'number' && item.price > 0 && (
              <p className="text-[10px] font-extrabold text-emerald-300">{item.price} $</p>
            )}
          </div>
        </div>
      );
    }

    // service_product (from Firestore `services` — rendered edge-to-edge without any "Mes Annonces sur le campus" section)
    const service = entry.service;
    const boosted = isServiceBoosted(service);
    const thumbSrc = getWorkerMediaUrl(service.imageKeys?.[0] || service.imageUrl, currentUser?.uid);
    const pricing = computeEffectiveServicePricing(
      service,
      userProfile,
      !isPublicView && currentUser?.uid === service.ownerId
    );

    return (
      <div
        key={entry.uid}
        onClick={() => onSelectService(service.id)}
        className="audis-media-overlay relative aspect-[3/4] bg-zinc-900 overflow-hidden cursor-pointer group select-none"
      >
        {thumbSrc ? (
          <img src={thumbSrc} alt={service.title} className="w-full h-full object-cover" />
        ) : (
          <div className="w-full h-full flex items-center justify-center bg-zinc-800">
            <ShoppingBag size={24} className="text-zinc-400" />
          </div>
        )}

        <div
          className="absolute inset-x-0 bottom-0 h-20 pointer-events-none"
          style={{ background: 'linear-gradient(to top, rgba(0,0,0,0.85), rgba(0,0,0,0))' }}
        />

        <div className="absolute top-1.5 left-1.5 flex items-center gap-1 flex-wrap max-w-[70%]">
          <span
            className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase flex items-center gap-1 ${
              boosted ? 'bg-amber-400 text-black' : 'bg-blue-600/90'
            }`}
            style={boosted ? undefined : { color: '#ffffff' }}
          >
            {boosted ? <Flame size={9} /> : <ShoppingBag size={9} />}
            <span>{boosted ? 'Boosté' : 'Produit'}</span>
          </span>
          {pricing.appliedDiscountPct > 0 && (
            <span className="px-1.5 py-0.5 rounded text-[9px] font-black bg-amber-400 text-black">
              -{pricing.appliedDiscountPct}%
            </span>
          )}
        </div>

        {!isPublicView && (
          <div
            className="absolute top-1.5 right-1.5 z-10 flex items-center gap-1"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              disabled={boostingId === service.id}
              onClick={() => {
                if (freeProBonus.active) {
                  handleFreeProBoost('single_product', service.id);
                } else {
                  onOpenSubscription?.({
                    initialPack: 'boost',
                    initialBoostScope: 'single_product',
                    targetProductId: service.id,
                    targetProductTitle: service.title
                  });
                }
              }}
              title={freeProBonus.active ? 'Booster gratuitement (Pro)' : 'Booster ce produit'}
              className="p-1.5 rounded-full bg-black/55 backdrop-blur-sm hover:bg-amber-500 hover:text-black transition-colors cursor-pointer"
              style={{ color: boosted ? '#fbbf24' : '#ffffff' }}
            >
              <Flame size={11} />
            </button>
            {onEditService && (
              <button
                type="button"
                onClick={() => onEditService(service)}
                title="Modifier"
                className="p-1.5 rounded-full bg-black/55 backdrop-blur-sm hover:bg-blue-600 transition-colors cursor-pointer"
                style={{ color: '#ffffff' }}
              >
                <Pencil size={11} />
              </button>
            )}
            <button
              type="button"
              onClick={() => setServiceToDelete(service)}
              title="Supprimer"
              className="p-1.5 rounded-full bg-black/55 backdrop-blur-sm hover:bg-rose-600 transition-colors cursor-pointer"
              style={{ color: '#ffffff' }}
            >
              <Trash2 size={11} />
            </button>
          </div>
        )}

        <div className="absolute bottom-1.5 inset-x-2 pointer-events-none" style={{ color: '#ffffff' }}>
          <p className="text-[11px] font-bold truncate leading-tight drop-shadow">{service.title}</p>
          <div className="flex items-baseline gap-1.5 font-mono">
            <span className="text-[10px] font-extrabold text-emerald-300">
              {formatExactPrice(pricing.finalPrice, service.currency)}
            </span>
            {pricing.appliedDiscountPct > 0 && (
              <span className="text-[9px] text-zinc-400 line-through">
                {formatExactPrice(pricing.basePrice, service.currency)}
              </span>
            )}
          </div>
        </div>
      </div>
    );
  };

  if (isPublicView && (profileOfflineError || !isOnline) && !viewedUserDoc) {
    return (
      <div
        className="w-full min-h-screen flex flex-col items-center justify-center p-6 text-center space-y-4"
        style={{ backgroundColor: themeSurfaceHex }}
      >
        <div className="w-14 h-14 rounded-2xl bg-rose-500/15 border border-rose-500/35 flex items-center justify-center text-rose-500">
          <WifiOff size={24} />
        </div>
        <p className="text-xs font-bold max-w-xs">{OFFLINE_ERROR_MESSAGE}</p>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={async () => {
              const ok = await recheck();
              if (ok) {
                setProfileOfflineError(false);
                if (viewedUid) loadOwnerWorkerMedia(viewedUid, isPublicView);
              }
            }}
            className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw size={13} />
            <span>Réessayer</span>
          </button>
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="px-4 py-2.5 rounded-xl bg-zinc-900 border border-zinc-800 text-xs font-bold cursor-pointer"
            >
              Retour
            </button>
          )}
        </div>
      </div>
    );
  }

  if (isPublicView && loadingViewedProfile && !viewedUserDoc) {
    return (
      <div
        className="w-full min-h-screen text-zinc-100 flex flex-col items-center justify-center p-6"
        style={{ backgroundColor: themeSurfaceHex }}
      >
        <Loader2 size={28} className="animate-spin text-blue-500 mb-3" />
        <p className="text-xs text-zinc-400">Chargement du profil AUDIS...</p>
      </div>
    );
  }

  if (isPublicView && isBlockedPair) {
    return (
      <div
        className="w-full min-h-screen text-zinc-100 flex flex-col items-center justify-center p-6 text-center space-y-4"
        style={{ backgroundColor: themeSurfaceHex }}
      >
        <p className="text-sm font-bold text-white">Profil indisponible</p>
        <p className="text-xs text-zinc-400 max-w-xs">
          Ce profil n&apos;est pas accessible en raison d&apos;un blocage entre vos comptes.
        </p>
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className="px-4 py-2.5 rounded-xl bg-zinc-900 border border-zinc-800 text-xs font-bold text-white cursor-pointer"
          >
            Retour
          </button>
        )}
      </div>
    );
  }

  return (
    <div
      className="w-full min-h-screen text-zinc-100 flex flex-col pb-12 overflow-x-hidden"
      style={{ backgroundColor: themeSurfaceHex }}
    >
      {/* Hidden file inputs for avatar & cover (owner private mode only) */}
      {!isPublicView && (
        <>
          <input
            ref={avatarInputRef}
            type="file"
            accept="image/*"
            onChange={handleAvatarFileChange}
            className="hidden"
          />
          <input
            ref={coverInputRef}
            type="file"
            accept="image/*"
            onChange={handleCoverFileChange}
            className="hidden"
          />
        </>
      )}

      {/* ========================================================================
          PART 5: EDGE-TO-EDGE COVER + TRANSPARENT FLOATING ICONS + THEME CLOUD
         ======================================================================== */}
      <div
        className="relative w-full h-56 sm:h-64 overflow-hidden select-none"
        style={{ backgroundColor: themeSurfaceHex }}
      >
        {coverSrc ? (
          <img
            src={coverSrc}
            alt="Couverture du profil"
            className="absolute inset-0 w-full h-full object-cover"
          />
        ) : (
          <div
            className="absolute inset-0 w-full h-full"
            style={{
              background:
                'radial-gradient(circle at 50% 25%, #38bdf8 0%, #1d4ed8 40%, #0f172a 88%)'
            }}
          />
        )}

        {/* Top readability mist scrim (subtle, transparent controls float directly on cover) */}
        <div
          className="absolute inset-x-0 top-0 h-24 pointer-events-none"
          style={{
            background: 'linear-gradient(to bottom, rgba(0,0,0,0.45) 0%, rgba(0,0,0,0) 100%)'
          }}
        />

        {/* FLOATING TRANSPARENT CONTROLS — TOP LEFT */}
        <div
          className="audis-media-overlay absolute top-3 left-3 z-30 flex items-center gap-1"
          style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
        >
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              aria-label="Retour"
              title="Retour"
              className="p-2 bg-transparent hover:scale-110 active:scale-95 transition-transform cursor-pointer"
              style={{ color: '#ffffff', filter: 'drop-shadow(0 1px 4px rgba(0,0,0,0.85))' }}
            >
              <ArrowLeft size={22} strokeWidth={2.3} />
            </button>
          )}
          {!isPublicView && (
            <>
              <button
                type="button"
                onClick={() => {
                  if (isGuest) {
                    openAuthModal('Connectez-vous pour modifier votre profil');
                    return;
                  }
                  setIsEditProfileOpen(true);
                }}
                aria-label="Modifier le profil"
                title="Modifier le profil"
                className="p-2 bg-transparent hover:scale-110 active:scale-95 transition-transform cursor-pointer"
                style={{ color: '#ffffff', filter: 'drop-shadow(0 1px 4px rgba(0,0,0,0.85))' }}
              >
                <Pencil size={20} strokeWidth={2.2} />
              </button>
              <button
                type="button"
                onClick={() => {
                  if (isGuest) {
                    openAuthModal('Connectez-vous pour changer votre couverture');
                    return;
                  }
                  coverInputRef.current?.click();
                }}
                disabled={uploadingCover}
                aria-label="Changer la photo de couverture"
                title="Changer la couverture"
                className="p-2 bg-transparent hover:scale-110 active:scale-95 transition-transform cursor-pointer disabled:opacity-60"
                style={{ color: '#ffffff', filter: 'drop-shadow(0 1px 4px rgba(0,0,0,0.85))' }}
              >
                {uploadingCover ? <Loader2 size={20} className="animate-spin" /> : <Camera size={20} strokeWidth={2.2} />}
              </button>
            </>
          )}
        </div>

        {/* FLOATING TRANSPARENT CONTROLS — TOP RIGHT (Owner private mode ONLY) */}
        {!isPublicView && (
          <div
            className="audis-media-overlay absolute top-3 right-3 z-30 flex items-center gap-1"
            style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
          >
            <button
              type="button"
              onClick={() => setIsAddFriendsOpen(true)}
              aria-label="Ajouter des amis"
              title="Ajouter des amis"
              className="p-2 bg-transparent hover:scale-110 active:scale-95 transition-transform cursor-pointer"
              style={{ color: '#ffffff', filter: 'drop-shadow(0 1px 4px rgba(0,0,0,0.85))' }}
            >
              <UserPlus size={21} strokeWidth={2.2} />
            </button>
            <button
              type="button"
              onClick={onGoToSettings}
              aria-label="Paramètres"
              title="Paramètres"
              className="p-2 bg-transparent hover:scale-110 active:scale-95 transition-transform cursor-pointer"
              style={{ color: '#ffffff', filter: 'drop-shadow(0 1px 4px rgba(0,0,0,0.85))' }}
            >
              <Settings size={21} strokeWidth={2.2} />
            </button>
            <button
              type="button"
              onClick={() => setIsMenuDrawerOpen(true)}
              aria-label="Menu du profil"
              title="Options du compte"
              className="p-2 bg-transparent hover:scale-110 active:scale-95 transition-transform cursor-pointer"
              style={{ color: '#ffffff', filter: 'drop-shadow(0 1px 4px rgba(0,0,0,0.85))' }}
            >
              <Menu size={22} strokeWidth={2.3} />
            </button>
          </div>
        )}

        {/* SEAMLESS LOWERED CLOUD & MIST DISSOLVE FLUSH WITH BOTTOM DIVIDING LINE */}
        <div
          aria-hidden="true"
          className="absolute inset-x-0 bottom-0 h-28 sm:h-32 pointer-events-none z-10"
          style={{
            background: `linear-gradient(to bottom, rgba(${themeCloudRgb}, 0) 0%, rgba(${themeCloudRgb}, 0.08) 26%, rgba(${themeCloudRgb}, 0.34) 54%, rgba(${themeCloudRgb}, 0.76) 78%, rgba(${themeCloudRgb}, 0.96) 92%, ${themeSurfaceHex} 100%)`
          }}
        />
        <svg
          viewBox="0 0 1440 260"
          preserveAspectRatio="none"
          aria-hidden="true"
          className="absolute bottom-0 inset-x-0 w-full h-24 sm:h-28 pointer-events-none z-10"
        >
          <defs>
            <filter id="audisCloudDeepMist" x="-20%" y="-50%" width="140%" height="200%">
              <feGaussianBlur stdDeviation="20" />
            </filter>
            <filter id="audisCloudSoftMist" x="-20%" y="-50%" width="140%" height="200%">
              <feGaussianBlur stdDeviation="11" />
            </filter>
            <linearGradient id="audisCloudMistGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={themeSurfaceHex} stopOpacity="0.18" />
              <stop offset="50%" stopColor={themeSurfaceHex} stopOpacity="0.72" />
              <stop offset="100%" stopColor={themeSurfaceHex} stopOpacity="1" />
            </linearGradient>
          </defs>
          {/* Layer 1: Wide atmospheric mist plumes rising gently from bottom */}
          <path
            filter="url(#audisCloudDeepMist)"
            fill={`rgba(${themeCloudRgb}, 0.62)`}
            d="M-80,224 C40,162 165,156 270,192 C370,142 505,138 615,186 C725,132 870,136 980,188 C1085,140 1225,144 1340,192 C1405,172 1465,178 1520,204 L1520,280 L-80,280 Z"
          />
          {/* Layer 2: Soft lower cumulus veil blurred into the base */}
          <path
            filter="url(#audisCloudSoftMist)"
            fill="url(#audisCloudMistGrad)"
            d="M-60,240 C55,196 165,196 265,222 C370,182 495,184 595,218 C705,178 835,182 940,218 C1050,182 1175,186 1280,218 C1355,196 1425,200 1500,222 L1500,280 L-60,280 Z"
          />
          {/* Layer 3: Solid zero-gap anchor strip welded along the dividing line */}
          <rect x="-20" y="248" width="1480" height="24" fill={themeSurfaceHex} />
        </svg>
        <div
          aria-hidden="true"
          className="absolute inset-x-0 bottom-0 h-1.5 pointer-events-none z-10"
          style={{ backgroundColor: themeSurfaceHex }}
        />
      </div>

      {/* ========================================================================
          TABLET & PC 2-COLUMN SPLIT: CONTENUS / VIDÉOS (LEFT) | INFOS (RIGHT)
          PHONE (< md): INFOS TOP | CONTENUS BOTTOM
         ======================================================================== */}
      <div className="w-full max-w-7xl mx-auto flex flex-col md:grid md:grid-cols-12 md:gap-6 md:px-6 md:pt-5 md:items-start">
        <div className="order-1 md:order-2 md:col-span-5 lg:col-span-4 w-full md:rounded-3xl md:border md:border-zinc-800/80 md:bg-zinc-900/35 md:overflow-hidden md:sticky md:top-4">
      {/* ========================================================================
          LEFT-ALIGNED CIRCULAR AVATAR + IDENTITY ON CURRENT APP THEME SURFACE
         ======================================================================== */}
      <div className="relative z-20 -mt-14 sm:-mt-16 md:mt-0 md:pt-5 px-4">
        <div className="flex items-end gap-3.5">
          {/* Circular Avatar strictly on the LEFT */}
          <div className="relative shrink-0">
            <div
              className="w-24 h-24 sm:w-28 sm:h-28 rounded-full bg-zinc-900 shadow-lg overflow-hidden flex items-center justify-center border-4"
              style={{ borderColor: themeSurfaceHex }}
            >
              {avatarSrc ? (
                <img
                  src={avatarSrc}
                  alt={primaryDisplayName}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                <span className="text-3xl font-black text-zinc-400">
                  {primaryDisplayName.charAt(0).toUpperCase()}
                </span>
              )}
            </div>

            {/* Blue '+' circular upload button on bottom-right of avatar (owner ONLY) */}
            {!isPublicView && (
              <button
                type="button"
                onClick={() => {
                  if (isGuest) {
                    openAuthModal('Connectez-vous pour modifier votre photo de profil');
                    return;
                  }
                  avatarInputRef.current?.click();
                }}
                disabled={uploadingAvatar}
                aria-label="Changer la photo de profil"
                title="Changer la photo de profil"
                className="absolute bottom-0.5 right-0.5 w-7 h-7 rounded-full bg-sky-500 hover:bg-sky-400 border-2 flex items-center justify-center shadow-md cursor-pointer transition-transform active:scale-95"
                style={{ color: '#ffffff', borderColor: themeSurfaceHex }}
              >
                {uploadingAvatar ? <Loader2 size={13} className="animate-spin" /> : <Plus size={15} strokeWidth={3} />}
              </button>
            )}
          </div>

          {/* Name + Verified + Stars beside Name + @username */}
          <div className="flex-1 min-w-0 pb-1">
            <div className="flex items-center gap-1.5 flex-wrap">
              <h1 className="text-xl sm:text-2xl font-black tracking-tight text-white truncate">
                {primaryDisplayName}
              </h1>
              {isPro && (
                <span title="Membre Pro Vérifié" className="text-blue-400 shrink-0 inline-flex items-center">
                  <ShieldCheck size={17} strokeWidth={2.6} />
                </span>
              )}
              {earnedAmbBadge && (
                <span className="px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-400 text-[10px] font-black inline-flex items-center gap-1">
                  <Award size={10} />
                  <span>{earnedAmbBadge}</span>
                </span>
              )}
              {/* Étoiles & Avis à côté du nom (en privé et en public) */}
              <button
                type="button"
                onClick={() => {
                  setIsReviewsOpen(true);
                  setTimeout(() => {
                    reviewsPouchRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }, 80);
                }}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/35 text-amber-400 text-[11px] font-extrabold shrink-0 cursor-pointer hover:bg-amber-500/25 transition-colors"
                title="Voir les étoiles et avis"
              >
                <Star size={11} className="fill-amber-400 text-amber-400 shrink-0" />
                <span>
                  {liveRating.toFixed(1)} ({liveReviewCount} avis)
                </span>
              </button>
            </div>
            <p className="text-xs font-semibold text-zinc-400 truncate mt-0.5">
              @{rawHandle}
            </p>
          </div>
        </div>

        {/* Bio centered below identity (2-line clamp with ... Plus expand toggle) */}
        <div className="mt-3 text-center px-2">
          {activeProfile?.bio ? (
            <div className="max-w-md mx-auto">
              <p
                className={`text-[13px] text-zinc-300 leading-relaxed whitespace-pre-wrap break-words ${
                  isBioExpanded ? '' : 'line-clamp-2'
                }`}
              >
                {activeProfile.bio}
              </p>
              {(activeProfile.bio.length > 90 || activeProfile.bio.includes('\n')) && (
                <button
                  type="button"
                  onClick={() => setIsBioExpanded((prev) => !prev)}
                  className="mt-0.5 text-[11px] font-bold text-blue-400 hover:text-blue-300 transition-colors cursor-pointer"
                >
                  {isBioExpanded ? 'Réduire' : '... Plus'}
                </button>
              )}
            </div>
          ) : !isPublicView && !isGuest ? (
            <button
              type="button"
              onClick={() => setIsEditProfileOpen(true)}
              className="text-xs text-zinc-400 hover:text-zinc-200 transition-colors cursor-pointer"
            >
              + Ajouter une bio
            </button>
          ) : null}
        </div>

        {/* 3-Column Stats: Abonnements | Abonnés | J'aime (Video likes ONLY) */}
        <div className="mt-3.5 grid grid-cols-3 items-center max-w-md mx-auto text-center py-1.5">
          <button
            type="button"
            onClick={() => viewedUid && setFollowModalTab('following')}
            className="py-1 px-2 hover:bg-zinc-900 rounded-xl transition-colors cursor-pointer"
          >
            <span className="block text-[19px] font-black text-white leading-tight">
              {formatStatNumber(followCounts.followingCount)}
            </span>
            <span className="block text-[11px] font-medium text-zinc-400 mt-0.5">
              Abonnements
            </span>
          </button>

          <button
            type="button"
            onClick={() => viewedUid && setFollowModalTab('followers')}
            className="py-1 px-2 border-x border-zinc-800 hover:bg-zinc-900 transition-colors cursor-pointer"
          >
            <span className="block text-[19px] font-black text-white leading-tight">
              {formatStatNumber(followCounts.followersCount)}
            </span>
            <span className="block text-[11px] font-medium text-zinc-400 mt-0.5">
              Abonnés
            </span>
          </button>

          <div className="py-1 px-2" title="Total des J'aime reçus sur les vidéos et les lives">
            <span className="block text-[19px] font-black text-white leading-tight">
              {formatStatNumber(totalProfileLikes)}
            </span>
            <span className="block text-[11px] font-medium text-zinc-400 mt-0.5">
              J&apos;aime
            </span>
          </div>
        </div>

        {/* Liens du profil juste en bas des compteurs */}
        <ProfileLinksDisplay links={activeProfile?.links} align="center" />

        {/* Compact Action Row: Visitor actions in Public mode vs Owner actions in Private mode */}
        <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
          {isPublicView ? (
            <>
              <button
                type="button"
                onClick={handleFollowViewedUser}
                className={`px-4 py-2 rounded-xl text-xs font-extrabold flex items-center gap-1.5 transition-all cursor-pointer ${
                  isFollowingViewed
                    ? 'bg-zinc-900 border border-zinc-700 text-zinc-200 hover:bg-zinc-800'
                    : 'bg-blue-600 hover:bg-blue-500 shadow-sm'
                }`}
                style={!isFollowingViewed ? { color: '#ffffff' } : undefined}
              >
                {isFollowingViewed ? (
                  <>
                    <UserCheck size={14} className="text-emerald-400" />
                    <span>Abonné(e)</span>
                  </>
                ) : (
                  <>
                    <UserPlus size={14} />
                    <span>S&apos;abonner</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleContactViewedUser}
                disabled={contactingUser}
                className="px-4 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-white text-xs font-extrabold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
              >
                <MessageCircle size={14} className="text-blue-400" />
                <span>{contactingUser ? 'Ouverture...' : 'Message'}</span>
              </button>

              {(sortedProducts.length > 0 || isProAccountRole) && (
                <button
                  type="button"
                  onClick={() => {
                    setOwnerMediaTab('products');
                    setTimeout(() => {
                      contentsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }, 60);
                  }}
                  className="px-3.5 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Store size={14} className="text-emerald-400" />
                  <span>Boutique ({sortedProducts.length})</span>
                </button>
              )}
            </>
          ) : isGuest ? (
            <button
              type="button"
              onClick={() => openAuthModal('Connectez-vous à votre compte AUDIS')}
              className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-extrabold shadow-sm cursor-pointer transition-all"
              style={{ color: '#ffffff' }}
            >
              Se connecter
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setIsEditProfileOpen(true)}
                className="px-3.5 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-white text-xs font-bold transition-colors cursor-pointer"
              >
                Modifier profil
              </button>

              <button
                type="button"
                onClick={onOpenFinance}
                className="px-3.5 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-white text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Wallet size={13} className="text-zinc-300" />
                <span>FINANCE &amp; STATS</span>
              </button>

              {!isPro ? (
                <button
                  type="button"
                  onClick={() =>
                    onOpenSubscription
                      ? onOpenSubscription({ initialPack: 'pro_lifetime' })
                      : onOpenProCheckout
                        ? onOpenProCheckout()
                        : onOpenUploadPreuvePro?.('activation_3mois')
                  }
                  className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-extrabold flex items-center gap-1.5 transition-colors cursor-pointer"
                  style={{ color: '#ffffff' }}
                >
                  <Sparkles size={13} />
                  <span>Devenir PRO</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onOpenSubscription?.({ initialPack: 'pro_lifetime' })}
                  className="px-3.5 py-2 rounded-xl bg-sky-500/15 border border-sky-500/40 text-sky-400 text-xs font-extrabold flex items-center gap-1 cursor-pointer"
                >
                  <ShieldCheck size={13} />
                  <span>{isProLifetime ? 'PRO (À vie)' : `PRO (${remainingDays}j)`}</span>
                </button>
              )}

              {currentUser?.email === 'jokajoko141@gmail.com' && (
                <button
                  type="button"
                  onClick={onOpenAdminJoka}
                  className="px-3.5 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
                  style={{ color: '#ffffff' }}
                >
                  <ShieldCheck size={13} />
                  <span>Admin AUDIS</span>
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* ========================================================================
          PART 2: COLLAPSIBLE POUCHES ("POCHES PLIABLES") — COLLAPSED BY DEFAULT
          Public mode: Infos publiques -> Étoiles & Avis (NO Parrainage, NO Private info)
          Private mode: Mes infos -> Parrainage -> Étoiles & Avis (read-only)
         ======================================================================== */}
      {(!isGuest || isPublicView) && (
        <div className="mt-4 border-t border-zinc-800 divide-y divide-zinc-800">
          {/* 1. INFOS POUCH (Public shows ONLY public fields; Private includes locked Email/Phone) */}
          <div>
            <button
              type="button"
              onClick={() => setIsInfosOpen((prev) => !prev)}
              aria-expanded={isInfosOpen}
              className="w-full px-4 py-3 flex items-center justify-between hover:bg-zinc-900/60 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-full bg-blue-500/15 border border-blue-500/30 flex items-center justify-center text-blue-400 shrink-0">
                  <Info size={16} />
                </div>
                <div className="text-left min-w-0">
                  <span className="text-[13px] font-extrabold text-white block truncate">
                    {isPublicView ? 'Infos publiques' : 'Mes infos'}
                  </span>
                  <span className="text-[11px] text-zinc-400 block truncate">
                    {isProAccountRole ? 'Professionnel & Commerçant' : 'Compte Personnel'} •{' '}
                    {activeProfile?.city || activeProfile?.university || activeProfile?.campus || 'AUDIS'}
                  </span>
                </div>
              </div>

              <ChevronDown
                size={18}
                className={`text-zinc-400 transition-transform duration-300 ${
                  isInfosOpen ? 'rotate-180 text-white' : ''
                }`}
              />
            </button>

            <AnimatePresence initial={false}>
              {isInfosOpen && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.25, ease: 'easeInOut' }}
                  className="overflow-hidden"
                >
                  <div className="px-4 pb-4 pt-1 bg-zinc-900/40 space-y-2">
                    <div className="rounded-2xl bg-zinc-900 border border-zinc-800 divide-y divide-zinc-800 overflow-hidden">
                      {/* PUBLIC INFO ITEMS */}
                      <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          {isProAccountRole ? (
                            <Building2 size={15} className="text-amber-400 shrink-0" />
                          ) : (
                            <GraduationCap size={15} className="text-blue-400 shrink-0" />
                          )}
                          <div className="min-w-0">
                            <span className="text-[10px] font-semibold uppercase text-zinc-400 block">
                              Statut du compte
                            </span>
                            <span className="text-xs font-bold text-white block truncate">
                              {isProAccountRole ? 'Professionnel & Commerçant' : 'Compte Personnel'}
                            </span>
                          </div>
                        </div>
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-400 bg-emerald-500/15 px-2 py-0.5 rounded-full shrink-0">
                          <Eye size={10} />
                          <span>Public</span>
                        </span>
                      </div>

                      {isProAccountRole && activeProfile?.businessCategory && (
                        <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <ShoppingBag size={15} className="text-zinc-400 shrink-0" />
                            <div className="min-w-0">
                              <span className="text-[10px] font-semibold uppercase text-zinc-400 block">
                                Catégorie commerciale
                              </span>
                              <span className="text-xs font-bold text-white block truncate">
                                {activeProfile.businessCategory}
                              </span>
                            </div>
                          </div>
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-400 bg-emerald-500/15 px-2 py-0.5 rounded-full shrink-0">
                            <Eye size={10} />
                            <span>Public</span>
                          </span>
                        </div>
                      )}

                      {(activeProfile?.university || activeProfile?.campus || activeProfile?.city) && (
                        <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <MapPin size={15} className="text-purple-400 shrink-0" />
                            <div className="min-w-0">
                              <span className="text-[10px] font-semibold uppercase text-zinc-400 block">
                                {isProAccountRole ? 'Ville / Localisation' : 'Établissement & Ville'}
                              </span>
                              <span className="text-xs font-bold text-white block truncate">
                                {[activeProfile?.university || activeProfile?.campus, activeProfile?.city]
                                  .filter(Boolean)
                                  .join(' • ')}
                              </span>
                            </div>
                          </div>
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-400 bg-emerald-500/15 px-2 py-0.5 rounded-full shrink-0">
                            <Eye size={10} />
                            <span>Public</span>
                          </span>
                        </div>
                      )}

                      {activeProfile?.faculty && !isProAccountRole && (
                        <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <GraduationCap size={15} className="text-blue-400 shrink-0" />
                            <div className="min-w-0">
                              <span className="text-[10px] font-semibold uppercase text-zinc-400 block">
                                Faculté / Filière
                              </span>
                              <span className="text-xs font-bold text-white block truncate">
                                {activeProfile.faculty}
                              </span>
                            </div>
                          </div>
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-400 bg-emerald-500/15 px-2 py-0.5 rounded-full shrink-0">
                            <Eye size={10} />
                            <span>Public</span>
                          </span>
                        </div>
                      )}

                      {/* PRIVATE OWNER-ONLY FIELDS (STRICTLY HIDDEN IN PUBLIC MODE) */}
                      {!isPublicView && isOwner && currentUser?.email && (
                        <div className="px-3.5 py-2.5 flex items-center justify-between gap-2 bg-zinc-950/60">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <Mail size={15} className="text-zinc-400 shrink-0" />
                            <div className="min-w-0">
                              <span className="text-[10px] font-semibold uppercase text-zinc-400 block">
                                Adresse e-mail
                              </span>
                              <span className="text-xs font-bold text-white block truncate">
                                {currentUser.email}
                              </span>
                            </div>
                          </div>
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-zinc-300 bg-zinc-800 px-2 py-0.5 rounded-full shrink-0">
                            <Lock size={10} />
                            <span>Privé</span>
                          </span>
                        </div>
                      )}

                      {!isPublicView && isOwner && (activeProfile?.moneyNumber || activeProfile?.phone) && (
                        <div className="px-3.5 py-2.5 flex items-center justify-between gap-2 bg-zinc-950/60">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <Phone size={15} className="text-zinc-400 shrink-0" />
                            <div className="min-w-0">
                              <span className="text-[10px] font-semibold uppercase text-zinc-400 block">
                                Numéro Mobile Money / Téléphone
                              </span>
                              <span className="text-xs font-bold text-white font-mono block truncate">
                                {activeProfile.moneyNumber || activeProfile.phone}
                              </span>
                            </div>
                          </div>
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-zinc-300 bg-zinc-800 px-2 py-0.5 rounded-full shrink-0">
                            <Lock size={10} />
                            <span>Privé</span>
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* 2. COMBINED REFERRAL POUCH — OWNER PRIVATE MODE ONLY */}
          {!isPublicView && !isGuest && (
            <div>
              <button
                type="button"
                onClick={() => setIsReferralOpen((prev) => !prev)}
                aria-expanded={isReferralOpen}
                className="w-full px-4 py-3 flex items-center justify-between hover:bg-zinc-900/60 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-full bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0">
                    <Gift size={16} />
                  </div>
                  <div className="text-left min-w-0">
                    <span className="text-[13px] font-extrabold text-white block truncate">
                      Parrainage &amp; Code Parrain
                    </span>
                    <span className="text-[11px] text-zinc-400 block truncate">
                      {referrals.length} {referrals.length > 1 ? 'filleuls' : 'filleul'} • Code {myReferralCode}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {!userProfile?.parrainId && (
                    <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-400 border border-amber-500/30 text-[10px] font-bold">
                      Bonus
                    </span>
                  )}
                  <ChevronDown
                    size={18}
                    className={`text-zinc-400 transition-transform duration-300 ${
                      isReferralOpen ? 'rotate-180 text-white' : ''
                    }`}
                  />
                </div>
              </button>

              <AnimatePresence initial={false}>
                {isReferralOpen && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.25, ease: 'easeInOut' }}
                    className="overflow-hidden"
                  >
                    <div className="px-4 pb-4 pt-1 space-y-3 bg-zinc-900/40">
                      {/* Sub-block A: J'ai un code parrain */}
                      {!userProfile?.parrainId ? (
                        <div className="p-3.5 rounded-2xl bg-zinc-900 border border-amber-500/30 space-y-2.5">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-extrabold text-white">
                              J&apos;ai un code parrain
                            </span>
                            <span className="text-[10px] font-bold text-amber-400 bg-amber-500/15 px-2 py-0.5 rounded-full">
                              +3 annonces boostées
                            </span>
                          </div>
                          <p className="text-[11px] text-zinc-300 leading-relaxed">
                            Entrez le code ou l&apos;ID de votre parrain pour activer votre badge Nouveau - Parrainé.
                          </p>

                          {claimError && (
                            <div className="p-2 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-400 text-xs flex items-center gap-1.5">
                              <AlertCircle size={14} className="shrink-0" />
                              <span>{claimError}</span>
                            </div>
                          )}
                          {claimSuccess && (
                            <div className="p-2 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-xs flex items-center gap-1.5">
                              <CheckCircle size={14} className="shrink-0" />
                              <span>{claimSuccess}</span>
                            </div>
                          )}

                          <form onSubmit={handleClaimReferral} className="flex items-center gap-2">
                            <input
                              type="text"
                              placeholder="Code ou ID (ex: GRACE23)"
                              value={lateReferralCode}
                              onChange={(e) => {
                                setLateReferralCode(e.target.value.toUpperCase());
                                if (claimError) setClaimError(null);
                              }}
                              className="flex-1 min-w-0 px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-xl text-xs text-white font-mono uppercase focus:outline-none focus:border-amber-500"
                            />
                            <button
                              type="submit"
                              disabled={claiming || !lateReferralCode.trim()}
                              className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-extrabold text-xs disabled:opacity-50 cursor-pointer flex items-center gap-1"
                            >
                              <Check size={13} />
                              <span>{claiming ? '...' : 'Valider'}</span>
                            </button>
                          </form>
                        </div>
                      ) : (
                        <div className="p-3 rounded-2xl bg-zinc-900 border border-emerald-500/30 flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <CheckCircle size={16} className="text-emerald-400 shrink-0" />
                            <div>
                              <span className="text-[10px] uppercase font-bold text-zinc-400 block">
                                Parrainage validé
                              </span>
                              <span className="text-xs font-bold text-white">
                                Parrainé(e) par {userProfile.parrainCode || 'AUDIS'}
                              </span>
                            </div>
                          </div>
                          {isReferredStudent && (
                            <span className="text-[10px] font-bold text-emerald-400 bg-emerald-500/15 px-2 py-0.5 rounded-full">
                              Actif
                            </span>
                          )}
                        </div>
                      )}

                      {/* Sub-block B: Mon Parrainage */}
                      <div className="p-3.5 rounded-2xl bg-zinc-900 border border-zinc-800 space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <div className="p-2.5 rounded-xl bg-zinc-950 border border-zinc-800 flex items-center justify-between">
                            <div>
                              <span className="text-[10px] uppercase font-semibold text-zinc-400 block">
                                Mon Code Parrain
                              </span>
                              <span className="text-sm font-black text-amber-400 font-mono">
                                {myReferralCode}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={handleCopyCode}
                              className="px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                            >
                              {copiedCode ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
                              <span>{copiedCode ? 'Copié' : 'Copier'}</span>
                            </button>
                          </div>

                          <div className="p-2.5 rounded-xl bg-zinc-950 border border-zinc-800 flex items-center justify-between">
                            <div className="min-w-0 pr-2">
                              <span className="text-[10px] uppercase font-semibold text-zinc-400 block">
                                Mon ID Parrain
                              </span>
                              <span className="text-xs font-bold text-zinc-300 font-mono truncate block max-w-[130px]">
                                {currentUser?.uid}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={handleCopyId}
                              className="shrink-0 px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                            >
                              {copiedId ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
                              <span>{copiedId ? 'Copié' : 'Copier'}</span>
                            </button>
                          </div>
                        </div>

                        <div className="p-2.5 rounded-xl bg-zinc-950 border border-zinc-800 flex items-center gap-2">
                          <span className="flex-1 min-w-0 text-[11px] font-mono text-zinc-400 truncate">
                            {referralLink}
                          </span>
                          <button
                            type="button"
                            onClick={handleCopyLink}
                            className="shrink-0 px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                          >
                            {copiedLink ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
                            <span>{copiedLink ? 'Copié' : 'Lien'}</span>
                          </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={handleShareWhatsApp}
                            className="py-2.5 px-3 rounded-xl bg-[#25D366] hover:bg-[#20ba5a] font-black text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                            style={{ color: '#ffffff' }}
                          >
                            <MessageCircle size={15} className="fill-white" />
                            <span>Partager sur WhatsApp</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setShowAmbassadorHub(true)}
                            className="py-2.5 px-3 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-400 font-black text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <Award size={15} className="text-amber-400" />
                            <span>Espace Ambassadeurs</span>
                          </button>
                        </div>

                        {/* Filleuls list */}
                        <div className="pt-1 space-y-1.5">
                          <div className="flex items-center justify-between text-[11px] text-zinc-400 font-semibold">
                            <span>Mes filleuls ({referrals.length})</span>
                            <span>
                              Validés : <strong className="text-white">{validatedReferrals.length}</strong> •{' '}
                              <strong className="text-amber-400">
                                {Math.max(0, userProfile?.totalPoints ?? userProfile?.reputationPoints ?? 0)} pts
                              </strong>
                            </span>
                          </div>

                          {loadingReferrals ? (
                            <div className="h-10 rounded-xl bg-zinc-800 animate-pulse" />
                          ) : referrals.length > 0 ? (
                            <div className="space-y-1.5 max-h-44 overflow-y-auto no-scrollbar">
                              {referrals.map((refItem) => (
                                <div
                                  key={refItem.id}
                                  className="p-2 rounded-xl bg-zinc-950 border border-zinc-800 flex items-center justify-between gap-2"
                                >
                                  <div className="flex items-center gap-2 min-w-0">
                                    {refItem.filleulPhoto ? (
                                      <img
                                        src={refItem.filleulPhoto}
                                        alt={refItem.filleulName}
                                        className="w-7 h-7 rounded-full object-cover shrink-0"
                                      />
                                    ) : (
                                      <div className="w-7 h-7 rounded-full bg-blue-600 flex items-center justify-center text-[11px] font-bold shrink-0" style={{ color: '#ffffff' }}>
                                        {refItem.filleulName?.charAt(0) || 'F'}
                                      </div>
                                    )}
                                    <span className="text-xs font-bold text-white truncate">
                                      {refItem.filleulName}
                                    </span>
                                  </div>
                                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 shrink-0">
                                    {refItem.statut === 'valide' || refItem.status === 'validated'
                                      ? 'Validé'
                                      : refItem.statut === 'actif'
                                        ? 'Actif'
                                        : 'Inscrit'}
                                  </span>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <p className="text-[11px] text-zinc-400 text-center py-2">
                              Aucun filleul pour le moment. Partagez votre lien !
                            </p>
                          )}
                        </div>
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )}

          {/* 2b. FINANCE BUTTON (Directly below Parrainage pouch, before Étoiles & Avis) */}
          {!isPublicView && !isGuest && onOpenFinance && (
            <button
              type="button"
              onClick={onOpenFinance}
              className="w-full px-4 py-3 flex items-center justify-between hover:bg-zinc-900/60 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-full bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
                  <Wallet size={16} />
                </div>
                <div className="text-left min-w-0">
                  <span className="text-[13px] font-extrabold text-white block truncate">
                    FINANCE &amp; STATS
                  </span>
                  <span className="text-[11px] text-zinc-400 block truncate">
                    Statistiques pro, vues, commandes &amp; suivi
                  </span>
                </div>
              </div>

              <ChevronRight size={18} className="text-zinc-400 shrink-0" />
            </button>
          )}

          {/* 3. STARS & REVIEWS POUCH ("Étoiles & Avis" — after Infos in Public, below Parrainage in Private) */}
          <div ref={reviewsPouchRef}>
            <button
              type="button"
              onClick={() => setIsReviewsOpen((prev) => !prev)}
              aria-expanded={isReviewsOpen}
              className="w-full px-4 py-3 flex items-center justify-between hover:bg-zinc-900/60 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-full bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0">
                  <Star size={16} className="fill-amber-400" />
                </div>
                <div className="text-left min-w-0">
                  <span className="text-[13px] font-extrabold text-white block truncate">
                    Étoiles &amp; Avis ({liveReviewCount})
                  </span>
                  <span className="text-[11px] text-zinc-400 block truncate">
                    {liveReviewCount > 0
                      ? `Note moyenne : ★ ${liveRating.toFixed(1)} / 5`
                      : isPublicView
                        ? 'Soyez le premier à noter ce profil'
                        : 'Aucun avis reçu pour le moment'}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-400 border border-amber-500/30 text-[11px] font-black">
                  ★ {liveRating.toFixed(1)}
                </span>
                <ChevronDown
                  size={18}
                  className={`text-zinc-400 transition-transform duration-300 ${
                    isReviewsOpen ? 'rotate-180 text-white' : ''
                  }`}
                />
              </div>
            </button>

            <AnimatePresence initial={false}>
              {isReviewsOpen && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.25, ease: 'easeInOut' }}
                  className="overflow-hidden"
                >
                  <div className="px-4 pb-4 pt-1 bg-zinc-900/40 space-y-3">
                    {/* Summary Strip */}
                    <div className="p-3 rounded-2xl bg-zinc-900 border border-zinc-800 flex items-center justify-between">
                      <div className="flex items-center gap-2.5">
                        <span className="text-2xl font-black text-amber-400 font-mono">
                          {liveRating.toFixed(1)}
                        </span>
                        <div>
                          <div className="flex items-center gap-0.5">
                            {[1, 2, 3, 4, 5].map((s) => (
                              <Star
                                key={s}
                                size={13}
                                className={
                                  s <= Math.round(liveRating)
                                    ? 'fill-amber-400 text-amber-400'
                                    : 'text-zinc-700'
                                }
                              />
                            ))}
                          </div>
                          <span className="text-[11px] text-zinc-400 block mt-0.5">
                            {liveReviewCount} {liveReviewCount > 1 ? 'avis vérifiés' : 'avis vérifié'}
                          </span>
                        </div>
                      </div>
                      {!isPublicView && (
                        <span className="px-2.5 py-1 rounded-full bg-zinc-800 text-zinc-300 text-[10px] font-bold">
                          Lecture seule
                        </span>
                      )}
                    </div>

                    {/* Interactive Rating Form — PUBLIC VIEWER MODE ONLY */}
                    {isPublicView && (
                      <form
                        onSubmit={handlePostSellerReview}
                        className="p-3.5 rounded-2xl bg-zinc-900 border border-zinc-800 space-y-3"
                      >
                        <div className="flex items-center justify-between">
                          <h4 className="text-xs font-extrabold text-white flex items-center gap-1.5">
                            <PenLine size={13} className="text-amber-400" />
                            <span>
                              {existingSellerReview
                                ? 'Modifier votre note & avis'
                                : 'Noter ce profil'}
                            </span>
                          </h4>
                          {existingSellerReview && (
                            <span className="text-[10px] text-emerald-400 bg-emerald-500/15 px-2 py-0.5 rounded-full border border-emerald-500/30 font-semibold">
                              Déjà noté
                            </span>
                          )}
                        </div>

                        {reviewSuccessMessage && (
                          <div className="p-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-xs flex items-center gap-1.5">
                            <CheckCircle size={14} className="shrink-0" />
                            <span>{reviewSuccessMessage}</span>
                          </div>
                        )}

                        {reviewError && (
                          <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-400 text-xs flex items-center gap-1.5">
                            <AlertCircle size={14} className="shrink-0" />
                            <span>{reviewError}</span>
                          </div>
                        )}

                        <div className="p-2.5 rounded-xl bg-zinc-950 border border-zinc-800 flex items-center justify-between">
                          <div className="flex items-center gap-1">
                            {[1, 2, 3, 4, 5].map((starVal) => (
                              <button
                                key={starVal}
                                type="button"
                                onClick={() => {
                                  if (!currentUser) {
                                    openAuthModal('Connectez-vous pour noter ce profil');
                                    return;
                                  }
                                  setUserRating(starVal);
                                  setReviewError(null);
                                }}
                                className="p-1 cursor-pointer transition-transform hover:scale-115"
                                title={`${starVal} étoile${starVal > 1 ? 's' : ''}`}
                              >
                                <Star
                                  size={22}
                                  className={
                                    starVal <= userRating
                                      ? 'text-amber-400 fill-amber-400'
                                      : 'text-zinc-600 hover:text-zinc-400'
                                  }
                                />
                              </button>
                            ))}
                          </div>
                          <span className="text-xs font-extrabold text-amber-400 font-mono">
                            {userRating > 0 ? `${userRating} / 5` : 'Choisir'}
                          </span>
                        </div>

                        <textarea
                          value={commentText}
                          onChange={(e) => {
                            setCommentText(e.target.value);
                            if (reviewError) setReviewError(null);
                          }}
                          placeholder="Écrivez votre avis..."
                          rows={2}
                          maxLength={500}
                          className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-xl text-white placeholder-zinc-500 focus:outline-none focus:border-amber-500 resize-none"
                        />

                        <button
                          type="submit"
                          disabled={submittingReview}
                          className="w-full py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-black text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50"
                        >
                          <Star size={13} className="fill-black" />
                          <span>
                            {submittingReview
                              ? 'Publication...'
                              : existingSellerReview
                                ? 'Mettre à jour mon avis'
                                : 'Publier mon avis'}
                          </span>
                        </button>
                      </form>
                    )}

                    {/* Optional Filter Tabs when both shop & service reviews exist */}
                    {reviews.length > 0 && serviceReviewsOnly.length > 0 && sellerReviewsOnly.length > 0 && (
                      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                        {(
                          [
                            { id: 'all', label: `Tous (${reviews.length})` },
                            { id: 'seller', label: `Profil (${sellerReviewsOnly.length})` },
                            { id: 'services', label: `Produits (${serviceReviewsOnly.length})` }
                          ] as const
                        ).map((f) => (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() => setReviewFilter(f.id)}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-colors shrink-0 ${
                              reviewFilter === f.id
                                ? 'bg-blue-600 text-white'
                                : 'bg-zinc-900 border border-zinc-800 text-zinc-400 hover:text-white'
                            }`}
                          >
                            {f.label}
                          </button>
                        ))}
                      </div>
                    )}

                    {/* Reviews List (Sorted Newest First — photo, name, stars, text, date) */}
                    {displayedReviews.length > 0 ? (
                      <div className="space-y-2 max-h-80 overflow-y-auto no-scrollbar">
                        {displayedReviews.map((rev) => {
                          const raterPhoto = getWorkerMediaUrl(rev.buyerPhoto, currentUser?.uid);
                          const revMs = parseTimestampMs(rev.createdAt);
                          const revDateLabel = revMs
                            ? new Date(revMs).toLocaleDateString('fr-FR', {
                                day: 'numeric',
                                month: 'short',
                                year: 'numeric'
                              })
                            : '';
                          return (
                            <div
                              key={rev.id}
                              className="p-3 rounded-2xl bg-zinc-900 border border-zinc-800 space-y-1.5"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2 min-w-0">
                                  {raterPhoto ? (
                                    <img
                                      src={raterPhoto}
                                      alt={rev.buyerName}
                                      referrerPolicy="no-referrer"
                                      className="w-7 h-7 rounded-full object-cover bg-zinc-800 shrink-0"
                                    />
                                  ) : (
                                    <div className="w-7 h-7 rounded-full bg-zinc-800 flex items-center justify-center text-[11px] font-bold text-zinc-300 shrink-0">
                                      {rev.buyerName?.charAt(0)?.toUpperCase() || 'M'}
                                    </div>
                                  )}
                                  <div className="min-w-0">
                                    <span className="text-xs font-bold text-white block truncate">
                                      {rev.buyerName || 'Membre AUDIS'}
                                    </span>
                                    {revDateLabel && (
                                      <span className="text-[10px] text-zinc-400 block">
                                        {revDateLabel}
                                      </span>
                                    )}
                                  </div>
                                </div>

                                <div className="flex items-center gap-0.5 shrink-0">
                                  {[1, 2, 3, 4, 5].map((s) => (
                                    <Star
                                      key={s}
                                      size={11}
                                      className={
                                        s <= rev.rating
                                          ? 'fill-amber-400 text-amber-400'
                                          : 'text-zinc-700'
                                      }
                                    />
                                  ))}
                                </div>
                              </div>

                              {rev.serviceTitle && (
                                <span className="inline-block px-2 py-0.5 rounded bg-blue-500/10 border border-blue-500/20 text-[10px] text-blue-300 font-medium truncate max-w-full">
                                  Produit : {rev.serviceTitle}
                                </span>
                              )}

                              <p className="text-xs text-zinc-300 leading-relaxed break-words">
                                {rev.comment}
                              </p>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="py-5 px-3 text-center rounded-2xl bg-zinc-900 border border-zinc-800">
                        <p className="text-xs text-zinc-400">
                          Aucun avis pour le moment, sois le premier à noter
                        </p>
                      </div>
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      )}
        </div>

      {/* ========================================================================
          PARTS 1 & 4: MES CONTENUS & BOOST PRO (or CONTENUS in Public) — EDGE-TO-EDGE
         ======================================================================== */}
      {(!isGuest || isPublicView) && (
        <div ref={contentsSectionRef} className="order-2 md:order-1 md:col-span-7 lg:col-span-8 mt-2 md:mt-0 border-t md:border md:rounded-3xl md:overflow-hidden border-zinc-800 w-full flex-1 flex flex-col">
          {/* Minimal Edge-to-Edge Header Bar */}
          <div className="px-4 py-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <Sparkles size={15} className="text-blue-400 shrink-0" />
              <h2 className="text-xs font-black uppercase tracking-wider text-white truncate">
                {isPublicView ? 'Contenus' : 'Mes Contenus & Boost PRO'}
              </h2>
            </div>

            {!isPublicView && (
              <button
                type="button"
                disabled={boostingId === 'ALL'}
                onClick={() => {
                  if (freeProBonus.active) {
                    handleFreeProBoost('whole_account');
                  } else if (accountBoost.active || boostStatus.all) {
                    handleBoostAllVideos();
                  } else {
                    onOpenSubscription?.({
                      initialPack: 'boost',
                      initialBoostScope: 'whole_account',
                      initialBoostDays: 30
                    });
                  }
                }}
                className={`shrink-0 px-2.5 py-1.5 rounded-full text-[11px] font-extrabold flex items-center gap-1 cursor-pointer transition-all ${
                  accountBoost.active || boostStatus.all || freeProBonus.active
                    ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
                    : 'bg-amber-400 hover:bg-amber-300 text-black'
                }`}
              >
                <Flame size={12} />
                <span>
                  {boostingId === 'ALL'
                    ? 'Activation...'
                    : freeProBonus.active
                      ? `Boost Pro Gratuit (${freeProBonus.daysLeft}j)`
                      : accountBoost.active || boostStatus.all
                        ? `Boost actif (${accountBoost.daysLeft || 30}j)`
                        : 'Booster tout'}
                </span>
              </button>
            )}
          </div>

          {!isPublicView && boostFeedback && (
            <div
              className={`mx-4 mb-2 p-2.5 rounded-xl text-xs flex items-center justify-between gap-2 ${
                boostFeedback.type === 'ok'
                  ? 'bg-emerald-500/15 border border-emerald-500/30 text-emerald-400'
                  : 'bg-rose-500/15 border border-rose-500/30 text-rose-400'
              }`}
            >
              <span>{boostFeedback.text}</span>
              <button
                type="button"
                onClick={() => setBoostFeedback(null)}
                className="text-zinc-400 hover:text-white cursor-pointer"
              >
                <X size={13} />
              </button>
            </div>
          )}

          {/* PART 4: Single-line Horizontal Swipeable Tabs (Tout | Vidéos | Musiques | Produits | Lives) */}
          <div className="w-full border-b border-zinc-800 overflow-x-auto no-scrollbar">
            <div className="flex items-center whitespace-nowrap min-w-full px-2">
              {(
                [
                  { id: 'all', label: 'Tout', count: sortedAllContent.length, icon: Sparkles },
                  { id: 'videos', label: 'Vidéos', count: sortedVideos.length, icon: Video },
                  { id: 'musics', label: 'Musiques', count: sortedMusics.length, icon: Music2 },
                  { id: 'products', label: 'Produits', count: sortedProducts.length, icon: ShoppingBag },
                  { id: 'lives', label: 'Lives', count: sortedLives.length, icon: Radio }
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = ownerMediaTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setOwnerMediaTab(tab.id)}
                    className={`relative shrink-0 px-4 py-2.5 text-xs flex items-center gap-1.5 transition-colors cursor-pointer ${
                      active
                        ? isLightTheme
                          ? 'font-black text-slate-950'
                          : 'font-black text-white'
                        : isLightTheme
                          ? 'font-semibold text-slate-600 hover:text-slate-950'
                          : 'font-semibold text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    <Icon size={14} />
                    <span>
                      {tab.label} ({tab.count})
                    </span>
                    {active && (
                      <span
                        className="absolute bottom-0 inset-x-3 h-[2.5px] rounded-full"
                        style={{ backgroundColor: isLightTheme ? '#0f172a' : '#ffffff' }}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* EDGE-TO-EDGE INFINITE CONTENT FEED (NO OUTER FRAME) */}
          {loadingOwnerMedia && loadingServices && activeFeedItems.length === 0 ? (
            <div className="grid grid-cols-3 lg:grid-cols-4 gap-[2px] w-full">
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <div key={n} className="aspect-[3/4] bg-zinc-900 animate-pulse" />
              ))}
            </div>
          ) : (mediaOfflineError || !isOnline) && activeFeedItems.length === 0 ? (
            <div className="py-12 px-6 text-center space-y-3">
              <div className="w-12 h-12 mx-auto rounded-2xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center text-rose-500">
                <WifiOff size={20} />
              </div>
              <p className="text-xs font-bold max-w-xs mx-auto">{OFFLINE_ERROR_MESSAGE}</p>
              <button
                type="button"
                onClick={async () => {
                  const ok = await recheck();
                  if (ok && viewedUid) {
                    setMediaOfflineError(false);
                    loadOwnerWorkerMedia(viewedUid, isPublicView);
                  }
                }}
                className="px-4 py-2 rounded-full bg-blue-600 hover:bg-blue-500 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                style={{ color: '#ffffff' }}
              >
                <RefreshCw size={13} />
                <span>Réessayer</span>
              </button>
            </div>
          ) : activeFeedItems.length === 0 ? (
            <div className="py-14 px-6 text-center space-y-3">
              <p className="text-xs font-medium text-zinc-400">
                {ownerMediaTab === 'all' && 'Aucune publication pour le moment.'}
                {ownerMediaTab === 'videos' && 'Aucune vidéo publiée pour le moment.'}
                {ownerMediaTab === 'musics' && 'Aucune musique publiée pour le moment.'}
                {ownerMediaTab === 'products' && 'Aucun produit publié pour le moment.'}
                {ownerMediaTab === 'lives' && 'Aucun live archivé pour le moment.'}
              </p>
              {!isPublicView && (
                <button
                  type="button"
                  onClick={onOpenPublish}
                  className="px-4 py-2 rounded-full bg-blue-600 hover:bg-blue-500 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  style={{ color: '#ffffff' }}
                >
                  <Plus size={14} />
                  <span>Publier un contenu</span>
                </button>
              )}
            </div>
          ) : ownerMediaTab === 'musics' ? (
            /* Clean edge-to-edge music list */
            <div className="w-full divide-y divide-zinc-800">
              {displayedItems.map((entry) => {
                if (entry.feedType !== 'music') return null;
                const music = entry.music;
                const isPlayingTrack = playingMusicId === music.id;
                return (
                  <div
                    key={entry.uid}
                    className="px-4 py-3 flex items-center gap-3 hover:bg-zinc-900/50 transition-colors"
                  >
                    <div className="w-12 h-12 rounded-xl overflow-hidden bg-zinc-900 border border-zinc-800 shrink-0 flex items-center justify-center">
                      {music.photoUrl ? (
                        <img
                          src={music.photoUrl}
                          alt={music.artistName}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Music2 size={18} className="text-purple-400" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-extrabold text-white truncate">{music.title}</p>
                      <p className="text-[11px] text-zinc-400 truncate">
                        {music.artistName}
                        {music.duration ? ` • ${formatMusicDuration(music.duration)}` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleToggleProfileMusicPreview(music)}
                      className={`w-9 h-9 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
                        isPlayingTrack
                          ? 'bg-purple-600'
                          : 'bg-zinc-800 hover:bg-zinc-700 text-white'
                      }`}
                      style={isPlayingTrack ? { color: '#ffffff' } : undefined}
                      title={isPlayingTrack ? 'Pause' : 'Écouter'}
                    >
                      {isPlayingTrack ? (
                        <Pause size={14} />
                      ) : (
                        <Play size={14} className="translate-x-0.5" />
                      )}
                    </button>
                    {!isPublicView && (
                      <button
                        type="button"
                        disabled={deletingMediaId === music.id}
                        onClick={() => handleDeleteMyMusic(music)}
                        className="p-2 rounded-full bg-zinc-900 border border-zinc-800 hover:bg-rose-500/20 text-zinc-400 hover:text-rose-400 transition-colors cursor-pointer"
                        title="Supprimer cette musique"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          ) : ownerMediaTab === 'products' ? (
            /* Clean edge-to-edge products feed (owner gets status toggle; public sees grid tiles) */
            <div className="w-full">
              <div className="grid grid-cols-3 lg:grid-cols-4 gap-[2px] w-full">
                {displayedItems.map((entry) => renderGridTile(entry))}
              </div>
              {!isPublicView && myServices.length > 0 && (
                <div className="divide-y divide-zinc-800 border-t border-zinc-800 mt-1">
                  {displayedItems
                    .filter(
                      (e): e is Extract<UnifiedFeedItem, { feedType: 'service_product' }> =>
                        e.feedType === 'service_product'
                    )
                    .map(({ service }) => (
                      <div
                        key={`status_${service.id}`}
                        onClick={() => onSelectService(service.id)}
                        className="px-4 py-2.5 flex items-center justify-between gap-2 hover:bg-zinc-900/50 cursor-pointer"
                      >
                        <span className="text-xs font-bold text-white truncate flex-1">
                          {service.title}
                        </span>
                        <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                          {(['en_cours', 'en_pause', 'termine'] as const).map((st) => {
                            const active =
                              st === 'en_cours'
                                ? service.status === 'en_cours' || service.status === 'actif' || !service.status
                                : service.status === st;
                            const label =
                              st === 'en_cours' ? 'En cours' : st === 'en_pause' ? 'Pause' : 'Terminé';
                            return (
                              <button
                                key={st}
                                type="button"
                                onClick={(e) => handleUpdateServiceStatus(service.id, st, e)}
                                className={`px-2 py-1 rounded-lg text-[10px] font-bold cursor-pointer transition-colors ${
                                  active
                                    ? st === 'en_cours'
                                      ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
                                      : st === 'en_pause'
                                        ? 'bg-zinc-700 text-white border border-zinc-600'
                                        : 'bg-rose-500/20 text-rose-400 border border-rose-500/40'
                                    : 'bg-zinc-900 text-zinc-400 border border-zinc-800 hover:text-white'
                                }`}
                              >
                                {label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                </div>
              )}
            </div>
          ) : (
            /* "Tout" / "Vidéos" / "Lives" — Edge-to-edge 3-column TikTok grid */
            <div className="grid grid-cols-3 lg:grid-cols-4 gap-[2px] w-full">
              {displayedItems.map((entry) => renderGridTile(entry))}
            </div>
          )}

          {/* Infinite Scroll Sentinel */}
          {hasMoreItems && (
            <div
              ref={loadMoreSentinelRef}
              className="w-full py-5 flex items-center justify-center text-zinc-400"
            >
              <Loader2 size={20} className="animate-spin" />
            </div>
          )}
        </div>
      )}
      </div>

      {/* ========================================================================
          MODALS & DRAWERS
         ======================================================================== */}

      {/* 1. IN-APP EDIT PROFILE MODAL (triggered by floating Pencil icon on cover) */}
      <AnimatePresence>
        {isEditProfileOpen && (
          <div
            className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
            onClick={() => setIsEditProfileOpen(false)}
          >
            <motion.div
              initial={{ y: 40, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 40, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md bg-zinc-900 border border-zinc-800 text-zinc-100 rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden max-h-[88vh] flex flex-col"
            >
              <div className="px-5 py-4 border-b border-zinc-800 flex items-center justify-between">
                <h3 className="text-base font-black text-white">Modifier le profil</h3>
                <button
                  type="button"
                  onClick={() => setIsEditProfileOpen(false)}
                  className="p-1.5 rounded-full bg-zinc-800 hover:bg-zinc-700 text-zinc-300 cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleSaveEditProfile} className="p-5 space-y-3.5 overflow-y-auto">
                <div>
                  <label className="block text-[11px] font-bold text-zinc-400 mb-1">
                    Nom affiché
                  </label>
                  <input
                    type="text"
                    value={editDisplayName}
                    onChange={(e) => setEditDisplayName(e.target.value)}
                    required
                    className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white focus:outline-none focus:border-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-zinc-400 mb-1">
                    Nom d&apos;utilisateur (@)
                  </label>
                  <input
                    type="text"
                    value={editUsername}
                    onChange={(e) => setEditUsername(e.target.value.replace(/\s+/g, ''))}
                    placeholder="ex: audis_createur"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white focus:outline-none focus:border-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-zinc-400 mb-1">
                    Biographie
                  </label>
                  <textarea
                    value={editBio}
                    onChange={(e) => setEditBio(e.target.value)}
                    rows={3}
                    placeholder="Parlez de vous ou de votre activité..."
                    className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white focus:outline-none focus:border-blue-500 resize-none"
                  />
                </div>

                {isProAccountRole ? (
                  <>
                    <div>
                      <label className="block text-[11px] font-bold text-zinc-400 mb-1">
                        Nom de la boutique / entreprise
                      </label>
                      <input
                        type="text"
                        value={editBusinessName}
                        onChange={(e) => setEditBusinessName(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white focus:outline-none focus:border-blue-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-zinc-400 mb-1">
                        Catégorie commerciale
                      </label>
                      <select
                        value={editBusinessCategory}
                        onChange={(e) => setEditBusinessCategory(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white focus:outline-none focus:border-blue-500"
                      >
                        {PRO_BUSINESS_CATEGORIES.map((cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </select>
                    </div>
                  </>
                ) : (
                  <>
                    <div>
                      <label className="block text-[11px] font-bold text-zinc-400 mb-1">
                        Université / Établissement
                      </label>
                      <input
                        type="text"
                        value={editUniversity}
                        onChange={(e) => setEditUniversity(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white focus:outline-none focus:border-blue-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-zinc-400 mb-1">
                        Faculté / Promotion
                      </label>
                      <input
                        type="text"
                        value={editFaculty}
                        onChange={(e) => setEditFaculty(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white focus:outline-none focus:border-blue-500"
                      />
                    </div>
                  </>
                )}

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-bold text-zinc-400 mb-1">Ville</label>
                    <input
                      type="text"
                      value={editCity}
                      onChange={(e) => setEditCity(e.target.value)}
                      placeholder="Votre ville"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white focus:outline-none focus:border-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-zinc-400 mb-1">
                      Mobile Money
                    </label>
                    <input
                      type="tel"
                      value={editMoneyNumber}
                      onChange={(e) => setEditMoneyNumber(e.target.value)}
                      placeholder="099..."
                      className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white font-mono focus:outline-none focus:border-blue-500"
                    />
                  </div>
                </div>

                {editProfileSavedToast && (
                  <div className="p-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-xs font-bold text-center">
                    Profil mis à jour avec succès !
                  </div>
                )}

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setIsEditProfileOpen(false)}
                    className="px-4 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 font-bold text-xs cursor-pointer"
                  >
                    Annuler
                  </button>
                  <button
                    type="submit"
                    disabled={savingEditProfile}
                    className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 font-extrabold text-xs shadow cursor-pointer disabled:opacity-60"
                    style={{ color: '#ffffff' }}
                  >
                    {savingEditProfile ? 'Enregistrement...' : 'Enregistrer'}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* 2. PROFILE OPTIONS MENU SHEET (triggered by top-right Menu icon) */}
      <AnimatePresence>
        {isMenuDrawerOpen && (
          <div
            className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-end sm:items-center justify-center"
            onClick={() => setIsMenuDrawerOpen(false)}
          >
            <motion.div
              initial={{ y: 60, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 60, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md bg-zinc-900 border border-zinc-800 text-zinc-100 rounded-t-3xl sm:rounded-3xl p-4 pb-6 shadow-2xl space-y-1.5"
            >
              <div className="flex items-center justify-between px-2 pb-2 border-b border-zinc-800">
                <span className="text-sm font-black text-white">Options du compte</span>
                <button
                  type="button"
                  onClick={() => setIsMenuDrawerOpen(false)}
                  className="p-1.5 rounded-full bg-zinc-800 text-zinc-300 cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  setIsMenuDrawerOpen(false);
                  onGoToSettings();
                }}
                className="w-full px-3.5 py-3 rounded-xl hover:bg-zinc-800/70 flex items-center justify-between text-xs font-bold text-zinc-200 cursor-pointer"
              >
                <span className="flex items-center gap-2.5">
                  <Settings size={16} className="text-zinc-400" />
                  <span>Paramètres &amp; Confidentialité</span>
                </span>
                <ChevronRight size={15} className="text-zinc-500" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setIsMenuDrawerOpen(false);
                  setShowAmbassadorHub(true);
                }}
                className="w-full px-3.5 py-3 rounded-xl hover:bg-amber-500/10 flex items-center justify-between text-xs font-bold text-zinc-200 cursor-pointer"
              >
                <span className="flex items-center gap-2.5">
                  <Award size={16} className="text-amber-400" />
                  <span>Espace Ambassadeurs AUDIS</span>
                </span>
                <ChevronRight size={15} className="text-zinc-500" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setIsMenuDrawerOpen(false);
                  onOpenFinance?.();
                }}
                className="w-full px-3.5 py-3 rounded-xl hover:bg-zinc-800/70 flex items-center justify-between text-xs font-bold text-zinc-200 cursor-pointer"
              >
                <span className="flex items-center gap-2.5">
                  <Wallet size={16} className="text-emerald-400" />
                  <span>FINANCE &amp; STATS</span>
                </span>
                <ChevronRight size={15} className="text-zinc-500" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setIsMenuDrawerOpen(false);
                  onOpenSubscription?.({ initialPack: 'pack_pro' });
                }}
                className="w-full px-3.5 py-3 rounded-xl hover:bg-zinc-800/70 flex items-center justify-between text-xs font-bold text-zinc-200 cursor-pointer"
              >
                <span className="flex items-center gap-2.5">
                  <Sparkles size={16} className="text-blue-400" />
                  <span>Abonnements PRO &amp; Boost VisaPay</span>
                </span>
                <ChevronRight size={15} className="text-zinc-500" />
              </button>

              {currentUser?.email === 'jokajoko141@gmail.com' && (
                <button
                  type="button"
                  onClick={() => {
                    setIsMenuDrawerOpen(false);
                    onOpenAdminJoka?.();
                  }}
                  className="w-full px-3.5 py-3 rounded-xl hover:bg-purple-500/15 flex items-center justify-between text-xs font-bold text-purple-400 cursor-pointer"
                >
                  <span className="flex items-center gap-2.5">
                    <ShieldCheck size={16} />
                    <span>Admin AUDIS (Validation PRO)</span>
                  </span>
                  <ChevronRight size={15} />
                </button>
              )}

              {!isGuest && (
                <button
                  type="button"
                  onClick={async () => {
                    setIsMenuDrawerOpen(false);
                    await logOut();
                  }}
                  className="w-full px-3.5 py-3 rounded-xl hover:bg-rose-500/15 flex items-center justify-between text-xs font-bold text-rose-400 cursor-pointer"
                >
                  <span className="flex items-center gap-2.5">
                    <LogOut size={16} />
                    <span>Se déconnecter</span>
                  </span>
                </button>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* 3. PRODUCT / SERVICE DELETION MODAL */}
      <AnimatePresence>
        {serviceToDelete && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-sm rounded-3xl bg-zinc-900 border border-zinc-800 text-zinc-100 p-5 shadow-2xl space-y-4"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-rose-500/20 flex items-center justify-center text-rose-400">
                  <Trash2 size={20} />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">Supprimer ce produit ?</h3>
                  <p className="text-[11px] text-zinc-400">Cette action est définitive et irréversible.</p>
                </div>
              </div>

              <p className="text-xs text-zinc-300 bg-zinc-950 p-3 rounded-xl border border-zinc-800">
                Le produit <strong className="text-white">« {serviceToDelete.title} »</strong> sera définitivement supprimé.
              </p>

              <div className="flex items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setServiceToDelete(null)}
                  disabled={deletingService}
                  className="flex-1 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 font-bold text-xs cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="button"
                  onClick={handleConfirmDeleteService}
                  disabled={deletingService}
                  className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 font-bold text-xs cursor-pointer flex items-center justify-center gap-1.5"
                  style={{ color: '#ffffff' }}
                >
                  <Trash2 size={14} />
                  <span>{deletingService ? 'Suppression...' : 'Supprimer'}</span>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* 4. FULLSCREEN MEDIA PLAYER MODAL */}
      {playingMediaItem && (
        <div
          className="fixed inset-0 z-50 bg-black/95 flex flex-col items-center justify-center p-4"
          onClick={() => setPlayingMediaItem(null)}
        >
          <button
            type="button"
            onClick={() => setPlayingMediaItem(null)}
            className="absolute top-4 right-4 z-50 p-2.5 rounded-full bg-zinc-900 border border-zinc-700 hover:bg-zinc-800 cursor-pointer"
            style={{ color: '#ffffff' }}
          >
            <X size={20} />
          </button>

          <div
            className="w-full max-w-md max-h-[85vh] flex flex-col items-center gap-3"
            onClick={(e) => e.stopPropagation()}
          >
            {playingMediaItem.kind.includes('video') || playingMediaItem.kind.includes('replay') ? (
              <video
                src={playingMediaItem.url || getWorkerMediaUrl(playingMediaItem.r2Key, currentUser?.uid)}
                controls
                autoPlay
                playsInline
                className="w-full max-h-[75vh] rounded-2xl bg-black object-contain border border-zinc-800"
              />
            ) : (
              <img
                src={playingMediaItem.url || getWorkerMediaUrl(playingMediaItem.r2Key, currentUser?.uid)}
                alt={playingMediaItem.title || playingMediaItem.caption || 'Média'}
                className="w-full max-h-[75vh] rounded-2xl object-contain border border-zinc-800"
              />
            )}
            <p className="text-xs font-bold text-center px-2" style={{ color: '#ffffff' }}>
              {playingMediaItem.title || playingMediaItem.caption || 'Publication'}
            </p>
          </div>
        </div>
      )}

      {/* 5. ADD FRIENDS MODAL (owner private mode only) */}
      {!isPublicView && (
        <AddFriendsModal
          isOpen={isAddFriendsOpen}
          onClose={() => setIsAddFriendsOpen(false)}
          onOpenUserProfile={(uid) => {
            setIsAddFriendsOpen(false);
            onOpenUserProfile?.(uid);
          }}
        />
      )}

      {/* 6. AMBASSADOR HUB MODAL (owner private mode only) */}
      {!isPublicView && (
        <AmbassadorHubModal
          isOpen={showAmbassadorHub}
          referrals={referrals}
          onClose={() => setShowAmbassadorHub(false)}
          onOpenSettings={onGoToSettings}
          onSelectService={onSelectService}
        />
      )}

      {/* 7. FOLLOWERS / FOLLOWING MODAL */}
      {viewedUid && followModalTab && (
        <FollowListModal
          isOpen={true}
          targetUserId={viewedUid}
          targetUserName={primaryDisplayName}
          initialTab={followModalTab}
          onClose={() => setFollowModalTab(null)}
          onOpenUserProfile={(uid) => {
            setFollowModalTab(null);
            onOpenUserProfile?.(uid);
          }}
        />
      )}
    </div>
  );
};

export default ProfileScreen;

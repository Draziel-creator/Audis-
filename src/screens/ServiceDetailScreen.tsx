import React, { useState, useEffect, useRef } from 'react';
import Cube3DSlider from '../components/Cube3DSlider';
import { motion } from 'motion/react';
import { 
  ArrowLeft, 
  Heart, 
  Share2, 
  ShieldCheck, 
  Star, 
  MessageCircle, 
  Clock, 
  MapPin, 
  Tag, 
  CheckCircle,
  Copy,
  ExternalLink,
  UserPlus,
  UserCheck,
  Store,
  ChevronRight,
  PenLine,
  AlertCircle,
  X,
  Pencil,
  Trash2,
  Lock,
  Bike,
  Smartphone,
  Check,
  Video as VideoIcon,
  Volume2,
  Award,
  WifiOff,
  RefreshCw
} from 'lucide-react';
import { WhatsAppAudioPlayer } from '../components/WhatsAppAudioPlayer';
import { getWorkerMediaUrl } from '../services/r2StorageService';
import { formatExactPrice, getCurrencySymbol } from '../utils/currency';
import {
  useNetworkStatus,
  checkRealInternetConnection,
  OFFLINE_ERROR_MESSAGE,
  isLikelyNetworkError
} from '../utils/network';
import { buildCanonicalProductUrl } from '../utils/publicUrl';

const USE_BANK_SYSTEM = false;
import { 
  db, 
  doc, 
  getDoc, 
  updateDoc,
  deleteDoc,
  collection, 
  query, 
  where, 
  orderBy,
  onSnapshot,
  getDocs, 
  addDoc, 
  setDoc, 
  serverTimestamp, 
  increment,
  handleFirestoreError,
  OperationType 
} from '../firebase/firebase';
import { ServiceItem, UserProfile, ReviewItem, LinkedProductInfo, SubscriptionRecord } from '../types';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import ServiceCard from '../components/ServiceCard';
import { SubscriptionModalContext } from '../components/SubscriptionModal';
import {
  computeEffectiveServicePricing,
  resolveAmbassadorBadgeLabel,
  trackFilleulAmbassadorActivity
} from '../services/ambassadorService';
import {
  subscribeToUserSubscription,
  hasFreeProBonusBoost,
  applyFreeProBonusBoost
} from '../services/subscriptionService';
import { subscribeToFollowCounts, subscribeToFollowLists } from '../services/friendsService';
import { lottoShuffle } from '../utils/smartSearch';

interface ServiceDetailScreenProps {
  serviceId: string;
  fallbackProduct?: (LinkedProductInfo & { sellerId?: string; sellerName?: string }) | null;
  orderSource?: 'accueil' | 'video' | 'reel' | 'live' | 'shop' | string;
  onBack: () => void;
  onSelectService: (serviceId: string) => void;
  onOpenChat: (chatId: string) => void;
  onOpenSellerProfile: (sellerId: string) => void;
  onEditService?: (service: ServiceItem) => void;
  onOpenOrder?: (serviceId: string) => void;
  onOpenSubscription?: (ctx?: SubscriptionModalContext) => void;
}

export const ServiceDetailScreen: React.FC<ServiceDetailScreenProps> = ({
  serviceId,
  fallbackProduct,
  orderSource,
  onBack,
  onSelectService,
  onOpenChat,
  onOpenSellerProfile,
  onEditService,
  onOpenOrder,
  onOpenSubscription
}) => {
  const { currentUser, userProfile, openAuthModal, toggleFollowUser } = useAuth();
  const { t } = useLanguage();
  const { isOnline, recheck } = useNetworkStatus();

  const [service, setService] = useState<ServiceItem | null>(null);
  const [ownerData, setOwnerData] = useState<UserProfile | null>(null);
  const [similarServices, setSimilarServices] = useState<ServiceItem[]>([]);
  const [favoriteIds, setFavoriteIds] = useState<Set<string>>(new Set());
  const [favDocMap, setFavDocMap] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [offlineError, setOfflineError] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [isFollowing, setIsFollowing] = useState(false);
  const [liveFollowersCount, setLiveFollowersCount] = useState<number>(0);
  const [showShareModal, setShowShareModal] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [actionToast, setActionToast] = useState<string | null>(null);
  const [contacting, setContacting] = useState(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [userSubscription, setUserSubscription] = useState<SubscriptionRecord | null>(null);
  const [applyingFreeBoost, setApplyingFreeBoost] = useState(false);

  const isOwner = Boolean(currentUser && service && currentUser.uid === service.ownerId);
  const freeProBonus = isOwner ? hasFreeProBonusBoost(userSubscription, userProfile) : { active: false, daysLeft: 0 };

  useEffect(() => {
    if (!currentUser?.uid) {
      setUserSubscription(null);
      return;
    }
    return subscribeToUserSubscription(currentUser.uid, setUserSubscription);
  }, [currentUser?.uid]);

  const handleConfirmDeleteService = async () => {
    if (!service) return;
    setDeleting(true);
    try {
      await deleteDoc(doc(db, 'services', service.id));
      setIsDeleteModalOpen(false);
      onBack();
    } catch (err) {
      console.error('Error deleting service:', err);
      handleFirestoreError(err, OperationType.DELETE, `services/${service.id}`);
      setDeleting(false);
    }
  };

  const [isOrderModalOpen, setIsOrderModalOpen] = useState(false);
  const [showSellerNumber, setShowSellerNumber] = useState(false);
  const [isCreatingOrder, setIsCreatingOrder] = useState(false);
  const [createdOrderNumber, setCreatedOrderNumber] = useState<string | null>(null);
  const [agreedFinalPrice, setAgreedFinalPrice] = useState<number | null>(null);
  const [copiedSellerPhone, setCopiedSellerPhone] = useState(false);

  const handleDirectOrder = async () => {
    if (!currentUser) {
      openAuthModal("Connectez-vous pour passer commande");
      return;
    }
    if (!service) return;

    setIsCreatingOrder(true);
    try {
      const orderDocId = 'CMD' + Math.floor(100000 + Math.random() * 900000);
      const sellerMoney = ownerData?.moneyNumber || '';
      const orderPricing = computeEffectiveServicePricing(service, userProfile, isOwner);
      const discountPct = orderPricing.appliedDiscountPct;
      const discountAmt = orderPricing.discountAmount;
      const finalPrice = orderPricing.finalPrice;

      await setDoc(doc(db, 'orders', orderDocId), {
        orderId: orderDocId,
        orderNumber: orderDocId,
        source: orderSource || 'accueil',
        productId: service.id,
        serviceId: service.id,
        serviceTitle: service.title,
        serviceImage: service.imageUrl || '',
        serviceType: service.type,
        vendeurId: service.ownerId,
        sellerId: service.ownerId,
        sellerName: service.ownerName,
        clientId: currentUser.uid,
        buyerId: currentUser.uid,
        buyerName: userProfile?.displayName || currentUser.displayName || 'Client',
        buyerEmail: currentUser.email || '',
        buyerPhone: userProfile?.phone || '',
        vendeurMoneyNumber: sellerMoney,
        status: 'commande_laissee',
        date: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        productPrice: finalPrice,
        ...(discountPct > 0
          ? {
              ambassadorDiscountPercent: discountPct,
              ambassadorDiscountAmount: discountAmt
            }
          : {}),
        currency: service.currency || 'USD'
      });

      setAgreedFinalPrice(finalPrice);
      setCreatedOrderNumber(orderDocId);
      setIsOrderModalOpen(true);
      setShowSellerNumber(false);
    } catch (err: any) {
      console.error('Error creating direct order:', err);
      handleFirestoreError(err, OperationType.CREATE, 'orders');
    } finally {
      setIsCreatingOrder(false);
    }
  };

  // Star rating labels
  const STAR_LABELS: Record<number, string> = {
    1: 'Décevant',
    2: 'Passable',
    3: 'Correct',
    4: 'Très bon',
    5: 'Excellent'
  };

  // Reviews state (rating starts at 0 strictly)
  const [reviews, setReviews] = useState<ReviewItem[]>([]);
  const [userRating, setUserRating] = useState<number>(0);
  const [commentText, setCommentText] = useState<string>('');
  const [submittingReview, setSubmittingReview] = useState<boolean>(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [reviewSuccessMessage, setReviewSuccessMessage] = useState<string | null>(null);
  const [isReviewModalOpen, setIsReviewModalOpen] = useState<boolean>(false);

  // Check if current user already reviewed this service
  const existingUserReview = currentUser ? reviews.find((r) => r.buyerId === currentUser.uid) : null;

  // Auto-populate form if user already has an existing review
  useEffect(() => {
    if (!currentUser || reviews.length === 0) return;
    const existing = reviews.find((r) => r.buyerId === currentUser.uid);
    if (existing) {
      setUserRating(existing.rating || 0);
      setCommentText(existing.comment || '');
    }
  }, [reviews, currentUser]);

  // Real-time reviews listener
  useEffect(() => {
    if (!serviceId) return;
    const reviewsRef = collection(db, 'reviews');
    const q = query(reviewsRef, where('serviceId', '==', serviceId));

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const list: ReviewItem[] = [];
      snapshot.forEach((d) => {
        list.push({ id: d.id, ...d.data() } as ReviewItem);
      });
      list.sort((a, b) => {
        const timeA = a.createdAt?.toMillis ? a.createdAt.toMillis() : 0;
        const timeB = b.createdAt?.toMillis ? b.createdAt.toMillis() : 0;
        return timeB - timeA;
      });
      setReviews(list);
    }, (err) => {
      handleFirestoreError(err, OperationType.LIST, 'reviews');
    });

    return () => unsubscribe();
  }, [serviceId]);

  // Track product discovery for anti-fake referral validation
  useEffect(() => {
    if (!serviceId || !currentUser?.uid || !userProfile?.parrainId) return;
    trackFilleulAmbassadorActivity(currentUser.uid, 'product_view', serviceId, userProfile).catch(() => {});
  }, [serviceId, currentUser?.uid, userProfile?.parrainId]);

  // Deduplicated real product view tracking for FINANCE & STATS
  const viewTrackedRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (loading || !service?.id || !service.ownerId) return;
    if (!currentUser?.uid || currentUser.uid === service.ownerId) return;
    if (viewTrackedRef.current.has(service.id)) return;
    viewTrackedRef.current.add(service.id);

    const now = new Date();
    const dayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const safeSrvId = service.id.replace(/[^a-zA-Z0-9_-]/g, '');
    const viewId = `vw_${safeSrvId}_${currentUser.uid}_${Date.now()}`;

    updateDoc(doc(db, 'services', service.id), {
      viewCount: increment(1),
      viewsCount: increment(1)
    }).catch(() => {});

    setDoc(doc(db, 'service_views', viewId), {
      serviceId: service.id,
      ownerId: service.ownerId,
      viewerId: currentUser.uid,
      source: orderSource || 'accueil',
      dayKey,
      createdAt: serverTimestamp()
    }).catch(() => {});
  }, [loading, service?.id, service?.ownerId, currentUser?.uid, orderSource]);

  // Fetch service & owner profile
  useEffect(() => {
    let isMounted = true;
    async function loadData() {
      setLoading(true);
      setOfflineError(false);
      try {
        const onlineCheck = await checkRealInternetConnection(3000);
        if (!onlineCheck && !fallbackProduct) {
          if (isMounted) {
            setOfflineError(true);
            setLoading(false);
          }
          return;
        }
        const sDoc = await getDoc(doc(db, 'services', serviceId));
        if (sDoc.exists() && isMounted) {
          const sData = { id: sDoc.id, ...sDoc.data() } as ServiceItem;
          setService(sData);

          // Fetch owner details from users collection
          if (sData.ownerId) {
            try {
              const uDoc = await getDoc(doc(db, 'users', sData.ownerId));
              if (uDoc.exists() && isMounted) {
                const uData = uDoc.data() as UserProfile;
                setOwnerData(uData);
                if (currentUser && uData.followers?.includes(currentUser.uid)) {
                  setIsFollowing(true);
                }
              }
            } catch (err) {
              console.warn('Owner fetch note:', err);
            }

            // Query "Produits ou services similaires" across all sellers, prioritizing matching category/type & random Lotto order
            try {
              const allSnap = await getDocs(collection(db, 'services'));
              const sameCategory: ServiceItem[] = [];
              const otherPool: ServiceItem[] = [];
              const targetCat = (sData.category || '').toLowerCase();
              const targetType = (sData.type || '').toLowerCase();

              allSnap.forEach((d) => {
                if (d.id === serviceId) return;
                const item = { id: d.id, ...d.data() } as ServiceItem;
                if (item.status === 'en_pause' || item.status === 'termine') return;
                const itemCat = (item.category || '').toLowerCase();
                const itemType = (item.type || '').toLowerCase();
                if ((targetCat && itemCat === targetCat) || (targetType && itemType === targetType)) {
                  sameCategory.push(item);
                } else {
                  otherPool.push(item);
                }
              });

              const shuffledSimilar = [
                ...lottoShuffle(sameCategory),
                ...lottoShuffle(otherPool)
              ].slice(0, 12);

              if (isMounted) setSimilarServices(shuffledSimilar);
            } catch (err) {
              console.warn('Similar services query note:', err);
            }
          }
        } else if (fallbackProduct && isMounted) {
          const resolvedImg = fallbackProduct.imageKey
            ? getWorkerMediaUrl(fallbackProduct.imageKey, currentUser?.uid)
            : fallbackProduct.imageUrl
              ? getWorkerMediaUrl(fallbackProduct.imageUrl, currentUser?.uid)
              : '';
          const synth: ServiceItem = {
            id: fallbackProduct.id || serviceId,
            ownerId: fallbackProduct.sellerId || '',
            title: fallbackProduct.title || 'Produit',
            description: fallbackProduct.title || '',
            imageUrl: resolvedImg,
            type: (fallbackProduct.type === 'Service' ? 'Service' : 'Produit'),
            category: fallbackProduct.category || 'Produits',
            price: Number(fallbackProduct.price || 0),
            currency: fallbackProduct.currency || 'USD',
            status: 'actif',
            likes: 0,
            ownerName: fallbackProduct.sellerName || ''
          };
          setService(synth);
          if (fallbackProduct.sellerId) {
            try {
              const uDoc = await getDoc(doc(db, 'users', fallbackProduct.sellerId));
              if (uDoc.exists() && isMounted) {
                const uData = uDoc.data() as UserProfile;
                setOwnerData(uData);
                if (currentUser && uData.followers?.includes(currentUser.uid)) {
                  setIsFollowing(true);
                }
              }
            } catch {}
          }
        } else {
          const stillOnline = await checkRealInternetConnection(2500, true);
          if (!stillOnline && isMounted) setOfflineError(true);
        }
      } catch (err) {
        const stillOnline = isLikelyNetworkError(err)
          ? await checkRealInternetConnection(2500, true)
          : await checkRealInternetConnection(2500);
        if (!stillOnline) {
          if (isMounted) setOfflineError(true);
        } else {
          handleFirestoreError(err, OperationType.GET, `services/${serviceId}`);
        }
      } finally {
        if (isMounted) setLoading(false);
      }
    }

    loadData();
    return () => { isMounted = false; };
  }, [serviceId, currentUser, fallbackProduct, reloadNonce]);

  useEffect(() => {
    if (isOnline && offlineError) {
      setOfflineError(false);
      setReloadNonce((n) => n + 1);
    }
  }, [isOnline, offlineError]);

  useEffect(() => {
    const ownerUid = service?.ownerId;
    setLiveFollowersCount(0);
    if (!ownerUid) return;
    const unsubCounts = subscribeToFollowCounts(ownerUid, ({ followersCount }) => {
      setLiveFollowersCount(followersCount);
    });
    const unsubMe = currentUser?.uid
      ? subscribeToFollowLists(currentUser.uid, (_fIds, gIds) => {
          setIsFollowing(gIds.includes(ownerUid));
        })
      : () => {};
    return () => {
      unsubCounts();
      unsubMe();
    };
  }, [service?.ownerId, currentUser?.uid]);

  useEffect(() => {
    if (!currentUser?.uid) {
      setFavoriteIds(new Set());
      setFavDocMap({});
      return;
    }
    const qFav = query(collection(db, 'favorites'), where('userId', '==', currentUser.uid));
    const unsubFav = onSnapshot(qFav, (snap) => {
      const ids = new Set<string>();
      const map: Record<string, string> = {};
      snap.forEach((d) => {
        const sid = d.data()?.serviceId;
        if (sid) {
          ids.add(sid);
          map[sid] = d.id;
        }
      });
      setFavoriteIds(ids);
      setFavDocMap(map);
    });
    return () => unsubFav();
  }, [currentUser?.uid]);

  const handleToggleSimilarFavorite = async (targetServiceId: string, currentStatus: boolean) => {
    if (!currentUser) return;
    try {
      if (currentStatus) {
        const fId = favDocMap[targetServiceId];
        if (fId) {
          await deleteDoc(doc(db, 'favorites', fId));
        }
      } else {
        await addDoc(collection(db, 'favorites'), {
          userId: currentUser.uid,
          serviceId: targetServiceId,
          createdAt: serverTimestamp()
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'favorites');
    }
  };

  const handlePostReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      openAuthModal("Connectez-vous pour laisser un avis sur ce service");
      return;
    }
    if (!service) return;
    if (currentUser.uid === service.ownerId) {
      setReviewError("Vous ne pouvez pas laisser d'avis sur votre propre service.");
      return;
    }
    if (!userRating || userRating < 1 || userRating > 5) {
      setReviewError("Veuillez choisir une note entre 1 et 5 étoiles (obligatoire).");
      return;
    }
    if (!commentText.trim()) {
      setReviewError("Veuillez écrire votre commentaire sur ce service.");
      return;
    }

    setSubmittingReview(true);
    setReviewError(null);
    try {
      const reviewDocId = `${service.id}_${currentUser.uid}`;
      const reviewPayload = {
        id: reviewDocId,
        serviceId: service.id,
        serviceTitle: service.title,
        sellerId: service.ownerId,
        buyerId: currentUser.uid,
        buyerName: userProfile?.displayName || currentUser.displayName || 'Membre AUDIS',
        buyerPhoto: userProfile?.photoURL || userProfile?.photoBase64 || currentUser.photoURL || '',
        rating: userRating,
        comment: commentText.trim(),
        reviewType: 'service',
        createdAt: serverTimestamp()
      };

      // setDoc with deterministic ID guarantees strictly one review per user per service
      await setDoc(doc(db, 'reviews', reviewDocId), reviewPayload, { merge: true });

      // Recalculate average rating across all reviews of this seller
      const allSellerReviewsQ = query(collection(db, 'reviews'), where('sellerId', '==', service.ownerId));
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

      // Update seller's user doc
      await updateDoc(doc(db, 'users', service.ownerId), {
        rating: calculatedRating,
        reviewCount: count
      });

      // Also update service document rating
      try {
        const serviceReviewsQ = query(collection(db, 'reviews'), where('serviceId', '==', service.id));
        const sSnap = await getDocs(serviceReviewsQ);
        let sTotal = 0;
        let sCount = 0;
        sSnap.forEach((docSnap) => {
          const d = docSnap.data();
          if (typeof d.rating === 'number' && d.rating > 0) {
            sTotal += d.rating;
            sCount++;
          }
        });
        const calcServRating = sCount > 0 ? parseFloat((sTotal / sCount).toFixed(1)) : 0;
        await updateDoc(doc(db, 'services', service.id), {
          rating: calcServRating,
          reviewCount: sCount
        });
      } catch (err) {
        console.warn('Service rating update note:', err);
      }

      setOwnerData((prev) => prev ? { ...prev, rating: calculatedRating, reviewCount: count } : null);
      setIsReviewModalOpen(false);
      setReviewSuccessMessage(
        existingUserReview 
          ? 'Votre avis sur ce service a été mis à jour avec succès !' 
          : 'Merci ! Votre avis sur ce service a été publié avec succès.'
      );
      setTimeout(() => setReviewSuccessMessage(null), 3500);
    } catch (err) {
      console.error('Error posting review:', err);
      handleFirestoreError(err, OperationType.CREATE, 'reviews');
    } finally {
      setSubmittingReview(false);
    }
  };

  const handleFollowClick = async () => {
    if (!currentUser) {
      openAuthModal("Connectez-vous pour suivre cet utilisateur");
      return;
    }
    if (!service) return;
    const newStatus = await toggleFollowUser(service.ownerId);
    setIsFollowing(newStatus);
  };

  const handleContactClick = async () => {
    if (!currentUser) {
      openAuthModal("Connectez-vous pour discuter avec ce vendeur");
      return;
    }
    if (!service) return;

    if (currentUser.uid === service.ownerId) {
      setActionToast("C'est votre propre annonce !");
      setTimeout(() => setActionToast(null), 2600);
      return;
    }

    setContacting(true);
    try {
      // Find or create chat
      const chatsRef = collection(db, 'chats');
      const q = query(chatsRef, where('participants', 'array-contains', currentUser.uid));
      const snap = await getDocs(q);

      let targetChatId = '';
      snap.forEach((d) => {
        const parts = d.data().participants as string[];
        if (parts.includes(service.ownerId)) {
          targetChatId = d.id;
        }
      });

      if (!targetChatId) {
        // Create new chat
        const initialText = `Bonjour, je suis intéressé par votre annonce : "${service.title}" (${service.price} FC)`;
        const newChat = await addDoc(chatsRef, {
          participants: [currentUser.uid, service.ownerId],
          lastMessage: initialText,
          lastSenderId: currentUser.uid,
          updatedAt: serverTimestamp(),
          unreadCounts: {
            [currentUser.uid]: 0,
            [service.ownerId]: 1
          }
        });
        targetChatId = newChat.id;

        // Subcollection message
        await addDoc(collection(db, 'chats', targetChatId, 'messages'), {
          senderId: currentUser.uid,
          text: initialText,
          read: false,
          isRead: false,
          createdAt: serverTimestamp()
        });
      }

      onOpenChat(targetChatId);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'chats');
    } finally {
      setContacting(false);
    }
  };

  const canonicalShareUrl = service
    ? buildCanonicalProductUrl(service.id)
    : 'https://audis-vert.vercel.app';

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(canonicalShareUrl);
      setCopiedLink(true);
      setActionToast("Lien AUDIS copié !");
      setTimeout(() => {
        setCopiedLink(false);
        setActionToast(null);
      }, 2200);
    } catch {}
  };

  if ((offlineError || !isOnline) && !service && !loading) {
    return (
      <div className="flex-1 w-full max-w-md mx-auto p-6 pt-16 text-center space-y-4">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-rose-500/15 border border-rose-500/35 flex items-center justify-center text-rose-500">
          <WifiOff size={24} />
        </div>
        <p className="text-xs font-bold max-w-xs mx-auto">{OFFLINE_ERROR_MESSAGE}</p>
        <div className="flex items-center justify-center gap-2.5">
          <button
            type="button"
            onClick={async () => {
              const ok = await recheck();
              if (ok) {
                setOfflineError(false);
                setReloadNonce((n) => n + 1);
              }
            }}
            className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw size={13} />
            <span>Réessayer</span>
          </button>
          <button
            type="button"
            onClick={onBack}
            className="px-4 py-2.5 rounded-xl bg-zinc-900 border border-zinc-800 text-xs font-bold cursor-pointer"
          >
            Retour
          </button>
        </div>
      </div>
    );
  }

  if (loading || !service) {
    return (
      <div className="flex-1 w-full max-w-md mx-auto p-4 pt-10 text-center text-zinc-400">
        <div className="w-10 h-10 border-2 border-blue-500 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
        <p className="text-xs">Chargement des détails de l&apos;annonce...</p>
      </div>
    );
  }

  const isPro = Boolean(ownerData?.isPro || ownerData?.isPremium || service.ownerIsPro || service.ownerIsPremium);
  const sellerAmbBadge = resolveAmbassadorBadgeLabel(ownerData) || service.ownerAmbassadorBadge || (service.ownerIsAmbassador ? 'Ambassadeur AUDIS' : null);
  const followersCount = liveFollowersCount;
  const detailPricing = computeEffectiveServicePricing(service, userProfile, isOwner);
  const numericPrice = detailPricing.basePrice;
  const buyerDiscountPct = detailPricing.appliedDiscountPct;
  const discountedNumericPrice = detailPricing.finalPrice;

  return (
    <div className="flex-1 w-full max-w-md sm:max-w-2xl md:max-w-6xl mx-auto pb-32">
      {/* Top Navigation Bar floating over image */}
      <div 
        className="audis-media-overlay fixed top-0 left-0 right-0 md:left-20 lg:left-60 z-40 max-w-md sm:max-w-2xl md:max-w-6xl mx-auto px-4 py-2.5 flex items-center justify-between pointer-events-none"
        style={{ paddingTop: 'max(env(safe-area-inset-top, 0px), 12px)' }}
      >
        <button
          onClick={onBack}
          className="pointer-events-auto p-2.5 rounded-full bg-zinc-950/70 backdrop-blur-md border border-white/10 text-white shadow-lg cursor-pointer hover:bg-zinc-900 transition-all"
        >
          <ArrowLeft size={18} />
        </button>

        <div className="pointer-events-auto flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowShareModal(true)}
            className="p-2.5 rounded-full bg-zinc-950/70 backdrop-blur-md border border-white/10 text-white shadow-lg cursor-pointer hover:bg-zinc-900 transition-all"
            title="Partager ce produit sur AUDIS"
            aria-label="Partager"
          >
            {copiedLink ? <CheckCircle size={18} className="text-emerald-400" /> : <Share2 size={18} />}
          </button>
        </div>
      </div>

      <div className="flex flex-col md:grid md:grid-cols-12 md:gap-6 md:px-6 md:pt-14 md:items-start">
        {/* 3D Cube Effect Swiper Slider (Jusqu'à 5 images avec rotation 3D) */}
        <div className="order-1 md:col-span-6 lg:col-span-7 md:rounded-3xl md:overflow-hidden md:border md:border-zinc-800/80 md:shadow-2xl">
          <Cube3DSlider
            images={service.images && service.images.length > 0 ? service.images : [service.imageUrl]}
            title={service.title}
          />
        </div>

        <div className="order-2 md:col-span-6 lg:col-span-5 md:col-start-7 lg:col-start-8 md:row-start-1 md:row-span-2 md:sticky md:top-16 px-4 md:px-0 -mt-6 md:mt-0 relative z-30 space-y-4">
        {/* Seller Profile Card (Facebook / Marketplace Style) */}
        <div className="p-3.5 rounded-2xl bg-zinc-900/90 border border-zinc-800 shadow-xl backdrop-blur-md space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="relative shrink-0">
                {ownerData?.photoBase64 || ownerData?.photoURL || service.ownerPhoto ? (
                  <img
                    src={getWorkerMediaUrl(ownerData?.profileImageKey || ownerData?.photoKey || ownerData?.photoURL || ownerData?.photoBase64 || service.ownerPhoto, currentUser?.uid)}
                    alt={ownerData?.displayName || service.ownerName}
                    referrerPolicy="no-referrer"
                    className="w-12 h-12 rounded-full object-cover ring-2 ring-zinc-700 bg-zinc-800"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-full bg-zinc-800 text-sm font-bold text-zinc-300 flex items-center justify-center ring-2 ring-zinc-700">
                    {service.ownerName?.charAt(0) || 'E'}
                  </div>
                )}
              </div>

              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-sm font-bold text-white truncate">
                    {ownerData?.businessName || ownerData?.displayName || service.businessName || service.ownerName}
                  </span>
                  {isPro && (
                    <span title="Membre Pro Vérifié" className="text-blue-400 shrink-0 inline-flex items-center">
                      <ShieldCheck size={15} strokeWidth={2.6} />
                    </span>
                  )}
                  {sellerAmbBadge && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-400/15 text-amber-300 border border-amber-400/40 shrink-0">
                      <Award size={10} className="text-amber-400" />
                      <span>{sellerAmbBadge}</span>
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2 text-[11px] text-zinc-400 mt-0.5">
                  <span className="flex items-center gap-0.5 text-amber-400 font-semibold">
                    <Star size={11} fill="currentColor" />
                    {ownerData?.reviewCount && ownerData.reviewCount > 0 ? (
                      <span>{ownerData.rating?.toFixed(1) || '5.0'} ({ownerData.reviewCount} avis)</span>
                    ) : (
                      <span className="text-zinc-400 font-normal">Nouveau vendeur (0 avis)</span>
                    )}
                  </span>
                  <span>•</span>
                  <span>{followersCount} {t.followers || 'abonnés'}</span>
                </div>
              </div>
            </div>

            {/* Button "Suivre" with real arrayUnion */}
            {currentUser?.uid !== service.ownerId && (
              <button
                onClick={handleFollowClick}
                className={`shrink-0 px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1 ${
                  isFollowing
                    ? 'bg-zinc-800 text-zinc-300 border border-zinc-700'
                    : 'bg-blue-600 hover:bg-blue-500 text-white shadow-md shadow-blue-600/30'
                }`}
              >
                {isFollowing ? (
                  <>
                    <UserCheck size={13} />
                    <span>{t.following}</span>
                  </>
                ) : (
                  <>
                    <UserPlus size={13} />
                    <span>{t.follow}</span>
                  </>
                )}
              </button>
            )}
          </div>

          {/* Bouton Voir boutique du vendeur */}
          <button
            onClick={() => onOpenSellerProfile(service.ownerId)}
            className="w-full py-2.5 px-3 rounded-xl bg-zinc-800/80 hover:bg-zinc-800 text-blue-400 hover:text-blue-300 text-xs font-bold border border-zinc-700/60 flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <Store size={14} />
            <span>Tout voir - Voir boutique du vendeur</span>
            <ChevronRight size={14} />
          </button>
        </div>

        {/* Service Details Card */}
        <div className="p-4 rounded-2xl bg-zinc-900/90 border border-zinc-800 shadow-lg space-y-3">
          <div className="flex items-start justify-between gap-2">
            <span className="px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider bg-blue-500/15 text-blue-400 border border-blue-500/30">
              {service.category}
            </span>
            {service.status === 'en_pause' ? (
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-zinc-400 bg-zinc-800/80 px-2.5 py-0.5 rounded-full border border-zinc-700">
                <span className="w-1.5 h-1.5 rounded-full bg-zinc-400" />
                <span>En pause</span>
              </div>
            ) : service.status === 'termine' ? (
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-rose-400 bg-rose-500/15 px-2.5 py-0.5 rounded-full border border-rose-500/30">
                <span className="w-1.5 h-1.5 rounded-full bg-rose-400" />
                <span>Terminé</span>
              </div>
            ) : (
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-400 bg-emerald-500/10 px-2.5 py-0.5 rounded-full border border-emerald-500/20">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                <span>En cours</span>
              </div>
            )}
          </div>

          <h1 className="text-lg font-bold text-white tracking-tight leading-snug">
            {service.title}
          </h1>

          {/* Price Bar */}
          <div className="p-3.5 rounded-xl bg-zinc-950/70 border border-zinc-800/80 space-y-2">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-[10px] uppercase font-semibold text-zinc-500 block">
                  {buyerDiscountPct > 0
                    ? detailPricing.discountSource === 'vendor_promo'
                      ? 'Offre promo vendeur'
                      : 'Votre tarif Ambassadeur'
                    : 'Tarif proposé'}
                </span>
                <div className="flex items-baseline gap-2">
                  <span className="text-xl font-extrabold text-emerald-400 font-mono tracking-tight">
                    {formatExactPrice(
                      buyerDiscountPct > 0 ? discountedNumericPrice : numericPrice,
                      service.currency
                    )}
                  </span>
                  {buyerDiscountPct > 0 && (
                    <span className="text-xs text-zinc-500 line-through font-mono">
                      {formatExactPrice(numericPrice, service.currency)}
                    </span>
                  )}
                </div>
                {buyerDiscountPct > 0 && (
                  <span className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-400/15 border border-amber-400/40 text-amber-300 text-[10px] font-black">
                    <Award size={10} className="text-amber-400" />
                    <span>
                      {detailPricing.discountSource === 'vendor_promo'
                        ? `Réduction vendeur -${buyerDiscountPct}% appliquée`
                        : `Réduction Ambassadeur -${buyerDiscountPct}% appliquée`}
                    </span>
                  </span>
                )}
              </div>
              <div className="text-right">
                <span className="text-xs font-semibold text-zinc-300 font-mono">
                  {getCurrencySymbol(service.currency)}
                </span>
                <span className="text-[10px] text-zinc-500 block">
                  Devise vendeur
                </span>
              </div>
            </div>

            {/* Badges & Negotiable */}
            <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-zinc-800/60">
              {service.isPriceNegotiable && (
                <span className="px-2.5 py-0.5 rounded-md text-[10px] font-extrabold bg-amber-500/20 text-amber-300 border border-amber-500/40">
                  Prix à discuter
                </span>
              )}

              <span className="px-2.5 py-0.5 rounded-md text-[10px] font-bold bg-zinc-800 text-zinc-300 border border-zinc-700">
                Type : {service.fulfillmentType === 'digital_image' 
                  ? 'Numérique Image' 
                  : service.fulfillmentType === 'digital_app' 
                  ? 'Numérique App / Site' 
                  : 'Physique (Main en main)'}
              </span>

              {service.fulfillmentType === 'physical' && typeof service.motoDeliveryFee === 'number' && service.motoDeliveryFee > 0 && (
                <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 flex items-center gap-1">
                  <Bike size={11} />
                  <span>Livraison moto : +{formatExactPrice(service.motoDeliveryFee, service.currency)}</span>
                </span>
              )}
            </div>
          </div>

          {/* Quick Info Grid */}
          <div className="grid grid-cols-2 gap-2 text-xs text-zinc-300 pt-1">
            <div className="flex items-center gap-2 p-2 rounded-xl bg-zinc-800/40 border border-zinc-800/60">
              <Clock size={14} className="text-blue-400 shrink-0" />
              <div>
                <span className="text-[9px] text-zinc-500 block uppercase font-medium">Délai</span>
                <span className="font-semibold text-zinc-200">{service.deadline || '24h'}</span>
              </div>
            </div>

            <div className="flex items-center gap-2 p-2 rounded-xl bg-zinc-800/40 border border-zinc-800/60">
              <MapPin size={14} className="text-purple-400 shrink-0" />
              <div className="truncate">
                <span className="text-[9px] text-zinc-500 block uppercase font-medium">Université / Lieu</span>
                <span className="font-semibold text-zinc-200 truncate">
                  {service.university || service.campus || service.city || service.location || 'Campus International'}
                </span>
              </div>
            </div>
          </div>

          {/* Full Description with unbreakable/wrapping CSS */}
          {typeof service.stock === 'number' && (
            <div className="mb-3 flex items-center justify-between px-3 py-2 rounded-xl bg-zinc-950/70 border border-zinc-800/80 text-xs">
              <span className="text-zinc-400 font-semibold">Disponibilité en stock</span>
              <span
                className={`font-extrabold ${
                  service.stock <= 0 ? 'text-rose-400' : 'text-emerald-400'
                }`}
              >
                {service.stock <= 0 ? 'Épuisé' : `${service.stock} disponible(s)`}
              </span>
            </div>
          )}

          <div className="pt-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
              Description de l&apos;offre
            </h3>
            <p 
              className="text-xs leading-relaxed text-zinc-300 break-words max-w-full"
              style={{
                wordWrap: 'break-word',
                overflowWrap: 'anywhere',
                whiteSpace: 'pre-wrap'
              }}
            >
              {service.description}
            </p>
          </div>

          {/* Product Presentation Video & Voice/Audio Note (Cloudflare R2 via Worker) */}
          {(service.videoUrl || service.audioUrl) && (
            <div className="pt-2 space-y-2.5 border-t border-zinc-800/60">
              {service.videoUrl && (
                <div className="space-y-1">
                  <span className="text-[11px] font-bold text-blue-400 flex items-center gap-1.5">
                    <VideoIcon size={13} />
                    <span>Vidéo de présentation</span>
                  </span>
                  <video
                    src={getWorkerMediaUrl(service.videoKey || service.videoUrl, currentUser?.uid)}
                    controls
                    playsInline
                    className="w-full max-h-72 rounded-xl bg-black border border-zinc-800 object-contain"
                  />
                </div>
              )}

              {service.audioUrl && (
                <div className="p-2.5 rounded-2xl bg-zinc-950/80 border border-zinc-800 space-y-1.5">
                  <span className="text-[11px] font-bold text-emerald-400 flex items-center gap-1.5">
                    <Volume2 size={13} />
                    <span>Note vocale du vendeur</span>
                  </span>
                  <WhatsAppAudioPlayer
                    src={getWorkerMediaUrl(service.audioKey || service.audioUrl, currentUser?.uid)}
                    duration={service.audioDuration}
                    senderName={service.ownerName}
                    senderPhoto={service.ownerPhoto}
                  />
                </div>
              )}
            </div>
          )}
        </div>
        </div>

        {/* Section Avis Clients */}
        <div className="order-3 md:col-span-6 lg:col-span-7 px-4 md:px-0 mt-4 md:mt-0">
        <div className="p-4 rounded-2xl bg-zinc-900/90 border border-zinc-800 shadow-lg space-y-4">
          <div className="flex items-center justify-between border-b border-zinc-800 pb-3 flex-wrap gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              <Star size={16} className="text-amber-400 fill-amber-400 shrink-0" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-white">
                Avis sur ce service ({reviews.length})
              </h3>
              {currentUser?.uid !== service.ownerId && (
                <button
                  type="button"
                  onClick={() => {
                    if (!currentUser) {
                      openAuthModal("Connectez-vous pour laisser un avis sur ce service");
                      return;
                    }
                    setIsReviewModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white rounded-xl text-xs font-bold shadow-md shadow-emerald-950/40 transition-all cursor-pointer border border-emerald-400/30"
                >
                  <PenLine size={13} />
                  <span>Écrire un avis</span>
                </button>
              )}
            </div>
            {reviews.length > 0 ? (
              <span className="text-xs font-bold text-amber-400 bg-amber-500/10 px-2.5 py-0.5 rounded-full border border-amber-500/20">
                ★ {(reviews.reduce((acc, r) => acc + (r.rating || 0), 0) / reviews.length).toFixed(1)} / 5.0
              </span>
            ) : (
              <span className="text-[11px] text-zinc-500">Pas encore noté</span>
            )}
          </div>

          {/* Message de succès */}
          {reviewSuccessMessage && (
            <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-xs flex items-center gap-2">
              <CheckCircle size={16} className="shrink-0" />
              <span>{reviewSuccessMessage}</span>
            </div>
          )}

          {/* Reviews list */}
          {reviews.length > 0 ? (
            <div className="space-y-3 pt-1">
              {reviews.map((rev) => (
                <div key={rev.id} className="p-3 rounded-xl bg-zinc-950/50 border border-zinc-800/80 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      {rev.buyerPhoto ? (
                        <img
                          src={rev.buyerPhoto}
                          alt={rev.buyerName}
                          referrerPolicy="no-referrer"
                          className="w-6 h-6 rounded-full object-cover bg-zinc-800"
                        />
                      ) : (
                        <div className="w-6 h-6 rounded-full bg-zinc-800 flex items-center justify-center text-[10px] font-bold text-zinc-300">
                          {rev.buyerName.charAt(0)}
                        </div>
                      )}
                      <span className="text-xs font-semibold text-zinc-200">{rev.buyerName}</span>
                    </div>

                    <div className="flex items-center gap-0.5 text-amber-400">
                      {[1, 2, 3, 4, 5].map((s) => (
                        <Star
                          key={s}
                          size={11}
                          className={s <= rev.rating ? 'fill-amber-400 text-amber-400' : 'text-zinc-700'}
                        />
                      ))}
                    </div>
                  </div>

                  <p 
                    className="text-xs text-zinc-300 leading-relaxed break-words"
                    style={{
                      wordWrap: 'break-word',
                      overflowWrap: 'anywhere',
                      whiteSpace: 'pre-wrap'
                    }}
                  >
                    {rev.comment}
                  </p>
                </div>
              ))}
            </div>
          ) : (
            <div className="py-4 text-center text-zinc-500 text-xs">
              Aucun avis pour l&apos;instant. Soyez le premier à noter ce service !
            </div>
          )}

          {/* ZONE D'AVIS FIXE TOUJOURS VISIBLE */}
          <div id="service-review-form" className="pt-3 border-t border-zinc-800 space-y-3">
            {(!service.status || service.status === 'en_cours' || service.status === 'actif') ? (
              currentUser?.uid === service.ownerId ? (
                <div className="p-3.5 rounded-2xl bg-zinc-950/70 border border-zinc-800/80 text-center text-xs text-zinc-400">
                  <span className="text-zinc-300 font-semibold block mb-0.5">Vous êtes l&apos;auteur de ce service</span>
                  <span className="text-[11px] text-zinc-500">Les auto-avis sont désactivés pour garantir des avis vérifiés sur AUDIS.</span>
                </div>
              ) : (
                <form onSubmit={handlePostReview} className="p-3.5 rounded-2xl bg-zinc-950/90 border border-zinc-800 space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold text-white flex items-center gap-1.5">
                      <PenLine size={13} className="text-emerald-400" />
                      <span>{existingUserReview ? "Modifier votre avis sur ce service" : "Laisser votre avis sur ce service"}</span>
                    </h4>
                    {existingUserReview && (
                      <span className="text-[10px] text-emerald-400 bg-emerald-500/15 px-2 py-0.5 rounded-full border border-emerald-500/30 font-medium">
                        Avis modifiable
                      </span>
                    )}
                  </div>

                  {reviewError && (
                    <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
                      <AlertCircle size={14} className="shrink-0" />
                      <span>{reviewError}</span>
                    </div>
                  )}

                  {/* 5 Étoiles Cliquables (commence à 0 obligatoirement) */}
                  <div>
                    <label className="text-[11px] font-semibold text-zinc-300 block mb-1">
                      Votre note <span className="text-rose-400">*</span> :
                    </label>
                    <div className="p-2.5 rounded-xl bg-zinc-900 border border-zinc-800 flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        {[1, 2, 3, 4, 5].map((starVal) => (
                          <button
                            key={starVal}
                            type="button"
                            onClick={() => {
                              if (!currentUser) {
                                openAuthModal("Connectez-vous pour laisser un avis sur ce service");
                                return;
                              }
                              setUserRating(starVal);
                              setReviewError(null);
                            }}
                            className="p-1 cursor-pointer transition-transform hover:scale-120 focus:outline-none"
                            title={`${starVal}/5`}
                          >
                            <Star
                              size={22}
                              className={
                                starVal <= userRating
                                  ? 'text-amber-400 fill-amber-400 filter drop-shadow-[0_0_5px_rgba(251,191,36,0.6)]'
                                  : 'text-zinc-600 hover:text-zinc-400'
                              }
                            />
                          </button>
                        ))}
                      </div>
                      <span className="text-xs font-extrabold text-amber-400 font-mono">
                        {userRating > 0 ? `${userRating}/5 (${STAR_LABELS[userRating]})` : '0/5 (choisir)'}
                      </span>
                    </div>
                  </div>

                  {/* Textarea */}
                  <div>
                    <label className="text-[11px] font-semibold text-zinc-300 block mb-1">
                      Votre avis sur ce service <span className="text-rose-400">*</span> :
                    </label>
                    <textarea
                      value={commentText}
                      onChange={(e) => {
                        setCommentText(e.target.value);
                        if (reviewError) setReviewError(null);
                      }}
                      placeholder="Votre avis sur ce service... (qualité de la prestation, respect des délais, communication)"
                      rows={3}
                      maxLength={500}
                      className="w-full px-3 py-2.5 text-xs bg-zinc-900 border border-zinc-700/80 rounded-xl text-white placeholder-zinc-500 focus:outline-none focus:border-emerald-500 resize-none break-words"
                      style={{
                        wordWrap: 'break-word',
                        overflowWrap: 'anywhere',
                        whiteSpace: 'pre-wrap'
                      }}
                    />
                    <div className="flex items-center justify-between text-[10px] text-zinc-500 mt-1">
                      <span>Avis public vérifié</span>
                      <span>{commentText.length}/500</span>
                    </div>
                  </div>

                  {/* Bouton Publier mon avis grand et coloré */}
                  <button
                    type="submit"
                    disabled={submittingReview}
                    className="w-full py-3.5 px-4 rounded-xl bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-500 hover:from-emerald-500 hover:to-teal-500 active:scale-[0.98] text-white font-black text-xs uppercase tracking-wider shadow-lg shadow-emerald-950/60 flex items-center justify-center gap-2 cursor-pointer transition-all disabled:opacity-50 border border-emerald-400/40"
                  >
                    <PenLine size={15} />
                    <span>
                      {submittingReview
                        ? 'Envoi en cours...'
                        : existingUserReview
                        ? 'Mettre à jour mon avis'
                        : 'Publier mon avis'}
                    </span>
                  </button>
                </form>
              )
            ) : (
              <div className="p-3.5 rounded-2xl bg-zinc-950/60 border border-zinc-800 text-center text-xs text-zinc-400">
                <span>Ce service est actuellement {service.status === 'termine' ? 'terminé' : 'en pause'}. Les avis sont réservés aux services en cours.</span>
              </div>
            )}
          </div>
        </div>
        </div>

        {/* Section "Produits ou services similaires" en ordre Loto aléatoire */}
        {similarServices.length > 0 && (
          <div className="order-4 md:col-span-12 px-4 md:px-0 mt-4 md:mt-2 space-y-3 pt-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-300 flex items-center justify-between">
              <span>Produits ou services similaires</span>
              <span className="text-blue-400 font-semibold">{similarServices.length}</span>
            </h3>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
              {similarServices.map((sim) => (
                <ServiceCard
                  key={sim.id}
                  service={sim}
                  isFavorite={favoriteIds.has(sim.id)}
                  onToggleFavorite={handleToggleSimilarFavorite}
                  onClick={() => onSelectService(sim.id)}
                />
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Modale Laisser un avis sur ce service */}
      {isReviewModalOpen && (
        <div 
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200"
          onClick={() => setIsReviewModalOpen(false)}
        >
          <div 
            className="bg-zinc-900 border border-zinc-800 rounded-2xl w-full max-w-md p-5 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-emerald-500/10 flex items-center justify-center text-emerald-400">
                  <Star size={18} className="fill-emerald-400" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">Écrire un avis sur ce service</h3>
                  <p className="text-[11px] text-zinc-400 truncate max-w-[220px]">{service.title}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsReviewModalOpen(false)}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handlePostReview} className="space-y-4">
              {reviewError && (
                <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
                  <AlertCircle size={14} className="shrink-0" />
                  <span>{reviewError}</span>
                </div>
              )}

              <div>
                <label className="text-xs font-semibold text-zinc-300 block mb-1.5">
                  Votre note <span className="text-rose-400">*</span> :
                </label>
                <div className="p-3 rounded-xl bg-zinc-950/70 border border-zinc-800 flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    {[1, 2, 3, 4, 5].map((starVal) => (
                      <button
                        key={starVal}
                        type="button"
                        onClick={() => {
                          setUserRating(starVal);
                          setReviewError(null);
                        }}
                        className="p-1 cursor-pointer transition-transform hover:scale-115 focus:outline-none"
                      >
                        <Star
                          size={24}
                          className={starVal <= userRating ? 'text-amber-400 fill-amber-400 filter drop-shadow-[0_0_5px_rgba(251,191,36,0.6)]' : 'text-zinc-600'}
                        />
                      </button>
                    ))}
                  </div>
                  <span className="text-xs font-bold text-amber-400 font-mono">
                    {userRating > 0 ? `${userRating}/5 (${STAR_LABELS[userRating]})` : '0/5 (choisir)'}
                  </span>
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-zinc-300 block mb-1.5">Votre commentaire :</label>
                <textarea
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  placeholder="Partagez votre avis sur la qualité du service, le respect des délais et la communication..."
                  rows={4}
                  maxLength={500}
                  className="w-full px-3 py-2.5 text-xs bg-zinc-950 border border-zinc-700 rounded-xl text-white placeholder-zinc-500 focus:outline-none focus:border-emerald-500 resize-none break-words"
                  style={{
                    wordWrap: 'break-word',
                    overflowWrap: 'anywhere',
                    whiteSpace: 'pre-wrap'
                  }}
                />
                <div className="flex items-center justify-between text-[10px] text-zinc-500 mt-1">
                  <span>Avis public vérifié</span>
                  <span>{commentText.length}/500</span>
                </div>
              </div>

              <div className="flex items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsReviewModalOpen(false)}
                  className="flex-1 py-2.5 px-3 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 font-bold text-xs transition-colors cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={submittingReview || !commentText.trim()}
                  className="flex-1 py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold text-xs shadow-lg shadow-emerald-900/40 transition-all cursor-pointer flex items-center justify-center gap-1.5"
                >
                  <PenLine size={13} />
                  <span>{submittingReview ? 'Publication...' : 'Publier mon avis'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Fixed Bottom Action Bar */}
      <div 
        className="fixed bottom-0 left-0 right-0 md:left-20 lg:left-60 z-30 max-w-md sm:max-w-2xl md:max-w-6xl mx-auto p-4 bg-zinc-950/95 backdrop-blur-xl border-t border-zinc-800 flex items-center gap-3"
        style={{ paddingBottom: 'max(env(safe-area-inset-bottom), 14px)' }}
      >
        {isOwner ? (
          <>
            <button
              type="button"
              disabled={applyingFreeBoost}
              onClick={async () => {
                if (freeProBonus.active && currentUser?.uid && service?.id) {
                  setApplyingFreeBoost(true);
                  try {
                    const res = await applyFreeProBonusBoost({
                      userId: currentUser.uid,
                      scope: 'single_product',
                      targetProductId: service.id,
                      sub: userSubscription,
                      userProfile
                    });
                    setService((prev) =>
                      prev ? { ...prev, isBoosted: true, boostIsActive: true } : prev
                    );
                    setActionToast(res.message);
                    setTimeout(() => setActionToast(null), 3200);
                  } catch (err: any) {
                    setActionToast(err?.message || 'Erreur lors du boost Pro.');
                    setTimeout(() => setActionToast(null), 3200);
                  } finally {
                    setApplyingFreeBoost(false);
                  }
                } else {
                  onOpenSubscription?.({
                    initialPack: 'boost',
                    initialBoostScope: 'single_product',
                    targetProductId: service?.id,
                    targetProductTitle: service?.title
                  });
                }
              }}
              className="py-3.5 px-3.5 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 disabled:opacity-60 text-black font-black text-xs shadow-lg shadow-amber-500/20 active:scale-[0.98] transition-all flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
            >
              <span>
                {applyingFreeBoost
                  ? 'Boost...'
                  : freeProBonus.active
                    ? 'Boost Pro Gratuit'
                    : 'Booster (1$+)'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => onEditService && service && onEditService(service)}
              className="flex-1 py-3.5 px-3 rounded-2xl bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 hover:from-blue-500 hover:to-purple-500 text-white font-bold text-xs shadow-xl shadow-blue-600/30 active:scale-[0.98] transition-all flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Pencil size={15} />
              <span>Modifier</span>
            </button>
            <button
              type="button"
              onClick={() => setIsDeleteModalOpen(true)}
              disabled={deleting}
              className="py-3.5 px-3.5 rounded-2xl bg-rose-600/20 hover:bg-rose-600 text-rose-300 hover:text-white border border-rose-500/30 font-bold text-xs active:scale-[0.98] transition-all flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Trash2 size={15} />
            </button>
          </>
        ) : (
          <div className="w-full flex items-center gap-2.5">
            {/* Bouton 1 (gris): "Contacter" */}
            <button
              type="button"
              onClick={handleContactClick}
              disabled={contacting}
              className="py-3.5 px-4 rounded-2xl bg-zinc-800 hover:bg-zinc-700 active:scale-[0.98] text-zinc-200 hover:text-white font-bold text-xs border border-zinc-700 transition-all flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
              title="Discuter avec le vendeur"
            >
              <MessageCircle size={16} />
              <span>{contacting ? 'Ouverture...' : 'Contacter'}</span>
            </button>

            {/* ANCIEN SYSTEME BANCAIRE MASQUE AVEC USE_BANK_SYSTEM */}
            {USE_BANK_SYSTEM && (
              <button
                type="button"
                onClick={() => {
                  if (onOpenOrder && service) {
                    onOpenOrder(service.id);
                  }
                }}
                className="flex-1 py-3.5 px-4 rounded-2xl bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-500 hover:from-emerald-500 hover:to-teal-400 active:scale-[0.98] text-white font-black text-xs sm:text-sm shadow-xl shadow-emerald-950/60 transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                <Lock size={17} className="text-emerald-200" />
                <span>Commander & Payer Sécurisé</span>
              </button>
            )}

            {/* NOUVEAU SYSTEME DIRECT: BOUTON COMMANDER */}
            {!USE_BANK_SYSTEM && (
              <button
                type="button"
                onClick={handleDirectOrder}
                disabled={isCreatingOrder}
                className="flex-1 py-3.5 px-4 rounded-2xl bg-gradient-to-r from-blue-600 via-indigo-600 to-blue-500 hover:from-blue-500 hover:to-indigo-500 active:scale-[0.98] text-white font-black text-xs sm:text-sm shadow-xl shadow-blue-950/60 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {isCreatingOrder ? (
                  <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                ) : (
                  <CheckCircle size={17} />
                )}
                <span>COMMANDER</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* MODALE COMMANDE ENREGISTRÉE: VOIR NUMERO VENDEUR & CONTACTER VENDEUR */}
      {isOrderModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in">
          <div className="w-full max-w-md rounded-3xl bg-zinc-900 border border-zinc-800 p-5 sm:p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
                  <CheckCircle size={26} />
                </div>
                <div>
                  <h3 className="text-base font-black text-white">Commande enregistrée !</h3>
                  <span className="text-xs text-emerald-400 font-mono font-bold">
                    Réf : #{createdOrderNumber}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsOrderModalOpen(false)}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-white transition-colors cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-3.5 rounded-2xl bg-zinc-950/70 border border-zinc-800 text-xs text-zinc-300 space-y-2">
              <div className="flex justify-between">
                <span className="text-zinc-500">Offre :</span>
                <strong className="text-white text-right truncate max-w-[200px]">{service?.title}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-500">Vendeur :</span>
                <span className="text-zinc-200 font-semibold">{service?.ownerName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-500">Tarif convenu :</span>
                <span className="text-emerald-400 font-mono font-bold">
                  {agreedFinalPrice !== null ? agreedFinalPrice : service?.price} {service?.currency || 'USD'}
                </span>
              </div>
              <div className="pt-2 border-t border-zinc-800/80 text-[11px] text-zinc-400 leading-relaxed">
                Le paiement s&apos;effectue directement auprès du vendeur en main propre ou via Mobile Money.
              </div>
            </div>

            {/* Affichage du numéro du vendeur si cliqué */}
            {showSellerNumber && (
              <div className="p-4 rounded-2xl bg-blue-500/10 border border-blue-500/30 space-y-2 animate-in fade-in">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-blue-300 flex items-center gap-1.5">
                    <Smartphone size={14} />
                    <span>Numéro Mobile Money du vendeur :</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const num = ownerData?.moneyNumber || ownerData?.phone || '';
                      if (num) {
                        navigator.clipboard.writeText(num);
                        setCopiedSellerPhone(true);
                        setTimeout(() => setCopiedSellerPhone(false), 2000);
                      }
                    }}
                    className="px-2 py-1 rounded-lg bg-blue-600/30 hover:bg-blue-600/50 text-blue-300 text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors"
                  >
                    {copiedSellerPhone ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
                    <span>{copiedSellerPhone ? 'Copié' : 'Copier'}</span>
                  </button>
                </div>
                <div className="text-lg font-black text-white font-mono tracking-wider">
                  {ownerData?.moneyNumber || ownerData?.phone || 'Numéro direct en attente'}
                </div>
                <p className="text-[10px] text-zinc-400">
                  Effectuez votre transfert direct Mobile Money ou contactez le vendeur pour une remise en main propre.
                </p>
              </div>
            )}

            {/* LES 2 BOUTONS EXIGÉS */}
            <div className="space-y-2 pt-1">
              {/* Bouton 1: VOIR NUMERO VENDEUR POUR PAYER */}
              <button
                type="button"
                onClick={() => setShowSellerNumber(!showSellerNumber)}
                className="w-full py-3 px-4 rounded-2xl bg-zinc-800 hover:bg-zinc-700 active:scale-[0.98] text-white font-extrabold text-xs border border-zinc-700 transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                <Smartphone size={15} className="text-amber-400" />
                <span>{showSellerNumber ? 'Masquer le numéro' : 'VOIR NUMERO VENDEUR POUR PAYER'}</span>
              </button>

              {/* Bouton 2: CONTACTER VENDEUR */}
              <button
                type="button"
                onClick={() => {
                  setIsOrderModalOpen(false);
                  handleContactClick();
                }}
                className="w-full py-3 px-4 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 active:scale-[0.98] text-white font-extrabold text-xs shadow-lg shadow-emerald-950/40 transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                <MessageCircle size={15} />
                <span>CONTACTER VENDEUR</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* In-App Delete Confirmation Modal (Replaces blocked window.confirm) */}
      {isDeleteModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-3xl bg-zinc-900 border border-zinc-800 p-5 shadow-2xl space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-rose-500/20 border border-rose-500/30 flex items-center justify-center text-rose-400">
                <Trash2 size={20} />
              </div>
              <div>
                <h3 className="text-sm font-bold text-white">Supprimer cette annonce ?</h3>
                <p className="text-[11px] text-zinc-400">Cette action est définitive et irréversible.</p>
              </div>
            </div>

            <p className="text-xs text-zinc-300 bg-zinc-950/60 p-3 rounded-xl border border-zinc-800/80">
              Votre annonce <strong className="text-white">« {service?.title} »</strong> sera définitivement effacée de la base de données AUDIS.
            </p>

            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setIsDeleteModalOpen(false)}
                disabled={deleting}
                className="flex-1 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 font-bold text-xs transition-colors cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteService}
                disabled={deleting}
                className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs shadow-lg shadow-rose-900/30 transition-all cursor-pointer flex items-center justify-center gap-1.5"
              >
                <Trash2 size={14} />
                <span>{deleting ? 'Suppression...' : 'Supprimer'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Deep-Link Share Modal (AUDIS) */}
      {showShareModal && service && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex flex-col justify-end"
          onClick={() => setShowShareModal(false)}
        >
          <div
            className="w-full max-w-md mx-auto bg-zinc-950 border-t border-zinc-800 rounded-t-3xl p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-2 border-b border-zinc-800">
              <span className="text-xs font-black uppercase text-white tracking-wider">
                Partager sur AUDIS
              </span>
              <button
                type="button"
                onClick={() => setShowShareModal(false)}
                className="text-zinc-400 hover:text-white cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-3 rounded-2xl bg-zinc-900 border border-zinc-800 text-[11px] text-zinc-300 space-y-1">
              <p className="font-bold text-white truncate">{service.title}</p>
              <p className="text-blue-400 font-mono truncate">{canonicalShareUrl}</p>
            </div>

            {(() => {
              const shareText = encodeURIComponent(
                `Découvre "${service.title}" sur AUDIS :\n${canonicalShareUrl}`
              );
              const encodedUrl = encodeURIComponent(canonicalShareUrl);
              return (
                <div className="grid grid-cols-2 gap-3">
                  <a
                    href={`https://api.whatsapp.com/send?text=${shareText}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setShowShareModal(false)}
                    className="flex items-center justify-center gap-2 p-3 rounded-2xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-400 font-bold text-xs cursor-pointer transition-all"
                  >
                    <Share2 size={15} />
                    <span>WhatsApp</span>
                  </a>

                  <a
                    href={`https://t.me/share/url?url=${encodedUrl}&text=${encodeURIComponent(`Découvre "${service.title}" sur AUDIS`)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setShowShareModal(false)}
                    className="flex items-center justify-center gap-2 p-3 rounded-2xl bg-sky-600/20 hover:bg-sky-600/30 border border-sky-500/40 text-sky-400 font-bold text-xs cursor-pointer transition-all"
                  >
                    <ExternalLink size={15} />
                    <span>Telegram</span>
                  </a>

                  <a
                    href={`https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setShowShareModal(false)}
                    className="flex items-center justify-center gap-2 p-3 rounded-2xl bg-blue-600/20 hover:bg-blue-600/30 border border-blue-500/40 text-blue-400 font-bold text-xs cursor-pointer transition-all"
                  >
                    <Share2 size={15} />
                    <span>Facebook</span>
                  </a>

                  <button
                    type="button"
                    onClick={async () => {
                      await handleCopyLink();
                      setShowShareModal(false);
                    }}
                    className="flex items-center justify-center gap-2 p-3 rounded-2xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 font-bold text-xs cursor-pointer transition-all"
                  >
                    <Copy size={15} />
                    <span>{copiedLink ? 'Lien copié !' : 'Copier le lien'}</span>
                  </button>
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {actionToast && (
        <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full bg-zinc-900 border border-emerald-500/50 text-white text-xs font-bold shadow-2xl">
          {actionToast}
        </div>
      )}
    </div>
  );
};

export default ServiceDetailScreen;

import React, { useState, useEffect, useRef, useMemo } from 'react';
import { 
  ArrowLeft, 
  ShieldCheck, 
  Clock, 
  CheckCircle, 
  AlertTriangle, 
  Lock, 
  Search, 
  X,
  FileCode,
  PackageCheck,
  Eye,
  Download,
  FolderLock,
  ExternalLink,
  ChevronRight,
  Smartphone,
  MessageCircle,
  Radio,
  Truck,
  TrendingUp,
  ShoppingBag,
  BarChart3,
  Play,
  Sparkles,
  Video,
  XCircle,
  WifiOff,
  RefreshCw,
  Zap,
  Heart,
  MessageSquare
} from 'lucide-react';

import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import {
  useNetworkStatus,
  checkRealInternetConnection,
  OFFLINE_ERROR_MESSAGE
} from '../utils/network';
import { OrderItem, ServiceItem, ServiceViewRecord, SubscriptionRecord } from '../types';
import { 
  db, 
  collection, 
  query, 
  where, 
  limit,
  onSnapshot 
} from '../firebase/firebase';
import { 
  verifyClientCodeBySeller, 
  verifySellerCodeByBuyer, 
  disputeOrder, 
  getSupportMailtoLink,
  checkAndAutoReleaseOrders 
} from '../services/escrowService';
import { 
  confirmOrderDelivery, 
  refundOrderDispute 
} from '../services/paymentWorkerService';
import {
  updateLiveOrderStatus,
  cancelLiveOrderByBuyer,
  createOrOpenOrderChat
} from '../services/liveOrderService';
import {
  subscribeToUserSubscription,
  hasActiveLivePro
} from '../services/subscriptionService';
import { SubscriptionModalContext } from '../components/SubscriptionModal';
import WatermarkPreviewModal from '../components/WatermarkPreviewModal';
import {
  getMyMedia,
  getBoostStatus,
  WorkerMyMediaItem
} from '../services/workerService';
import { getWorkerMediaUrl } from '../services/r2StorageService';
import {
  triggerBoostOwnerNotifications,
  BoostStatNotifItem
} from '../services/notificationService';

const USE_BANK_SYSTEM = false;

interface FinanceScreenProps {
  onBack: () => void;
  onOpenService?: (serviceId: string) => void;
  onOpenChat?: (chatId: string) => void;
  onOpenSubscription?: (ctx?: SubscriptionModalContext) => void;
  onOpenProCheckout?: () => void;
}

export const FinanceScreen: React.FC<FinanceScreenProps> = ({
  onBack,
  onOpenService,
  onOpenChat,
  onOpenSubscription,
  onOpenProCheckout
}) => {
  const { currentUser, userProfile } = useAuth();
  const { t } = useLanguage();
  const { isLightTheme } = useTheme();
  const { isOnline, recheck } = useNetworkStatus();

  const [orders, setOrders] = useState<OrderItem[]>([]);
  const [myServices, setMyServices] = useState<ServiceItem[]>([]);
  const [serviceViews, setServiceViews] = useState<ServiceViewRecord[]>([]);
  const [myWorkerVideos, setMyWorkerVideos] = useState<WorkerMyMediaItem[]>([]);
  const [workerBoostRecords, setWorkerBoostRecords] = useState<any[]>([]);
  const [workerBoostAllActive, setWorkerBoostAllActive] = useState(false);
  const [boostsLoading, setBoostsLoading] = useState(false);
  const [boostFilter, setBoostFilter] = useState<'all' | 'active' | 'expired'>('all');
  const boostNotifSignatureRef = useRef<string>('');
  const [userSub, setUserSub] = useState<SubscriptionRecord | null>(null);
  const [loading, setLoading] = useState(false);
  const [offlineError, setOfflineError] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [activeTab, setActiveTab] = useState<'sales' | 'purchases'>('sales');
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'live' | 'normal' | 'pending' | 'delivered' | 'timer' | 'released' | 'disputed'
  >('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null);
  const [openingChatOrderId, setOpeningChatOrderId] = useState<string | null>(null);

  // Modals state
  const [selectedOrderForCode, setSelectedOrderForCode] = useState<OrderItem | null>(null);
  const [codeModalType, setCodeModalType] = useState<'seller_verifying_client' | 'buyer_verifying_seller'>('seller_verifying_client');
  const [inputCode, setInputCode] = useState('');
  const [codeError, setCodeError] = useState<string | null>(null);
  const [codeSuccess, setCodeSuccess] = useState<string | null>(null);
  const [remainingAttempts, setRemainingAttempts] = useState<number>(5);
  const [isVerifying, setIsVerifying] = useState(false);

  // Dispute modal state
  const [disputeOrderTarget, setDisputeOrderTarget] = useState<OrderItem | null>(null);
  const [disputeReason, setDisputeReason] = useState('');
  const [isDisputing, setIsDisputing] = useState(false);

  // Vault modal state (Digital App / Site)
  const [activeVaultOrder, setActiveVaultOrder] = useState<OrderItem | null>(null);

  // Cloudflare Worker actions state
  const [workerActionLoadingId, setWorkerActionLoadingId] = useState<string | null>(null);
  const [workerActionMessage, setWorkerActionMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const handleWorkerConfirmDelivery = async (order: OrderItem) => {
    if (!window.confirm("Avez-vous bien reçu et vérifié votre commande ?\nEn confirmant la réception, le vendeur recevra 90% du montant via PawaPay et AUDIS conservera 10% de commission.")) {
      return;
    }
    setWorkerActionLoadingId(order.id);
    setWorkerActionMessage(null);
    try {
      const res = await confirmOrderDelivery(order);
      setWorkerActionMessage({ type: 'success', text: res.message });
    } catch (err: any) {
      setWorkerActionMessage({ type: 'error', text: err.message || "Erreur lors de la confirmation de livraison." });
    } finally {
      setWorkerActionLoadingId(null);
    }
  };

  const handleWorkerRefundDispute = async (order: OrderItem) => {
    const reason = window.prompt("Veuillez indiquer la raison de la contestation / demande de remboursement :");
    if (reason === null) return;
    setWorkerActionLoadingId(order.id);
    setWorkerActionMessage(null);
    try {
      const res = await refundOrderDispute(order, reason);
      setWorkerActionMessage({ type: 'success', text: res.message });
    } catch (err: any) {
      setWorkerActionMessage({ type: 'error', text: err.message || "Erreur lors de la demande de remboursement." });
    } finally {
      setWorkerActionLoadingId(null);
    }
  };

  // Watermark Image Preview modal state (Digital Image)
  const [previewImageOrder, setPreviewImageOrder] = useState<OrderItem | null>(null);

  // Real-time Firestore query for orders involving the current user (as buyer or seller)
  useEffect(() => {
    if (!currentUser) {
      setOrders([]);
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

    // Trigger auto-release check for expired timers
    checkAndAutoReleaseOrders().catch(console.error);

    const ordersRef = collection(db, 'orders');
    const qBuyer = query(ordersRef, where('buyerId', '==', currentUser.uid));
    const qSeller = query(ordersRef, where('sellerId', '==', currentUser.uid));

    let buyerList: OrderItem[] = [];
    let sellerList: OrderItem[] = [];

    const updateCombined = () => {
      if (isCancelled) return;
      const map = new Map<string, OrderItem>();
      [...buyerList, ...sellerList].forEach((o) => map.set(o.id, o));
      
      const combined = Array.from(map.values()).sort((a, b) => {
        const getMs = (dateVal: any) => {
          if (!dateVal) return 0;
          if (typeof dateVal.toMillis === 'function') return dateVal.toMillis();
          if (typeof dateVal.toDate === 'function') return dateVal.toDate().getTime();
          if (dateVal.seconds) return dateVal.seconds * 1000;
          return 0;
        };
        return getMs(b.createdAt) - getMs(a.createdAt);
      });

      setOrders(combined);
      setOfflineError(false);
      setLoading(false);
    };

    const unsubBuyer = onSnapshot(qBuyer, (snapBuyer) => {
      buyerList = snapBuyer.docs.map((d) => ({ id: d.id, ...d.data() } as OrderItem));
      updateCombined();
    }, async (err) => {
      console.error('Buyer orders listener error:', err);
      const online = await checkRealInternetConnection(2500, true);
      if (!online && !isCancelled) setOfflineError(true);
      if (!isCancelled) setLoading(false);
    });

    const unsubSeller = onSnapshot(qSeller, (snapSeller) => {
      sellerList = snapSeller.docs.map((d) => ({ id: d.id, ...d.data() } as OrderItem));
      updateCombined();
    }, async (err) => {
      console.error('Seller orders listener error:', err);
      const online = await checkRealInternetConnection(2500, true);
      if (!online && !isCancelled) setOfflineError(true);
      if (!isCancelled) setLoading(false);
    });

    return () => {
      isCancelled = true;
      unsubBuyer();
      unsubSeller();
    };
  }, [currentUser, reloadNonce]);

  useEffect(() => {
    if (isOnline && offlineError) {
      setOfflineError(false);
      setReloadNonce((n) => n + 1);
    }
  }, [isOnline, offlineError]);

  // Real-time Pro subscription + seller's services + real product views
  useEffect(() => {
    if (!currentUser?.uid) {
      setUserSub(null);
      setMyServices([]);
      setServiceViews([]);
      return;
    }

    const unsubSub = subscribeToUserSubscription(currentUser.uid, (sub) => {
      setUserSub(sub);
    });

    const qServices = query(
      collection(db, 'services'),
      where('ownerId', '==', currentUser.uid),
      limit(100)
    );
    const unsubServices = onSnapshot(
      qServices,
      (snap) => {
        setMyServices(snap.docs.map((d) => ({ ...(d.data() as ServiceItem), id: d.id })));
      },
      () => {}
    );

    const qViews = query(
      collection(db, 'service_views'),
      where('ownerId', '==', currentUser.uid),
      limit(500)
    );
    const unsubViews = onSnapshot(
      qViews,
      (snap) => {
        setServiceViews(snap.docs.map((d) => ({ id: d.id, ...(d.data() as ServiceViewRecord) })));
      },
      () => {}
    );

    return () => {
      unsubSub();
      unsubServices();
      unsubViews();
    };
  }, [currentUser?.uid]);

  // Fetch owner's Worker videos & boost status (available to ALL users, PRO or non-PRO)
  useEffect(() => {
    if (!currentUser?.uid) {
      setMyWorkerVideos([]);
      setWorkerBoostRecords([]);
      setWorkerBoostAllActive(false);
      setBoostsLoading(false);
      return;
    }

    let cancelled = false;
    setBoostsLoading(true);
    Promise.all([
      getMyMedia(currentUser.uid).catch(() => [] as WorkerMyMediaItem[]),
      getBoostStatus(currentUser.uid).catch(() => ({
        boosted: false,
        single: false,
        all: false,
        boosts: [] as any[]
      }))
    ])
      .then(([mediaList, boostStatus]) => {
        if (cancelled) return;
        setMyWorkerVideos(Array.isArray(mediaList) ? mediaList : []);
        setWorkerBoostRecords(Array.isArray(boostStatus?.boosts) ? boostStatus.boosts : []);
        setWorkerBoostAllActive(Boolean(boostStatus?.all));
      })
      .finally(() => {
        if (!cancelled) setBoostsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [currentUser?.uid, reloadNonce]);

  // Strictly Pro badge only (never business accountType)
  const hasProBadge = Boolean(
    userProfile?.isPro || userProfile?.isPremium || hasActiveLivePro(userSub, userProfile)
  );

  // Real calculations strictly from database
  const mySales = currentUser ? orders.filter((o) => o.sellerId === currentUser.uid) : [];
  const myPurchases = currentUser ? orders.filter((o) => o.buyerId === currentUser.uid) : [];

  const isLiveOrder = (o: OrderItem) => o.source === 'live' || Boolean(o.liveId);
  const activeSales = mySales.filter((o) => o.status !== 'annulée');

  const getMsFromTimestamp = (val: any): number => {
    if (!val) return 0;
    if (typeof val?.toMillis === 'function') return val.toMillis();
    if (typeof val?.toDate === 'function') return val.toDate().getTime();
    if (typeof val === 'number') return val;
    if (val?.seconds) return val.seconds * 1000;
    const parsed = Date.parse(String(val));
    return Number.isFinite(parsed) ? parsed : 0;
  };

  type ProvenanceBucket = 'video' | 'reel' | 'live' | 'accueil';
  const normalizeSource = (src?: string, liveId?: string): ProvenanceBucket => {
    const s = String(src || '').toLowerCase();
    if (s === 'live' || Boolean(liveId)) return 'live';
    if (s === 'reel') return 'reel';
    if (s === 'video' || s === 'video_basket') return 'video';
    return 'accueil';
  };

  const PROVENANCE_META: Array<{ id: ProvenanceBucket; label: string; colorClass: string }> = [
    { id: 'video', label: 'Vidéos', colorClass: 'bg-blue-500' },
    { id: 'reel', label: 'Réels', colorClass: 'bg-amber-400' },
    { id: 'live', label: 'Lives', colorClass: 'bg-rose-500' },
    { id: 'accueil', label: 'Accueil / Boutique', colorClass: 'bg-emerald-400' }
  ];

  // Aggregate views per service (real Firestore viewCount/viewsCount & service_views events)
  const eventsByServiceMap = new Map<string, number>();
  serviceViews.forEach((v) => {
    if (!v.serviceId) return;
    eventsByServiceMap.set(v.serviceId, (eventsByServiceMap.get(v.serviceId) || 0) + 1);
  });

  const serviceViewStats = myServices.map((srv) => {
    const docViews = Math.max(Number(srv.viewCount || 0), Number(srv.viewsCount || 0));
    const eventViews = eventsByServiceMap.get(srv.id) || 0;
    const views = Math.max(docViews, eventViews);
    return {
      id: srv.id,
      title: srv.title || 'Produit',
      views
    };
  });

  const totalViewsFromServices = serviceViewStats.reduce((sum, item) => sum + item.views, 0);
  const totalProductViews = Math.max(serviceViews.length, totalViewsFromServices);

  // Boosted products & videos statistics (unlocked for ALL users — PRO and non-PRO)
  const boostedItems = useMemo(() => {
    const now = Date.now();
    const list: Array<
      BoostStatNotifItem & {
        endMs: number;
        startMs: number;
        videoUrl?: string;
        boostLabel?: string;
      }
    > = [];

    // 1. Boosted or previously-boosted products/services
    const ordersByService = new Map<string, number>();
    activeSales.forEach((o) => {
      const sid = o.serviceId || o.productId;
      if (!sid) return;
      ordersByService.set(sid, (ordersByService.get(sid) || 0) + 1);
    });

    myServices.forEach((srv) => {
      const raw = srv as any;
      const hasBoostMeta = Boolean(
        srv.isBoosted ||
          raw.boostIsActive ||
          raw.boostStartDate ||
          raw.boostEndDate ||
          raw.boostUntil ||
          raw.boostDays
      );
      if (!hasBoostMeta) return;

      const endMs = getMsFromTimestamp(raw.boostEndDate || raw.boostUntil);
      const startMs = getMsFromTimestamp(raw.boostStartDate);
      const isActive = endMs > 0 ? endMs > now : Boolean(raw.boostIsActive || srv.isBoosted);
      const daysLeft = endMs > now ? Math.max(1, Math.ceil((endMs - now) / 86400000)) : 0;
      const views = Math.max(
        Number(srv.viewCount || 0),
        Number(srv.viewsCount || 0),
        eventsByServiceMap.get(srv.id) || 0
      );
      const likes = Number(
        raw.likesCount ?? raw.likeCount ?? raw.likes ?? raw.favoritesCount ?? 0
      );
      const commentsOrOrders = ordersByService.get(srv.id) || 0;
      const rawImg = srv.imageUrl || srv.images?.[0] || raw.imageKeys?.[0] || '';
      const imageUrl = rawImg ? getWorkerMediaUrl(rawImg, currentUser?.uid) : undefined;

      list.push({
        id: srv.id,
        kind: 'product',
        title: srv.title || 'Produit boosté',
        imageUrl,
        views,
        likes,
        commentsOrOrders,
        isActive,
        daysLeft,
        endDateIso: endMs > 0 ? new Date(endMs).toISOString().slice(0, 10) : undefined,
        endMs,
        startMs,
        boostLabel: raw.boostDays ? `${raw.boostDays}j` : undefined
      });
    });

    // 2. Boosted or previously-boosted Worker videos/reels
    const workerBoostByMediaId = new Map<string, any>();
    workerBoostRecords.forEach((b) => {
      const mid = b?.mediaId || b?.videoId || b?.targetId || b?.id;
      if (mid) workerBoostByMediaId.set(String(mid), b);
    });

    const profileBoostEndMs = getMsFromTimestamp(
      (userProfile as any)?.boostEndDate || (userProfile as any)?.boostUntil
    );
    const hasWholeAccountBoost =
      workerBoostAllActive ||
      Boolean(
        (userProfile as any)?.boostIsActive &&
          ((userProfile as any)?.boostScope === 'all' ||
            (userProfile as any)?.boostType === 'all' ||
            (userProfile as any)?.boostType === 'account') &&
          (profileBoostEndMs === 0 || profileBoostEndMs > now)
      );

    myWorkerVideos.forEach((vid) => {
      const kindLower = String(vid.kind || '').toLowerCase();
      const isVideoLike =
        !kindLower ||
        kindLower.includes('video') ||
        kindLower.includes('reel') ||
        kindLower.includes('short');
      if (!isVideoLike) return;

      const matchedBoost =
        workerBoostByMediaId.get(String(vid.mediaId || '')) ||
        workerBoostByMediaId.get(String(vid.id || ''));

      const hasBoostMeta = Boolean(
        vid.isBoosted ||
          vid.isProBoosted ||
          vid.boostedUntil ||
          matchedBoost ||
          hasWholeAccountBoost
      );
      if (!hasBoostMeta) return;

      const endMs = getMsFromTimestamp(
        vid.boostedUntil ||
          matchedBoost?.expiresAt ||
          matchedBoost?.boostedUntil ||
          matchedBoost?.boostEndDate ||
          matchedBoost?.endDate ||
          (hasWholeAccountBoost ? profileBoostEndMs : 0)
      );
      const startMs = getMsFromTimestamp(
        matchedBoost?.createdAt || matchedBoost?.startDate || vid.createdAt
      );
      const isActive =
        endMs > 0
          ? endMs > now
          : Boolean(vid.isBoosted || vid.isProBoosted || matchedBoost?.active || hasWholeAccountBoost);
      const daysLeft = endMs > now ? Math.max(1, Math.ceil((endMs - now) / 86400000)) : 0;
      const vidId = vid.mediaId || vid.id;
      const rawThumb = (vid as any).thumbnailUrl || (vid as any).thumbnailKey || '';
      const imageUrl = rawThumb ? getWorkerMediaUrl(rawThumb, currentUser?.uid) : undefined;

      list.push({
        id: vidId,
        kind: 'video',
        title: (vid.title || vid.caption || 'Vidéo Réel boostée').trim(),
        imageUrl,
        videoUrl: vid.url || undefined,
        views: Number(vid.viewCount || 0),
        likes: Number(vid.likeCount || 0),
        commentsOrOrders: Number(vid.commentCount || 0),
        isActive,
        daysLeft,
        endDateIso: endMs > 0 ? new Date(endMs).toISOString().slice(0, 10) : undefined,
        endMs,
        startMs,
        boostLabel: matchedBoost?.days ? `${matchedBoost.days}j` : undefined
      });
    });

    return list.sort((a, b) => {
      if (a.isActive !== b.isActive) return a.isActive ? -1 : 1;
      if (b.views !== a.views) return b.views - a.views;
      return b.endMs - a.endMs;
    });
  }, [
    myServices,
    myWorkerVideos,
    workerBoostRecords,
    workerBoostAllActive,
    activeSales,
    eventsByServiceMap,
    currentUser?.uid,
    userProfile
  ]);

  const activeBoostsCount = boostedItems.filter((b) => b.isActive).length;
  const expiredBoostsCount = boostedItems.length - activeBoostsCount;
  const totalBoostViews = boostedItems.reduce((sum, b) => sum + b.views, 0);
  const totalBoostLikes = boostedItems.reduce((sum, b) => sum + b.likes, 0);
  const totalBoostEngagement = boostedItems.reduce((sum, b) => sum + b.commentsOrOrders, 0);
  const filteredBoostedItems = boostedItems.filter((item) => {
    if (boostFilter === 'active') return item.isActive;
    if (boostFilter === 'expired') return !item.isActive;
    return true;
  });

  // Notify boost owner (daily active summary + one-time expired notice, PRO & non-PRO)
  useEffect(() => {
    if (!currentUser?.uid || boostedItems.length === 0) return;
    const sig = boostedItems
      .map((i) => `${i.kind}:${i.id}:${i.isActive ? 1 : 0}:${i.views}:${i.likes}:${i.commentsOrOrders}`)
      .join('|');
    if (boostNotifSignatureRef.current === sig) return;
    boostNotifSignatureRef.current = sig;
    triggerBoostOwnerNotifications(boostedItems);
  }, [currentUser?.uid, boostedItems]);
  const totalOrdersReceived = activeSales.length;
  const conversionRatePct = totalProductViews > 0
    ? Math.min(100, (totalOrdersReceived / totalProductViews) * 100)
    : 0;

  // Provenance breakdown (Orders + Views)
  const orderSourceCounts: Record<ProvenanceBucket, number> = {
    video: 0,
    reel: 0,
    live: 0,
    accueil: 0
  };
  activeSales.forEach((o) => {
    const key = normalizeSource(o.source, o.liveId);
    orderSourceCounts[key] += 1;
  });

  const viewSourceCounts: Record<ProvenanceBucket, number> = {
    video: 0,
    reel: 0,
    live: 0,
    accueil: 0
  };
  serviceViews.forEach((v) => {
    const key = normalizeSource(v.source);
    viewSourceCounts[key] += 1;
  });

  const useOrdersForTopSource = totalOrdersReceived > 0;
  const sourceBaseMap = useOrdersForTopSource ? orderSourceCounts : viewSourceCounts;
  const sourceBaseTotal = useOrdersForTopSource ? totalOrdersReceived : serviceViews.length;

  let topSourceLabel = 'Aucune donnée';
  let topSourceSharePct = 0;
  if (sourceBaseTotal > 0) {
    const sortedSources = [...PROVENANCE_META].sort(
      (a, b) => sourceBaseMap[b.id] - sourceBaseMap[a.id]
    );
    const best = sortedSources[0];
    if (best && sourceBaseMap[best.id] > 0) {
      topSourceLabel = best.label;
      topSourceSharePct = Math.round((sourceBaseMap[best.id] / sourceBaseTotal) * 100);
    }
  }

  // Top viewed & Top sold leaderboards (strictly real data)
  const topViewedProducts = [...serviceViewStats]
    .filter((s) => s.views > 0)
    .sort((a, b) => b.views - a.views)
    .slice(0, 4);

  const productCounts = new Map<string, { id: string; title: string; qty: number }>();
  activeSales.forEach((o) => {
    const id = o.productId || o.serviceId || o.productName || o.serviceTitle || 'Produit';
    const title = o.productName || o.serviceTitle || 'Produit';
    const qty = Number(o.quantity || 1);
    const cur = productCounts.get(id) || { id, title, qty: 0 };
    cur.qty += qty;
    productCounts.set(id, cur);
  });
  const topSoldProducts = Array.from(productCounts.values())
    .sort((a, b) => b.qty - a.qty)
    .slice(0, 4);

  // Last 7 days real activity (views + orders)
  const dayShortNames = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'];
  const dayBuckets = new Map<string, { key: string; label: string; views: number; orders: number }>();
  const orderedKeys: string[] = [];
  for (let i = 6; i >= 0; i--) {
    const dt = new Date();
    dt.setHours(0, 0, 0, 0);
    dt.setDate(dt.getDate() - i);
    const yyyy = dt.getFullYear();
    const mm = String(dt.getMonth() + 1).padStart(2, '0');
    const dd = String(dt.getDate()).padStart(2, '0');
    const key = `${yyyy}-${mm}-${dd}`;
    orderedKeys.push(key);
    dayBuckets.set(key, {
      key,
      label: dayShortNames[dt.getDay()],
      views: 0,
      orders: 0
    });
  }

  const toDayKey = (ms: number): string | null => {
    if (!ms) return null;
    const dt = new Date(ms);
    const yyyy = dt.getFullYear();
    const mm = String(dt.getMonth() + 1).padStart(2, '0');
    const dd = String(dt.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  };

  serviceViews.forEach((v) => {
    const k = toDayKey(getMsFromTimestamp(v.createdAt));
    if (k && dayBuckets.has(k)) {
      dayBuckets.get(k)!.views += 1;
    }
  });

  activeSales.forEach((o) => {
    const k = toDayKey(getMsFromTimestamp(o.createdAt));
    if (k && dayBuckets.has(k)) {
      dayBuckets.get(k)!.orders += 1;
    }
  });

  const last7Days = orderedKeys.map((k) => dayBuckets.get(k)!);
  const totalViews7d = last7Days.reduce((sum, d) => sum + d.views, 0);
  const totalOrders7d = last7Days.reduce((sum, d) => sum + d.orders, 0);
  const maxChartViews = Math.max(1, ...last7Days.map((d) => d.views));
  const maxChartOrders = Math.max(1, ...last7Days.map((d) => d.orders));

  // Real data insight summary
  let insightText =
    'Aucune activité enregistrée pour le moment. Publie tes produits en Vidéo, Réel ou Live pour suivre tes vues et conversions réelles.';
  if (totalProductViews > 0 || totalOrdersReceived > 0) {
    const parts: string[] = [];
    if (topSourceSharePct > 0 && topSourceLabel !== 'Aucune donnée') {
      parts.push(
        `Ta meilleure source est ${topSourceLabel} (${topSourceSharePct}% ${useOrdersForTopSource ? 'des commandes' : 'des vues'}).`
      );
    }
    if (totalProductViews > 0) {
      parts.push(`Taux de conversion actuel : ${conversionRatePct.toFixed(1)}% (${totalOrdersReceived} commande(s) sur ${totalProductViews} vue(s)).`);
    }
    if (topSoldProducts[0]) {
      parts.push(`Meilleure vente : ${topSoldProducts[0].title} (${topSoldProducts[0].qty} unité(s)).`);
    } else if (topViewedProducts[0]) {
      parts.push(`Produit le plus consulté : ${topViewedProducts[0].title} (${topViewedProducts[0].views} vue(s)).`);
    }
    if (parts.length > 0) {
      insightText = parts.join(' ');
    }
  }

  // Active tab list: sales or purchases, prioritizing Live orders at top
  const currentTabOrders = [...(activeTab === 'sales' ? mySales : myPurchases)].sort((a, b) => {
    const aLive = isLiveOrder(a) ? 1 : 0;
    const bLive = isLiveOrder(b) ? 1 : 0;
    if (aLive !== bLive) return bLive - aLive;
    return 0;
  });

  // Filter by status and search query
  const filteredOrders = currentTabOrders.filter((o) => {
    if (statusFilter === 'live' && !isLiveOrder(o)) return false;
    if (statusFilter === 'normal' && isLiveOrder(o)) return false;
    if (
      statusFilter === 'pending' &&
      o.status !== 'en_attente' &&
      o.status !== 'en attente' &&
      o.status !== 'pending_delivery' &&
      o.status !== 'commande_laissee'
    ) {
      return false;
    }
    if (
      statusFilter === 'delivered' &&
      o.status !== 'livrée' &&
      o.status !== 'livre' &&
      o.status !== 'released'
    ) {
      return false;
    }
    if (statusFilter === 'timer' && o.status !== 'timer_started') return false;
    if (statusFilter === 'released' && o.status !== 'released' && o.status !== 'livrée' && o.status !== 'livre') return false;
    if (statusFilter === 'disputed' && o.status !== 'disputed' && o.status !== 'conteste') return false;

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchNum = o.orderNumber?.toLowerCase().includes(q);
      const matchTitle = (o.productName || o.serviceTitle || '').toLowerCase().includes(q);
      const matchBuyer = o.buyerName?.toLowerCase().includes(q);
      const matchSeller = o.sellerName?.toLowerCase().includes(q);
      const matchLive = o.liveTitle?.toLowerCase().includes(q);
      return matchNum || matchTitle || matchBuyer || matchSeller || matchLive;
    }
    return true;
  });

  const handleOpenOrderChat = async (order: OrderItem) => {
    if (!currentUser) return;
    setOpeningChatOrderId(order.id);
    try {
      const chatId = await createOrOpenOrderChat({
        order,
        currentUserId: currentUser.uid,
        currentUserName: userProfile?.displayName || currentUser.displayName || 'Membre',
        currentUserPhoto: userProfile?.photoURL || currentUser.photoURL || ''
      });
      onOpenChat?.(chatId);
    } catch (err: any) {
      setWorkerActionMessage({ type: 'error', text: err?.message || 'Impossible d’ouvrir le chat.' });
    } finally {
      setOpeningChatOrderId(null);
    }
  };

  const handleStatusTransition = async (
    order: OrderItem,
    nextStatus: 'confirmée' | 'expédiée' | 'livrée' | 'annulée'
  ) => {
    if (!currentUser) return;
    setUpdatingOrderId(order.id);
    try {
      await updateLiveOrderStatus(order, nextStatus, currentUser.uid);
      setWorkerActionMessage({
        type: 'success',
        text: `Commande #${order.orderNumber || order.id.slice(0, 6)} passée à "${nextStatus}".`
      });
    } catch (err: any) {
      setWorkerActionMessage({ type: 'error', text: err?.message || 'Erreur mise à jour statut.' });
    } finally {
      setUpdatingOrderId(null);
    }
  };

  const handleBuyerCancelOrder = async (order: OrderItem) => {
    if (!currentUser) return;
    if (!window.confirm('Voulez-vous vraiment annuler cette commande ? Le stock sera restauré.')) return;
    setUpdatingOrderId(order.id);
    try {
      await cancelLiveOrderByBuyer(order, currentUser.uid);
      setWorkerActionMessage({ type: 'success', text: 'Commande annulée et stock restauré.' });
    } catch (err: any) {
      setWorkerActionMessage({ type: 'error', text: err?.message || 'Annulation impossible.' });
    } finally {
      setUpdatingOrderId(null);
    }
  };

  // Open Handover Code Modal
  const openCodeModal = (order: OrderItem, type: 'seller_verifying_client' | 'buyer_verifying_seller') => {
    setSelectedOrderForCode(order);
    setCodeModalType(type);
    setInputCode('');
    setCodeError(null);
    setCodeSuccess(null);
    const existingAttempts = type === 'seller_verifying_client' 
      ? (order.clientCodeAttempts || 0) 
      : (order.sellerCodeAttempts || 0);
    setRemainingAttempts(Math.max(0, 5 - existingAttempts));
  };

  // Submit code verification
  const handleVerifyCodeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrderForCode || !currentUser) return;

    setIsVerifying(true);
    setCodeError(null);
    setCodeSuccess(null);

    try {
      if (codeModalType === 'seller_verifying_client') {
        const res = await verifyClientCodeBySeller(selectedOrderForCode.id, inputCode, currentUser.uid);
        if (res.success) {
          setCodeSuccess(res.message);
          setTimeout(() => setSelectedOrderForCode(null), 1800);
        } else {
          setRemainingAttempts(res.remainingAttempts);
          setCodeError(res.message);
        }
      } else {
        const res = await verifySellerCodeByBuyer(selectedOrderForCode.id, inputCode, currentUser.uid);
        if (res.success) {
          setCodeSuccess(res.message);
          setTimeout(() => setSelectedOrderForCode(null), 1800);
        } else {
          setRemainingAttempts(res.remainingAttempts);
          setCodeError(res.message);
        }
      }
    } catch (err: any) {
      setCodeError(err.message || "Erreur de validation du code.");
    } finally {
      setIsVerifying(false);
    }
  };

  // Submit dispute
  const handleDisputeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!disputeOrderTarget || !currentUser) return;

    setIsDisputing(true);
    try {
      await disputeOrder(disputeOrderTarget.id, currentUser.uid, disputeReason);
      setDisputeOrderTarget(null);
      setDisputeReason('');
    } catch (err: any) {
      setWorkerActionMessage({ type: 'error', text: err.message || "Erreur lors de l'ouverture du litige." });
    } finally {
      setIsDisputing(false);
    }
  };

  // Format countdown for 3-day timer
  const formatTimerRemaining = (releaseDeadline: any): string => {
    if (!releaseDeadline) return '72 heures';
    let targetMs = 0;
    if (typeof releaseDeadline.toMillis === 'function') targetMs = releaseDeadline.toMillis();
    else if (typeof releaseDeadline.toDate === 'function') targetMs = releaseDeadline.toDate().getTime();
    else if (typeof releaseDeadline === 'number') targetMs = releaseDeadline;
    else if (releaseDeadline.seconds) targetMs = releaseDeadline.seconds * 1000;

    const diff = targetMs - Date.now();
    if (diff <= 0) return 'Délai expiré (Libération en cours)';

    const hours = Math.floor(diff / (1000 * 60 * 60));
    const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
    return `${hours}h ${minutes}m restants`;
  };

  return (
    <div className="min-h-screen bg-zinc-950 pb-28 text-zinc-100">
      {/* Top Header Edge-to-Edge */}
      <header
        className="sticky top-0 z-30 w-full backdrop-blur-xl bg-zinc-950/90 border-b border-zinc-800 px-4 pb-3.5 flex items-center justify-between"
        style={{ paddingTop: 'max(var(--safe-top, 0px), 14px)' }}
      >
        <button
          onClick={onBack}
          className="px-3 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-850 text-zinc-300 hover:text-white transition-colors cursor-pointer flex items-center gap-2 text-xs font-semibold"
        >
          <ArrowLeft size={16} />
          <span>Retour</span>
        </button>
        <span className="text-xs font-black uppercase tracking-wider text-zinc-100">
          FINANCE &amp; STATS
        </span>
        <div className="w-16" />
      </header>

      <main className="max-w-4xl md:max-w-7xl mx-auto p-4 sm:p-6 md:grid md:grid-cols-12 md:gap-6 items-start space-y-6 md:space-y-0">
        {(offlineError || !isOnline) && (
          <div
            className={`md:col-span-12 p-3.5 rounded-2xl border flex items-center justify-between gap-3 ${
              isLightTheme ? 'bg-rose-50 border-rose-200 text-rose-900' : 'bg-zinc-900 border-rose-500/40 text-zinc-100'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <WifiOff size={17} className="text-rose-500 shrink-0" />
              <span className="text-xs font-semibold leading-snug">{OFFLINE_ERROR_MESSAGE}</span>
            </div>
            <button
              type="button"
              onClick={async () => {
                const ok = await recheck();
                if (ok) {
                  setOfflineError(false);
                  setReloadNonce((n) => n + 1);
                }
              }}
              className="shrink-0 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
            >
              <RefreshCw size={12} />
              <span>Réessayer</span>
            </button>
          </div>
        )}
        {/* LEFT COLUMN ON TABLET/PC: Title + PRO SaaS Stats */}
        <div className="md:col-span-5 space-y-5 md:sticky md:top-20">
        {/* Title */}
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-400/10 border border-amber-400/30 text-amber-300 text-xs font-bold">
            <BarChart3 size={14} />
            <span>FINANCE &amp; STATS AUDIS</span>
          </div>
          <h1 className="text-2xl font-bold text-white tracking-tight">
            FINANCE &amp; STATS
          </h1>
          <p className="text-xs text-zinc-400 leading-relaxed max-w-2xl">
            Statistiques réelles de ta boutique (vues, provenance des commandes, conversion) et suivi direct de toutes tes ventes et achats.
          </p>
        </div>

        {/* ============================================================
            MES BOOSTS & STATISTIQUES (ACCESSIBLE À TOUS — PRO & NON-PRO)
            ============================================================ */}
        <section className="rounded-3xl border border-amber-400/25 bg-zinc-900/80 p-4 sm:p-5 space-y-4 shadow-lg shadow-black/20">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <div className="inline-flex items-center gap-1.5 text-amber-400 text-[10px] font-black uppercase tracking-wider">
                <Zap size={12} className="fill-amber-400" />
                <span>Boosts &amp; Performances</span>
              </div>
              <h2 className="text-sm sm:text-base font-black text-white leading-tight">
                Statistiques des produits &amp; vidéos boostés
              </h2>
              <p className="text-[11px] text-zinc-400 leading-snug">
                Suis en direct les vues, j&apos;aime, commandes et commentaires de tes boosts, même sans compte PRO.
              </p>
            </div>
            {onOpenSubscription && (
              <button
                type="button"
                onClick={() => onOpenSubscription({ initialPack: 'boost' })}
                className="shrink-0 px-3 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-zinc-950 text-[11px] font-black flex items-center gap-1 cursor-pointer transition-colors"
              >
                <Zap size={12} />
                <span>Booster</span>
              </button>
            )}
          </div>

          {/* Summary KPIs */}
          <div className="grid grid-cols-4 gap-2">
            <div className="p-2.5 rounded-2xl bg-zinc-950/90 border border-zinc-800 text-center">
              <span className="text-[9px] font-bold uppercase text-zinc-400 block">Actifs</span>
              <span className="text-base font-black text-amber-400 tabular-nums">
                {activeBoostsCount}
              </span>
            </div>
            <div className="p-2.5 rounded-2xl bg-zinc-950/90 border border-zinc-800 text-center">
              <span className="text-[9px] font-bold uppercase text-zinc-400 block">Vues</span>
              <span className="text-base font-black text-white tabular-nums">
                {totalBoostViews}
              </span>
            </div>
            <div className="p-2.5 rounded-2xl bg-zinc-950/90 border border-zinc-800 text-center">
              <span className="text-[9px] font-bold uppercase text-zinc-400 block">J&apos;aime</span>
              <span className="text-base font-black text-rose-400 tabular-nums">
                {totalBoostLikes}
              </span>
            </div>
            <div className="p-2.5 rounded-2xl bg-zinc-950/90 border border-zinc-800 text-center">
              <span className="text-[9px] font-bold uppercase text-zinc-400 block">Cmd/Com</span>
              <span className="text-base font-black text-emerald-400 tabular-nums">
                {totalBoostEngagement}
              </span>
            </div>
          </div>

          {/* Filter controls */}
          {boostedItems.length > 0 && (
            <div className="flex items-center gap-1.5 text-[11px] font-bold">
              {(
                [
                  { id: 'all', label: `Tous (${boostedItems.length})` },
                  { id: 'active', label: `Actifs (${activeBoostsCount})` },
                  { id: 'expired', label: `Expirés (${expiredBoostsCount})` }
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setBoostFilter(tab.id)}
                  className={`px-3 py-1.5 rounded-xl border transition-colors cursor-pointer ${
                    boostFilter === tab.id
                      ? 'bg-amber-400/15 border-amber-400/50 text-amber-300'
                      : 'bg-zinc-950/70 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          )}

          {/* Boosted items list */}
          {boostsLoading && boostedItems.length === 0 ? (
            <div className="space-y-2">
              {[1, 2].map((i) => (
                <div
                  key={i}
                  className="h-16 rounded-2xl bg-zinc-950/80 border border-zinc-800 animate-pulse"
                />
              ))}
            </div>
          ) : boostedItems.length === 0 ? (
            <div className="p-4 rounded-2xl bg-zinc-950/80 border border-dashed border-zinc-800 text-center space-y-2.5">
              <p className="text-xs text-zinc-400 leading-relaxed">
                Tu n&apos;as encore aucun produit ni aucune vidéo boostée. Dès que tu lances un boost, ses vues, j&apos;aime, commandes et alertes d&apos;expiration s&apos;afficheront ici.
              </p>
              {onOpenSubscription && (
                <button
                  type="button"
                  onClick={() => onOpenSubscription({ initialPack: 'boost' })}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-zinc-950 text-xs font-black cursor-pointer transition-colors"
                >
                  <Zap size={13} />
                  <span>Lancer mon premier boost</span>
                </button>
              )}
            </div>
          ) : filteredBoostedItems.length === 0 ? (
            <div className="p-3.5 rounded-2xl bg-zinc-950/70 border border-zinc-800 text-center text-xs text-zinc-400">
              Aucun boost dans cette catégorie.
            </div>
          ) : (
            <div className="space-y-2.5 max-h-80 overflow-y-auto pr-0.5">
              {filteredBoostedItems.map((item) => {
                const isClickableProduct = item.kind === 'product' && Boolean(onOpenService);
                return (
                  <div
                    key={`${item.kind}_${item.id}`}
                    onClick={() => {
                      if (isClickableProduct) onOpenService?.(item.id);
                    }}
                    className={`p-3 rounded-2xl bg-zinc-950/90 border border-zinc-800 flex items-center gap-3 ${
                      isClickableProduct ? 'hover:border-amber-400/40 cursor-pointer transition-colors' : ''
                    }`}
                  >
                    {/* Thumbnail */}
                    <div className="w-12 h-12 rounded-xl overflow-hidden bg-zinc-900 border border-zinc-800 shrink-0 flex items-center justify-center relative">
                      {item.imageUrl ? (
                        <img
                          src={item.imageUrl}
                          alt={item.title}
                          className="w-full h-full object-cover"
                        />
                      ) : item.kind === 'video' ? (
                        <Video size={18} className="text-amber-400" />
                      ) : (
                        <ShoppingBag size={18} className="text-blue-400" />
                      )}
                    </div>

                    {/* Details & Metrics */}
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-white truncate">
                          {item.title}
                        </span>
                        <span
                          className={`shrink-0 px-2 py-0.5 rounded-md text-[10px] font-black ${
                            item.isActive
                              ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                              : 'bg-zinc-800 text-zinc-400 border border-zinc-700'
                          }`}
                        >
                          {item.isActive
                            ? item.daysLeft > 0
                              ? `Actif • ${item.daysLeft}j`
                              : 'Actif'
                            : 'Expiré'}
                        </span>
                      </div>

                      <div className="flex items-center flex-wrap gap-x-3 gap-y-1 text-[11px] text-zinc-400 tabular-nums">
                        <span className="text-[10px] font-bold uppercase text-amber-300/90">
                          {item.kind === 'video' ? 'Vidéo' : 'Produit'}
                        </span>
                        <span className="inline-flex items-center gap-1 text-zinc-200 font-semibold">
                          <Eye size={11} className="text-blue-400" />
                          {item.views}
                        </span>
                        <span className="inline-flex items-center gap-1 text-zinc-200 font-semibold">
                          <Heart size={11} className="text-rose-400" />
                          {item.likes}
                        </span>
                        <span className="inline-flex items-center gap-1 text-zinc-200 font-semibold">
                          {item.kind === 'video' ? (
                            <MessageSquare size={11} className="text-emerald-400" />
                          ) : (
                            <ShoppingBag size={11} className="text-emerald-400" />
                          )}
                          {item.commentsOrOrders} {item.kind === 'video' ? 'comm.' : 'cmd'}
                        </span>
                        {!item.isActive && item.endDateIso && (
                          <span className="text-[10px] text-zinc-500">
                            Fin : {item.endDateIso}
                          </span>
                        )}
                      </div>
                    </div>

                    {isClickableProduct && (
                      <ChevronRight size={16} className="text-zinc-500 shrink-0" />
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* ============================================================
            BLOC STATS SAAS (UNIQUEMENT CE BLOC EST FLOUTÉ SI NON PRO)
            ============================================================ */}
        <div className="relative rounded-3xl overflow-hidden border border-zinc-800 bg-zinc-900/70">
          <div className={!hasProBadge ? 'p-4 sm:p-5 space-y-4 blur-md pointer-events-none select-none opacity-45' : 'p-4 sm:p-5 space-y-4'}>
            {/* 4 KPI Cards (Zéro montant en $ - uniquement données réelles) */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="p-3.5 rounded-2xl bg-zinc-950/90 border border-zinc-800 space-y-1">
                <span className="text-[10px] font-bold uppercase text-zinc-400 flex items-center gap-1">
                  <Eye size={11} className="text-blue-400" />
                  <span>Vues produits</span>
                </span>
                <div className="text-xl font-black text-white tabular-nums">
                  {totalProductViews}
                </div>
                <span className="text-[10px] text-zinc-500 block">
                  {myServices.length} produit(s) suivi(s)
                </span>
              </div>

              <div className="p-3.5 rounded-2xl bg-zinc-950/90 border border-zinc-800 space-y-1">
                <span className="text-[10px] font-bold uppercase text-zinc-400 flex items-center gap-1">
                  <ShoppingBag size={11} className="text-emerald-400" />
                  <span>Commandes reçues</span>
                </span>
                <div className="text-xl font-black text-white tabular-nums">
                  {totalOrdersReceived}
                </div>
                <span className="text-[10px] text-zinc-500 block">
                  {totalOrders7d} cette semaine
                </span>
              </div>

              <div className="p-3.5 rounded-2xl bg-zinc-950/90 border border-zinc-800 space-y-1">
                <span className="text-[10px] font-bold uppercase text-zinc-400 flex items-center gap-1">
                  <TrendingUp size={11} className="text-amber-400" />
                  <span>Conversion</span>
                </span>
                <div className="text-xl font-black text-amber-400 tabular-nums">
                  {conversionRatePct.toFixed(1)}%
                </div>
                <span className="text-[10px] text-zinc-500 block">
                  Vues vers commandes
                </span>
              </div>

              <div className="p-3.5 rounded-2xl bg-zinc-950/90 border border-zinc-800 space-y-1">
                <span className="text-[10px] font-bold uppercase text-zinc-400 flex items-center gap-1">
                  <Radio size={11} className="text-rose-400" />
                  <span>Source #1</span>
                </span>
                <div className="text-sm font-black text-white truncate">
                  {topSourceLabel}
                </div>
                <span className="text-[10px] text-zinc-500 block tabular-nums">
                  {topSourceSharePct > 0 ? `${topSourceSharePct}% du trafic` : 'En attente de données'}
                </span>
              </div>
            </div>

            {/* 7-Day Dual Chart (SVG Responsive) + Provenance Breakdown */}
            <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
              {/* Chart 7 jours */}
              <div className="md:col-span-3 p-4 rounded-2xl bg-zinc-950/90 border border-zinc-800 space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div>
                    <h3 className="text-xs font-black uppercase tracking-wider text-white">
                      Activité des 7 derniers jours
                    </h3>
                    <span className="text-[10px] text-zinc-500 tabular-nums">
                      {totalViews7d} vue(s) • {totalOrders7d} commande(s)
                    </span>
                  </div>
                  <div className="flex items-center gap-3 text-[10px] font-bold">
                    <span className="flex items-center gap-1 text-blue-400">
                      <span className="w-2 h-2 rounded-sm bg-blue-500 inline-block" />
                      Vues
                    </span>
                    <span className="flex items-center gap-1 text-amber-400">
                      <span className="w-2 h-2 rounded-full bg-amber-400 inline-block" />
                      Commandes
                    </span>
                  </div>
                </div>

                <div className="w-full">
                  <svg viewBox="0 0 350 130" className="w-full h-36 overflow-visible">
                    {[0, 0.5, 1].map((ratio, idx) => {
                      const y = 96 - ratio * 76;
                      return (
                        <line
                          key={idx}
                          x1={10}
                          x2={340}
                          y1={y}
                          y2={y}
                          stroke="#27272a"
                          strokeDasharray="3 3"
                          strokeWidth="1"
                        />
                      );
                    })}

                    {last7Days.map((day, idx) => {
                      const colX = 24 + idx * 46;
                      const barH = Math.round((day.views / maxChartViews) * 72);
                      const barY = 96 - barH;
                      const ordH = Math.round((day.orders / maxChartOrders) * 72);
                      const ordY = 96 - ordH;

                      return (
                        <g key={day.key}>
                          <rect
                            x={colX}
                            y={day.views > 0 ? Math.max(18, barY) : 94}
                            width={14}
                            height={day.views > 0 ? Math.max(4, barH) : 2}
                            rx={3}
                            fill={day.views > 0 ? '#3b82f6' : '#27272a'}
                          />
                          <rect
                            x={colX + 16}
                            y={day.orders > 0 ? Math.max(18, ordY) : 94}
                            width={14}
                            height={day.orders > 0 ? Math.max(4, ordH) : 2}
                            rx={3}
                            fill={day.orders > 0 ? '#fbbf24' : '#27272a'}
                          />
                          {(day.views > 0 || day.orders > 0) && (
                            <text
                              x={colX + 15}
                              y={Math.min(day.views > 0 ? barY : 94, day.orders > 0 ? ordY : 94) - 4}
                              textAnchor="middle"
                              fill="#d4d4d8"
                              fontSize="8"
                              fontWeight="700"
                            >
                              {day.views}/{day.orders}
                            </text>
                          )}
                          <text
                            x={colX + 15}
                            y={114}
                            textAnchor="middle"
                            fill="#71717a"
                            fontSize="9"
                            fontWeight="600"
                          >
                            {day.label}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                </div>
              </div>

              {/* Provenance des commandes */}
              <div className="md:col-span-2 p-4 rounded-2xl bg-zinc-950/90 border border-zinc-800 space-y-3">
                <div>
                  <h3 className="text-xs font-black uppercase tracking-wider text-white">
                    Provenance des commandes
                  </h3>
                  <span className="text-[10px] text-zinc-500">
                    Vidéos, Réels, Lives &amp; Accueil
                  </span>
                </div>

                <div className="space-y-2.5">
                  {PROVENANCE_META.map((item) => {
                    const count = orderSourceCounts[item.id];
                    const viewsForSrc = viewSourceCounts[item.id];
                    const pct = totalOrdersReceived > 0
                      ? Math.round((count / totalOrdersReceived) * 100)
                      : serviceViews.length > 0
                        ? Math.round((viewsForSrc / serviceViews.length) * 100)
                        : 0;
                    return (
                      <div key={item.id} className="space-y-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-bold text-zinc-200">{item.label}</span>
                          <span className="font-mono text-zinc-400 tabular-nums">
                            {count} cmd • {pct}%
                          </span>
                        </div>
                        <div className="w-full h-2 rounded-full bg-zinc-900 overflow-hidden border border-zinc-800">
                          <div
                            className={`h-full rounded-full ${item.colorClass} transition-all duration-500`}
                            style={{ width: `${pct > 0 ? Math.max(4, pct) : 0}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Leaderboards: Produits les plus vus + Produits les plus vendus */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-4 rounded-2xl bg-zinc-950/90 border border-zinc-800 space-y-2.5">
                <h3 className="text-xs font-black uppercase tracking-wider text-white flex items-center gap-1.5">
                  <Eye size={13} className="text-blue-400" />
                  <span>Produits les plus vus</span>
                </h3>
                {topViewedProducts.length === 0 ? (
                  <p className="text-xs text-zinc-500 py-2">
                    Aucune vue enregistrée pour le moment.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {topViewedProducts.map((item, idx) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => onOpenService?.(item.id)}
                        className="w-full p-2 rounded-xl bg-zinc-900/80 hover:bg-zinc-900 border border-zinc-800/80 flex items-center justify-between gap-2 text-left cursor-pointer"
                      >
                        <span className="text-xs font-semibold text-zinc-200 truncate">
                          #{idx + 1} {item.title}
                        </span>
                        <span className="text-xs font-black text-blue-400 font-mono shrink-0 tabular-nums">
                          {item.views} vue{item.views > 1 ? 's' : ''}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="p-4 rounded-2xl bg-zinc-950/90 border border-zinc-800 space-y-2.5">
                <h3 className="text-xs font-black uppercase tracking-wider text-white flex items-center gap-1.5">
                  <ShoppingBag size={13} className="text-amber-400" />
                  <span>Produits les plus vendus</span>
                </h3>
                {topSoldProducts.length === 0 ? (
                  <p className="text-xs text-zinc-500 py-2">
                    Aucune vente enregistrée pour le moment.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {topSoldProducts.map((item, idx) => (
                      <div
                        key={item.id}
                        className="p-2 rounded-xl bg-zinc-900/80 border border-zinc-800/80 flex items-center justify-between gap-2"
                      >
                        <span className="text-xs font-semibold text-zinc-200 truncate">
                          #{idx + 1} {item.title}
                        </span>
                        <span className="text-xs font-black text-amber-400 font-mono shrink-0 tabular-nums">
                          {item.qty} vendu{item.qty > 1 ? 's' : ''}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Automated Real Data Insight Banner */}
            <div className="p-3.5 rounded-2xl bg-zinc-950/90 border border-amber-400/25 flex items-start gap-2.5">
              <Sparkles size={15} className="text-amber-400 shrink-0 mt-0.5" />
              <div className="text-xs text-zinc-200 leading-relaxed">
                <strong className="text-amber-300">Analyse réelle :</strong> {insightText}
              </div>
            </div>
          </div>

          {/* PRO-ONLY BLUR OVERLAY (Strictement Badge PRO) */}
          {!hasProBadge && (
            <div className="absolute inset-0 z-20 flex items-center justify-center p-4 bg-zinc-950/40 backdrop-blur-[2px]">
              <div className="w-full max-w-md p-5 rounded-3xl bg-zinc-950/95 border border-amber-400/40 shadow-2xl text-center space-y-3">
                <div className="w-11 h-11 rounded-2xl bg-amber-400/15 border border-amber-400/40 text-amber-400 flex items-center justify-center mx-auto">
                  <Lock size={20} />
                </div>
                <div className="space-y-1">
                  <span className="text-[10px] font-black uppercase tracking-wider text-amber-400 block">
                    Réservé aux comptes Badge PRO
                  </span>
                  <h3 className="text-base font-black text-white">
                    Débloque tes Statistiques Pro en temps réel
                  </h3>
                  <p className="text-xs text-zinc-400 leading-relaxed">
                    Découvre le nombre exact de vues par produit, l&apos;évolution sur 7 jours, l&apos;origine de tes commandes (Vidéos, Réels, Lives, Accueil) et tes meilleurs produits.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (onOpenSubscription) {
                      onOpenSubscription({ initialPack: 'pack_pro' });
                    } else if (onOpenProCheckout) {
                      onOpenProCheckout();
                    }
                  }}
                  className="w-full py-3 px-4 rounded-2xl bg-amber-400 hover:bg-amber-300 text-black text-xs font-black flex items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  <ShieldCheck size={16} />
                  <span>Passer PRO pour débloquer les stats</span>
                </button>
              </div>
            </div>
          )}
        </div>
        </div>

        {/* RIGHT COLUMN ON TABLET/PC: Mes Ventes | Mes Achats */}
        <div className="md:col-span-7 p-4 sm:p-6 rounded-2xl bg-zinc-900/80 border border-zinc-800 space-y-4">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-zinc-800 pb-3">
            {/* Primary Tab Buttons */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setActiveTab('sales');
                  setStatusFilter('all');
                }}
                className={`px-4 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                  activeTab === 'sales'
                    ? 'bg-white text-zinc-900 shadow-sm'
                    : 'bg-zinc-800 text-zinc-400 hover:text-white'
                }`}
              >
                Mes Ventes ({mySales.length})
              </button>

              <button
                type="button"
                onClick={() => {
                  setActiveTab('purchases');
                  setStatusFilter('all');
                }}
                className={`px-4 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                  activeTab === 'purchases'
                    ? 'bg-white text-zinc-900 shadow-sm'
                    : 'bg-zinc-800 text-zinc-400 hover:text-white'
                }`}
              >
                Mes Achats ({myPurchases.length})
              </button>
            </div>

            {/* Sub-status filter pills */}
            <div className="flex items-center gap-1 overflow-x-auto max-w-full pb-1 sm:pb-0">
              {[
                { id: 'all', label: 'Toutes' },
                { id: 'live', label: 'Live' },
                { id: 'normal', label: 'Boutique normale' },
                { id: 'pending', label: 'En attente' },
                { id: 'delivered', label: 'Livrée' }
              ].map((pill) => (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setStatusFilter(pill.id as any)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    statusFilter === pill.id ? 'bg-zinc-700 text-white font-bold' : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {pill.label}
                </button>
              ))}
            </div>
          </div>

          {/* Search box */}
          <div className="relative">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-500" size={14} />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Rechercher par ID commande, titre ou nom..."
              className="w-full pl-9 pr-4 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-zinc-700"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-white"
              >
                <X size={13} />
              </button>
            )}
          </div>

          {/* Action Message Banner */}
          {workerActionMessage && (
            <div className={`p-3 rounded-xl border text-xs flex items-center justify-between ${
              workerActionMessage.type === 'success' 
                ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300' 
                : 'bg-rose-500/15 border-rose-500/30 text-rose-300'
            }`}>
              <span>{workerActionMessage.text}</span>
              <button 
                type="button" 
                onClick={() => setWorkerActionMessage(null)}
                className="text-zinc-400 hover:text-white ml-2"
              >
                <X size={14} />
              </button>
            </div>
          )}

          {/* Orders List */}
          {loading ? (
            <div className="space-y-2 py-6">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-16 rounded-xl bg-zinc-950/60 border border-zinc-800 animate-pulse" />
              ))}
            </div>
          ) : filteredOrders.length === 0 ? (
            <div className="p-10 text-center rounded-xl bg-zinc-950/40 border border-zinc-800/80 text-zinc-500 space-y-2">
              <ShieldCheck className="mx-auto text-zinc-600" size={32} />
              <p className="text-xs font-medium text-zinc-400">
                {activeTab === 'sales'
                  ? "Aucune vente enregistrée pour le moment."
                  : "Aucun achat enregistré pour le moment."}
              </p>
              <p className="text-[11px] text-zinc-500 max-w-sm mx-auto">
                {activeTab === 'sales'
                  ? "Lorsque des clients commandent vos services, le suivi des paiements et vos codes de remise s'afficheront ici."
                  : "Lorsque vous commandez un service, vos codes clients secrets et le statut de votre colis apparaîtront ici."}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredOrders.map((order) => {
                const isBuyer = order.buyerId === currentUser?.uid;
                const isSeller = order.sellerId === currentUser?.uid;

                return (
                  <div
                    key={order.id}
                    className="p-4 rounded-xl bg-zinc-950 border border-zinc-800 hover:border-zinc-700 transition-all space-y-3"
                  >
                    {/* Header: Date + ID + LIVE Badge + Status */}
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800/80 pb-2.5">
                      <div className="flex items-center gap-2">
                        {isLiveOrder(order) && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase bg-rose-600 text-white flex items-center gap-1">
                            <Radio size={10} />
                            <span>LIVE</span>
                          </span>
                        )}
                        <span className="font-mono text-xs font-semibold text-zinc-300">
                          #{order.orderNumber || order.orderId || order.id.slice(0, 8)}
                        </span>
                        <span className="text-[10px] text-zinc-500">
                          {order.createdAt?.toDate 
                            ? order.createdAt.toDate().toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
                            : 'Récent'}
                        </span>
                      </div>

                      {/* Status Badge */}
                      <div className="flex flex-wrap items-center gap-1.5">
                        {order.status === 'en_attente' && (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/15 text-amber-400 border border-amber-500/30">
                            <Clock size={11} />
                            <span>En attente</span>
                          </span>
                        )}
                        {order.status === 'confirmée' && (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-blue-500/15 text-blue-400 border border-blue-500/30">
                            <CheckCircle size={11} />
                            <span>Confirmée</span>
                          </span>
                        )}
                        {order.status === 'expédiée' && (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-indigo-500/15 text-indigo-400 border border-indigo-500/30">
                            <Truck size={11} />
                            <span>Expédiée</span>
                          </span>
                        )}
                        {order.status === 'livrée' && (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                            <CheckCircle size={11} />
                            <span>Livrée</span>
                          </span>
                        )}
                        {order.status === 'annulée' && (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-zinc-700/40 text-zinc-400 border border-zinc-700">
                            <XCircle size={11} />
                            <span>Annulée</span>
                          </span>
                        )}
                        {order.status === 'commande_laissee' && (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-blue-500/15 text-blue-400 border border-blue-500/30">
                            <Clock size={11} />
                            <span>Commande laissée (Paiement direct)</span>
                          </span>
                        )}
                        {(order.status === 'paye' || order.status === 'pending_delivery') && (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                            <Clock size={11} />
                            <span>Payé • Bloqué chez AUDIS</span>
                          </span>
                        )}
                        {order.status === 'en attente' && (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/15 text-amber-400 border border-amber-500/30">
                            <Clock size={11} />
                            <span>En attente de paiement</span>
                          </span>
                        )}
                        {order.status === 'timer_started' && (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-blue-500/15 text-blue-400 border border-blue-500/30">
                            <Clock size={11} />
                            <span>Chrono 72h ({formatTimerRemaining(order.releaseDeadline)})</span>
                          </span>
                        )}
                        {(order.status === 'livre' || order.status === 'released') && (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-teal-500/15 text-teal-400 border border-teal-500/30">
                            <CheckCircle size={11} />
                            <span>Livré • Vendeur Payé</span>
                          </span>
                        )}
                        {(order.status === 'conteste' || order.status === 'disputed') && (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-rose-500/15 text-rose-400 border border-rose-500/30">
                            <AlertTriangle size={11} />
                            <span>Contesté (Litige ouvert)</span>
                          </span>
                        )}
                        {order.status === 'rembourse' && (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-purple-500/15 text-purple-400 border border-purple-500/30">
                            <CheckCircle size={11} />
                            <span>Remboursé au Client</span>
                          </span>
                        )}
                      </div>
                    </div>

                    {/* LIVE PAYMENT STATUS BANNER (From Firestore) */}
                    {order.paymentStatus && (
                      <div className="p-2.5 rounded-xl bg-zinc-900/90 border border-zinc-800 flex items-center justify-between text-xs">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className={`w-2 h-2 rounded-full shrink-0 ${
                            order.status === 'livre' ? 'bg-teal-400' :
                            order.status === 'conteste' ? 'bg-rose-400' :
                            order.status === 'rembourse' ? 'bg-purple-400' :
                            'bg-emerald-400 animate-pulse'
                          }`} />
                          <span className="text-[11px] font-medium text-zinc-200 truncate">
                            {order.paymentStatus}
                          </span>
                        </div>
                        <span className="text-[10px] text-zinc-500 font-mono shrink-0 ml-2">
                          Séquestre AUDIS
                        </span>
                      </div>
                    )}

                    {/* Details Grid */}
                    <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
                      {/* Product */}
                      <div className="md:col-span-2 flex items-center gap-3">
                        {(order.productImage || order.serviceImage) && (
                          <img
                            src={order.productImage || order.serviceImage}
                            alt={order.productName || order.serviceTitle}
                            className="w-11 h-11 rounded-lg object-cover bg-zinc-900 border border-zinc-800 shrink-0"
                          />
                        )}
                        <div className="min-w-0">
                          <h4 className="font-semibold text-white truncate max-w-[240px]">
                            {order.productName || order.serviceTitle}
                          </h4>
                          <span className="text-[10px] text-zinc-400 block">
                            {isSeller ? `Acheteur : ${order.buyerName}` : `Vendeur : ${order.sellerName}`}
                            {order.quantity ? ` • Qté : ${order.quantity}` : ''}
                            {order.totalAmount ? ` • ${order.totalAmount} ${order.currency || 'USD'}` : ''}
                          </span>
                          {order.liveTitle && (
                            <span className="text-[10px] text-rose-400 block truncate">
                              Live : {order.liveTitle}
                            </span>
                          )}
                          <span className="text-[10px] text-zinc-500">
                            Paiement: {order.paymentMethod || 'Paiement à la livraison'}
                          </span>
                        </div>
                      </div>

                      {USE_BANK_SYSTEM && (
                        <>
                          {/* Amounts */}
                          <div className="space-y-0.5 font-mono text-[11px]">
                            <span className="text-[10px] text-zinc-500 block">Part Vendeur (90%) :</span>
                            <div className="text-zinc-300 font-semibold">
                              {order.vendorAmount || order.netSellerAmount || Math.round((order.totalAmount || order.totalPaid) * 0.9 * 100) / 100} {order.currency}
                            </div>
                            <span className="text-[10px] text-zinc-500 block">Commission AUDIS (10%) :</span>
                            <div className="text-zinc-400 text-[10px]">
                              {order.commissionAmount || order.audisCommission || Math.round((order.totalAmount || order.totalPaid) * 0.1 * 100) / 100} {order.currency}
                            </div>
                          </div>

                          {/* Total */}
                          <div className="space-y-0.5 font-mono">
                            <span className="text-[10px] text-zinc-500 block">Total Déposé :</span>
                            <div className="text-sm font-bold text-emerald-400">
                              {order.totalAmount || order.totalPaid} {order.currency}
                            </div>
                          </div>
                        </>
                      )}

                      {!USE_BANK_SYSTEM && (
                        <div className="space-y-1 text-right">
                          <span className="text-[10px] text-zinc-500 block">Règlement direct</span>
                          <span className="text-xs font-medium text-emerald-400 bg-emerald-950/30 border border-emerald-500/20 px-2 py-0.5 rounded-full inline-block">
                            Mobile Money / Main à main
                          </span>
                          {order.vendeurMoneyNumber && (
                            <div className="text-[11px] text-zinc-400 font-mono">
                              N° Vendeur: <span className="text-zinc-200 font-semibold">{order.vendeurMoneyNumber}</span>
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Double Code Secret Box & Action Buttons */}
                    <div className="pt-2 border-t border-zinc-850 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        {isBuyer && order.clientCode && (
                          <div className="p-2 rounded-lg bg-zinc-900 border border-zinc-800 flex items-center gap-2">
                            <span className="text-[10px] text-zinc-400 font-medium">Mon Code Client :</span>
                            <span className="text-xs font-bold font-mono tracking-wider text-emerald-400 bg-zinc-950 px-2 py-0.5 rounded border border-emerald-500/30">
                              {order.clientCode}
                            </span>
                            <span className="text-[9px] text-zinc-500">(À donner lors de la remise)</span>
                          </div>
                        )}

                        {isSeller && order.sellerCode && (
                          <div className="p-2 rounded-lg bg-zinc-900 border border-zinc-800 flex items-center gap-2">
                            <span className="text-[10px] text-zinc-400 font-medium">Mon Code Vendeur :</span>
                            <span className="text-xs font-bold font-mono tracking-wider text-blue-400 bg-zinc-950 px-2 py-0.5 rounded border border-blue-500/30">
                              {order.sellerCode}
                            </span>
                            <span className="text-[9px] text-zinc-500">(À donner au client)</span>
                          </div>
                        )}
                      </div>

                      {/* Actions */}
                      <div className="flex flex-wrap items-center gap-2 ml-auto">
                        {/* Bouton Message (acheteur & vendeur) */}
                        <button
                          type="button"
                          disabled={openingChatOrderId === order.id}
                          onClick={() => handleOpenOrderChat(order)}
                          className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-white border border-zinc-700 text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer"
                        >
                          <MessageCircle size={13} className="text-emerald-400" />
                          <span>{openingChatOrderId === order.id ? 'Ouverture...' : 'Message'}</span>
                        </button>

                        {/* Actions Vendeur Live / Direct */}
                        {isSeller && order.status === 'en_attente' && (
                          <>
                            <button
                              type="button"
                              disabled={updatingOrderId === order.id}
                              onClick={() => handleStatusTransition(order, 'confirmée')}
                              className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                            >
                              Confirmer
                            </button>
                            <button
                              type="button"
                              disabled={updatingOrderId === order.id}
                              onClick={() => handleStatusTransition(order, 'annulée')}
                              className="px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-rose-950/40 text-rose-400 border border-rose-500/30 text-xs font-semibold cursor-pointer"
                            >
                              Annuler
                            </button>
                          </>
                        )}
                        {isSeller && order.status === 'confirmée' && (
                          <button
                            type="button"
                            disabled={updatingOrderId === order.id}
                            onClick={() => handleStatusTransition(order, 'expédiée')}
                            className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-bold cursor-pointer flex items-center gap-1"
                          >
                            <Truck size={13} />
                            <span>Expédier</span>
                          </button>
                        )}
                        {isSeller && order.status === 'expédiée' && (
                          <button
                            type="button"
                            disabled={updatingOrderId === order.id}
                            onClick={() => handleStatusTransition(order, 'livrée')}
                            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold cursor-pointer flex items-center gap-1"
                          >
                            <CheckCircle size={13} />
                            <span>Marquer livrée</span>
                          </button>
                        )}

                        {/* Action Acheteur : Annuler tant que en_attente */}
                        {isBuyer && order.status === 'en_attente' && (
                          <button
                            type="button"
                            disabled={updatingOrderId === order.id}
                            onClick={() => handleBuyerCancelOrder(order)}
                            className="px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-rose-950/40 text-rose-400 border border-rose-500/30 text-xs font-semibold cursor-pointer"
                          >
                            Annuler commande
                          </button>
                        )}

                        {/* BUYER ACTION 1: Confirmer réception (/confirmDelivery) */}
                        {USE_BANK_SYSTEM && isBuyer && (order.status === 'paye' || order.status === 'pending_delivery' || order.status === 'timer_started' || order.status === 'en attente') && (
                          <button
                            type="button"
                            disabled={workerActionLoadingId === order.id}
                            onClick={() => handleWorkerConfirmDelivery(order)}
                            className="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 disabled:opacity-50 text-white text-xs font-bold shadow-md shadow-emerald-950/40 transition-all flex items-center gap-1.5 cursor-pointer"
                          >
                            <CheckCircle size={14} />
                            <span>{workerActionLoadingId === order.id ? 'Virement...' : 'Confirmer réception'}</span>
                          </button>
                        )}

                        {/* BUYER ACTION 2: Contester (/refund) */}
                        {USE_BANK_SYSTEM && isBuyer && (order.status === 'paye' || order.status === 'pending_delivery' || order.status === 'timer_started' || order.status === 'en attente') && (
                          <button
                            type="button"
                            disabled={workerActionLoadingId === order.id}
                            onClick={() => handleWorkerRefundDispute(order)}
                            className="px-3 py-1.5 rounded-xl bg-zinc-900 hover:bg-rose-950/40 text-rose-400 border border-rose-500/30 disabled:opacity-50 text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer"
                          >
                            <AlertTriangle size={13} />
                            <span>{workerActionLoadingId === order.id ? 'Traitement...' : 'Contester'}</span>
                          </button>
                        )}

                        {/* Digital Image Preview */}
                        {order.fulfillmentType === 'digital_image' && (
                          <button
                            type="button"
                            onClick={() => setPreviewImageOrder(order)}
                            className="px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-300 hover:text-white border border-zinc-750 text-xs font-medium transition-colors flex items-center gap-1.5 cursor-pointer"
                          >
                            <Eye size={13} />
                            <span>Aperçu</span>
                          </button>
                        )}

                        {/* Digital Vault Button */}
                        {order.fulfillmentType === 'digital_app' && (
                          <button
                            type="button"
                            onClick={() => setActiveVaultOrder(order)}
                            className="px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-300 hover:text-white border border-zinc-750 text-xs font-medium transition-colors flex items-center gap-1.5 cursor-pointer"
                          >
                            <FolderLock size={13} />
                            <span>Accès Fichiers &amp; Sources</span>
                          </button>
                        )}

                        {/* Seller Action: Enter Client Code */}
                        {isSeller && (order.status === 'pending_delivery' || order.status === 'timer_started' || order.status === 'paye') && (
                          <button
                            type="button"
                            onClick={() => openCodeModal(order, 'seller_verifying_client')}
                            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold shadow-sm transition-colors cursor-pointer flex items-center gap-1"
                          >
                            <PackageCheck size={13} />
                            <span>Saisir le Code Client</span>
                          </button>
                        )}

                        {/* Buyer Action: Enter Seller Code */}
                        {isBuyer && (order.status === 'pending_delivery' || order.status === 'timer_started') && (
                          <button
                            type="button"
                            onClick={() => openCodeModal(order, 'buyer_verifying_seller')}
                            className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold shadow-sm transition-colors cursor-pointer flex items-center gap-1"
                          >
                            <CheckCircle size={13} />
                            <span>Confirmer la réception (Code Vendeur)</span>
                          </button>
                        )}

                        {/* Dispute Button */}
                        {(order.status === 'pending_delivery' || order.status === 'timer_started') && (
                          <button
                            type="button"
                            onClick={() => setDisputeOrderTarget(order)}
                            className="px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-rose-950/40 text-zinc-400 hover:text-rose-400 border border-zinc-800 text-xs font-medium transition-colors cursor-pointer"
                          >
                            Signaler un litige
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </main>

      {/* Code Input Modal */}
      {selectedOrderForCode && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl bg-zinc-900 border border-zinc-800 p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
              <h3 className="text-sm font-bold text-white">
                {codeModalType === 'seller_verifying_client'
                  ? 'Validation de la Remise (Code Client)'
                  : 'Libération des Fonds (Code Vendeur)'}
              </h3>
              <button
                type="button"
                onClick={() => setSelectedOrderForCode(null)}
                className="text-zinc-400 hover:text-white"
              >
                <X size={16} />
              </button>
            </div>

            <p className="text-xs text-zinc-400 leading-relaxed">
              {codeModalType === 'seller_verifying_client'
                ? "Saisissez le code secret à 6 chiffres communiqué par votre acheteur lors de la remise du produit. Cela déclenche le délai de 72h."
                : "Saisissez le code secret à 6 chiffres fourni par le vendeur pour débloquer immédiatement ses fonds."}
            </p>

            <form onSubmit={handleVerifyCodeSubmit} className="space-y-3">
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">
                  Code Secret (6 chiffres)
                </label>
                <input
                  type="text"
                  value={inputCode}
                  onChange={(e) => setInputCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="Ex: 847392"
                  maxLength={6}
                  disabled={remainingAttempts <= 0 || isVerifying}
                  className="w-full py-2.5 px-3 rounded-xl bg-zinc-950 border border-zinc-700 text-center font-mono text-lg font-bold tracking-widest text-white focus:outline-none focus:border-zinc-500"
                  required
                />
              </div>

              {codeError && (
                <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-300 text-xs">
                  {codeError}
                </div>
              )}

              {codeSuccess && (
                <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 text-xs">
                  {codeSuccess}
                </div>
              )}

              {remainingAttempts <= 0 ? (
                <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-500/30 text-rose-300 text-xs space-y-1">
                  <p className="font-semibold">Compte bloqué (5 tentatives épuisées).</p>
                  <a
                    href={getSupportMailtoLink(selectedOrderForCode)}
                    className="text-blue-400 underline block"
                  >
                    Contacter le support AUDIS (jokajoko141@gmail.com)
                  </a>
                </div>
              ) : (
                <button
                  type="submit"
                  disabled={inputCode.length !== 6 || isVerifying}
                  className="w-full py-2.5 rounded-xl bg-white hover:bg-zinc-200 text-zinc-900 font-bold text-xs transition-colors cursor-pointer disabled:opacity-40"
                >
                  {isVerifying ? 'Vérification...' : 'Valider le code'}
                </button>
              )}
            </form>
          </div>
        </div>
      )}

      {/* Dispute Modal */}
      {disputeOrderTarget && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl bg-zinc-900 border border-zinc-800 p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <AlertTriangle size={16} className="text-rose-400" />
                <span>Ouvrir un Litige</span>
              </h3>
              <button
                type="button"
                onClick={() => setDisputeOrderTarget(null)}
                className="text-zinc-400 hover:text-white"
              >
                <X size={16} />
              </button>
            </div>

            <p className="text-xs text-zinc-400 leading-relaxed">
              L&apos;ouverture d&apos;un litige gèle immédiatement les fonds chez AUDIS. Un arbitrage sera effectué par le support client.
            </p>

            <form onSubmit={handleDisputeSubmit} className="space-y-3">
              <textarea
                value={disputeReason}
                onChange={(e) => setDisputeReason(e.target.value)}
                placeholder="Expliquez la raison du litige (produit non conforme, absence de remise, retard excessif...)"
                rows={4}
                className="w-full p-3 rounded-xl bg-zinc-950 border border-zinc-700 text-xs text-white focus:outline-none focus:border-zinc-500"
                required
              />

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setDisputeOrderTarget(null)}
                  className="flex-1 py-2 rounded-xl bg-zinc-800 text-zinc-300 text-xs font-semibold"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={isDisputing || !disputeReason.trim()}
                  className="flex-1 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold transition-colors disabled:opacity-40"
                >
                  {isDisputing ? 'Envoi...' : 'Geler les fonds'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Digital Vault Modal */}
      {activeVaultOrder && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-zinc-900 border border-zinc-800 p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <FolderLock size={16} className="text-blue-400" />
                <span>Coffre-Fort Numérique & Sources</span>
              </h3>
              <button
                type="button"
                onClick={() => setActiveVaultOrder(null)}
                className="text-zinc-400 hover:text-white"
              >
                <X size={16} />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="p-3 rounded-xl bg-zinc-950 border border-zinc-800 space-y-2">
                <span className="text-[11px] font-semibold text-zinc-300 block">Accès aux fichiers :</span>
                {activeVaultOrder.vaultData?.apkUrl && (
                  <div className="flex justify-between items-center text-zinc-400">
                    <span>Lien APK :</span>
                    <a href={activeVaultOrder.vaultData.apkUrl} target="_blank" rel="noreferrer" className="text-blue-400 underline">Télécharger APK</a>
                  </div>
                )}
                {activeVaultOrder.vaultData?.zipCodeUrl && (
                  <div className="flex justify-between items-center text-zinc-400">
                    <span>Code Source ZIP :</span>
                    <a href={activeVaultOrder.vaultData.zipCodeUrl} target="_blank" rel="noreferrer" className="text-blue-400 underline">Télécharger ZIP</a>
                  </div>
                )}
                {activeVaultOrder.vaultData?.adminEmail && (
                  <div className="flex justify-between items-center text-zinc-400">
                    <span>Email Admin :</span>
                    <span className="font-mono text-white">{activeVaultOrder.vaultData.adminEmail}</span>
                  </div>
                )}
                {activeVaultOrder.vaultData?.adminPassword && (
                  <div className="flex justify-between items-center text-zinc-400">
                    <span>Mot de passe Admin :</span>
                    <span className="font-mono text-white">{activeVaultOrder.vaultData.adminPassword}</span>
                  </div>
                )}
                {activeVaultOrder.vaultData?.instructions && (
                  <div className="pt-2 border-t border-zinc-800 text-zinc-400">
                    <span className="text-zinc-300 font-medium block mb-1">Instructions :</span>
                    <p className="whitespace-pre-line text-[11px]">{activeVaultOrder.vaultData.instructions}</p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Digital Watermark Image Preview Modal */}
      {previewImageOrder && (
        <WatermarkPreviewModal
          isOpen={Boolean(previewImageOrder)}
          onClose={() => setPreviewImageOrder(null)}
          imageUrl={previewImageOrder.digitalPreviewUrl || previewImageOrder.serviceImage || ''}
          hdUrl={previewImageOrder.digitalHdUrl}
          isUnlocked={previewImageOrder.status === 'released'}
          buyerName={previewImageOrder.buyerName}
          buyerPhone={previewImageOrder.buyerPhone}
          title={previewImageOrder.serviceTitle}
        />
      )}
    </div>
  );
};

export default FinanceScreen;

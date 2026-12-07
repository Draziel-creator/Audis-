/**
 * AUDIS Rich Notification System
 * - Offline push notifications at 7h, 12h, 19h with dynamic motivational greetings
 * - Rich chat notifications (1-on-1 & group) with sender photo, privacy preview, and direct reply action
 * - Bidirectional subscriber/follower notifications (new product, new reel video, earned badge)
 * - Strictly respects silence mode (Ne pas déranger & quiet hours) and messaging preferences
 */

import {
  db,
  collection,
  addDoc,
  getDocs,
  query,
  where,
  limit,
  serverTimestamp
} from '../firebase/firebase';
import {
  getMessagingSettings,
  isMessagingInSilenceMode,
  playConfiguredMessagingAlert
} from './messagingPreferences';

export interface NotificationSettings {
  messages: boolean;
  follows: boolean;
  system: boolean;
}

const SETTINGS_KEY = 'audis_notif_settings';
const LAST_SENT_KEY = 'audis_notif_last_sent';

// Dynamic pool of 7h Morning Messages (Rotating by day of year so it never repeats)
const MORNING_MESSAGES_7H = [
  "Bonjour Champion ! ☀️ Il est 7h, des clients t'attendent sur AUDIS, viens faire de l'argent aujourd'hui !",
  "Réveil de boss ! 🌅 C'est l'heure de propulser tes services et de prendre de l'avance sur les autres !",
  "Debout vainqueur ! 🚀 De nouvelles demandes de devoirs et matériels sont postées sur le campus, saisis ta chance !",
  "Nouvelle journée, nouveaux gains ! 💰 Vérifie tes alertes et prépare tes commandes sur AUDIS !",
  "7h tapantes ! ☀️ Les premiers clients sont debout. Publie une nouvelle offre pour être premier sur le fil !",
  "Bonjour l'artiste ! 🎨 Ton talent a de la valeur, active ta boutique et fais décoller tes revenus ce matin !",
  "L'avenir appartient à ceux qui publient tôt ! 🌟 Connecte-toi sur AUDIS et checke tes opportunités !"
];

// Dynamic pool of 12h Midday Messages
const MIDDAY_MESSAGES_12H = [
  "C'est l'heure de la pause ! 🍽️ Pendant que tout le monde mange, consulte les nouvelles demandes sur AUDIS !",
  "Midi sonne ! 🎯 Des camarades cherchent de l'aide et du matériel en urgence, réponds-leur vite !",
  "Pause rentable ! 📈 Tes annonces tournent bien. Fais un tour sur tes messages privés pour valider les deals !",
  "Midi express ! ⚡ Réponds à tes clients entre deux cours et sécurise tes paiements sur AUDIS !",
  "Boost de midi ! 🔥 Des clients cherchent des pros vérifiés comme toi, ouvre ton app !"
];

// Dynamic pool of 19h Evening Messages
const EVENING_MESSAGES_19H = [
  "Bonne soirée ! 🌙 Fais le point sur tes ventes du jour et prépare tes gains de demain sur AUDIS !",
  "Soirée gagnante ! 💰 Réponds à tes derniers messages et valide tes livraisons pour encaisser sereinement !",
  "Fin de journée productive ! 🏆 Déjà des nouveaux abonnés sur ta boutique, viens découvrir leurs messages !",
  "19h relaxation & business ! 🛋️ Mets à jour tes disponibilités pour que tes clients commandent cette nuit !",
  "Bilan du soir ! 📊 Félicitations pour ta journée sur AUDIS, un nouveau message t'attend peut-être !"
];

export function getNotificationSettings(): NotificationSettings {
  try {
    const saved = localStorage.getItem(SETTINGS_KEY);
    if (saved) return JSON.parse(saved);
  } catch {}
  return { messages: true, follows: true, system: true };
}

export function saveNotificationSettings(settings: NotificationSettings) {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

function getNativePlugins(): any {
  if (typeof window === 'undefined') return null;
  const cap = (window as any).Capacitor;
  if (!cap?.isNativePlatform?.()) return null;
  return cap?.Plugins || null;
}

export type NotificationPermissionState = 'granted' | 'denied' | 'default';

export interface NotificationPermissionCheckResult {
  status: NotificationPermissionState;
  permanentlyDenied: boolean;
  isNative: boolean;
}

const NOTIF_PROMPT_LAST_DAY_KEY = 'audis_notif_prompt_last_day';
const LEGACY_NOTIF_PROMPTED_KEY = 'audis_notif_permission_prompted';

function getTodayDateKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function shouldPromptNotificationToday(): boolean {
  try {
    const lastDay = localStorage.getItem(NOTIF_PROMPT_LAST_DAY_KEY);
    return lastDay !== getTodayDateKey();
  } catch {
    return true;
  }
}

export function markNotificationPromptedToday(): void {
  try {
    localStorage.setItem(NOTIF_PROMPT_LAST_DAY_KEY, getTodayDateKey());
    localStorage.removeItem(LEGACY_NOTIF_PROMPTED_KEY);
  } catch {}
}

export function clearNotificationDailyPromptLock(): void {
  try {
    localStorage.removeItem(NOTIF_PROMPT_LAST_DAY_KEY);
    localStorage.setItem(LEGACY_NOTIF_PROMPTED_KEY, 'true');
  } catch {}
}

export async function getNotificationPermissionStatus(): Promise<NotificationPermissionCheckResult> {
  const nativePlugins = getNativePlugins();
  if (nativePlugins?.AudisPermissions?.checkNotifications) {
    try {
      const res = await nativePlugins.AudisPermissions.checkNotifications();
      const raw = String(res?.notifications || 'prompt');
      const status: NotificationPermissionState =
        raw === 'granted' ? 'granted' : raw === 'denied' ? 'denied' : 'default';
      return {
        status,
        permanentlyDenied: Boolean(res?.permanentlyDenied),
        isNative: true
      };
    } catch {
      return { status: 'default', permanentlyDenied: false, isNative: true };
    }
  }
  if (nativePlugins?.AudisPermissions?.requestNotifications) {
    return { status: 'default', permanentlyDenied: false, isNative: true };
  }
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return { status: 'denied', permanentlyDenied: true, isNative: false };
  }
  const perm = Notification.permission;
  return {
    status: perm === 'granted' ? 'granted' : perm === 'denied' ? 'denied' : 'default',
    permanentlyDenied: perm === 'denied',
    isNative: false
  };
}

export async function openNativeNotificationSettings(): Promise<boolean> {
  const nativePlugins = getNativePlugins();
  if (nativePlugins?.AudisPermissions?.openNotificationSettings) {
    try {
      const res = await nativePlugins.AudisPermissions.openNotificationSettings();
      return Boolean(res?.opened);
    } catch {
      return false;
    }
  }
  return false;
}

export async function requestNotificationPermissionDetailed(): Promise<{
  granted: boolean;
  permanentlyDenied: boolean;
}> {
  const nativePlugins = getNativePlugins();
  if (nativePlugins?.AudisPermissions?.requestNotifications) {
    try {
      const res = await nativePlugins.AudisPermissions.requestNotifications();
      const granted = res?.notifications === 'granted';
      if (granted) {
        clearNotificationDailyPromptLock();
      } else {
        markNotificationPromptedToday();
      }
      return { granted, permanentlyDenied: Boolean(res?.permanentlyDenied) };
    } catch {
      markNotificationPromptedToday();
      return { granted: false, permanentlyDenied: false };
    }
  }
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return { granted: false, permanentlyDenied: true };
  }
  try {
    const perm = await Notification.requestPermission();
    const granted = perm === 'granted';
    if (granted) {
      clearNotificationDailyPromptLock();
    } else {
      markNotificationPromptedToday();
    }
    return { granted, permanentlyDenied: perm === 'denied' };
  } catch {
    markNotificationPromptedToday();
    return { granted: false, permanentlyDenied: Notification.permission === 'denied' };
  }
}

export async function requestNotificationPermission(): Promise<boolean> {
  const { granted } = await requestNotificationPermissionDetailed();
  return granted;
}

export function hasNotificationPermission(): boolean {
  if (getNativePlugins()?.AudisNotifications?.showRichNotification) {
    return true;
  }
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  return Notification.permission === 'granted';
}

function getDayOfYear(): number {
  const now = new Date();
  const start = new Date(now.getFullYear(), 0, 0);
  const diff = now.getTime() - start.getTime();
  const oneDay = 1000 * 60 * 60 * 24;
  return Math.floor(diff / oneDay);
}

/**
 * Triggers a native system notification via Service Worker or Notification API
 */
export async function showRichNotification(
  title: string,
  options: any,
  bypassSilenceCheck = false
) {
  if (!hasNotificationPermission()) return;
  if (!bypassSilenceCheck && isMessagingInSilenceMode()) return;

  const nativePlugins = getNativePlugins();
  if (nativePlugins?.AudisNotifications?.showRichNotification) {
    try {
      const targetUrl =
        options?.url ||
        (options?.productId
          ? `/produit/${encodeURIComponent(options.productId)}`
          : options?.videoId
            ? `/video/${encodeURIComponent(options.videoId)}`
            : options?.sellerId
              ? `/?sellerId=${encodeURIComponent(options.sellerId)}`
              : options?.chatId
                ? `/?chatId=${encodeURIComponent(options.chatId)}`
                : '/');
      await nativePlugins.AudisNotifications.showRichNotification({
        id: Math.floor(Date.now() % 10000000),
        title: title || 'AUDIS',
        body: options?.body || '',
        imageUrl: options?.image || options?.icon || '',
        url: targetUrl,
        tag: options?.tag || 'audis_alert'
      });
      return;
    } catch (e) {
      console.warn('Native notification fallback note:', e);
    }
  }

  const msgSettings = getMessagingSettings();
  const vibratePattern =
    msgSettings.vibrationEnabled === false
      ? []
      : msgSettings.vibrationType === 'court'
      ? [60]
      : msgSettings.vibrationType === 'long'
      ? [260, 80, 260]
      : [150, 80, 150];

  // Use Service Worker registration if available (allows rich inline reply actions & offline)
  if ('serviceWorker' in navigator) {
    try {
      const reg = await navigator.serviceWorker.ready;
      if (reg && typeof (reg as any).showNotification === 'function') {
        await (reg as any).showNotification(title, {
          icon: options.icon || '/favicon.png',
          badge: '/favicon.png',
          vibrate: vibratePattern,
          silent: isMessagingInSilenceMode(),
          ...options,
          data: {
            ...options.data,
            url: options.url,
            sellerId: options.sellerId,
            chatId: options.chatId,
            productId: options.productId,
            videoId: options.videoId
          }
        });
        return;
      }
    } catch (e) {
      console.warn('SW notification fallback to window.Notification:', e);
    }
  }

  // Fallback to standard window Notification
  try {
    const notif = new Notification(title, {
      icon: options.icon || '/favicon.png',
      badge: '/favicon.png',
      ...options
    });
    notif.onclick = () => {
      window.focus();
      if (options.url) window.location.href = options.url;
      else if (options.productId) window.location.href = `/produit/${encodeURIComponent(options.productId)}`;
      else if (options.videoId) window.location.href = `/video/${encodeURIComponent(options.videoId)}`;
      else if (options.sellerId) window.location.href = `/?sellerId=${options.sellerId}`;
      else if (options.chatId) window.location.href = `/?chatId=${options.chatId}`;
      notif.close();
    };
  } catch (err) {
    console.warn('Notification trigger error:', err);
  }
}

/**
 * Sends a rich AUDIS notification for an incoming direct or group chat message
 * with sender photo, preview respect, and direct inline reply field.
 */
export function sendChatMessageNotification(
  senderName: string,
  messageText: string,
  chatId: string,
  senderPhoto?: string,
  isGroup = false,
  groupName?: string
) {
  const settings = getNotificationSettings();
  const msgSettings = getMessagingSettings();

  if (!settings.messages) return;
  if (isMessagingInSilenceMode(msgSettings)) return;
  if (isGroup && !msgSettings.notifyGroups) return;
  if (!isGroup && !msgSettings.notifyDirect) return;
  if (msgSettings.popupEnabled === false) return;

  const title = isGroup && groupName ? `${groupName} • ${senderName}` : senderName;
  const body = msgSettings.messagePreviewEnabled === false
    ? 'Nouveau message reçu sur AUDIS'
    : (messageText || 'Nouveau message');

  showRichNotification(title, {
    body,
    icon: senderPhoto || '/favicon.png',
    tag: `chat_${chatId}`,
    renotify: true,
    chatId,
    url: `/?chatId=${encodeURIComponent(chatId)}`,
    actions: [
      {
        action: 'reply',
        type: 'text',
        title: 'Répondre',
        placeholder: 'Écrire une réponse...'
      }
    ]
  });
}

/**
 * Sends a notification when a followed seller/student publishes a new service, video or earns a badge
 */
export function sendFollowedSellerNotification(
  sellerName: string,
  serviceTitle: string,
  sellerId: string,
  opts?: {
    productId?: string;
    videoId?: string;
    imageUrl?: string;
    url?: string;
    titleOverride?: string;
  }
) {
  const settings = getNotificationSettings();
  if (!settings.follows) return;
  if (isMessagingInSilenceMode()) return;

  const targetUrl =
    opts?.url ||
    (opts?.productId
      ? `/produit/${encodeURIComponent(opts.productId)}`
      : opts?.videoId
      ? `/video/${encodeURIComponent(opts.videoId)}`
      : `/?sellerId=${encodeURIComponent(sellerId)}`);

  showRichNotification(opts?.titleOverride || `${sellerName} vient de publier !`, {
    body: serviceTitle,
    icon: opts?.imageUrl || '/favicon.png',
    image: opts?.imageUrl || undefined,
    tag: `follow_${opts?.productId || opts?.videoId || sellerId}_${Date.now()}`,
    sellerId,
    productId: opts?.productId,
    videoId: opts?.videoId,
    url: targetUrl
  });
}

/**
 * Fan-out Firestore notification documents to all followers of `creatorUid`
 * for bidirectional creator/seller updates (Product, Video Reel, or New Badge).
 */
async function dispatchFollowerNotifications(params: {
  creatorUid: string;
  creatorName: string;
  creatorPhoto?: string;
  type: 'follow_product' | 'follow_video' | 'follow_badge';
  body: string;
  productId?: string;
  videoId?: string;
  badgeName?: string;
  imageUrl?: string;
  url?: string;
}): Promise<void> {
  if (!params.creatorUid) return;
  try {
    const followsSnap = await getDocs(
      query(
        collection(db, 'follows'),
        where('followingId', '==', params.creatorUid),
        limit(120)
      )
    );
    if (followsSnap.empty) return;

    const followerIds = new Set<string>();
    followsSnap.forEach((d) => {
      const fId = d.data()?.followerId;
      if (fId && fId !== params.creatorUid) {
        followerIds.add(String(fId));
      }
    });

    const writes = Array.from(followerIds).map((recipientUid) =>
      addDoc(collection(db, 'user_notifications'), {
        recipientUid,
        senderId: params.creatorUid,
        senderName: params.creatorName || 'Un membre suivi',
        senderPhoto: params.creatorPhoto || '',
        type: params.type,
        body: params.body,
        productId: params.productId || null,
        videoId: params.videoId || null,
        badgeName: params.badgeName || null,
        imageUrl: params.imageUrl || null,
        url: params.url || null,
        read: false,
        createdAt: serverTimestamp()
      }).catch(() => {})
    );

    await Promise.all(writes);
  } catch (err) {
    console.warn('Follower fanout notification note:', err);
  }
}

export async function notifyFollowersOnProductPublish(params: {
  sellerId: string;
  sellerName: string;
  sellerPhoto?: string;
  productId: string;
  productTitle: string;
  productImage?: string;
}): Promise<void> {
  await dispatchFollowerNotifications({
    creatorUid: params.sellerId,
    creatorName: params.sellerName,
    creatorPhoto: params.sellerPhoto,
    type: 'follow_product',
    body: `${params.sellerName} que tu suis a publié un nouveau produit : ${params.productTitle}`,
    productId: params.productId,
    imageUrl: params.productImage || params.sellerPhoto,
    url: `/produit/${encodeURIComponent(params.productId)}`
  });
}

export async function notifyFollowersOnVideoPublish(params: {
  creatorId: string;
  creatorName: string;
  creatorPhoto?: string;
  videoId: string;
  videoTitle: string;
  thumbnailUrl?: string;
}): Promise<void> {
  await dispatchFollowerNotifications({
    creatorUid: params.creatorId,
    creatorName: params.creatorName,
    creatorPhoto: params.creatorPhoto,
    type: 'follow_video',
    body: `${params.creatorName} que tu suis a publié une nouvelle vidéo : ${params.videoTitle}`,
    videoId: params.videoId,
    imageUrl: params.thumbnailUrl || params.creatorPhoto,
    url: `/video/${encodeURIComponent(params.videoId)}`
  });
}

export async function notifyFollowersOnBadgeEarned(params: {
  userId: string;
  userName: string;
  userPhoto?: string;
  badgeName: string;
}): Promise<void> {
  await dispatchFollowerNotifications({
    creatorUid: params.userId,
    creatorName: params.userName,
    creatorPhoto: params.userPhoto,
    type: 'follow_badge',
    body: `${params.userName} que tu suis a reçu le badge ${params.badgeName} !`,
    badgeName: params.badgeName,
    imageUrl: params.userPhoto,
    url: `/?sellerId=${encodeURIComponent(params.userId)}`
  });
}

/**
 * Checks and triggers the scheduled 7h, 12h, and 19h offline local notification
 */
export function checkAndTriggerScheduledNotifications() {
  const settings = getNotificationSettings();
  if (!settings.system) return;
  if (!hasNotificationPermission()) return;
  if (isMessagingInSilenceMode()) return;

  const now = new Date();
  const currentHour = now.getHours();
  const todayStr = now.toISOString().slice(0, 10); // "YYYY-MM-DD"
  const dayOfYear = getDayOfYear();

  let lastSentMap: Record<string, string[]> = {};
  try {
    const saved = localStorage.getItem(LAST_SENT_KEY);
    if (saved) lastSentMap = JSON.parse(saved);
  } catch {}

  const sentToday = lastSentMap[todayStr] || [];

  // Check 7h slot (between 7:00 and 11:59)
  if (currentHour >= 7 && currentHour < 12 && !sentToday.includes('7h')) {
    const msg = MORNING_MESSAGES_7H[dayOfYear % MORNING_MESSAGES_7H.length];
    showRichNotification("AUDIS Motivation du Matin ☀️", {
      body: msg,
      tag: `audis_7h_${todayStr}`,
      url: '/'
    });
    sentToday.push('7h');
    lastSentMap[todayStr] = sentToday;
    localStorage.setItem(LAST_SENT_KEY, JSON.stringify(lastSentMap));
  }

  // Check 12h slot (between 12:00 and 18:59)
  else if (currentHour >= 12 && currentHour < 19 && !sentToday.includes('12h')) {
    const msg = MIDDAY_MESSAGES_12H[dayOfYear % MIDDAY_MESSAGES_12H.length];
    showRichNotification("AUDIS Opportunités de Midi 🍽️", {
      body: msg,
      tag: `audis_12h_${todayStr}`,
      url: '/'
    });
    sentToday.push('12h');
    lastSentMap[todayStr] = sentToday;
    localStorage.setItem(LAST_SENT_KEY, JSON.stringify(lastSentMap));
  }

  // Check 19h slot (between 19:00 and 23:59)
  else if (currentHour >= 19 && !sentToday.includes('19h')) {
    const msg = EVENING_MESSAGES_19H[dayOfYear % EVENING_MESSAGES_19H.length];
    showRichNotification("AUDIS Bilan du Soir 🌙", {
      body: msg,
      tag: `audis_19h_${todayStr}`,
      url: '/'
    });
    sentToday.push('19h');
    lastSentMap[todayStr] = sentToday;
    localStorage.setItem(LAST_SENT_KEY, JSON.stringify(lastSentMap));
  }
}

export function playMessageNotificationSound() {
  playConfiguredMessagingAlert(false);
}

export function playGroupBroadcastSound() {
  playConfiguredMessagingAlert(true);
}

/**
 * Initializes offline and periodic notification scheduler
 */
export function initNotificationScheduler() {
  checkAndTriggerScheduledNotifications();
  const interval = setInterval(() => {
    checkAndTriggerScheduledNotifications();
  }, 60 * 1000); // Check every minute
  return () => clearInterval(interval);
}

const DAILY_BOOST_NOTIF_KEY = 'audis_daily_boost_notif_date';
const DAILY_PEOPLE_NOTIF_KEY = 'audis_daily_people_notif_date';

/**
 * Triggers rich daily discovery notifications (max 1x/day each) for a boosted product
 * and a suggested person to follow, with real image attachment. Respects silence mode.
 */
export function triggerDailyDiscoveryRichNotifications(params: {
  boostedProduct?: { id: string; title: string; imageUrl?: string; priceLabel?: string };
  suggestedPerson?: { uid: string; displayName: string; photoUrl?: string; subtitle?: string };
}): void {
  const settings = getNotificationSettings();
  if (!settings.system && !settings.follows) return;
  if (!hasNotificationPermission()) return;
  if (isMessagingInSilenceMode()) return;

  const today = new Date().toISOString().slice(0, 10);

  if (params.boostedProduct && localStorage.getItem(DAILY_BOOST_NOTIF_KEY) !== today) {
    localStorage.setItem(DAILY_BOOST_NOTIF_KEY, today);
    const p = params.boostedProduct;
    void showRichNotification(`Offre boostée : ${p.title}`, {
      body: p.priceLabel ? `Disponible maintenant à ${p.priceLabel} sur AUDIS` : 'Découvrez cette offre recommandée sur AUDIS',
      image: p.imageUrl || undefined,
      icon: p.imageUrl || '/favicon.png',
      tag: `audis_boost_daily_${today}`,
      productId: p.id,
      url: `/produit/${encodeURIComponent(p.id)}`
    });
  }

  if (params.suggestedPerson && localStorage.getItem(DAILY_PEOPLE_NOTIF_KEY) !== today) {
    localStorage.setItem(DAILY_PEOPLE_NOTIF_KEY, today);
    const u = params.suggestedPerson;
    void showRichNotification(`Suggestion AUDIS : ${u.displayName}`, {
      body: u.subtitle || 'Découvrez son profil, ses produits et ses vidéos sur AUDIS',
      image: u.photoUrl || undefined,
      icon: u.photoUrl || '/favicon.png',
      tag: `audis_people_daily_${today}`,
      sellerId: u.uid,
      url: `/?sellerId=${encodeURIComponent(u.uid)}`
    });
  }
}

export interface BoostStatNotifItem {
  id: string;
  kind: 'product' | 'video';
  title: string;
  imageUrl?: string;
  views: number;
  likes: number;
  commentsOrOrders: number;
  isActive: boolean;
  daysLeft: number;
  endDateIso?: string;
}

const BOOST_OWNER_NOTIF_PREFIX = 'audis_boost_owner_notif_v1_';

/**
 * Notifies the owner of boosted products or videos (PRO or non-PRO):
 * - Once per day for active boosts with a crisp real performance summary
 * - Once when a boost has expired with its final balance
 */
export function triggerBoostOwnerNotifications(items: BoostStatNotifItem[]): void {
  if (!Array.isArray(items) || items.length === 0) return;
  const settings = getNotificationSettings();
  if (!settings.system) return;
  if (!hasNotificationPermission()) return;
  if (isMessagingInSilenceMode()) return;

  const today = new Date().toISOString().slice(0, 10);

  for (const item of items.slice(0, 6)) {
    const safeId = `${item.kind}_${item.id}`;
    const targetUrl =
      item.kind === 'video'
        ? `/video/${encodeURIComponent(item.id)}`
        : `/produit/${encodeURIComponent(item.id)}`;
    const metricLabel = item.kind === 'video' ? 'comm.' : 'cmd';

    if (!item.isActive) {
      const expiredKey = `${BOOST_OWNER_NOTIF_PREFIX}expired_${safeId}_${item.endDateIso || 'end'}`;
      if (localStorage.getItem(expiredKey)) continue;
      try {
        localStorage.setItem(expiredKey, '1');
      } catch {}
      void showRichNotification(`Boost expiré : ${item.title}`, {
        body: `Ton boost est terminé. Bilan : ${item.views} vue(s), ${item.likes} j'aime, ${item.commentsOrOrders} ${metricLabel}.`,
        image: item.imageUrl || undefined,
        icon: item.imageUrl || '/favicon.png',
        tag: `boost_exp_${safeId}`,
        url: targetUrl,
        ...(item.kind === 'video' ? { videoId: item.id } : { productId: item.id })
      });
    } else if (item.views > 0 || item.likes > 0 || item.commentsOrOrders > 0) {
      const dailyKey = `${BOOST_OWNER_NOTIF_PREFIX}daily_${safeId}`;
      if (localStorage.getItem(dailyKey) === today) continue;
      try {
        localStorage.setItem(dailyKey, today);
      } catch {}
      void showRichNotification(`Bilan boost : ${item.title}`, {
        body: `${item.views} vue(s) • ${item.likes} j'aime • ${item.commentsOrOrders} ${metricLabel} (${item.daysLeft}j restant${item.daysLeft > 1 ? 's' : ''})`,
        image: item.imageUrl || undefined,
        icon: item.imageUrl || '/favicon.png',
        tag: `boost_stat_${safeId}_${today}`,
        url: targetUrl,
        ...(item.kind === 'video' ? { videoId: item.id } : { productId: item.id })
      });
    }
  }
}


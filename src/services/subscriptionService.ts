import {
  db,
  doc,
  getDoc,
  getDocs,
  setDoc,
  addDoc,
  updateDoc,
  collection,
  query,
  where,
  onSnapshot,
  writeBatch,
  serverTimestamp,
  handleFirestoreError,
  OperationType
} from '../firebase/firebase';
import { uploadMediaToWorker, resolveOwnerIdentity, resolveUserLocation } from './r2StorageService';
import { boostMedia } from './workerService';
import { notifyFollowersOnBadgeEarned } from './notificationService';
import {
  BillingCycle,
  BoostTargetScope,
  PaymentRequestItem,
  ServiceItem,
  SubscriptionPackType,
  SubscriptionRecord,
  UserProfile
} from '../types';

export const VISAPAY_ADMIN_ID = 'gede709097.cdf@accessbankrdc';
export const VISAPAY_ACCOUNT_HOLDER = 'Gedeon Byamungu Kashhiha (BYAMUNGU Gédéon)';
export const VISAPAY_ACCOUNT_PHONE = '0962393094';
export const VISAPAY_PACKAGE = 'com.visa.cemea.visapay';
export const VISAPAY_PLAYSTORE_URL =
  'https://play.google.com/store/apps/details?id=com.visa.cemea.visapay';
export const ADMIN_EMAIL = 'jokajoko141@gmail.com';

export const FREE_LIVE_MAX_PER_MONTH = 3;
export const FREE_LIVE_MAX_SECONDS = 60 * 60; // 60 min
export const FREE_LIVE_WARN_SECONDS = 50 * 60; // 50 min ("Il te reste 10 minutes gratuites")
export const PRO_LIVE_MAX_SECONDS = 3 * 60 * 60; // 3h
export const PRO_LIVE_MONTHLY_LIMIT_SECONDS = 60 * 60 * 60; // 60h
export const PRO_LIVE_MONTHLY_WARN_SECONDS = 55 * 60 * 60; // 55h ("Il te reste 5h ce mois-ci")
export const ANNUAL_BILLING_MULTIPLIER = 10; // 12 mois = 10 mois payés, 2 mois offerts

export const INTERNATIONAL_TRANSFER_PROVIDERS = [
  'Western Union',
  'MoneyGram',
  'Wise',
  'Remitly',
  'WorldRemit'
] as const;

export const BOOST_PRICES: Record<1 | 3 | 7 | 30, number> = {
  1: 1,
  3: 3,
  7: 7,
  30: 15
};

export const PACK_DEFINITIONS: Array<{
  id: SubscriptionPackType;
  title: string;
  priceLabel: string;
  annualPriceLabel?: string;
  amount: number;
  supportsAnnual?: boolean;
  requiresIdCards?: boolean;
  subtitle: string;
  badge?: string;
  features: string[];
}> = [
  {
    id: 'pro_lifetime',
    title: 'Pro à vie',
    priceLabel: '10$ à vie',
    amount: 10,
    supportsAnnual: false,
    requiresIdCards: true,
    badge: 'À vie • +1 mois Boost offert',
    subtitle: 'Badge & statut Pro permanent + 1 mois de Boost gratuit partout',
    features: [
      'Statut & Badge officiel Pro AUDIS valable à vie',
      '1 mois de Boost gratuit sur tous les boutons Booster',
      'Vérification rapide par pièce d’identité (Recto + Verso)'
    ]
  },
  {
    id: 'live',
    title: 'Live Pro seul',
    priceLabel: '10$ / mois',
    annualPriceLabel: '100$ / an',
    amount: 10,
    supportsAnnual: true,
    requiresIdCards: false,
    subtitle: '3h max par live • 60h par mois',
    features: [
      'Jusqu’à 3 heures par diffusion en direct',
      'Quota de 60 heures de Live par mois',
      'Sans carte d’identité requise • Reçu de paiement uniquement'
    ]
  },
  {
    id: 'boost',
    title: 'Boost',
    priceLabel: '1$ / 3$ / 7$ / 15$',
    annualPriceLabel: '150$ / an (Compte)',
    amount: 1,
    supportsAnnual: true,
    requiresIdCards: false,
    subtitle: '1 produit, 1 vidéo ou tout le compte',
    features: [
      '1j = 1$ • 3j = 3$ • 7j = 7$ • 30j = 15$ (ou 150$/an)',
      'En tête du feed et des recherches AUDIS',
      'Option Tout le compte (produits & vidéos existants + futurs)'
    ]
  },
  {
    id: 'ia',
    title: 'IA seule',
    priceLabel: '10$ / mois',
    annualPriceLabel: '100$ / an',
    amount: 10,
    supportsAnnual: true,
    requiresIdCards: false,
    subtitle: 'Assistant vendeur intelligent 24/7',
    features: [
      'Répond automatiquement à tes clients',
      'Utilise ton catalogue, prix et conditions',
      'Actif immédiatement après validation'
    ]
  },
  {
    id: 'pack_pro',
    title: 'Pack Pro Vendeur',
    priceLabel: '25$ / mois',
    annualPriceLabel: '250$ / an',
    amount: 25,
    supportsAnnual: true,
    requiresIdCards: false,
    badge: 'Le plus choisi • Économise 10$',
    subtitle: 'Live Pro 60h + Boost Compte + IA',
    features: [
      'Live Pro complet (3h/live, 60h/mois)',
      'Boost de tout le compte inclus sur toute la période',
      'Assistant IA Vendeur 24/7 + Statut Pro'
    ]
  }
];

export function computePackPricing(params: {
  pack: SubscriptionPackType;
  billingMode: 'monthly' | 'annual';
  boostDurationDays?: 1 | 3 | 7 | 30;
}): {
  amount: number;
  durationDays: number;
  billingCycle: BillingCycle;
  isAnnualApplied: boolean;
} {
  const { pack, billingMode, boostDurationDays = 1 } = params;

  if (pack === 'pro_lifetime') {
    return {
      amount: 10,
      durationDays: 36500,
      billingCycle: 'lifetime',
      isAnnualApplied: false
    };
  }

  if (pack === 'boost') {
    if (billingMode === 'annual' && boostDurationDays === 30) {
      return {
        amount: BOOST_PRICES[30] * ANNUAL_BILLING_MULTIPLIER, // 15 * 10 = 150$
        durationDays: 365,
        billingCycle: 'annual',
        isAnnualApplied: true
      };
    }
    return {
      amount: BOOST_PRICES[boostDurationDays] || 1,
      durationDays: boostDurationDays,
      billingCycle: boostDurationDays === 30 ? 'monthly' : 'daily',
      isAnnualApplied: false
    };
  }

  const baseMonthly = pack === 'pack_pro' ? 25 : 10;
  if (billingMode === 'annual') {
    return {
      amount: baseMonthly * ANNUAL_BILLING_MULTIPLIER,
      durationDays: 365,
      billingCycle: 'annual',
      isAnnualApplied: true
    };
  }

  return {
    amount: baseMonthly,
    durationDays: 30,
    billingCycle: 'monthly',
    isAnnualApplied: false
  };
}

export function getMonthKey(date = new Date()): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function isFutureIso(iso?: any): boolean {
  if (!iso) return false;
  try {
    const ms =
      typeof iso === 'number'
        ? iso
        : typeof iso === 'string'
        ? new Date(iso).getTime()
        : iso.toMillis
        ? iso.toMillis()
        : iso.seconds
        ? iso.seconds * 1000
        : 0;
    return ms > Date.now();
  } catch {
    return false;
  }
}

export function getRemainingDays(iso?: any): number {
  if (!iso) return 0;
  try {
    const ms =
      typeof iso === 'number'
        ? iso
        : typeof iso === 'string'
        ? new Date(iso).getTime()
        : iso.toMillis
        ? iso.toMillis()
        : iso.seconds
        ? iso.seconds * 1000
        : 0;
    if (ms <= Date.now()) return 0;
    return Math.max(1, Math.ceil((ms - Date.now()) / (24 * 60 * 60 * 1000)));
  } catch {
    return 0;
  }
}

/**
 * Checks whether the user still has their 1-month FREE Boost granted by Pro Lifetime (10$ à vie).
 */
export function hasFreeProBonusBoost(
  sub?: SubscriptionRecord | null,
  userProfile?: UserProfile | null
): { active: boolean; daysLeft: number; endDate?: string } {
  const isProLifetime = Boolean(userProfile?.proLifetime || sub?.proLifetime);
  const bonusIso = sub?.proBonusBoostEndsAt || userProfile?.proBonusBoostEndsAt;
  if (!isProLifetime && !bonusIso) {
    return { active: false, daysLeft: 0 };
  }
  if (!isFutureIso(bonusIso)) {
    return { active: false, daysLeft: 0 };
  }
  const daysLeft = getRemainingDays(bonusIso);
  const endDate =
    typeof bonusIso === 'string'
      ? bonusIso
      : bonusIso?.toMillis
      ? new Date(bonusIso.toMillis()).toISOString()
      : new Date(Date.now() + daysLeft * 86400_000).toISOString();
  return { active: daysLeft > 0, daysLeft, endDate };
}

/**
 * Applies the 1-month FREE Boost granted to Pro Lifetime users directly on a product, video, or whole account
 * without charging or opening the payment modal.
 */
export async function applyFreeProBonusBoost(params: {
  userId: string;
  scope: BoostTargetScope;
  targetProductId?: string;
  targetVideoId?: string;
  sub?: SubscriptionRecord | null;
  userProfile?: UserProfile | null;
}): Promise<{ ok: boolean; daysLeft: number; message: string }> {
  const { userId, scope, targetProductId, targetVideoId, sub, userProfile } = params;
  const bonus = hasFreeProBonusBoost(sub, userProfile);
  if (!userId || !bonus.active || !bonus.endDate) {
    throw new Error('Ton mois de Boost gratuit Pro est terminé.');
  }

  const startIso = new Date().toISOString();
  const endIso = bonus.endDate;
  const days = Math.max(1, bonus.daysLeft);

  if (scope === 'single_product' && targetProductId) {
    await updateDoc(doc(db, 'services', targetProductId), {
      boostIsActive: true,
      isBoosted: true,
      boostStartDate: startIso,
      boostEndDate: endIso,
      boostUntil: endIso,
      boostDays: days,
      boostType: 'pro_bonus'
    });
    return {
      ok: true,
      daysLeft: days,
      message: `Produit boosté gratuitement (avantage Pro • ${days}j restants) !`
    };
  }

  if (scope === 'single_video' && targetVideoId) {
    const res = await boostMedia({
      userId,
      mediaId: targetVideoId,
      mode: 'single',
      days
    });
    if (!res.ok) {
      throw new Error(res.message || 'Impossible d’activer le boost vidéo.');
    }
    return {
      ok: true,
      daysLeft: days,
      message: `Vidéo boostée gratuitement (avantage Pro • ${days}j restants) !`
    };
  }

  // Whole account free Pro bonus boost
  const batch = writeBatch(db);
  batch.set(
    doc(db, 'users', userId),
    {
      boostIsActive: true,
      boostStartDate: startIso,
      boostEndDate: endIso,
      boostDays: days,
      isBoosted: true,
      boostUntil: endIso
    },
    { merge: true }
  );

  const subSnap = await getDoc(doc(db, 'subscriptions', userId)).catch(() => null);
  if (subSnap?.exists()) {
    batch.update(doc(db, 'subscriptions', userId), {
      boostIsActive: true,
      boostStartDate: startIso,
      boostEndDate: endIso,
      boostDays: days,
      boostType: 'whole_account',
      updatedAt: serverTimestamp()
    });
  }

  const svcsSnap = await getDocs(query(collection(db, 'services'), where('ownerId', '==', userId)));
  svcsSnap.forEach((sDoc) => {
    batch.update(sDoc.ref, {
      boostIsActive: true,
      isBoosted: true,
      boostStartDate: startIso,
      boostEndDate: endIso,
      boostUntil: endIso,
      boostDays: days,
      boostType: 'pro_bonus'
    });
  });

  await batch.commit();
  await boostMedia({ userId, mode: 'all', days }).catch(() => {});

  return {
    ok: true,
    daysLeft: days,
    message: `Tout ton compte est boosté gratuitement (avantage Pro • ${days}j restants) !`
  };
}

/**
 * Attempt to launch VisaPay directly on Android, falling back to Google Play Store.
 */
export function openVisaPayApp(): { openedIntent: boolean; message: string } {
  if (typeof window === 'undefined') {
    return { openedIntent: false, message: 'Télécharge VisaPay pour payer' };
  }

  const ua = typeof navigator !== 'undefined' ? navigator.userAgent.toLowerCase() : '';
  const isAndroid = ua.includes('android');

  if (isAndroid) {
    const intentUrl = `intent://pay#Intent;package=${VISAPAY_PACKAGE};scheme=visapay;S.browser_fallback_url=${encodeURIComponent(
      VISAPAY_PLAYSTORE_URL
    )};end`;
    try {
      window.location.href = intentUrl;
      return {
        openedIntent: true,
        message: 'Ouverture de VisaPay... Si rien ne se passe, télécharge VisaPay sur Google Play.'
      };
    } catch {
      window.location.href = VISAPAY_PLAYSTORE_URL;
      return { openedIntent: false, message: 'Télécharge VisaPay pour payer' };
    }
  }

  // Non-Android / Desktop web preview: navigate anchor safely without window.open popup block
  const link = document.createElement('a');
  link.href = VISAPAY_PLAYSTORE_URL;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  return {
    openedIntent: false,
    message: 'Télécharge VisaPay pour payer'
  };
}

export function subscribeToUserSubscription(
  userId: string,
  callback: (sub: SubscriptionRecord | null) => void
): () => void {
  if (!userId) {
    callback(null);
    return () => {};
  }
  const ref = doc(db, 'subscriptions', userId);
  return onSnapshot(
    ref,
    (snap) => {
      if (snap.exists()) {
        callback({ userId: snap.id, ...snap.data() } as SubscriptionRecord);
      } else {
        callback(null);
      }
    },
    (err) => {
      console.warn('Subscription listener note:', err);
      callback(null);
    }
  );
}

export async function getUserSubscription(userId: string): Promise<SubscriptionRecord | null> {
  if (!userId) return null;
  try {
    const snap = await getDoc(doc(db, 'subscriptions', userId));
    return snap.exists() ? ({ userId: snap.id, ...snap.data() } as SubscriptionRecord) : null;
  } catch {
    return null;
  }
}

export function hasActiveLivePro(sub?: SubscriptionRecord | null, userProfile?: UserProfile | null): boolean {
  if (sub) {
    if (sub.liveProActive && isFutureIso(sub.liveProExpiresAt)) return true;
    if ((sub.pack === 'live' || sub.pack === 'pack_pro') && sub.status === 'actif' && isFutureIso(sub.endDate)) {
      return true;
    }
  }
  if (userProfile) {
    if (userProfile.liveProActive && isFutureIso(userProfile.liveProExpiresAt)) return true;
    if (
      (userProfile.subscriptionPack === 'live' || userProfile.subscriptionPack === 'pack_pro') &&
      isFutureIso(userProfile.proExpiresAt)
    ) {
      return true;
    }
  }
  return false;
}

export function hasActiveAccountBoost(
  sub?: SubscriptionRecord | null,
  userProfile?: UserProfile | null
): { active: boolean; daysLeft: number; totalDays: number; endDate?: string } {
  const endDate =
    (sub?.boostIsActive && isFutureIso(sub.boostEndDate) ? sub.boostEndDate : undefined) ||
    (userProfile?.boostIsActive && isFutureIso(userProfile.boostEndDate)
      ? userProfile.boostEndDate
      : undefined);

  if (!endDate) {
    return { active: false, daysLeft: 0, totalDays: 0 };
  }

  const daysLeft = getRemainingDays(endDate);
  const totalDays = Number(sub?.boostDays || userProfile?.boostDays || 30);
  return { active: daysLeft > 0, daysLeft, totalDays, endDate };
}

/**
 * Checks if a user's boost has expired and resets Firestore flags cleanly,
 * and sends a 1-day-left renewal notification if expiring within 24h.
 */
export async function checkAndExpireUserBoosts(userId: string): Promise<void> {
  if (!userId) return;
  try {
    const [subSnap, userSnap] = await Promise.all([
      getDoc(doc(db, 'subscriptions', userId)),
      getDoc(doc(db, 'users', userId))
    ]);

    const sub = subSnap.exists() ? (subSnap.data() as SubscriptionRecord) : null;
    const usr = userSnap.exists() ? (userSnap.data() as UserProfile) : null;
    const batch = writeBatch(db);
    let dirty = false;

    const subEnd = sub?.boostEndDate || usr?.boostEndDate;
    if (subEnd && !isFutureIso(subEnd) && (sub?.boostIsActive || usr?.boostIsActive)) {
      if (subSnap.exists()) {
        batch.update(doc(db, 'subscriptions', userId), {
          boostIsActive: false,
          updatedAt: serverTimestamp()
        });
      }
      if (userSnap.exists()) {
        batch.update(doc(db, 'users', userId), {
          boostIsActive: false,
          isBoosted: false
        });
      }
      dirty = true;
    }

    // Also expire any services owned by this user whose boostEndDate passed
    const svcsSnap = await getDocs(query(collection(db, 'services'), where('ownerId', '==', userId)));
    svcsSnap.forEach((d) => {
      const s = d.data() as ServiceItem;
      if (s.boostEndDate && !isFutureIso(s.boostEndDate) && (s.boostIsActive || s.isBoosted)) {
        batch.update(d.ref, { boostIsActive: false, isBoosted: false });
        dirty = true;
      }
    });

    if (dirty) {
      await batch.commit();
    }

    // 1-day-left renewal reminder (max once per calendar day)
    if (subEnd && isFutureIso(subEnd)) {
      const msLeft = new Date(subEnd).getTime() - Date.now();
      const todayKey = new Date().toISOString().slice(0, 10);
      if (msLeft <= 24 * 60 * 60 * 1000 && sub?.lastRenewalAlertDate !== todayKey) {
        if (subSnap.exists()) {
          await updateDoc(doc(db, 'subscriptions', userId), {
            lastRenewalAlertDate: todayKey
          }).catch(() => {});
        }
        await addDoc(collection(db, 'user_notifications'), {
          recipientUid: userId,
          senderId: 'system',
          type: 'boost_renewal',
          title: 'Ton Boost se termine demain',
          body: 'Ton Boost se termine demain, veux-tu renouveler pour 1$, 3$, 7$ ou 15$ ?',
          read: false,
          createdAt: serverTimestamp()
        }).catch(() => {});
      }
    }
  } catch (err) {
    console.warn('Boost expiration check note:', err);
  }
}

export interface SubmitPaymentRequestParams {
  userId: string;
  userName: string;
  userEmail?: string;
  userPhoto?: string;
  userPhone?: string;
  userProfile?: UserProfile | null;
  pack: SubscriptionPackType;
  billingMode?: 'monthly' | 'annual';
  boostDurationDays?: 1 | 3 | 7 | 30;
  boostType?: BoostTargetScope;
  targetProductId?: string;
  targetProductTitle?: string;
  targetVideoId?: string;
  targetVideoTitle?: string;
  paymentChannel?: 'visapay' | 'international_transfer';
  internationalProvider?: string;
  proofFile: File | null;
  idCardFrontFile?: File | null;
  idCardBackFile?: File | null;
}

/**
 * Submit a payment request through `audisfile2` (media upload) -> `payment_requests` (Firestore).
 * Enforces 2 ID card images (Recto + Verso) ONLY for `pro_lifetime` (10$ à vie).
 * Live Pro, Boost, IA, and Pack Pro require ONLY payment proof.
 */
export async function submitPaymentRequest(
  params: SubmitPaymentRequestParams
): Promise<PaymentRequestItem> {
  const {
    userId,
    userName,
    userEmail,
    userPhoto,
    userPhone,
    userProfile,
    pack,
    billingMode = 'monthly',
    boostDurationDays = 1,
    boostType = 'whole_account',
    targetProductId,
    targetProductTitle,
    targetVideoId,
    targetVideoTitle,
    paymentChannel = 'visapay',
    internationalProvider,
    proofFile,
    idCardFrontFile,
    idCardBackFile
  } = params;

  if (pack === 'pro_lifetime') {
    if (!idCardFrontFile || !idCardBackFile) {
      throw new Error(
        'Pour le statut Pro à vie, les 2 photos de ta pièce d’identité (Recto et Verso) sont obligatoires.'
      );
    }
  }
  if (!proofFile) {
    throw new Error('Il manque la preuve de paiement');
  }

  const { amount, durationDays, billingCycle } = computePackPricing({
    pack,
    billingMode,
    boostDurationDays
  });

  const { ownerUsername, ownerDisplayName } = resolveOwnerIdentity(userProfile, {
    displayName: userName,
    email: userEmail
  });
  const { region, country } = resolveUserLocation(userProfile);

  const proofRes = await uploadMediaToWorker({
    file: proofFile,
    userId,
    kind: 'pro-proof',
    caption: `${paymentChannel}_${pack}_${billingCycle}_${amount}`,
    title: `Preuve Paiement ${pack}`,
    region,
    country,
    ownerUsername,
    ownerDisplayName
  });

  let idCardFrontUrl = '';
  let idCardFrontR2Key = '';
  let idCardBackUrl = '';
  let idCardBackR2Key = '';

  if (pack === 'pro_lifetime' && idCardFrontFile && idCardBackFile) {
    const [frontRes, backRes] = await Promise.all([
      uploadMediaToWorker({
        file: idCardFrontFile,
        userId,
        kind: 'pro-proof',
        caption: `pro_id_front_${pack}`,
        title: `Pièce d'identité Recto (Pro)`,
        region,
        country,
        ownerUsername,
        ownerDisplayName
      }),
      uploadMediaToWorker({
        file: idCardBackFile,
        userId,
        kind: 'pro-proof',
        caption: `pro_id_back_${pack}`,
        title: `Pièce d'identité Verso (Pro)`,
        region,
        country,
        ownerUsername,
        ownerDisplayName
      })
    ]);
    idCardFrontUrl = frontRes.fileUrl;
    idCardFrontR2Key = frontRes.r2Key;
    idCardBackUrl = backRes.fileUrl;
    idCardBackR2Key = backRes.r2Key;
  }

  const requestId = `pay_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const payload: Record<string, any> = {
    requestId,
    userId,
    userName: userName || ownerDisplayName || 'Utilisateur AUDIS',
    userEmail: userEmail || '',
    userPhoto: userPhoto || userProfile?.photoURL || '',
    userPhone: userPhone || userProfile?.phone || userProfile?.moneyNumber || '',
    pack,
    billingCycle,
    durationDays,
    amount,
    currency: 'USD',
    ...(pack === 'boost'
      ? {
          boostDurationDays: durationDays,
          boostType,
          targetProductId: targetProductId || null,
          targetProductTitle: targetProductTitle || null,
          targetVideoId: targetVideoId || null,
          targetVideoTitle: targetVideoTitle || null
        }
      : {}),
    proofImageUrl: proofRes.fileUrl,
    proofR2Key: proofRes.r2Key,
    ...(idCardFrontUrl
      ? {
          idCardFrontUrl,
          idCardFrontR2Key,
          idCardBackUrl,
          idCardBackR2Key
        }
      : {}),
    paymentChannel,
    ...(paymentChannel === 'international_transfer' && internationalProvider
      ? { internationalProvider }
      : {}),
    visapayAdminId: VISAPAY_ADMIN_ID,
    status: 'en_attente',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  };

  try {
    await setDoc(doc(db, 'payment_requests', requestId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `payment_requests/${requestId}`);
    throw err;
  }

  return { id: requestId, ...payload } as PaymentRequestItem;
}

/**
 * Admin validates a payment request, activating the exact subscription / lifetime Pro / boost scope.
 */
export async function adminValidatePaymentRequest(
  req: PaymentRequestItem,
  adminEmail: string
): Promise<void> {
  if (adminEmail !== ADMIN_EMAIL) {
    throw new Error('Action réservée à l’administrateur AUDIS.');
  }

  const nowMs = Date.now();
  const startIso = new Date(nowMs).toISOString();
  const isLifetimePro = req.pack === 'pro_lifetime';
  const days = isLifetimePro
    ? 36500
    : Number(
        req.durationDays ||
          (req.billingCycle === 'annual'
            ? 365
            : req.pack === 'boost'
            ? req.boostDurationDays || 1
            : 30)
      );
  const endIso = isLifetimePro
    ? '2099-12-31T23:59:59.000Z'
    : new Date(nowMs + days * 24 * 60 * 60 * 1000).toISOString();
  const bonus30DaysEndIso = new Date(nowMs + 30 * 24 * 60 * 60 * 1000).toISOString();
  const monthKey = getMonthKey();

  const reqRef = doc(db, 'payment_requests', req.id || req.requestId);
  const subRef = doc(db, 'subscriptions', req.userId);
  const userRef = doc(db, 'users', req.userId);

  try {
    const [existingSubSnap] = await Promise.all([getDoc(subRef)]);
    const existingSub = existingSubSnap.exists()
      ? (existingSubSnap.data() as SubscriptionRecord)
      : null;

    const batch = writeBatch(db);

    batch.update(reqRef, {
      status: 'validé',
      validatedByAdmin: adminEmail,
      validatedAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });

    const subUpdate: Record<string, any> = {
      userId: req.userId,
      pack: req.pack,
      billingCycle: req.billingCycle || (isLifetimePro ? 'lifetime' : days >= 365 ? 'annual' : 'monthly'),
      status: 'actif',
      startDate: startIso,
      endDate: endIso,
      currentMonthKey: monthKey,
      validatedByAdmin: adminEmail,
      updatedAt: serverTimestamp()
    };

    const userUpdate: Record<string, any> = {
      subscriptionPack: req.pack
    };

    if (isLifetimePro) {
      subUpdate.proLifetime = true;
      subUpdate.proBonusBoostEndsAt = bonus30DaysEndIso;
      subUpdate.boostIsActive = true;
      subUpdate.boostStartDate = startIso;
      subUpdate.boostEndDate = bonus30DaysEndIso;
      subUpdate.boostDays = 30;
      subUpdate.boostType = 'whole_account';

      userUpdate.isPro = true;
      userUpdate.proLifetime = true;
      userUpdate.proType = 'pro_lifetime';
      userUpdate.proStartAt = serverTimestamp();
      userUpdate.proExpiresAt = endIso;
      userUpdate.proBonusBoostEndsAt = bonus30DaysEndIso;
      userUpdate.badge = 'PRO';
      userUpdate.isVerified = true;
      userUpdate.isPremium = true;
      userUpdate.boostIsActive = true;
      userUpdate.boostStartDate = startIso;
      userUpdate.boostEndDate = bonus30DaysEndIso;
      userUpdate.boostDays = 30;
      userUpdate.isBoosted = true;
      userUpdate.boostUntil = bonus30DaysEndIso;
    }

    if (req.pack === 'live' || req.pack === 'pack_pro') {
      subUpdate.liveProActive = true;
      subUpdate.liveProExpiresAt = endIso;
      subUpdate.maxLiveHours = 60;
      if (existingSub?.currentMonthKey !== monthKey) {
        subUpdate.liveHoursUsedThisMonth = 0;
      }
      userUpdate.liveProActive = true;
      userUpdate.liveProExpiresAt = endIso;
      userUpdate.maxLiveHours = 60;
      if (req.pack === 'pack_pro') {
        userUpdate.isPro = true;
        userUpdate.isPremium = true;
        userUpdate.isVerified = true;
        userUpdate.badge = 'PRO';
        userUpdate.proExpiresAt = endIso;
      }
    }

    if (req.pack === 'ia' || req.pack === 'pack_pro') {
      subUpdate.iaProActive = true;
      subUpdate.iaExpiresAt = endIso;
      userUpdate.isAiAssistantActive = true;
      userUpdate.aiAssistantExpiresAt = endIso;
    }

    if (req.pack === 'pack_pro' || (req.pack === 'boost' && req.boostType === 'whole_account')) {
      subUpdate.boostIsActive = true;
      subUpdate.boostStartDate = startIso;
      subUpdate.boostEndDate = endIso;
      subUpdate.boostDays = days;
      subUpdate.boostType = 'whole_account';

      userUpdate.boostIsActive = true;
      userUpdate.boostStartDate = startIso;
      userUpdate.boostEndDate = endIso;
      userUpdate.boostDays = days;
      userUpdate.isBoosted = true;
      userUpdate.boostUntil = endIso;
    }

    batch.set(subRef, subUpdate, { merge: true });
    batch.set(userRef, userUpdate, { merge: true });

    // Apply targeted or whole-account product boosts in Firestore
    if (req.pack === 'boost' && req.boostType === 'single_product' && req.targetProductId) {
      batch.update(doc(db, 'services', req.targetProductId), {
        boostIsActive: true,
        isBoosted: true,
        boostStartDate: startIso,
        boostEndDate: endIso,
        boostUntil: endIso,
        boostDays: days,
        boostType: 'paid'
      });
    } else if (
      isLifetimePro ||
      req.pack === 'pack_pro' ||
      (req.pack === 'boost' && req.boostType === 'whole_account')
    ) {
      const targetBoostEnd = isLifetimePro ? bonus30DaysEndIso : endIso;
      const targetBoostDays = isLifetimePro ? 30 : days;
      const userServicesSnap = await getDocs(
        query(collection(db, 'services'), where('ownerId', '==', req.userId))
      );
      userServicesSnap.forEach((sDoc) => {
        batch.update(sDoc.ref, {
          boostIsActive: true,
          isBoosted: true,
          boostStartDate: startIso,
          boostEndDate: targetBoostEnd,
          boostUntil: targetBoostEnd,
          boostDays: targetBoostDays,
          boostType: isLifetimePro ? 'pro_bonus' : 'whole_account'
        });
      });
    }

    await batch.commit();

    if (isLifetimePro || req.pack === 'pack_pro') {
      notifyFollowersOnBadgeEarned({
        userId: req.userId,
        userName: req.userName || 'Membre AUDIS',
        userPhoto: req.userPhoto,
        badgeName: 'AUDIS Pro'
      }).catch(() => {});
    }

    // Activate Worker-side video boost as well
    if (req.pack === 'boost' && req.boostType === 'single_video' && req.targetVideoId) {
      await boostMedia({
        userId: req.userId,
        mediaId: req.targetVideoId,
        mode: 'single',
        days
      }).catch(() => {});
    } else if (
      isLifetimePro ||
      req.pack === 'pack_pro' ||
      (req.pack === 'boost' && req.boostType === 'whole_account')
    ) {
      await boostMedia({
        userId: req.userId,
        mode: 'all',
        days: isLifetimePro ? 30 : days
      }).catch(() => {});
    }

    // Notify user
    const cycleText = days >= 365 && !isLifetimePro ? ' (Annuel • 12 mois)' : '';
    const packLabelMap: Record<string, string> = {
      pro_lifetime: 'Pro à vie (10$ + 1 mois Boost gratuit)',
      live: `Live Pro${cycleText}`,
      boost: `Boost (${days} jour${days > 1 ? 's' : ''})`,
      ia: `Assistant IA Vendeur${cycleText}`,
      pack_pro: `Pack Pro Vendeur${cycleText}`
    };

    await addDoc(collection(db, 'user_notifications'), {
      recipientUid: req.userId,
      senderId: adminEmail,
      type: 'payment_validated',
      requestId: req.requestId || req.id,
      title: 'Paiement validé !',
      body: `Ton offre ${packLabelMap[req.pack] || req.pack} est maintenant active.`,
      read: false,
      createdAt: serverTimestamp()
    }).catch(() => {});
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `payment_requests/${req.id}`);
    throw err;
  }
}

export async function adminRejectPaymentRequest(
  req: PaymentRequestItem,
  reason: string,
  adminEmail: string
): Promise<void> {
  if (adminEmail !== ADMIN_EMAIL) {
    throw new Error('Action réservée à l’administrateur AUDIS.');
  }

  const reqRef = doc(db, 'payment_requests', req.id || req.requestId);
  try {
    await updateDoc(reqRef, {
      status: 'refusé',
      rejectionReason: reason.trim() || 'Preuve non conforme ou paiement introuvable.',
      validatedByAdmin: adminEmail,
      updatedAt: serverTimestamp()
    });

    await addDoc(collection(db, 'user_notifications'), {
      recipientUid: req.userId,
      senderId: adminEmail,
      type: 'payment_rejected',
      requestId: req.requestId || req.id,
      title: 'Paiement refusé',
      body: reason.trim() || 'Votre preuve de paiement a été refusée. Contactez l’admin.',
      read: false,
      createdAt: serverTimestamp()
    }).catch(() => {});
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `payment_requests/${req.id}`);
    throw err;
  }
}

export interface LiveAllowanceStatus {
  isPro: boolean;
  canStartLive: boolean;
  blockReason?: string;
  warningMessage?: string;
  maxDurationSeconds: number;
  freeLivesUsedThisMonth: number;
  proSecondsUsedThisMonth: number;
}

/**
 * Checks whether a user can start a Live broadcast under Free or Live Pro rules.
 */
export async function checkLiveAllowance(
  userId: string,
  userProfile?: UserProfile | null
): Promise<LiveAllowanceStatus> {
  const monthKey = getMonthKey();
  const sub = await getUserSubscription(userId);
  const isPro = hasActiveLivePro(sub, userProfile);

  const subMonthMatch = sub?.currentMonthKey === monthKey;
  const userMonthMatch = userProfile?.currentMonthKey === monthKey;

  const freeUsed = subMonthMatch
    ? Number(sub?.freeLivesUsedThisMonth || 0)
    : userMonthMatch
    ? Number(userProfile?.freeLivesUsedThisMonth || 0)
    : 0;

  const proSecondsUsed = subMonthMatch
    ? Number(sub?.liveHoursUsedThisMonth || 0) * 3600
    : userMonthMatch
    ? Number(userProfile?.liveHoursUsedThisMonth || 0) * 3600
    : 0;

  if (isPro) {
    if (proSecondsUsed >= PRO_LIVE_MONTHLY_LIMIT_SECONDS) {
      return {
        isPro: true,
        canStartLive: false,
        blockReason:
          'Tu as utilisé tes 60h ce mois-ci, ça se renouvelle le 1er du mois prochain',
        maxDurationSeconds: PRO_LIVE_MAX_SECONDS,
        freeLivesUsedThisMonth: freeUsed,
        proSecondsUsedThisMonth: proSecondsUsed
      };
    }

    const warningMessage =
      proSecondsUsed >= PRO_LIVE_MONTHLY_WARN_SECONDS
        ? 'Il te reste 5h ce mois-ci'
        : undefined;

    return {
      isPro: true,
      canStartLive: true,
      warningMessage,
      maxDurationSeconds: Math.min(
        PRO_LIVE_MAX_SECONDS,
        Math.max(60, PRO_LIVE_MONTHLY_LIMIT_SECONDS - proSecondsUsed)
      ),
      freeLivesUsedThisMonth: freeUsed,
      proSecondsUsedThisMonth: proSecondsUsed
    };
  }

  // Free user (60 min max, 3 lives/month)
  if (freeUsed >= FREE_LIVE_MAX_PER_MONTH) {
    return {
      isPro: false,
      canStartLive: false,
      blockReason:
        'Tu as atteint la limite de 3 lives gratuits ce mois-ci (60 min max). Passe à Live Pro (10$/mois) pour continuer !',
      maxDurationSeconds: FREE_LIVE_MAX_SECONDS,
      freeLivesUsedThisMonth: freeUsed,
      proSecondsUsedThisMonth: proSecondsUsed
    };
  }

  return {
    isPro: false,
    canStartLive: true,
    maxDurationSeconds: FREE_LIVE_MAX_SECONDS,
    freeLivesUsedThisMonth: freeUsed,
    proSecondsUsedThisMonth: proSecondsUsed
  };
}

/**
 * Increment free lives count when starting a Free live, or record live duration hours on end.
 */
export async function recordLiveStartedUsage(userId: string, isPro: boolean): Promise<void> {
  if (!userId || isPro) return;
  const monthKey = getMonthKey();
  try {
    const subRef = doc(db, 'subscriptions', userId);
    const snap = await getDoc(subRef);
    const existing = snap.exists() ? (snap.data() as SubscriptionRecord) : null;
    const prevCount = existing?.currentMonthKey === monthKey ? Number(existing.freeLivesUsedThisMonth || 0) : 0;
    const nextCount = prevCount + 1;

    await setDoc(
      subRef,
      {
        userId,
        currentMonthKey: monthKey,
        freeLivesUsedThisMonth: nextCount,
        updatedAt: serverTimestamp()
      },
      { merge: true }
    );
    await updateDoc(doc(db, 'users', userId), {
      currentMonthKey: monthKey,
      freeLivesUsedThisMonth: nextCount
    }).catch(() => {});
  } catch (err) {
    console.warn('Record live started usage note:', err);
  }
}

export async function recordLiveEndedDurationUsage(
  userId: string,
  durationSeconds: number,
  isPro: boolean
): Promise<void> {
  if (!userId || !isPro || durationSeconds <= 0) return;
  const monthKey = getMonthKey();
  const addedHours = durationSeconds / 3600;
  try {
    const subRef = doc(db, 'subscriptions', userId);
    const snap = await getDoc(subRef);
    const existing = snap.exists() ? (snap.data() as SubscriptionRecord) : null;
    const prevHours = existing?.currentMonthKey === monthKey ? Number(existing.liveHoursUsedThisMonth || 0) : 0;
    const nextHours = Number((prevHours + addedHours).toFixed(4));

    await setDoc(
      subRef,
      {
        userId,
        currentMonthKey: monthKey,
        liveHoursUsedThisMonth: nextHours,
        updatedAt: serverTimestamp()
      },
      { merge: true }
    );
    await updateDoc(doc(db, 'users', userId), {
      currentMonthKey: monthKey,
      liveHoursUsedThisMonth: nextHours
    }).catch(() => {});
  } catch (err) {
    console.warn('Record live hours usage note:', err);
  }
}

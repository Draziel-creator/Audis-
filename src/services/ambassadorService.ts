import {
  db,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  collection,
  query,
  where,
  orderBy,
  limit,
  onSnapshot,
  serverTimestamp,
  runTransaction,
  cleanFirestoreData,
  handleFirestoreError,
  OperationType
} from '../firebase/firebase';
import {
  AmbassadorClientLevelName,
  AmbassadorCreatorLevelName,
  AmbassadorProfileDoc,
  AmbassadorVendeurLevelName,
  CreatorChallengeDefinition,
  CreatorStatsDoc,
  CreatorWeeklyRankingDoc,
  EarnedBoostDoc,
  ReferralConditions,
  ReferralItem,
  ServiceItem,
  UserAccountType,
  UserProfile
} from '../types';
import { getMyMedia, WorkerMyMediaItem, boostMedia } from './workerService';
import { notifyFollowersOnBadgeEarned } from './notificationService';

export interface ClientTierDefinition {
  id: string;
  level: number;
  name: AmbassadorClientLevelName;
  minValidated: number;
  minPoints: number;
  pointsOnReach: number;
  discountPercent?: number;
  boostDays?: number;
  badgeColor: string;
  rewards: string[];
}

export const CLIENT_AMBASSADOR_TIERS: ClientTierDefinition[] = [
  {
    id: 'debutant',
    level: 0,
    name: 'Débutant',
    minValidated: 0,
    minPoints: 0,
    pointsOnReach: 0,
    badgeColor: 'text-zinc-300 bg-zinc-900 border-zinc-700',
    rewards: [
      'Lien de parrainage unique actif (/r/)',
      'Tes amis reçoivent le badge Nouveau - Parrainé (7 jours) + 3 annonces boostées (3 jours)'
    ]
  },
  {
    id: 'debutant_confirme',
    level: 1,
    name: 'Débutant confirmé',
    minValidated: 5,
    minPoints: 250,
    pointsOnReach: 100,
    badgeColor: 'text-amber-200 bg-amber-500/10 border-amber-400/35',
    rewards: [
      'Badge Ambassadeur affiché sur votre profil et commentaires',
      '+100 points Ambassadeur débloqués'
    ]
  },
  {
    id: 'actif',
    level: 2,
    name: 'Actif',
    minValidated: 15,
    minPoints: 800,
    pointsOnReach: 250,
    badgeColor: 'text-amber-300 bg-amber-500/15 border-amber-400/45',
    rewards: [
      'Badge Ambassadeur Actif permanent partout dans AUDIS',
      'Profil mis en avant dans la communauté',
      '+250 points Ambassadeur bonus'
    ]
  },
  {
    id: 'confirme',
    level: 3,
    name: 'Confirmé',
    minValidated: 35,
    minPoints: 2000,
    pointsOnReach: 500,
    discountPercent: 5,
    boostDays: 3,
    badgeColor: 'text-amber-300 bg-amber-500/20 border-amber-400/60',
    rewards: [
      'Badge Ambassadeur Confirmé visible sur profil, boutique et commentaires',
      'Réduction -5% débloquée sur les commandes de vrais produits AUDIS',
      'Mise en avant profil pendant 3 jours (+500 pts)'
    ]
  },
  {
    id: 'premium',
    level: 4,
    name: 'Premium',
    minValidated: 75,
    minPoints: 4500,
    pointsOnReach: 1000,
    discountPercent: 8,
    boostDays: 7,
    badgeColor: 'text-black bg-amber-400/90 border-amber-300',
    rewards: [
      'Badge Ambassadeur Premium doré sur tout votre compte',
      'Réduction -8% débloquée sur les vrais produits AUDIS',
      'Mise en avant pendant 7 jours (+1000 pts)'
    ]
  },
  {
    id: 'exceptionnel',
    level: 5,
    name: 'Exceptionnel',
    minValidated: 150,
    minPoints: 9000,
    pointsOnReach: 2000,
    discountPercent: 10,
    boostDays: 14,
    badgeColor: 'text-black bg-gradient-to-r from-amber-300 via-amber-400 to-yellow-300 border-amber-200',
    rewards: [
      'Badge Ambassadeur Exceptionnel or prestigieux',
      'Réduction -10% débloquée sur les vrais produits AUDIS',
      'Sommet du classement & événements communauté (+2000 pts)'
    ]
  }
];

export interface VendeurTierDefinition {
  id: string;
  level: number;
  name: AmbassadorVendeurLevelName;
  minValidated: number;
  minPoints: number;
  pointsOnReach: number;
  boostDays?: number;
  badgeColor: string;
  rewards: string[];
}

export const VENDEUR_TIER_DEFINITIONS: VendeurTierDefinition[] = [
  {
    id: 'vendeur_debutant',
    level: 0,
    name: 'Débutant',
    minValidated: 0,
    minPoints: 0,
    pointsOnReach: 0,
    badgeColor: 'text-zinc-300 bg-zinc-900 border-zinc-700',
    rewards: [
      'Lien d\'invitation Vendeur actif (?p=vendeur)',
      'Les vendeurs invités reçoivent 3 annonces propulsées 3 jours'
    ]
  },
  {
    id: 'vendeur_actif',
    level: 1,
    name: 'Actif',
    minValidated: 5,
    minPoints: 300,
    pointsOnReach: 120,
    badgeColor: 'text-amber-200 bg-amber-500/10 border-amber-400/35',
    rewards: [
      'Badge Ambassadeur Vendeur Actif sur votre boutique',
      '+120 points Ambassadeur débloqués'
    ]
  },
  {
    id: 'vendeur_partenaire',
    level: 2,
    name: 'Partenaire',
    minValidated: 12,
    minPoints: 800,
    pointsOnReach: 300,
    boostDays: 3,
    badgeColor: 'text-amber-300 bg-amber-500/15 border-amber-400/50',
    rewards: [
      'Badge Partenaire Vendeur sur votre boutique et fiches produits',
      '1 Boost réel appliqué sur un produit de votre boutique (3 jours)',
      '+300 points Ambassadeur bonus'
    ]
  },
  {
    id: 'vendeur_pro',
    level: 3,
    name: 'Pro',
    minValidated: 25,
    minPoints: 1850,
    pointsOnReach: 600,
    boostDays: 7,
    badgeColor: 'text-amber-300 bg-amber-500/20 border-amber-400/60',
    rewards: [
      'Badge Ambassadeur Vendeur Pro sur votre boutique',
      'Boost réel de produit en tête d\'accueil pendant 7 jours',
      '+600 points Ambassadeur bonus'
    ]
  },
  {
    id: 'vendeur_elite',
    level: 4,
    name: 'Élite',
    minValidated: 50,
    minPoints: 3900,
    pointsOnReach: 1200,
    boostDays: 14,
    badgeColor: 'text-black bg-amber-400/90 border-amber-300',
    rewards: [
      'Badge Ambassadeur Élite doré sur tout votre compte',
      'Boost réel boutique & produits pendant 14 jours',
      '+1200 points Ambassadeur bonus'
    ]
  },
  {
    id: 'vendeur_legende',
    level: 5,
    name: 'Légende',
    minValidated: 100,
    minPoints: 8000,
    pointsOnReach: 2500,
    boostDays: 30,
    badgeColor: 'text-black bg-gradient-to-r from-amber-300 via-amber-400 to-yellow-300 border-amber-200',
    rewards: [
      'Badge Légende doré prestigieux partout dans AUDIS',
      'Place au sommet du Classement Vendeurs',
      'Boost réel VIP boutique pendant 30 jours (+2500 pts)'
    ]
  }
];

export const VENDEUR_AMBASSADOR_TIERS = VENDEUR_TIER_DEFINITIONS;

export function normalizeAccountMode(accountType?: UserAccountType | string): 'personal' | 'professional' {
  if (accountType === 'business' || accountType === 'professional') {
    return 'professional';
  }
  return 'personal';
}

export function isProfessionalAccount(accountType?: UserAccountType | string): boolean {
  return normalizeAccountMode(accountType) === 'professional';
}

export function getClientTierForCount(validatedCount: number, totalPoints?: number): ClientTierDefinition {
  let matched = CLIENT_AMBASSADOR_TIERS[0];
  for (const tier of CLIENT_AMBASSADOR_TIERS) {
    const meetsInvites = validatedCount >= tier.minValidated;
    const meetsPoints = totalPoints === undefined || totalPoints >= tier.minPoints;
    if (meetsInvites && meetsPoints) {
      matched = tier;
    }
  }
  return matched;
}

export function getNextClientTier(validatedCount: number, totalPoints?: number): ClientTierDefinition | null {
  for (const tier of CLIENT_AMBASSADOR_TIERS) {
    const missingInvites = validatedCount < tier.minValidated;
    const missingPoints = totalPoints !== undefined && totalPoints < tier.minPoints;
    if (missingInvites || missingPoints) {
      return tier;
    }
  }
  return null;
}

export function getVendeurTierForCount(validatedVendeurCount: number, totalPoints?: number): VendeurTierDefinition {
  let matched = VENDEUR_TIER_DEFINITIONS[0];
  for (const t of VENDEUR_TIER_DEFINITIONS) {
    const meetsInvites = validatedVendeurCount >= t.minValidated;
    const meetsPoints = totalPoints === undefined || totalPoints >= t.minPoints;
    if (meetsInvites && meetsPoints) {
      matched = t;
    }
  }
  return matched;
}

export function getNextVendeurTier(validatedVendeurCount: number, totalPoints?: number): VendeurTierDefinition | null {
  for (const t of VENDEUR_TIER_DEFINITIONS) {
    const missingInvites = validatedVendeurCount < t.minValidated;
    const missingPoints = totalPoints !== undefined && totalPoints < t.minPoints;
    if (missingInvites || missingPoints) {
      return t;
    }
  }
  return null;
}

export function getVendeurLevelForCount(validatedVendeurCount: number, totalPoints?: number): AmbassadorVendeurLevelName {
  return getVendeurTierForCount(validatedVendeurCount, totalPoints).name;
}

export function getNextVendeurThreshold(
  validatedVendeurCount: number,
  totalPoints?: number
): { target: number; targetPoints: number; nextName: AmbassadorVendeurLevelName } | null {
  const next = getNextVendeurTier(validatedVendeurCount, totalPoints);
  return next ? { target: next.minValidated, targetPoints: next.minPoints, nextName: next.name } : null;
}

export function formatAccountTypeLabel(accountType?: UserAccountType | string): string {
  if (accountType === 'business' || accountType === 'professional') {
    return 'Professionnel';
  }
  if (accountType === 'personal') {
    return 'Personnel';
  }
  return 'Étudiant';
}

export function resolveAmbassadorBadgeLabel(
  entity?: Partial<UserProfile> | AmbassadorProfileDoc | null
): string | null {
  if (!entity) return null;
  const explicit = (entity as UserProfile).ambassadorBadgeLabel;
  if (explicit && explicit !== 'Débutant' && explicit !== 'Starter') {
    return explicit;
  }
  const nivVendeur = entity.niveauVendeur;
  if (nivVendeur && nivVendeur !== 'Débutant') {
    return `Ambassadeur ${nivVendeur}`;
  }
  const nivClient = entity.niveauClient;
  if (nivClient && nivClient !== 'Débutant') {
    return `Ambassadeur ${nivClient}`;
  }
  const nivCreator = entity.niveauCreator;
  if (nivCreator && nivCreator !== 'Starter') {
    return String(nivCreator);
  }
  const asUser = entity as Partial<UserProfile>;
  if (asUser.isAmbassador || (asUser.referralCount || 0) >= 1) {
    return 'Ambassadeur AUDIS';
  }
  return null;
}

export function getClientAmbassadorDiscountPercent(
  userOrValidated?: Partial<UserProfile> | number | string | null
): number {
  if (typeof userOrValidated === 'number') {
    const tier = getClientTierForCount(userOrValidated);
    return Number(tier.discountPercent || 0);
  }
  const levelStr =
    typeof userOrValidated === 'string'
      ? userOrValidated
      : userOrValidated?.niveauClient;
  if (levelStr) {
    const matched = CLIENT_AMBASSADOR_TIERS.find((t) => t.name === levelStr);
    if (matched?.discountPercent) return matched.discountPercent;
  }
  if (typeof userOrValidated === 'object' && userOrValidated?.referralCount) {
    const pts = userOrValidated.totalPoints ?? userOrValidated.reputationPoints;
    const tier = getClientTierForCount(userOrValidated.referralCount, pts);
    return Number(tier.discountPercent || 0);
  }
  return 0;
}

export interface EffectiveServicePricing {
  basePrice: number;
  finalPrice: number;
  vendorDiscountPct: number;
  clientDiscountPct: number;
  appliedDiscountPct: number;
  discountAmount: number;
  discountSource: 'vendor_promo' | 'client_ambassador' | 'none';
}

export function computeEffectiveServicePricing(
  service?: { price?: number; ambassadorDiscountPercent?: number } | null,
  buyerProfile?: Partial<UserProfile> | null,
  isOwner = false
): EffectiveServicePricing {
  const basePrice = Math.max(0, Number(service?.price) || 0);
  const rawVendorPct = Number(service?.ambassadorDiscountPercent || 0);
  const vendorDiscountPct = Number.isFinite(rawVendorPct)
    ? Math.max(0, Math.min(90, Math.round(rawVendorPct)))
    : 0;
  const clientDiscountPct = !isOwner ? getClientAmbassadorDiscountPercent(buyerProfile) : 0;
  const appliedDiscountPct = isOwner
    ? vendorDiscountPct
    : Math.max(vendorDiscountPct, clientDiscountPct);
  const discountAmount =
    appliedDiscountPct > 0 ? +((basePrice * appliedDiscountPct) / 100).toFixed(2) : 0;
  const finalPrice = Math.max(0, +(basePrice - discountAmount).toFixed(2));
  const discountSource: EffectiveServicePricing['discountSource'] =
    appliedDiscountPct <= 0
      ? 'none'
      : vendorDiscountPct > 0 && (isOwner || vendorDiscountPct >= clientDiscountPct)
        ? 'vendor_promo'
        : 'client_ambassador';

  return {
    basePrice,
    finalPrice,
    vendorDiscountPct,
    clientDiscountPct,
    appliedDiscountPct,
    discountAmount,
    discountSource
  };
}

export function buildDisplayInviteLink(
  referralCode: string,
  programmeOrigine: 'client' | 'vendeur' = 'client'
): string {
  const code = (referralCode || 'AUDIS').trim().toUpperCase();
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://audis3.vercel.app';
  const suffix = programmeOrigine === 'vendeur' ? '?p=vendeur' : '';
  return `${origin}/r/${encodeURIComponent(code)}${suffix}`;
}

export function buildShareableInviteUrl(
  referralCode: string,
  programmeOrigine: 'client' | 'vendeur' = 'client'
): string {
  const code = (referralCode || 'AUDIS').trim().toUpperCase();
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://audis3.vercel.app';
  return programmeOrigine === 'vendeur'
    ? `${origin}/r/${encodeURIComponent(code)}?p=vendeur`
    : `${origin}/r/${encodeURIComponent(code)}`;
}

/**
 * Checks if a user profile meets Condition 1: Profil complet (photo + nom + bio)
 */
export function isProfileCompleteForReferral(user?: Partial<UserProfile> | null): boolean {
  if (!user) return false;
  const hasPhoto = Boolean(
    user.photoURL?.trim() ||
    user.photoKey?.trim() ||
    user.profileImageKey?.trim() ||
    user.photoBase64?.trim()
  );
  const hasName = Boolean(user.displayName && user.displayName.trim().length >= 2);
  const hasBio = Boolean(user.bio && user.bio.trim().length >= 5);
  return hasPhoto && hasName && hasBio;
}

export function evaluateAllFourConditions(conditions?: ReferralConditions | null): boolean {
  if (!conditions) return false;
  const cond1 = Boolean(conditions.profilComplet);
  const cond2 = (Number(conditions.videosVues) || 0) >= 3 || (Number(conditions.produitsDecouverts) || 0) >= 5;
  const cond3 = (Number(conditions.personnesSuivies) || 0) >= 3;
  const cond4 = Boolean(conditions.estRevenuLendemain);
  return cond1 && cond2 && cond3 && cond4;
}

export function evaluateSellerFourConditions(conditions?: ReferralConditions | null): boolean {
  if (!conditions) return false;
  const cond1 = Boolean(conditions.profilComplet);
  const cond2 =
    (Number(conditions.produitsPublies) || 0) >= 3 ||
    (Number(conditions.videosPubliees) || 0) >= 1 ||
    (Number(conditions.videosVues) || 0) >= 3 ||
    (Number(conditions.produitsDecouverts) || 0) >= 5;
  const cond3 = (Number(conditions.personnesSuivies) || 0) >= 3 || (Number(conditions.produitsPublies) || 0) >= 3;
  const cond4 = Boolean(conditions.estRevenuLendemain);
  return cond1 && cond2 && cond3 && cond4;
}

/**
 * Ensure user has an ambassadors/{userId} summary doc synced with their unique referral code.
 * Never overwrites an existing referralCode.
 */
export async function ensureAmbassadorInitialized(
  user: UserProfile,
  existingReferralsCount?: { total: number; active: number; validatedClient: number; validatedVendeur: number }
): Promise<AmbassadorProfileDoc | null> {
  if (!user?.uid) return null;
  const uid = user.uid.trim();
  const ambRef = doc(db, 'ambassadors', uid);
  const userRef = doc(db, 'users', uid);

  try {
    const snap = await getDoc(ambRef);
    const code = (user.referralCode || `${(user.displayName || 'AUDIS').replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 6) || 'AUDIS'}${Math.floor(10 + Math.random() * 90)}`).toUpperCase();
    const accountMode = normalizeAccountMode(user.accountType);

    if (!snap.exists()) {
      const totalInvites = existingReferralsCount?.total ?? 0;
      const activeInvites = existingReferralsCount?.active ?? 0;
      const valClient = existingReferralsCount?.validatedClient ?? 0;
      const valVendeur = existingReferralsCount?.validatedVendeur ?? 0;
      const initialPoints = Math.max(0, user.totalPoints || 0);
      const clientTier = getClientTierForCount(valClient, initialPoints);
      const vendeurLvl = getVendeurLevelForCount(valVendeur, initialPoints);

      const newDoc: AmbassadorProfileDoc = {
        userId: uid,
        displayName: user.displayName || 'Membre AUDIS',
        photoURL: user.photoURL || user.photoKey || user.profileImageKey || '',
        referralCode: code,
        accountType: accountMode,
        invitesTotales: totalInvites,
        invitesActives: activeInvites,
        invitesValideesClient: valClient,
        invitesValideesVendeur: valVendeur,
        totalPoints: initialPoints,
        niveauClient: clientTier.name,
        niveauVendeur: vendeurLvl,
        niveauCreator: (user.niveauCreator as any) || 'Starter',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      };

      await setDoc(ambRef, cleanFirestoreData(newDoc));

      if (!user.referralCode || !user.niveauClient) {
        await updateDoc(userRef, cleanFirestoreData({
          referralCode: code,
          totalPoints: initialPoints,
          niveauClient: clientTier.name,
          niveauVendeur: vendeurLvl,
          niveauCreator: newDoc.niveauCreator
        })).catch(() => {});
      }

      return newDoc;
    }

    const existing = snap.data() as AmbassadorProfileDoc;
    const desiredAvatar = user.photoURL || user.photoKey || user.profileImageKey || existing.photoURL || '';
    const desiredName = user.displayName || existing.displayName || 'Membre AUDIS';
    const patch: Record<string, any> = {};

    if (existing.displayName !== desiredName) patch.displayName = desiredName;
    if (existing.photoURL !== desiredAvatar) patch.photoURL = desiredAvatar;
    if (existing.accountType !== accountMode) patch.accountType = accountMode;
    if (user.referralCode && existing.referralCode !== user.referralCode) {
      patch.referralCode = user.referralCode;
    }

    if (existingReferralsCount) {
      const currentPts = Math.max(0, existing.totalPoints ?? user.totalPoints ?? 0);
      const nextClientTier = getClientTierForCount(existingReferralsCount.validatedClient, currentPts);
      const nextVendeurLvl = getVendeurLevelForCount(existingReferralsCount.validatedVendeur, currentPts);
      if (existing.invitesTotales !== existingReferralsCount.total) {
        patch.invitesTotales = existingReferralsCount.total;
      }
      if (existing.invitesActives !== existingReferralsCount.active) {
        patch.invitesActives = existingReferralsCount.active;
      }
      if (existing.invitesValideesClient !== existingReferralsCount.validatedClient) {
        patch.invitesValideesClient = existingReferralsCount.validatedClient;
      }
      if (existing.invitesValideesVendeur !== existingReferralsCount.validatedVendeur) {
        patch.invitesValideesVendeur = existingReferralsCount.validatedVendeur;
      }
      if (existing.niveauClient !== nextClientTier.name) {
        patch.niveauClient = nextClientTier.name;
      }
      if (existing.niveauVendeur !== nextVendeurLvl) {
        patch.niveauVendeur = nextVendeurLvl;
      }
    }

    if (Object.keys(patch).length > 0) {
      patch.updatedAt = serverTimestamp();
      await updateDoc(ambRef, cleanFirestoreData(patch)).catch(() => {});
    }

    return { ...existing, ...patch };
  } catch (err) {
    console.warn('ensureAmbassadorInitialized warning:', err);
    return null;
  }
}

/**
 * Enrich referral rows with the referred account's real name & photo from Firestore users collection.
 */
export async function hydrateReferralsWithUserProfiles(
  referrals: ReferralItem[]
): Promise<ReferralItem[]> {
  if (!referrals.length) return referrals;
  const enriched = await Promise.all(
    referrals.map(async (item) => {
      if (!item.filleulId) return item;
      try {
        const uSnap = await getDoc(doc(db, 'users', item.filleulId));
        if (!uSnap.exists()) return item;
        const uData = uSnap.data() as UserProfile;
        const realPhoto = uData.profileImageKey || uData.photoKey || uData.photoURL || uData.photoBase64 || item.filleulPhoto || '';
        const realName = uData.displayName || item.filleulName || 'Membre AUDIS';
        return {
          ...item,
          filleulName: realName,
          filleulPhoto: realPhoto
        };
      } catch {
        return item;
      }
    })
  );
  return enriched;
}

/**
 * Toggle Personal <-> Professional mode (TikTok-style switcher without locking any program).
 */
export async function toggleUserAccountMode(
  userId: string,
  targetMode: 'personal' | 'professional'
): Promise<'personal' | 'professional'> {
  if (!userId) return targetMode;
  const userRef = doc(db, 'users', userId);
  const ambRef = doc(db, 'ambassadors', userId);

  try {
    await updateDoc(userRef, {
      accountType: targetMode
    });
    const ambSnap = await getDoc(ambRef);
    if (ambSnap.exists()) {
      await updateDoc(ambRef, {
        accountType: targetMode,
        updatedAt: serverTimestamp()
      }).catch(() => {});
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${userId}`);
    throw err;
  }
  return targetMode;
}

/**
 * Live listener on ambassadors/{userId}
 */
export function subscribeToAmbassadorProfile(
  userId: string,
  callback: (ambassador: AmbassadorProfileDoc | null) => void
): () => void {
  if (!userId) {
    callback(null);
    return () => {};
  }
  const ref = doc(db, 'ambassadors', userId);
  return onSnapshot(
    ref,
    (snap) => {
      if (snap.exists()) {
        callback(snap.data() as AmbassadorProfileDoc);
      } else {
        callback(null);
      }
    },
    (err) => {
      handleFirestoreError(err, OperationType.GET, `ambassadors/${userId}`);
    }
  );
}

/**
 * Live listener on top 50 Client Ambassadors sorted by invitesValideesClient desc
 * Excludes accounts with 0 invites so empty states render honestly.
 */
export function subscribeToClientLeaderboardTop50(
  callback: (leaders: AmbassadorProfileDoc[]) => void
): () => void {
  const q = query(
    collection(db, 'ambassadors'),
    orderBy('invitesValideesClient', 'desc'),
    limit(50)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items: AmbassadorProfileDoc[] = [];
      snap.forEach((d) => {
        const entry = { ...(d.data() as AmbassadorProfileDoc), userId: d.id };
        if ((entry.invitesValideesClient || 0) > 0 || (entry.invitesTotales || 0) > 0) {
          items.push(entry);
        }
      });
      items.sort((a, b) => {
        const diffVal = (b.invitesValideesClient || 0) - (a.invitesValideesClient || 0);
        if (diffVal !== 0) return diffVal;
        return (b.totalPoints || 0) - (a.totalPoints || 0);
      });
      callback(items);
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, 'ambassadors');
    }
  );
}

/**
 * Live listener on top 50 Seller Ambassadors sorted by invitesValideesVendeur desc
 */
export function subscribeToVendeurLeaderboardTop50(
  callback: (leaders: AmbassadorProfileDoc[]) => void
): () => void {
  const q = query(
    collection(db, 'ambassadors'),
    orderBy('invitesValideesVendeur', 'desc'),
    limit(50)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items: AmbassadorProfileDoc[] = [];
      snap.forEach((d) => {
        const entry = { ...(d.data() as AmbassadorProfileDoc), userId: d.id };
        if ((entry.invitesValideesVendeur || 0) > 0) {
          items.push(entry);
        }
      });
      items.sort((a, b) => {
        const diffVal = (b.invitesValideesVendeur || 0) - (a.invitesValideesVendeur || 0);
        if (diffVal !== 0) return diffVal;
        return (b.totalPoints || 0) - (a.totalPoints || 0);
      });
      callback(items);
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, 'ambassadors');
    }
  );
}

/**
 * Live listener on user's earned ambassador/creator boosts
 */
export function subscribeToUserEarnedBoosts(
  userId: string,
  callback: (boosts: EarnedBoostDoc[]) => void
): () => void {
  if (!userId) {
    callback([]);
    return () => {};
  }
  const q = query(
    collection(db, 'boosts'),
    where('userId', '==', userId),
    limit(40)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: EarnedBoostDoc[] = [];
      snap.forEach((d) => {
        list.push({ ...(d.data() as EarnedBoostDoc), id: d.id });
      });
      list.sort((a, b) => {
        const aTime = a.createdAt?.seconds ? a.createdAt.seconds * 1000 : new Date(a.expiresAt || 0).getTime();
        const bTime = b.createdAt?.seconds ? b.createdAt.seconds * 1000 : new Date(b.expiresAt || 0).getTime();
        return bTime - aTime;
      });
      callback(list);
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, 'boosts');
    }
  );
}

export async function fetchUserServicesForBoost(userId: string): Promise<ServiceItem[]> {
  if (!userId) return [];
  try {
    const q = query(
      collection(db, 'services'),
      where('ownerId', '==', userId),
      limit(30)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ ...(d.data() as ServiceItem), id: d.id }));
  } catch (err) {
    console.warn('fetchUserServicesForBoost warning:', err);
    return [];
  }
}

export async function setProductAmbassadorDiscount(params: {
  serviceId: string;
  ownerId: string;
  discountPercent: number;
}): Promise<number> {
  const { serviceId, ownerId, discountPercent } = params;
  if (!serviceId || !ownerId) {
    throw new Error('Produit ou vendeur manquant.');
  }
  const safePct = Math.max(0, Math.min(90, Math.round(Number(discountPercent) || 0)));
  const ref = doc(db, 'services', serviceId);
  await updateDoc(ref, {
    ambassadorDiscountPercent: safePct,
    ambassadorDiscountUpdatedAt: serverTimestamp()
  });
  return safePct;
}

export async function fetchSellerDiscountedServices(maxItems = 12): Promise<ServiceItem[]> {
  try {
    const q = query(collection(db, 'services'), limit(80));
    const snap = await getDocs(q);
    const items = snap.docs
      .map((d) => ({ ...(d.data() as ServiceItem), id: d.id }))
      .filter(
        (s) =>
          s.status !== 'termine' &&
          s.status !== 'en_pause' &&
          Boolean(s.title) &&
          Number(s.ambassadorDiscountPercent || 0) > 0 &&
          (typeof s.stock !== 'number' || s.stock > 0)
      );
    items.sort((a, b) => {
      const diffPct = Number(b.ambassadorDiscountPercent || 0) - Number(a.ambassadorDiscountPercent || 0);
      if (diffPct !== 0) return diffPct;
      return Number(Boolean(b.isBoosted)) - Number(Boolean(a.isBoosted));
    });
    return items.slice(0, maxItems);
  } catch (err) {
    console.warn('fetchSellerDiscountedServices warning:', err);
    return [];
  }
}

export async function fetchRealProductsForAmbassadorRewards(maxItems = 12): Promise<ServiceItem[]> {
  return fetchSellerDiscountedServices(maxItems);
}

export async function applyEarnedBoostToService(params: {
  boostId: string;
  userId: string;
  serviceId: string;
  serviceTitle: string;
  durationDays: number;
}): Promise<string> {
  const days = Math.max(1, Number(params.durationDays) || 3);
  const expiresAtIso = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();

  await updateDoc(doc(db, 'services', params.serviceId), {
    isBoosted: true,
    boostIsActive: true,
    boostStartDate: new Date().toISOString(),
    boostEndDate: expiresAtIso,
    boostUntil: expiresAtIso,
    boostDays: days,
    boostType: 'ambassadeur'
  });

  await updateDoc(doc(db, 'boosts', params.boostId), {
    appliedServiceId: params.serviceId,
    appliedServiceTitle: params.serviceTitle,
    appliedAt: serverTimestamp(),
    expiresAt: expiresAtIso,
    active: true
  });

  return expiresAtIso;
}

export async function boostCreatorVideoWithPerk(params: {
  userId: string;
  mediaId: string;
  mediaTitle: string;
  durationDays: number;
  tierId: string;
  tierName: string;
}): Promise<{ ok: boolean; message: string }> {
  if (!params.userId || !params.mediaId) {
    return { ok: false, message: 'Vidéo ou utilisateur introuvable.' };
  }
  const boostDocId = `creator_${params.userId}_${params.tierId}`;
  const boostRef = doc(db, 'boosts', boostDocId);
  try {
    const existing = await getDoc(boostRef);
    if (existing.exists()) {
      const data = existing.data() as EarnedBoostDoc;
      if (data.appliedServiceId) {
        return { ok: false, message: `Boost du statut ${params.tierName} déjà utilisé sur "${data.appliedServiceTitle || 'une vidéo'}".` };
      }
    }
    const res = await boostMedia({
      userId: params.userId,
      mediaId: params.mediaId,
      mode: 'single',
      days: params.durationDays
    });
    if (!res.ok) {
      return { ok: false, message: res.message || 'Impossible de booster cette vidéo pour le moment.' };
    }
    const expiresAtIso = new Date(Date.now() + params.durationDays * 24 * 60 * 60 * 1000).toISOString();
    await setDoc(boostRef, {
      userId: params.userId,
      source: `creator_${params.tierId}`,
      label: `Boost Vidéo ${params.tierName} (${params.durationDays}j)`,
      durationDays: params.durationDays,
      appliedServiceId: params.mediaId,
      appliedServiceTitle: params.mediaTitle,
      expiresAt: expiresAtIso,
      active: true,
      appliedAt: serverTimestamp(),
      createdAt: serverTimestamp()
    });
    return { ok: true, message: `Vidéo "${params.mediaTitle}" boostée pendant ${params.durationDays} jours !` };
  } catch (err: any) {
    return { ok: false, message: err?.message || 'Erreur lors de la mise en avant vidéo.' };
  }
}

/**
 * Tracks activity for an invited user (filleul) and checks all 4 anti-fake conditions:
 * 1) profilComplet (photo + nom + bio)
 * 2) videosVues >= 3 || produitsDecouverts >= 5
 * 3) personnesSuivies >= 3
 * 4) estRevenuLendemain (new calendar day after signup)
 * Runs atomically via runTransaction so a parrain can NEVER earn twice for the same filleul.
 */
const VALIDATED_CACHE_PREFIX = 'audis_ref_validated_';
const VIEWED_VIDEOS_PREFIX = 'audis_ref_vid_';
const VIEWED_PRODS_PREFIX = 'audis_ref_prod_';

function getCalendarDayKey(dateInput?: any): string {
  try {
    let ms = Date.now();
    if (typeof dateInput === 'number') ms = dateInput;
    else if (typeof dateInput === 'string') ms = new Date(dateInput).getTime();
    else if (dateInput?.toMillis) ms = dateInput.toMillis();
    else if (dateInput?.seconds) ms = dateInput.seconds * 1000;
    const d = new Date(ms);
    if (isNaN(d.getTime())) return '';
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  } catch {
    return '';
  }
}

export type AmbassadorActivityEvent =
  | 'app_open'
  | 'video_view'
  | 'product_view'
  | 'follow'
  | 'profile_update'
  | 'publish';

export async function trackFilleulAmbassadorActivity(
  filleulId: string,
  event: AmbassadorActivityEvent,
  targetId?: string,
  knownUserProfile?: UserProfile | null
): Promise<boolean> {
  if (!filleulId || typeof filleulId !== 'string') return false;
  const safeFilleulId = filleulId.trim();

  // Fast skip if already validated in local cache
  try {
    if (localStorage.getItem(`${VALIDATED_CACHE_PREFIX}${safeFilleulId}`) === '1') {
      return false;
    }
  } catch {}

  // Deduplicate video / product targetIds per user in localStorage to prevent refresh farming
  let isNewVideo = false;
  let isNewProduct = false;
  if (event === 'video_view' && targetId) {
    try {
      const key = `${VIEWED_VIDEOS_PREFIX}${safeFilleulId}`;
      const existing: string[] = JSON.parse(localStorage.getItem(key) || '[]');
      if (existing.includes(targetId)) return false;
      isNewVideo = true;
      localStorage.setItem(key, JSON.stringify([...existing.slice(-29), targetId]));
    } catch {
      isNewVideo = true;
    }
  } else if (event === 'product_view' && targetId) {
    try {
      const key = `${VIEWED_PRODS_PREFIX}${safeFilleulId}`;
      const existing: string[] = JSON.parse(localStorage.getItem(key) || '[]');
      if (existing.includes(targetId)) return false;
      isNewProduct = true;
      localStorage.setItem(key, JSON.stringify([...existing.slice(-29), targetId]));
    } catch {
      isNewProduct = true;
    }
  }

  try {
    const userDocSnap = knownUserProfile
      ? null
      : await getDoc(doc(db, 'users', safeFilleulId));
    const filleul = knownUserProfile || (userDocSnap?.exists() ? (userDocSnap.data() as UserProfile) : null);

    if (!filleul?.parrainId) {
      return false;
    }

    const safeParrainId = filleul.parrainId.trim();
    if (!safeParrainId || safeParrainId === safeFilleulId) return false;

    // Fetch real published products count when activity is publish or app_open so sellers validate accurately
    let realProductsCount = 0;
    try {
      const servSnap = await getDocs(
        query(collection(db, 'services'), where('ownerId', '==', safeFilleulId), limit(10))
      );
      realProductsCount = servSnap.size;
    } catch {}

    const refDocId = `${safeParrainId}_${safeFilleulId}`;
    const refDocRef = doc(db, 'referrals', refDocId);
    const parrainUserRef = doc(db, 'users', safeParrainId);
    const parrainAmbRef = doc(db, 'ambassadors', safeParrainId);

    const validatedNow = await runTransaction(db, async (tx) => {
      const refSnap = await tx.get(refDocRef);
      if (!refSnap.exists()) return false;

      const refData = refSnap.data() as ReferralItem;
      if (refData.statut === 'valide' || refData.status === 'validated') {
        try {
          localStorage.setItem(`${VALIDATED_CACHE_PREFIX}${safeFilleulId}`, '1');
        } catch {}
        return false;
      }

      const prevCond: ReferralConditions = {
        profilComplet: Boolean(refData.conditions?.profilComplet),
        videosVues: Number(refData.conditions?.videosVues) || 0,
        produitsDecouverts: Number(refData.conditions?.produitsDecouverts) || 0,
        personnesSuivies: Number(refData.conditions?.personnesSuivies) || 0,
        estRevenuLendemain: Boolean(refData.conditions?.estRevenuLendemain),
        produitsPublies: Number(refData.conditions?.produitsPublies) || 0,
        videosPubliees: Number(refData.conditions?.videosPubliees) || 0,
        watchedVideoIds: Array.isArray(refData.conditions?.watchedVideoIds) ? refData.conditions!.watchedVideoIds : [],
        viewedProductIds: Array.isArray(refData.conditions?.viewedProductIds) ? refData.conditions!.viewedProductIds : []
      };

      const nextWatched = [...(prevCond.watchedVideoIds || [])];
      if (isNewVideo && targetId && !nextWatched.includes(targetId)) {
        nextWatched.push(targetId);
      }
      const nextProducts = [...(prevCond.viewedProductIds || [])];
      if (isNewProduct && targetId && !nextProducts.includes(targetId)) {
        nextProducts.push(targetId);
      }

      const signupDay = getCalendarDayKey(refData.dateInscription || refData.createdAt || filleul.referredAt || filleul.createdAt);
      const todayDay = getCalendarDayKey(Date.now());
      const isNextDay = Boolean(signupDay && todayDay && signupDay !== todayDay);
      const isPublishEvent = event === 'publish';
      const isVideoPublish = isPublishEvent && targetId === 'video';

      const updatedConditions: ReferralConditions = {
        profilComplet: isProfileCompleteForReferral(filleul),
        videosVues: Math.max(prevCond.videosVues + (isNewVideo ? 1 : 0), nextWatched.length),
        produitsDecouverts: Math.max(prevCond.produitsDecouverts + (isNewProduct ? 1 : 0), nextProducts.length),
        personnesSuivies: Math.max(prevCond.personnesSuivies, Array.isArray(filleul.following) ? filleul.following.length : 0),
        estRevenuLendemain: prevCond.estRevenuLendemain || isNextDay,
        produitsPublies: Math.max(prevCond.produitsPublies || 0, realProductsCount, isPublishEvent && !isVideoPublish ? 1 : 0),
        videosPubliees: Math.max(prevCond.videosPubliees || 0, isVideoPublish ? (prevCond.videosPubliees || 0) + 1 : 0),
        watchedVideoIds: nextWatched.slice(-20),
        viewedProductIds: nextProducts.slice(-20)
      };

      const isVendeurOrigin = refData.programmeOrigine === 'vendeur';
      const hasAnyProgress =
        updatedConditions.profilComplet ||
        updatedConditions.videosVues > 0 ||
        updatedConditions.produitsDecouverts > 0 ||
        updatedConditions.personnesSuivies > 0 ||
        (updatedConditions.produitsPublies || 0) > 0 ||
        (updatedConditions.videosPubliees || 0) > 0 ||
        updatedConditions.estRevenuLendemain;

      const allMet = isVendeurOrigin
        ? evaluateSellerFourConditions(updatedConditions)
        : evaluateAllFourConditions(updatedConditions);

      // Read parrain docs inside transaction BEFORE writing (Firestore transaction rule!)
      const parrainUserSnap = await tx.get(parrainUserRef);
      const parrainAmbSnap = await tx.get(parrainAmbRef);

      if (!allMet) {
        const nextStatut = hasAnyProgress ? 'actif' : 'inscrit';
        const becameActive = refData.statut !== 'actif' && nextStatut === 'actif';

        tx.update(refDocRef, {
          conditions: updatedConditions,
          statut: nextStatut,
          updatedAt: serverTimestamp()
        });

        if (becameActive && parrainAmbSnap.exists()) {
          const amb = parrainAmbSnap.data() as AmbassadorProfileDoc;
          tx.update(parrainAmbRef, {
            invitesActives: (amb.invitesActives || 0) + 1,
            updatedAt: serverTimestamp()
          });
        }
        return false;
      }

      // ALL 4 CONDITIONS MET -> Validate referral atomically!
      tx.update(refDocRef, {
        conditions: updatedConditions,
        statut: 'valide',
        status: 'validated',
        validatedAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });

      const parrainData = parrainUserSnap.exists() ? (parrainUserSnap.data() as UserProfile) : null;
      const ambData = parrainAmbSnap.exists() ? (parrainAmbSnap.data() as AmbassadorProfileDoc) : null;

      const prevClientValidated = ambData?.invitesValideesClient ?? (parrainData?.referralCount || 0);
      const prevVendeurValidated = ambData?.invitesValideesVendeur ?? 0;

      const newClientValidated = isVendeurOrigin ? prevClientValidated : prevClientValidated + 1;
      const newVendeurValidated = isVendeurOrigin ? prevVendeurValidated + 1 : prevVendeurValidated;

      const prevPoints = Math.max(ambData?.totalPoints || 0, parrainData?.totalPoints || 0, parrainData?.reputationPoints || 0);
      // Award points: +50 per validated client / +60 per validated seller + tier milestone bonus when crossing tier
      const perReferralPoints = isVendeurOrigin ? 60 : 50;
      const pointsWithReferral = prevPoints + perReferralPoints;

      const prevClientTier = getClientTierForCount(prevClientValidated, prevPoints);
      const newClientTier = getClientTierForCount(newClientValidated, pointsWithReferral);
      const prevVendeurTier = getVendeurTierForCount(prevVendeurValidated, prevPoints);
      const newVendeurTier = getVendeurTierForCount(newVendeurValidated, pointsWithReferral);

      const milestoneBonus = !isVendeurOrigin
        ? (newClientTier.level > prevClientTier.level ? newClientTier.pointsOnReach : 0)
        : (newVendeurTier.level > prevVendeurTier.level ? newVendeurTier.pointsOnReach : 0);

      const nextPoints = pointsWithReferral + milestoneBonus;

      // Boost earned when Client tier or Seller tier milestone is reached
      const nowMs = Date.now();
      let earnedBoostDays = 0;
      let boostSource = `ambassadeur_${newClientTier.id}`;
      let boostLabel = `Boost Profil Ambassadeur ${newClientTier.name}`;

      if (!isVendeurOrigin && newClientTier.level > prevClientTier.level && newClientTier.boostDays) {
        earnedBoostDays = newClientTier.boostDays;
        boostSource = `ambassadeur_${newClientTier.id}`;
        boostLabel = `Mise en avant Profil (${newClientTier.name})`;
      } else if (isVendeurOrigin && newVendeurTier.level > prevVendeurTier.level && newVendeurTier.boostDays) {
        earnedBoostDays = newVendeurTier.boostDays;
        boostSource = `vendeur_${newVendeurTier.id}`;
        boostLabel = `Boost Boutique ${newVendeurTier.name} (${earnedBoostDays}j)`;
      } else if (newClientValidated > 0 && !isVendeurOrigin && newClientValidated % 10 === 0) {
        earnedBoostDays = 5;
        boostSource = 'ambassadeur_palier_10';
        boostLabel = 'Boost Profil Bonus (10 invités)';
      }

      const boostUntilIso =
        earnedBoostDays > 0
          ? new Date(nowMs + earnedBoostDays * 24 * 60 * 60 * 1000).toISOString()
          : undefined;

      const wasActiveBefore = refData.statut === 'actif';
      const nextActives = wasActiveBefore
        ? Math.max(0, (ambData?.invitesActives || 1) - 1)
        : (ambData?.invitesActives || 0);

      if (parrainAmbSnap.exists()) {
        tx.update(parrainAmbRef, cleanFirestoreData({
          invitesActives: nextActives,
          invitesValideesClient: newClientValidated,
          invitesValideesVendeur: newVendeurValidated,
          totalPoints: nextPoints,
          niveauClient: newClientTier.name,
          niveauVendeur: newVendeurTier.name,
          ...(boostUntilIso ? { boostUntil: boostUntilIso } : {}),
          updatedAt: serverTimestamp()
        }));
      } else if (parrainData) {
        const fallbackCode = (parrainData.referralCode || safeParrainId.slice(0, 6)).toUpperCase();
        tx.set(parrainAmbRef, cleanFirestoreData({
          userId: safeParrainId,
          displayName: parrainData.displayName || 'Ambassadeur AUDIS',
          photoURL: parrainData.photoURL || parrainData.photoKey || '',
          referralCode: fallbackCode,
          accountType: normalizeAccountMode(parrainData.accountType),
          invitesTotales: Math.max(1, newClientValidated + newVendeurValidated),
          invitesActives: 0,
          invitesValideesClient: newClientValidated,
          invitesValideesVendeur: newVendeurValidated,
          totalPoints: nextPoints,
          niveauClient: newClientTier.name,
          niveauVendeur: newVendeurTier.name,
          niveauCreator: parrainData.niveauCreator || 'Starter',
          ...(boostUntilIso ? { boostUntil: boostUntilIso } : {}),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        }));
      }

      if (parrainUserSnap.exists()) {
        const totalValidatedAll = newClientValidated + newVendeurValidated;
        const badgeLabel = isVendeurOrigin
          ? `Ambassadeur ${newVendeurTier.name}`
          : `Ambassadeur ${newClientTier.name}`;
        tx.update(parrainUserRef, cleanFirestoreData({
          referralCount: totalValidatedAll,
          totalPoints: nextPoints,
          reputationPoints: nextPoints,
          isAmbassador: Boolean(parrainData?.isAmbassador || totalValidatedAll >= 1),
          ambassadorBadgeLabel: badgeLabel,
          niveauClient: newClientTier.name,
          niveauVendeur: newVendeurTier.name,
          ...(boostUntilIso ? { boostUntil: boostUntilIso } : {})
        }));
      }

      if (earnedBoostDays > 0 && boostUntilIso) {
        const boostDocRef = doc(db, 'boosts', `amb_${safeParrainId}_${nowMs}`);
        tx.set(boostDocRef, {
          userId: safeParrainId,
          source: boostSource,
          label: boostLabel,
          durationDays: earnedBoostDays,
          expiresAt: boostUntilIso,
          active: true,
          createdAt: serverTimestamp()
        });
      }

      return true;
    });

    if (validatedNow) {
      try {
        localStorage.setItem(`${VALIDATED_CACHE_PREFIX}${safeFilleulId}`, '1');
      } catch {}

      try {
        const parrainSnap = await getDoc(doc(db, 'users', safeParrainId));
        if (parrainSnap.exists()) {
          const pData = parrainSnap.data() as UserProfile;
          const badge = pData.ambassadorBadgeLabel;
          if (badge) {
            notifyFollowersOnBadgeEarned({
              userId: safeParrainId,
              userName: pData.displayName || 'Membre AUDIS',
              userPhoto: pData.photoURL || pData.photoBase64,
              badgeName: badge
            }).catch(() => {});
          }
        }
      } catch {}
    }

    return validatedNow;
  } catch (err) {
    console.warn('trackFilleulAmbassadorActivity note:', err);
    return false;
  }
}

/**
 * Native Android / Web Share helper with clean clipboard fallback.
 */
export async function shareInviteLinkNative(params: {
  title: string;
  text: string;
  url: string;
}): Promise<'shared' | 'copied' | 'failed'> {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      await navigator.share({
        title: params.title,
        text: params.text,
        url: params.url
      });
      return 'shared';
    }
  } catch (err: any) {
    // User cancelled native share sheet -> do not treat as error
    if (err?.name === 'AbortError') return 'shared';
  }

  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      await navigator.clipboard.writeText(`${params.text}\n${params.url}`);
      return 'copied';
    }
  } catch {}

  return 'failed';
}

export const WHATSAPP_INVITE_TEMPLATES = [
  {
    id: 'decouverte',
    title: 'Message 1 — Découverte entre amis',
    buildText: (link: string, code: string) =>
      `Salut ! Je suis sur AUDIS, une super appli pour découvrir des vidéos, des boutiques locales et des services fiables près de chez nous. Rejoins la communauté avec mon lien : ${link} (code : ${code}).`
  },
  {
    id: 'campus',
    title: 'Message 2 — Campus & entraide',
    buildText: (link: string, code: string) =>
      `Hey ! Si tu cherches de bons plans sur le campus ou si tu veux suivre des créateurs et vendeurs locaux, viens sur AUDIS. Inscris-toi via mon invitation : ${link} (code : ${code}).`
  },
  {
    id: 'curiosite',
    title: 'Message 3 — Court & direct',
    buildText: (link: string, code: string) =>
      `Tu connais AUDIS ? Je viens de t'envoyer mon lien d'invitation pour qu'on se retrouve dessus : ${link} (Mon code : ${code}).`
  }
];

export const WHATSAPP_SELLER_TEMPLATES = [
  {
    id: 'boutique_live',
    title: 'Message 1 — Boutique & Live Shopping',
    buildText: (link: string, code: string) =>
      `Salut ! Tu vends des produits ou services ? Crée ta boutique gratuitement sur AUDIS : tu peux publier ton catalogue, présenter tes articles en vidéo et vendre en direct devant des clients locaux. Rejoins avec mon lien Ambassadeur Vendeur : ${link} (Code : ${code}).`
  },
  {
    id: 'visibilite_locale',
    title: 'Message 2 — Visibilité & Confiance',
    buildText: (link: string, code: string) =>
      `Bonjour ! Sur AUDIS, les vendeurs gagnent rapidement en visibilité grâce aux Réels produits et aux avis clients vérifiés. Passe en Compte Professionnel avec mon lien Vendeur : ${link} (Code : ${code}).`
  },
  {
    id: 'direct_commercant',
    title: 'Message 3 — Invitation directe commerçant',
    buildText: (link: string, code: string) =>
      `Hey ! Ouvre ta vitrine en ligne sur AUDIS en quelques minutes avec mon invitation Vendeur : ${link} (Code : ${code}). On t'attend dans la communauté !`
  }
];

/* ============================================================================
   PROGRAMME 3 : CREATOR STARS (VIOLET)
   ============================================================================ */

export interface CreatorTierDefinition {
  id: string;
  level: number;
  name: AmbassadorCreatorLevelName;
  minScore: number;
  boostDays?: number;
  badgeColor: string;
  rewards: string[];
}

export const CREATOR_STAR_SCORE_WEIGHTS = {
  video: 15,
  view: 1,
  like: 4,
  comment: 5,
  share: 6,
  live: 40
} as const;

export const CREATOR_STAR_TIERS: CreatorTierDefinition[] = [
  {
    id: 'creator_starter',
    level: 0,
    name: 'Starter',
    minScore: 0,
    badgeColor: 'text-zinc-300 bg-zinc-900 border-zinc-700',
    rewards: [
      'Accès officiel au programme Creator Stars',
      'Suivi réel des vues, j\'aime, commentaires et lives'
    ]
  },
  {
    id: 'creator_rising',
    level: 1,
    name: 'Rising Star',
    minScore: 600,
    badgeColor: 'text-amber-200 bg-amber-500/10 border-amber-400/35',
    rewards: [
      'Badge Rising Star affiché sur votre profil et commentaires',
      'Mise en avant dans Découverte Réels'
    ]
  },
  {
    id: 'creator_star',
    level: 2,
    name: 'Star',
    minScore: 1800,
    boostDays: 3,
    badgeColor: 'text-amber-300 bg-amber-500/15 border-amber-400/50',
    rewards: [
      'Badge Star doré sur vos vidéos et commentaires',
      '1 Boost réel appliqué directement sur votre vidéo (3 jours)',
      'Bonus points défis hebdomadaires'
    ]
  },
  {
    id: 'creator_superstar',
    level: 3,
    name: 'Super Star',
    minScore: 5000,
    boostDays: 7,
    badgeColor: 'text-black bg-amber-400/90 border-amber-300',
    rewards: [
      'Badge Super Star doré sur tout votre compte',
      'Boost réel de votre vidéo dans le Top Réels pendant 7 jours',
      'Accès prioritaire campagnes créateurs'
    ]
  },
  {
    id: 'creator_icon',
    level: 4,
    name: 'AUDIS Icon',
    minScore: 12000,
    boostDays: 14,
    badgeColor: 'text-black bg-gradient-to-r from-amber-300 via-amber-400 to-yellow-300 border-amber-200',
    rewards: [
      'Badge Icône AUDIS prestigieux',
      'Sommet du classement hebdomadaire Creator Stars',
      'Boost réel vidéo 14 jours + événements créateurs'
    ]
  }
];

export const WEEKLY_CREATOR_CHALLENGES: CreatorChallengeDefinition[] = [
  {
    id: 'chal_videos_5',
    title: 'Créateur régulier',
    description: 'Publier au moins 5 vidéos ou réels sur AUDIS',
    metric: 'videosPubliees',
    targetCount: 5,
    rewardPoints: 80
  },
  {
    id: 'chal_views_500',
    title: 'Audience en hausse',
    description: 'Cumuler 500 vues sur vos vidéos publiées',
    metric: 'totalViews',
    targetCount: 500,
    rewardPoints: 120
  },
  {
    id: 'chal_likes_100',
    title: 'Coup de cœur communauté',
    description: 'Recevoir 100 mentions J\'aime sur vos vidéos',
    metric: 'totalLikes',
    targetCount: 100,
    rewardPoints: 100
  },
  {
    id: 'chal_live_3',
    title: 'Présentateur Live AUDIS',
    description: 'Lancer au moins 3 sessions Live sur AUDIS',
    metric: 'livesCount',
    targetCount: 3,
    rewardPoints: 150
  }
];

export function getCreatorTierForScore(score: number): CreatorTierDefinition {
  let matched = CREATOR_STAR_TIERS[0];
  for (const tier of CREATOR_STAR_TIERS) {
    if (score >= tier.minScore) {
      matched = tier;
    }
  }
  return matched;
}

export function getNextCreatorTier(score: number): CreatorTierDefinition | null {
  for (const tier of CREATOR_STAR_TIERS) {
    if (score < tier.minScore) {
      return tier;
    }
  }
  return null;
}

/**
 * ISO Week Key formatted as e.g. "2026-W47"
 */
export function getCurrentWeekKey(dateInput: Date = new Date()): string {
  const date = new Date(Date.UTC(dateInput.getFullYear(), dateInput.getMonth(), dateInput.getDate()));
  const dayNum = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((date.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
  return `${date.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function formatWeekLabel(weekKey: string): string {
  const match = /^(\d{4})-W(\d{2})$/.exec(weekKey || '');
  if (!match) return weekKey;
  return `Semaine ${Number(match[2])} • ${match[1]}`;
}

export async function syncUserCreatorStats(user: UserProfile): Promise<{
  stats: CreatorStatsDoc;
  videos: WorkerMyMediaItem[];
}> {
  const uid = user.uid;
  const weekKey = getCurrentWeekKey();
  const displayName = user.displayName || user.businessName || 'Créateur AUDIS';
  const photoURL = user.photoURL || user.photoKey || user.profileImageKey || '';

  // 1. Fetch real creator videos from Worker Brain (feed-video + reel)
  const [feedVideos, reelVideos] = await Promise.all([
    getMyMedia(uid, 'feed-video').catch(() => [] as WorkerMyMediaItem[]),
    getMyMedia(uid, 'reel').catch(() => [] as WorkerMyMediaItem[])
  ]);

  const mediaMap = new Map<string, WorkerMyMediaItem>();
  [...feedVideos, ...reelVideos].forEach((m) => {
    const key = m.mediaId || m.id || m.r2Key;
    if (key && m.status !== 'rejected' && m.status !== 'banned') {
      mediaMap.set(key, m);
    }
  });
  const videos = Array.from(mediaMap.values()).sort((a, b) => (b.viewCount || 0) - (a.viewCount || 0));

  let totalViews = 0;
  let totalLikes = 0;
  let totalComments = 0;
  let totalShares = 0;
  for (const v of videos) {
    totalViews += Number(v.viewCount) || 0;
    totalLikes += Number(v.likeCount) || 0;
    totalComments += Number(v.commentCount) || 0;
    totalShares += Number(v.shareCount) || 0;
  }

  // 2. Fetch real Live sessions count from Firestore lives collection
  let livesCount = 0;
  try {
    const [byVendeur, bySeller] = await Promise.all([
      getDocs(query(collection(db, 'lives'), where('vendeurId', '==', uid), limit(50))).catch(() => null),
      getDocs(query(collection(db, 'lives'), where('sellerId', '==', uid), limit(50))).catch(() => null)
    ]);
    const liveIds = new Set<string>();
    byVendeur?.forEach((d) => liveIds.add(d.id));
    bySeller?.forEach((d) => liveIds.add(d.id));
    livesCount = liveIds.size;
  } catch {}

  // 3. Preserve already claimed challenge rewards for this creator
  const statsRef = doc(db, 'creatorStats', uid);
  let claimedChallengeIds: string[] = [];
  let claimedChallengePoints = 0;
  let storedWeekKey = weekKey;
  try {
    const existingSnap = await getDoc(statsRef);
    if (existingSnap.exists()) {
      const existingData = existingSnap.data() as CreatorStatsDoc;
      storedWeekKey = existingData.weekKey || weekKey;
      if (storedWeekKey === weekKey) {
        claimedChallengeIds = Array.isArray(existingData.claimedChallengeIds) ? existingData.claimedChallengeIds : [];
        claimedChallengePoints = Number(existingData.claimedChallengePoints) || 0;
      }
    }
  } catch {}

  // Deterministic real Creator Score based purely on user videos, views, likes, comments, shares, lives & claimed challenge points
  const scoreSemaine =
    videos.length * CREATOR_STAR_SCORE_WEIGHTS.video +
    totalViews * CREATOR_STAR_SCORE_WEIGHTS.view +
    totalLikes * CREATOR_STAR_SCORE_WEIGHTS.like +
    totalComments * CREATOR_STAR_SCORE_WEIGHTS.comment +
    totalShares * CREATOR_STAR_SCORE_WEIGHTS.share +
    livesCount * CREATOR_STAR_SCORE_WEIGHTS.live +
    claimedChallengePoints;

  const tier = getCreatorTierForScore(scoreSemaine);

  const statsDoc: CreatorStatsDoc = {
    userId: uid,
    displayName,
    photoURL,
    weekKey,
    scoreSemaine,
    videosPubliees: videos.length,
    totalViews,
    totalLikes,
    totalComments,
    totalShares,
    livesCount,
    niveauCreator: tier.name,
    claimedChallengeIds,
    claimedChallengePoints,
    updatedAt: serverTimestamp()
  };

  try {
    await setDoc(statsRef, cleanFirestoreData(statsDoc), { merge: true });

    const rankingId = `${weekKey}_${uid}`;
    if (scoreSemaine > 0 || videos.length > 0) {
      const rankingDoc: CreatorWeeklyRankingDoc = {
        id: rankingId,
        userId: uid,
        displayName,
        photoURL,
        weekKey,
        score: scoreSemaine,
        videosPubliees: videos.length,
        totalViews,
        niveauCreator: tier.name,
        updatedAt: serverTimestamp()
      };
      await setDoc(doc(db, 'creatorWeeklyRanking', rankingId), cleanFirestoreData(rankingDoc), { merge: true });
    }

    // Sync niveauCreator on ambassadors & users
    const ambSnap = await getDoc(doc(db, 'ambassadors', uid));
    if (ambSnap.exists()) {
      await updateDoc(doc(db, 'ambassadors', uid), {
        niveauCreator: tier.name,
        updatedAt: serverTimestamp()
      }).catch(() => {});
    }
    await updateDoc(doc(db, 'users', uid), cleanFirestoreData({
      niveauCreator: tier.name,
      ...(tier.level > 0 && !user.ambassadorBadgeLabel ? { ambassadorBadgeLabel: tier.name } : {})
    })).catch(() => {});

    if (tier.level > 0 && tier.name !== user.niveauCreator) {
      notifyFollowersOnBadgeEarned({
        userId: uid,
        userName: displayName,
        userPhoto: photoURL,
        badgeName: `Creator ${tier.name}`
      }).catch(() => {});
    }
  } catch (err) {
    console.warn('syncUserCreatorStats write warning:', err);
  }

  return { stats: statsDoc, videos };
}

export function subscribeToCreatorStats(
  userId: string,
  callback: (stats: CreatorStatsDoc | null) => void
): () => void {
  if (!userId) {
    callback(null);
    return () => {};
  }
  return onSnapshot(
    doc(db, 'creatorStats', userId),
    (snap) => {
      callback(snap.exists() ? (snap.data() as CreatorStatsDoc) : null);
    },
    (err) => {
      handleFirestoreError(err, OperationType.GET, `creatorStats/${userId}`);
    }
  );
}

export function subscribeToCreatorWeeklyLeaderboardTop50(
  weekKey: string,
  callback: (entries: CreatorWeeklyRankingDoc[]) => void
): () => void {
  const q = query(
    collection(db, 'creatorWeeklyRanking'),
    where('weekKey', '==', weekKey),
    limit(100)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: CreatorWeeklyRankingDoc[] = [];
      snap.forEach((d) => {
        const entry = { ...(d.data() as CreatorWeeklyRankingDoc), id: d.id };
        if ((entry.score || 0) > 0 || (entry.videosPubliees || 0) > 0) {
          list.push(entry);
        }
      });
      list.sort((a, b) => {
        const diff = (b.score || 0) - (a.score || 0);
        if (diff !== 0) return diff;
        return (b.totalViews || 0) - (a.totalViews || 0);
      });
      callback(list.slice(0, 50));
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, 'creatorWeeklyRanking');
    }
  );
}

export async function claimCreatorChallengeReward(params: {
  userId: string;
  challengeId: string;
  rewardPoints: number;
}): Promise<{ claimed: boolean; newScore?: number; newPoints?: number }> {
  const { userId, challengeId, rewardPoints } = params;
  if (!userId || !challengeId || rewardPoints <= 0) return { claimed: false };

  const weekKey = getCurrentWeekKey();
  const statsRef = doc(db, 'creatorStats', userId);
  const ambRef = doc(db, 'ambassadors', userId);
  const userRef = doc(db, 'users', userId);
  const rankRef = doc(db, 'creatorWeeklyRanking', `${weekKey}_${userId}`);

  return runTransaction(db, async (tx) => {
    const [statsSnap, ambSnap, userSnap, rankSnap] = await Promise.all([
      tx.get(statsRef),
      tx.get(ambRef),
      tx.get(userRef),
      tx.get(rankRef)
    ]);

    const statsData = statsSnap.exists() ? (statsSnap.data() as CreatorStatsDoc) : null;
    const isSameWeek = statsData?.weekKey === weekKey;
    const prevClaimed = isSameWeek && Array.isArray(statsData?.claimedChallengeIds) ? statsData!.claimedChallengeIds! : [];
    if (prevClaimed.includes(challengeId)) {
      return { claimed: false };
    }

    const nextClaimed = [...prevClaimed, challengeId];
    const prevClaimedPts = isSameWeek ? (Number(statsData?.claimedChallengePoints) || 0) : 0;
    const nextClaimedPts = prevClaimedPts + rewardPoints;
    const prevScore = Number(statsData?.scoreSemaine) || 0;
    const nextScore = prevScore + rewardPoints;
    const nextTier = getCreatorTierForScore(nextScore);

    tx.set(
      statsRef,
      cleanFirestoreData({
        userId,
        weekKey,
        scoreSemaine: nextScore,
        niveauCreator: nextTier.name,
        claimedChallengeIds: nextClaimed,
        claimedChallengePoints: nextClaimedPts,
        updatedAt: serverTimestamp()
      }),
      { merge: true }
    );

    if (rankSnap.exists()) {
      tx.update(rankRef, {
        score: nextScore,
        niveauCreator: nextTier.name,
        updatedAt: serverTimestamp()
      });
    }

    const userData = userSnap.exists() ? (userSnap.data() as UserProfile) : null;
    const ambData = ambSnap.exists() ? (ambSnap.data() as AmbassadorProfileDoc) : null;
    const prevTotalPoints = Math.max(
      ambData?.totalPoints || 0,
      userData?.totalPoints || 0,
      userData?.reputationPoints || 0
    );
    const nextTotalPoints = prevTotalPoints + rewardPoints;

    if (ambSnap.exists()) {
      tx.update(ambRef, {
        totalPoints: nextTotalPoints,
        niveauCreator: nextTier.name,
        updatedAt: serverTimestamp()
      });
    }

    if (userSnap.exists()) {
      tx.update(userRef, {
        totalPoints: nextTotalPoints,
        reputationPoints: nextTotalPoints,
        niveauCreator: nextTier.name
      });
    }

    return { claimed: true, newScore: nextScore, newPoints: nextTotalPoints };
  });
}

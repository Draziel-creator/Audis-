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
  serverTimestamp, 
  handleFirestoreError, 
  OperationType 
} from '../firebase/firebase';
import { UserProfile, ServiceItem } from '../types';
import {
  ensureAmbassadorInitialized,
  getClientTierForCount,
  getVendeurLevelForCount,
  isProfileCompleteForReferral,
  normalizeAccountMode,
  trackFilleulAmbassadorActivity
} from '../services/ambassadorService';

const STORAGE_KEY = 'audis_referral_code';
const ORIGIN_STORAGE_KEY = 'audis_referral_origin';

/**
 * Generate a clean, unique referral code like GRACE23 or AUDIS492
 */
export function generateReferralCode(displayName?: string): string {
  const safeName = typeof displayName === 'string' ? displayName.trim() : '';
  if (!safeName) {
    const rand = Math.floor(1000 + Math.random() * 9000);
    return `AUDIS${rand}`;
  }
  const firstWord = safeName.split(/\s+/)[0].replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  const base = firstWord.length >= 3 ? firstWord.slice(0, 8) : 'AUDIS';
  const randNum = Math.floor(10 + Math.random() * 90);
  return `${base}${randNum}`;
}

export function getStoredReferralCode(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

export function getStoredReferralOrigin(): 'client' | 'vendeur' {
  try {
    const val = localStorage.getItem(ORIGIN_STORAGE_KEY);
    return val === 'vendeur' ? 'vendeur' : 'client';
  } catch {
    return 'client';
  }
}

export function setStoredReferralCode(code: string, programmeOrigine?: 'client' | 'vendeur'): void {
  try {
    if (typeof code === 'string' && code.trim()) {
      localStorage.setItem(STORAGE_KEY, code.trim().toUpperCase());
    }
    if (programmeOrigine === 'client' || programmeOrigine === 'vendeur') {
      localStorage.setItem(ORIGIN_STORAGE_KEY, programmeOrigine);
    }
  } catch (err) {
    console.warn('Could not store referral code:', err);
  }
}

export function clearStoredReferralCode(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(ORIGIN_STORAGE_KEY);
  } catch {}
}

/**
 * Ensure the given user has a unique referralCode saved ONCE (and ambassador doc initialized).
 */
export async function ensureUserReferralCode(user: UserProfile): Promise<string> {
  if (user?.referralCode) {
    ensureAmbassadorInitialized(user).catch(() => {});
    return user.referralCode;
  }
  const newCode = generateReferralCode(user?.displayName);
  const safeUid = typeof user?.uid === 'string' ? user.uid.trim() : '';
  if (!safeUid) {
    return newCode;
  }
  try {
    await updateDoc(doc(db, 'users', safeUid), {
      referralCode: newCode,
      referralCount: user.referralCount || 0,
      reputationPoints: user.reputationPoints || 0,
      totalPoints: user.totalPoints || user.reputationPoints || 0,
      niveauClient: user.niveauClient || getClientTierForCount(user.referralCount || 0).name,
      niveauVendeur: user.niveauVendeur || getVendeurLevelForCount(0),
      niveauCreator: user.niveauCreator || 'Starter'
    });
    ensureAmbassadorInitialized({ ...user, referralCode: newCode }).catch(() => {});
    return newCode;
  } catch (err) {
    console.error('Error saving referralCode to user:', err);
    return newCode;
  }
}

/**
 * Find referrer user in Firestore by referralCode OR user document ID
 */
export async function findUserByReferralCode(rawCode: string): Promise<UserProfile | null> {
  if (typeof rawCode !== 'string') return null;
  const trimmed = rawCode.trim();
  const code = trimmed.toUpperCase();
  if (!code) return null;

  try {
    // 1. Search by referralCode (e.g. GRACE23)
    const q = query(collection(db, 'users'), where('referralCode', '==', code), limit(1));
    const snap = await getDocs(q);
    if (!snap.empty) {
      const docSnap = snap.docs[0];
      return { uid: docSnap.id, ...docSnap.data() } as UserProfile;
    }

    // 2. Fallback: Search in ambassadors by referralCode
    const ambQ = query(collection(db, 'ambassadors'), where('referralCode', '==', code), limit(1));
    const ambSnap = await getDocs(ambQ);
    if (!ambSnap.empty) {
      const ambData = ambSnap.docs[0].data();
      if (ambData.userId) {
        const directFromAmb = await getDoc(doc(db, 'users', ambData.userId));
        if (directFromAmb.exists()) {
          return { uid: directFromAmb.id, ...directFromAmb.data() } as UserProfile;
        }
      }
    }

    // 3. Fallback: Search directly by UID / ID de parrain
    const directUserDoc = await getDoc(doc(db, 'users', trimmed));
    if (directUserDoc.exists()) {
      return { uid: directUserDoc.id, ...directUserDoc.data() } as UserProfile;
    }
  } catch (err) {
    console.warn('Error querying user by referralCode or UID:', err);
  }
  return null;
}

async function incrementReferrerTotalInvites(referrer: UserProfile): Promise<void> {
  try {
    const ambRef = doc(db, 'ambassadors', referrer.uid);
    const snap = await getDoc(ambRef);
    if (snap.exists()) {
      const data = snap.data();
      await updateDoc(ambRef, {
        invitesTotales: (Number(data.invitesTotales) || 0) + 1,
        updatedAt: serverTimestamp()
      });
    } else {
      const code = (referrer.referralCode || generateReferralCode(referrer.displayName)).toUpperCase();
      await setDoc(ambRef, {
        userId: referrer.uid,
        displayName: referrer.displayName || 'Ambassadeur AUDIS',
        photoURL: referrer.photoURL || referrer.photoKey || '',
        referralCode: code,
        accountType: normalizeAccountMode(referrer.accountType),
        invitesTotales: 1,
        invitesActives: 0,
        invitesValideesClient: 0,
        invitesValideesVendeur: 0,
        totalPoints: referrer.totalPoints || 0,
        niveauClient: referrer.niveauClient || 'Débutant',
        niveauVendeur: referrer.niveauVendeur || 'Débutant',
        niveauCreator: referrer.niveauCreator || 'Starter',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
    }
  } catch (err) {
    console.warn('incrementReferrerTotalInvites warning:', err);
  }
}

/**
 * Links a newly registered user to their referrer.
 * - Anti-abuse: 1 filleul can only ever be referred ONCE; self-referral blocked.
 * - Starts with statut = 'inscrit', status = 'pending', 4 anti-fake conditions tracked.
 */
export async function recordNewReferral(
  newUser: UserProfile,
  referralCode: string,
  explicitOrigin?: 'client' | 'vendeur'
): Promise<boolean> {
  if (typeof referralCode !== 'string' || !newUser || typeof newUser.uid !== 'string') return false;
  const rawCode = referralCode.trim();
  const safeUserUid = newUser.uid.trim();
  if (!rawCode || !safeUserUid) return false;
  if (newUser.parrainId) return false;

  try {
    // Anti-abuse: verify user has no existing referral doc
    const existingSnap = await getDocs(
      query(collection(db, 'referrals'), where('filleulId', '==', safeUserUid), limit(1))
    );
    if (!existingSnap.empty) {
      clearStoredReferralCode();
      return false;
    }

    const referrer = await findUserByReferralCode(rawCode);
    if (!referrer || !referrer.uid || referrer.uid === safeUserUid) {
      return false;
    }

    const now = Date.now();
    const sevenDaysLater = new Date(now + 7 * 24 * 60 * 60 * 1000);
    const parrainCodeUsed = (referrer.referralCode || rawCode).toUpperCase();
    const programmeOrigine: 'client' | 'vendeur' = explicitOrigin || getStoredReferralOrigin();
    const source = programmeOrigine === 'vendeur' ? 'lien_vendeur' : 'lien_client';

    // Update new user document
    await updateDoc(doc(db, 'users', safeUserUid), {
      parrainId: referrer.uid,
      parrainCode: parrainCodeUsed,
      programmeOrigine,
      referredAt: serverTimestamp(),
      referredBadgeUntil: sevenDaysLater.toISOString()
    });

    // Create referral tracking document with 4 anti-fake conditions
    const refDocId = `${referrer.uid}_${safeUserUid}`;
    const profilOk = isProfileCompleteForReferral(newUser);
    await setDoc(doc(db, 'referrals', refDocId), {
      id: refDocId,
      parrainId: referrer.uid,
      parrainCode: parrainCodeUsed,
      filleulId: safeUserUid,
      filleulName: newUser.displayName || 'Membre AUDIS',
      filleulPhoto: newUser.photoURL || newUser.photoBase64 || '',
      filleulPhone: newUser.phone || '',
      programmeOrigine,
      source,
      status: 'pending',
      statut: profilOk ? 'actif' : 'inscrit',
      conditions: {
        profilComplet: profilOk,
        videosVues: 0,
        produitsDecouverts: 0,
        personnesSuivies: Array.isArray(newUser.following) ? newUser.following.length : 0,
        estRevenuLendemain: false,
        watchedVideoIds: [],
        viewedProductIds: []
      },
      dateInscription: serverTimestamp(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });

    await incrementReferrerTotalInvites(referrer);
    clearStoredReferralCode();
    return true;
  } catch (err) {
    console.error('Error recording new referral:', err);
    return false;
  }
}

/**
 * Allows an existing user who forgot to enter a referral code during signup
 * to apply it in their Profile screen. Validation still follows the 4 anti-fake conditions.
 */
export async function applyReferralCodeForExistingUser(
  user: UserProfile,
  codeOrId: string
): Promise<{ success: boolean; message: string; referrerName?: string }> {
  const safeUserUid = typeof user?.uid === 'string' ? user.uid.trim() : '';
  const cleanInput = typeof codeOrId === 'string' ? codeOrId.trim() : '';
  if (!safeUserUid) {
    return { success: false, message: 'Utilisateur non connecté.' };
  }
  if (!cleanInput) {
    return { success: false, message: 'Veuillez saisir un code ou un ID de parrain.' };
  }

  if (user.parrainId) {
    return { success: false, message: 'Vous avez déjà un parrain associé à votre compte.' };
  }

  try {
    const existingSnap = await getDocs(
      query(collection(db, 'referrals'), where('filleulId', '==', safeUserUid), limit(1))
    );
    if (!existingSnap.empty) {
      return { success: false, message: 'Ce compte a déjà utilisé une invitation.' };
    }

    const referrer = await findUserByReferralCode(cleanInput);
    if (!referrer || !referrer.uid) {
      return { success: false, message: `Code ou ID "${cleanInput}" introuvable. Vérifiez l'orthographe.` };
    }

    if (referrer.uid === safeUserUid) {
      return { success: false, message: 'Vous ne pouvez pas vous parrainer vous-même.' };
    }

    const now = Date.now();
    const sevenDaysLater = new Date(now + 7 * 24 * 60 * 60 * 1000);
    const parrainCodeUsed = (referrer.referralCode || cleanInput).toUpperCase();
    const programmeOrigine: 'client' | 'vendeur' = getStoredReferralOrigin();

    // 1. Update user profile with parrain info and 7-day badge
    await updateDoc(doc(db, 'users', safeUserUid), {
      parrainId: referrer.uid,
      parrainCode: parrainCodeUsed,
      programmeOrigine,
      referredAt: serverTimestamp(),
      referredBadgeUntil: sevenDaysLater.toISOString()
    });

    // 2. Boost up to 3 existing services of this user for 3 days
    const userServicesSnap = await getDocs(
      query(collection(db, 'services'), where('ownerId', '==', safeUserUid), limit(3))
    );
    const threeDaysLater = new Date(now + 3 * 24 * 60 * 60 * 1000).toISOString();
    for (const sDoc of userServicesSnap.docs) {
      await updateDoc(sDoc.ref, {
        isBoosted: true,
        boostUntil: threeDaysLater,
        boostType: 'parrainage_filleul'
      });
    }

    // 3. Create referral tracking document (starts 'inscrit' / 'actif', validated only once 4 conditions met)
    const refDocId = `${referrer.uid}_${safeUserUid}`;
    const profilOk = isProfileCompleteForReferral(user);
    await setDoc(doc(db, 'referrals', refDocId), {
      id: refDocId,
      parrainId: referrer.uid,
      parrainCode: parrainCodeUsed,
      filleulId: safeUserUid,
      filleulName: user.displayName || 'Membre AUDIS',
      filleulPhoto: user.photoURL || user.photoBase64 || '',
      filleulPhone: user.phone || '',
      programmeOrigine,
      source: programmeOrigine === 'vendeur' ? 'lien_vendeur' : 'lien_client',
      status: 'pending',
      statut: profilOk || (user.following?.length || 0) > 0 ? 'actif' : 'inscrit',
      conditions: {
        profilComplet: profilOk,
        videosVues: 0,
        produitsDecouverts: 0,
        personnesSuivies: Array.isArray(user.following) ? user.following.length : 0,
        estRevenuLendemain: false,
        watchedVideoIds: [],
        viewedProductIds: []
      },
      dateInscription: serverTimestamp(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });

    await incrementReferrerTotalInvites(referrer);
    await trackFilleulAmbassadorActivity(safeUserUid, 'profile_update', undefined, {
      ...user,
      parrainId: referrer.uid,
      parrainCode: parrainCodeUsed
    });

    return {
      success: true,
      message: `Félicitations ! Vous êtes désormais parrainé(e) par ${referrer.displayName}. Votre badge "Nouveau - Parrainé" est activé et vos 3 premières annonces sont propulsées !`,
      referrerName: referrer.displayName
    };
  } catch (err: any) {
    console.error('Error applying referral code:', err);
    return { success: false, message: err?.message || 'Erreur lors de la validation du code parrain.' };
  }
}

/**
 * Evaluates the 4 anti-fake conditions for a referred user.
 */
export async function validateReferralOnActivity(filleulId: string): Promise<boolean> {
  return trackFilleulAmbassadorActivity(filleulId, 'publish');
}

/**
 * Check if a timestamp or date string is still in the future
 */
export function isDateInFuture(dateVal: any): boolean {
  if (!dateVal) return false;
  try {
    let millis = 0;
    if (typeof dateVal === 'number') {
      millis = dateVal;
    } else if (typeof dateVal === 'string') {
      millis = new Date(dateVal).getTime();
    } else if (dateVal.toMillis) {
      millis = dateVal.toMillis();
    } else if (dateVal.seconds) {
      millis = dateVal.seconds * 1000;
    }
    return millis > Date.now();
  } catch {
    return false;
  }
}

/**
 * Check if a user still enjoys the "Nouveau - Parrainé" badge (7 days from signup)
 */
export function isReferredBadgeActive(user?: UserProfile | null): boolean {
  if (!user || !user.referredBadgeUntil) return false;
  return isDateInFuture(user.referredBadgeUntil);
}

/**
 * Check if a service currently has an active, non-expired boost
 */
export function isServiceBoosted(service: ServiceItem): boolean {
  if (service.boostEndDate) {
    return service.boostIsActive !== false && isDateInFuture(service.boostEndDate);
  }
  if (service.boostUntil) {
    return service.boostIsActive !== false && isDateInFuture(service.boostUntil);
  }
  if (service.boostIsActive === false) return false;
  return Boolean(service.boostIsActive || service.isBoosted);
}

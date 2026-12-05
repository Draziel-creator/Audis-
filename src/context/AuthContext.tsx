import React, { createContext, useContext, useState, useEffect } from 'react';
import { 
  auth, 
  db, 
  googleProvider, 
  GoogleAuthProvider,
  signInWithPopup, 
  signInWithRedirect,
  signInWithCredential,
  getRedirectResult,
  signInWithEmailAndPassword, 
  createUserWithEmailAndPassword, 
  signOut,
  updateProfile,
  onAuthStateChanged,
  doc, 
  getDoc, 
  setDoc, 
  updateDoc, 
  onSnapshot, 
  serverTimestamp, 
  arrayUnion, 
  arrayRemove,
  cleanFirestoreData,
  handleFirestoreError,
  OperationType,
  type User
} from '../firebase/firebase';
import { UserProfile, UserAccountType } from '../types';
import { 
  generateReferralCode, 
  getStoredReferralCode, 
  recordNewReferral, 
  ensureUserReferralCode 
} from '../utils/referral';
import { trackFilleulAmbassadorActivity } from '../services/ambassadorService';

interface AuthContextType {
  currentUser: User | null;
  userProfile: UserProfile | null;
  loading: boolean;
  isAuthModalOpen: boolean;
  authModalReason: string;
  authError: string | null;
  clearAuthError: () => void;
  openAuthModal: (reason?: string) => void;
  closeAuthModal: () => void;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, pass: string) => Promise<void>;
  signUpWithEmail: (email: string, pass: string, name: string, accountType?: UserAccountType, businessName?: string) => Promise<void>;
  signInWithPhoneMock: (phoneNumber: string, name: string, accountType?: UserAccountType, businessName?: string) => Promise<void>;
  logOut: () => Promise<void>;
  upgradeToPremium: () => Promise<void>;
  toggleFollowUser: (targetUserId: string) => Promise<boolean>;
  updateProfileInfo: (data: Partial<UserProfile>) => Promise<void>;
}

const AuthContext = createContext<AuthContextType | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState<boolean>(false);
  const [authModalReason, setAuthModalReason] = useState<string>('');
  const [authError, setAuthError] = useState<string | null>(null);

  const clearAuthError = () => setAuthError(null);

  const openAuthModal = (reason = "Connectez-vous d'abord pour continuer") => {
    setAuthModalReason(reason);
    setIsAuthModalOpen(true);
  };

  const closeAuthModal = () => {
    setIsAuthModalOpen(false);
  };

  const syncGoogleUserProfile = async (user: User) => {
    const chosenType = (sessionStorage.getItem('audis_chosen_account_type') as UserAccountType) || 'student';
    const chosenBizName = sessionStorage.getItem('audis_chosen_business_name') || '';

    setCurrentUser(user);
    const fallbackProfile: UserProfile = {
      uid: user.uid,
      displayName: user.displayName || (chosenType === 'business' ? 'Professionnel AUDIS' : 'Membre AUDIS'),
      email: user.email || '',
      photoURL: user.photoURL || '',
      accountType: chosenType,
      businessName: chosenType === 'business' ? (chosenBizName || 'Boutique Pro') : undefined,
      businessCategory: chosenType === 'business' ? 'Commerce & Services' : undefined,
      isPremium: false,
      followers: [],
      following: [],
      campus: chosenType === 'student' ? 'Campus Universitaire' : undefined,
      faculty: chosenType === 'student' ? 'Sciences & Économie' : undefined,
      bio: 'Membre certifié de la communauté AUDIS.',
      rating: 0,
      reviewCount: 0,
      referralCode: generateReferralCode(user.displayName || 'AUDIS'),
      referralCount: 0,
      reputationPoints: 0,
    };
    setUserProfile((prev) => prev || fallbackProfile);

    try {
      const userDocRef = doc(db, 'users', user.uid);
      const docSnap = await getDoc(userDocRef);
      if (!docSnap.exists()) {
        const myRefCode = generateReferralCode(user.displayName || 'AUDIS');
        const initialProfile: UserProfile = {
          ...fallbackProfile,
          referralCode: myRefCode,
          createdAt: serverTimestamp()
        };
        await setDoc(userDocRef, cleanFirestoreData(initialProfile));
        setUserProfile(initialProfile);

        const storedRef = getStoredReferralCode();
        if (storedRef) {
          await recordNewReferral(initialProfile, storedRef);
        }
      } else {
        const snapData = (docSnap.data() || {}) as Partial<UserProfile>;
        setUserProfile({ ...snapData, uid: snapData.uid || user.uid } as UserProfile);
      }
    } catch (firestoreErr) {
      console.warn('Initial Firestore profile sync deferred (offline cache active):', firestoreErr);
    }
  };

  // Sync Firebase Auth user and Firestore UserProfile
  useEffect(() => {
    let unsubscribeDoc: (() => void) | null = null;

    const unsubscribeAuth = onAuthStateChanged(auth, async (firebaseUser) => {
      if (firebaseUser && firebaseUser.uid) {
        // Validate token to ensure it belongs strictly to audis-cd
        try {
          const tokenResult = await firebaseUser.getIdTokenResult();
          const issuer = typeof tokenResult?.claims?.iss === 'string' ? tokenResult.claims.iss : '';
          if (issuer && !issuer.includes('audis-cd') && !issuer.includes('794472704677')) {
            console.warn(`Stale auth token (${issuer}) does not match audis-cd. Resetting session...`);
            await signOut(auth);
            setCurrentUser(null);
            setUserProfile(null);
            return;
          }
        } catch (tokenErr: any) {
          const errString = String(tokenErr?.message || tokenErr || '');
          console.warn('Firebase token validation check note:', errString);
          if (
            errString.includes('token-service-api') || 
            errString.includes('disabled')
          ) {
            console.warn('Purging invalid session...');
            try {
              await signOut(auth);
            } catch {}
            setCurrentUser(null);
            setUserProfile(null);
            return;
          }
        }

        setCurrentUser(firebaseUser);
        const userDocRef = doc(db, 'users', firebaseUser.uid);

        try {
          const docSnap = await getDoc(userDocRef);

          if (!docSnap.exists()) {
            const chosenType = (sessionStorage.getItem('audis_chosen_account_type') as UserAccountType) || 'student';
            const chosenBizName = sessionStorage.getItem('audis_chosen_business_name') || '';
            const myRefCode = generateReferralCode(firebaseUser.displayName || (chosenType === 'business' ? 'Pro AUDIS' : 'Étudiant AUDIS'));
            // Auto-create user doc in Firestore collection "users"
            const newUserData: UserProfile = {
              uid: firebaseUser.uid,
              displayName: firebaseUser.displayName || (chosenType === 'business' ? 'Professionnel AUDIS' : 'Membre AUDIS'),
              email: firebaseUser.email || `${firebaseUser.uid}@audis.cd`,
              photoURL: firebaseUser.photoURL || '',
              accountType: chosenType,
              businessName: chosenType === 'business' ? (chosenBizName || 'Boutique Pro') : undefined,
              businessCategory: chosenType === 'business' ? 'Commerce & Services Pro' : undefined,
              isPremium: false,
              followers: [],
              following: [],
              campus: chosenType === 'student' ? 'Campus Universitaire' : undefined,
              faculty: chosenType === 'student' ? 'Filière Académique' : undefined,
              bio: chosenType === 'business' 
                ? 'Boutique & Professionnel certifié sur AUDIS.' 
                : 'Étudiant actif sur la plateforme AUDIS.',
              rating: 0,
              reviewCount: 0,
              referralCode: myRefCode,
              referralCount: 0,
              reputationPoints: 0,
              createdAt: serverTimestamp()
            };

            await setDoc(userDocRef, cleanFirestoreData(newUserData));
            setUserProfile(newUserData);

            // If arrived via a referral link, link to referrer
            const storedRef = getStoredReferralCode();
            if (storedRef) {
              await recordNewReferral(newUserData, storedRef);
            }
          } else {
            const rawData = (docSnap.data() || {}) as Partial<UserProfile>;
            const data: UserProfile = {
              ...rawData,
              uid: rawData.uid || firebaseUser.uid,
              displayName: rawData.displayName || firebaseUser.displayName || 'Membre AUDIS',
              email: rawData.email || firebaseUser.email || '',
              isPremium: Boolean(rawData.isPremium),
              followers: Array.isArray(rawData.followers) ? rawData.followers : [],
              following: Array.isArray(rawData.following) ? rawData.following : [],
            } as UserProfile;

            // Ensure uid is set; only backfill photoURL from Auth if user has not set a custom Worker/profile photo
            const hasCustomAvatar = Boolean(rawData.profileImageKey || rawData.photoKey || rawData.photoURL);
            if (!rawData.uid || (!hasCustomAvatar && firebaseUser.photoURL)) {
              await updateDoc(userDocRef, {
                uid: firebaseUser.uid,
                ...(!hasCustomAvatar && firebaseUser.photoURL ? { photoURL: firebaseUser.photoURL } : {})
              }).catch(() => {});
            }
            if (!data.referralCode) {
              ensureUserReferralCode(data);
            }
            setUserProfile(data);
          }

          // Real-time snapshot listener on current user profile
          unsubscribeDoc = onSnapshot(userDocRef, (snap) => {
            if (snap.exists()) {
              const snapData = (snap.data() || {}) as Partial<UserProfile>;
              setUserProfile({ ...snapData, uid: snapData.uid || firebaseUser.uid } as UserProfile);
            }
          }, (err) => {
            handleFirestoreError(err, OperationType.GET, `users/${firebaseUser.uid}`);
          });

        } catch (error) {
          // If offline or initial token propagation in progress, provide immediate local profile
          const chosenType = (sessionStorage.getItem('audis_chosen_account_type') as UserAccountType) || 'student';
          setUserProfile((prev) => prev || {
            uid: firebaseUser.uid,
            displayName: firebaseUser.displayName || (chosenType === 'business' ? 'Professionnel AUDIS' : 'Membre AUDIS'),
            email: firebaseUser.email || `${firebaseUser.uid}@audis.cd`,
            photoURL: firebaseUser.photoURL || '',
            accountType: chosenType,
            isPremium: false,
            followers: [],
            following: [],
            campus: 'Campus Universitaire',
            faculty: 'Sciences & Économie',
            bio: 'Membre certifié de la communauté AUDIS.',
            rating: 0,
            reviewCount: 0,
            referralCode: generateReferralCode(firebaseUser.displayName || 'AUDIS User'),
            referralCount: 0,
            reputationPoints: 0,
          });

          // Still attach listener for when connection is restored
          if (!unsubscribeDoc) {
            unsubscribeDoc = onSnapshot(userDocRef, (snap) => {
              if (snap.exists()) {
                const snapData = (snap.data() || {}) as Partial<UserProfile>;
                setUserProfile({ ...snapData, uid: snapData.uid || firebaseUser.uid } as UserProfile);
              }
            }, (err) => {
              handleFirestoreError(err, OperationType.GET, `users/${firebaseUser.uid}`);
            });
          }

          handleFirestoreError(error, OperationType.GET, `users/${firebaseUser.uid}`);
        }
      } else {
        setUserProfile(null);
        if (unsubscribeDoc) {
          unsubscribeDoc();
          unsubscribeDoc = null;
        }
      }

      setLoading(false);
    });

    // Handle Google redirect result on app startup (essential for installed PWA) without blocking render
    getRedirectResult(auth)
      .then(async (result) => {
        if (result?.user) {
          setAuthError(null);
          await syncGoogleUserProfile(result.user);
          closeAuthModal();
        }
      })
      .catch((err: any) => {
        const code = String(err?.code || '');
        const msg = String(err?.message || '');
        if (code === 'auth/unauthorized-domain' || msg.includes('unauthorized-domain')) {
          setAuthError('Domaine non autorisé dans Firebase');
          setIsAuthModalOpen(true);
        } else if (code && code !== 'auth/null-user') {
          console.warn('Google redirect result note:', msg || code);
          setAuthError(msg || 'Erreur lors de la connexion Google');
        }
      });

    return () => {
      unsubscribeAuth();
      if (unsubscribeDoc) unsubscribeDoc();
    };
  }, []);

  const signInWithGoogle = async () => {
    setAuthError(null);
    const cap = typeof window !== 'undefined' ? (window as any).Capacitor : null;
    const isNativeApk = Boolean(
      cap?.isNativePlatform?.() || (cap?.getPlatform?.() && cap.getPlatform() !== 'web')
    );
    const isPWA =
      typeof window !== 'undefined' &&
      !isNativeApk &&
      (window.matchMedia('(display-mode: standalone)').matches ||
        (window.navigator as any).standalone === true ||
        document.referrer.includes('android-app://'));

    try {
      if (isNativeApk && cap?.Plugins?.AudisGoogleAuth?.signIn) {
        // Application Android (APK) -> connexion Google native dans l'app sans sortir du WebView
        const nativeRes = await cap.Plugins.AudisGoogleAuth.signIn({});
        if (!nativeRes?.idToken) {
          throw new Error(
            'Connexion Google impossible : jeton manquant (ajoute SHA-1/SHA-256 et google-services.json dans Firebase).'
          );
        }
        const credential = GoogleAuthProvider.credential(nativeRes.idToken);
        const fbRes = await signInWithCredential(auth, credential);
        await syncGoogleUserProfile(fbRes.user);
        closeAuthModal();
        return;
      }

      if (isPWA) {
        // PWA installée -> utilise signInWithRedirect
        await signInWithRedirect(auth, googleProvider);
        return;
      } else {
        // Web normal dans Chrome / navigateur -> garde signInWithPopup comme avant
        const res = await signInWithPopup(auth, googleProvider);
        await syncGoogleUserProfile(res.user);
        closeAuthModal();
      }
    } catch (err: any) {
      const code = String(err?.code || '');
      const msg = String(err?.message || err);
      if (code === '12501' || msg.includes('CANCELLED')) {
        throw new Error('Connexion Google annulée.');
      }
      if (code === '7' || msg.includes('(7)') || code === 'auth/network-request-failed') {
        const netMsg = 'Erreur réseau Google (code 7). Vérifie ta connexion internet puis réessaie.';
        setAuthError(netMsg);
        throw new Error(netMsg);
      }
      if (code === '10' || msg.includes('(10)') || msg.includes('code 10')) {
        const shaMsg =
          "Configuration Android Firebase requise (code 10) : ajoute les empreintes SHA-1 et SHA-256 de l'APK et le fichier android/app/google-services.json.";
        setAuthError(shaMsg);
        throw new Error(shaMsg);
      }
      if (code === '12500' || msg.includes('(12500)') || msg.includes('code 12500')) {
        const cfgMsg =
          "Erreur Google Sign-In (code 12500) : vérifie l'email d'assistance et l'activation du fournisseur Google dans Firebase Console.";
        setAuthError(cfgMsg);
        throw new Error(cfgMsg);
      }
      if (code === 'auth/unauthorized-domain' || msg.includes('unauthorized-domain')) {
        setAuthError('Domaine non autorisé dans Firebase');
        throw new Error('Domaine non autorisé dans Firebase');
      }
      if (code === 'auth/invalid-credential' || msg.includes('invalid-credential')) {
        const credMsg =
          "Jeton Google refusé par Firebase. Vérifie que l'ID client Web OAuth et google-services.json correspondent au projet audis-cd.";
        setAuthError(credMsg);
        throw new Error(credMsg);
      }
      if (msg.includes('token-service-api') || msg.includes('securetoken.googleapis.com')) {
        console.warn('Google Sign-In note (API propagation):', msg);
        throw new Error("L'API Google Token Service est en cours de propagation sur Google Cloud. Veuillez patienter 1 à 2 minutes.");
      }
      console.error('Google Sign-In error:', err);
      throw err;
    }
  };

  const signInWithEmail = async (email: string, pass: string) => {
    try {
      await signInWithEmailAndPassword(auth, email, pass);
      closeAuthModal();
    } catch (err: any) {
      console.error('Email Sign-In error:', err);
      throw err;
    }
  };

  const signUpWithEmail = async (
    email: string, 
    pass: string, 
    name: string, 
    accountType: UserAccountType = 'student', 
    businessName?: string
  ) => {
    try {
      const cred = await createUserWithEmailAndPassword(auth, email, pass);
      await updateProfile(cred.user, { displayName: name });
      const userDocRef = doc(db, 'users', cred.user.uid);
      const myRefCode = generateReferralCode(name);
      const initialProfile: UserProfile = {
        uid: cred.user.uid,
        displayName: name,
        email: email,
        photoURL: '',
        accountType: accountType,
        businessName: accountType === 'business' ? (businessName || 'Boutique Pro') : undefined,
        businessCategory: accountType === 'business' ? 'Commerce & Services Pro' : undefined,
        isPremium: false,
        followers: [],
        following: [],
        campus: accountType === 'student' ? 'Campus Universitaire' : undefined,
        faculty: accountType === 'student' ? 'Filière Académique' : undefined,
        bio: accountType === 'business' 
          ? 'Boutique & Professionnel certifié sur AUDIS.' 
          : 'Étudiant actif sur la plateforme AUDIS.',
        rating: 0,
        reviewCount: 0,
        referralCode: myRefCode,
        referralCount: 0,
        reputationPoints: 0,
        createdAt: serverTimestamp()
      };
      await setDoc(userDocRef, cleanFirestoreData(initialProfile));
      setUserProfile(initialProfile);

      const storedRef = getStoredReferralCode();
      if (storedRef) {
        await recordNewReferral(initialProfile, storedRef);
      }
      closeAuthModal();
    } catch (err: any) {
      console.error('Email Sign-Up error:', err);
      throw err;
    }
  };

  const signInWithPhoneMock = async (
    phoneNumber: string, 
    name: string, 
    accountType: UserAccountType = 'student', 
    businessName?: string
  ) => {
    // Phone auth simulator for mobile accounts
    const pseudoEmail = `phone_${phoneNumber.replace(/[^0-9]/g, '')}@audis.cd`;
    const pseudoPassword = `AudisPass_${phoneNumber.slice(-4)}!2026`;
    try {
      await signInWithEmailAndPassword(auth, pseudoEmail, pseudoPassword);
      closeAuthModal();
    } catch {
      // If doesn't exist, create it
      const cred = await createUserWithEmailAndPassword(auth, pseudoEmail, pseudoPassword);
      await updateProfile(cred.user, { displayName: name });
      const userDocRef = doc(db, 'users', cred.user.uid);
      const myRefCode = generateReferralCode(name);
      const initialProfile: UserProfile = {
        uid: cred.user.uid,
        displayName: name,
        email: pseudoEmail,
        phone: phoneNumber,
        photoURL: '',
        accountType: accountType,
        businessName: accountType === 'business' ? (businessName || 'Boutique Pro') : undefined,
        businessCategory: accountType === 'business' ? 'Commerce & Services Pro' : undefined,
        isPremium: false,
        followers: [],
        following: [],
        campus: accountType === 'student' ? 'Campus Universitaire' : undefined,
        faculty: accountType === 'student' ? 'Filière Académique' : undefined,
        bio: accountType === 'business' 
          ? `Professionnel connecté via ${phoneNumber}` 
          : `Membre AUDIS connecté via ${phoneNumber}`,
        rating: 0,
        reviewCount: 0,
        referralCode: myRefCode,
        referralCount: 0,
        reputationPoints: 0,
        createdAt: serverTimestamp()
      };
      await setDoc(userDocRef, cleanFirestoreData(initialProfile));
      setUserProfile(initialProfile);

      const storedRef = getStoredReferralCode();
      if (storedRef) {
        await recordNewReferral(initialProfile, storedRef);
      }
      closeAuthModal();
    }
  };

  const logOut = async () => {
    try {
      await signOut(auth);
      setUserProfile(null);
    } catch (err) {
      console.error('Sign-Out error:', err);
    }
  };

  const upgradeToPremium = async () => {
    if (!currentUser) {
      openAuthModal("Connectez-vous pour passer à AUDIS Pro");
      return;
    }
    const userDocRef = doc(db, 'users', currentUser.uid);
    try {
      await updateDoc(userDocRef, { isPremium: true });
      setUserProfile((prev) => prev ? { ...prev, isPremium: true } : null);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${currentUser.uid}`);
      throw err;
    }
  };

  const toggleFollowUser = async (targetUserId: string): Promise<boolean> => {
    if (!targetUserId || typeof targetUserId !== 'string') return false;
    if (!currentUser) {
      openAuthModal("Connectez-vous pour vous abonner à cet utilisateur");
      return false;
    }
    if (currentUser.uid === targetUserId) return false;

    const { toggleFollowCanonical } = await import('../services/friendsService');
    const nextState = await toggleFollowCanonical(currentUser.uid, targetUserId, userProfile);

    setUserProfile((prev) => {
      if (!prev) return prev;
      const currFollowing = prev.following || [];
      const updatedFollowing = nextState
        ? Array.from(new Set([...currFollowing, targetUserId]))
        : currFollowing.filter((id) => id !== targetUserId);
      return { ...prev, following: updatedFollowing };
    });

    return nextState;
  };

  const updateProfileInfo = async (data: Partial<UserProfile>) => {
    if (!currentUser) return;
    const userDocRef = doc(db, 'users', currentUser.uid);
    try {
      const sanitized = cleanFirestoreData(data);
      if (Object.keys(sanitized).length > 0) {
        await updateDoc(userDocRef, sanitized);
      }
      const nextProfile = userProfile ? { ...userProfile, ...data } : null;
      setUserProfile(nextProfile);
      if (nextProfile?.parrainId) {
        trackFilleulAmbassadorActivity(currentUser.uid, 'profile_update', undefined, nextProfile).catch(() => {});
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${currentUser.uid}`);
      throw err;
    }
  };

  return (
    <AuthContext.Provider
      value={{
        currentUser,
        userProfile,
        loading,
        isAuthModalOpen,
        authModalReason,
        authError,
        clearAuthError,
        openAuthModal,
        closeAuthModal,
        signInWithGoogle,
        signInWithEmail,
        signUpWithEmail,
        signInWithPhoneMock,
        logOut,
        upgradeToPremium,
        toggleFollowUser,
        updateProfileInfo
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
};

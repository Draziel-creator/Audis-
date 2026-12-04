import { initializeApp } from 'firebase/app';
import { 
  getAuth, 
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
  type User
} from 'firebase/auth';
import { 
  getFirestore, 
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  doc, 
  getDoc, 
  setDoc as rawSetDoc, 
  updateDoc as rawUpdateDoc, 
  deleteDoc, 
  collection, 
  getDocs, 
  query, 
  where, 
  orderBy, 
  limit,
  onSnapshot, 
  serverTimestamp, 
  arrayUnion, 
  arrayRemove,
  increment,
  addDoc as rawAddDoc,
  getDocFromServer,
  deleteField,
  runTransaction,
  writeBatch,
  FieldValue
} from 'firebase/firestore';
import { getStorage, ref, uploadBytes, getDownloadURL, uploadString } from 'firebase/storage';
import appletFirebaseConfig from '../../firebase-applet-config.json';

// Official Firebase Configuration for AUDIS (loaded from firebase-applet-config.json)
const metaEnv = (typeof import.meta !== 'undefined' && (import.meta as any).env) || {};
export const firebaseConfig = {
  ...appletFirebaseConfig,
  apiKey: metaEnv.VITE_FIREBASE_API_KEY || appletFirebaseConfig.apiKey,
  authDomain: metaEnv.VITE_FIREBASE_AUTH_DOMAIN || appletFirebaseConfig.authDomain,
  projectId: metaEnv.VITE_FIREBASE_PROJECT_ID || appletFirebaseConfig.projectId,
  storageBucket: metaEnv.VITE_FIREBASE_STORAGE_BUCKET || appletFirebaseConfig.storageBucket,
  messagingSenderId: metaEnv.VITE_FIREBASE_MESSAGING_SENDER_ID || appletFirebaseConfig.messagingSenderId,
  appId: metaEnv.VITE_FIREBASE_APP_ID || appletFirebaseConfig.appId,
  firestoreDatabaseId: appletFirebaseConfig.firestoreDatabaseId
};

const app = initializeApp(firebaseConfig);

// Purge any stale Firebase Auth keys from previous projects in localStorage before Auth init
if (typeof window !== 'undefined') {
  try {
    const ACTIVE_PROJECT_KEY = 'audis_active_firebase_project';
    const lastProject = localStorage.getItem(ACTIVE_PROJECT_KEY);
    if (lastProject && lastProject !== firebaseConfig.projectId) {
      console.warn(`Firebase project migrated (${lastProject} -> ${firebaseConfig.projectId}). Clearing legacy credentials...`);
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const k = localStorage.key(i);
        if (k && (k.startsWith('firebase:authUser:') || k.includes('firebase:'))) {
          localStorage.removeItem(k);
        }
      }
      if ('indexedDB' in window) {
        try {
          indexedDB.deleteDatabase('firebaseLocalStorageDb');
        } catch {}
      }
    }
    localStorage.setItem(ACTIVE_PROJECT_KEY, firebaseConfig.projectId);
  } catch (e) {
    console.warn('Project migration storage check note:', e);
  }
}

// Connect to the provisioned AUDIS Firestore database with persistent local cache + auto-detected long polling
export const db = (() => {
  try {
    return initializeFirestore(
      app,
      {
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager()
        }),
        experimentalAutoDetectLongPolling: true,
        ignoreUndefinedProperties: true,
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    try {
      return initializeFirestore(
        app,
        {
          experimentalAutoDetectLongPolling: true,
          ignoreUndefinedProperties: true,
        },
        firebaseConfig.firestoreDatabaseId
      );
    } catch {
      return getFirestore(app, firebaseConfig.firestoreDatabaseId);
    }
  }
})();
export const auth = getAuth(app);
export const storage = getStorage(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errMsg = error instanceof Error ? error.message : String(error);
  const isOfflineOrTokenIssue = errMsg.toLowerCase().includes('offline') || 
                                errMsg.toLowerCase().includes('token-service-api') ||
                                errMsg.toLowerCase().includes('unavailable');

  const errInfo: FirestoreErrorInfo = {
    error: errMsg,
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData?.map(provider => ({
        providerId: provider.providerId,
        email: provider.email,
      })) || []
    },
    operationType,
    path
  };

  if (isOfflineOrTokenIssue) {
    console.warn('Firestore connectivity note:', errMsg);
    // If stale token error detected, sign out to recover connection
    if (errMsg.includes('token-service-api') || errMsg.includes('disabled')) {
      console.warn('Recovering from stale project token. Signing out...');
      signOut(auth).catch(() => {});
    }
  } else {
    console.error('Firestore Error: ', JSON.stringify(errInfo));
  }
  return errInfo;
}

/**
 * Strips all undefined properties from data before writing to Firestore.
 * Preserves FieldValue sentinels (serverTimestamp, arrayUnion, arrayRemove, etc.), Dates, and Firestore Timestamps.
 */
export function cleanFirestoreData<T extends Record<string, any>>(obj: T): any {
  if (obj === null || obj === undefined || typeof obj !== 'object') {
    return obj;
  }
  if (obj instanceof FieldValue || obj instanceof Date || typeof (obj as any).toMillis === 'function') {
    return obj;
  }
  if (Array.isArray(obj)) {
    return obj.map((item) => cleanFirestoreData(item)).filter((item) => item !== undefined);
  }
  const clean: Record<string, any> = {};
  for (const [key, val] of Object.entries(obj)) {
    if (val !== undefined) {
      if (val !== null && typeof val === 'object' && !(val instanceof FieldValue) && !(val instanceof Date) && typeof (val as any).toMillis !== 'function') {
        clean[key] = cleanFirestoreData(val);
      } else {
        clean[key] = val;
      }
    }
  }
  return clean;
}

/**
 * Safe Firestore writer wrappers that guarantee NO 'undefined' is ever passed to Firestore.
 */
export const setDoc = (reference: any, data: any, options?: any) => {
  const cleaned = cleanFirestoreData(data);
  return options ? rawSetDoc(reference, cleaned, options) : rawSetDoc(reference, cleaned);
};

export const updateDoc = (reference: any, ...args: any[]) => {
  if (typeof args[0] === 'string') {
    return (rawUpdateDoc as any)(reference, ...args);
  }
  const cleaned = cleanFirestoreData(args[0]);
  return (rawUpdateDoc as any)(reference, cleaned);
};

export const addDoc = (reference: any, data: any) => {
  const cleaned = cleanFirestoreData(data);
  return rawAddDoc(reference, cleaned);
};

// Health check test connection document
export async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error("Please check your Firebase configuration.");
    }
  }
}

if (typeof window !== 'undefined') {
  void testConnection();
}

export {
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
  deleteDoc,
  collection,
  getDocs,
  query,
  where,
  orderBy,
  limit,
  onSnapshot,
  serverTimestamp,
  arrayUnion,
  arrayRemove,
  increment,
  ref,
  uploadBytes,
  getDownloadURL,
  uploadString,
  deleteField,
  runTransaction,
  writeBatch,
  FieldValue,
  type User
};

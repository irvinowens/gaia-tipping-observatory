import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, User } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import firebaseConfig from './firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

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
    authenticated: boolean;
    isAnonymous?: boolean | null;
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const u = auth.currentUser;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      authenticated: Boolean(u),
      isAnonymous: u?.isAnonymous ?? null,
    },
  };
  console.error('Firestore Error:', errInfo.operationType, errInfo.path);
  throw new Error(errInfo.error);
}

export async function signInWithGooglePopup(): Promise<{ user: User | null; fallbackUrl?: string; error?: string }> {
  const standaloneUrl = new URL(window.location.href);
  if (standaloneUrl.hostname === '127.0.0.1') {
    standaloneUrl.hostname = 'localhost';
    window.location.replace(standaloneUrl.toString());
    return { user: null };
  }
  const safeFallback =
    standaloneUrl.protocol === 'https:' || standaloneUrl.protocol === 'http:'
      ? standaloneUrl.toString()
      : undefined;

  try {
    const provider = new GoogleAuthProvider();
    const res = await signInWithPopup(auth, provider);
    return { user: res.user };
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code || '';
    const isIframe = window.self !== window.top;
    if (
      isIframe ||
      code === 'auth/popup-blocked' ||
      code === 'auth/popup-closed-by-user' ||
      code === 'auth/cancelled-popup-request' ||
      code === 'auth/unauthorized-domain'
    ) {
      return {
        user: null,
        fallbackUrl: safeFallback,
        error: 'Popup sign-in was blocked or restricted in this preview.',
      };
    }
    return { user: null, error: err instanceof Error ? err.message : String(err) };
  }
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

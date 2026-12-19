import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  memoryLocalCache,
  getFirestore,
  doc,
  getDocFromServer,
  type FirestoreSettings,
} from 'firebase/firestore';
import { firebaseClientConfig as firebaseConfig } from './config/firebaseRuntimeConfig';

const app = initializeApp(firebaseConfig);

let dbInstance: ReturnType<typeof getFirestore>;
const isBrowser = typeof window !== 'undefined' && typeof document !== 'undefined';

// Check if running inside a mobile App/WebView (e.g., Cordova, Capacitor, native Android WebView)
const cap = isBrowser ? (window as any).Capacitor : null;
const isCapacitorNative = Boolean(
  cap && typeof cap.isNativePlatform === 'function' && cap.isNativePlatform(),
);
const isWebView =
  isBrowser &&
  (window.location.protocol === 'file:' ||
    window.location.protocol === 'capacitor:' ||
    window.location.protocol === 'ionic:' ||
    isCapacitorNative ||
    Boolean((window as any).cordova) ||
    navigator.userAgent.includes('wv') ||
    (navigator.userAgent.includes('Android') && navigator.userAgent.includes('Version/')));

const dbId =
  firebaseConfig.firestoreDatabaseId && firebaseConfig.firestoreDatabaseId !== '(default)'
    ? firebaseConfig.firestoreDatabaseId
    : undefined;

const isIframe =
  isBrowser &&
  (() => {
    try {
      return window.self !== window.top;
    } catch {
      return true;
    }
  })();

if (isBrowser) {
  // Force classic XHR HTTP long polling across browser environments (especially iframes, WebViews, and mobile networks)
  // to avoid chunked stream buffering and 10-second WebChannel auto-detection timeouts.
  const transportOptions = {
    experimentalForceLongPolling: true,
    useFetchStreams: false,
  } as FirestoreSettings;

  const preferMemoryCache = isWebView || isIframe;

  try {
    const localCache = preferMemoryCache
      ? memoryLocalCache()
      : persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        });
    dbInstance = initializeFirestore(
      app,
      {
        ...transportOptions,
        localCache,
      },
      dbId,
    );
  } catch {
    try {
      dbInstance = initializeFirestore(
        app,
        {
          ...transportOptions,
          localCache: memoryLocalCache(),
        },
        dbId,
      );
    } catch {
      dbInstance = getFirestore(app, dbId);
    }
  }
} else {
  dbInstance = getFirestore(app, dbId);
}

export const db = dbInstance;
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

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// Validate connection to Firestore after boot critical UI queries complete (non-blocking)
if (isBrowser) {
  setTimeout(() => {
    void getDocFromServer(doc(db, 'globalSettings', 'app')).catch((error) => {
      if (error instanceof Error && error.message.includes('the client is offline')) {
        console.warn('Firestore boot check: client is currently offline, relying on local cache.');
      }
    });
  }, 6000);
}

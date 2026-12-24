import { Capacitor } from '@capacitor/core';
import { PushNotifications, type Token, type PushNotificationSchema, type ActionPerformed } from '@capacitor/push-notifications';
import { doc, setDoc, deleteDoc, serverTimestamp } from 'firebase/firestore';
import { onAuthStateChanged } from 'firebase/auth';
import { auth, db } from '../firebase';
import { listService } from './listService';
import { mangaListService } from './mangaListService';
import {
  getNotificationPreferences,
  NOTIFICATION_PREFS_CHANGED_EVENT,
} from '../utils/appPreferences';
import { getEffectivePermanentApiUrl, resolveApiBaseHost } from '../utils/apiUrl';
import { ensureNotificationChannel } from '../utils/systemPermissions';

const FCM_TOKEN_STORAGE_KEY = 'otaku_fcm_token_v1';
const FCM_PREV_TOKEN_STORAGE_KEY = 'otaku_fcm_prev_token_v1';
const FCM_TRACKED_TOPICS_KEY = 'otaku_fcm_tracked_topics_v1';
const FCM_SERVER_STATUS_KEY = 'otaku_fcm_server_status_v1';
const FCM_TOPICS_VERIFIED_KEY = 'otaku_fcm_topics_ok_v1';
export const FCM_STATUS_CHANGED_EVENT = 'otaku:fcm-status-changed';

export interface FcmClientStatus {
  nativePlatform: boolean;
  hasToken: boolean;
  tokenPreview: string;
  serverConfigured: boolean;
  topicsVerified: boolean;
  lastError: string | null;
}

let cachedFcmToken: string =
  typeof window !== 'undefined' ? localStorage.getItem(FCM_TOKEN_STORAGE_KEY) || '' : '';
let cachedServerConfigured: boolean =
  typeof window !== 'undefined'
    ? localStorage.getItem(FCM_SERVER_STATUS_KEY) === '1'
    : false;
let cachedTopicsVerified: boolean =
  typeof window !== 'undefined'
    ? localStorage.getItem(FCM_TOPICS_VERIFIED_KEY) === '1'
    : false;
let cachedLastError: string | null = null;
let listenersBound = false;
let syncInFlight: Promise<void> | null = null;

function emitFcmStatusChanged(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(FCM_STATUS_CHANGED_EVENT, { detail: getFcmClientStatus() }));
  }
}

function hashTokenDocId(token: string): string {
  let h1 = 2166136261;
  let h2 = 5381;
  for (let i = 0; i < token.length; i++) {
    const c = token.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 16777619);
    h2 = (h2 * 33) ^ c;
  }
  return `dev_${(h1 >>> 0).toString(16)}_${(h2 >>> 0).toString(16)}`;
}

async function fetchEdgePushApi(path: string, init?: RequestInit): Promise<Response | null> {
  const candidates = new Set<string>();
  const permanentHost = getEffectivePermanentApiUrl();
  const resolvedHost = resolveApiBaseHost();
  if (permanentHost) candidates.add(permanentHost.replace(/\/+$/, ''));
  if (resolvedHost) candidates.add(resolvedHost.replace(/\/+$/, ''));
  if (!Capacitor.isNativePlatform() && typeof window !== 'undefined' && window.location.origin.startsWith('http')) {
    candidates.add(window.location.origin.replace(/\/+$/, ''));
  }

  let fallbackRes: Response | null = null;
  for (const cleanBase of candidates) {
    try {
      if (!cleanBase) continue;
      const res = await fetch(`${cleanBase}${path}`, init);
      if (res.ok) {
        if (path !== '/api/push/status') {
          const clone: any = await res.clone().json().catch(() => null);
          if (clone?.fcmUnconfigured) {
            fallbackRes = res;
            continue;
          }
        }
        return res;
      }
      if (res.status === 400 || res.status === 401 || res.status === 403) {
        fallbackRes = res;
        continue;
      }
    } catch {}
  }
  return fallbackRes;
}

export async function refreshFcmServerStatus(): Promise<boolean> {
  try {
    const res = await fetchEdgePushApi('/api/push/status', { method: 'GET' });
    if (!res) return cachedServerConfigured;
    const json: any = await res.json().catch(() => null);
    const configured = Boolean(json?.configured);
    cachedServerConfigured = configured;
    if (typeof window !== 'undefined') {
      localStorage.setItem(FCM_SERVER_STATUS_KEY, configured ? '1' : '0');
    }
    emitFcmStatusChanged();
    return configured;
  } catch {
    return cachedServerConfigured;
  }
}

export function isFcmPushActiveOnDevice(): boolean {
  return (
    Capacitor.isNativePlatform() &&
    Boolean(cachedFcmToken) &&
    cachedServerConfigured &&
    cachedTopicsVerified
  );
}

export function getFcmClientStatus(): FcmClientStatus {
  return {
    nativePlatform: Capacitor.isNativePlatform(),
    hasToken: Boolean(cachedFcmToken),
    tokenPreview: cachedFcmToken ? `${cachedFcmToken.slice(0, 12)}...` : '',
    serverConfigured: cachedServerConfigured,
    topicsVerified: cachedTopicsVerified,
    lastError: cachedLastError,
  };
}

const TRACKED_TOPIC_PREFIX = 'otaku_trk_';

function computeLocalTrackedMediaTopic(titleOrId: string): string | null {
  const clean = String(titleOrId || '')
    .toLowerCase()
    .replace(/\s*\(?\s*الحلقة\s*\d+[\d.]*\s*\)?\s*/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, '')
    .trim();
  if (!clean) return null;
  let h = 2166136261;
  for (let i = 0; i < clean.length; i++) {
    h ^= clean.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `${TRACKED_TOPIC_PREFIX}${(h >>> 0).toString(16)}`;
}

async function collectTrackedTitlesForUser(uid: string | null): Promise<{
  trackedAnimeTitles: string[];
  trackedMangaTitles: string[];
  animeLoaded: boolean;
  mangaLoaded: boolean;
}> {
  if (!uid) {
    return {
      trackedAnimeTitles: [],
      trackedMangaTitles: [],
      animeLoaded: true,
      mangaLoaded: true,
    };
  }
  const animeTitles: string[] = [];
  const mangaTitles: string[] = [];
  let animeLoaded = false;
  let mangaLoaded = false;

  try {
    let animeEntries = listService.peekAnimeEntries(uid);
    if (animeEntries === null) {
      animeEntries = await listService.getAnimeEntries(uid);
    }
    animeLoaded = Array.isArray(animeEntries);
    for (const e of animeEntries || []) {
      if (e.status === 'watching' || e.status === 'plan_to_watch' || e.isFavorite) {
        if (e.title) animeTitles.push(e.title);
      }
    }
  } catch {}

  try {
    let mangaEntries = mangaListService.peekMangaEntries(uid);
    if (mangaEntries === null) {
      mangaEntries = await mangaListService.getMangaEntries(uid);
    }
    mangaLoaded = Array.isArray(mangaEntries);
    for (const e of mangaEntries || []) {
      if (e.status === 'watching' || e.status === 'plan_to_watch' || e.isFavorite) {
        if (e.title) mangaTitles.push(e.title);
      }
    }
  } catch {}

  return {
    trackedAnimeTitles: Array.from(new Set(animeTitles)).slice(0, 10),
    trackedMangaTitles: Array.from(new Set(mangaTitles)).slice(0, 10),
    animeLoaded,
    mangaLoaded,
  };
}

export async function syncFcmTokenAndTopics(overrideToken?: string): Promise<void> {
  const token = (overrideToken || cachedFcmToken || '').trim();
  if (!token || !Capacitor.isNativePlatform()) return;

  if (syncInFlight) {
    return syncInFlight;
  }

  syncInFlight = (async () => {
    try {
      const prefs = getNotificationPreferences();
      const uid = auth.currentUser?.uid || null;

      // 1. Persist device token securely under /users/{uid}/fcmTokens/{tokenId} and clean up rotated token
      if (uid && auth.currentUser?.uid === uid) {
        try {
          const prevToken =
            typeof window !== 'undefined'
              ? (localStorage.getItem(FCM_PREV_TOKEN_STORAGE_KEY) || '').trim()
              : '';
          if (prevToken && prevToken !== token) {
            const oldDocId = hashTokenDocId(prevToken);
            void deleteDoc(doc(db, 'users', uid, 'fcmTokens', oldDocId)).catch(() => {});
          }
          const docId = hashTokenDocId(token);
          await setDoc(
            doc(db, 'users', uid, 'fcmTokens', docId),
            {
              token,
              platform: 'android',
              userId: uid,
              episodesScope: prefs.episodes,
              mangaScope: prefs.manga,
              systemEnabled: prefs.systemEnabled,
              soundAndVibrate: prefs.soundAndVibrate,
              updatedAt: serverTimestamp(),
            },
            { merge: true },
          );
          if (typeof window !== 'undefined') {
            localStorage.setItem(FCM_PREV_TOKEN_STORAGE_KEY, token);
          }
        } catch {}
      }

      // 2. Register topic subscriptions via Cloudflare Worker FCM engine
      const { trackedAnimeTitles, trackedMangaTitles, animeLoaded, mangaLoaded } =
        await collectTrackedTitlesForUser(uid);
      let prevTopics: string[] = [];
      try {
        prevTopics = JSON.parse(localStorage.getItem(FCM_TRACKED_TOPICS_KEY) || '[]');
        if (!Array.isArray(prevTopics)) prevTopics = [];
      } catch {
        prevTopics = [];
      }

      const activeTrackedTopics = new Set(
        [
          ...(prefs.systemEnabled && prefs.episodes === 'tracked' ? trackedAnimeTitles : []),
          ...(prefs.systemEnabled && prefs.manga === 'tracked' ? trackedMangaTitles : []),
        ]
          .map((t) => computeLocalTrackedMediaTopic(t))
          .filter((t): t is string => Boolean(t)),
      );
      const canPruneTracked =
        (!prefs.systemEnabled || prefs.episodes !== 'tracked' || animeLoaded) &&
        (!prefs.systemEnabled || prefs.manga !== 'tracked' || mangaLoaded);
      const untrackedTopics = canPruneTracked
        ? prevTopics.filter((t) => typeof t === 'string' && t.startsWith(TRACKED_TOPIC_PREFIX) && !activeTrackedTopics.has(t))
        : [];

      const res = await fetchEdgePushApi('/api/push/register-device', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fcmToken: token,
          platform: 'android',
          systemEnabled: prefs.systemEnabled,
          episodesScope: prefs.episodes,
          mangaScope: prefs.manga,
          systemBroadcasts: prefs.systemBroadcasts,
          trackedAnimeTitles,
          trackedMangaTitles,
          untrackedTopics,
        }),
      });

      if (res) {
        const json: any = await res.json().catch(() => null);
        if (json?.fcmUnconfigured) {
          cachedServerConfigured = false;
          cachedTopicsVerified = false;
          localStorage.setItem(FCM_SERVER_STATUS_KEY, '0');
          localStorage.setItem(FCM_TOPICS_VERIFIED_KEY, '0');
        } else if (json?.success && json?.topicsVerified !== false) {
          cachedServerConfigured = true;
          cachedTopicsVerified = true;
          cachedLastError = null;
          localStorage.setItem(FCM_SERVER_STATUS_KEY, '1');
          localStorage.setItem(FCM_TOPICS_VERIFIED_KEY, '1');
          if (Array.isArray(json.subscribedTrackedTopics)) {
            const mergedTopics = canPruneTracked
              ? json.subscribedTrackedTopics
              : Array.from(new Set([...prevTopics, ...json.subscribedTrackedTopics]));
            localStorage.setItem(
              FCM_TRACKED_TOPICS_KEY,
              JSON.stringify(mergedTopics),
            );
          }
        } else {
          cachedTopicsVerified = false;
          cachedLastError = json?.message || 'لم يكتمل تسجيل قنوات الإشعارات بعد.';
          localStorage.setItem(FCM_TOPICS_VERIFIED_KEY, '0');
        }
      } else {
        cachedTopicsVerified = false;
        localStorage.setItem(FCM_TOPICS_VERIFIED_KEY, '0');
      }
      emitFcmStatusChanged();
    } finally {
      syncInFlight = null;
    }
  })();

  return syncInFlight;
}

export async function requestFcmPushRegistration(): Promise<boolean> {
  if (typeof window === 'undefined' || !Capacitor.isNativePlatform()) return false;
  try {
    await ensureNotificationChannel();
    let perm = await PushNotifications.checkPermissions();
    if (perm.receive !== 'granted') {
      perm = await PushNotifications.requestPermissions();
    }
    if (perm.receive !== 'granted') {
      return false;
    }
    await PushNotifications.register();
    return true;
  } catch (err: any) {
    cachedLastError = err?.message || 'Push registration unavailable';
    emitFcmStatusChanged();
    return false;
  }
}

export function initFcmPushEngine(options: {
  getUserId?: () => string | null;
  onNavigateLink?: (linkTo?: string, metadata?: any) => void;
  onForegroundPush?: (notif: {
    id: string;
    title: string;
    body: string;
    type: 'system' | 'episode' | 'anime' | 'manga' | 'tournament' | 'social' | 'reward' | 'activity';
    imageUrl?: string;
    linkTo?: string;
    metadata?: any;
  }) => void;
}): () => void {
  if (typeof window === 'undefined') return () => {};

  void refreshFcmServerStatus();

  if (!Capacitor.isNativePlatform()) {
    return () => {};
  }

  let disposed = false;
  const handles: Array<{ remove: () => Promise<void> }> = [];

  const handlePreferenceOrLibrarySync = () => {
    if (!disposed) {
      void syncFcmTokenAndTopics();
    }
  };

  const attachListeners = async () => {
    if (listenersBound) return;
    listenersBound = true;

    try {
      const regHandle = await PushNotifications.addListener('registration', (token: Token) => {
        if (disposed) return;
        const val = String(token?.value || '').trim();
        if (!val) return;
        cachedFcmToken = val;
        cachedLastError = null;
        localStorage.setItem(FCM_TOKEN_STORAGE_KEY, val);
        emitFcmStatusChanged();
        void syncFcmTokenAndTopics(val);
      });
      handles.push(regHandle);

      const errHandle = await PushNotifications.addListener('registrationError', (err: any) => {
        if (disposed) return;
        cachedLastError = String(err?.error || err?.message || 'FCM registration error');
        emitFcmStatusChanged();
      });
      handles.push(errHandle);

      const RECENT_PUSH_STORAGE_KEY = 'otaku_recent_push_ids_v1';
      const RECENT_PUSH_TTL_MS = 6 * 60 * 60 * 1000;
      const recentForegroundIds = new Map<string, number>();
      try {
        const stored = JSON.parse(localStorage.getItem(RECENT_PUSH_STORAGE_KEY) || '{}');
        const initNow = Date.now();
        if (stored && typeof stored === 'object') {
          for (const [k, ts] of Object.entries(stored)) {
            if (typeof ts === 'number' && initNow - ts < RECENT_PUSH_TTL_MS) {
              recentForegroundIds.set(k, ts);
            }
          }
        }
      } catch {}

      const persistRecentPushIds = () => {
        try {
          const obj: Record<string, number> = {};
          const entries = Array.from(recentForegroundIds.entries())
            .sort((a, b) => b[1] - a[1])
            .slice(0, 80);
          for (const [k, ts] of entries) obj[k] = ts;
          localStorage.setItem(RECENT_PUSH_STORAGE_KEY, JSON.stringify(obj));
        } catch {}
      };

      const recvHandle = await PushNotifications.addListener(
        'pushNotificationReceived',
        (notification: PushNotificationSchema) => {
          if (disposed) return;
          const data = (notification?.data || {}) as Record<string, any>;
          const title = String(notification?.title || data.title || 'إشعار جديد');
          const body = String(notification?.body || data.body || '');
          const rawNotifId = String(data.notifId || notification?.id || '');
          const dedupeKey = rawNotifId || `${title}:${String(data.linkTo || '')}`;
          const now = Date.now();
          const prevTs = recentForegroundIds.get(dedupeKey);
          if (prevTs && now - prevTs < RECENT_PUSH_TTL_MS) {
            return;
          }
          recentForegroundIds.set(dedupeKey, now);
          if (recentForegroundIds.size > 80) {
            for (const [k, ts] of recentForegroundIds.entries()) {
              if (now - ts > RECENT_PUSH_TTL_MS) recentForegroundIds.delete(k);
            }
          }
          persistRecentPushIds();

          let metadata: any;
          if (typeof data.metadataJson === 'string' && data.metadataJson) {
            try {
              metadata = JSON.parse(data.metadataJson);
            } catch {}
          }
          const ch = String(data.channelId || '');
          const type =
            ch === 'animemod_episodes'
              ? String(data.linkTo || '').includes('manga')
                ? 'manga'
                : 'episode'
              : ch === 'animemod_social'
              ? 'social'
              : 'system';

          const payload = {
            id: rawNotifId || `fcm_${now}`,
            title,
            body,
            type: type as any,
            imageUrl: typeof data.imageUrl === 'string' ? data.imageUrl : undefined,
            linkTo: typeof data.linkTo === 'string' ? data.linkTo : 'notifications',
            metadata,
          };

          if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
            void import('../utils/systemPermissions')
              .then(({ dispatchNativeSystemNotification }) =>
                dispatchNativeSystemNotification({
                  id: payload.id,
                  title: payload.title,
                  body: payload.body,
                  imageUrl: payload.imageUrl,
                  tag: payload.id,
                  channel:
                    ch === 'animemod_episodes'
                      ? 'episodes'
                      : ch === 'animemod_social'
                      ? 'social'
                      : 'system',
                  extra: { linkTo: payload.linkTo, metadata: payload.metadata, notifId: rawNotifId },
                  onClick: () => options.onNavigateLink?.(payload.linkTo, payload.metadata),
                }),
              )
              .catch(() => {});
          } else if (options.onForegroundPush) {
            options.onForegroundPush(payload);
          } else {
            window.dispatchEvent(new CustomEvent('otaku:local-episode-toast', { detail: payload }));
          }
        },
      );
      handles.push(recvHandle);

      const actHandle = await PushNotifications.addListener(
        'pushNotificationActionPerformed',
        (action: ActionPerformed) => {
          if (disposed) return;
          const data = (action?.notification?.data || {}) as Record<string, any>;
          let metadata: any;
          if (typeof data.metadataJson === 'string' && data.metadataJson) {
            try {
              metadata = JSON.parse(data.metadataJson);
            } catch {}
          }
          const notifId = data.notifId ? String(data.notifId) : '';
          const uid = options.getUserId?.() || auth.currentUser?.uid || null;
          if (notifId && uid && !notifId.includes(':')) {
            void import('./notificationsService')
              .then(({ notificationsService }) => notificationsService.markAsRead(uid, notifId))
              .catch(() => {});
          }
          const linkTo = typeof data.linkTo === 'string' ? data.linkTo : 'notifications';
          options.onNavigateLink?.(linkTo, metadata);
        },
      );
      handles.push(actHandle);
    } catch {}
  };

  void attachListeners().then(async () => {
    if (disposed) return;
    try {
      const prefs = getNotificationPreferences();
      const perm = await PushNotifications.checkPermissions();
      if (prefs.systemEnabled && perm.receive === 'granted') {
        await ensureNotificationChannel();
        await PushNotifications.register();
        if (cachedFcmToken) {
          void syncFcmTokenAndTopics(cachedFcmToken);
        }
      }
    } catch {}
  });

  const unsubscribeAuth = onAuthStateChanged(auth, (user) => {
    if (user && !disposed && cachedFcmToken) {
      void syncFcmTokenAndTopics();
    }
  });

  let lastUnverifiedRetryAt = 0;
  const retryUnverifiedTopics = () => {
    if (disposed || cachedTopicsVerified || !cachedFcmToken) return;
    const now = Date.now();
    if (now - lastUnverifiedRetryAt < 60_000) return;
    const prefs = getNotificationPreferences();
    if (!prefs.systemEnabled) return;
    lastUnverifiedRetryAt = now;
    void syncFcmTokenAndTopics();
  };
  const handleVisibilityRetry = () => {
    if (document.visibilityState === 'visible') retryUnverifiedTopics();
  };

  window.addEventListener(NOTIFICATION_PREFS_CHANGED_EVENT, handlePreferenceOrLibrarySync);
  window.addEventListener('otaku:library-updated', handlePreferenceOrLibrarySync);
  window.addEventListener('manga-library-updated', handlePreferenceOrLibrarySync);
  window.addEventListener('online', retryUnverifiedTopics);
  document.addEventListener('visibilitychange', handleVisibilityRetry);

  return () => {
    disposed = true;
    listenersBound = false;
    unsubscribeAuth();
    window.removeEventListener(NOTIFICATION_PREFS_CHANGED_EVENT, handlePreferenceOrLibrarySync);
    window.removeEventListener('otaku:library-updated', handlePreferenceOrLibrarySync);
    window.removeEventListener('manga-library-updated', handlePreferenceOrLibrarySync);
    window.removeEventListener('online', retryUnverifiedTopics);
    document.removeEventListener('visibilitychange', handleVisibilityRetry);
    for (const h of handles) {
      h.remove().catch(() => {});
    }
  };
}

export async function sendRemoteUserPushNotification(
  recipientId: string,
  payload: {
    title: string;
    body: string;
    type?: string;
    imageUrl?: string;
    linkTo?: string;
    notifId?: string;
    metadata?: Record<string, any>;
  },
): Promise<void> {
  if (typeof window === 'undefined') return;
  const user = auth.currentUser;
  if (!user || !recipientId || recipientId === user.uid) return;
  try {
    const idToken = await user.getIdToken();
    await fetchEdgePushApi('/api/push/notify-user', {
      method: 'POST',
      keepalive: true,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        recipientId,
        ...payload,
      }),
    });
  } catch {}
}

export async function sendRemoteBroadcastPushNotification(payload: {
  title: string;
  body: string;
  imageUrl?: string;
  linkTo?: string;
  notifId?: string;
  urgent?: boolean;
  metadata?: Record<string, any>;
}): Promise<void> {
  if (typeof window === 'undefined') return;
  const user = auth.currentUser;
  if (!user) return;
  try {
    const idToken = await user.getIdToken();
    await fetchEdgePushApi('/api/push/broadcast', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify(payload),
    });
  } catch {}
}

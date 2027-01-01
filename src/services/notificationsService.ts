import { db, auth } from '../firebase';
import { collection, doc, query, getDocs, setDoc, deleteDoc, updateDoc, serverTimestamp, orderBy, limit } from 'firebase/firestore';
import { OperationType, handleFirestoreError } from '../firebaseUtils';
import {
  sendRemoteBroadcastPushNotification,
  sendRemoteUserPushNotification,
} from './fcmPushService';

export interface AppNotification {
  id: string;
  title: string;
  body: string;
  type: 'system' | 'episode' | 'anime' | 'manga' | 'tournament' | 'social' | 'reward' | 'download' | 'activity';
  imageUrl?: string;
  linkTo?: string; // a route or id to navigate to
  createdAt: any;
  read?: boolean;
  metadata?: any;
  isGlobal?: boolean;
  isEphemeral?: boolean;
}

export interface InstantBannerInput {
  id?: string;
  title: string;
  body: string;
  type?: AppNotification['type'];
  imageUrl?: string;
  linkTo?: string;
  metadata?: any;
}

const EPHEMERAL_ACTIVITY_PATTERNS: RegExp[] = [
  /شاهدت\s*الحلقة/i,
  /تم\s*تسجيل\s*مشاهدة/i,
  /تم\s*تسجيل\s*قراءة/i,
  /أكملت\s*(?:الأنمي|مشاهدة|المانجا)/i,
  /حصلت\s*على\s*\+?\d+.*(?:XP|كوينز|نقطة)/i,
  /ربحت\s*\+?\d+.*(?:XP|كوينز)/i,
  /تسجيل\s*حضور\s*يومي/i,
  /المهمة\s*اليومية/i,
  /إنجاز\s*مميز/i,
  /تذكرة\s*الموسم/i,
  /تم\s*تفعيل\s*كود\s*الهدية/i,
  /استرداد\s*كود/i,
  /ترقية\s*للمستوى/i,
  /كوينز\s*ونقاط\s*مكتسبة/i,
  /نقاط\s*خبرة\s*مكتسبة/i,
];

export function isEphemeralSelfActivityNotification(notif: any): boolean {
  if (!notif) return false;
  if (notif.isGlobal || notif.metadata?.fromAdmin || notif.metadata?.isStoreGift) return false;

  const title = String(notif.title || '');
  if (
    title.includes('هدية من المتجر') ||
    title.includes('هدية جماعية') ||
    title.includes('المقترح') ||
    title.includes('التوصية') ||
    title.includes('مكافأة من الإدارة')
  ) {
    return false;
  }

  if (notif.isEphemeral === true || notif.metadata?.isSelfActivity === true) {
    return true;
  }

  const type = String(notif.type || '').toLowerCase();
  if (type === 'activity' || type === 'xp' || type === 'self') {
    return true;
  }

  const combinedText = `${title} ${notif.body || ''}`;
  return EPHEMERAL_ACTIVITY_PATTERNS.some((rx) => rx.test(combinedText));
}

export function isReleaseAlertNotification(notif: any): boolean {
  if (!notif || notif.isGlobal) return false;
  const type = String(notif.type || '').toLowerCase();
  return type === 'episode' || type === 'anime' || type === 'manga';
}

export function emitInstantBanner(banner: InstantBannerInput): void {
  if (typeof window === 'undefined') return;
  const id =
    banner.id || `instant_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  window.dispatchEvent(
    new CustomEvent('otaku:local-episode-toast', {
      detail: {
        id,
        title: banner.title,
        body: banner.body,
        type: banner.type || 'activity',
        imageUrl: banner.imageUrl,
        linkTo: banner.linkTo,
        metadata: banner.metadata,
        isEphemeral: true,
      },
    }),
  );
}

export interface ResolvedNotificationTarget {
  route: string;
  params?: Record<string, any>;
  isTab?: boolean;
}

export function resolveNotificationTarget(
  linkTo?: string,
  metadata?: any,
): ResolvedNotificationTarget | null {
  if (!linkTo && !metadata?.animeId && !metadata?.mangaId) return null;
  const raw = String(linkTo || '').trim();

  if (raw.startsWith('admin:')) {
    const tab = raw.slice('admin:'.length) || 'reports';
    return { route: 'admin', params: { initialTab: tab } };
  }
  if (raw === 'support_suggestions') {
    return { route: 'support_suggestions' };
  }
  if (raw === 'rewards') {
    return { route: 'rewards' };
  }
  if (raw === 'downloads') {
    return { route: 'downloads' };
  }
  if (raw === 'notifications') {
    return { route: 'notifications' };
  }
  if (raw === 'recent_episodes') {
    return { route: 'recent_episodes' };
  }
  if (raw === 'manga_hub') {
    return { route: 'manga_hub' };
  }
  if (
    raw === 'tournaments' ||
    raw === 'suggestions_hub' ||
    raw === 'games' ||
    raw === 'leaderboard' ||
    raw.startsWith('arena_room:')
  ) {
    return null;
  }
  if (raw === 'community') {
    return { route: 'community', isTab: true };
  }
  if (raw.startsWith('community_post:')) {
    const postId = raw.slice('community_post:'.length).trim() || String(metadata?.postId || '').trim();
    if (postId) {
      return { route: 'community', isTab: true, params: { initialTab: 'feed', focusPostId: postId } };
    }
    return { route: 'community', isTab: true };
  }
  if (raw.startsWith('other_profile:')) {
    const userId = raw.slice('other_profile:'.length).trim() || String(metadata?.userId || '').trim();
    if (userId) {
      return { route: 'other_profile', params: { userId } };
    }
  }
  if (raw.startsWith('comment_view')) {
    const rest = raw.slice('comment_view:'.length);
    // Support comment_view:animeId:commentId, comment_view:manga:mangaId:commentId, and comment_view:m:mangaId:ch:1:commentId
    if (rest.startsWith('m:') || rest.startsWith('manga:')) {
      const parts = rest.split(':');
      const mangaId = parts[1] || metadata?.mangaId;
      const commentId = metadata?.commentId || (parts.length > 2 ? parts[parts.length - 1] : undefined);
      if (mangaId) {
        return { route: 'manga_details', params: { id: mangaId, focusCommentId: commentId } };
      }
    }
    const parts = raw.split(':');
    const animeId = parts[1] || metadata?.animeId;
    const commentId = parts[2] || metadata?.commentId;
    if (animeId) {
      return { route: 'anime_comments', params: { animeId, focusCommentId: commentId } };
    }
  }
  if (raw.startsWith('manga_details')) {
    const parts = raw.split(':');
    const mangaId = parts[1] || metadata?.mangaId;
    if (mangaId) {
      return { route: 'manga_details', params: { id: mangaId } };
    }
  }
  if (raw.startsWith('anime_details')) {
    const rest = raw.slice('anime_details:'.length);
    if (rest.startsWith('m:') || rest.startsWith('manga:')) {
      const mangaId = rest.split(':')[1] || metadata?.mangaId;
      if (mangaId) {
        return { route: 'manga_details', params: { id: mangaId } };
      }
    }
    const parts = raw.split(':');
    const animeId = parts[1] || metadata?.animeId;
    if (animeId) {
      return { route: 'anime_details', params: { id: animeId } };
    }
  }
  if (raw.startsWith('watch_episode')) {
    const parts = raw.split(':');
    const animeId = parts[1] || metadata?.animeId;
    const epNum = parts[2] || metadata?.episodeNumber || '1';
    if (animeId) {
      return { route: 'anime_details', params: { id: animeId, autoplayEpisode: Number(epNum) || 1 } };
    }
  }
  if (metadata?.mangaId) {
    return { route: 'manga_details', params: { id: String(metadata.mangaId) } };
  }
  if (metadata?.animeId) {
    return { route: 'anime_details', params: { id: String(metadata.animeId) } };
  }
  return { route: 'home' };
}

// Optimization caches for highly scalable concurrent reads (+9999 users ready)
let globalNotifsCacheData: AppNotification[] = [];
let globalNotifsCacheExpireAt = 0;
let globalNotifsPromise: Promise<AppNotification[]> | null = null;

const userNotifsCache = new Map<string, { data: AppNotification[]; expireAt: number }>();
const userNotifsPromises = new Map<string, Promise<AppNotification[]>>();

function isPlainObject(val: unknown): val is Record<string, unknown> {
  if (!val || typeof val !== 'object') return false;
  const proto = Object.getPrototypeOf(val);
  return proto === Object.prototype || proto === null;
}

function sanitizeFirestoreData(value: unknown): any {
  if (value === undefined) return undefined;
  if (Array.isArray(value)) {
    return value
      .map((item) => sanitizeFirestoreData(item))
      .filter((item) => item !== undefined);
  }
  if (isPlainObject(value)) {
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (v === undefined) continue;
      const sanitized = sanitizeFirestoreData(v);
      if (sanitized !== undefined) {
        clean[k] = sanitized;
      }
    }
    return clean;
  }
  return value;
}

export const notificationsService = {
  peekGlobalNotificationsSync: (): AppNotification[] => {
    return globalNotifsCacheData.length > 0 ? globalNotifsCacheData : [];
  },

  peekUserNotificationsSync: (userId?: string): AppNotification[] => {
    if (!userId) return [];
    return userNotifsCache.get(userId)?.data || [];
  },

  getGlobalNotifications: async (): Promise<AppNotification[]> => {
    const now = Date.now();
    if (now < globalNotifsCacheExpireAt && globalNotifsCacheData.length > 0) {
      return globalNotifsCacheData;
    }

    if (!globalNotifsPromise) {
      globalNotifsPromise = (async () => {
        try {
          const q = query(collection(db, 'globalNotifications'), orderBy('createdAt', 'desc'), limit(20));
          const snap = await getDocs(q);
          const notifs: AppNotification[] = [];
          snap.forEach(d => {
            notifs.push({ id: d.id, ...d.data() } as AppNotification);
          });
          globalNotifsCacheData = notifs;
          globalNotifsCacheExpireAt = Date.now() + 60 * 1000; // Cache global notifications for 60 seconds
          return notifs;
        } catch(err) {
          console.error(err);
          return [];
        } finally {
          globalNotifsPromise = null;
        }
      })();
    }
    return globalNotifsPromise;
  },

  getUserNotifications: async (userId: string): Promise<AppNotification[]> => {
    if (!auth.currentUser || auth.currentUser.uid !== userId) {
      return [];
    }

    const now = Date.now();
    const cached = userNotifsCache.get(userId);
    if (cached && now < cached.expireAt) {
      return cached.data;
    }

    let activePromise = userNotifsPromises.get(userId);
    if (!activePromise) {
      activePromise = (async () => {
        try {
          const q = query(collection(db, 'users', userId, 'notifications'), orderBy('createdAt', 'desc'), limit(20));
          const snap = await getDocs(q);
          const notifs: AppNotification[] = [];
          snap.forEach(d => {
            const item = { id: d.id, ...d.data() } as AppNotification;
            if (!isEphemeralSelfActivityNotification(item) && !isReleaseAlertNotification(item)) {
              notifs.push(item);
            }
          });
          userNotifsCache.set(userId, { data: notifs, expireAt: Date.now() + 15 * 1000 }); // Cache for 15 seconds
          return notifs;
        } catch (err) {
          console.error(err);
          return [];
        } finally {
          userNotifsPromises.delete(userId);
        }
      })();
      userNotifsPromises.set(userId, activePromise);
    }
    return activePromise;
  },

  markAsRead: async (userId: string, notifId: string): Promise<void> => {
    if (!auth.currentUser || auth.currentUser.uid !== userId) return;
    try {
      await updateDoc(doc(db, 'users', userId, 'notifications', notifId), {
        read: true
      });
      // Invalidate user notifications cache
      userNotifsCache.delete(userId);
    } catch(err) {
      console.error(err);
    }
  },

  deleteUserNotification: async (userId: string, notifId: string): Promise<void> => {
    if (!auth.currentUser || auth.currentUser.uid !== userId) return;
    try {
      await deleteDoc(doc(db, 'users', userId, 'notifications', notifId));
      // Invalidate user notifications cache
      userNotifsCache.delete(userId);
    } catch(err) {
      console.error(err);
    }
  },

  clearAllUserNotifications: async (userId: string): Promise<void> => {
    if (!auth.currentUser || auth.currentUser.uid !== userId) return;
    try {
      const q = query(collection(db, 'users', userId, 'notifications'));
      const snap = await getDocs(q);
      const promises = snap.docs.map(d => deleteDoc(d.ref));
      await Promise.all(promises);
      // Invalidate user notifications cache
      userNotifsCache.delete(userId);
    } catch(err) {
      console.error(err);
    }
  },

  // Admin function to send a global notification
  createGlobalNotification: async (notif: Omit<AppNotification, 'id' | 'createdAt' | 'read'>): Promise<void> => {
    if (!auth.currentUser) return;
    try {
      const dRef = doc(collection(db, 'globalNotifications'));
      const cleanNotif = sanitizeFirestoreData(notif) || {};
      await setDoc(dRef, {
        ...cleanNotif,
        createdAt: serverTimestamp()
      });
      // Invalidate global notifications cache
      globalNotifsCacheExpireAt = 0;

      // Dispatch real FCM topic push immediately via Cloudflare Worker
      void sendRemoteBroadcastPushNotification({
        title: String(cleanNotif.title || notif.title || ''),
        body: String(cleanNotif.body || notif.body || ''),
        imageUrl: cleanNotif.imageUrl || notif.imageUrl,
        linkTo: cleanNotif.linkTo || notif.linkTo,
        notifId: dRef.id,
        urgent: Boolean(cleanNotif.metadata?.urgent),
        metadata: cleanNotif.metadata,
      }).catch(() => {});
    } catch(err: any) {
      if (err?.code === 'permission-denied' || String(err).includes('permission')) {
        console.warn("Skipping global notification creation: unauthorized user.");
      } else {
        handleFirestoreError(err, OperationType.WRITE, 'globalNotifications');
      }
    }
  },

  // Create a user-specific notification (self-activity / coins / XP / watch-read confirmations become ephemeral instant banners only)
  createUserNotification: async (
    userId: string,
    notif: Omit<AppNotification, 'id' | 'createdAt' | 'read'> & {
      dedupeKey?: string;
      dedupeCooldownMs?: number;
    }
  ): Promise<void> => {
    if (!userId) return;
    try {
      if (isReleaseAlertNotification(notif)) {
        return;
      }
      if (isEphemeralSelfActivityNotification(notif)) {
        if (auth.currentUser?.uid === userId) {
          emitInstantBanner({
            title: notif.title,
            body: notif.body,
            type: notif.type,
            imageUrl: notif.imageUrl,
            linkTo: notif.linkTo,
            metadata: notif.metadata,
          });
        }
        return;
      }

      const { dedupeKey, dedupeCooldownMs, ...notifFields } = notif as any;
      if (dedupeKey && typeof window !== 'undefined') {
        const cooldown = Math.max(10_000, Number(dedupeCooldownMs || 30 * 60 * 1000));
        const storageKey = `otaku_notif_dedupe_${userId}_${String(dedupeKey).slice(0, 96)}`;
        try {
          const prevAt = Number(sessionStorage.getItem(storageKey) || localStorage.getItem(storageKey) || '0');
          if (prevAt > 0 && Date.now() - prevAt < cooldown) {
            return;
          }
          const nowStr = String(Date.now());
          sessionStorage.setItem(storageKey, nowStr);
          localStorage.setItem(storageKey, nowStr);
        } catch {}
      }

      const dRef = doc(collection(db, 'users', userId, 'notifications'));
      const enrichedNotif = dedupeKey
        ? {
            ...notifFields,
            metadata: {
              ...(notifFields.metadata && typeof notifFields.metadata === 'object' ? notifFields.metadata : {}),
              dedupeKey: String(dedupeKey).slice(0, 128),
            },
          }
        : notifFields;
      const cleanNotif = sanitizeFirestoreData(enrichedNotif) || {};
      const shouldPushNow = Boolean(auth.currentUser && auth.currentUser.uid !== userId);
      const pushPromise = shouldPushNow
        ? sendRemoteUserPushNotification(userId, {
            title: String(cleanNotif.title || notif.title || ''),
            body: String(cleanNotif.body || notif.body || ''),
            type: cleanNotif.type || notif.type,
            imageUrl: cleanNotif.imageUrl || notif.imageUrl,
            linkTo: cleanNotif.linkTo || notif.linkTo,
            notifId: dRef.id,
            metadata: cleanNotif.metadata,
          }).catch(() => {})
        : null;

      await setDoc(dRef, {
        ...cleanNotif,
        read: false,
        createdAt: serverTimestamp()
      });
      // Invalidate user notifications cache
      userNotifsCache.delete(userId);
      if (pushPromise) void pushPromise;
    } catch(err) {
      console.error("Error creating user notification:", err);
    }
  },

  clearGlobalCache: (): void => {
    globalNotifsCacheData = [];
    globalNotifsCacheExpireAt = 0;
    globalNotifsPromise = null;
  },

  clearUserCache: (userId?: string): void => {
    if (userId) {
      userNotifsCache.delete(userId);
      userNotifsPromises.delete(userId);
    } else {
      userNotifsCache.clear();
      userNotifsPromises.clear();
    }
  }
};

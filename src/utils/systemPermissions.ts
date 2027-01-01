import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { Filesystem } from '@capacitor/filesystem';
import { getNotificationPreferences } from './appPreferences';
import {
  getEffectivePermanentApiUrl,
  isRunningInAPKOrExternalShell,
  resolveAbsoluteApiUrlForExternalIntent,
} from './apiUrl';

export type UnifiedPermissionStatus = 'granted' | 'denied' | 'default' | 'unsupported';
export type NotificationChannelKind = 'episodes' | 'social' | 'system' | 'downloads';

export interface SystemPermissionsSummary {
  notifications: UnifiedPermissionStatus;
  storage: UnifiedPermissionStatus;
  media: UnifiedPermissionStatus;
}

const APP_PACKAGE_ID = 'com.otakuhub.app';
const SW_NOTIF_SCRIPT = './sw-notifications.js';
const ANDROID_SMALL_ICON_RES = 'ic_stat_otakumod';
const ANDROID_LARGE_ICON_RES = 'ic_notification_large';
const ANDROID_ICON_COLOR = '#FF1744';
const HOTLINK_PROTECTED_NOTIF_HOSTS = [
  'azoramoon',
  'azorafly',
  'fareeqx',
  'olympus',
  'teamx',
  'onma',
  '3asq',
  'mangadex',
  'weebcentral',
  'mangapill',
  'readdetectiveconan',
  'okanime',
  'anime4up',
  'witanime',
];

let channelInitialized = false;
let swRegisterPromise: Promise<ServiceWorkerRegistration | null> | null = null;

export function resolveNotificationAppIconUrl(): string {
  if (typeof window === 'undefined') {
    return `${getEffectivePermanentApiUrl()}/app_icon.png`;
  }
  const protocol = window.location.protocol;
  const host = window.location.hostname;
  if (
    Capacitor.isNativePlatform() ||
    isRunningInAPKOrExternalShell() ||
    (protocol !== 'http:' && protocol !== 'https:') ||
    (host === 'localhost' && !window.location.port)
  ) {
    return `${getEffectivePermanentApiUrl()}/app_icon.png`;
  }
  try {
    return new URL('app_icon.png', `${window.location.origin}/`).toString();
  } catch {
    return `${getEffectivePermanentApiUrl()}/app_icon.png`;
  }
}

export function resolveNotificationBadgeUrl(): string {
  if (typeof window === 'undefined') {
    return `${getEffectivePermanentApiUrl()}/notif_badge.png?v=4`;
  }
  const protocol = window.location.protocol;
  const host = window.location.hostname;
  if (
    Capacitor.isNativePlatform() ||
    isRunningInAPKOrExternalShell() ||
    (protocol !== 'http:' && protocol !== 'https:') ||
    (host === 'localhost' && !window.location.port)
  ) {
    return `${getEffectivePermanentApiUrl()}/notif_badge.png?v=4`;
  }
  try {
    return new URL('notif_badge.png?v=4', `${window.location.origin}/`).toString();
  } catch {
    return `${getEffectivePermanentApiUrl()}/notif_badge.png?v=4`;
  }
}

export function resolveNotificationImageUrl(rawUrl?: string | null): string | undefined {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return undefined;

  let candidate = trimmed;
  if (candidate.startsWith('/api/')) {
    candidate = resolveAbsoluteApiUrlForExternalIntent(candidate);
  } else if (candidate.startsWith('/')) {
    const baseOrigin =
      typeof window !== 'undefined' &&
      (window.location.protocol === 'http:' || window.location.protocol === 'https:') &&
      !isRunningInAPKOrExternalShell()
        ? window.location.origin
        : getEffectivePermanentApiUrl();
    candidate = `${baseOrigin.replace(/\/+$/, '')}${candidate}`;
  } else if (candidate.startsWith('./')) {
    const baseOrigin =
      typeof window !== 'undefined' &&
      (window.location.protocol === 'http:' || window.location.protocol === 'https:') &&
      !isRunningInAPKOrExternalShell()
        ? window.location.origin
        : getEffectivePermanentApiUrl();
    candidate = `${baseOrigin.replace(/\/+$/, '')}/${candidate.slice(2)}`;
  }

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return undefined;
    }
    if (/\/(app_icon|notif_badge)\.png$/i.test(parsed.pathname)) {
      return undefined;
    }
    const cleanUrl = parsed.toString();
    const hostLower = parsed.hostname.toLowerCase();
    const needsProxy =
      !parsed.pathname.includes('/api/manga/image-proxy') &&
      HOTLINK_PROTECTED_NOTIF_HOSTS.some((h) => hostLower.includes(h));
    if (needsProxy) {
      return resolveAbsoluteApiUrlForExternalIntent(
        `/api/manga/image-proxy?url=${encodeURIComponent(cleanUrl)}`,
      );
    }
    return cleanUrl;
  } catch {
    return undefined;
  }
}

function getNativeBridge(): any {
  return typeof window !== 'undefined' ? (window as any).AndroidNativeBridge : undefined;
}

function mapCapacitorState(state?: string | null): UnifiedPermissionStatus {
  if (!state) return 'default';
  if (state === 'granted') return 'granted';
  if (state === 'denied') return 'denied';
  return 'default';
}

function mapChannelId(channel?: NotificationChannelKind): string {
  switch (channel) {
    case 'episodes':
      return 'animemod_episodes';
    case 'social':
      return 'animemod_social';
    case 'downloads':
      return 'animemod_downloads';
    case 'system':
      return 'animemod_system';
    default:
      return 'animemod_alerts';
  }
}

export async function registerNotificationServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || Capacitor.isNativePlatform()) return null;
  if (!('serviceWorker' in navigator)) return null;

  if (!swRegisterPromise) {
    swRegisterPromise = (async () => {
      try {
        const existingRegs = await navigator.serviceWorker.getRegistrations().catch(() => []);
        const existing = existingRegs.find((r) => {
          const url = r.active?.scriptURL || r.waiting?.scriptURL || r.installing?.scriptURL || '';
          return url.includes('sw-notifications.js');
        });
        const reg =
          existing ||
          (await navigator.serviceWorker.register(SW_NOTIF_SCRIPT, {
            scope: './',
            updateViaCache: 'none',
          }));

        if (existing) {
          existing.update().catch(() => {});
        }

        if (!reg.active) {
          await Promise.race([
            navigator.serviceWorker.ready,
            new Promise((resolve) => setTimeout(resolve, 2500)),
          ]);
        }
        try {
          const anyReg = reg as any;
          if (anyReg?.periodicSync && typeof anyReg.periodicSync.register === 'function') {
            let canPeriodic = true;
            if (navigator.permissions?.query) {
              try {
                const perm = await navigator.permissions.query({
                  name: 'periodic-background-sync' as PermissionName,
                });
                canPeriodic = perm.state === 'granted';
              } catch {}
            }
            if (canPeriodic) {
              await anyReg.periodicSync.register('otaku-bg-releases', {
                minInterval: 15 * 60 * 1000,
              });
            }
          }
        } catch {}
        return reg;
      } catch {
        return null;
      }
    })();
  }

  return swRegisterPromise;
}

export async function checkSystemPermissionsStatus(): Promise<SystemPermissionsSummary> {
  const result: SystemPermissionsSummary = {
    notifications: 'default',
    storage: 'default',
    media: 'default',
  };

  if (typeof window === 'undefined') {
    return { notifications: 'unsupported', storage: 'unsupported', media: 'unsupported' };
  }

  // 1. Check native Android bridge snapshot if available
  let nativeSdkInt = 0;
  let hasNativeStorageSnap = false;
  let hasSafFolder = false;
  try {
    const bridge = getNativeBridge();
    if (bridge?.getPermissionsSnapshot) {
      const snap = JSON.parse(String(bridge.getPermissionsSnapshot()));
      if (snap?.notifications) result.notifications = mapCapacitorState(snap.notifications);
      if (snap?.storage) {
        result.storage = mapCapacitorState(snap.storage);
        hasNativeStorageSnap = true;
      }
      if (typeof snap?.sdkInt === 'number') nativeSdkInt = snap.sdkInt;
      if (typeof snap?.safTreeGranted === 'boolean') hasSafFolder = snap.safTreeGranted;
    }
  } catch {}

  // 2. Check Capacitor plugins on native platforms
  if (Capacitor.isNativePlatform()) {
    try {
      const notifCheck = await LocalNotifications.checkPermissions();
      result.notifications = mapCapacitorState(notifCheck?.display);
    } catch {}

    // On Android 11+ (API >= 30), MediaStore.Downloads doesn't use WRITE_EXTERNAL_STORAGE,
    // and Filesystem.checkPermissions() can falsely return 'denied'. Respect native snapshot first.
    if (nativeSdkInt > 0 && nativeSdkInt >= 30) {
      if (result.storage !== 'granted') {
        result.storage = hasSafFolder ? 'granted' : (hasNativeStorageSnap ? result.storage : 'granted');
      }
    } else if (result.storage !== 'granted' && (!hasNativeStorageSnap || nativeSdkInt <= 29)) {
      try {
        const fsCheck = await Filesystem.checkPermissions();
        const mapped = mapCapacitorState(fsCheck?.publicStorage);
        if (mapped === 'granted' || !hasNativeStorageSnap) {
          result.storage = mapped;
        }
      } catch {}
    }
  } else {
    // Web browser checks
    if ('Notification' in window) {
      result.notifications =
        Notification.permission === 'granted'
          ? 'granted'
          : Notification.permission === 'denied'
          ? 'denied'
          : 'default';
    } else {
      result.notifications = 'unsupported';
    }

    let browserFolderLinked = false;
    try {
      const { getSavedBrowserDownloadsFolderName } = await import('./deviceDownloadStorage');
      const linkedName = await getSavedBrowserDownloadsFolderName();
      browserFolderLinked = Boolean(linkedName);
    } catch {}

    if (browserFolderLinked) {
      result.storage = 'granted';
    } else if ('storage' in navigator && 'persisted' in navigator.storage) {
      try {
        const persisted = await navigator.storage.persisted();
        result.storage = persisted ? 'granted' : 'default';
      } catch {}
    } else {
      result.storage = 'unsupported';
    }
  }

  result.media = 'unsupported';
  return result;
}

export async function ensureNotificationChannel(): Promise<void> {
  if (channelInitialized || !Capacitor.isNativePlatform()) return;
  channelInitialized = true;
  const channels = [
    {
      id: 'animemod_alerts',
      name: 'تنبيهات عامة',
      description: 'الإشعارات العامة للتطبيق',
      importance: 4 as const,
      visibility: 1 as const,
      vibration: true,
    },
    {
      id: 'animemod_episodes',
      name: 'الحلقات والفصول الجديدة',
      description: 'تنبيهات فور صدور الحلقات الجديدة وفصول المانجا والمانهوا',
      importance: 4 as const,
      visibility: 1 as const,
      vibration: true,
    },
    {
      id: 'animemod_social',
      name: 'الردود والتفاعلات',
      description: 'إشعارات الردود على تعليقاتك والإعجابات والإشارات',
      importance: 4 as const,
      visibility: 1 as const,
      vibration: true,
    },
    {
      id: 'animemod_system',
      name: 'إعلانات النظام والبطولات',
      description: 'إعلانات الإدارة الرسمية وتحديثات البطولات والحلبة',
      importance: 4 as const,
      visibility: 1 as const,
      vibration: true,
    },
    {
      id: 'animemod_downloads',
      name: 'التنزيلات المكتملة',
      description: 'تنبيهات عند اكتمال تنزيل الحلقات أو فصول المانجا',
      importance: 3 as const,
      visibility: 1 as const,
      vibration: false,
    },
    {
      id: 'animemod_downloads_progress_v2',
      name: 'تقدم التنزيلات المباشر',
      description: 'شريط التقدم الحي للتنزيلات الجارية بدون إزعاج صوتي',
      importance: 3 as const,
      visibility: 1 as const,
      vibration: false,
    },
  ];
  try {
    await LocalNotifications.deleteChannel({ id: 'animemod_downloads_progress' });
  } catch {}
  for (const ch of channels) {
    try {
      await LocalNotifications.createChannel(ch);
    } catch {}
  }
}

export async function requestSystemNotificationsPermission(): Promise<UnifiedPermissionStatus> {
  if (typeof window === 'undefined') return 'unsupported';

  if (Capacitor.isNativePlatform()) {
    let mapped: UnifiedPermissionStatus = 'default';
    try {
      const res = await LocalNotifications.requestPermissions();
      mapped = mapCapacitorState(res?.display);
    } catch (err) {
      console.warn('[Permissions] LocalNotifications.requestPermissions error:', err);
    }

    if (mapped !== 'granted') {
      try {
        const bridge = getNativeBridge();
        if (bridge?.requestNotificationPermission) {
          bridge.requestNotificationPermission();
        }
        // Poll native permission snapshot briefly while OS prompt completes
        const deadline = Date.now() + 2500;
        while (Date.now() < deadline) {
          await new Promise((r) => setTimeout(r, 280));
          const snapRaw = bridge?.getPermissionsSnapshot?.();
          if (snapRaw) {
            const snap = JSON.parse(String(snapRaw));
            if (snap?.notifications === 'granted') {
              mapped = 'granted';
              break;
            }
          }
        }
      } catch {}
    }

    if (mapped === 'granted') {
      await ensureNotificationChannel();
      void import('../services/fcmPushService')
        .then(({ requestFcmPushRegistration }) => requestFcmPushRegistration())
        .catch(() => {});
    }
    return mapped;
  }

  if ('Notification' in window) {
    try {
      const perm = await Notification.requestPermission();
      const mapped: UnifiedPermissionStatus =
        perm === 'granted' ? 'granted' : perm === 'denied' ? 'denied' : 'default';
      if (mapped === 'granted') {
        void registerNotificationServiceWorker();
      }
      return mapped;
    } catch {
      return 'denied';
    }
  }

  return 'unsupported';
}

export async function requestSystemStoragePermission(
  options?: { interactiveWebFolderPrompt?: boolean },
): Promise<UnifiedPermissionStatus> {
  if (typeof window === 'undefined') return 'unsupported';

  if (Capacitor.isNativePlatform()) {
    const readNativeSnap = (): {
      storage?: UnifiedPermissionStatus;
      sdkInt?: number;
      safTreeGranted?: boolean;
    } => {
      try {
        const bridge = getNativeBridge();
        if (bridge?.getPermissionsSnapshot) {
          const snap = JSON.parse(String(bridge.getPermissionsSnapshot()));
          return {
            storage: snap?.storage ? mapCapacitorState(snap.storage) : undefined,
            sdkInt: typeof snap?.sdkInt === 'number' ? snap.sdkInt : undefined,
            safTreeGranted: Boolean(snap?.safTreeGranted),
          };
        }
      } catch {}
      return {};
    };

    const initialSnap = readNativeSnap();
    if (initialSnap.storage === 'granted') {
      if (navigator.storage?.persist) {
        navigator.storage.persist().catch(() => {});
      }
      return 'granted';
    }

    let status: UnifiedPermissionStatus = initialSnap.storage || 'default';
    const bridge = getNativeBridge();

    // Avoid racing two concurrent OS permission dialogs on Android <= 10 (API <= 29):
    // Use native bridge + onRequestPermissionsResult event when available; otherwise fall back to Capacitor Filesystem.
    if (bridge?.requestStoragePermissions && (!initialSnap.sdkInt || initialSnap.sdkInt <= 29)) {
      status = await new Promise<UnifiedPermissionStatus>((resolve) => {
        let settled = false;
        const finish = (res: UnifiedPermissionStatus) => {
          if (settled) return;
          settled = true;
          window.removeEventListener('otaku-native-permission-result', onNativeResult);
          window.removeEventListener('focus', onFocus);
          clearInterval(pollTimer);
          clearTimeout(maxTimer);
          resolve(res);
        };

        const onNativeResult = (ev: Event) => {
          const detail = (ev as CustomEvent)?.detail;
          if (detail?.type === 'storage') {
            const snap = readNativeSnap();
            if (snap.storage === 'granted' || detail.status === 'granted') {
              finish('granted');
            } else {
              finish('denied');
            }
          }
        };

        const onFocus = () => {
          setTimeout(() => {
            const snap = readNativeSnap();
            if (snap.storage === 'granted') finish('granted');
          }, 220);
        };

        window.addEventListener('otaku-native-permission-result', onNativeResult);
        window.addEventListener('focus', onFocus);

        const pollTimer = setInterval(() => {
          const snap = readNativeSnap();
          if (snap.storage === 'granted') {
            finish('granted');
          }
        }, 350);

        const maxTimer = setTimeout(() => {
          const snap = readNativeSnap();
          finish(snap.storage || status);
        }, 25_000);

        try {
          bridge.requestStoragePermissions();
        } catch {
          finish('denied');
        }
      });
    } else {
      try {
        const res = await Filesystem.requestPermissions();
        status = mapCapacitorState(res?.publicStorage);
      } catch (err) {
        console.warn('[Permissions] Filesystem.requestPermissions error:', err);
      }
    }

    if (navigator.storage?.persist) {
      navigator.storage.persist().catch(() => {});
    }
    return status;
  }

  if (options?.interactiveWebFolderPrompt) {
    try {
      const {
        isBrowserDirectoryPickerSupported,
        getSavedBrowserDownloadsFolderName,
        pickBrowserDownloadsDirectory,
      } = await import('./deviceDownloadStorage');
      if (isBrowserDirectoryPickerSupported()) {
        const existing = await getSavedBrowserDownloadsFolderName();
        if (existing) return 'granted';
        const picked = await pickBrowserDownloadsDirectory();
        if (picked.ok) return 'granted';
      }
    } catch {}
  }

  if ('storage' in navigator && 'persist' in navigator.storage) {
    try {
      const persisted = await navigator.storage.persist();
      return persisted ? 'granted' : 'default';
    } catch {
      return 'default';
    }
  }

  return 'unsupported';
}

export async function requestNativeSafDownloadFolder(): Promise<{
  ok: boolean;
  label?: string;
}> {
  if (typeof window === 'undefined' || !Capacitor.isNativePlatform()) {
    return { ok: false };
  }
  const bridge = getNativeBridge();
  if (typeof bridge?.requestSafDownloadFolder !== 'function') {
    return { ok: false };
  }
  return new Promise((resolve) => {
    let settled = false;
    const finish = (res: { ok: boolean; label?: string }) => {
      if (settled) return;
      settled = true;
      window.removeEventListener('otaku-native-saf-folder-result', onResult);
      clearTimeout(timer);
      resolve(res);
    };
    const onResult = (ev: Event) => {
      const detail = (ev as CustomEvent)?.detail;
      finish({
        ok: Boolean(detail?.ok),
        label: detail?.label ? String(detail.label) : undefined,
      });
    };
    window.addEventListener('otaku-native-saf-folder-result', onResult);
    const timer = setTimeout(() => finish({ ok: false }), 45_000);
    try {
      const started = Boolean(bridge.requestSafDownloadFolder());
      if (!started) finish({ ok: false });
    } catch {
      finish({ ok: false });
    }
  });
}

export function getNativeSafDownloadFolderLabel(): string | null {
  if (typeof window === 'undefined' || !Capacitor.isNativePlatform()) return null;
  try {
    const bridge = getNativeBridge();
    if (typeof bridge?.getSafDownloadFolderLabel === 'function') {
      const val = String(bridge.getSafDownloadFolderLabel() || '').trim();
      return val || null;
    }
  } catch {}
  return null;
}

export async function requestSystemMediaPermission(): Promise<UnifiedPermissionStatus> {
  return 'unsupported';
}

export function openSystemAppSettings(target: 'app' | 'notifications' | 'storage' = 'app'): boolean {
  if (typeof window === 'undefined') return false;

  const bridge = getNativeBridge();
  if (bridge) {
    try {
      if (target === 'notifications' && bridge.openNotificationSettings) {
        bridge.openNotificationSettings();
        return true;
      }
      if (target === 'storage' && bridge.openStorageSettings) {
        bridge.openStorageSettings();
        return true;
      }
      if (bridge.openAppSettings) {
        bridge.openAppSettings();
        return true;
      }
    } catch (err) {
      console.warn('[Permissions] Native settings bridge failed:', err);
    }
  }

  if (Capacitor.isNativePlatform()) {
    const action =
      target === 'notifications'
        ? 'android.settings.APP_NOTIFICATION_SETTINGS'
        : 'android.settings.APPLICATION_DETAILS_SETTINGS';
    const extras =
      target === 'notifications'
        ? `S.android.provider.extra.APP_PACKAGE=${encodeURIComponent(APP_PACKAGE_ID)};`
        : '';
    const dataPart = target === 'notifications' ? '' : `data=package:${APP_PACKAGE_ID};`;
    const intentUri = `intent:#Intent;action=${action};${dataPart}${extras}end`;
    try {
      const a = document.createElement('a');
      a.href = intentUri;
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      return true;
    } catch {
      return false;
    }
  }

  return false;
}

export async function dispatchNativeSystemNotification(params: {
  id?: number | string;
  title: string;
  body: string;
  imageUrl?: string;
  tag?: string;
  channel?: NotificationChannelKind;
  bypassPreferences?: boolean;
  scheduleAt?: Date;
  extra?: Record<string, any>;
  onClick?: () => void;
}): Promise<boolean> {
  if (typeof window === 'undefined') return false;

  const prefs = getNotificationPreferences();
  if (!params.bypassPreferences && !prefs.systemEnabled) {
    return false;
  }

  const resolvedIconUrl = resolveNotificationAppIconUrl();
  const resolvedBadgeUrl = resolveNotificationBadgeUrl();
  const resolvedImageUrl = resolveNotificationImageUrl(params.imageUrl);

  if (Capacitor.isNativePlatform()) {
    try {
      let notifGranted = false;
      try {
        const check = await LocalNotifications.checkPermissions();
        notifGranted = check?.display === 'granted';
      } catch {}
      if (!notifGranted) {
        try {
          const bridge = getNativeBridge();
          if (bridge?.getPermissionsSnapshot) {
            const snap = JSON.parse(String(bridge.getPermissionsSnapshot()));
            notifGranted = snap?.notifications === 'granted';
          }
        } catch {}
      }

      if (notifGranted) {
        await ensureNotificationChannel();
        const rawNumericId =
          typeof params.id === 'number'
            ? Math.abs(Math.floor(params.id)) % 2_000_000_000
            : Math.abs(
                String(params.id || Date.now())
                  .split('')
                  .reduce((acc, ch) => (acc * 31 + ch.charCodeAt(0)) | 0, 7)
              ) % 2_000_000_000;
        const safeId = Math.max(1, rawNumericId || Math.floor(Math.random() * 100000) + 1);
        const channelId = mapChannelId(params.channel);
        const isImmediate = !params.scheduleAt || params.scheduleAt.getTime() <= Date.now() + 1500;

        // On Android APK, use native NotificationCompat.BigPictureStyle bridge for immediate notifications
        // because @capacitor/local-notifications ignores image attachments on Android.
        const bridge = getNativeBridge();
        if (isImmediate && bridge?.showRichNotification) {
          try {
            const collapseTag = String(params.tag || params.id || '').trim().slice(0, 96);
            const dispatched = bridge.showRichNotification(
              JSON.stringify({
                id: safeId,
                tag: collapseTag,
                title: params.title || 'إشعار جديد',
                body: params.body || '',
                channelId,
                imageUrl: resolvedImageUrl || '',
                iconUrl: resolvedIconUrl,
                extra: params.extra || null,
              }),
            );
            if (dispatched) return true;
          } catch {}
        }

        const targetDate =
          params.scheduleAt && params.scheduleAt.getTime() > Date.now()
            ? params.scheduleAt
            : new Date(Date.now() + 50);

        await LocalNotifications.schedule({
          notifications: [
            {
              id: safeId,
              title: params.title || 'إشعار جديد',
              body: params.body || '',
              channelId,
              group: `otaku_local_${safeId}`,
              groupSummary: false,
              smallIcon: ANDROID_SMALL_ICON_RES,
              largeIcon: ANDROID_LARGE_ICON_RES,
              iconColor: ANDROID_ICON_COLOR,
              autoCancel: true,
              foreground: true,
              extra: params.extra,
              ...(resolvedImageUrl ? { attachments: [{ id: 'cover', url: resolvedImageUrl }] } : {}),
              schedule: { at: targetDate },
            },
          ],
        });
        return true;
      }
    } catch (err) {
      console.warn('[Notifications] Capacitor LocalNotifications dispatch error:', err);
    }
  }

  if (params.scheduleAt && params.scheduleAt.getTime() > Date.now() + 1000) {
    return false;
  }

  if ('Notification' in window && Notification.permission === 'granted') {
    const title = params.title || 'إشعار جديد';
    const webOptions: NotificationOptions = {
      body: params.body || '',
      icon: resolvedIconUrl,
      badge: resolvedBadgeUrl,
      dir: 'rtl',
      tag: params.tag,
      silent: !prefs.soundAndVibrate,
      data: {
        linkTo: params.extra?.linkTo || '',
        metadata: params.extra?.metadata || null,
        notifId: params.extra?.notifId || '',
      },
    };
    if (resolvedImageUrl) {
      (webOptions as any).image = resolvedImageUrl;
    }

    // Prefer ServiceWorkerRegistration.showNotification (required on Android/mobile browsers & PWAs)
    try {
      const swReg = await registerNotificationServiceWorker();
      if (swReg && typeof swReg.showNotification === 'function') {
        try {
          await swReg.showNotification(title, webOptions);
          return true;
        } catch {
          if ((webOptions as any).image) {
            const noImgOptions = { ...webOptions };
            delete (noImgOptions as any).image;
            await swReg.showNotification(title, noImgOptions);
            return true;
          }
        }
      }
    } catch {}

    // Desktop browser fallback
    try {
      const n = new Notification(title, webOptions);
      n.onclick = () => {
        window.focus();
        n.close();
        params.onClick?.();
      };
      return true;
    } catch {}
  }

  return false;
}

export async function sendTestSystemNotification(): Promise<{
  ok: boolean;
  status: UnifiedPermissionStatus;
  message: string;
}> {
  let status = (await checkSystemPermissionsStatus()).notifications;
  if (status === 'default') {
    status = await requestSystemNotificationsPermission();
  }
  if (status === 'unsupported') {
    return {
      ok: false,
      status,
      message: 'هذا المتصفح أو الجهاز لا يدعم إشعارات النظام المباشرة.',
    };
  }
  if (status === 'denied') {
    return {
      ok: false,
      status,
      message: 'إشعارات النظام محظورة حالياً؛ يرجى السماح بها من إعدادات التطبيق أو المتصفح.',
    };
  }

  const dispatched = await dispatchNativeSystemNotification({
    id: `test_sys_${Date.now()}`,
    title: 'تجربة الإشعارات',
    body: 'إشعارات النظام تعمل بنجاح.',
    tag: 'otaku_system_test',
    channel: 'system',
    bypassPreferences: true,
    extra: { linkTo: 'notifications' },
  });

  if (dispatched) {
    return {
      ok: true,
      status: 'granted',
      message: 'تم إرسال إشعار تجريبي إلى شريط إشعارات النظام بنجاح.',
    };
  }

  return {
    ok: false,
    status,
    message: 'تعذر عرض إشعار النظام؛ تحقق من صلاحيات المتصفح أو إعدادات الإشعارات.',
  };
}

export async function cancelNativeSystemNotifications(ids: number[]): Promise<void> {
  if (typeof window === 'undefined' || !Capacitor.isNativePlatform() || ids.length === 0) return;
  try {
    await LocalNotifications.cancel({
      notifications: ids.map((id) => ({ id })),
    });
  } catch {}
}

export function registerNativeNotificationTapListener(
  onTap: (extra: Record<string, any>) => void
): () => void {
  if (typeof window === 'undefined') {
    return () => {};
  }

  let removed = false;
  let handle: { remove: () => Promise<void> } | null = null;

  if (Capacitor.isNativePlatform()) {
    LocalNotifications.addListener('localNotificationActionPerformed', (event) => {
      const extra = event?.notification?.extra;
      if (extra && typeof extra === 'object') {
        onTap(extra);
      }
    })
      .then((listenerHandle) => {
        if (removed) {
          listenerHandle.remove().catch(() => {});
        } else {
          handle = listenerHandle;
        }
      })
      .catch(() => {});
  }

  const handleSwMessage = (event: MessageEvent) => {
    const data = event?.data;
    if (data && data.type === 'otaku-notification-click') {
      onTap({
        linkTo: data.linkTo,
        metadata: data.metadata,
        notifId: data.notifId,
      });
    }
  };

  const handleNativeTapEvent = (event: Event) => {
    const detail = (event as CustomEvent)?.detail;
    if (detail && typeof detail === 'object') {
      onTap(detail);
    }
  };

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', handleSwMessage);
  }
  window.addEventListener('otaku-native-notification-tap', handleNativeTapEvent);

  // Consume cold-start tap payload from AndroidNativeBridge if app was launched from a notification
  if (Capacitor.isNativePlatform()) {
    try {
      const bridge = getNativeBridge();
      const pendingRaw = bridge?.consumePendingNotificationTap?.();
      if (pendingRaw && typeof pendingRaw === 'string' && pendingRaw.trim()) {
        const parsed = JSON.parse(pendingRaw);
        if (parsed && typeof parsed === 'object') {
          setTimeout(() => {
            if (!removed) onTap(parsed);
          }, 150);
        }
      }
    } catch {}
  }

  return () => {
    removed = true;
    handle?.remove().catch(() => {});
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.removeEventListener('message', handleSwMessage);
    }
    window.removeEventListener('otaku-native-notification-tap', handleNativeTapEvent);
  };
}

function getDownloadNotifNumericId(dlId: string): number {
  let h = 17;
  for (let i = 0; i < dlId.length; i++) {
    h = (h * 31 + dlId.charCodeAt(i)) | 0;
  }
  return 700_000_000 + (Math.abs(h) % 90_000_000);
}

export async function dispatchLiveDownloadNotification(params: {
  id: string;
  title: string;
  body: string;
  stage: 'resolving' | 'downloading' | 'paused' | 'completed' | 'failed';
  progress?: number;
  indeterminate?: boolean;
  imageUrl?: string;
}): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  const prefs = getNotificationPreferences();
  if (!prefs.downloads || !prefs.systemEnabled) return false;

  const safeId = getDownloadNotifNumericId(params.id);
  const tag = `dl_live_${params.id}`;
  const isOngoing = params.stage === 'resolving' || params.stage === 'downloading';
  const isSilent = isOngoing || params.stage === 'paused' || !prefs.soundAndVibrate;
  const resolvedIconUrl = resolveNotificationAppIconUrl();
  const resolvedBadgeUrl = resolveNotificationBadgeUrl();
  const resolvedImageUrl = resolveNotificationImageUrl(params.imageUrl);

  if (Capacitor.isNativePlatform()) {
    try {
      const bridge = getNativeBridge();
      const useProgressChannel = isOngoing || params.stage === 'paused';
      if (bridge?.showDownloadProgressNotification) {
        return Boolean(
          bridge.showDownloadProgressNotification(
            JSON.stringify({
              id: safeId,
              tag,
              channelId: useProgressChannel ? 'animemod_downloads_progress_v2' : 'animemod_downloads',
              title: params.title,
              body: params.body,
              stage: params.stage,
              progress: Math.max(0, Math.min(100, Math.round(params.progress ?? 0))),
              indeterminate: Boolean(params.indeterminate),
              ongoing: isOngoing,
              silent: isSilent,
              imageUrl: resolvedImageUrl || '',
              extra: { linkTo: 'downloads' },
            }),
          ),
        );
      }
      if (!isOngoing) {
        return await dispatchNativeSystemNotification({
          id: safeId,
          title: params.title,
          body: params.body,
          imageUrl: resolvedImageUrl,
          tag,
          channel: 'downloads',
          extra: { linkTo: 'downloads' },
        });
      }
    } catch {}
    return false;
  }

  if ('Notification' in window && Notification.permission === 'granted') {
    const pct = Math.max(0, Math.min(100, Math.round(params.progress ?? 0)));
    const filled = Math.max(0, Math.min(10, Math.round(pct / 10)));
    const barLine =
      params.stage === 'resolving'
        ? 'جاري التحضير...'
        : params.stage === 'downloading' || params.stage === 'paused'
        ? `[${'█'.repeat(filled)}${'░'.repeat(10 - filled)}] ${pct}%`
        : '';
    const webBody = barLine ? `${params.body}\n${barLine}` : params.body;

    const webOptions: NotificationOptions & Record<string, any> = {
      body: webBody,
      icon: resolvedImageUrl || resolvedIconUrl,
      badge: resolvedBadgeUrl,
      dir: 'rtl',
      tag,
      silent: isSilent,
      renotify: params.stage === 'completed' || params.stage === 'failed',
      requireInteraction: isOngoing,
      data: {
        linkTo: 'downloads',
        notifId: tag,
      },
    };

    try {
      const swReg = await registerNotificationServiceWorker();
      if (swReg && typeof swReg.showNotification === 'function') {
        await swReg.showNotification(params.title, webOptions);
        return true;
      }
    } catch {}

    try {
      const notif = new Notification(params.title, webOptions);
      notif.onclick = () => {
        try {
          window.focus();
          window.dispatchEvent(
            new CustomEvent('otaku-native-notification-tap', {
              detail: { linkTo: 'downloads', id: tag },
            }),
          );
        } catch {}
      };
      return true;
    } catch {}
  }

  return false;
}

export async function cancelLiveDownloadNotification(id: string): Promise<void> {
  if (typeof window === 'undefined' || !id) return;
  const safeId = getDownloadNotifNumericId(id);
  const tag = `dl_live_${id}`;

  if (Capacitor.isNativePlatform()) {
    try {
      const bridge = getNativeBridge();
      bridge?.cancelDownloadNotification?.(safeId);
    } catch {}
    await cancelNativeSystemNotifications([safeId]);
    return;
  }

  if ('serviceWorker' in navigator) {
    try {
      const reg = await registerNotificationServiceWorker();
      const notifs = await reg?.getNotifications?.({ tag });
      if (Array.isArray(notifs)) {
        notifs.forEach((n) => n.close());
      }
    } catch {}
  }
}

export function getBatteryOptimizationStatus(): { supported: boolean; ignoring: boolean } {
  if (typeof window === 'undefined' || !Capacitor.isNativePlatform()) {
    return { supported: false, ignoring: false };
  }
  try {
    const bridge = getNativeBridge();
    if (typeof bridge?.isIgnoringBatteryOptimizations === 'function') {
      return {
        supported: true,
        ignoring: Boolean(bridge.isIgnoringBatteryOptimizations()),
      };
    }
  } catch {}
  return { supported: false, ignoring: false };
}

export function requestBatteryOptimizationExemption(): boolean {
  if (typeof window === 'undefined' || !Capacitor.isNativePlatform()) return false;
  try {
    const bridge = getNativeBridge();
    if (typeof bridge?.requestIgnoreBatteryOptimizations === 'function') {
      return Boolean(bridge.requestIgnoreBatteryOptimizations());
    }
  } catch {}
  return false;
}

export interface BackgroundSyncConfig {
  apiBaseUrl: string;
  firebaseProjectId: string;
  firebaseDbId: string;
  firebaseApiKey: string;
  systemEnabled: boolean;
  fcmPushActive?: boolean;
  lightweightBgEnabled?: boolean;
  dataSaver?: boolean;
  episodes: 'all' | 'tracked' | 'off';
  manga: 'all' | 'tracked' | 'off';
  systemBroadcasts: boolean;
  trackedAnimeIds: string[];
  trackedAnimeTitles: string[];
  trackedMangaIds: string[];
  trackedMangaTitles: string[];
  knownEpisodeKeys: string[];
  knownMangaKeys: string[];
  knownGlobalKeys?: string[];
  sentSystemKeys?: string[];
}

export interface BackgroundNotificationSupportInfo {
  platform: 'android' | 'web';
  nativeJobScheduled: boolean;
  periodicSyncSupported: boolean;
  hasServiceWorker: boolean;
  lastBgRunAt: number;
  lastBgResult: string;
}

export async function syncBackgroundNotificationConfig(
  config: BackgroundSyncConfig,
): Promise<boolean> {
  if (typeof window === 'undefined') return false;

  if (Capacitor.isNativePlatform()) {
    try {
      const bridge = getNativeBridge();
      if (bridge?.syncBackgroundConfig) {
        return Boolean(bridge.syncBackgroundConfig(JSON.stringify(config)));
      }
    } catch {}
    return false;
  }

  if ('serviceWorker' in navigator) {
    try {
      const reg = await registerNotificationServiceWorker();
      const targetSw = reg?.active || reg?.waiting || navigator.serviceWorker.controller;
      if (targetSw) {
        targetSw.postMessage({ type: 'OTAKU_SYNC_BG_CONFIG', config });
        return true;
      }
    } catch {}
  }

  return false;
}

export async function triggerServiceWorkerBackgroundCheck(): Promise<void> {
  if (typeof window === 'undefined' || Capacitor.isNativePlatform()) return;
  if (!('serviceWorker' in navigator)) return;
  try {
    const reg = await registerNotificationServiceWorker();
    const targetSw = reg?.active || navigator.serviceWorker.controller;
    if (targetSw) {
      targetSw.postMessage({ type: 'OTAKU_RUN_BG_CHECK' });
    }
    const anyReg = reg as any;
    if (anyReg?.sync && typeof anyReg.sync.register === 'function') {
      anyReg.sync.register('otaku-bg-releases-once').catch(() => {});
    }
  } catch {}
}

export async function getBackgroundNotificationSupportInfo(): Promise<BackgroundNotificationSupportInfo> {
  if (typeof window === 'undefined') {
    return {
      platform: 'web',
      nativeJobScheduled: false,
      periodicSyncSupported: false,
      hasServiceWorker: false,
      lastBgRunAt: 0,
      lastBgResult: '',
    };
  }

  if (Capacitor.isNativePlatform()) {
    let scheduled = false;
    let lastBgRunAt = 0;
    let lastBgResult = '';
    try {
      const bridge = getNativeBridge();
      if (bridge?.getBackgroundSyncStatus) {
        const parsed = JSON.parse(String(bridge.getBackgroundSyncStatus()));
        scheduled = Boolean(parsed?.scheduled);
        lastBgRunAt = Number(parsed?.lastRunAt || 0);
        lastBgResult = String(parsed?.lastResult || '');
      }
    } catch {}
    return {
      platform: 'android',
      nativeJobScheduled: scheduled,
      periodicSyncSupported: false,
      hasServiceWorker: false,
      lastBgRunAt,
      lastBgResult,
    };
  }

  let hasSw = false;
  let periodicSyncSupported = false;
  if ('serviceWorker' in navigator) {
    try {
      const reg = await registerNotificationServiceWorker();
      hasSw = Boolean(reg?.active || reg);
      periodicSyncSupported = Boolean(reg && 'periodicSync' in reg);
    } catch {}
  }

  return {
    platform: 'web',
    nativeJobScheduled: false,
    periodicSyncSupported,
    hasServiceWorker: hasSw,
    lastBgRunAt: 0,
    lastBgResult: '',
  };
}


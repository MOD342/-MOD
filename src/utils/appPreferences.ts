export type HomeMode = 'anime' | 'manga';

const DEFAULT_HOME_KEY = 'anime_mod_default_home_mode';
const ONBOARDING_KEY = 'anime_mod_onboarding_v1_done';
const DATA_SAVER_KEY = 'anime_mod_data_saver_mode';
const PERSONALIZED_ADS_KEY = 'anime_mod_personalized_ads_enabled';

export const HOME_MODE_CHANGED_EVENT = 'otaku:default-home-changed';
export const ONBOARDING_RESET_EVENT = 'otaku:onboarding-reset';
export const DATA_SAVER_CHANGED_EVENT = 'otaku:data-saver-changed';
export const PERSONALIZED_ADS_CHANGED_EVENT = 'otaku:personalized-ads-changed';

export function getDataSaverEnabled(): boolean {
  try {
    return localStorage.getItem(DATA_SAVER_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setDataSaverEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(DATA_SAVER_KEY, enabled ? 'true' : 'false');
  } catch {
    // ignore storage errors
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(DATA_SAVER_CHANGED_EVENT, { detail: { enabled } }));
  }
}

export function getPersonalizedAdsEnabled(): boolean {
  try {
    if (typeof localStorage === 'undefined') return true;
    const raw = localStorage.getItem(PERSONALIZED_ADS_KEY);
    // Default ON (true) so users receive personalized ads unless they explicitly opt out in Settings
    if (raw === 'false') return false;
    return true;
  } catch {
    return true;
  }
}

export function syncPersonalizedAdsConsentToNative(enabled: boolean): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const bridge = (window as any).AndroidNativeBridge;
    if (typeof bridge?.setStartIoUserConsent === 'function') {
      return Boolean(bridge.setStartIoUserConsent(Boolean(enabled)));
    }
  } catch {
    // ignore bridge errors in non-native environments
  }
  return false;
}

export function setPersonalizedAdsEnabled(enabled: boolean): void {
  const next = Boolean(enabled);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(PERSONALIZED_ADS_KEY, next ? 'true' : 'false');
    }
  } catch {
    // ignore storage errors
  }
  syncPersonalizedAdsConsentToNative(next);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(PERSONALIZED_ADS_CHANGED_EVENT, { detail: { enabled: next } }),
    );
  }
}

export function getDefaultHomeMode(): HomeMode {
  try {
    const raw = localStorage.getItem(DEFAULT_HOME_KEY);
    if (raw === 'manga' || raw === 'anime') {
      return raw;
    }
  } catch {
    // ignore storage errors
  }
  return 'anime';
}

export function setDefaultHomeMode(mode: HomeMode): void {
  try {
    localStorage.setItem(DEFAULT_HOME_KEY, mode);
  } catch {
    // ignore storage errors
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(HOME_MODE_CHANGED_EVENT, { detail: { mode } }));
  }
}

export function isOnboardingCompleted(): boolean {
  try {
    return localStorage.getItem(ONBOARDING_KEY) === 'true';
  } catch {
    return true;
  }
}

export function markOnboardingCompleted(): void {
  try {
    localStorage.setItem(ONBOARDING_KEY, 'true');
  } catch {
    // ignore storage errors
  }
}

export function reopenOnboarding(): void {
  try {
    localStorage.removeItem(ONBOARDING_KEY);
  } catch {
    // ignore storage errors
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(ONBOARDING_RESET_EVENT));
  }
}

export type NotificationReleaseScope = 'all' | 'tracked' | 'off';

export interface NotificationPreferences {
  systemEnabled: boolean;
  episodes: NotificationReleaseScope;
  manga: NotificationReleaseScope;
  social: boolean;
  systemBroadcasts: boolean;
  downloads: boolean;
  soundAndVibrate: boolean;
  lightweightBackgroundMode: boolean;
}

const NOTIF_PREFS_KEY = 'anime_mod_notif_prefs_v1';
export const NOTIFICATION_PREFS_CHANGED_EVENT = 'otaku:notif-prefs-changed';

export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  systemEnabled: true,
  episodes: 'all',
  manga: 'all',
  social: true,
  systemBroadcasts: true,
  downloads: true,
  soundAndVibrate: true,
  lightweightBackgroundMode: true,
};

export function getNotificationPreferences(): NotificationPreferences {
  try {
    if (typeof localStorage === 'undefined') {
      return { ...DEFAULT_NOTIFICATION_PREFERENCES };
    }
    const raw = localStorage.getItem(NOTIF_PREFS_KEY);
    if (!raw) return { ...DEFAULT_NOTIFICATION_PREFERENCES };
    const parsed = JSON.parse(raw);
    const episodesScope: NotificationReleaseScope =
      parsed?.episodes === 'all' || parsed?.episodes === 'tracked' || parsed?.episodes === 'off'
        ? parsed.episodes
        : DEFAULT_NOTIFICATION_PREFERENCES.episodes;
    const mangaScope: NotificationReleaseScope =
      parsed?.manga === 'all' || parsed?.manga === 'tracked' || parsed?.manga === 'off'
        ? parsed.manga
        : DEFAULT_NOTIFICATION_PREFERENCES.manga;
    return {
      systemEnabled:
        typeof parsed?.systemEnabled === 'boolean'
          ? parsed.systemEnabled
          : DEFAULT_NOTIFICATION_PREFERENCES.systemEnabled,
      episodes: episodesScope,
      manga: mangaScope,
      social:
        typeof parsed?.social === 'boolean'
          ? parsed.social
          : DEFAULT_NOTIFICATION_PREFERENCES.social,
      systemBroadcasts:
        typeof parsed?.systemBroadcasts === 'boolean'
          ? parsed.systemBroadcasts
          : DEFAULT_NOTIFICATION_PREFERENCES.systemBroadcasts,
      downloads:
        typeof parsed?.downloads === 'boolean'
          ? parsed.downloads
          : DEFAULT_NOTIFICATION_PREFERENCES.downloads,
      soundAndVibrate:
        typeof parsed?.soundAndVibrate === 'boolean'
          ? parsed.soundAndVibrate
          : DEFAULT_NOTIFICATION_PREFERENCES.soundAndVibrate,
      lightweightBackgroundMode:
        typeof parsed?.lightweightBackgroundMode === 'boolean'
          ? parsed.lightweightBackgroundMode
          : DEFAULT_NOTIFICATION_PREFERENCES.lightweightBackgroundMode,
    };
  } catch {
    return { ...DEFAULT_NOTIFICATION_PREFERENCES };
  }
}

export function setNotificationPreferences(
  patch: Partial<NotificationPreferences>,
): NotificationPreferences {
  const next: NotificationPreferences = {
    ...getNotificationPreferences(),
    ...patch,
  };
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(NOTIF_PREFS_KEY, JSON.stringify(next));
    }
  } catch {
    // ignore storage errors
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(NOTIFICATION_PREFS_CHANGED_EVENT, { detail: next }));
  }
  return next;
}

export function shouldAllowNotificationByType(
  rawType?: string,
  isGlobal = false,
  prefs: NotificationPreferences = getNotificationPreferences(),
): boolean {
  const type = String(rawType || 'system').toLowerCase();
  if (isGlobal || type === 'system' || type === 'tournament') {
    return prefs.systemBroadcasts;
  }
  if (type === 'episode' || type === 'anime') {
    return prefs.episodes !== 'off';
  }
  if (type === 'manga') {
    return prefs.manga !== 'off';
  }
  if (type === 'social') {
    return prefs.social;
  }
  if (type === 'download') {
    return prefs.downloads;
  }
  return true;
}

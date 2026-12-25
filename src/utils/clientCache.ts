import { isEphemeralCloudHost } from './apiUrl';
import { cloudCatalogService } from '../services/cloudCatalogService';

export interface ClientCacheStats {
  memoryItemsCount: number;
  localStorageKeysCount: number;
  hits: number;
  misses: number;
  hitRatioPercent: number;
  inFlightRequestsCount: number;
}

interface CacheEntry<T> {
  data: T;
  expiresAt: number;
}

/**
 * Smart Hybrid Client Cache Manager (محرك الجلب الذكي مع حماية بيانات المستخدم في الويب والـ APK)
 * يحافظ على جلسات تسجيل الدخول وحساب المستخدم وتقدم الألعاب والإعدادات في localStorage،
 * مع تخزين مؤقت خفيف في الذاكرة (RAM) لتسريع التنقل الفوري ومنع إعادة الطلبات المكررة.
 */
const STORAGE_SCHEMA_VERSION = 'otaku_clean_v2026_7';
const SWR_PERSIST_PREFIX = 'otaku_swr_';

class ClientCacheManager {
  private memoryCache = new Map<string, CacheEntry<any>>();
  private inFlight = new Map<string, Promise<any>>();
  private hits = 0;
  private misses = 0;

  constructor() {
    this.cleanLegacyCacheOnly();
  }

  /**
   * يزيل تلقائياً إدخالات SWR المنتهية الصلاحية من localStorage عند الإقلاع
   * دون المساس ببيانات المستخدم أو الإعدادات أو الجلسة أو التنزيلات.
   */
  public sweepExpiredPersisted(): void {
    try {
      if (typeof localStorage === 'undefined') return;
      const now = Date.now();
      const expiredKeys: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!k || !k.startsWith(SWR_PERSIST_PREFIX)) continue;
        try {
          const raw = localStorage.getItem(k);
          if (!raw) {
            expiredKeys.push(k);
            continue;
          }
          const parsed = JSON.parse(raw) as CacheEntry<any>;
          if (!parsed || typeof parsed.expiresAt !== 'number' || now > parsed.expiresAt) {
            expiredKeys.push(k);
          }
        } catch {
          expiredKeys.push(k);
        }
      }
      expiredKeys.forEach((k) => {
        try {
          localStorage.removeItem(k);
        } catch {}
      });
    } catch {}
  }

  /**
   * ينظف مفاتيح الكاش المؤقتة والبيانات القديمة المرتبطة بالمتصفح أو المنصة عند التحديث
   * دون المساس بجلسة مصادقة Firebase أو مكتبة المستخدم أو إعداداته أو التنزيلات.
   */
  public cleanLegacyCacheOnly(): void {
    try {
      if (typeof window === 'undefined') return;

      // 1. Unregister legacy Service Workers (keep sw-notifications.js active for background/system notifications)
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker
          .getRegistrations()
          .then((registrations) => {
            for (const reg of registrations) {
              const swUrl = reg.active?.scriptURL || reg.waiting?.scriptURL || reg.installing?.scriptURL || '';
              if (!swUrl.includes('sw-notifications.js')) {
                reg.unregister().catch(() => {});
              }
            }
          })
          .catch(() => {});
      }

      if (typeof localStorage !== 'undefined') {
        const currentVer = localStorage.getItem('otaku_storage_version');
        if (currentVer !== STORAGE_SCHEMA_VERSION) {
          this.purgeLegacyStorageData();
          localStorage.setItem('otaku_storage_version', STORAGE_SCHEMA_VERSION);
        } else {
          this.sweepExpiredPersisted();
        }
      }
    } catch {}
  }

  public purgeLegacyStorageData(): void {
    try {
      if (typeof window === 'undefined') return;

      if (window.localStorage) {
        const customHost = localStorage.getItem('custom_api_host') || '';
        if (isEphemeralCloudHost(customHost)) {
          localStorage.removeItem('custom_api_host');
        }

        const exactKeysToRemove = [
          'is_api_unreachable',
          'animeHistory',
          'adminSliderSettings',
          'adminAnimeCuration',
          'fallback_active_session',
          'apk_google_email',
          'otaku_chat_history',
          'otaku_widget_chat_v2',
        ];
        exactKeysToRemove.forEach((k) => {
          try {
            localStorage.removeItem(k);
          } catch {}
        });

        // Strictly remove ONLY stale catalog/network caches.
        // Preserves Firebase auth, user library/lists (local_custom_lists_*, local_anime_entries_*, mod_user_data_*),
        // preferences, theme, notification guards, and offline downloads.
        const prefixKeysToRemove: string[] = [];
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (
            k &&
            (k.startsWith('client_') ||
              k.startsWith('direct_') ||
              k.startsWith('servers_v') ||
              k.startsWith('elite_') ||
              k.startsWith('edge_mch_') ||
              k.startsWith('manga_v') ||
              k.startsWith('manga_chapters_') ||
              k.startsWith('manga_recent_') ||
              k.startsWith('anime_v') ||
              k.startsWith('otaku_banner_') ||
              k.startsWith('last_ad_ts_') ||
              k.startsWith('otaku_recent_episodes_device_') ||
              k.startsWith('otaku_cloud_') ||
              k.startsWith('otaku_pref_server_host_') ||
              k.startsWith(SWR_PERSIST_PREFIX))
          ) {
            prefixKeysToRemove.push(k);
          }
        }
        prefixKeysToRemove.forEach((k) => {
          try {
            localStorage.removeItem(k);
          } catch {}
        });
      }

      try {
        sessionStorage.clear();
      } catch {}

      if ('caches' in window) {
        caches
          .keys()
          .then((names) =>
            Promise.all(
              names
                .filter((name) => !name.toLowerCase().includes('notif') && !name.toLowerCase().includes('offline'))
                .map((name) => caches.delete(name)),
            ),
          )
          .catch(() => {});
      }

      // Purge stale local catalog IndexedDB cache (preserving firebase auth & active firestore persistence)
      try {
        if (typeof indexedDB !== 'undefined') {
          indexedDB.deleteDatabase('otaku_device_catalog_db');
        }
      } catch {}
    } catch {}
  }

  public purgeAllBrowserStorage(): void {
    this.memoryCache.clear();
    this.purgeLegacyStorageData();
  }

  private readPersisted<T>(key: string): T | null {
    if (typeof localStorage === 'undefined') return null;
    try {
      const raw = localStorage.getItem(`${SWR_PERSIST_PREFIX}${key}`);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as CacheEntry<T>;
      if (!parsed || typeof parsed.expiresAt !== 'number') return null;
      if (Date.now() > parsed.expiresAt) {
        localStorage.removeItem(`${SWR_PERSIST_PREFIX}${key}`);
        return null;
      }
      this.memoryCache.set(key, parsed);
      return parsed.data as T;
    } catch {
      return null;
    }
  }

  private writePersisted<T>(key: string, entry: CacheEntry<T>): void {
    if (typeof localStorage === 'undefined') return;
    if (!key.startsWith('direct_') && !key.startsWith('client_')) return;
    try {
      const serialized = JSON.stringify(entry);
      if (serialized.length > 350_000) return;
      localStorage.setItem(`${SWR_PERSIST_PREFIX}${key}`, serialized);
    } catch {}
  }

  get<T>(key: string): T | null {
    const entry = this.memoryCache.get(key);
    if (entry) {
      if (Date.now() > entry.expiresAt) {
        this.memoryCache.delete(key);
        try {
          localStorage.removeItem(`${SWR_PERSIST_PREFIX}${key}`);
        } catch {}
        return null;
      }
      this.hits++;
      return entry.data as T;
    }

    const persisted = this.readPersisted<T>(key);
    if (persisted !== null) {
      this.hits++;
      return persisted;
    }
    return null;
  }

  set<T>(key: string, data: T, ttlMs: number = 15 * 60 * 1000): void {
    if (this.memoryCache.size > 200) {
      const oldestKey = this.memoryCache.keys().next().value;
      if (oldestKey) this.memoryCache.delete(oldestKey);
    }
    const entry: CacheEntry<T> = {
      data,
      expiresAt: Date.now() + ttlMs,
    };
    this.memoryCache.set(key, entry);
    this.writePersisted(key, entry);
  }

  delete(key: string): void {
    this.memoryCache.delete(key);
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(`${SWR_PERSIST_PREFIX}${key}`);
      }
    } catch {}
  }

  prefetchDetails(_id: string | number): void {
    // Disabled network hover-prefetch to prevent cursor/scroll request storms on server & upstream sources.
    return;
  }

  clearPrefix(prefix: string): void {
    for (const k of this.memoryCache.keys()) {
      if (k.startsWith(prefix)) {
        this.memoryCache.delete(k);
      }
    }
    try {
      if (typeof localStorage !== 'undefined') {
        const toDelete: string[] = [];
        const fullPrefix = `${SWR_PERSIST_PREFIX}${prefix}`;
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k && k.startsWith(fullPrefix)) toDelete.push(k);
        }
        toDelete.forEach((k) => localStorage.removeItem(k));
      }
    } catch {}
  }

  clearExpired(): void {
    const now = Date.now();
    for (const [k, v] of this.memoryCache.entries()) {
      if (now > v.expiresAt) {
        this.memoryCache.delete(k);
      }
    }
  }

  /**
   * يمسح كاش القوائم والبيانات الخاصة بالمستخدم فقط عند تسجيل الخروج أو تبديل الحساب،
   * مع الإبقاء على كاش كتالوج الأنمي العام والسيرفرات مشتركاً لتخفيف الأحمال بين الأعضاء.
   */
  clearUserPrivateCaches(): void {
    this.clearPrefix('client_mylists_');
    this.clearPrefix('direct_mylists_');
    this.clearPrefix('client_user_');
    for (const reqKey of Array.from(this.inFlight.keys())) {
      if (reqKey.includes('mylists') || reqKey.includes('/users/')) {
        this.inFlight.delete(reqKey);
      }
    }
  }

  clear(): void {
    this.inFlight.clear();
    this.memoryCache.clear();
    this.hits = 0;
    this.misses = 0;
    this.purgeAllBrowserStorage();
    void cloudCatalogService.clearAllLocalAndRecentCaches();
  }

  async purgeAllCachesOnly(): Promise<void> {
    this.inFlight.clear();
    this.memoryCache.clear();
    this.hits = 0;
    this.misses = 0;

    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const exactKeysToRemove = [
          'is_api_unreachable',
          'animeHistory',
          'adminSliderSettings',
          'adminAnimeCuration',
          'otaku_chat_history',
          'otaku_widget_chat_v2',
        ];
        exactKeysToRemove.forEach((k) => {
          try {
            localStorage.removeItem(k);
          } catch {}
        });

        const toRemove: string[] = [];
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (
            k &&
            (k.startsWith('client_') ||
              k.startsWith('direct_') ||
              k.startsWith('servers_v') ||
              k.startsWith('elite_') ||
              k.startsWith('mod_user_data_') ||
              k.startsWith('last_ad_ts_') ||
              k.startsWith('otaku_recent_episodes_device_') ||
              k.startsWith('otaku_cloud_') ||
              k.startsWith('otaku_pref_server_host_') ||
              k.startsWith(SWR_PERSIST_PREFIX))
          ) {
            toRemove.push(k);
          }
        }
        toRemove.forEach((k) => {
          try {
            localStorage.removeItem(k);
          } catch {}
        });
      }

      try {
        sessionStorage.clear();
      } catch {}

      if (typeof window !== 'undefined' && 'caches' in window) {
        const names = await caches.keys().catch(() => []);
        await Promise.all(names.map((n) => caches.delete(n).catch(() => {})));
      }

      await cloudCatalogService.clearAllLocalAndRecentCaches();

      if (typeof indexedDB !== 'undefined' && typeof indexedDB.databases === 'function') {
        const dbs = await indexedDB.databases().catch(() => []);
        for (const dbInfo of dbs) {
          if (dbInfo.name && dbInfo.name.startsWith('firestore/')) {
            try {
              indexedDB.deleteDatabase(dbInfo.name);
            } catch {}
          }
        }
      }
    } catch {}
  }

  private isMeaningfulData(data: any): boolean {
    if (data === null || data === undefined) return false;
    if (Array.isArray(data)) return data.length > 0;
    if (typeof data === 'object') {
      if ('top5' in data || 'recentEpisodes' in data || 'popular' in data || 'currentSeason' in data) {
        return Boolean(
          (Array.isArray(data.top5) && data.top5.length > 0) ||
          (Array.isArray(data.recentEpisodes) && data.recentEpisodes.length > 0) ||
          (Array.isArray(data.popular) && data.popular.length > 0) ||
          (Array.isArray(data.currentSeason) && data.currentSeason.length > 0) ||
          (Array.isArray(data.schedule) && data.schedule.length > 0)
        );
      }
    }
    return true;
  }

  async fetchWithRevalidate<T>(
    key: string,
    url: string,
    onSuccess: (data: T) => void,
    ttlMs: number = 15 * 60 * 1000,
    options?: { forceRefresh?: boolean; onError?: (err: unknown) => void }
  ): Promise<T | null> {
    const forceRefresh = options?.forceRefresh === true;
    const rawCached = forceRefresh ? null : this.get<T>(key);
    const cached = rawCached !== null && this.isMeaningfulData(rawCached) ? rawCached : null;

    if (cached !== null) {
      onSuccess(cached);
      if (!forceRefresh) {
        return cached;
      }
    } else {
      this.misses++;
    }

    const requestKey = forceRefresh ? `${url}::force` : url;
    let fetchPromise = this.inFlight.get(requestKey);
    if (!fetchPromise) {
      fetchPromise = (async () => {
        try {
          const res = await fetch(url, forceRefresh ? { cache: 'no-store' } : undefined);
          if (!res.ok) throw new Error(`HTTP error ${res.status}`);
          const json = await res.json();
          if (json && json.success && json.data !== undefined && this.isMeaningfulData(json.data)) {
            this.set(key, json.data, ttlMs);
            onSuccess(json.data);
            return json.data;
          }
          if (!cached && options?.onError) {
            options.onError(new Error(json?.message || 'Empty response payload'));
          }
        } catch (err) {
          console.warn(`[DirectFetch] Background request failed for ${url}:`, err);
          if (!cached && options?.onError) {
            options.onError(err);
          }
        } finally {
          this.inFlight.delete(requestKey);
        }
        return cached;
      })();

      this.inFlight.set(requestKey, fetchPromise);
    } else {
      fetchPromise
        .then((freshData) => {
          if (freshData && this.isMeaningfulData(freshData)) onSuccess(freshData);
        })
        .catch(() => {});
    }

    const result = await fetchPromise;
    return result !== undefined ? result : cached;
  }

  getStats(): ClientCacheStats {
    const total = this.hits + this.misses;
    return {
      memoryItemsCount: this.memoryCache.size,
      localStorageKeysCount: typeof localStorage !== 'undefined' ? localStorage.length : 0,
      hits: this.hits,
      misses: this.misses,
      hitRatioPercent: total > 0 ? Math.round((this.hits / total) * 100) : 0,
      inFlightRequestsCount: this.inFlight.size,
    };
  }
}

export const clientCache = new ClientCacheManager();

import { doc, getDoc, setDoc } from 'firebase/firestore';
import { Capacitor } from '@capacitor/core';
import { auth, db } from '../firebase';
import { handleFirestoreError, OperationType } from '../firebaseUtils';
import { APP_LATEST_RELEASE, APP_RELEASE_DATE, APP_VERSION } from '../utils/appInfo';
import { openExternalUrl } from '../utils/externalNavigation';

export interface AppUpdateConfig {
  enabled: boolean;
  latestVersion: string;
  minSupportedVersion: string;
  downloadUrl: string;
  releaseDate: string;
  title: string;
  changelog: string[];
  forceUpdate: boolean;
  updatedAt?: number;
  updatedBy?: string;
}

export interface AppUpdateStatus {
  currentVersion: string;
  latestVersion: string;
  minSupportedVersion: string;
  downloadUrl: string;
  releaseDate: string;
  title: string;
  changelog: string[];
  hasUpdate: boolean;
  isForced: boolean;
  hasApkLink: boolean;
  source: 'firestore' | 'server' | 'both' | 'local';
}

export const DEFAULT_APP_UPDATE_CONFIG: AppUpdateConfig = {
  enabled: true,
  latestVersion: APP_VERSION,
  minSupportedVersion: '',
  downloadUrl: '',
  releaseDate: APP_RELEASE_DATE,
  title: APP_LATEST_RELEASE.title,
  changelog: [...APP_LATEST_RELEASE.highlights],
  forceUpdate: false,
};

const UPDATE_CACHE_KEY = 'otaku_app_update_status_v1';
const UPDATE_DISMISS_KEY = 'otaku_dismissed_update_version_v1';
const UPDATE_CACHE_TTL_MS = 10 * 60 * 1000;

export function normalizeSemver(raw?: string | null): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/^v/i, '')
    .split(/[\s+-]/)[0];
  if (!/^\d+(?:\.\d+){0,3}$/.test(cleaned)) return '';
  return cleaned;
}

export function compareSemver(a?: string | null, b?: string | null): number {
  const na = normalizeSemver(a);
  const nb = normalizeSemver(b);
  if (!na && !nb) return 0;
  if (!na) return -1;
  if (!nb) return 1;
  const pa = na.split('.').map((n) => parseInt(n, 10) || 0);
  const pb = nb.split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i++) {
    const va = pa[i] || 0;
    const vb = pb[i] || 0;
    if (va > vb) return 1;
    if (va < vb) return -1;
  }
  return 0;
}

export function isValidUpdateDownloadUrl(raw?: string | null): boolean {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function sanitizeAppUpdateConfig(raw: any): AppUpdateConfig {
  const latestVersion = normalizeSemver(raw?.latestVersion) || APP_VERSION;
  const minSupportedVersion = normalizeSemver(raw?.minSupportedVersion);
  const rawUrl = String(raw?.downloadUrl || '').trim().slice(0, 1000);
  const downloadUrl = isValidUpdateDownloadUrl(rawUrl) ? rawUrl : '';
  const releaseDate = String(raw?.releaseDate || '').trim().slice(0, 32) || APP_RELEASE_DATE;
  const title = String(raw?.title || '').trim().slice(0, 160);
  const changelog = Array.isArray(raw?.changelog)
    ? raw.changelog
        .map((line: any) => String(line || '').trim().slice(0, 300))
        .filter((line: string) => line.length > 0)
        .slice(0, 20)
    : [];

  return {
    enabled: raw?.enabled !== false,
    latestVersion,
    minSupportedVersion,
    downloadUrl,
    releaseDate,
    title,
    changelog,
    forceUpdate: Boolean(raw?.forceUpdate),
    updatedAt: typeof raw?.updatedAt === 'number' ? raw.updatedAt : undefined,
    updatedBy: typeof raw?.updatedBy === 'string' ? raw.updatedBy.slice(0, 128) : undefined,
  };
}

export function getDismissedUpdateVersion(): string {
  try {
    return normalizeSemver(localStorage.getItem(UPDATE_DISMISS_KEY));
  } catch {
    return '';
  }
}

export function dismissUpdateVersion(version: string): void {
  const norm = normalizeSemver(version);
  if (!norm) return;
  try {
    localStorage.setItem(UPDATE_DISMISS_KEY, norm);
  } catch {
    // ignore storage errors
  }
}

function readCachedStatus(): AppUpdateStatus | null {
  try {
    const raw = sessionStorage.getItem(UPDATE_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.ts !== 'number' || !parsed.status) return null;
    if (Date.now() - parsed.ts > UPDATE_CACHE_TTL_MS) return null;
    if (parsed.status.currentVersion !== APP_VERSION) return null;
    return parsed.status as AppUpdateStatus;
  } catch {
    return null;
  }
}

function writeCachedStatus(status: AppUpdateStatus): void {
  try {
    sessionStorage.setItem(UPDATE_CACHE_KEY, JSON.stringify({ ts: Date.now(), status }));
  } catch {
    // ignore storage errors
  }
}

export function clearAppUpdateCache(): void {
  try {
    sessionStorage.removeItem(UPDATE_CACHE_KEY);
  } catch {
    // ignore
  }
}

export async function fetchAppUpdateConfigFromFirestore(): Promise<AppUpdateConfig | null> {
  try {
    const snap = await getDoc(doc(db, 'globalSettings', 'appUpdate'));
    if (!snap.exists()) return null;
    return sanitizeAppUpdateConfig(snap.data());
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, 'globalSettings/appUpdate');
    return null;
  }
}

export async function saveAppUpdateConfig(
  input: Omit<AppUpdateConfig, 'updatedAt' | 'updatedBy'>,
): Promise<AppUpdateConfig> {
  const cleaned = sanitizeAppUpdateConfig(input);
  const payload: AppUpdateConfig = {
    ...cleaned,
    updatedAt: Date.now(),
    updatedBy: String(auth.currentUser?.email || auth.currentUser?.uid || '').slice(0, 128),
  };
  try {
    await setDoc(doc(db, 'globalSettings', 'appUpdate'), payload, { merge: true });
    clearAppUpdateCache();
    return payload;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'globalSettings/appUpdate');
    throw err;
  }
}

export async function fetchAppUpdateStatus(options: { force?: boolean } = {}): Promise<AppUpdateStatus> {
  if (!options.force) {
    const cached = readCachedStatus();
    if (cached) return cached;
  }

  const [fsCfgRes, healthRes] = await Promise.allSettled([
    getDoc(doc(db, 'globalSettings', 'appUpdate'))
      .then((snap) => (snap.exists() ? sanitizeAppUpdateConfig(snap.data()) : null))
      .catch(() => null),
    (async () => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      try {
        const res = await fetch('/api/system/health', { cache: 'no-store', signal: controller.signal });
        if (!res.ok) return null;
        return await res.json();
      } catch {
        return null;
      } finally {
        clearTimeout(timer);
      }
    })(),
  ]);

  const fsCfg = fsCfgRes.status === 'fulfilled' ? fsCfgRes.value : null;
  const healthJson = healthRes.status === 'fulfilled' ? healthRes.value : null;

  const serverVerRaw = healthJson?.data?.appVersion || healthJson?.appVersion || '';
  const serverVer = normalizeSemver(serverVerRaw);
  const serverUpdateCfg = healthJson?.data?.updateConfig || healthJson?.updateConfig
    ? sanitizeAppUpdateConfig(healthJson?.data?.updateConfig || healthJson?.updateConfig)
    : null;
  const serverReleaseDate = String(healthJson?.data?.releaseDate || healthJson?.releaseDate || '').trim();

  const activeCfg = fsCfg || serverUpdateCfg;
  const cfgEnabled = activeCfg ? activeCfg.enabled !== false : true;

  let latestVersion = APP_VERSION;
  let source: AppUpdateStatus['source'] = 'local';

  if (serverVer && compareSemver(serverVer, latestVersion) > 0) {
    latestVersion = serverVer;
    source = 'server';
  }
  if (cfgEnabled && activeCfg?.latestVersion && compareSemver(activeCfg.latestVersion, latestVersion) > 0) {
    latestVersion = activeCfg.latestVersion;
    source = serverVer ? 'both' : 'firestore';
  } else if (cfgEnabled && fsCfg && serverVer && source === 'server') {
    source = 'both';
  } else if (cfgEnabled && fsCfg && source === 'local') {
    source = 'firestore';
  }

  const minSupportedVersion = cfgEnabled ? (activeCfg?.minSupportedVersion || '') : '';
  const downloadUrl = cfgEnabled && activeCfg?.downloadUrl && isValidUpdateDownloadUrl(activeCfg.downloadUrl)
    ? activeCfg.downloadUrl
    : '';
  const releaseDate = (cfgEnabled && activeCfg?.releaseDate) || serverReleaseDate || APP_RELEASE_DATE;
  const title = (cfgEnabled && activeCfg?.title) || APP_LATEST_RELEASE.title;
  const changelog =
    cfgEnabled && activeCfg?.changelog && activeCfg.changelog.length > 0
      ? activeCfg.changelog
      : [...APP_LATEST_RELEASE.highlights];

  const hasUpdate = cfgEnabled && compareSemver(latestVersion, APP_VERSION) > 0;
  const belowMinSupported =
    Boolean(minSupportedVersion) && compareSemver(APP_VERSION, minSupportedVersion) < 0;
  const isForced = hasUpdate && (Boolean(activeCfg?.forceUpdate) || belowMinSupported);

  const status: AppUpdateStatus = {
    currentVersion: APP_VERSION,
    latestVersion,
    minSupportedVersion,
    downloadUrl,
    releaseDate,
    title,
    changelog,
    hasUpdate,
    isForced,
    hasApkLink: Boolean(downloadUrl),
    source,
  };

  if (fsCfg || healthJson) {
    writeCachedStatus(status);
  }

  return status;
}

export async function refreshWebAppCachesAndReload(): Promise<void> {
  try {
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    }
  } catch {
    // ignore
  }
  window.location.reload();
}

export async function triggerAppUpdateAction(status: AppUpdateStatus): Promise<void> {
  if (status.downloadUrl && isValidUpdateDownloadUrl(status.downloadUrl)) {
    if (Capacitor.isNativePlatform()) {
      await openExternalUrl(status.downloadUrl);
      return;
    }
    const anchor = document.createElement('a');
    anchor.href = status.downloadUrl;
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    return;
  }
  await refreshWebAppCachesAndReload();
}

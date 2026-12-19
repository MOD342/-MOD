import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { firebaseClientConfig } from '../config/firebaseRuntimeConfig';

export const DEFAULT_PRODUCTION_API_URL = 'https://mod.z-mod342.workers.dev';
export const GLOBAL_API_URL_STORAGE_KEY = 'otakumod_global_permanent_api_url';
export const GLOBAL_API_UPDATED_AT_KEY = 'otakumod_global_permanent_api_updated_at';
export const CUSTOM_API_HOST_KEY = 'custom_api_host';
export const CUSTOM_API_HOST_TS_KEY = 'otakumod_custom_api_host_ts';
export const GLOBAL_API_URL_CHANGED_EVENT = 'otaku:api-url-changed';

let memoryGlobalPermanentApiUrl = '';
let memoryGlobalUpdatedAtMs = 0;

function readInitialGlobalStorage() {
  if (typeof window === 'undefined') return;
  try {
    const saved = localStorage.getItem(GLOBAL_API_URL_STORAGE_KEY) || '';
    const norm = normalizeRemoteApiUrl(saved);
    if (norm) {
      memoryGlobalPermanentApiUrl = norm;
    } else if (saved) {
      localStorage.removeItem(GLOBAL_API_URL_STORAGE_KEY);
    }
    const ts = Number(localStorage.getItem(GLOBAL_API_UPDATED_AT_KEY) || '0');
    if (Number.isFinite(ts) && ts > 0) {
      memoryGlobalUpdatedAtMs = ts;
    }
  } catch {}
}

export function isRunningInAPKOrExternalShell(): boolean {
  if (typeof window === 'undefined') return false;
  const protocol = window.location.protocol;
  const host = window.location.hostname;

  const cap = (window as any).Capacitor;
  const isCapacitorNative = Boolean(
    cap &&
      typeof cap.isNativePlatform === 'function' &&
      cap.isNativePlatform(),
  );

  if (
    protocol === 'file:' ||
    protocol === 'capacitor:' ||
    protocol === 'ionic:' ||
    protocol === 'content:' ||
    isCapacitorNative ||
    Boolean((window as any).cordova) ||
    Boolean((window as any).AndroidInterface) ||
    Boolean((window as any).ReactNativeWebView)
  ) {
    return true;
  }

  // Capacitor on Android serves the bundled assets over https://localhost without a port
  if (host === 'localhost' && !window.location.port) {
    return true;
  }

  return false;
}

export function isDeprecatedRemoteApiHost(rawUrl: string | null | undefined): boolean {
  if (!rawUrl) return false;
  const lower = rawUrl.trim().toLowerCase();
  return lower.includes('anime-mod-production.up.railway.app');
}

export function isEphemeralCloudHost(rawUrl: string | null | undefined): boolean {
  if (!rawUrl) return false;
  const lower = rawUrl.trim().toLowerCase();
  return (
    lower.includes('your-public-deployed') ||
    lower.includes('example.com') ||
    lower.includes('your-domain') ||
    lower.includes('ais-dev-') ||
    lower.includes('ais-pre-') ||
    lower.includes('.run.app') ||
    isDeprecatedRemoteApiHost(lower)
  );
}

export function normalizeRemoteApiUrl(rawUrl: string | null | undefined): string {
  if (!rawUrl) return '';
  let candidate = String(rawUrl).trim();
  if (!candidate) return '';
  if (!/^https?:\/\//i.test(candidate)) {
    candidate = `https://${candidate}`;
  }
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    const origin = parsed.origin.replace(/\/+$/, '');
    if (isEphemeralCloudHost(origin) || isDeprecatedRemoteApiHost(origin)) return '';
    const host = parsed.hostname.toLowerCase();
    if (
      !host ||
      host.length < 3 ||
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '[::1]'
    ) {
      return '';
    }
    return origin;
  } catch {
    return '';
  }
}

export function isValidRemoteApiHost(rawUrl: string | null | undefined): boolean {
  return Boolean(normalizeRemoteApiUrl(rawUrl));
}

// Initialize synchronous boot cache after helper definitions
readInitialGlobalStorage();

export function getStoredGlobalPermanentApiUrl(): string {
  if (memoryGlobalPermanentApiUrl) return memoryGlobalPermanentApiUrl;
  if (typeof window !== 'undefined') {
    try {
      const saved = normalizeRemoteApiUrl(localStorage.getItem(GLOBAL_API_URL_STORAGE_KEY));
      if (saved) {
        memoryGlobalPermanentApiUrl = saved;
        return saved;
      }
    } catch {}
  }
  return '';
}

export function getGlobalPermanentApiUpdatedAt(): number {
  if (memoryGlobalUpdatedAtMs > 0) return memoryGlobalUpdatedAtMs;
  if (typeof window !== 'undefined') {
    try {
      const ts = Number(localStorage.getItem(GLOBAL_API_UPDATED_AT_KEY) || '0');
      if (Number.isFinite(ts) && ts > 0) {
        memoryGlobalUpdatedAtMs = ts;
        return ts;
      }
    } catch {}
  }
  return 0;
}

export function getEffectivePermanentApiUrl(): string {
  const globalSaved = getStoredGlobalPermanentApiUrl();
  if (globalSaved) return globalSaved;

  const envUrl = normalizeRemoteApiUrl((import.meta as any).env?.VITE_API_URL);
  if (envUrl) return envUrl;

  return DEFAULT_PRODUCTION_API_URL.replace(/\/+$/, '');
}

export function setCustomApiHostOverride(rawUrl: string): string {
  const normalized = normalizeRemoteApiUrl(rawUrl);
  if (!normalized) return '';
  try {
    localStorage.setItem(CUSTOM_API_HOST_KEY, normalized);
    localStorage.setItem(CUSTOM_API_HOST_TS_KEY, String(Date.now()));
  } catch {}
  if (typeof window !== 'undefined') {
    try {
      window.dispatchEvent(
        new CustomEvent(GLOBAL_API_URL_CHANGED_EVENT, {
          detail: { url: normalized, source: 'custom' },
        }),
      );
    } catch {}
  }
  return normalized;
}

export function clearCustomApiHostOverride(): void {
  try {
    localStorage.removeItem(CUSTOM_API_HOST_KEY);
    localStorage.removeItem(CUSTOM_API_HOST_TS_KEY);
  } catch {}
  if (typeof window !== 'undefined') {
    try {
      window.dispatchEvent(
        new CustomEvent(GLOBAL_API_URL_CHANGED_EVENT, {
          detail: { url: getEffectivePermanentApiUrl(), source: 'reset' },
        }),
      );
    } catch {}
  }
}

export function syncGlobalPermanentApiUrlFromConfig(
  rawUrl: string | null | undefined,
  updatedAtMs?: number,
): boolean {
  const nextUrl = normalizeRemoteApiUrl(rawUrl);
  if (!nextUrl) return false;

  const incomingTs = Number.isFinite(updatedAtMs) && (updatedAtMs || 0) > 0 ? Number(updatedAtMs) : Date.now();
  const prevUrl = getStoredGlobalPermanentApiUrl();
  const prevTs = getGlobalPermanentApiUpdatedAt();

  // Ignore strictly older snapshots when we already hold a newer timestamp
  if (prevTs > 0 && incomingTs > 0 && incomingTs < prevTs && prevUrl === nextUrl) {
    return false;
  }

  const changed = prevUrl !== nextUrl;
  memoryGlobalPermanentApiUrl = nextUrl;
  memoryGlobalUpdatedAtMs = Math.max(prevTs, incomingTs);

  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(GLOBAL_API_URL_STORAGE_KEY, nextUrl);
      localStorage.setItem(GLOBAL_API_UPDATED_AT_KEY, String(memoryGlobalUpdatedAtMs));

      // Clear stale local custom_api_host override whenever Admin pushes a newer global permanent URL
      const customTs = Number(localStorage.getItem(CUSTOM_API_HOST_TS_KEY) || '0');
      const hasCustom = Boolean(localStorage.getItem(CUSTOM_API_HOST_KEY));
      if (hasCustom && (changed || customTs <= memoryGlobalUpdatedAtMs)) {
        localStorage.removeItem(CUSTOM_API_HOST_KEY);
        localStorage.removeItem(CUSTOM_API_HOST_TS_KEY);
      }
    } catch {}

    if (changed) {
      try {
        window.dispatchEvent(
          new CustomEvent(GLOBAL_API_URL_CHANGED_EVENT, {
            detail: { url: nextUrl, previousUrl: prevUrl, updatedAtMs: memoryGlobalUpdatedAtMs, source: 'admin_global' },
          }),
        );
      } catch {}
    }
  }

  return changed;
}

export function parseTimestampMs(raw: unknown): number {
  if (!raw) return 0;
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'string') {
    const parsed = Date.parse(raw);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  if (typeof raw === 'object') {
    const obj = raw as any;
    if (typeof obj.toMillis === 'function') return obj.toMillis();
    if (typeof obj.seconds === 'number') return obj.seconds * 1000;
  }
  return 0;
}

export async function fetchGlobalApiConfigViaRest(): Promise<{ url: string; updatedAtMs: number } | null> {
  if (!firebaseClientConfig?.projectId) return null;
  const dbId = firebaseClientConfig.firestoreDatabaseId || '(default)';
  const endpoint = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    firebaseClientConfig.projectId,
  )}/databases/${encodeURIComponent(dbId)}/documents/globalSettings/apiConfig`;

  const extractFields = (docJson: any): { url: string; updatedAtMs: number } | null => {
    const fields = docJson?.fields;
    if (!fields) return null;
    const rawUrl = fields?.permanentApiUrl?.stringValue || '';
    const cleanUrl = normalizeRemoteApiUrl(rawUrl);
    if (!cleanUrl) return null;
    const updatedAtMs =
      Number(fields?.updatedAtMs?.integerValue || fields?.updatedAtMs?.doubleValue || 0) ||
      parseTimestampMs(fields?.updatedAt?.timestampValue || fields?.updatedAt?.stringValue) ||
      Date.now();
    return { url: cleanUrl, updatedAtMs };
  };

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6500);
    try {
      const res = await fetch(endpoint, {
        method: 'GET',
        cache: 'no-store',
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });
      if (res.ok) {
        const json = await res.json();
        const extracted = extractFields(json);
        if (extracted) {
          syncGlobalPermanentApiUrlFromConfig(extracted.url, extracted.updatedAtMs);
          return extracted;
        }
      }
    } finally {
      clearTimeout(timer);
    }
  } catch {}

  if (Capacitor.isNativePlatform()) {
    try {
      const nativeRes = await CapacitorHttp.get({
        url: endpoint,
        headers: { Accept: 'application/json' },
        connectTimeout: 6500,
        readTimeout: 6500,
      });
      if (nativeRes.status >= 200 && nativeRes.status < 300) {
        const data = typeof nativeRes.data === 'string' ? JSON.parse(nativeRes.data) : nativeRes.data;
        const extracted = extractFields(data);
        if (extracted) {
          syncGlobalPermanentApiUrlFromConfig(extracted.url, extracted.updatedAtMs);
          return extracted;
        }
      }
    } catch {}
  }

  return null;
}

export interface ApiHealthProbeResult {
  ok: boolean;
  url: string;
  status: number;
  latencyMs: number;
  message: string;
}

export async function probePermanentApiHealth(rawUrl: string, timeoutMs = 8000): Promise<ApiHealthProbeResult> {
  const cleanUrl = normalizeRemoteApiUrl(rawUrl);
  if (!cleanUrl) {
    return {
      ok: false,
      url: rawUrl,
      status: 0,
      latencyMs: 0,
      message: 'الرابط غير صالح. تأكد من إدخال رابط يبدأ بـ https:// ولا يشير لنطاق معاينة مؤقت.',
    };
  }

  const target = `${cleanUrl}/api/system/health`;
  const startedAt = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(target, {
      method: 'GET',
      mode: 'cors',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    const latencyMs = Math.max(1, Date.now() - startedAt);
    const ct = res.headers.get('content-type') || '';
    if (res.ok && ct.includes('application/json')) {
      const data = await res.json().catch(() => null);
      if (data && (data.success || data.status === 'ok' || data.healthy)) {
        return {
          ok: true,
          url: cleanUrl,
          status: res.status,
          latencyMs,
          message: `الخادم متصل ويعمل بكفاءة (${latencyMs}ms)`,
        };
      }
    }
    if (res.ok) {
      return {
        ok: true,
        url: cleanUrl,
        status: res.status,
        latencyMs,
        message: `الرابط استجاب برمز ${res.status} (${latencyMs}ms)`,
      };
    }
    return {
      ok: false,
      url: cleanUrl,
      status: res.status,
      latencyMs,
      message: `الرابط استجاب بخطأ HTTP ${res.status}`,
    };
  } catch (err: any) {
    if (Capacitor.isNativePlatform()) {
      try {
        const nativeRes = await CapacitorHttp.get({
          url: target,
          headers: { Accept: 'application/json' },
          connectTimeout: timeoutMs,
          readTimeout: timeoutMs,
        });
        const latencyMs = Math.max(1, Date.now() - startedAt);
        if (nativeRes.status >= 200 && nativeRes.status < 300) {
          return {
            ok: true,
            url: cleanUrl,
            status: nativeRes.status,
            latencyMs,
            message: `الخادم متصل ويعمل (${latencyMs}ms)`,
          };
        }
      } catch {}
    }

    return {
      ok: false,
      url: cleanUrl,
      status: 0,
      latencyMs: Math.max(1, Date.now() - startedAt),
      message:
        err?.name === 'AbortError'
          ? 'انتهت مهلة الاتصال بالخادم (Timeout).'
          : `تعذر الوصول للرابط: ${err?.message || 'خطأ شبكة أو CORS'}`,
    };
  } finally {
    clearTimeout(timer);
  }
}

export function hasModernWatchServers(servers: unknown): boolean {
  if (!Array.isArray(servers) || servers.length === 0) return false;
  return servers.some((s: any) => {
    if (!s || s.category === 'download' || !s.url) return false;
    const h = `${s.serverName || ''} ${s.url || ''}`.toLowerCase();
    return !h.includes('sibnet');
  });
}

export function rewriteRelativeApiUrlsInPayload(payload: any, baseOrigin: string): any {
  const cleanOrigin = (baseOrigin || '').trim().replace(/\/+$/, '');
  if (!cleanOrigin || !payload || typeof payload !== 'object') return payload;

  const rewriteStr = (val: unknown): any =>
    typeof val === 'string' && val.startsWith('/api/') ? `${cleanOrigin}${val}` : val;

  if (Array.isArray(payload)) {
    return payload.map((item) => rewriteRelativeApiUrlsInPayload(item, cleanOrigin));
  }

  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(payload)) {
    if (typeof v === 'string') {
      out[k] = rewriteStr(v);
    } else if (v && typeof v === 'object') {
      out[k] = rewriteRelativeApiUrlsInPayload(v, cleanOrigin);
    } else {
      out[k] = v;
    }
  }
  return out;
}

export function isLocalDevOrPreviewOrigin(): boolean {
  if (typeof window === 'undefined') return false;
  if (isRunningInAPKOrExternalShell()) return false;
  const protocol = window.location.protocol;
  if (protocol !== 'http:' && protocol !== 'https:') return false;
  const host = window.location.hostname.toLowerCase();
  return (
    (host === 'localhost' && Boolean(window.location.port)) ||
    host === '127.0.0.1' ||
    host.includes('.run.app') ||
    host.includes('ais-dev-') ||
    host.includes('ais-pre-') ||
    host.endsWith('.googleusercontent.com') ||
    host.endsWith('.usercontent.goog')
  );
}

export function isHostedBackendOrigin(): boolean {
  if (typeof window === 'undefined') return false;
  if (isRunningInAPKOrExternalShell()) return false;
  const protocol = window.location.protocol;
  if (protocol !== 'http:' && protocol !== 'https:') return false;
  const host = window.location.hostname.toLowerCase();
  return (
    host.endsWith('.up.railway.app') ||
    host.endsWith('.onrender.com') ||
    host.endsWith('.hf.space') ||
    host.endsWith('.workers.dev')
  );
}

export function isSameOriginFullStackWeb(): boolean {
  if (isLocalDevOrPreviewOrigin()) return true;
  if (!isHostedBackendOrigin()) return false;

  // If Admin configured a newer permanent API URL that differs from the current hosted origin,
  // do NOT trap the user on the old hosted origin.
  const globalUrl = getStoredGlobalPermanentApiUrl();
  if (globalUrl && typeof window !== 'undefined') {
    const currentOrigin = window.location.origin.replace(/\/+$/, '');
    if (currentOrigin !== globalUrl) {
      return false;
    }
  }
  return true;
}

export function getConfiguredEnvApiUrl(): string {
  if (isSameOriginFullStackWeb()) {
    return '';
  }
  const globalSaved = getStoredGlobalPermanentApiUrl();
  if (globalSaved) {
    return globalSaved;
  }
  const envUrl = normalizeRemoteApiUrl((import.meta as any).env?.VITE_API_URL);
  if (envUrl) {
    return envUrl;
  }
  if (isRunningInAPKOrExternalShell()) {
    return getEffectivePermanentApiUrl();
  }
  return '';
}

export function resolveApiBaseHost(): string {
  if (isLocalDevOrPreviewOrigin()) {
    return '';
  }

  const globalUrl = getStoredGlobalPermanentApiUrl();
  const globalUpdatedAt = getGlobalPermanentApiUpdatedAt();

  try {
    const storedHost = localStorage.getItem(CUSTOM_API_HOST_KEY);
    const customTs = Number(localStorage.getItem(CUSTOM_API_HOST_TS_KEY) || '0');
    if (storedHost && (isEphemeralCloudHost(storedHost) || (globalUrl && customTs > 0 && customTs < globalUpdatedAt))) {
      localStorage.removeItem(CUSTOM_API_HOST_KEY);
      localStorage.removeItem(CUSTOM_API_HOST_TS_KEY);
    } else if (isValidRemoteApiHost(storedHost)) {
      return normalizeRemoteApiUrl(storedHost);
    }
  } catch {}

  if (globalUrl) {
    if (typeof window !== 'undefined' && !isRunningInAPKOrExternalShell()) {
      const currentOrigin = window.location.origin.replace(/\/+$/, '');
      if (currentOrigin === globalUrl && isHostedBackendOrigin()) {
        return '';
      }
    }
    return globalUrl;
  }

  if (isSameOriginFullStackWeb()) {
    return '';
  }

  const envUrl = getConfiguredEnvApiUrl();
  if (envUrl) {
    return envUrl;
  }

  return getEffectivePermanentApiUrl();
}

export function resolveApiUrl(url: string): string {
  if (!url) return url;
  if (url.startsWith('/api')) {
    const configuredHost = resolveApiBaseHost();
    if (configuredHost) {
      return `${configuredHost}${url}`;
    }
  }
  return url;
}

export function resolveAbsoluteApiUrlForExternalIntent(url: string): string {
  if (!url) return url;
  const resolved = resolveApiUrl(url);
  if (resolved.startsWith('http://') || resolved.startsWith('https://')) {
    return resolved;
  }
  if (typeof window !== 'undefined' && resolved.startsWith('/')) {
    return `${window.location.origin}${resolved}`;
  }
  return resolved;
}


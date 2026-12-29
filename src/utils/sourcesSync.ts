import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { firebaseClientConfig } from '../config/firebaseRuntimeConfig';
import {
  DEFAULT_PRODUCTION_API_URL,
  resolveApiBaseHost,
} from './apiUrl';
import {
  decodeFirestoreRestDocument,
  recordResolvedOriginRedirect,
  setRuntimeSourcesRegistry,
  type SourcesRegistryConfig,
} from '../sources/registry';

export async function fetchRemoteHealedRedirects(): Promise<number> {
  const baseHost = (resolveApiBaseHost() || DEFAULT_PRODUCTION_API_URL).replace(/\/+$/, '');
  const endpoint = `${baseHost}/api/sources/redirects`;

  const applyPayload = (payload: any): number => {
    const list = Array.isArray(payload?.redirects) ? payload.redirects : [];
    let applied = 0;
    for (const entry of list) {
      if (
        entry &&
        typeof entry.sourceId === 'string' &&
        typeof entry.fromOrigin === 'string' &&
        typeof entry.toOrigin === 'string'
      ) {
        recordResolvedOriginRedirect(entry.sourceId, entry.fromOrigin, entry.toOrigin);
        applied++;
      }
    }
    return applied;
  };

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    try {
      const res = await fetch(endpoint, {
        method: 'GET',
        cache: 'no-store',
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });
      if (res.ok) {
        const json = await res.json();
        return applyPayload(json);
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
        connectTimeout: 4500,
        readTimeout: 4500,
      });
      if (nativeRes.status >= 200 && nativeRes.status < 300) {
        const data = typeof nativeRes.data === 'string' ? JSON.parse(nativeRes.data) : nativeRes.data;
        return applyPayload(data);
      }
    } catch {}
  }

  return 0;
}

export async function fetchGlobalSourcesRegistryViaRest(): Promise<SourcesRegistryConfig | null> {
  // Always kick off cloud-synced auto-healed redirect mirrors in parallel (non-blocking)
  void fetchRemoteHealedRedirects().catch(() => 0);

  if (!firebaseClientConfig?.projectId) return null;
  const dbId = firebaseClientConfig.firestoreDatabaseId || '(default)';
  const endpoint = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    firebaseClientConfig.projectId,
  )}/databases/${encodeURIComponent(dbId)}/documents/globalSettings/sourcesRegistry`;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5500);
    try {
      const res = await fetch(endpoint, {
        method: 'GET',
        cache: 'no-store',
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });
      if (res.ok) {
        const json = await res.json();
        const decoded = decodeFirestoreRestDocument(json);
        if (decoded && Array.isArray(decoded.sources)) {
          return setRuntimeSourcesRegistry(decoded, true);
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
        connectTimeout: 5500,
        readTimeout: 5500,
      });
      if (nativeRes.status >= 200 && nativeRes.status < 300) {
        const data = typeof nativeRes.data === 'string' ? JSON.parse(nativeRes.data) : nativeRes.data;
        const decoded = decodeFirestoreRestDocument(data);
        if (decoded && Array.isArray(decoded.sources)) {
          return setRuntimeSourcesRegistry(decoded, true);
        }
      }
    } catch {}
  }

  return null;
}

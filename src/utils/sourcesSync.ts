import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { firebaseClientConfig } from '../config/firebaseRuntimeConfig';
import {
  decodeFirestoreRestDocument,
  setRuntimeSourcesRegistry,
  type SourcesRegistryConfig,
} from '../sources/registry';

export async function fetchGlobalSourcesRegistryViaRest(): Promise<SourcesRegistryConfig | null> {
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

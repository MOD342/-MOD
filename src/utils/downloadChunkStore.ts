const PARTS_DB_NAME = 'anime_mod_dl_parts_v1';
const PARTS_STORE = 'parts';
const META_STORE = 'meta';

export interface DownloadPartMeta {
  itemId: string;
  mode: 'mp4-segmented' | 'mp4-stream' | 'hls' | 'chapter';
  totalBytes: number;
  partSize: number;
  totalParts: number;
  acceptRanges?: boolean;
  resolvedUrl?: string;
  hlsMediaUrl?: string;
  hlsSegmentUrls?: string[];
  hlsEstimatedTotal?: number;
  pageEntries?: Array<{ index?: number; url: string; fallbackUrl?: string }>;
  mimeType?: string;
  filename?: string;
  updatedAt: number;
}

function openPartsDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(PARTS_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(PARTS_STORE)) {
          db.createObjectStore(PARTS_STORE);
        }
        if (!db.objectStoreNames.contains(META_STORE)) {
          db.createObjectStore(META_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function partKey(itemId: string, partIndex: number): string {
  return `${itemId}::p_${partIndex}`;
}

export async function saveDownloadPartMeta(
  itemId: string,
  meta: DownloadPartMeta,
): Promise<boolean> {
  const db = await openPartsDb();
  if (!db) return false;
  return new Promise((resolve) => {
    const finish = (ok: boolean) => {
      try {
        db.close();
      } catch {}
      resolve(ok);
    };
    try {
      const tx = db.transaction(META_STORE, 'readwrite');
      tx.objectStore(META_STORE).put({ ...meta, itemId, updatedAt: Date.now() }, itemId);
      tx.oncomplete = () => finish(true);
      tx.onerror = () => finish(false);
      tx.onabort = () => finish(false);
    } catch {
      finish(false);
    }
  });
}

export async function getDownloadPartMeta(itemId: string): Promise<DownloadPartMeta | null> {
  const db = await openPartsDb();
  if (!db) return null;
  return new Promise((resolve) => {
    const finish = (val: DownloadPartMeta | null) => {
      try {
        db.close();
      } catch {}
      resolve(val);
    };
    try {
      const tx = db.transaction(META_STORE, 'readonly');
      const req = tx.objectStore(META_STORE).get(itemId);
      req.onsuccess = () => finish(req.result || null);
      req.onerror = () => finish(null);
      tx.onabort = () => finish(null);
    } catch {
      finish(null);
    }
  });
}

export async function saveDownloadPart(
  itemId: string,
  partIndex: number,
  blob: Blob,
): Promise<boolean> {
  const db = await openPartsDb();
  if (!db) return false;
  return new Promise((resolve) => {
    const finish = (ok: boolean) => {
      try {
        db.close();
      } catch {}
      resolve(ok);
    };
    try {
      const tx = db.transaction(PARTS_STORE, 'readwrite');
      tx.objectStore(PARTS_STORE).put(blob, partKey(itemId, partIndex));
      tx.oncomplete = () => finish(true);
      tx.onerror = () => finish(false);
      tx.onabort = () => finish(false);
    } catch {
      finish(false);
    }
  });
}

export async function getDownloadPart(
  itemId: string,
  partIndex: number,
): Promise<Blob | null> {
  const db = await openPartsDb();
  if (!db) return null;
  return new Promise((resolve) => {
    const finish = (val: Blob | null) => {
      try {
        db.close();
      } catch {}
      resolve(val);
    };
    try {
      const tx = db.transaction(PARTS_STORE, 'readonly');
      const req = tx.objectStore(PARTS_STORE).get(partKey(itemId, partIndex));
      req.onsuccess = () => finish(req.result instanceof Blob ? req.result : null);
      req.onerror = () => finish(null);
      tx.onabort = () => finish(null);
    } catch {
      finish(null);
    }
  });
}

export async function getCompletedPartMap(
  itemId: string,
): Promise<Map<number, number>> {
  const result = new Map<number, number>();
  const db = await openPartsDb();
  if (!db) return result;
  return new Promise((resolve) => {
    const finish = () => {
      try {
        db.close();
      } catch {}
      resolve(result);
    };
    try {
      const prefix = `${itemId}::p_`;
      const range = IDBKeyRange.bound(prefix, `${prefix}\uffff`);
      const tx = db.transaction(PARTS_STORE, 'readonly');
      const req = tx.objectStore(PARTS_STORE).openCursor(range);
      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor) return;
        const k = String(cursor.key || '');
        const idx = parseInt(k.slice(prefix.length), 10);
        const val = cursor.value;
        if (!isNaN(idx) && val instanceof Blob && val.size > 0) {
          result.set(idx, val.size);
        }
        cursor.continue();
      };
      tx.oncomplete = finish;
      tx.onerror = finish;
      tx.onabort = finish;
    } catch {
      finish();
    }
  });
}

export async function getSequentialStreamParts(
  itemId: string,
): Promise<{ partIndices: number[]; totalBytes: number }> {
  const map = await getCompletedPartMap(itemId);
  const partIndices = Array.from(map.keys()).sort((a, b) => a - b);
  let totalBytes = 0;
  for (const idx of partIndices) {
    totalBytes += map.get(idx) || 0;
  }
  return { partIndices, totalBytes };
}

export async function assemblePartsAsBlob(
  itemId: string,
  partIndices: number[],
  mimeType = 'video/mp4',
): Promise<Blob | null> {
  if (partIndices.length === 0) return null;
  const blobs: Blob[] = [];
  for (const idx of partIndices) {
    const b = await getDownloadPart(itemId, idx);
    if (!b || b.size <= 0) return null;
    blobs.push(b);
  }
  return new Blob(blobs, { type: mimeType });
}

export async function deleteDownloadParts(itemId: string): Promise<void> {
  const db = await openPartsDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    const finish = () => {
      try {
        db.close();
      } catch {}
      resolve();
    };
    try {
      const tx = db.transaction([PARTS_STORE, META_STORE], 'readwrite');
      tx.objectStore(META_STORE).delete(itemId);
      const prefix = `${itemId}::p_`;
      const range = IDBKeyRange.bound(prefix, `${prefix}\uffff`);
      const req = tx.objectStore(PARTS_STORE).openCursor(range);
      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor) return;
        cursor.delete();
        cursor.continue();
      };
      tx.oncomplete = finish;
      tx.onerror = finish;
      tx.onabort = finish;
    } catch {
      finish();
    }
  });
}

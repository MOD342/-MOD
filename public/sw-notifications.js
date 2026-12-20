// Notification & Background Sync Service Worker for Otaku MOD
// Intentionally omits any fetch/CacheStorage handlers to preserve live direct-fetch behavior.

const DB_NAME = 'otaku_sw_bg_db';
const DB_VERSION = 1;
const STORE_NAME = 'kv';
const CONFIG_KEY = 'bgConfig';
const STATE_KEY = 'bgState';

const HOTLINK_HOSTS = [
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

function openBgDb() {
  return new Promise((resolve, reject) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    } catch (err) {
      reject(err);
    }
  });
}

async function readIdbValue(key, fallback) {
  let db = null;
  try {
    db = await openBgDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => resolve(req.result !== undefined ? req.result : fallback);
      req.onerror = () => resolve(fallback);
    });
  } catch {
    return fallback;
  } finally {
    try {
      db?.close();
    } catch {}
  }
}

async function writeIdbValue(key, value) {
  let db = null;
  try {
    db = await openBgDb();
    await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(value, key);
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
    });
  } catch {
  } finally {
    try {
      db?.close();
    } catch {}
  }
}

function mergeBounded(existingList, newList, maxCount = 160) {
  const seen = new Set();
  const combined = [];
  for (const item of [...(Array.isArray(existingList) ? existingList : []), ...(Array.isArray(newList) ? newList : [])]) {
    if (typeof item === 'string' && item && !seen.has(item)) {
      seen.add(item);
      combined.push(item);
    }
  }
  return combined.slice(-maxCount);
}

function normalizeMatchKey(raw) {
  return String(raw || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function cleanTitleSimple(raw) {
  return String(raw || '')
    .replace(/\s*\(?\s*الحلقة\s*\d+[\d.]*\s*\)?\s*/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

async function fetchWithTimeout(url, init = {}, timeoutMs = 8500) {
  if (typeof AbortController === 'undefined') {
    return fetch(url, init);
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function resolveSwAssetUrl(rawUrl, fallbackUrl, apiBaseUrl, isBodyImage = false) {
  var trimmed = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  if (!trimmed) return fallbackUrl;
  try {
    var base = apiBaseUrl || self.location.origin;
    var candidate = trimmed.startsWith('/api/')
      ? new URL(trimmed, base).toString()
      : new URL(trimmed, self.location.origin).toString();
    var resolved = new URL(candidate);
    if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') {
      return fallbackUrl;
    }
    if (isBodyImage && /\/(app_icon|notif_badge)\.png$/i.test(resolved.pathname)) {
      return fallbackUrl;
    }
    var hostLower = resolved.hostname.toLowerCase();
    var needsProxy =
      !resolved.pathname.includes('/api/manga/image-proxy') &&
      HOTLINK_HOSTS.some((h) => hostLower.includes(h));
    if (needsProxy && apiBaseUrl) {
      return `${apiBaseUrl.replace(/\/+$/, '')}/api/manga/image-proxy?url=${encodeURIComponent(resolved.toString())}`;
    }
    return resolved.toString();
  } catch {}
  return fallbackUrl;
}

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('message', (event) => {
  const data = event?.data;
  if (!data || typeof data !== 'object') return;

  if (data.type === 'OTAKU_SYNC_BG_CONFIG' && data.config) {
    event.waitUntil(
      (async () => {
        const cfg = data.config;
        await writeIdbValue(CONFIG_KEY, cfg);
        const state = await readIdbValue(STATE_KEY, {
          knownEpisodes: [],
          knownManga: [],
          knownGlobals: [],
          sentKeys: [],
          lastCheckAt: 0,
        });
        state.knownEpisodes = mergeBounded(state.knownEpisodes, cfg.knownEpisodeKeys, 160);
        state.knownManga = mergeBounded(state.knownManga, cfg.knownMangaKeys, 160);
        state.knownGlobals = mergeBounded(state.knownGlobals, cfg.knownGlobalKeys, 80);
        state.sentKeys = mergeBounded(state.sentKeys, cfg.sentSystemKeys, 180);
        await writeIdbValue(STATE_KEY, state);
      })(),
    );
  } else if (data.type === 'OTAKU_RUN_BG_CHECK') {
    event.waitUntil(runBackgroundNotificationCheck());
  }
});

self.addEventListener('periodicsync', (event) => {
  if (event.tag === 'otaku-bg-releases') {
    event.waitUntil(runBackgroundNotificationCheck());
  }
});

self.addEventListener('sync', (event) => {
  if (event.tag === 'otaku-bg-releases-once') {
    event.waitUntil(runBackgroundNotificationCheck());
  }
});

async function runBackgroundNotificationCheck() {
  try {
    if (typeof Notification !== 'undefined' && Notification.permission !== 'granted') {
      return;
    }
    const cfg = await readIdbValue(CONFIG_KEY, null);
    if (!cfg || !cfg.systemEnabled || cfg.fcmPushActive) return;

    const state = await readIdbValue(STATE_KEY, {
      knownEpisodes: [],
      knownManga: [],
      knownGlobals: [],
      sentKeys: [],
      lastCheckAt: 0,
    });

    const now = Date.now();
    if (now - (Number(state.lastCheckAt) || 0) < 4 * 60 * 1000) {
      return;
    }
    state.lastCheckAt = now;

    const apiBase = String(cfg.apiBaseUrl || self.location.origin).replace(/\/+$/, '');
    const defaultIconUrl = new URL('./app_icon.png', self.location.origin).toString();
    const defaultBadgeUrl = new URL('./notif_badge.png?v=3', self.location.origin).toString();
    const skipHeavyImages = Boolean(cfg.dataSaver);
    const trackedAnimeIds = new Set(Array.isArray(cfg.trackedAnimeIds) ? cfg.trackedAnimeIds : []);
    const trackedAnimeTitles = new Set(
      (Array.isArray(cfg.trackedAnimeTitles) ? cfg.trackedAnimeTitles : []).map(normalizeMatchKey).filter(Boolean),
    );
    const trackedMangaIds = new Set(Array.isArray(cfg.trackedMangaIds) ? cfg.trackedMangaIds : []);
    const trackedMangaTitles = new Set(
      (Array.isArray(cfg.trackedMangaTitles) ? cfg.trackedMangaTitles : []).map(normalizeMatchKey).filter(Boolean),
    );

    const knownEpisodes = new Set(Array.isArray(state.knownEpisodes) ? state.knownEpisodes : []);
    const knownManga = new Set(Array.isArray(state.knownManga) ? state.knownManga : []);
    const knownGlobals = new Set(Array.isArray(state.knownGlobals) ? state.knownGlobals : []);
    const sentKeys = new Set(Array.isArray(state.sentKeys) ? state.sentKeys : []);

    // 1. Check recent anime episodes
    if (cfg.episodes && cfg.episodes !== 'off') {
      try {
        const res = await fetchWithTimeout(`${apiBase}/api/anime/recent?page=1`, { cache: 'no-store' });
        if (res.ok) {
          const json = await res.json();
          const list = json?.success && Array.isArray(json.data) ? json.data.slice(0, 18) : [];
          const candidates = [];
          for (const item of list) {
            const animeObj = item?.animeId && typeof item.animeId === 'object'
              ? item.animeId
              : item?.anime && typeof item.anime === 'object'
                ? item.anime
                : null;
            const rawAnimeStr = typeof item?.animeId === 'string' ? item.animeId.trim() : '';
            const animeId = String(
              animeObj?._id || animeObj?.id || animeObj?.mal_id || item?.mal_id || rawAnimeStr || item?.okanimeSlug || '',
            ).trim();
            const rawTitle = String(animeObj?.titleAr || animeObj?.title || item?.title || '').trim();
            const title = cleanTitleSimple(rawTitle) || rawTitle;
            if (!animeId || !title || animeId === '[object Object]') continue;
            const rawEp = item?.episode ?? item?.episodeNumber ?? item?.num ?? item?.ep ?? (rawTitle.match(/الحلقة\s*(\d+)/)?.[1] || '');
            const epStr = rawEp !== undefined && rawEp !== null && String(rawEp).trim() !== '' ? String(rawEp).trim() : '';
            const key = `ep:${animeId}:${epStr || 'latest'}`;
            const poster = skipHeavyImages
              ? undefined
              : resolveSwAssetUrl(
                  animeObj?.posterUrl || item?.posterUrl || item?.thumbnailUrl || animeObj?.thumbnailUrl || item?.image,
                  undefined,
                  apiBase,
                  true,
                );
            candidates.push({
              key,
              animeId,
              title,
              epStr,
              poster,
              okanimeSlug: String(item?.okanimeSlug || animeObj?.okanimeSlug || '').trim(),
              linkTo: epStr ? `watch_episode:${animeId}:${epStr}` : `anime_details:${animeId}`,
            });
          }

          if (knownEpisodes.size === 0) {
            for (const c of candidates) knownEpisodes.add(c.key);
          } else {
            const unseen = candidates.filter((c) => !knownEpisodes.has(c.key) && !sentKeys.has(c.key));
            for (const c of candidates) knownEpisodes.add(c.key);
            if (unseen.length > 0) {
              const tracked = unseen.filter(
                (c) => trackedAnimeIds.has(c.animeId) || trackedAnimeTitles.has(normalizeMatchKey(c.title)),
              );
              const toNotify =
                cfg.episodes === 'tracked'
                  ? tracked.slice(0, 2)
                  : tracked.length > 0
                    ? tracked.slice(0, 2)
                    : unseen.slice(0, 1);

              for (const ep of toNotify) {
                sentKeys.add(ep.key);
                await self.registration.showNotification(
                  ep.epStr ? `🔥 حلقة جديدة: ${ep.title}` : `🎬 حلقة متاحة الآن: ${ep.title}`,
                  {
                    body: ep.epStr
                      ? `نزلت الحلقة ${ep.epStr} الآن بجودة عالية — لا تفوّت الأحداث وافتح المشاهدة!`
                      : `تحديث جديد لحلقات "${ep.title}" متاح الآن على اوتاكو MOD.`,
                    icon: defaultIconUrl,
                    badge: defaultBadgeUrl,
                    ...(ep.poster ? { image: ep.poster } : {}),
                    dir: 'rtl',
                    tag: ep.key,
                    data: {
                      linkTo: ep.linkTo,
                      metadata: {
                        animeId: ep.animeId,
                        ...(ep.okanimeSlug ? { okanimeSlug: ep.okanimeSlug } : {}),
                        title: ep.title,
                        ...(ep.epStr ? { episodeNumber: ep.epStr } : {}),
                      },
                    },
                  },
                );
              }
            }
          }
        }
      } catch {}
    }

    // 2. Check recent manga / manhwa chapters
    if (cfg.manga && cfg.manga !== 'off') {
      try {
        const res = await fetchWithTimeout(`${apiBase}/api/manga/hub?origin=all&page=1`, { cache: 'no-store' });
        if (res.ok) {
          const json = await res.json();
          const rawLatest = Array.isArray(json?.data?.latest)
            ? json.data.latest
            : Array.isArray(json?.data)
              ? json.data
              : [];
          const latest = rawLatest.slice(0, 18);
          const candidates = [];
          for (const item of latest) {
            const mangaId = String(item?._id || item?.id || '').trim();
            const title = String(item?.titleAr || item?.title || '').trim();
            if (!mangaId || !title) continue;
            const isManhwa = item?.mediaFormat === 'manhwa' || item?.countryOfOrigin === 'KR';
            const isManhua = item?.mediaFormat === 'manhua' || item?.countryOfOrigin === 'CN';
            const kindWord = isManhwa ? 'مانهوا' : isManhua ? 'مانها' : 'مانجا';
            const chRaw = item?.latestChapterNum ?? item?.chaptersCount;
            const chStr = chRaw !== undefined && chRaw !== null && String(chRaw).trim() !== '' ? String(chRaw).trim() : '';
            const key = `manga:${mangaId}:${chStr || 'hot'}`;
            const poster = skipHeavyImages
              ? undefined
              : resolveSwAssetUrl(
                  item?.posterUrl || item?.coverImage || item?.image,
                  undefined,
                  apiBase,
                  true,
                );
            candidates.push({
              key,
              mangaId,
              title,
              kindWord,
              chStr,
              poster,
              linkTo: `manga_details:${mangaId}`,
            });
          }

          if (knownManga.size === 0) {
            for (const c of candidates) knownManga.add(c.key);
          } else {
            const unseen = candidates.filter((c) => !knownManga.has(c.key) && !sentKeys.has(c.key));
            for (const c of candidates) knownManga.add(c.key);
            if (unseen.length > 0) {
              const tracked = unseen.filter(
                (c) => trackedMangaIds.has(c.mangaId) || trackedMangaTitles.has(normalizeMatchKey(c.title)),
              );
              const toNotify =
                cfg.manga === 'tracked'
                  ? tracked.slice(0, 2)
                  : tracked.length > 0
                    ? tracked.slice(0, 2)
                    : unseen.slice(0, 1);

              for (const m of toNotify) {
                sentKeys.add(m.key);
                await self.registration.showNotification(
                  m.chStr ? `📖 فصل جديد (${m.kindWord}): ${m.title}` : `📖 ${m.kindWord} محدثة: ${m.title}`,
                  {
                    body: m.chStr
                      ? `توفر الفصل ${m.chStr} الآن — افتح القارئ واستمتع بالمتابعة!`
                      : `فصول جديدة وحماسية متاحة للقراءة الآن على اوتاكو MOD!`,
                    icon: defaultIconUrl,
                    badge: defaultBadgeUrl,
                    ...(m.poster ? { image: m.poster } : {}),
                    dir: 'rtl',
                    tag: m.key,
                    data: {
                      linkTo: m.linkTo,
                      metadata: {
                        mangaId: m.mangaId,
                        title: m.title,
                        ...(m.chStr ? { chapterNumber: m.chStr } : {}),
                      },
                    },
                  },
                );
              }
            }
          }
        }
      } catch {}
    }

    // 3. Check public global system notifications via Firestore REST
    if (cfg.systemBroadcasts !== false && cfg.firebaseProjectId && cfg.firebaseDbId && cfg.firebaseApiKey) {
      try {
        const fsUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.firebaseProjectId)}/databases/${encodeURIComponent(cfg.firebaseDbId)}/documents:runQuery?key=${encodeURIComponent(cfg.firebaseApiKey)}`;
        const res = await fetchWithTimeout(fsUrl, {
          method: 'POST',
          cache: 'no-store',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            structuredQuery: {
              from: [{ collectionId: 'globalNotifications' }],
              orderBy: [{ field: { fieldPath: 'createdAt' }, direction: 'DESCENDING' }],
              limit: 5,
            },
          }),
        });
        if (res.ok) {
          const json = await res.json();
          const rows = Array.isArray(json) ? json : [];
          const docs = rows.map((row) => row?.document).filter(Boolean);
          const docItems = docs.map((d) => {
            const nameParts = String(d?.name || '').split('/');
            const docId = nameParts[nameParts.length - 1] || '';
            const fields = d?.fields || {};
            return {
              id: docId,
              title: fields.title?.stringValue || 'إعلان جديد',
              body: fields.body?.stringValue || '',
              imageUrl: skipHeavyImages ? undefined : resolveSwAssetUrl(fields.imageUrl?.stringValue, undefined, apiBase, true),
              linkTo: fields.linkTo?.stringValue || 'notifications',
            };
          }).filter((x) => x.id);

          if (knownGlobals.size === 0) {
            for (const item of docItems) knownGlobals.add(item.id);
          } else {
            const unseen = docItems.filter((item) => !knownGlobals.has(item.id) && !sentKeys.has(`global:${item.id}`));
            for (const item of docItems) knownGlobals.add(item.id);
            for (const item of unseen.slice(0, 2)) {
              const gKey = `global:${item.id}`;
              sentKeys.add(gKey);
              await self.registration.showNotification(item.title, {
                body: item.body,
                icon: defaultIconUrl,
                badge: defaultBadgeUrl,
                ...(item.imageUrl ? { image: item.imageUrl } : {}),
                dir: 'rtl',
                tag: gKey,
                data: {
                  linkTo: item.linkTo,
                  notifId: item.id,
                },
              });
            }
          }
        }
      } catch {}
    }

    state.knownEpisodes = Array.from(knownEpisodes).slice(-160);
    state.knownManga = Array.from(knownManga).slice(-160);
    state.knownGlobals = Array.from(knownGlobals).slice(-80);
    state.sentKeys = Array.from(sentKeys).slice(-180);
    await writeIdbValue(STATE_KEY, state);
  } catch {}
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = (event.notification && event.notification.data) || {};
  const linkTo = typeof data.linkTo === 'string' ? data.linkTo : '';
  const metadata = data.metadata || null;
  const notifId = typeof data.notifId === 'string' ? data.notifId : '';

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then(async (clientList) => {
        for (const client of clientList) {
          if ('focus' in client) {
            try {
              await client.focus();
            } catch {}
            try {
              client.postMessage({
                type: 'otaku-notification-click',
                linkTo,
                metadata,
                notifId,
              });
            } catch {}
            return;
          }
        }

        const targetUrl = new URL('./', self.location.origin);
        if (linkTo) {
          targetUrl.searchParams.set('notifLink', linkTo);
        }
        if (notifId) {
          targetUrl.searchParams.set('notifId', notifId);
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl.toString());
        }
      }),
  );
});

self.addEventListener('push', (event) => {
  if (!event.data) return;
  let payload = {};
  try {
    payload = event.data.json();
  } catch {
    payload = { title: 'اوتاكو MOD', body: event.data.text() };
  }

  const defaultIconUrl = new URL('./app_icon.png', self.location.origin).toString();
  const defaultBadgeUrl = new URL('./notif_badge.png?v=3', self.location.origin).toString();
  const title = payload.title || 'اوتاكو MOD';
  const resolvedImage = resolveSwAssetUrl(payload.imageUrl || payload.image, undefined, undefined, true);
  const options = {
    body: payload.body || '',
    icon: resolveSwAssetUrl(payload.icon, defaultIconUrl),
    badge: defaultBadgeUrl,
    ...(resolvedImage ? { image: resolvedImage } : {}),
    dir: 'rtl',
    tag: payload.tag || undefined,
    renotify: Boolean(payload.renotify),
    silent: Boolean(payload.silent),
    data: {
      linkTo: payload.linkTo || '',
      metadata: payload.metadata || null,
      notifId: payload.notifId || '',
    },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

// ==================== Background Fetch Offline Video Sync ====================
const VIDEO_OFFLINE_DB_NAME = 'anime_mod_offline_videos_db';
const VIDEO_OFFLINE_STORE = 'videos';
const BGFETCH_PREFIX = 'otaku_bgdl_';

function saveVideoBlobToOfflineDb(itemId, blob) {
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(VIDEO_OFFLINE_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(VIDEO_OFFLINE_STORE)) {
          db.createObjectStore(VIDEO_OFFLINE_STORE);
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        const finish = (ok) => {
          try { db.close(); } catch {}
          resolve(ok);
        };
        try {
          const tx = db.transaction(VIDEO_OFFLINE_STORE, 'readwrite');
          tx.objectStore(VIDEO_OFFLINE_STORE).put(blob, itemId);
          tx.oncomplete = () => finish(true);
          tx.onerror = () => finish(false);
          tx.onabort = () => finish(false);
        } catch {
          finish(false);
        }
      };
      req.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

async function notifyWindowClientsBgFetch(payload) {
  try {
    const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of clients) {
      try {
        client.postMessage({ type: 'otaku-bgfetch-update', ...payload });
      } catch {}
    }
    return clients;
  } catch {
    return [];
  }
}

self.addEventListener('backgroundfetchsuccess', (event) => {
  const bgFetch = event.registration;
  if (!bgFetch || !String(bgFetch.id || '').startsWith(BGFETCH_PREFIX)) return;
  const itemId = String(bgFetch.id).slice(BGFETCH_PREFIX.length);

  event.waitUntil(
    (async () => {
      try {
        const records = await bgFetch.matchAll();
        if (!records || records.length === 0) {
          throw new Error('empty_bgfetch_records');
        }
        const resp = await records[0].responseReady;
        if (!resp || !resp.ok) {
          throw new Error(`http_${resp?.status || 'fail'}`);
        }
        const ct = (resp.headers.get('content-type') || '').toLowerCase();
        if (ct.includes('text/html') || ct.includes('mpegurl')) {
          throw new Error('unsupported_bgfetch_content');
        }
        const blob = await resp.blob();
        if (!blob || blob.size <= 0) {
          throw new Error('empty_bgfetch_blob');
        }
        const saved = await saveVideoBlobToOfflineDb(itemId, blob);
        const resultRecord = {
          status: saved ? 'completed' : 'failed',
          itemId,
          downloadedBytes: blob.size,
          totalBytes: blob.size,
          mimeType: blob.type || 'video/mp4',
          completedAt: Date.now(),
        };
        await writeIdbValue(`bgdl:${itemId}`, resultRecord);

        const clients = await notifyWindowClientsBgFetch(resultRecord);
        const hasVisibleClient = clients.some((c) => c.visibilityState === 'visible');
        try {
          await event.updateUI({
            title: saved ? '✅ اكتمل التنزيل بالخلفية' : '⚠️ تعذر حفظ التنزيل',
          });
        } catch {}

        if (saved && !hasVisibleClient && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
          await self.registration.showNotification('📥 اكتمل التنزيل بالخلفية', {
            body: 'الحلقة جاهزة الآن في مدير التنزيلات للمشاهدة أو الحفظ.',
            icon: new URL('./app_icon.png', self.location.origin).toString(),
            badge: new URL('./notif_badge.png?v=3', self.location.origin).toString(),
            dir: 'rtl',
            tag: `dl_live_${itemId}`,
            data: { linkTo: 'downloads', notifId: `dl_${itemId}` },
          });
        }
      } catch (err) {
        const failRecord = {
          status: 'failed',
          itemId,
          error: String(err?.message || 'bgfetch_failed'),
          completedAt: Date.now(),
        };
        await writeIdbValue(`bgdl:${itemId}`, failRecord);
        await notifyWindowClientsBgFetch(failRecord);
        try {
          await event.updateUI({ title: '⚠️ تعذر إكمال التنزيل بالخلفية' });
        } catch {}
      }
    })(),
  );
});

self.addEventListener('backgroundfetchfail', (event) => {
  const bgFetch = event.registration;
  if (!bgFetch || !String(bgFetch.id || '').startsWith(BGFETCH_PREFIX)) return;
  const itemId = String(bgFetch.id).slice(BGFETCH_PREFIX.length);
  event.waitUntil(
    (async () => {
      const failRecord = {
        status: 'failed',
        itemId,
        downloadedBytes: Number(bgFetch.downloaded || 0),
        totalBytes: Number(bgFetch.downloadTotal || 0),
        completedAt: Date.now(),
      };
      await writeIdbValue(`bgdl:${itemId}`, failRecord);
      await notifyWindowClientsBgFetch(failRecord);
      try {
        await event.updateUI({ title: '⚠️ انقطع التنزيل بالخلفية، يمكنك الاستكمال' });
      } catch {}
    })(),
  );
});

self.addEventListener('backgroundfetchabort', (event) => {
  const bgFetch = event.registration;
  if (!bgFetch || !String(bgFetch.id || '').startsWith(BGFETCH_PREFIX)) return;
  const itemId = String(bgFetch.id).slice(BGFETCH_PREFIX.length);
  event.waitUntil(
    (async () => {
      const abortRecord = {
        status: 'aborted',
        itemId,
        downloadedBytes: Number(bgFetch.downloaded || 0),
        totalBytes: Number(bgFetch.downloadTotal || 0),
        completedAt: Date.now(),
      };
      await writeIdbValue(`bgdl:${itemId}`, abortRecord);
      await notifyWindowClientsBgFetch(abortRecord);
    })(),
  );
});

self.addEventListener('backgroundfetchclick', (event) => {
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (clients) => {
      for (const client of clients) {
        if ('focus' in client) {
          try { await client.focus(); } catch {}
          try {
            client.postMessage({ type: 'otaku-notification-click', linkTo: 'downloads' });
          } catch {}
          return;
        }
      }
      if (self.clients.openWindow) {
        const targetUrl = new URL('./', self.location.origin);
        targetUrl.searchParams.set('notifLink', 'downloads');
        return self.clients.openWindow(targetUrl.toString());
      }
    }),
  );
});


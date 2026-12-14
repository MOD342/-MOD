import firebaseConfig from '../../firebase-applet-config.json';
import { handleEdgeAnimeRecent, handleEdgeMangaHub } from './edgeAnimeEngine';

export interface EdgeFcmEnv {
  FIREBASE_PROJECT_ID?: string;
  FIREBASE_DATABASE_ID?: string;
  FCM_PROJECT_ID?: string;
  FIREBASE_SERVICE_ACCOUNT?: string;
  FIREBASE_SERVICE_ACCOUNT_JSON?: string;
  FIREBASE_CLIENT_EMAIL?: string;
  FIREBASE_PRIVATE_KEY?: string;
  PUBLIC_APP_URL?: string;
  OTAKU_KV?: {
    get(key: string): Promise<string | null>;
    put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
  };
}

interface ParsedServiceAccount {
  projectId: string;
  databaseId: string;
  clientEmail: string;
  privateKeyPem: string;
}

export interface FcmSendPayload {
  token?: string;
  topic?: string;
  title: string;
  body: string;
  imageUrl?: string;
  channelId?: string;
  linkTo?: string;
  notifId?: string;
  soundAndVibrate?: boolean;
  metadata?: Record<string, any>;
}

export const FCM_TOPICS = {
  EPISODES_ALL: 'otaku_episodes_all',
  MANGA_ALL: 'otaku_manga_all',
  SYSTEM_BROADCASTS: 'otaku_system_broadcasts',
  ALL_DEVICES: 'otaku_all_devices',
} as const;

const TRACKED_TOPIC_PREFIX = 'otaku_trk_';
const CRON_CACHE_URL = 'https://otaku-internal.cache/fcm-cron-state-v1';

let cachedOAuthToken: { token: string; expiresAt: number; cacheKey: string } | null = null;
let cachedCronMemoryState: { knownEpisodes: string[]; knownManga: string[]; initialized: boolean } | null = null;

function utf8ToBytes(str: string): Uint8Array {
  return new TextEncoder().encode(str);
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function strToBase64Url(str: string): string {
  return bytesToBase64Url(utf8ToBytes(str));
}

function normalizePemToArrayBuffer(pem: string): ArrayBuffer {
  const clean = pem
    .replace(/\\n/g, '\n')
    .replace(/-----BEGIN PRIVATE KEY-----/g, '')
    .replace(/-----END PRIVATE KEY-----/g, '')
    .replace(/\s+/g, '');
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

export function resolveEdgeServiceAccount(env: EdgeFcmEnv): ParsedServiceAccount | null {
  const rawJson = (env.FIREBASE_SERVICE_ACCOUNT_JSON || env.FIREBASE_SERVICE_ACCOUNT || '').trim();
  let parsed: any = null;
  if (rawJson) {
    try {
      parsed = JSON.parse(rawJson);
    } catch {
      parsed = null;
    }
  }

  const clientEmail = String(parsed?.client_email || env.FIREBASE_CLIENT_EMAIL || '').trim();
  const privateKeyPem = String(parsed?.private_key || env.FIREBASE_PRIVATE_KEY || '').trim();
  if (!clientEmail || !privateKeyPem) {
    return null;
  }

  const projectId = String(
    env.FCM_PROJECT_ID ||
      env.FIREBASE_PROJECT_ID ||
      parsed?.project_id ||
      firebaseConfig.projectId ||
      '',
  ).trim();
  const databaseId = String(
    env.FIREBASE_DATABASE_ID || firebaseConfig.firestoreDatabaseId || '(default)',
  ).trim();

  if (!projectId) return null;
  return { projectId, databaseId, clientEmail, privateKeyPem };
}

export function isFcmConfigured(env: EdgeFcmEnv): boolean {
  return resolveEdgeServiceAccount(env) !== null;
}

export async function getGoogleServiceAccessToken(env: EdgeFcmEnv): Promise<{
  accessToken: string;
  projectId: string;
  databaseId: string;
}> {
  const creds = resolveEdgeServiceAccount(env);
  if (!creds) {
    throw new Error('FCM service account credentials are not configured on Worker.');
  }

  const cacheKey = `${creds.projectId}:${creds.clientEmail}`;
  if (
    cachedOAuthToken &&
    cachedOAuthToken.cacheKey === cacheKey &&
    cachedOAuthToken.expiresAt > Date.now() + 60_000
  ) {
    return {
      accessToken: cachedOAuthToken.token,
      projectId: creds.projectId,
      databaseId: creds.databaseId,
    };
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const header = { alg: 'RS256', typ: 'JWT' };
  const claimSet = {
    iss: creds.clientEmail,
    scope: [
      'https://www.googleapis.com/auth/firebase.messaging',
      'https://www.googleapis.com/auth/datastore',
    ].join(' '),
    aud: 'https://oauth2.googleapis.com/token',
    iat: nowSec,
    exp: nowSec + 3600,
  };

  const signingInput = `${strToBase64Url(JSON.stringify(header))}.${strToBase64Url(
    JSON.stringify(claimSet),
  )}`;

  const cryptoKey = await crypto.subtle.importKey(
    'pkcs8',
    normalizePemToArrayBuffer(creds.privateKeyPem),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign'],
  );

  const sigBuf = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    cryptoKey,
    utf8ToBytes(signingInput) as BufferSource,
  );
  const jwt = `${signingInput}.${bytesToBase64Url(new Uint8Array(sigBuf))}`;

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: jwt,
    }).toString(),
    signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(8000) : undefined,
  });

  const tokenJson: any = await tokenRes.json().catch(() => null);
  if (!tokenRes.ok || !tokenJson?.access_token) {
    throw new Error(
      tokenJson?.error_description || tokenJson?.error || `OAuth2 token error (${tokenRes.status})`,
    );
  }

  const ttlMs = Math.max(300, Number(tokenJson.expires_in || 3600) - 120) * 1000;
  cachedOAuthToken = {
    token: String(tokenJson.access_token),
    expiresAt: Date.now() + ttlMs,
    cacheKey,
  };

  return {
    accessToken: cachedOAuthToken.token,
    projectId: creds.projectId,
    databaseId: creds.databaseId,
  };
}

export function sanitizeFcmImageUrl(rawUrl?: string | null, publicOrigin = 'https://mod.z-mod342.workers.dev'): string | undefined {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return undefined;
  let candidate = trimmed;
  if (candidate.startsWith('/')) {
    candidate = `${publicOrigin.replace(/\/+$/, '')}${candidate}`;
  }
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return undefined;
    if (/\/(app_icon|notif_badge)\.png$/i.test(parsed.pathname)) {
      return undefined;
    }
    return parsed.toString();
  } catch {
    return undefined;
  }
}

export function computeTrackedMediaTopic(titleOrId: string): string | null {
  const clean = String(titleOrId || '')
    .toLowerCase()
    .replace(/\s*\(?\s*الحلقة\s*\d+[\d.]*\s*\)?\s*/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, '')
    .trim();
  if (!clean) return null;
  let h = 2166136261;
  for (let i = 0; i < clean.length; i++) {
    h ^= clean.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `${TRACKED_TOPIC_PREFIX}${(h >>> 0).toString(16)}`;
}

export async function sendFcmV1Message(
  env: EdgeFcmEnv,
  payload: FcmSendPayload,
  authCtx?: { accessToken: string; projectId: string },
): Promise<{ ok: boolean; name?: string; errorCode?: string; error?: string; unregistered?: boolean }> {
  const ctx = authCtx || (await getGoogleServiceAccessToken(env));
  const publicOrigin = (env.PUBLIC_APP_URL || 'https://mod.z-mod342.workers.dev').replace(/\/+$/, '');
  const cleanImage = sanitizeFcmImageUrl(payload.imageUrl, publicOrigin);
  const channelId = payload.channelId || 'animemod_alerts';
  const collapseTag = payload.notifId
    ? `otaku_${String(payload.notifId).trim().slice(0, 96)}`
    : undefined;

  const message: Record<string, any> = {
    ...(payload.token ? { token: payload.token } : { topic: payload.topic }),
    notification: {
      title: String(payload.title || 'اوتاكو MOD').slice(0, 180),
      body: String(payload.body || '').slice(0, 800),
      ...(cleanImage ? { image: cleanImage } : {}),
    },
    android: {
      priority: 'HIGH',
      ttl: '86400s',
      ...(collapseTag ? { collapse_key: collapseTag.slice(0, 64) } : {}),
      notification: {
        channel_id: channelId,
        icon: 'ic_stat_otakumod',
        color: '#FF1744',
        click_action: 'FCM_PLUGIN_ACTIVITY',
        ...(collapseTag ? { tag: collapseTag } : {}),
        ...(cleanImage ? { image: cleanImage } : {}),
        ...(payload.soundAndVibrate === false
          ? { default_sound: false, default_vibrate_timings: false }
          : { default_sound: true }),
      },
    },
    data: {
      title: String(payload.title || 'اوتاكو MOD').slice(0, 180),
      body: String(payload.body || '').slice(0, 800),
      channelId,
      linkTo: String(payload.linkTo || 'notifications').slice(0, 256),
      ...(payload.notifId ? { notifId: String(payload.notifId).slice(0, 128) } : {}),
      ...(cleanImage ? { imageUrl: cleanImage } : {}),
      ...(payload.metadata ? { metadataJson: JSON.stringify(payload.metadata).slice(0, 1400) } : {}),
    },
  };

  const fcmUrl = `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(
    ctx.projectId,
  )}/messages:send`;

  const res = await fetch(fcmUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${ctx.accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ message }),
    signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(8000) : undefined,
  });

  const json: any = await res.json().catch(() => null);
  if (!res.ok) {
    const errDetails = Array.isArray(json?.error?.details) ? json.error.details : [];
    const fcmDetail = errDetails.find((d: any) => d?.errorCode);
    const errorCode = String(fcmDetail?.errorCode || json?.error?.status || '');
    const unregistered =
      errorCode === 'UNREGISTERED' ||
      errorCode === 'INVALID_ARGUMENT' ||
      res.status === 404;
    return {
      ok: false,
      errorCode,
      error: json?.error?.message || `FCM HTTP ${res.status}`,
      unregistered,
    };
  }

  return { ok: true, name: json?.name };
}

export async function updateFcmTopicSubscription(
  accessToken: string,
  fcmToken: string,
  topic: string,
  subscribe: boolean,
): Promise<boolean> {
  if (!fcmToken || !topic) return false;
  const endpoint = subscribe
    ? 'https://iid.googleapis.com/iid/v1:batchAdd'
    : 'https://iid.googleapis.com/iid/v1:batchRemove';

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        access_token_auth: 'true',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        to: `/topics/${topic}`,
        registration_tokens: [fcmToken],
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function fetchUserFcmTokensFromFirestore(
  env: EdgeFcmEnv,
  recipientUid: string,
  authCtx: { accessToken: string; projectId: string; databaseId: string },
): Promise<Array<{ docPath: string; token: string; soundAndVibrate?: boolean }>> {
  const cleanUid = String(recipientUid || '').trim();
  if (!cleanUid) return [];

  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    authCtx.projectId,
  )}/databases/${encodeURIComponent(authCtx.databaseId)}/documents/users/${encodeURIComponent(
    cleanUid,
  )}/fcmTokens?pageSize=10`;

  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${authCtx.accessToken}`,
        Accept: 'application/json',
      },
    });
    if (!res.ok) return [];
    const json: any = await res.json().catch(() => null);
    const docs = Array.isArray(json?.documents) ? json.documents : [];
    const out: Array<{ docPath: string; token: string; soundAndVibrate?: boolean }> = [];
    const seenTokens = new Set<string>();
    for (const d of docs) {
      const fields = d?.fields || {};
      const token = String(fields?.token?.stringValue || '').trim();
      const systemEnabled =
        fields?.systemEnabled && 'booleanValue' in fields.systemEnabled
          ? Boolean(fields.systemEnabled.booleanValue)
          : true;
      const soundAndVibrate =
        fields?.soundAndVibrate && 'booleanValue' in fields.soundAndVibrate
          ? Boolean(fields.soundAndVibrate.booleanValue)
          : true;
      if (token && systemEnabled && !seenTokens.has(token)) {
        seenTokens.add(token);
        out.push({
          docPath: String(d.name || ''),
          token,
          soundAndVibrate,
        });
      }
    }
    return out;
  } catch {
    return [];
  }
}

export async function deleteStaleFirestoreDoc(docName: string, accessToken: string): Promise<void> {
  if (!docName) return;
  try {
    await fetch(`https://firestore.googleapis.com/v1/${docName}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${accessToken}` },
    });
  } catch {}
}

async function loadCronState(
  env: EdgeFcmEnv,
  authCtx?: { accessToken: string; projectId: string; databaseId: string },
): Promise<{ knownEpisodes: string[]; knownManga: string[]; initialized: boolean }> {
  if (env.OTAKU_KV) {
    try {
      const raw = await env.OTAKU_KV.get('fcm_cron_state_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.knownEpisodes) && Array.isArray(parsed.knownManga)) {
          cachedCronMemoryState = {
            knownEpisodes: parsed.knownEpisodes.slice(-160),
            knownManga: parsed.knownManga.slice(-160),
            initialized: Boolean(parsed.initialized),
          };
          return cachedCronMemoryState;
        }
      }
    } catch {}
  }

  try {
    const cache = (caches as any)?.default;
    if (cache) {
      const hit = await cache.match(CRON_CACHE_URL);
      if (hit) {
        const parsed = await hit.json();
        if (parsed && Array.isArray(parsed.knownEpisodes) && Array.isArray(parsed.knownManga)) {
          cachedCronMemoryState = {
            knownEpisodes: parsed.knownEpisodes.slice(-160),
            knownManga: parsed.knownManga.slice(-160),
            initialized: Boolean(parsed.initialized),
          };
          return cachedCronMemoryState;
        }
      }
    }
  } catch {}

  if (authCtx) {
    try {
      const fsUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
        authCtx.projectId,
      )}/databases/${encodeURIComponent(authCtx.databaseId)}/documents/globalSettings/fcmCronState`;
      const res = await fetch(fsUrl, {
        headers: { Authorization: `Bearer ${authCtx.accessToken}` },
      });
      if (res.ok) {
        const docJson: any = await res.json().catch(() => null);
        const f = docJson?.fields || {};
        const eps = (f.knownEpisodes?.arrayValue?.values || [])
          .map((v: any) => String(v?.stringValue || ''))
          .filter(Boolean);
        const mgs = (f.knownManga?.arrayValue?.values || [])
          .map((v: any) => String(v?.stringValue || ''))
          .filter(Boolean);
        const initialized = Boolean(f.initialized?.booleanValue);
        if (eps.length > 0 || mgs.length > 0 || initialized) {
          cachedCronMemoryState = {
            knownEpisodes: eps.slice(-160),
            knownManga: mgs.slice(-160),
            initialized,
          };
          return cachedCronMemoryState;
        }
      }
    } catch {}
  }

  if (cachedCronMemoryState) return cachedCronMemoryState;
  return { knownEpisodes: [], knownManga: [], initialized: false };
}

async function saveCronState(
  env: EdgeFcmEnv,
  state: { knownEpisodes: string[]; knownManga: string[]; initialized: boolean },
  authCtx?: { accessToken: string; projectId: string; databaseId: string },
): Promise<void> {
  const normalized = {
    knownEpisodes: state.knownEpisodes.slice(-160),
    knownManga: state.knownManga.slice(-160),
    initialized: state.initialized,
  };
  cachedCronMemoryState = normalized;

  if (env.OTAKU_KV) {
    try {
      await env.OTAKU_KV.put('fcm_cron_state_v1', JSON.stringify(normalized), {
        expirationTtl: 60 * 60 * 24 * 14,
      });
    } catch {}
  }

  try {
    const cache = (caches as any)?.default;
    if (cache) {
      await cache.put(
        CRON_CACHE_URL,
        new Response(JSON.stringify(normalized), {
          headers: {
            'Content-Type': 'application/json',
            'Cache-Control': 'public, max-age=604800',
          },
        }),
      );
    }
  } catch {}

  if (authCtx) {
    try {
      const fsUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
        authCtx.projectId,
      )}/databases/${encodeURIComponent(authCtx.databaseId)}/documents/globalSettings/fcmCronState`;
      await fetch(fsUrl, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${authCtx.accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          fields: {
            initialized: { booleanValue: normalized.initialized },
            updatedAtMs: { integerValue: String(Date.now()) },
            knownEpisodes: {
              arrayValue: {
                values: normalized.knownEpisodes.map((s) => ({ stringValue: s })),
              },
            },
            knownManga: {
              arrayValue: {
                values: normalized.knownManga.map((s) => ({ stringValue: s })),
              },
            },
          },
        }),
      });
    } catch {}
  }
}

export async function runEdgePushCron(env: EdgeFcmEnv): Promise<{
  skipped?: boolean;
  reason?: string;
  seeded?: boolean;
  episodesPosted: number;
  mangaPosted: number;
}> {
  if (!isFcmConfigured(env)) {
    return { skipped: true, reason: 'fcm_not_configured', episodesPosted: 0, mangaPosted: 0 };
  }

  const authCtx = await getGoogleServiceAccessToken(env);
  const state = await loadCronState(env, authCtx);
  const wasUninitialized = !state.initialized || (state.knownEpisodes.length === 0 && state.knownManga.length === 0);

  const knownEpSet = new Set(state.knownEpisodes);
  const knownMangaSet = new Set(state.knownManga);
  const publicOrigin = (env.PUBLIC_APP_URL || 'https://mod.z-mod342.workers.dev').replace(/\/+$/, '');

  const [epRespResult, mgRespResult] = await Promise.allSettled([
    handleEdgeAnimeRecent(new URL(`${publicOrigin}/api/anime/recent?page=1`)),
    handleEdgeMangaHub(new URL(`${publicOrigin}/api/manga/hub?origin=all&page=1`), 'latest'),
  ]);

  const newEpisodePushes: Array<{
    key: string;
    animeId: string;
    title: string;
    epStr: string;
    poster?: string;
    linkTo: string;
    metadata: Record<string, any>;
  }> = [];

  try {
    const epResp = epRespResult.status === 'fulfilled' ? epRespResult.value : null;
    const epJson: any = epResp ? await epResp.json().catch(() => null) : null;
    const items = Array.isArray(epJson?.data) ? epJson.data.slice(0, 18) : [];
    for (const item of items) {
      const animeObj = item?.animeId && typeof item.animeId === 'object' ? item.animeId : item?.anime;
      const animeId = String(
        animeObj?._id || animeObj?.id || animeObj?.mal_id || item?.animeId || item?.mal_id || item?.okanimeSlug || '',
      ).trim();
      const rawTitle = String(animeObj?.titleAr || animeObj?.title || item?.title || '').trim();
      const cleanTitle =
        rawTitle
          .replace(/\s*\(?\s*الحلقة\s*\d+[\d.]*\s*\)?\s*/g, ' ')
          .replace(/\s+/g, ' ')
          .trim() || rawTitle;
      const epStr = String(item?.episode ?? item?.episodeNumber ?? item?.num ?? item?.ep ?? '').trim();
      if (!animeId || !cleanTitle || animeId === '[object Object]') continue;
      const key = `ep:${animeId}:${epStr || 'latest'}`;
      if (!knownEpSet.has(key)) {
        knownEpSet.add(key);
        state.knownEpisodes.push(key);
        if (!wasUninitialized) {
          const poster =
            animeObj?.posterUrl || item?.posterUrl || item?.thumbnailUrl || animeObj?.thumbnailUrl || item?.image;
          newEpisodePushes.push({
            key,
            animeId,
            title: cleanTitle,
            epStr,
            poster: sanitizeFcmImageUrl(poster, publicOrigin),
            linkTo: epStr ? `watch_episode:${animeId}:${epStr}` : `anime_details:${animeId}`,
            metadata: {
              animeId,
              ...(item?.okanimeSlug || animeObj?.okanimeSlug
                ? { okanimeSlug: item?.okanimeSlug || animeObj?.okanimeSlug }
                : {}),
              title: cleanTitle,
              ...(epStr ? { episodeNumber: epStr } : {}),
            },
          });
        }
      }
    }
  } catch {}

  const newMangaPushes: Array<{
    key: string;
    mangaId: string;
    title: string;
    kindWord: string;
    chStr: string;
    poster?: string;
    linkTo: string;
    metadata: Record<string, any>;
  }> = [];

  try {
    const mgResp = mgRespResult.status === 'fulfilled' ? mgRespResult.value : null;
    const mgJson: any = mgResp ? await mgResp.json().catch(() => null) : null;
    const items = Array.isArray(mgJson?.data?.latest) ? mgJson.data.latest.slice(0, 18) : [];
    for (const item of items) {
      const mangaId = String(item?._id || item?.id || '').trim();
      const title = String(item?.titleAr || item?.title || '').trim();
      if (!mangaId || !title) continue;
      const format = String(item?.mediaFormat || '').toLowerCase();
      const origin = String(item?.countryOfOrigin || '').toUpperCase();
      const kindWord =
        format === 'manhwa' || origin === 'KR'
          ? 'مانهوا'
          : format === 'manhua' || origin === 'CN'
          ? 'مانها'
          : 'مانجا';
      const chStr = String(item?.latestChapterNum ?? item?.chaptersCount ?? '').trim();
      const key = `manga:${mangaId}:${chStr || 'hot'}`;
      if (!knownMangaSet.has(key)) {
        knownMangaSet.add(key);
        state.knownManga.push(key);
        if (!wasUninitialized) {
          const poster = item?.posterUrl || item?.coverImage || item?.image;
          newMangaPushes.push({
            key,
            mangaId,
            title,
            kindWord,
            chStr,
            poster: sanitizeFcmImageUrl(poster, publicOrigin),
            linkTo: `manga_details:${mangaId}`,
            metadata: {
              mangaId,
              title,
              ...(chStr ? { chapterNumber: chStr } : {}),
            },
          });
        }
      }
    }
  } catch {}

  let episodesPosted = 0;
  let mangaPosted = 0;

  if (!wasUninitialized) {
    for (const ep of newEpisodePushes.slice(0, 2)) {
      const notifTitle = ep.epStr ? `🔥 حلقة جديدة: ${ep.title}` : `🎬 حلقة متاحة الآن: ${ep.title}`;
      const notifBody = ep.epStr
        ? `نزلت الحلقة ${ep.epStr} الآن بجودة عالية — لا تفوّت الأحداث وافتح المشاهدة!`
        : `تحديث جديد لحلقات "${ep.title}" متاح الآن على اوتاكو MOD.`;

      const res = await sendFcmV1Message(
        env,
        {
          topic: FCM_TOPICS.EPISODES_ALL,
          title: notifTitle,
          body: notifBody,
          imageUrl: ep.poster,
          channelId: 'animemod_episodes',
          linkTo: ep.linkTo,
          notifId: ep.key,
          metadata: ep.metadata,
        },
        authCtx,
      );
      if (res.ok) episodesPosted++;

      const trackedTopic = computeTrackedMediaTopic(ep.title);
      if (trackedTopic) {
        await sendFcmV1Message(
          env,
          {
            topic: trackedTopic,
            title: notifTitle,
            body: notifBody,
            imageUrl: ep.poster,
            channelId: 'animemod_episodes',
            linkTo: ep.linkTo,
            notifId: ep.key,
            metadata: ep.metadata,
          },
          authCtx,
        ).catch(() => null);
      }
    }

    for (const mg of newMangaPushes.slice(0, 2)) {
      const notifTitle = mg.chStr
        ? `📖 فصل جديد (${mg.kindWord}): ${mg.title}`
        : `📖 ${mg.kindWord} محدثة: ${mg.title}`;
      const notifBody = mg.chStr
        ? `توفر الفصل ${mg.chStr} الآن — افتح القارئ واستمتع بالمتابعة!`
        : 'فصول جديدة وحماسية متاحة للقراءة الآن على اوتاكو MOD!';

      const res = await sendFcmV1Message(
        env,
        {
          topic: FCM_TOPICS.MANGA_ALL,
          title: notifTitle,
          body: notifBody,
          imageUrl: mg.poster,
          channelId: 'animemod_episodes',
          linkTo: mg.linkTo,
          notifId: mg.key,
          metadata: mg.metadata,
        },
        authCtx,
      );
      if (res.ok) mangaPosted++;

      const trackedTopic = computeTrackedMediaTopic(mg.title);
      if (trackedTopic) {
        await sendFcmV1Message(
          env,
          {
            topic: trackedTopic,
            title: notifTitle,
            body: notifBody,
            imageUrl: mg.poster,
            channelId: 'animemod_episodes',
            linkTo: mg.linkTo,
            notifId: mg.key,
            metadata: mg.metadata,
          },
          authCtx,
        ).catch(() => null);
      }
    }
  }

  state.initialized = true;
  await saveCronState(env, state, authCtx);

  return {
    seeded: wasUninitialized,
    episodesPosted,
    mangaPosted,
  };
}

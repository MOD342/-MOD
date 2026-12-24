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
const CRON_CACHE_URL = 'https://otaku-internal.cache/fcm-cron-state-v2';
const CRON_MIN_INTERVAL_MS = 60_000;

interface CronStateData {
  knownEpisodes: string[];
  knownManga: string[];
  sentKeys: string[];
  lastRunAtMs: number;
  initialized: boolean;
}

let cachedOAuthToken: { token: string; expiresAt: number; cacheKey: string } | null = null;
let cachedCronMemoryState: CronStateData | null = null;

function hashShortKey(raw: string): string {
  const clean = String(raw || '').trim();
  let h1 = 2166136261;
  let h2 = 5381;
  for (let i = 0; i < clean.length; i++) {
    const c = clean.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 16777619);
    h2 = (h2 * 33) ^ c;
  }
  return `${(h1 >>> 0).toString(16)}${(h2 >>> 0).toString(16)}`;
}

function normalizeDedupeTitle(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .replace(/\s*\(?\s*الحلقة\s*\d+[\d.]*\s*\)?\s*/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, '')
    .trim();
}

function buildCollapseIdentifiers(notifId?: string): { collapseKey?: string; tag?: string } {
  const clean = String(notifId || '').trim();
  if (!clean) return {};
  const rawTag = `otaku_${clean}`;
  const tag = rawTag.length <= 96 ? rawTag : `otaku_h_${hashShortKey(clean)}`;
  const collapseKey = rawTag.length <= 64 ? rawTag : `otaku_h_${hashShortKey(clean)}`;
  return { collapseKey, tag };
}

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
  const channelId = payload.channelId || 'animemod_episodes';
  const { collapseKey, tag: collapseTag } = buildCollapseIdentifiers(payload.notifId);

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
      ...(collapseKey ? { collapse_key: collapseKey } : {}),
      notification: {
        channel_id: channelId,
        icon: 'ic_stat_otakumod',
        color: '#FF1744',
        notification_priority: 'PRIORITY_HIGH',
        visibility: 'PUBLIC',
        ...(collapseTag ? { tag: collapseTag } : {}),
        ...(cleanImage ? { image: cleanImage } : {}),
        ...(payload.soundAndVibrate === false
          ? { default_sound: false, default_vibrate_timings: false }
          : { default_sound: true, default_vibrate_timings: true }),
      },
    },
    data: {
      title: String(payload.title || 'اوتاكو MOD').slice(0, 180),
      body: String(payload.body || '').slice(0, 800),
      channelId,
      iconUrl: `${publicOrigin}/app_icon.png`,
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

function toCleanStringArray(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  for (const item of raw) {
    const s = String(item || '').trim();
    if (s) seen.add(s);
  }
  return Array.from(seen).slice(-300);
}

function normalizeCronState(raw: any): CronStateData {
  return {
    knownEpisodes: toCleanStringArray(raw?.knownEpisodes),
    knownManga: toCleanStringArray(raw?.knownManga),
    sentKeys: toCleanStringArray(raw?.sentKeys),
    lastRunAtMs: Math.max(0, Number(raw?.lastRunAtMs || 0) || 0),
    initialized: Boolean(raw?.initialized),
  };
}

async function loadCronState(
  env: EdgeFcmEnv,
  authCtx?: { accessToken: string; projectId: string; databaseId: string },
): Promise<CronStateData> {
  // 1. Cloudflare KV (global across all colos) if bound
  if (env.OTAKU_KV) {
    try {
      const raw = await env.OTAKU_KV.get('fcm_cron_state_v2');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && (Array.isArray(parsed.knownEpisodes) || Array.isArray(parsed.knownManga))) {
          cachedCronMemoryState = normalizeCronState(parsed);
          return cachedCronMemoryState;
        }
      }
    } catch {}
  }

  // 2. Firestore globalSettings/fcmCronState (SINGLE GLOBAL SOURCE OF TRUTH across all Cloudflare colos!)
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
        const sent = (f.sentKeys?.arrayValue?.values || [])
          .map((v: any) => String(v?.stringValue || ''))
          .filter(Boolean);
        const lastRunAtMs = Number(f.lastRunAtMs?.integerValue || f.updatedAtMs?.integerValue || 0) || 0;
        const initialized = Boolean(f.initialized?.booleanValue);
        if (eps.length > 0 || mgs.length > 0 || sent.length > 0 || initialized) {
          cachedCronMemoryState = normalizeCronState({
            knownEpisodes: eps,
            knownManga: mgs,
            sentKeys: sent,
            lastRunAtMs,
            initialized,
          });
          return cachedCronMemoryState;
        }
      }
    } catch {}
  }

  // 3. Per-colo cache fallback (only if KV & Firestore unavailable)
  try {
    const cache = (caches as any)?.default;
    if (cache) {
      const hit = await cache.match(CRON_CACHE_URL);
      if (hit) {
        const parsed = await hit.json();
        if (parsed && (Array.isArray(parsed.knownEpisodes) || Array.isArray(parsed.knownManga))) {
          cachedCronMemoryState = normalizeCronState(parsed);
          return cachedCronMemoryState;
        }
      }
    }
  } catch {}

  if (cachedCronMemoryState) return cachedCronMemoryState;
  return { knownEpisodes: [], knownManga: [], sentKeys: [], lastRunAtMs: 0, initialized: false };
}

async function saveCronState(
  env: EdgeFcmEnv,
  state: CronStateData,
  authCtx?: { accessToken: string; projectId: string; databaseId: string },
): Promise<void> {
  const normalized = normalizeCronState(state);
  cachedCronMemoryState = normalized;

  if (env.OTAKU_KV) {
    try {
      await env.OTAKU_KV.put('fcm_cron_state_v2', JSON.stringify(normalized), {
        expirationTtl: 60 * 60 * 24 * 14,
      });
    } catch {}
  }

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
            lastRunAtMs: { integerValue: String(normalized.lastRunAtMs) },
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
            sentKeys: {
              arrayValue: {
                values: normalized.sentKeys.map((s) => ({ stringValue: s })),
              },
            },
          },
        }),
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
}

export async function runEdgePushCron(
  env: EdgeFcmEnv,
  options?: { force?: boolean },
): Promise<{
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
  const nowMs = Date.now();
  if (!options?.force && state.initialized && state.lastRunAtMs > 0 && nowMs - state.lastRunAtMs < CRON_MIN_INTERVAL_MS) {
    return { skipped: true, reason: 'cooldown_active', episodesPosted: 0, mangaPosted: 0 };
  }

  const wasUninitialized = !state.initialized || (state.knownEpisodes.length === 0 && state.knownManga.length === 0);

  const knownEpSet = new Set(state.knownEpisodes);
  const knownMangaSet = new Set(state.knownManga);
  const sentKeysSet = new Set(state.sentKeys);
  const publicOrigin = (env.PUBLIC_APP_URL || 'https://mod.z-mod342.workers.dev').replace(/\/+$/, '');

  const [epRespResult, mgRespResult] = await Promise.allSettled([
    handleEdgeAnimeRecent(new URL(`${publicOrigin}/api/anime/recent?page=1`)),
    handleEdgeMangaHub(new URL(`${publicOrigin}/api/manga/hub?origin=all&page=1`), 'hub'),
  ]);

  const newEpisodePushes: Array<{
    key: string;
    normKey: string;
    animeId: string;
    title: string;
    titleVariants: string[];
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
      const normTitle = normalizeDedupeTitle(cleanTitle);
      const normKey = normTitle ? `epnorm:${normTitle}:${epStr || 'latest'}` : key;
      const alreadySeen =
        knownEpSet.has(key) ||
        knownEpSet.has(normKey) ||
        sentKeysSet.has(key) ||
        sentKeysSet.has(normKey);
      if (!alreadySeen) {
        knownEpSet.add(key);
        knownEpSet.add(normKey);
        state.knownEpisodes.push(key);
        if (normKey !== key) state.knownEpisodes.push(normKey);
        if (!wasUninitialized) {
          const poster =
            animeObj?.posterUrl || item?.posterUrl || item?.thumbnailUrl || animeObj?.thumbnailUrl || item?.image;
          const titleVariants = Array.from(
            new Set(
              [
                cleanTitle,
                rawTitle,
                animeObj?.titleAr,
                animeObj?.title,
                animeObj?.englishTitle,
                animeObj?.romajiTitle,
                item?.title,
                item?.englishTitle,
                item?.romajiTitle,
              ]
                .map((v) => String(v || '').trim())
                .filter(Boolean),
            ),
          );
          newEpisodePushes.push({
            key,
            normKey,
            animeId,
            title: cleanTitle,
            titleVariants,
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
    normKey: string;
    mangaId: string;
    title: string;
    titleVariants: string[];
    kindWord: string;
    chStr: string;
    poster?: string;
    linkTo: string;
    metadata: Record<string, any>;
  }> = [];

  try {
    const mgResp = mgRespResult.status === 'fulfilled' ? mgRespResult.value : null;
    const mgJson: any = mgResp ? await mgResp.json().catch(() => null) : null;
    const rawItems = Array.isArray(mgJson?.data?.latest)
      ? mgJson.data.latest
      : Array.isArray(mgJson?.data)
      ? mgJson.data
      : [];
    const items = rawItems.slice(0, 18);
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
      const normTitle = normalizeDedupeTitle(title);
      const normKey = normTitle ? `mgnorm:${normTitle}:${chStr || 'hot'}` : key;
      const alreadySeen =
        knownMangaSet.has(key) ||
        knownMangaSet.has(normKey) ||
        sentKeysSet.has(key) ||
        sentKeysSet.has(normKey);
      if (!alreadySeen) {
        knownMangaSet.add(key);
        knownMangaSet.add(normKey);
        state.knownManga.push(key);
        if (normKey !== key) state.knownManga.push(normKey);
        if (!wasUninitialized) {
          const poster = item?.posterUrl || item?.coverImage || item?.image;
          const titleVariants = Array.from(
            new Set(
              [item?.titleAr, item?.title, item?.englishTitle, item?.romajiTitle]
                .map((v) => String(v || '').trim())
                .filter(Boolean),
            ),
          );
          newMangaPushes.push({
            key,
            normKey,
            mangaId,
            title,
            titleVariants,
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

  const episodesToSend = wasUninitialized ? [] : newEpisodePushes.slice(0, 2);
  const mangaToSend = wasUninitialized ? [] : newMangaPushes.slice(0, 2);

  // Claim keys BEFORE sending so concurrent/retried Cloudflare Cron runs never duplicate pushes
  for (const ep of episodesToSend) {
    sentKeysSet.add(ep.key);
    sentKeysSet.add(ep.normKey);
    state.sentKeys.push(ep.key);
    if (ep.normKey !== ep.key) state.sentKeys.push(ep.normKey);
  }
  for (const mg of mangaToSend) {
    sentKeysSet.add(mg.key);
    sentKeysSet.add(mg.normKey);
    state.sentKeys.push(mg.key);
    if (mg.normKey !== mg.key) state.sentKeys.push(mg.normKey);
  }
  state.lastRunAtMs = Date.now();
  state.initialized = true;
  await saveCronState(env, state, authCtx);

  let episodesPosted = 0;
  let mangaPosted = 0;

  if (!wasUninitialized) {
    const sendTrackedWithRetry = async (payload: FcmSendPayload) => {
      try {
        const first = await sendFcmV1Message(env, payload, authCtx);
        if (first.ok) return true;
        const retry = await sendFcmV1Message(env, payload, authCtx);
        if (!retry.ok) {
          console.warn('[FCM] Tracked topic send failed after retry:', payload.topic, retry.error || 'unknown');
        }
        return retry.ok;
      } catch (err: any) {
        console.warn('[FCM] Tracked topic send exception:', payload.topic, err?.message || err);
        return false;
      }
    };

    for (const ep of episodesToSend) {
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
      else console.warn('[FCM] Episode broadcast failed:', ep.key, res.error || 'unknown');

      const epTrackedTopics = Array.from(
        new Set(
          ep.titleVariants
            .map((v) => computeTrackedMediaTopic(v))
            .filter((t): t is string => Boolean(t)),
        ),
      );
      for (const trackedTopic of epTrackedTopics) {
        await sendTrackedWithRetry({
          topic: trackedTopic,
          title: notifTitle,
          body: notifBody,
          imageUrl: ep.poster,
          channelId: 'animemod_episodes',
          linkTo: ep.linkTo,
          notifId: ep.key,
          metadata: ep.metadata,
        });
      }
    }

    for (const mg of mangaToSend) {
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
      else console.warn('[FCM] Manga broadcast failed:', mg.key, res.error || 'unknown');

      const mgTrackedTopics = Array.from(
        new Set(
          mg.titleVariants
            .map((v) => computeTrackedMediaTopic(v))
            .filter((t): t is string => Boolean(t)),
        ),
      );
      for (const trackedTopic of mgTrackedTopics) {
        await sendTrackedWithRetry({
          topic: trackedTopic,
          title: notifTitle,
          body: notifBody,
          imageUrl: mg.poster,
          channelId: 'animemod_episodes',
          linkTo: mg.linkTo,
          notifId: mg.key,
          metadata: mg.metadata,
        });
      }
    }
  }

  return {
    seeded: wasUninitialized,
    episodesPosted,
    mangaPosted,
  };
}

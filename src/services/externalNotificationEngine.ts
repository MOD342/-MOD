import { Capacitor } from '@capacitor/core';
import { recentEpisodesLocal, rememberAnimeSlugHint } from './cloudCatalogService';
import {
  notificationsService,
  isEphemeralSelfActivityNotification,
} from './notificationsService';
import { listService } from './listService';
import { mangaListService } from './mangaListService';
import { cleanAnimeTitle } from '../utils/animeTitleCleaner';
import {
  DATA_SAVER_CHANGED_EVENT,
  getDataSaverEnabled,
  getNotificationPreferences,
  NOTIFICATION_PREFS_CHANGED_EVENT,
  shouldAllowNotificationByType,
} from '../utils/appPreferences';
import {
  cancelNativeSystemNotifications,
  dispatchNativeSystemNotification,
  syncBackgroundNotificationConfig,
  triggerServiceWorkerBackgroundCheck,
  type NotificationChannelKind,
} from '../utils/systemPermissions';
import { firebaseClientConfig } from '../config/firebaseRuntimeConfig';
import {
  getEffectivePermanentApiUrl,
  GLOBAL_API_URL_CHANGED_EVENT,
} from '../utils/apiUrl';
import {
  FCM_STATUS_CHANGED_EVENT,
  isFcmPushActiveOnDevice,
} from './fcmPushService';

const SENT_OS_NOTIFS_KEY = 'mod_ext_notif_sent_ids_v1';
const KNOWN_EPISODES_KEY = 'mod_ext_notif_known_episodes_v1';
const KNOWN_MANGA_KEY = 'mod_ext_notif_known_manga_v1';
const KNOWN_GLOBALS_KEY = 'mod_ext_notif_known_globals_v1';
const KNOWN_DISCOVERY_KEY = 'mod_ext_notif_known_discovery_v1';
const LAST_LIVE_DISCOVERY_AT_KEY = 'mod_ext_notif_last_live_at_v1';
const LAST_WARM_POOL_AT_KEY = 'mod_ext_notif_last_warm_at_v1';
const LAST_EPISODE_CHECK_AT_KEY = 'mod_ext_notif_last_ep_check_v1';

const SCHEDULED_DISCOVERY_IDS = [900101, 900102, 900103, 900104];
const LIVE_DISCOVERY_COOLDOWN_MS = 2 * 60 * 60 * 1000; // Minimum 2 hours between live background OS alerts
const WARM_POOL_COOLDOWN_MS = 45 * 60 * 1000; // Minimum 45 minutes between discovery pool refreshes
const EPISODE_ALERT_CHECK_COOLDOWN_MS = 12 * 60 * 1000; // Check new episodes every 12 minutes in foreground/resume
const LIVE_POLL_INTERVAL_MS = 15 * 60 * 1000; // 15 minutes poll interval

export interface DiscoveryAlertCandidate {
  key: string;
  title: string;
  body: string;
  imageUrl?: string;
  linkTo: string;
  kind: 'new_episode' | 'new_anime' | 'new_manga';
  animeId?: string;
  mangaId?: string;
  animeTitle?: string;
  okanimeSlug?: string;
  episodeNumber?: string;
  chapterNumber?: string;
}

export function mapNotificationTypeToChannel(
  rawType?: string,
  isGlobal = false,
): NotificationChannelKind {
  const type = String(rawType || '').toLowerCase();
  if (type === 'episode' || type === 'anime' || type === 'manga') return 'episodes';
  if (type === 'social') return 'social';
  if (type === 'download') return 'downloads';
  if (isGlobal || type === 'system' || type === 'tournament') return 'system';
  return 'system';
}

function readBoundedHistory(key: string): string[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function writeBoundedHistory(key: string, items: string[], maxCount = 80): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const deduped = Array.from(new Set(items)).slice(-maxCount);
    localStorage.setItem(key, JSON.stringify(deduped));
  } catch {}
}

export function hasSystemNotificationBeenSent(signature: string): boolean {
  if (!signature) return false;
  return readBoundedHistory(SENT_OS_NOTIFS_KEY).includes(signature);
}

export function markSystemNotificationSent(signature: string): void {
  if (!signature) return;
  const list = readBoundedHistory(SENT_OS_NOTIFS_KEY);
  if (!list.includes(signature)) {
    writeBoundedHistory(SENT_OS_NOTIFS_KEY, [...list, signature], 160);
  }
}

export function recordKnownGlobalNotificationId(globalDocId: string): void {
  const clean = String(globalDocId || '').trim();
  if (!clean) return;
  const list = readBoundedHistory(KNOWN_GLOBALS_KEY);
  if (!list.includes(clean)) {
    writeBoundedHistory(KNOWN_GLOBALS_KEY, [...list, clean], 80);
  }
  markSystemNotificationSent(`global:${clean}`);
}

/**
 * Determines whether a Firestore/in-app notification is actually a mundane
 * self-activity confirmation (watched episode, XP/coin reward, check-in, admin moderation log)
 * that should ONLY appear inside the app and NEVER be repeated to the OS tray.
 */
export function isSelfActivityOrInternalNotification(notif: any): boolean {
  if (!notif) return true;
  if (notif.isAdminNotification || notif.isEphemeral) return true;

  const type = String(notif.type || '').toLowerCase();
  if (
    type === 'admin_report' ||
    type === 'admin_suggestion' ||
    type === 'admin_recommendation'
  ) {
    return true;
  }

  return isEphemeralSelfActivityNotification(notif);
}

/**
 * Decides if a live Firestore notification should also be dispatched to the
 * device's OS notification tray.
 * - Never repeats self-activity / reward confirmations ("شاهدت حلقة", XP, etc.)
 * - Never duplicates foreground notifications while the user is actively inside the app
 * - Never mirrors remote FCM-backed notifications on native devices when FCM push is active
 * - Deduplicates by unified keys so the same notification never fires twice
 */
export function shouldMirrorFirestoreNotificationToOS(notif: any): boolean {
  if (!notif || typeof document === 'undefined') return false;
  if (isSelfActivityOrInternalNotification(notif)) return false;

  // On native Android with FCM active, Google FCM delivers remote user/global/episode pushes directly
  if (Capacitor.isNativePlatform() && isFcmPushActiveOnDevice()) {
    return false;
  }

  const prefs = getNotificationPreferences();
  if (!prefs.systemEnabled) return false;
  if (!shouldAllowNotificationByType(notif.type, Boolean(notif.isGlobal), prefs)) return false;

  // When the user is actively looking at the app, the swipeable in-app toast already informs them.
  if (document.visibilityState === 'visible') return false;

  const dedupeKey = String(notif.metadata?.dedupeKey || '').trim();
  const notifId = String(notif.id || '').trim();
  const candidates = [
    notifId ? `notif:${notifId}` : '',
    dedupeKey ? `dedupe:${dedupeKey}` : '',
    dedupeKey || '',
    notif.isGlobal && notifId ? `global:${notifId}` : '',
    `fs:${notifId}:${notif.title || ''}:${notif.linkTo || ''}`,
  ].filter(Boolean);

  if (candidates.some((c) => hasSystemNotificationBeenSent(c))) {
    return false;
  }

  candidates.forEach((c) => markSystemNotificationSent(c));
  return true;
}

function computeNextFriendlyTimestamp(delayMs: number): Date {
  const target = new Date(Date.now() + delayMs);
  const hour = target.getHours();
  // Keep scheduled outside-app alerts during natural waking hours (09:30 - 23:30)
  if (hour < 9) {
    target.setHours(10, 15, 0, 0);
  } else if (hour >= 23) {
    target.setDate(target.getDate() + 1);
    target.setHours(10, 30, 0, 0);
  }
  return target;
}

function normalizeTitleMatchKey(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function formatEpisodeCandidate(item: any): DiscoveryAlertCandidate | null {
  const animeObj =
    item?.animeId && typeof item.animeId === 'object'
      ? item.animeId
      : item?.anime && typeof item.anime === 'object'
        ? item.anime
        : null;
  const rawAnimeIdString = typeof item?.animeId === 'string' ? item.animeId.trim() : '';

  const animeId = String(
    animeObj?._id ||
      animeObj?.id ||
      animeObj?.mal_id ||
      item?.mal_id ||
      rawAnimeIdString ||
      item?.okanimeSlug ||
      ''
  ).trim();

  const rawTitle = String(
    animeObj?.titleAr || animeObj?.title || item?.title || ''
  ).trim();
  const title = cleanAnimeTitle(rawTitle) || rawTitle;
  if (!animeId || !title || animeId === '[object Object]') return null;

  const okanimeSlug = String(
    item?.okanimeSlug ||
      animeObj?.okanimeSlug ||
      (rawAnimeIdString && !/^\d+$/.test(rawAnimeIdString) ? rawAnimeIdString : '')
  ).trim();
  if (okanimeSlug || title) {
    rememberAnimeSlugHint(animeId, { okanimeSlug: okanimeSlug || undefined, title });
  }

  const rawEp =
    item?.episode ??
    item?.episodeNumber ??
    item?.num ??
    item?.ep ??
    (rawTitle.match(/الحلقة\s*(\d+)/)?.[1] || '');
  const epStr =
    rawEp !== undefined && rawEp !== null && String(rawEp).trim() !== ''
      ? String(rawEp).trim()
      : '';
  const key = `ep:${animeId}:${epStr || 'latest'}`;

  return {
    key,
    animeId,
    animeTitle: title,
    okanimeSlug: okanimeSlug || undefined,
    episodeNumber: epStr || undefined,
    title: epStr ? `🔥 حلقة جديدة: ${title}` : `🎬 حلقة متاحة الآن: ${title}`,
    body: epStr
      ? `نزلت الحلقة ${epStr} الآن بجودة عالية — لا تفوّت الأحداث وافتح المشاهدة!`
      : `تحديث جديد لحلقات "${title}" متاح الآن على اوتاكو MOD.`,
    imageUrl:
      animeObj?.posterUrl ||
      item?.posterUrl ||
      item?.thumbnailUrl ||
      animeObj?.thumbnailUrl ||
      item?.image ||
      undefined,
    linkTo: epStr ? `watch_episode:${animeId}:${epStr}` : `anime_details:${animeId}`,
    kind: 'new_episode',
  };
}

function formatMangaCandidate(item: any): DiscoveryAlertCandidate | null {
  const mangaId = String(item?._id || item?.id || '').trim();
  const title = String(item?.titleAr || item?.title || '').trim();
  if (!mangaId || !title) return null;

  const isManhwa = item?.mediaFormat === 'manhwa' || item?.countryOfOrigin === 'KR';
  const isManhua = item?.mediaFormat === 'manhua' || item?.countryOfOrigin === 'CN';
  const kindWord = isManhwa ? 'مانهوا' : isManhua ? 'مانها' : 'مانجا';
  const latestCh = item?.latestChapterNum || item?.chaptersCount;
  const chStr = latestCh !== undefined && latestCh !== null && String(latestCh).trim() !== '' ? String(latestCh).trim() : '';

  return {
    key: `manga:${mangaId}:${chStr || 'hot'}`,
    mangaId,
    animeTitle: title,
    chapterNumber: chStr || undefined,
    title: chStr ? `📖 فصل جديد (${kindWord}): ${title}` : `📖 ${kindWord} محدثة: ${title}`,
    body: chStr
      ? `توفر الفصل ${chStr} الآن — افتح القارئ واستمتع بالمتابعة!`
      : `فصول جديدة وحماسية متاحة للقراءة الآن على اوتاكو MOD!`,
    imageUrl: item?.posterUrl || item?.coverImage || item?.image || undefined,
    linkTo: `manga_details:${mangaId}`,
    kind: 'new_manga',
  };
}

async function fetchLatestMangaCandidates(): Promise<DiscoveryAlertCandidate[]> {
  const mangaCandidates: DiscoveryAlertCandidate[] = [];
  try {
    const res = await fetch('/api/manga/hub?origin=all&page=1');
    if (res.ok) {
      const json = await res.json();
      const latestManga = Array.isArray(json?.data?.latest) ? json.data.latest : [];
      for (const item of latestManga.slice(0, 18)) {
        const c = formatMangaCandidate(item);
        if (c && !mangaCandidates.some((x) => x.key === c.key)) {
          mangaCandidates.push(c);
        }
      }
    }
  } catch {}
  return mangaCandidates;
}

async function fetchRecentEpisodeCandidates(): Promise<DiscoveryAlertCandidate[]> {
  const episodeCandidates: DiscoveryAlertCandidate[] = [];

  try {
    const res = await fetch('/api/anime/recent?page=1');
    if (res.ok) {
      const json = await res.json();
      if (json?.success && Array.isArray(json.data)) {
        for (const ep of json.data.slice(0, 20)) {
          const c = formatEpisodeCandidate(ep);
          if (c && !episodeCandidates.some((x) => x.key === c.key)) {
            episodeCandidates.push(c);
          }
        }
      }
    }
  } catch {}

  if (episodeCandidates.length === 0) {
    const cachedRecent = recentEpisodesLocal.getCached(1);
    if (cachedRecent?.items?.length) {
      for (const ep of cachedRecent.items.slice(0, 15)) {
        const c = formatEpisodeCandidate(ep);
        if (c && !episodeCandidates.some((x) => x.key === c.key)) {
          episodeCandidates.push(c);
        }
      }
    }
  }

  return episodeCandidates;
}

async function fetchLiveDiscoveryCandidates(preferredMode: 'anime' | 'manga'): Promise<{
  episodeCandidates: DiscoveryAlertCandidate[];
  highlightCandidates: DiscoveryAlertCandidate[];
}> {
  const episodeCandidates: DiscoveryAlertCandidate[] = [];
  const highlightCandidates: DiscoveryAlertCandidate[] = [];

  // 1. Seed immediately from device cache so backgrounding stays instant & offline-safe
  const cachedRecent = recentEpisodesLocal.getCached(1);
  if (cachedRecent?.items?.length) {
    for (const ep of cachedRecent.items.slice(0, 12)) {
      const c = formatEpisodeCandidate(ep);
      if (c) episodeCandidates.push(c);
    }
  }

  // 2. Skip live discovery network fetches if Data Saver mode is active and device cache already has items
  if (getDataSaverEnabled() && episodeCandidates.length > 0) {
    return { episodeCandidates, highlightCandidates };
  }

  // 3. Lightweight network fetch (respecting server Cache-Control headers)
  try {
    const res = await fetch('/api/anime/recent?page=1');
    if (res.ok) {
      const json = await res.json();
      if (json?.success && Array.isArray(json.data)) {
        for (const ep of json.data.slice(0, 18)) {
          const c = formatEpisodeCandidate(ep);
          if (c && !episodeCandidates.some((x) => x.key === c.key)) {
            episodeCandidates.unshift(c);
          }
        }
      }
    }
  } catch {}

  try {
    const mangaOrigin = preferredMode === 'manga' ? 'manhwa' : 'all';
    const res = await fetch(`/api/manga/hub?origin=${mangaOrigin}&page=1`);
    if (res.ok) {
      const json = await res.json();
      const latestManga = Array.isArray(json?.data?.latest) ? json.data.latest : [];
      const trendingManga = Array.isArray(json?.data?.trending) ? json.data.trending : [];
      for (const item of [...latestManga.slice(0, 6), ...trendingManga.slice(0, 6)]) {
        const c = formatMangaCandidate(item);
        if (c && !highlightCandidates.some((x) => x.key === c.key)) {
          highlightCandidates.push(c);
        }
      }
    }
  } catch {}

  return { episodeCandidates, highlightCandidates };
}

function seedKnownEpisodesIfEmpty(episodes: DiscoveryAlertCandidate[]): boolean {
  const known = readBoundedHistory(KNOWN_EPISODES_KEY);
  if (known.length === 0 && episodes.length > 0) {
    writeBoundedHistory(
      KNOWN_EPISODES_KEY,
      episodes.map((e) => e.key),
      150
    );
    return true;
  }
  return false;
}

function seedKnownMangaIfEmpty(mangaItems: DiscoveryAlertCandidate[]): boolean {
  const known = readBoundedHistory(KNOWN_MANGA_KEY);
  if (known.length === 0 && mangaItems.length > 0) {
    writeBoundedHistory(
      KNOWN_MANGA_KEY,
      mangaItems.map((m) => m.key),
      150
    );
    return true;
  }
  return false;
}

export function initExternalDiscoveryNotifications(options: {
  getHomeMode: () => 'anime' | 'manga';
  getUserId?: () => string | null;
  onNavigateLink?: (linkTo: string, metadata?: any) => void;
  onForegroundEpisodeAlert?: (notif: {
    id: string;
    title: string;
    body: string;
    type: 'episode' | 'manga';
    imageUrl?: string;
    linkTo: string;
    metadata?: any;
  }) => void;
}): () => void {
  if (typeof window === 'undefined') return () => {};

  let disposed = false;
  let checkingEpisodes = false;
  let cachedCandidates: {
    episodeCandidates: DiscoveryAlertCandidate[];
    highlightCandidates: DiscoveryAlertCandidate[];
  } = { episodeCandidates: [], highlightCandidates: [] };

  const isAppVisible = () =>
    typeof document !== 'undefined' && document.visibilityState === 'visible';

  const checkNewEpisodesAndNotify = async (force = false) => {
    if (disposed || checkingEpisodes) return;
    if (getDataSaverEnabled() && !force) return;

    const prefs = getNotificationPreferences();
    if (prefs.episodes === 'off' && prefs.manga === 'off') return;

    const lastCheckAt = Number(localStorage.getItem(LAST_EPISODE_CHECK_AT_KEY) || '0');
    if (!force && Date.now() - lastCheckAt < EPISODE_ALERT_CHECK_COOLDOWN_MS) return;

    checkingEpisodes = true;
    try {
      localStorage.setItem(LAST_EPISODE_CHECK_AT_KEY, String(Date.now()));
      const uid = options.getUserId?.() || null;

      // 1. New Anime Episodes
      if (prefs.episodes !== 'off') {
        const episodeCandidates = await fetchRecentEpisodeCandidates();
        if (!disposed && episodeCandidates.length > 0) {
          cachedCandidates = { ...cachedCandidates, episodeCandidates };
          if (!seedKnownEpisodesIfEmpty(episodeCandidates)) {
            const knownEpKeys = readBoundedHistory(KNOWN_EPISODES_KEY);
            const unseenEpisodes = episodeCandidates.filter((ep) => !knownEpKeys.includes(ep.key));
            if (unseenEpisodes.length > 0) {
              const trackedIds = new Set<string>();
              const trackedTitles = new Set<string>();

              if (uid) {
                try {
                  const entries = await listService.getAnimeEntries(uid);
                  for (const entry of entries || []) {
                    if (
                      entry.status === 'watching' ||
                      entry.status === 'plan_to_watch' ||
                      entry.isFavorite
                    ) {
                      if (entry.animeId) trackedIds.add(String(entry.animeId).trim());
                      if (entry.title) {
                        const nt = normalizeTitleMatchKey(cleanAnimeTitle(entry.title));
                        if (nt) trackedTitles.add(nt);
                      }
                    }
                  }
                } catch {}
              }

              const trackedMatches = unseenEpisodes.filter((ep) => {
                if (ep.animeId && trackedIds.has(ep.animeId)) return true;
                const nt = normalizeTitleMatchKey(ep.animeTitle || '');
                return Boolean(nt && trackedTitles.has(nt));
              });

              const alertsToSend =
                prefs.episodes === 'tracked'
                  ? trackedMatches.slice(0, 2)
                  : trackedMatches.length > 0
                  ? trackedMatches.slice(0, 2)
                  : unseenEpisodes.slice(0, 1);

              writeBoundedHistory(
                KNOWN_EPISODES_KEY,
                [...knownEpKeys, ...unseenEpisodes.map((e) => e.key)],
                150
              );

              const fcmActive = isFcmPushActiveOnDevice();
              for (const ep of alertsToSend) {
                if (disposed) break;
                if (hasSystemNotificationBeenSent(ep.key) || hasSystemNotificationBeenSent(`dedupe:${ep.key}`)) {
                  continue;
                }
                if (!isAppVisible() && fcmActive) {
                  continue;
                }

                const metadata: Record<string, any> = {
                  dedupeKey: ep.key,
                  ...(ep.animeId ? { animeId: ep.animeId } : {}),
                  ...(ep.okanimeSlug ? { okanimeSlug: ep.okanimeSlug } : {}),
                  ...(ep.animeTitle ? { title: ep.animeTitle } : {}),
                  ...(ep.episodeNumber !== undefined ? { episodeNumber: ep.episodeNumber } : {}),
                };

                if (prefs.systemEnabled && !isAppVisible() && !fcmActive) {
                  markSystemNotificationSent(ep.key);
                  markSystemNotificationSent(`dedupe:${ep.key}`);
                  localStorage.setItem(LAST_LIVE_DISCOVERY_AT_KEY, String(Date.now()));
                  await dispatchNativeSystemNotification({
                    id: ep.key,
                    title: ep.title,
                    body: ep.body,
                    imageUrl: ep.imageUrl,
                    tag: ep.key,
                    channel: 'episodes',
                    extra: { linkTo: ep.linkTo, metadata },
                    onClick: () => options.onNavigateLink?.(ep.linkTo, metadata),
                  });
                }

                if (uid) {
                  markSystemNotificationSent(`dedupe:${ep.key}`);
                  await notificationsService.createUserNotification(uid, {
                    title: ep.title,
                    body: ep.body,
                    type: 'episode',
                    imageUrl: ep.imageUrl,
                    linkTo: ep.linkTo,
                    metadata,
                    dedupeKey: ep.key,
                    dedupeCooldownMs: 6 * 60 * 60 * 1000,
                  });
                } else if (isAppVisible()) {
                  markSystemNotificationSent(`dedupe:${ep.key}`);
                  const toastPayload = {
                    id: ep.key,
                    title: ep.title,
                    body: ep.body,
                    type: 'episode' as const,
                    imageUrl: ep.imageUrl,
                    linkTo: ep.linkTo,
                    metadata,
                  };
                  if (options.onForegroundEpisodeAlert) {
                    options.onForegroundEpisodeAlert(toastPayload);
                  } else {
                    window.dispatchEvent(
                      new CustomEvent('otaku:local-episode-toast', { detail: toastPayload })
                    );
                  }
                }
              }
            }
          }
        }
      }

      // 2. New Manga / Manhwa Chapters
      if (!disposed && prefs.manga !== 'off') {
        const mangaCandidates = await fetchLatestMangaCandidates();
        if (!disposed && mangaCandidates.length > 0) {
          if (!seedKnownMangaIfEmpty(mangaCandidates)) {
            const knownMangaKeys = readBoundedHistory(KNOWN_MANGA_KEY);
            const unseenManga = mangaCandidates.filter((m) => !knownMangaKeys.includes(m.key));
            if (unseenManga.length > 0) {
              const trackedMangaIds = new Set<string>();
              const trackedMangaTitles = new Set<string>();

              if (uid) {
                try {
                  const mangaEntries = await mangaListService.getMangaEntries(uid);
                  for (const entry of mangaEntries || []) {
                    if (
                      entry.status === 'watching' ||
                      entry.status === 'plan_to_watch' ||
                      entry.isFavorite
                    ) {
                      const mid = String(entry.mangaId || entry.id || '').trim();
                      if (mid) trackedMangaIds.add(mid);
                      if (entry.title) {
                        const nt = normalizeTitleMatchKey(entry.title);
                        if (nt) trackedMangaTitles.add(nt);
                      }
                    }
                  }
                } catch {}
              }

              const trackedMangaMatches = unseenManga.filter((m) => {
                if (m.mangaId && trackedMangaIds.has(m.mangaId)) return true;
                const nt = normalizeTitleMatchKey(m.animeTitle || '');
                return Boolean(nt && trackedMangaTitles.has(nt));
              });

              const mangaAlerts =
                prefs.manga === 'tracked'
                  ? trackedMangaMatches.slice(0, 2)
                  : trackedMangaMatches.length > 0
                  ? trackedMangaMatches.slice(0, 2)
                  : unseenManga.slice(0, 1);

              writeBoundedHistory(
                KNOWN_MANGA_KEY,
                [...knownMangaKeys, ...unseenManga.map((m) => m.key)],
                150
              );

              const fcmActive = isFcmPushActiveOnDevice();
              for (const m of mangaAlerts) {
                if (disposed) break;
                if (hasSystemNotificationBeenSent(m.key) || hasSystemNotificationBeenSent(`dedupe:${m.key}`)) {
                  continue;
                }
                if (!isAppVisible() && fcmActive) {
                  continue;
                }

                const metadata: Record<string, any> = {
                  dedupeKey: m.key,
                  ...(m.mangaId ? { mangaId: m.mangaId } : {}),
                  ...(m.animeTitle ? { title: m.animeTitle } : {}),
                  ...(m.chapterNumber !== undefined ? { chapterNumber: m.chapterNumber } : {}),
                };

                if (prefs.systemEnabled && !isAppVisible() && !fcmActive) {
                  markSystemNotificationSent(m.key);
                  markSystemNotificationSent(`dedupe:${m.key}`);
                  localStorage.setItem(LAST_LIVE_DISCOVERY_AT_KEY, String(Date.now()));
                  await dispatchNativeSystemNotification({
                    id: m.key,
                    title: m.title,
                    body: m.body,
                    imageUrl: m.imageUrl,
                    tag: m.key,
                    channel: 'episodes',
                    extra: { linkTo: m.linkTo, metadata },
                    onClick: () => options.onNavigateLink?.(m.linkTo, metadata),
                  });
                }

                if (uid) {
                  markSystemNotificationSent(`dedupe:${m.key}`);
                  await notificationsService.createUserNotification(uid, {
                    title: m.title,
                    body: m.body,
                    type: 'manga',
                    imageUrl: m.imageUrl,
                    linkTo: m.linkTo,
                    metadata,
                    dedupeKey: m.key,
                    dedupeCooldownMs: 6 * 60 * 60 * 1000,
                  });
                } else if (isAppVisible()) {
                  markSystemNotificationSent(`dedupe:${m.key}`);
                  const toastPayload = {
                    id: m.key,
                    title: m.title,
                    body: m.body,
                    type: 'manga' as const,
                    imageUrl: m.imageUrl,
                    linkTo: m.linkTo,
                    metadata,
                  };
                  if (options.onForegroundEpisodeAlert) {
                    options.onForegroundEpisodeAlert(toastPayload);
                  } else {
                    window.dispatchEvent(
                      new CustomEvent('otaku:local-episode-toast', { detail: toastPayload })
                    );
                  }
                }
              }
            }
          }
        }
      }
    } finally {
      checkingEpisodes = false;
      void syncBackgroundEngineState();
    }
  };

  const syncBackgroundEngineState = async () => {
    if (disposed) return;
    try {
      const prefs = getNotificationPreferences();
      const uid = options.getUserId?.() || null;

      const trackedAnimeIds: string[] = [];
      const trackedAnimeTitles: string[] = [];
      const trackedMangaIds: string[] = [];
      const trackedMangaTitles: string[] = [];

      if (uid) {
        let animeEntries = listService.peekAnimeEntries(uid);
        if (!animeEntries) {
          try {
            animeEntries = await listService.getAnimeEntries(uid);
          } catch {}
        }
        for (const entry of animeEntries || []) {
          if (entry.status === 'watching' || entry.status === 'plan_to_watch' || entry.isFavorite) {
            if (entry.animeId) trackedAnimeIds.push(String(entry.animeId).trim());
            if (entry.title) trackedAnimeTitles.push(cleanAnimeTitle(entry.title));
          }
        }

        let mangaEntries = mangaListService.peekMangaEntries(uid);
        if (!mangaEntries) {
          try {
            mangaEntries = await mangaListService.getMangaEntries(uid);
          } catch {}
        }
        for (const entry of mangaEntries || []) {
          if (entry.status === 'watching' || entry.status === 'plan_to_watch' || entry.isFavorite) {
            const mid = String(entry.mangaId || entry.id || '').trim();
            if (mid) trackedMangaIds.push(mid);
            if (entry.title) trackedMangaTitles.push(entry.title);
          }
        }
      }

      await syncBackgroundNotificationConfig({
        apiBaseUrl: getEffectivePermanentApiUrl(),
        firebaseProjectId: firebaseClientConfig.projectId,
        firebaseDbId: firebaseClientConfig.firestoreDatabaseId || '(default)',
        firebaseApiKey: firebaseClientConfig.apiKey,
        systemEnabled: prefs.systemEnabled,
        fcmPushActive: isFcmPushActiveOnDevice(),
        lightweightBgEnabled: prefs.lightweightBackgroundMode,
        dataSaver: getDataSaverEnabled(),
        episodes: prefs.episodes,
        manga: prefs.manga,
        systemBroadcasts: prefs.systemBroadcasts,
        trackedAnimeIds: Array.from(new Set(trackedAnimeIds)).slice(0, 120),
        trackedAnimeTitles: Array.from(new Set(trackedAnimeTitles)).slice(0, 120),
        trackedMangaIds: Array.from(new Set(trackedMangaIds)).slice(0, 120),
        trackedMangaTitles: Array.from(new Set(trackedMangaTitles)).slice(0, 120),
        knownEpisodeKeys: readBoundedHistory(KNOWN_EPISODES_KEY),
        knownMangaKeys: readBoundedHistory(KNOWN_MANGA_KEY),
        knownGlobalKeys: readBoundedHistory(KNOWN_GLOBALS_KEY),
        sentSystemKeys: readBoundedHistory(SENT_OS_NOTIFS_KEY),
      });
    } catch {}
  };

  const warmPool = async () => {
    if (disposed) return;

    const cachedRecent = recentEpisodesLocal.getCached(1);
    if (cachedRecent?.items?.length && cachedCandidates.episodeCandidates.length === 0) {
      const seeded: DiscoveryAlertCandidate[] = [];
      for (const ep of cachedRecent.items.slice(0, 12)) {
        const c = formatEpisodeCandidate(ep);
        if (c) seeded.push(c);
      }
      if (seeded.length > 0) {
        cachedCandidates = { ...cachedCandidates, episodeCandidates: seeded };
        seedKnownEpisodesIfEmpty(seeded);
      }
    }

    const lastWarmAt = Number(localStorage.getItem(LAST_WARM_POOL_AT_KEY) || '0');
    if (Date.now() - lastWarmAt < WARM_POOL_COOLDOWN_MS) {
      void checkNewEpisodesAndNotify(false);
      void syncBackgroundEngineState();
      return;
    }

    localStorage.setItem(LAST_WARM_POOL_AT_KEY, String(Date.now()));
    const result = await fetchLiveDiscoveryCandidates(options.getHomeMode());
    if (disposed) return;
    cachedCandidates = result;
    await checkNewEpisodesAndNotify(false);
    await syncBackgroundEngineState();
  };

  const checkForBrandNewReleasesWhileHidden = async () => {
    if (disposed || isAppVisible() || isFcmPushActiveOnDevice()) return;

    await checkNewEpisodesAndNotify(false);
    if (disposed || isAppVisible()) return;

    const prefs = getNotificationPreferences();
    if (!prefs.systemEnabled) return;
    if (prefs.episodes === 'off' && prefs.manga === 'off') return;

    const lastLiveAt = Number(localStorage.getItem(LAST_LIVE_DISCOVERY_AT_KEY) || '0');
    if (Date.now() - lastLiveAt < LIVE_DISCOVERY_COOLDOWN_MS) return;

    const { episodeCandidates, highlightCandidates } = await fetchLiveDiscoveryCandidates(
      options.getHomeMode()
    );
    if (disposed || isAppVisible()) return;

    cachedCandidates = { episodeCandidates, highlightCandidates };

    const knownDiscoveryKeys = readBoundedHistory(KNOWN_DISCOVERY_KEY);
    const allowedHighlights = highlightCandidates.filter((h) => {
      if (h.kind === 'new_manga') return prefs.manga === 'all';
      return prefs.episodes === 'all';
    });
    const preferredHighlight =
      options.getHomeMode() === 'manga'
        ? allowedHighlights.find(
            (h) =>
              h.kind === 'new_manga' &&
              !knownDiscoveryKeys.includes(h.key) &&
              !hasSystemNotificationBeenSent(h.key)
          ) ||
          allowedHighlights.find(
            (h) => !knownDiscoveryKeys.includes(h.key) && !hasSystemNotificationBeenSent(h.key)
          )
        : allowedHighlights.find(
            (h) => !knownDiscoveryKeys.includes(h.key) && !hasSystemNotificationBeenSent(h.key)
          );

    if (preferredHighlight) {
      writeBoundedHistory(KNOWN_DISCOVERY_KEY, [...knownDiscoveryKeys, preferredHighlight.key], 120);
      markSystemNotificationSent(preferredHighlight.key);
      localStorage.setItem(LAST_LIVE_DISCOVERY_AT_KEY, String(Date.now()));

      await dispatchNativeSystemNotification({
        id: preferredHighlight.key,
        title: preferredHighlight.title,
        body: preferredHighlight.body,
        imageUrl: preferredHighlight.imageUrl,
        tag: preferredHighlight.key,
        channel: 'episodes',
        extra: { linkTo: preferredHighlight.linkTo },
        onClick: () => options.onNavigateLink?.(preferredHighlight.linkTo),
      });
    }
  };

  const scheduleUpcomingNativeDiscovery = async () => {
    if (!Capacitor.isNativePlatform()) return;
    await cancelNativeSystemNotifications(SCHEDULED_DISCOVERY_IDS);
    if (isFcmPushActiveOnDevice()) return;

    const prefs = getNotificationPreferences();
    if (!prefs.systemEnabled || (prefs.episodes === 'off' && prefs.manga === 'off')) {
      return;
    }

    const { episodeCandidates, highlightCandidates } = cachedCandidates;
    const preferredMode = options.getHomeMode();
    const episodePool =
      prefs.episodes === 'all'
        ? episodeCandidates.filter((c) => !hasSystemNotificationBeenSent(`sched:${c.key}`))
        : [];
    const allowedHighlights = highlightCandidates.filter((c) =>
      c.kind === 'new_manga' ? prefs.manga === 'all' : prefs.episodes === 'all'
    );
    const orderedHighlights = [
      ...allowedHighlights.filter((c) =>
        preferredMode === 'manga' ? c.kind === 'new_manga' : c.kind === 'new_anime'
      ),
      ...allowedHighlights,
    ].filter((c, idx, arr) => arr.findIndex((x) => x.key === c.key) === idx);

    const candidateQueue: DiscoveryAlertCandidate[] = [];
    const maxLen = Math.max(episodePool.length, orderedHighlights.length);
    for (let i = 0; i < maxLen && candidateQueue.length < SCHEDULED_DISCOVERY_IDS.length; i++) {
      if (preferredMode === 'manga') {
        if (orderedHighlights[i] && !candidateQueue.some((x) => x.key === orderedHighlights[i].key)) {
          candidateQueue.push(orderedHighlights[i]);
        }
        if (episodePool[i] && !candidateQueue.some((x) => x.key === episodePool[i].key)) {
          candidateQueue.push(episodePool[i]);
        }
      } else {
        if (episodePool[i] && !candidateQueue.some((x) => x.key === episodePool[i].key)) {
          candidateQueue.push(episodePool[i]);
        }
        if (orderedHighlights[i] && !candidateQueue.some((x) => x.key === orderedHighlights[i].key)) {
          candidateQueue.push(orderedHighlights[i]);
        }
      }
    }

    const slotDelaysMs = [2 * 60 * 60 * 1000, 6 * 60 * 60 * 1000, 14 * 60 * 60 * 1000, 24 * 60 * 60 * 1000];
    for (let i = 0; i < candidateQueue.length && i < SCHEDULED_DISCOVERY_IDS.length; i++) {
      const cand = candidateQueue[i];
      markSystemNotificationSent(`sched:${cand.key}`);
      await dispatchNativeSystemNotification({
        id: SCHEDULED_DISCOVERY_IDS[i],
        title: cand.title,
        body: cand.body,
        imageUrl: cand.imageUrl,
        channel: 'episodes',
        scheduleAt: computeNextFriendlyTimestamp(slotDelaysMs[i]),
        extra: {
          linkTo: cand.linkTo,
          metadata: {
            ...(cand.animeId ? { animeId: cand.animeId } : {}),
            ...(cand.mangaId ? { mangaId: cand.mangaId } : {}),
            ...(cand.okanimeSlug ? { okanimeSlug: cand.okanimeSlug } : {}),
            ...(cand.animeTitle ? { title: cand.animeTitle } : {}),
            ...(cand.episodeNumber ? { episodeNumber: cand.episodeNumber } : {}),
          },
        },
      });
    }
  };

  const handleVisibilityChange = () => {
    if (document.visibilityState === 'visible') {
      void cancelNativeSystemNotifications(SCHEDULED_DISCOVERY_IDS);
      void warmPool();
      void checkNewEpisodesAndNotify(false);
    } else {
      void syncBackgroundEngineState();
      void scheduleUpcomingNativeDiscovery();
      void triggerServiceWorkerBackgroundCheck();
    }
  };

  const handleBackgroundResync = () => {
    void syncBackgroundEngineState();
  };

  // Clear pending re-engagement reminders immediately when user opens the app & sync background engine config immediately
  void cancelNativeSystemNotifications(SCHEDULED_DISCOVERY_IDS);
  void syncBackgroundEngineState();
  const initialTimer = window.setTimeout(() => {
    void warmPool();
  }, 3500);

  const pollTimer = window.setInterval(() => {
    if (document.visibilityState === 'hidden') {
      void checkForBrandNewReleasesWhileHidden();
    } else {
      void checkNewEpisodesAndNotify(false);
    }
  }, LIVE_POLL_INTERVAL_MS);

  document.addEventListener('visibilitychange', handleVisibilityChange);
  window.addEventListener(NOTIFICATION_PREFS_CHANGED_EVENT, handleBackgroundResync);
  window.addEventListener(DATA_SAVER_CHANGED_EVENT, handleBackgroundResync);
  window.addEventListener('otaku:library-updated', handleBackgroundResync);
  window.addEventListener('manga-library-updated', handleBackgroundResync);
  window.addEventListener(GLOBAL_API_URL_CHANGED_EVENT, handleBackgroundResync);
  window.addEventListener(FCM_STATUS_CHANGED_EVENT, handleBackgroundResync);

  return () => {
    disposed = true;
    window.clearTimeout(initialTimer);
    window.clearInterval(pollTimer);
    document.removeEventListener('visibilitychange', handleVisibilityChange);
    window.removeEventListener(NOTIFICATION_PREFS_CHANGED_EVENT, handleBackgroundResync);
    window.removeEventListener(DATA_SAVER_CHANGED_EVENT, handleBackgroundResync);
    window.removeEventListener('otaku:library-updated', handleBackgroundResync);
    window.removeEventListener('manga-library-updated', handleBackgroundResync);
    window.removeEventListener(GLOBAL_API_URL_CHANGED_EVENT, handleBackgroundResync);
    window.removeEventListener(FCM_STATUS_CHANGED_EVENT, handleBackgroundResync);
  };
}


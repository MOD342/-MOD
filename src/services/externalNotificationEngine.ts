import { Capacitor } from '@capacitor/core';
import { recentEpisodesLocal, rememberAnimeSlugHint } from './cloudCatalogService';
import { notificationsService } from './notificationsService';
import { listService } from './listService';
import { cleanAnimeTitle } from '../utils/animeTitleCleaner';
import { getDataSaverEnabled } from '../utils/appPreferences';
import {
  cancelNativeSystemNotifications,
  dispatchNativeSystemNotification,
} from '../utils/systemPermissions';

const SENT_OS_NOTIFS_KEY = 'mod_ext_notif_sent_ids_v1';
const KNOWN_EPISODES_KEY = 'mod_ext_notif_known_episodes_v1';
const KNOWN_DISCOVERY_KEY = 'mod_ext_notif_known_discovery_v1';
const LAST_LIVE_DISCOVERY_AT_KEY = 'mod_ext_notif_last_live_at_v1';
const LAST_WARM_POOL_AT_KEY = 'mod_ext_notif_last_warm_at_v1';
const LAST_EPISODE_CHECK_AT_KEY = 'mod_ext_notif_last_ep_check_v1';

const SCHEDULED_DISCOVERY_IDS = [900101, 900102];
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
  animeTitle?: string;
  okanimeSlug?: string;
  episodeNumber?: string;
}

const SELF_ACTIVITY_PATTERNS: RegExp[] = [
  /شاهدت\s*الحلقة/i,
  /تم\s*تسجيل\s*مشاهدة/i,
  /أكملت\s*(?:الأنمي|مشاهدة)/i,
  /حصلت\s*على/i,
  /ربحت/i,
  /كوينز/i,
  /نقطة\s*خبرة/i,
  /\bXP\b/i,
  /تسجيل\s*حضور/i,
  /المهمة\s*اليومية/i,
  /إنجاز\s*مميز/i,
  /تذكرة\s*الموسم/i,
  /كود\s*الهدية/i,
  /استرداد\s*كود/i,
];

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
    writeBoundedHistory(SENT_OS_NOTIFS_KEY, [...list, signature], 100);
  }
}

/**
 * Determines whether a Firestore/in-app notification is actually a mundane
 * self-activity confirmation (watched episode, XP/coin reward, check-in, admin moderation log)
 * that should ONLY appear inside the app and NEVER be repeated to the OS tray.
 */
export function isSelfActivityOrInternalNotification(notif: any): boolean {
  if (!notif) return true;
  if (notif.isAdminNotification) return true;

  const type = String(notif.type || '').toLowerCase();
  if (
    type === 'reward' ||
    type === 'xp' ||
    type === 'activity' ||
    type === 'self' ||
    type === 'admin_report' ||
    type === 'admin_suggestion' ||
    type === 'admin_recommendation'
  ) {
    return true;
  }

  const combinedText = `${notif.title || ''} ${notif.body || ''}`;
  return SELF_ACTIVITY_PATTERNS.some((rx) => rx.test(combinedText));
}

/**
 * Decides if a live Firestore notification should also be dispatched to the
 * device's OS notification tray.
 * - Never repeats self-activity / reward confirmations ("شاهدت حلقة", XP, etc.)
 * - Never duplicates foreground notifications while the user is actively inside the app
 * - Deduplicates by stable signature so the same notification never fires twice
 */
export function shouldMirrorFirestoreNotificationToOS(notif: any): boolean {
  if (!notif || typeof document === 'undefined') return false;
  if (isSelfActivityOrInternalNotification(notif)) return false;

  // When the user is actively looking at the app, the swipeable in-app toast already informs them.
  if (document.visibilityState === 'visible') return false;

  const signature = `fs:${notif.id || ''}:${notif.title || ''}:${notif.linkTo || ''}`;
  if (hasSystemNotificationBeenSent(signature)) return false;

  markSystemNotificationSent(signature);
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
      : `تحديث جديد لحلقات "${title}" متاح الآن على أوتاكو MOD.`,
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

  return {
    key: `manga:${mangaId}:${latestCh || 'hot'}`,
    title: `📖 ${kindWord} متصدرة: ${title}`,
    body: latestCh
      ? `وصل حتى الفصل ${latestCh} — استمتع بقراءة سلسة وتفاعلية الآن!`
      : `فصول جديدة وحماسية متاحة للقراءة الآن على أوتاكو MOD!`,
    imageUrl: item?.posterUrl || item?.coverImage || item?.image || undefined,
    linkTo: `manga_details:${mangaId}`,
    kind: 'new_manga',
  };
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

export function initExternalDiscoveryNotifications(options: {
  getHomeMode: () => 'anime' | 'manga';
  getUserId?: () => string | null;
  onNavigateLink?: (linkTo: string, metadata?: any) => void;
  onForegroundEpisodeAlert?: (notif: {
    id: string;
    title: string;
    body: string;
    type: 'episode';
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

    const lastCheckAt = Number(localStorage.getItem(LAST_EPISODE_CHECK_AT_KEY) || '0');
    if (!force && Date.now() - lastCheckAt < EPISODE_ALERT_CHECK_COOLDOWN_MS) return;

    checkingEpisodes = true;
    try {
      localStorage.setItem(LAST_EPISODE_CHECK_AT_KEY, String(Date.now()));
      const episodeCandidates = await fetchRecentEpisodeCandidates();
      if (disposed || episodeCandidates.length === 0) return;

      cachedCandidates = { ...cachedCandidates, episodeCandidates };

      // First run on device: silently record current releases so we only alert on truly NEW episodes
      if (seedKnownEpisodesIfEmpty(episodeCandidates)) return;

      const knownEpKeys = readBoundedHistory(KNOWN_EPISODES_KEY);
      const unseenEpisodes = episodeCandidates.filter((ep) => !knownEpKeys.includes(ep.key));
      if (unseenEpisodes.length === 0) return;

      const uid = options.getUserId?.() || null;
      let trackedIds = new Set<string>();
      let trackedTitles = new Set<string>();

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

      const alertsToSend = (
        trackedMatches.length > 0 ? trackedMatches.slice(0, 2) : unseenEpisodes.slice(0, 1)
      );

      // Mark ALL currently unseen episodes as known so older releases in the same page don't trigger later
      writeBoundedHistory(
        KNOWN_EPISODES_KEY,
        [...knownEpKeys, ...unseenEpisodes.map((e) => e.key)],
        150
      );

      for (const ep of alertsToSend) {
        if (disposed) break;
        const metadata = {
          animeId: ep.animeId,
          okanimeSlug: ep.okanimeSlug,
          title: ep.animeTitle,
          episodeNumber: ep.episodeNumber,
        };

        if (uid) {
          // Persistent Firestore notification -> populates NotificationsView & triggers App.tsx onSnapshot toast
          await notificationsService.createUserNotification(uid, {
            title: ep.title,
            body: ep.body,
            type: 'episode',
            imageUrl: ep.imageUrl,
            linkTo: ep.linkTo,
            metadata,
          });
        } else {
          const toastPayload = {
            id: ep.key,
            title: ep.title,
            body: ep.body,
            type: 'episode' as const,
            imageUrl: ep.imageUrl,
            linkTo: ep.linkTo,
            metadata,
          };

          if (isAppVisible()) {
            if (options.onForegroundEpisodeAlert) {
              options.onForegroundEpisodeAlert(toastPayload);
            } else {
              window.dispatchEvent(
                new CustomEvent('otaku:local-episode-toast', { detail: toastPayload })
              );
            }
          }
        }

        if (!isAppVisible() && !hasSystemNotificationBeenSent(ep.key)) {
          markSystemNotificationSent(ep.key);
          localStorage.setItem(LAST_LIVE_DISCOVERY_AT_KEY, String(Date.now()));
          await dispatchNativeSystemNotification({
            id: ep.key,
            title: ep.title,
            body: ep.body,
            imageUrl: ep.imageUrl,
            tag: ep.key,
            extra: { linkTo: ep.linkTo, metadata },
            onClick: () => options.onNavigateLink?.(ep.linkTo, metadata),
          });
        }
      }
    } finally {
      checkingEpisodes = false;
    }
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
      return;
    }

    localStorage.setItem(LAST_WARM_POOL_AT_KEY, String(Date.now()));
    const result = await fetchLiveDiscoveryCandidates(options.getHomeMode());
    if (disposed) return;
    cachedCandidates = result;
    await checkNewEpisodesAndNotify(false);
  };

  const checkForBrandNewReleasesWhileHidden = async () => {
    if (disposed || isAppVisible()) return;

    await checkNewEpisodesAndNotify(false);
    if (disposed || isAppVisible()) return;

    const lastLiveAt = Number(localStorage.getItem(LAST_LIVE_DISCOVERY_AT_KEY) || '0');
    if (Date.now() - lastLiveAt < LIVE_DISCOVERY_COOLDOWN_MS) return;

    const { episodeCandidates, highlightCandidates } = await fetchLiveDiscoveryCandidates(
      options.getHomeMode()
    );
    if (disposed || isAppVisible()) return;

    cachedCandidates = { episodeCandidates, highlightCandidates };

    const knownDiscoveryKeys = readBoundedHistory(KNOWN_DISCOVERY_KEY);
    const preferredHighlight =
      options.getHomeMode() === 'manga'
        ? highlightCandidates.find(
            (h) =>
              h.kind === 'new_manga' &&
              !knownDiscoveryKeys.includes(h.key) &&
              !hasSystemNotificationBeenSent(h.key)
          ) ||
          highlightCandidates.find(
            (h) => !knownDiscoveryKeys.includes(h.key) && !hasSystemNotificationBeenSent(h.key)
          )
        : highlightCandidates.find(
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
        extra: { linkTo: preferredHighlight.linkTo },
        onClick: () => options.onNavigateLink?.(preferredHighlight.linkTo),
      });
    }
  };

  const scheduleUpcomingNativeDiscovery = async () => {
    if (!Capacitor.isNativePlatform()) return;
    await cancelNativeSystemNotifications(SCHEDULED_DISCOVERY_IDS);

    const { episodeCandidates, highlightCandidates } = cachedCandidates;
    const pickEpisode =
      episodeCandidates.find((c) => !hasSystemNotificationBeenSent(`sched:${c.key}`)) ||
      episodeCandidates[0];

    const preferredMode = options.getHomeMode();
    const pickHighlight =
      (preferredMode === 'manga'
        ? highlightCandidates.find(
            (c) => c.kind === 'new_manga' && !hasSystemNotificationBeenSent(`sched:${c.key}`)
          )
        : highlightCandidates.find(
            (c) => c.kind === 'new_anime' && !hasSystemNotificationBeenSent(`sched:${c.key}`)
          )) ||
      highlightCandidates.find((c) => !hasSystemNotificationBeenSent(`sched:${c.key}`)) ||
      highlightCandidates[0];

    if (pickEpisode) {
      markSystemNotificationSent(`sched:${pickEpisode.key}`);
      await dispatchNativeSystemNotification({
        id: SCHEDULED_DISCOVERY_IDS[0],
        title: pickEpisode.title,
        body: pickEpisode.body,
        imageUrl: pickEpisode.imageUrl,
        scheduleAt: computeNextFriendlyTimestamp(4 * 60 * 60 * 1000),
        extra: {
          linkTo: pickEpisode.linkTo,
          metadata: {
            animeId: pickEpisode.animeId,
            okanimeSlug: pickEpisode.okanimeSlug,
            title: pickEpisode.animeTitle,
            episodeNumber: pickEpisode.episodeNumber,
          },
        },
      });
    }

    if (pickHighlight && pickHighlight.key !== pickEpisode?.key) {
      markSystemNotificationSent(`sched:${pickHighlight.key}`);
      await dispatchNativeSystemNotification({
        id: SCHEDULED_DISCOVERY_IDS[1],
        title: pickHighlight.title,
        body: pickHighlight.body,
        imageUrl: pickHighlight.imageUrl,
        scheduleAt: computeNextFriendlyTimestamp(22 * 60 * 60 * 1000),
        extra: { linkTo: pickHighlight.linkTo },
      });
    }
  };

  const handleVisibilityChange = () => {
    if (document.visibilityState === 'visible') {
      void cancelNativeSystemNotifications(SCHEDULED_DISCOVERY_IDS);
      void warmPool();
      void checkNewEpisodesAndNotify(false);
    } else {
      void scheduleUpcomingNativeDiscovery();
    }
  };

  // Clear pending re-engagement reminders immediately when user opens the app
  void cancelNativeSystemNotifications(SCHEDULED_DISCOVERY_IDS);
  const initialTimer = window.setTimeout(() => {
    void warmPool();
  }, 4500);

  const pollTimer = window.setInterval(() => {
    if (document.visibilityState === 'hidden') {
      void checkForBrandNewReleasesWhileHidden();
    } else {
      void checkNewEpisodesAndNotify(false);
    }
  }, LIVE_POLL_INTERVAL_MS);

  document.addEventListener('visibilitychange', handleVisibilityChange);

  return () => {
    disposed = true;
    window.clearTimeout(initialTimer);
    window.clearInterval(pollTimer);
    document.removeEventListener('visibilitychange', handleVisibilityChange);
  };
}


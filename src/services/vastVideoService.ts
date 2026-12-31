import { DEFAULT_AD_FRAME_ORIGIN } from './remoteAdsService';

export interface ResolvedVastVideoAd {
  videoUrl: string;
  clickThroughUrl: string;
  durationSeconds: number;
  skipOffsetSeconds: number;
  title: string;
  impressions: string[];
  startTracking: string[];
  completeTracking: string[];
}

export const DAILY_VAST_OPEN_STORAGE_KEY = 'otaku_daily_vast_open_day_v1';
export const FIRST_SEEN_DAY_STORAGE_KEY = 'otaku_first_seen_day_v1';
export const ENGAGED_ACTIONS_STORAGE_KEY = 'otaku_engaged_actions_v1';
const MIN_ENGAGED_ACTIONS_BEFORE_DAILY_AD = 2;

function getTodayKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function recordUserEngagement(): void {
  try {
    if (typeof localStorage === 'undefined') return;
    if (!localStorage.getItem(FIRST_SEEN_DAY_STORAGE_KEY)) {
      localStorage.setItem(FIRST_SEEN_DAY_STORAGE_KEY, getTodayKey());
    }
    const prev = Math.max(0, parseInt(localStorage.getItem(ENGAGED_ACTIONS_STORAGE_KEY) || '0', 10) || 0);
    if (prev < 100) {
      localStorage.setItem(ENGAGED_ACTIONS_STORAGE_KEY, String(prev + 1));
    }
  } catch {}
}

export function shouldShowDailyVastOpenToday(): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    const today = getTodayKey();
    const firstSeen = localStorage.getItem(FIRST_SEEN_DAY_STORAGE_KEY);
    if (!firstSeen) {
      localStorage.setItem(FIRST_SEEN_DAY_STORAGE_KEY, today);
      return false;
    }
    // Keep Day 1 completely free of startup video interstitials so new users fall in love with the app first
    if (firstSeen === today) return false;
    const engagedCount = Math.max(0, parseInt(localStorage.getItem(ENGAGED_ACTIONS_STORAGE_KEY) || '0', 10) || 0);
    if (engagedCount < MIN_ENGAGED_ACTIONS_BEFORE_DAILY_AD) return false;
    return localStorage.getItem(DAILY_VAST_OPEN_STORAGE_KEY) !== today;
  } catch {
    return false;
  }
}

export function markDailyVastOpenShownToday(): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(DAILY_VAST_OPEN_STORAGE_KEY, getTodayKey());
    }
  } catch {}
}

function isSafeHttpUrl(raw?: string): boolean {
  if (!raw) return false;
  try {
    const u = new URL(raw.trim());
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

function parseTimecodeSeconds(raw: string | null | undefined, totalDuration = 0): number | null {
  const clean = String(raw || '').trim();
  if (!clean) return null;
  if (clean.endsWith('%') && totalDuration > 0) {
    const pct = parseFloat(clean.slice(0, -1));
    if (Number.isFinite(pct) && pct >= 0 && pct <= 100) {
      return Math.round((totalDuration * pct) / 100);
    }
  }
  const m = clean.match(/^(\d{1,2}):(\d{2}):(\d{2})/);
  if (m) {
    return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
  }
  return null;
}

function sanitizeResolvedPayload(raw: any): ResolvedVastVideoAd | null {
  if (!raw || typeof raw !== 'object') return null;
  const videoUrl = String(raw.videoUrl || '').trim();
  if (!isSafeHttpUrl(videoUrl)) return null;
  const durationSeconds = Math.max(
    8,
    Math.min(90, Number(raw.durationSeconds) || 20),
  );
  const rawSkip = Number(raw.skipOffsetSeconds);
  const skipOffsetSeconds = Number.isFinite(rawSkip) && rawSkip >= 0
    ? Math.min(Math.round(rawSkip), durationSeconds)
    : Math.min(5, durationSeconds);

  const clickThroughRaw = String(raw.clickThroughUrl || '').trim();
  const filterUrls = (arr: any): string[] =>
    Array.isArray(arr)
      ? arr.map((u) => String(u || '').trim()).filter((u) => isSafeHttpUrl(u))
      : [];

  return {
    videoUrl,
    clickThroughUrl: isSafeHttpUrl(clickThroughRaw) ? clickThroughRaw : '',
    durationSeconds,
    skipOffsetSeconds,
    title: String(raw.title || '').trim(),
    impressions: filterUrls(raw.impressions),
    startTracking: filterUrls(raw.startTracking),
    completeTracking: filterUrls(raw.completeTracking),
  };
}

async function parseVastXmlClient(xmlText: string, depth = 0): Promise<ResolvedVastVideoAd | null> {
  if (!xmlText || typeof DOMParser === 'undefined' || depth > 2) return null;
  const doc = new DOMParser().parseFromString(xmlText, 'text/xml');
  if (!doc || doc.getElementsByTagName('parsererror').length > 0) return null;

  const textOf = (tag: string): string => {
    const el = doc.getElementsByTagName(tag)[0];
    return el?.textContent?.trim() || '';
  };

  const allTextOf = (tag: string): string[] => {
    const els = doc.getElementsByTagName(tag);
    const out: string[] = [];
    for (let i = 0; i < els.length; i++) {
      const t = els[i]?.textContent?.trim() || '';
      if (t && isSafeHttpUrl(t)) out.push(t);
    }
    return out;
  };

  const wrapperUri = textOf('VASTAdTagURI');
  if (wrapperUri && isSafeHttpUrl(wrapperUri)) {
    const resp = await fetch(wrapperUri, { credentials: 'omit' });
    if (!resp.ok) return null;
    const wrapped = await parseVastXmlClient(await resp.text(), depth + 1);
    if (!wrapped) return null;
    return {
      ...wrapped,
      impressions: [...allTextOf('Impression'), ...wrapped.impressions],
    };
  }

  const mediaEls = doc.getElementsByTagName('MediaFile');
  const candidates: Array<{ url: string; type: string; delivery: string; width: number }> = [];
  for (let i = 0; i < mediaEls.length; i++) {
    const el = mediaEls[i];
    const url = el.textContent?.trim() || '';
    if (!isSafeHttpUrl(url)) continue;
    candidates.push({
      url,
      type: (el.getAttribute('type') || '').toLowerCase(),
      delivery: (el.getAttribute('delivery') || '').toLowerCase(),
      width: Number(el.getAttribute('width') || 0),
    });
  }
  if (candidates.length === 0) return null;

  // Prefer progressive H.264 MP4 around 480–720p for fast mobile playback
  const mp4Progressive = candidates.filter(
    (c) => c.type.includes('mp4') && c.delivery === 'progressive',
  );
  const chosen =
    mp4Progressive.find((c) => c.width >= 480 && c.width <= 960) ||
    mp4Progressive[0] ||
    candidates.find((c) => c.type.includes('mp4')) ||
    candidates.find((c) => c.type.includes('webm')) ||
    candidates[0];

  const durationSeconds = Math.max(
    8,
    Math.min(90, parseTimecodeSeconds(textOf('Duration')) || 20),
  );

  const linearEl = doc.getElementsByTagName('Linear')[0];
  const parsedSkip = parseTimecodeSeconds(linearEl?.getAttribute('skipoffset'), durationSeconds);
  const skipOffsetSeconds =
    parsedSkip !== null && parsedSkip >= 0
      ? Math.min(parsedSkip, durationSeconds)
      : Math.min(5, durationSeconds);

  const trackingEls = doc.getElementsByTagName('Tracking');
  const startTracking: string[] = [];
  const completeTracking: string[] = [];
  for (let i = 0; i < trackingEls.length; i++) {
    const el = trackingEls[i];
    const ev = (el.getAttribute('event') || '').toLowerCase();
    const u = el.textContent?.trim() || '';
    if (!isSafeHttpUrl(u)) continue;
    if (ev === 'start') startTracking.push(u);
    else if (ev === 'complete') completeTracking.push(u);
  }

  const clickThrough = textOf('ClickThrough');
  return {
    videoUrl: chosen.url,
    clickThroughUrl: isSafeHttpUrl(clickThrough) ? clickThrough : '',
    durationSeconds,
    skipOffsetSeconds,
    title: textOf('AdTitle'),
    impressions: allTextOf('Impression'),
    startTracking,
    completeTracking,
  };
}

async function fetchJsonWithTimeout(url: string, timeoutMs = 6500): Promise<any | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const resp = await fetch(url, { signal: ctrl.signal });
    if (!resp.ok) return null;
    return await resp.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function resolveVastVideoAd(
  vastUrl: string,
  frameOrigin: string = DEFAULT_AD_FRAME_ORIGIN,
): Promise<ResolvedVastVideoAd | null> {
  const cleanUrl = String(vastUrl || '').trim();
  if (!isSafeHttpUrl(cleanUrl)) return null;

  const encoded = encodeURIComponent(cleanUrl);
  const cleanOrigin = String(frameOrigin || DEFAULT_AD_FRAME_ORIGIN).trim().replace(/\/+$/, '');

  // 1) Try same-origin API route first (Express / deployed Worker)
  const localJson = await fetchJsonWithTimeout(`/api/ads/resolve-vast?url=${encoded}`, 5500);
  if (localJson?.success && localJson.data?.videoUrl) {
    const parsed = sanitizeResolvedPayload(localJson.data);
    if (parsed) return parsed;
  }

  // 2) Try Cloudflare Worker resolver (essential on Android APK where origin is https://localhost)
  if (isSafeHttpUrl(cleanOrigin)) {
    const workerJson = await fetchJsonWithTimeout(
      `${cleanOrigin}/api/ads/resolve-vast?url=${encoded}`,
      6500,
    );
    if (workerJson?.success && workerJson.data?.videoUrl) {
      const parsed = sanitizeResolvedPayload(workerJson.data);
      if (parsed) return parsed;
    }
  }

  // 3) Direct CORS fallback (HilltopAds reflects Access-Control-Allow-Origin cleanly)
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 7000);
  try {
    const resp = await fetch(cleanUrl, {
      signal: ctrl.signal,
      headers: { Accept: 'application/xml, text/xml, */*' },
    });
    if (!resp.ok) return null;
    const xml = await resp.text();
    return await parseVastXmlClient(xml, 0);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export function fireVastBeacons(urls: string[] | undefined): void {
  if (!Array.isArray(urls) || urls.length === 0) return;
  urls.slice(0, 5).forEach((u) => {
    if (!isSafeHttpUrl(u)) return;
    try {
      fetch(u, { mode: 'no-cors', keepalive: true }).catch(() => {});
    } catch {}
  });
}

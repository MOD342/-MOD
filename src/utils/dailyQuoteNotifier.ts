import { Capacitor } from '@capacitor/core';
import { dispatchNativeSystemNotification } from './systemPermissions';
import { getNotificationPreferences } from './appPreferences';
import {
  LEGENDARY_ANIME_QUOTES,
  QUOTE_CATEGORIES,
  type LegendaryAnimeQuote,
  type QuoteCategory,
} from '../data/animeQuotesBank';
import {
  DYNAMIC_QUOTES_FIRESTORE_COLLECTION,
  DYNAMIC_QUOTES_FIRESTORE_DOC,
  mergeAndDedupeQuotes,
  type DynamicQuotesBank,
} from './quotesBankHelper';

export { LEGENDARY_ANIME_QUOTES, QUOTE_CATEGORIES };
export type { LegendaryAnimeQuote, QuoteCategory };

const DAILY_QUOTE_NOTIFIED_KEY = 'otaku_daily_quote_notified_day';
const DAILY_QUOTE_SCHEDULED_TOMORROW_KEY = 'otaku_daily_quote_scheduled_day';
const FAVORITE_QUOTES_KEY = 'otaku_favorite_quotes_v1';
const DYNAMIC_QUOTES_CACHE_KEY = 'otaku_dynamic_quotes_v1';
const DYNAMIC_QUOTES_TTL_MS = 24 * 60 * 60 * 1000;
export const QUOTES_UPDATED_EVENT = 'otaku:quotes-updated';

export function getLocalDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function hashDateString(seed: string): number {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash >>> 0);
}

export function readCachedDynamicQuotes(): { fetchedAt: number; quotes: LegendaryAnimeQuote[]; bankMeta?: Partial<DynamicQuotesBank> } {
  try {
    if (typeof localStorage === 'undefined') return { fetchedAt: 0, quotes: [] };
    const raw = localStorage.getItem(DYNAMIC_QUOTES_CACHE_KEY);
    if (!raw) return { fetchedAt: 0, quotes: [] };
    const parsed = JSON.parse(raw);
    return {
      fetchedAt: Number(parsed?.fetchedAt || 0),
      quotes: Array.isArray(parsed?.quotes) ? parsed.quotes : [],
      bankMeta: parsed?.bankMeta,
    };
  } catch {
    return { fetchedAt: 0, quotes: [] };
  }
}

export function writeCachedDynamicQuotes(quotes: LegendaryAnimeQuote[], bankMeta?: Partial<DynamicQuotesBank>): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(
      DYNAMIC_QUOTES_CACHE_KEY,
      JSON.stringify({ fetchedAt: Date.now(), quotes, bankMeta }),
    );
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(QUOTES_UPDATED_EVENT));
    }
  } catch {}
}

export function getMergedQuotes(): LegendaryAnimeQuote[] {
  const cached = readCachedDynamicQuotes();
  if (cached.quotes.length === 0) return LEGENDARY_ANIME_QUOTES;
  return mergeAndDedupeQuotes(LEGENDARY_ANIME_QUOTES, cached.quotes);
}

/**
 * Syncs newly generated quarterly quotes from Cloudflare Worker (/api/quotes/bank),
 * falling back to the single Firestore document dailyQuotesBank/latest (1 read total!).
 */
export async function syncDynamicQuotesBank(force = false): Promise<LegendaryAnimeQuote[]> {
  if (typeof window === 'undefined') return LEGENDARY_ANIME_QUOTES;
  const cached = readCachedDynamicQuotes();
  if (!force && cached.fetchedAt > 0 && Date.now() - cached.fetchedAt < DYNAMIC_QUOTES_TTL_MS) {
    return getMergedQuotes();
  }

  try {
    const res = await fetch('/api/quotes/bank');
    if (res.ok) {
      const json = await res.json();
      if (json?.success && Array.isArray(json.quotes) && json.quotes.length > 0) {
        writeCachedDynamicQuotes(json.quotes, {
          version: json.version,
          lastGeneratedAt: json.lastGeneratedAt,
          nextGenerationAt: json.nextGenerationAt,
          totalAddedLastRun: json.totalAddedLastRun,
        });
        return mergeAndDedupeQuotes(LEGENDARY_ANIME_QUOTES, json.quotes);
      }
    }
  } catch {}

  try {
    const [{ db }, { doc, getDoc }] = await Promise.all([
      import('../firebase'),
      import('firebase/firestore'),
    ]);
    const snap = await getDoc(doc(db, DYNAMIC_QUOTES_FIRESTORE_COLLECTION, DYNAMIC_QUOTES_FIRESTORE_DOC));
    if (snap.exists()) {
      const data = snap.data() as any;
      if (Array.isArray(data?.quotes) && data.quotes.length > 0) {
        writeCachedDynamicQuotes(data.quotes, {
          version: data.version,
          lastGeneratedAt: data.lastGeneratedAt,
          nextGenerationAt: data.nextGenerationAt,
          totalAddedLastRun: data.totalAddedLastRun,
        });
        return mergeAndDedupeQuotes(LEGENDARY_ANIME_QUOTES, data.quotes);
      }
    }
  } catch {}

  return getMergedQuotes();
}

export function getDailyQuoteIndex(date: Date = new Date()): number {
  const pool = getMergedQuotes();
  const dayKey = getLocalDateKey(date);
  return hashDateString(`otaku_quote:${dayKey}`) % pool.length;
}

export function getDailyQuote(date: Date = new Date()): LegendaryAnimeQuote {
  const pool = getMergedQuotes();
  return pool[getDailyQuoteIndex(date)];
}

export function getFavoriteQuoteIds(): string[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(FAVORITE_QUOTES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id) => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

export function toggleFavoriteQuoteId(quoteId: string): string[] {
  const current = new Set(getFavoriteQuoteIds());
  if (current.has(quoteId)) current.delete(quoteId);
  else current.add(quoteId);
  const next = Array.from(current).slice(0, 200);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(FAVORITE_QUOTES_KEY, JSON.stringify(next));
    }
  } catch {}
  return next;
}

/**
 * يرسل إشعار اقتباس اليوم مرة واحدة فقط يومياً عند توفر إذن الإشعارات،
 * ويجدول اقتباس الغد تلقائياً على تطبيق Android APK الساعة 9 صباحاً.
 */
export async function maybeTriggerDailyQuoteNotification(): Promise<void> {
  if (typeof window === 'undefined') return;

  try {
    const prefs = getNotificationPreferences();
    if (!prefs.systemEnabled) return;

    const today = new Date();
    const todayKey = getLocalDateKey(today);
    const isNative = Capacitor.isNativePlatform();

    const lastNotifiedDay = localStorage.getItem(DAILY_QUOTE_NOTIFIED_KEY);
    if (lastNotifiedDay !== todayKey) {
      const canNotifyWeb =
        !isNative && typeof Notification !== 'undefined' && Notification.permission === 'granted';
      if (isNative || canNotifyWeb) {
        const quote = getDailyQuote(today);
        const sent = await dispatchNativeSystemNotification({
          id: 940001,
          tag: `daily-quote-${todayKey}`,
          title: `اقتباس اليوم • ${quote.characterAr}`,
          body: `"${quote.quoteAr}" — ${quote.animeTitle}`,
          channel: 'system',
          extra: {
            linkTo: quote.mediaType === 'manga' ? `/manga/${quote.animeId}` : `/anime/${quote.animeId}`,
            type: 'daily_quote',
          },
        });
        if (sent) {
          localStorage.setItem(DAILY_QUOTE_NOTIFIED_KEY, todayKey);
        }
      }
    }

    if (isNative) {
      const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1, 9, 0, 0, 0);
      const tomorrowKey = getLocalDateKey(tomorrow);
      if (localStorage.getItem(DAILY_QUOTE_SCHEDULED_TOMORROW_KEY) !== tomorrowKey) {
        const nextQuote = getDailyQuote(tomorrow);
        const scheduled = await dispatchNativeSystemNotification({
          id: 940002,
          tag: `daily-quote-${tomorrowKey}`,
          title: `اقتباس اليوم • ${nextQuote.characterAr}`,
          body: `"${nextQuote.quoteAr}" — ${nextQuote.animeTitle}`,
          channel: 'system',
          scheduleAt: tomorrow,
          extra: {
            linkTo: nextQuote.mediaType === 'manga' ? `/manga/${nextQuote.animeId}` : `/anime/${nextQuote.animeId}`,
            type: 'daily_quote',
          },
        });
        if (scheduled) {
          localStorage.setItem(DAILY_QUOTE_SCHEDULED_TOMORROW_KEY, tomorrowKey);
        }
      }
    }
  } catch {
    // Non-critical daily notification helper — never disrupt UI
  }
}

import {
  LEGENDARY_ANIME_QUOTES,
  type LegendaryAnimeQuote,
  type QuoteCategory,
} from '../data/animeQuotesBank';

export const QUOTES_ROTATION_INTERVAL_MS = 90 * 24 * 60 * 60 * 1000; // 90 days (3 months)
export const QUOTES_BATCH_SIZE = 50;
export const MAX_DYNAMIC_QUOTES = 500;
export const DYNAMIC_QUOTES_KV_KEY = 'daily_quotes_bank:v1';
export const DYNAMIC_QUOTES_FIRESTORE_COLLECTION = 'dailyQuotesBank';
export const DYNAMIC_QUOTES_FIRESTORE_DOC = 'latest';

const VALID_QUOTE_CATEGORIES = new Set<QuoteCategory>([
  'حكمة',
  'حماس',
  'فلسفة',
  'تحدي',
  'صداقة',
  'مأساة',
  'ظلام',
  'حب',
]);

const DEFAULT_ACCENT_BY_CATEGORY: Record<QuoteCategory, string> = {
  حكمة: '#fbbf24',
  حماس: '#f97316',
  فلسفة: '#38bdf8',
  تحدي: '#f43f5e',
  صداقة: '#34d399',
  مأساة: '#a78bfa',
  ظلام: '#ef4444',
  حب: '#fb7185',
};

export interface DynamicQuotesBank {
  version: number;
  lastGeneratedAt: number;
  nextGenerationAt: number;
  totalAddedLastRun: number;
  quotes: LegendaryAnimeQuote[];
}

export function normalizeQuoteFingerprint(text: string): string {
  return String(text || '')
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '') // strip Arabic diacritics
    .replace(/[^\p{L}\p{N}]+/gu, '')
    .trim();
}

export function sanitizeDynamicQuote(raw: any, idSeed: string): LegendaryAnimeQuote | null {
  if (!raw || typeof raw !== 'object') return null;
  const quoteAr = String(raw.quoteAr || raw.quote || '').trim().slice(0, 360);
  const characterAr = String(raw.characterAr || raw.character || '').trim().slice(0, 80);
  const animeTitle = String(raw.animeTitle || raw.workTitle || raw.anime || '').trim().slice(0, 120);
  if (quoteAr.length < 18 || characterAr.length < 2 || animeTitle.length < 2) return null;

  const rawCat = String(raw.category || 'حكمة').trim() as QuoteCategory;
  const category: QuoteCategory = VALID_QUOTE_CATEGORIES.has(rawCat) ? rawCat : 'حكمة';
  const mediaType: 'anime' | 'manga' =
    String(raw.mediaType || '').toLowerCase() === 'manga' ? 'manga' : 'anime';
  const momentAr = String(raw.momentAr || raw.context || '').trim().slice(0, 180) || undefined;
  const quoteSub = String(raw.quoteSub || '').trim().slice(0, 180) || undefined;
  const rawAnimeId = String(raw.animeId || '').replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 48);

  return {
    id: `dyn_${idSeed}`,
    quoteAr,
    ...(quoteSub ? { quoteSub } : {}),
    characterAr,
    animeTitle,
    animeId: rawAnimeId || '1',
    mediaType,
    category,
    momentAr: momentAr || `من أحداث ${animeTitle}`,
    accentColor: DEFAULT_ACCENT_BY_CATEGORY[category],
  };
}

export function mergeAndDedupeQuotes(
  baseQuotes: LegendaryAnimeQuote[],
  dynamicQuotes: LegendaryAnimeQuote[],
): LegendaryAnimeQuote[] {
  const seenText = new Set<string>();
  const seenIds = new Set<string>();
  const result: LegendaryAnimeQuote[] = [];

  for (const q of [...baseQuotes, ...dynamicQuotes]) {
    if (!q || !q.quoteAr) continue;
    const fp = normalizeQuoteFingerprint(q.quoteAr);
    if (!fp || fp.length < 4) continue;
    if (seenText.has(fp) || seenIds.has(q.id)) continue;
    seenText.add(fp);
    seenIds.add(q.id);
    result.push(q);
  }
  return result;
}

export function appendUniqueDynamicQuotes(
  existingDynamic: LegendaryAnimeQuote[],
  incomingRaw: any[],
): { merged: LegendaryAnimeQuote[]; addedCount: number } {
  const seenText = new Set<string>();
  const seenIds = new Set<string>();

  for (const q of LEGENDARY_ANIME_QUOTES) {
    seenText.add(normalizeQuoteFingerprint(q.quoteAr));
    seenIds.add(q.id);
  }

  const kept: LegendaryAnimeQuote[] = [];
  for (const q of existingDynamic) {
    const fp = normalizeQuoteFingerprint(q.quoteAr);
    if (!fp || seenText.has(fp) || seenIds.has(q.id)) continue;
    seenText.add(fp);
    seenIds.add(q.id);
    kept.push(q);
  }

  let addedCount = 0;
  const stamp = Date.now().toString(36);
  for (let i = 0; i < incomingRaw.length; i++) {
    const clean = sanitizeDynamicQuote(incomingRaw[i], `${stamp}_${i}`);
    if (!clean) continue;
    const fp = normalizeQuoteFingerprint(clean.quoteAr);
    if (seenText.has(fp) || seenIds.has(clean.id)) continue;
    seenText.add(fp);
    seenIds.add(clean.id);
    kept.push(clean);
    addedCount += 1;
  }

  // Keep the newest MAX_DYNAMIC_QUOTES items so storage remains compact & fast
  const capped = kept.length > MAX_DYNAMIC_QUOTES ? kept.slice(kept.length - MAX_DYNAMIC_QUOTES) : kept;
  return { merged: capped, addedCount };
}

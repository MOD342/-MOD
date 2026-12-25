const CONFUSABLE_LATIN_MAP: Record<string, string> = {
  '\u0430': 'a', // а
  '\u0410': 'A', // А
  '\u0435': 'e', // е
  '\u0415': 'E', // Е
  '\u0451': 'e', // ё
  '\u0401': 'E', // Ё
  '\u043E': 'o', // о
  '\u041E': 'O', // О
  '\u0440': 'p', // р
  '\u0420': 'P', // Р
  '\u0441': 'c', // с
  '\u0421': 'C', // С
  '\u0443': 'y', // у
  '\u0423': 'Y', // У
  '\u0445': 'x', // х
  '\u0425': 'X', // Х
  '\u0456': 'i', // і
  '\u0406': 'I', // І
  '\u0458': 'j', // ј
  '\u0408': 'J', // Ј
  '\u043A': 'k', // к
  '\u041A': 'K', // К
  '\u043C': 'm', // м
  '\u041C': 'M', // М
  '\u0422': 'T', // Т
  '\u0412': 'B', // В
  '\u041D': 'H', // Н
  '\u03B1': 'a', // α
  '\u03BF': 'o', // ο
  '\u039F': 'O', // Ο
  '\u0391': 'A', // Α
  '\u0395': 'E', // Ε
};

export function normalizeConfusableLatin(raw: string | null | undefined): string {
  if (!raw) return '';
  return String(raw).replace(/[\u0391-\u0458]/g, (ch) => CONFUSABLE_LATIN_MAP[ch] || ch);
}

const GARBAGE_BADGE_TITLE_RE =
  /^(?:tv|ova|ona|ola|movie|film|special|series|anime|manga|manhwa|manhua|webtoon|novel|light[_\s-]?novel|one[_\s-]?shot|doujinshi|hd|fhd|uhd|4k|1080p|720p|480p|sub|dub|raw|end|new|unknown|n\/a|none|untitled|مكتمل[ة]?|يعرض\s*حالياً|يعرض\s*حاليا|يعرض|مستمر[ة]?|منتهي[ة]?|قادم|قريباً|قريبا)?(?:\s*[·•:\-\/|★☆×x]*\s*\d+(?:\.\d+)?%?)*$/i;

const LEADING_BADGE_PREFIX_RE =
  /^(?:tv|ova|ona|ola|movie|film|special)\s*(?:[·•:\-\/|★☆]*\s*\d+(?:\.\d+)?%?\s+)+/i;

const TRAILING_BADGE_SUFFIX_RE =
  /(?:\s+(?:tv|ova|ona|ola))?\s*[·•:\-\/|★☆]+\s*\d+(?:\.\d+)?%?$/i;

/**
 * يتحقق مما إذا كان النص مجرد شارة صيغة/تقييم عشوائية مثل "TV 7.57" أو "ONA 8.12" أو "مكتمل"
 */
export function isGarbageAnimeBadgeTitle(raw: string | null | undefined): boolean {
  const s = normalizeConfusableLatin(String(raw || ''))
    .replace(/[★☆•·|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!s) return true;
  if (GARBAGE_BADGE_TITLE_RE.test(s)) return true;
  // Remove standalone numbers/ratings and known format/status tokens and check remaining meaningful letters
  const stripped = s
    .replace(/\b(?:tv|ova|ona|ola|movie|film|special|hd|fhd|4k|1080p|720p|sub|dub)\b/gi, ' ')
    .replace(/(?:^|\s)(?:مكتمل[ة]?|يعرض\s*حالياً|يعرض\s*حاليا|مستمر[ة]?|منتهي[ة]?|قادم|قريباً|قريبا)(?=\s|$)/gi, ' ')
    .replace(/\b\d+(?:\.\d+)?%?\b/g, ' ')
    .replace(/[^\p{L}]/gu, '');
  return stripped.length < 2;
}

/**
 * دالة تنظيف أسماء الأنمي لضمان ظهور اسم الأنمي الصافي فقط
 * إزالة أي نصوص عربية زائدة (مثل: انمي، الحلقة، الموسم، والأخيرة، مترجم، أون لاين، مكتمل)
 * واستخراج اسم الأنمي الصافي بدون تشويه
 */
export function cleanAnimeTitle(rawTitle: string | null | undefined): string {
  if (!rawTitle) return 'Anime';
  let text = normalizeConfusableLatin(String(rawTitle).trim());

  // تحويل علامات الاقتباس والشرطات الخاصة إلى صيغتها القياسية
  text = text
    .replace(/[’‘`´]/g, "'")
    .replace(/[–—]/g, '-')
    .replace(/["“”]/g, '')
    .replace(LEADING_BADGE_PREFIX_RE, '')
    .replace(TRAILING_BADGE_SUFFIX_RE, '')
    .trim();

  if (isGarbageAnimeBadgeTitle(text)) return 'Anime';

  // 1. إذا كان الاسم يحتوي على قوسين بداخلهما اسم إنجليزي فعلي مثل: "سولو ليفلينغ (Solo Leveling)"
  // مع استبعاد وسوم الصيغة أو الموسم مثل (TV) أو (Season 2) أو (Dub)
  const bracketMatches = Array.from(text.matchAll(/\(([^)]*[a-zA-Z]{2,}[^)]*)\)/g));
  for (const m of bracketMatches) {
    const candidate = (m[1] || '').trim();
    if (
      candidate.length >= 2 &&
      !isGarbageAnimeBadgeTitle(candidate) &&
      !/^(?:tv|ova|ona|special|movie|film|sub|dub|uncensored|hd|fhd|4k|part\s*\d+|season\s*\d+|cour\s*\d+|\d+(?:st|nd|rd|th)\s*season)$/i.test(
        candidate,
      )
    ) {
      const outside = text.replace(m[0], '').trim();
      const outsideHasArabic = /[\u0600-\u06FF]/.test(outside);
      if (outsideHasArabic || outside.length < 3) {
        return candidate;
      }
    }
  }

  // 2. إزالة الكلمات الزائدة والتوصيفات العربية الملحقة من مواقع المشاهدة
  const noisePatterns = [
    /\b(انمي|أنمي)\b/gi,
    /\bالموسم\s*\d+\b/gi,
    /\bالموسم\s*(الأول|الثاني|الثالث|الرابع|الخامس|الأخير|الاول)\b/gi,
    /\b(والأخيرة|والاخيرة|الأخيرة|الاخيرة|النهائية)\b/gi,
    /\bحلقة\s*خاصة\b/gi,
    /\b(خاصة|أوفا|اوفا|فلم|فيلم)\b/gi,
    /\bالحلقة\s*\d+\b/gi,
    /\bحلقة\s*\d+\b/gi,
    /\b\d+\s*الحلقة\b/gi,
    /\bمترجم[ة]?\b/gi,
    /\b(أون\s*لاين|اون\s*لاين)\b/gi,
    /\bكامل[ة]?\b/gi,
    /\bمدبلج[ة]?\b/gi,
    /(?:^|\s)(?:مكتمل[ة]?|يعرض\s*حالياً|يعرض\s*حاليا|مستمر[ة]?|منتهي[ة]?)(?=\s|$)/gi,
    /\bالجزء\s*\d+\b/gi,
    /\b(HD|FHD|4K|1080p|720p)\b/gi,
  ];

  for (const pattern of noisePatterns) {
    text = text.replace(pattern, ' ');
  }

  text = text
    .replace(LEADING_BADGE_PREFIX_RE, '')
    .replace(TRAILING_BADGE_SUFFIX_RE, '')
    .trim();

  // 3. إذا كان النص يحتوي على جزء إنجليزي/لاتيني، نستخرجه حصراً للتخلص من النص العربي المصاحب
  const englishMatch = text.match(/[A-Za-z\u00C0-\u024F0-9][A-Za-z\u00C0-\u024F0-9\s\:\'\-\,\.\!\?\&]*[A-Za-z\u00C0-\u024F0-9]/);
  if (englishMatch && englishMatch[0]) {
    const cleanEng = englishMatch[0].replace(/\s+/g, ' ').trim();
    if (cleanEng.length >= 2 && !isGarbageAnimeBadgeTitle(cleanEng)) {
      return cleanEng;
    }
  }

  // 4. إزالة الأقواس والرموز غير المرغوبة
  text = text.replace(/[\(\)\[\]\{\}\:\-\_\|\/\\]+/g, ' ');
  text = text.replace(/\s+/g, ' ').trim();

  if (!text || isGarbageAnimeBadgeTitle(text)) return 'Anime';
  return text;
}

/**
 * توحيد اسم العمل عبر كل شاشات التطبيق (البطاقات، التفاصيل، القوائم، التنزيلات، والمشاهدة)
 * بحيث يظهر اسم موحد وثابت بدون تكرار أو اختلاف مسميات بين شاشة وأخرى.
 */
export function getUnifiedWorkTitle(
  work:
    | {
        recentMatchedTitle?: string | null;
        title?: string | null;
        englishTitle?: string | null;
        romajiTitle?: string | null;
        name?: string | null;
        titleAr?: string | null;
        mediaType?: string | null;
        countryOfOrigin?: string | null;
        originCountry?: string | null;
      }
    | string
    | null
    | undefined,
  fallback = 'Anime',
): string {
  if (!work) return fallback;
  if (typeof work === 'string') {
    const cleaned = cleanAnimeTitle(work);
    if (cleaned && cleaned !== 'Anime' && !isGarbageAnimeBadgeTitle(cleaned)) return cleaned;
    const raw = work.trim();
    return raw && !isGarbageAnimeBadgeTitle(raw) ? raw : fallback;
  }
  const originCode = String(work.countryOfOrigin || work.originCountry || '').toUpperCase();
  const preferEnglish =
    work.mediaType === 'manga' && (originCode === 'KR' || originCode === 'CN');
  const candidates = preferEnglish
    ? [
        work.englishTitle,
        work.title,
        work.romajiTitle,
        work.name,
        work.recentMatchedTitle,
        work.titleAr,
      ]
    : [
        work.romajiTitle,
        work.title,
        work.englishTitle,
        work.name,
        work.recentMatchedTitle,
        work.titleAr,
      ];
  for (const raw of candidates) {
    if (!raw || !String(raw).trim() || isGarbageAnimeBadgeTitle(String(raw))) continue;
    const cleaned = cleanAnimeTitle(String(raw));
    if (cleaned && cleaned !== 'Anime' && !isGarbageAnimeBadgeTitle(cleaned)) return cleaned;
  }
  for (const raw of candidates) {
    const s = raw ? String(raw).trim() : '';
    if (s && !isGarbageAnimeBadgeTitle(s)) return s;
  }
  return fallback;
}

const NON_ANIME_RECENT_TITLE_RE =
  /(?:^|[\s\-_:./])(li\s*xiong\s*mao|xiong\s*mao|donghua|wanmei\s*shijie|doupo\s*cangqiong|tunshi\s*xingkong|douluo\s*dalu|xi\s*xing\s*ji|mu\s*shen\s*ji|zhe\s*tian|fanren\s*xiuxian|wu\s*dong\s*qian\s*kun|yuan\s*zun|jian\s*lai|xian\s*ni|shrouding\s*the\s*heavens|battle\s*through\s*the\s*heavens|soul\s*land|perfect\s*world|swallowed\s*star|renegade\s*immortal|martial\s*universe|btth|apotheosis|music\s*video|official\s*mv|teaser\s*pv|trailer)(?:$|[\s\-_:./])|دونغهوا|دونغوا|كرتون\s*صيني/i;

const NON_ANIME_FORMATS = new Set(['MUSIC', 'PV', 'CM']);

/**
 * Checks whether a scraped recent-episode title/slug represents non-Japanese donghua
 * (such as "Li Xiongmao"), music videos, or promotional clips rather than anime.
 */
export function isNonAnimeRecentTitle(rawTitle?: string | null, slug?: string | null): boolean {
  const combined = `${String(rawTitle || '').trim()} ${String(slug || '').replace(/[-_]+/g, ' ').trim()}`.trim();
  if (!combined) return false;
  if (NON_ANIME_RECENT_TITLE_RE.test(combined)) return true;
  // Filter standalone Hangul or pure CJK Chinese-script titles leaked from scrapers
  if (/[\uAC00-\uD7AF]/.test(combined)) return true;
  return false;
}

/**
 * Checks whether an enriched AniList/MAL anime record should be excluded from
 * the anime recent-episodes feed (non-JP origin such as CN donghua, or MUSIC/PV/CM formats).
 */
export function isNonAnimeMediaMatch(meta?: {
  countryOfOrigin?: string | null;
  format?: string | null;
  type?: string | null;
  title?: string | null;
  slug?: string | null;
} | null): boolean {
  if (!meta) return false;
  const origin = String(meta.countryOfOrigin || '').trim().toUpperCase();
  if (origin && origin !== 'JP') return true;
  const fmt = String(meta.format || meta.type || '').trim().toUpperCase();
  if (fmt && NON_ANIME_FORMATS.has(fmt)) return true;
  if (isNonAnimeRecentTitle(meta.title, meta.slug)) return true;
  return false;
}

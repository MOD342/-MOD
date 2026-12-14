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

/**
 * دالة تنظيف أسماء الأنمي لضمان ظهور اسم الأنمي الصافي فقط
 * إزالة أي نصوص عربية زائدة (مثل: انمي، الحلقة، الموسم، والأخيرة، مترجم، أون لاين)
 * واستخراج اسم الأنمي الصافي بدون تشويه
 */
export function cleanAnimeTitle(rawTitle: string | null | undefined): string {
  if (!rawTitle) return 'Anime';
  let text = normalizeConfusableLatin(String(rawTitle).trim());

  // تحويل علامات الاقتباس والشرطات الخاصة إلى صيغتها القياسية
  text = text
    .replace(/[’‘`´]/g, "'")
    .replace(/[–—]/g, '-')
    .replace(/["“”]/g, '');

  // 1. إذا كان الاسم يحتوي على قوسين بداخلهما اسم إنجليزي فعلي مثل: "سولو ليفلينغ (Solo Leveling)"
  // مع استبعاد وسوم الصيغة أو الموسم مثل (TV) أو (Season 2) أو (Dub)
  const bracketMatches = Array.from(text.matchAll(/\(([^)]*[a-zA-Z]{2,}[^)]*)\)/g));
  for (const m of bracketMatches) {
    const candidate = (m[1] || '').trim();
    if (
      candidate.length >= 2 &&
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
    /\bالجزء\s*\d+\b/gi,
    /\b(HD|FHD|4K|1080p|720p)\b/gi,
  ];

  for (const pattern of noisePatterns) {
    text = text.replace(pattern, ' ');
  }

  // 3. إذا كان النص يحتوي على جزء إنجليزي/لاتيني، نستخرجه حصراً للتخلص من النص العربي المصاحب
  // مثل: "ون بيس One Piece" => "One Piece"
  // "المحقق كونان Detective Conan" => "Detective Conan"
  // "Mushoku Tensei: Isekai Ittara Honki Dasu" => "Mushoku Tensei: Isekai Ittara Honki Dasu"
  const englishMatch = text.match(/[A-Za-z\u00C0-\u024F0-9][A-Za-z\u00C0-\u024F0-9\s\:\'\-\,\.\!\?\&]*[A-Za-z\u00C0-\u024F0-9]/);
  if (englishMatch && englishMatch[0]) {
    const cleanEng = englishMatch[0].trim();
    // إذا كان المقطع الإنجليزي مكون من حرفين أو أكثر وله معنى
    if (cleanEng.length >= 2) {
      return cleanEng.replace(/\s+/g, ' ');
    }
  }

  // 4. إزالة الأقواس والرموز غير المرغوبة
  text = text.replace(/[\(\)\[\]\{\}\:\-\_\|\/\\]+/g, ' ');
  text = text.replace(/\s+/g, ' ').trim();

  return text || 'Anime';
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
      }
    | string
    | null
    | undefined,
  fallback = 'Anime',
): string {
  if (!work) return fallback;
  if (typeof work === 'string') {
    const cleaned = cleanAnimeTitle(work);
    return cleaned && cleaned !== 'Anime' ? cleaned : work.trim() || fallback;
  }
  const recentRaw = work.recentMatchedTitle ? String(work.recentMatchedTitle).trim() : '';
  if (recentRaw) return recentRaw;
  const candidates = [
    work.englishTitle,
    work.title,
    work.romajiTitle,
    work.name,
    work.titleAr,
  ];
  for (const raw of candidates) {
    if (!raw || !String(raw).trim()) continue;
    const cleaned = cleanAnimeTitle(String(raw));
    if (cleaned && cleaned !== 'Anime') return cleaned;
  }
  for (const raw of candidates) {
    if (raw && String(raw).trim()) return String(raw).trim();
  }
  return fallback;
}


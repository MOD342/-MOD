import {
  Sparkles,
  Shield,
  Palette,
  Zap,
  Star,
  Flame,
  Crown,
  Skull,
  Swords,
  Ghost,
  Moon,
  Wind,
  Sun,
  Gem,
  Heart,
  Eye,
  Crosshair,
  Anchor,
  Search,
  Compass,
  BookOpen,
  Trophy,
} from 'lucide-react';
import { anilistAvatars, anilistBanners } from './anilistData';

export type StoreCategory =
  | 'avatar'
  | 'banner'
  | 'frame'
  | 'aura'
  | 'comment_card'
  | 'booster'
  | 'title'
  | 'badge';
export type StoreRarity = 'common' | 'good' | 'rare' | 'epic' | 'legendary' | 'cosmic';
export type ValuationGrade = 'SSS+' | 'SS' | 'S' | 'A+' | 'A' | 'B';

export interface StoreItem {
  id: string;
  name: string;
  desc: string;
  price: number;
  type: StoreCategory;
  rarity?: StoreRarity;
  img?: string;
  icon?: any;
  color?: string;
  bg?: string;
  border?: string;
  frameStyle?: string;
  frameGradient?: string;
  frameGlow?: string;
  frameDesign?: string;
  imageStyle?: string;
  auraStyle?: string;
  auraGradient?: string;
  commentCardStyle?: string;
  commentCardBadge?: string;
  commentCardKind?: 'emoji' | 'symbol' | 'art' | 'fx';
  commentCardDecor?: string;
  commentCardAccent?: string;
  commentCardDesign?: string;
  boosterKey?:
    | 'doubleXpUntil'
    | 'doubleCoinsUntil'
    | 'streakShieldCount'
    | 'antiCheatHintCount'
    | 'staminaRefill';
  boosterDurationHours?: number;
  boosterAmount?: number;
  minLevel?: number;
  avatarShape?: 'circle' | 'squircle' | 'square' | 'hexagon' | 'octagon' | 'triangle' | 'rhombus';
  // Popularity & Valuation Engine fields
  popularityIndex: number; // 65 to 99.9
  animeScore: number; // 7.2 to 9.9
  favoritesCount: number;
  valuationGrade: ValuationGrade; // SSS+, SS, S, A+, A, B
  marketDemand: 'مرتفع جداً 🔥' | 'رائج ⚡' | 'مستقر ✨' | 'نادر 💎';
  animeOrigin?: string;
  isSeasonal?: boolean;
  seasonTag?: string;
  isCustom?: boolean;
  customVisibility?: 'public' | 'exclusive_gift';
  iconName?: string;
  adTrialEligible?: boolean;
  vipOnly?: boolean;
  realPriceLabel?: string;
}

export function getAvatarShapeClass(
  shape?: 'circle' | 'squircle' | 'square' | 'hexagon' | 'octagon' | 'triangle' | 'rhombus'
) {
  if (shape === 'square') return 'rounded-xl';
  if (shape === 'squircle') return 'rounded-[26%]';
  if (shape === 'hexagon')
    return '[clip-path:polygon(50%_0%,100%_25%,100%_75%,50%_100%,0%_75%,0%_25%)]';
  if (shape === 'octagon')
    return '[clip-path:polygon(30%_0%,70%_0%,100%_30%,100%_70%,70%_100%,30%_100%,0%_70%,0%_30%)]';
  if (shape === 'triangle') return '[clip-path:polygon(50%_0%,100%_100%,0%_100%)]';
  if (shape === 'rhombus') return '[clip-path:polygon(50%_0%,100%_50%,50%_100%,0%_50%)]';
  return 'rounded-full';
}

export function cleanTitleName(name?: string | null): string {
  if (!name) return '';
  return name.replace(/^لقب\s*[:：\-]?\s*/u, '').trim();
}

export type AvatarSizePreset = 'compact' | 'normal' | 'large' | 'xlarge';

export function getAvatarSizeClass(_size?: string, context: 'profile' | 'preview' = 'profile') {
  if (context === 'preview') {
    return 'w-20 h-20 sm:w-24 sm:h-24 md:w-28 md:h-28';
  }
  return 'w-24 h-24 sm:w-28 sm:h-28 md:w-32 md:h-32';
}

export const RARITY_META: Record<
  StoreRarity,
  { label: string; color: string; bg: string; border: string; glow: string }
> = {
  common: {
    label: 'أساسي',
    color: 'text-neutral-300',
    bg: 'bg-neutral-900/90',
    border: 'border-neutral-700',
    glow: '',
  },
  good: {
    label: 'مميز',
    color: 'text-emerald-400',
    bg: 'bg-emerald-950/90',
    border: 'border-emerald-500/40',
    glow: 'shadow-[0_0_10px_rgba(16,185,129,0.15)]',
  },
  rare: {
    label: 'نادر',
    color: 'text-sky-400',
    bg: 'bg-sky-950/90',
    border: 'border-sky-500/40',
    glow: 'shadow-[0_0_12px_rgba(56,189,248,0.2)]',
  },
  epic: {
    label: 'نخبة',
    color: 'text-purple-400',
    bg: 'bg-purple-950/90',
    border: 'border-purple-500/50',
    glow: 'shadow-[0_0_15px_rgba(168,85,247,0.25)]',
  },
  legendary: {
    label: 'أسطوري',
    color: 'text-amber-400',
    bg: 'bg-amber-950/90',
    border: 'border-amber-500/50',
    glow: 'shadow-[0_0_18px_rgba(245,158,11,0.3)]',
  },
  cosmic: {
    label: 'قمة الشعبية',
    color: 'text-rose-400',
    bg: 'bg-rose-950/90',
    border: 'border-rose-500/60',
    glow: 'shadow-[0_0_24px_rgba(244,63,94,0.4)]',
  },
};

export const GRADE_META: Record<
  ValuationGrade,
  { badgeClass: string; textClass: string; labelAr: string }
> = {
  'SSS+': {
    badgeClass:
      'bg-gradient-to-r from-rose-600 via-amber-500 to-purple-600 text-white border-amber-300/60 shadow-[0_0_12px_rgba(244,63,94,0.5)]',
    textClass: 'text-rose-400',
    labelAr: 'أيقونة SSS+',
  },
  SS: {
    badgeClass:
      'bg-gradient-to-r from-amber-500 to-yellow-400 text-black border-yellow-200/60 shadow-[0_0_10px_rgba(245,158,11,0.4)]',
    textClass: 'text-amber-400',
    labelAr: 'شعبية فائقة SS',
  },
  S: {
    badgeClass: 'bg-purple-600/90 text-white border-purple-400/50',
    textClass: 'text-purple-400',
    labelAr: 'شعبية عالية S',
  },
  'A+': {
    badgeClass: 'bg-sky-600/90 text-white border-sky-400/50',
    textClass: 'text-sky-400',
    labelAr: 'شعبية جيدة A+',
  },
  A: {
    badgeClass: 'bg-emerald-600/90 text-white border-emerald-400/50',
    textClass: 'text-emerald-400',
    labelAr: 'متوسط A',
  },
  B: {
    badgeClass: 'bg-neutral-800 text-neutral-300 border-neutral-700',
    textClass: 'text-neutral-400',
    labelAr: 'أساسي B',
  },
};

// ============================================================================
// REAL-WORLD ANIME & CHARACTER POPULARITY VALUATION ENGINE
// Guarantees:
// 1. Iconic characters & flagship anime (Levi, Gojo, Luffy, Eren, Naruto, Goku,
//    Tanjiro, Killua, Jin-Woo, Itachi, Light, L, etc.) NEVER sit in low-price tiers.
// 2. Lesser-known / niche characters & generic shapes NEVER carry inflated high prices.
// ============================================================================

const TIER_5_ICONS = [
  'levi',
  'satoru gojou',
  'gojo',
  'sukuna',
  'luffy',
  'zoro roronoa',
  'zoro',
  'shanks',
  'eren yeager',
  'mikasa ackerman',
  'shingeki no kyojin',
  'attack on titan',
  'one piece',
  'gear 5',
  'nika',
  'naruto uzumaki',
  'naruto: shippuuden',
  'naruto shippuden',
  'naruto',
  'sasuke uchiha',
  'itachi uchiha',
  'kakashi hatake',
  'minato namikaze',
  'madara',
  'uchiha',
  'akatsuki',
  'dragon ball',
  'gokuu son',
  'goku',
  'vegeta',
  'ultra instinct',
  'saiyan',
  'kimetsu no yaiba',
  'demon slayer',
  'tanjirou kamado',
  'nezuko kamado',
  'kyoujurou rengoku',
  'giyuu tomioka',
  'jujutsu kaisen',
  'yuuji itadori',
  'megumi fushiguro',
  'killua zoldyck',
  'gon freecss',
  'hisoka morow',
  'hunter×hunter',
  'hunter x hunter',
  'death note',
  'l lawliet',
  'light yagami',
  'solo leveling',
  'ore dake level up',
  'jin-u seong',
  'shadow monarch',
  'chainsaw man',
  'makima',
  'denji',
  'عرش الأوتاكو',
  'القمة المطلقة',
];

const TIER_4_MAINSTREAM = [
  'fullmetal alchemist',
  'hagane no renkinjutsushi',
  'edward elric',
  'roy mustang',
  'alphonse elric',
  'flame alchemist',
  'code geass',
  'lelouch',
  'c.c.',
  'tokyo ghoul',
  'ken kaneki',
  'touka kirishima',
  'juuzou suzuya',
  'frieren',
  'fern',
  'berserk',
  'guts',
  'griffith',
  'vinland saga',
  'thorfinn',
  'askeladd',
  'one punch man',
  'saitama',
  'genos',
  'garou',
  'tatsumaki',
  'bleach',
  'ichigo kurosaki',
  'rukia kuchiki',
  'kisuke urahara',
  'sousuke aizen',
  'yoruichi',
  'senbonzakura',
  'spy×family',
  'spy x family',
  'anya forger',
  'yor forger',
  'loid forger',
  'mob psycho',
  'shigeo kageyama',
  'arataka reigen',
  'steins;gate',
  'okabe',
  'kurisu makise',
  'boku no hero academia',
  'izuku midoriya',
  'katsuki bakugou',
  'shouto todoroki',
  'toshinori yagi',
  'himiko toga',
  'shouta aizawa',
  'eijirou kirishima',
  'haikyuu',
  'shouyou hinata',
  'tobio kageyama',
  'yuu nishinoya',
  'tooru oikawa',
  'tetsurou kuroo',
  'koutarou bokuto',
  'sword art online',
  'asuna yuuki',
  'kazuto kirigaya',
  're:zero',
  'emilia',
  'rem',
  'subaru natsuki',
  'cowboy bebop',
  'spike spiegel',
  'faye valentine',
  'jojo',
  'joutarou',
  'dio brando',
  'joseph joestar',
  'giorno giovanna',
  'jousuke higashikata',
  'jolyne kuujou',
  'gyro zeppeli',
  'johnny joestar',
  'yoshikage kira',
  'bruno bucciarati',
  'evangelion',
  'rei ayanami',
  'asuka langley',
  'shinji ikari',
  'misato katsuragi',
  'bungou stray dogs',
  'osamu dazai',
  'chuuya nakahara',
  'kaguya',
  'chika fujiwara',
  'yuu ishigami',
  'miyuki shirogane',
  'ai hayasaka',
  'blue lock',
  'meguru bachira',
  'oshi no ko',
  'kana arima',
  'dandadan',
  'momo ayase',
  'kimi no na wa',
  'koe no katachi',
  'shouko nishimiya',
  'shouya ishida',
  'sen to chihiro',
  'howl',
  'mononoke-hime',
  'tonari no totoro',
  'monster',
  'johan liebert',
  'violet evergarden',
  'bunny girl senpai',
  'mai sakurajima',
  'sakuta azusagawa',
  'youkoso jitsuryoku',
  'ayanokouji',
  'zero two',
  'darling in the franxx',
  'tensei shitara slime',
  'rimuru tempest',
  'black clover',
  'asta',
  'yami sukehiro',
  'gintama',
  'gintoki sakata',
  // Supporting cast of Tier-5 franchises (never cheap!)
  'sanji',
  'robin nico',
  'law trafalgar',
  'ace portgas',
  'nami',
  'chopper',
  'usopp',
  'mihawk',
  'gaara',
  'shikamaru nara',
  'jiraiya',
  'shinobi',
  'konoha',
  'erwin smith',
  'hange zoe',
  'armin arlert',
  'jean kirstein',
  'sasha blouse',
  'reiner braun',
  'nobara kugisaki',
  'kento nanami',
  'maki zenin',
  'suguru getou',
  'yuuta okkotsu',
  'toge inumaki',
  'touji fushiguro',
  'aoi toudou',
  'zenitsu agatsuma',
  'inosuke hashibira',
  'shinobu kochou',
  'tengen uzui',
  'mitsuri kanroji',
  'kurapika',
  'chrollo',
  'meruem',
  'leorio',
  'ryuk',
  'misa amane',
  'aki hayakawa',
  'reze',
  'power',
  'boruto',
];

const TIER_3_FAN_FAVORITES = [
  'konosuba',
  'kono subarashii',
  'megumin',
  'aqua',
  'kazuma satou',
  'noragami',
  'yato',
  'dr. stone',
  'senkuu ishigami',
  'fairy tail',
  'erza scarlet',
  'overlord',
  'fate/',
  'artoria pendragon',
  'rin tohsaka',
  'gilgamesh',
  'sakura matou',
  'kiritsugu emiya',
  'enen no shouboutai',
  'fire force',
  'benimaru shinmon',
  'soul eater',
  'death the kid',
  'akame ga kill',
  'akame',
  'esdeath',
  'gurren lagann',
  'kamina',
  'simon',
  'cyberpunk',
  'lucy',
  'yu-gi-oh',
  'mushoku tensei',
  'rudeus greyrat',
  'roxy migurdia',
  'eris boreas',
  'ansatsu kyoushitsu',
  'koro-sensei',
  'karma akabane',
  'nagisa shiota',
  'yahari ore',
  'hachiman hikigaya',
  'yukino yukinoshita',
  'yui yuigahama',
  'kusuriya no hitorigoto',
  'maomao',
  'horimiya',
  'kyouko hori',
  'izumi miyamura',
  'tokyo revengers',
  'manjirou sano',
  'ken ryuuguji',
  'chifuyu matsuno',
  '86: eighty six',
  'vladilena',
  'shinei nouzen',
  'bocchi the rock',
  'hitori gotou',
  'kakegurui',
  'yumeko jabami',
  'nanatsu no taizai',
  'ban',
  'shigatsu wa kimi no uso',
  'kaori miyazono',
  'sono bisque doll',
  'marin kitagawa',
  'angel beats',
  'no game no life',
  'mirai nikki',
  'dororo',
  'hyakkimaru',
  'made in abyss',
  'toradora',
  'taiga aisaka',
  'saiki kusuo',
  'bakemonogatari',
  'hitagi senjougahara',
  'shinobu oshino',
  'koyomi araragi',
  'eminence in shadow',
  'kage no jitsuryokusha',
  'cid kagenou',
  'mashle',
  'kaijuu 8-gou',
  'jigokuraku',
  'tower of god',
  'kami no tou',
  'god of high school',
  'kiseijuu',
  'psycho-pass',
  'yakusoku no neverland',
  'norman',
  'ray',
  'emma',
  'samurai champloo',
  'akira',
  'perfect blue',
  'clannad',
  'anohana',
  'charlotte',
  'death parade',
  'zankyou no terror',
  'durarara',
  'ao no exorcist',
  'rin okumura',
  'tate no yuusha',
  'raphtalia',
  'high school dxd',
  'rias gremory',
  'goblin slayer',
  'shouko komi',
  'komi-san',
  'hanako',
  'kuroko no basket',
  'phantom troupe',
  'gabi braun',
];

const TIER_1_NICHE_OR_STARTER = [
  'تنين بسيط',
  'تصميم أساسي',
  'طاقة المبتدئين',
  'إطار الخشب البسيط',
  'إطار الحديد المطروق',
  'إطار الكريستال الناعم',
  'إطار برونزي مصقول',
  'طوق الساكورا الربيعي',
  'هالة البداية النقية',
  'بطاقة القارئ الكلاسيكية',
  'tanya degurechaff',
  'youjo senki',
  'deishuu kaiki',
  'kurena kukumila',
  'mami nanami',
  'hina chouno',
  'rei kiriyama',
  'phosphophyllite',
  'wolfgang grimmer',
  'lain iwakura',
  'serial experiments lain',
  'nijika ijichi',
  'tsubasa hanekawa',
  'kyou souma',
  'tooru honda',
  'yui hirasawa',
  'koushi sugawara',
  'nichijou',
  'rakudai kishi',
  'masamune-kun',
  'wonder egg',
  'mahoutsukai no yome',
  'tonikaku kawaii',
  'byousoku 5 centimeter',
  'kotonoha no niwa',
  'ao haru ride',
  'orange',
  'kimi ni todoke',
  'gekkan shoujo',
  'arifureta',
  'mahouka koukou',
  'golden time',
  'tonari no kaibutsu',
];

function matchKeywords(haystack: string, list: string[]): boolean {
  return list.some((kw) => haystack.includes(kw));
}

export interface FameProfile {
  tier: 1 | 2 | 3 | 4 | 5;
  rankRatio: number; // 0.08 to 0.99
  minPrice: number;
  maxPrice: number;
  minLevel: number;
  maxLevel: number;
}

export function resolveFameProfile(
  name: string,
  animeOrigin?: string,
  aniListRankRatio?: number
): FameProfile {
  const haystack = `${name || ''} ${animeOrigin || ''}`.toLowerCase();
  const baseRank =
    typeof aniListRankRatio === 'number' ? Math.max(0.05, Math.min(0.99, aniListRankRatio)) : 0.45;

  // 1. Check Tier 5 Global Titans FIRST so no superstar is ever priced low
  if (matchKeywords(haystack, TIER_5_ICONS)) {
    const subRatio = 0.85 + baseRank * 0.14; // 0.85..0.99
    return {
      tier: 5,
      rankRatio: Number(subRatio.toFixed(3)),
      minPrice: 6000,
      maxPrice: 12000,
      minLevel: 58,
      maxLevel: 100,
    };
  }

  // 2. Check Tier 4 Mainstream Hits & Famous Supporting Cast
  if (matchKeywords(haystack, TIER_4_MAINSTREAM)) {
    const subRatio = 0.65 + baseRank * 0.19; // 0.65..0.84
    return {
      tier: 4,
      rankRatio: Number(subRatio.toFixed(3)),
      minPrice: 2800,
      maxPrice: 5800,
      minLevel: 28,
      maxLevel: 62,
    };
  }

  // 3. Check Tier 3 Well-Known Fan Favorites
  if (matchKeywords(haystack, TIER_3_FAN_FAVORITES)) {
    const subRatio = 0.45 + baseRank * 0.19; // 0.45..0.64
    return {
      tier: 3,
      rankRatio: Number(subRatio.toFixed(3)),
      minPrice: 1250,
      maxPrice: 2650,
      minLevel: 14,
      maxLevel: 34,
    };
  }

  // 4. Explicitly keep niche / starter items in Tier 1 (low price, starter level)
  if (matchKeywords(haystack, TIER_1_NICHE_OR_STARTER)) {
    const subRatio = 0.08 + baseRank * 0.17; // 0.08..0.25
    return {
      tier: 1,
      rankRatio: Number(subRatio.toFixed(3)),
      minPrice: 200,
      maxPrice: 540,
      minLevel: 5,
      maxLevel: 9,
    };
  }

  // 5. Fallback using AniList position:
  // Top-ranked remaining characters/shows sit in Tier 2; lower-ranked ones sit in Tier 1/2
  if (baseRank >= 0.45) {
    const subRatio = 0.26 + ((baseRank - 0.45) / 0.55) * 0.18; // 0.26..0.44
    return {
      tier: 2,
      rankRatio: Number(subRatio.toFixed(3)),
      minPrice: 600,
      maxPrice: 1180,
      minLevel: 8,
      maxLevel: 16,
    };
  }

  const subRatio = 0.1 + (baseRank / 0.45) * 0.15; // 0.10..0.25
  return {
    tier: 1,
    rankRatio: Number(subRatio.toFixed(3)),
    minPrice: 240,
    maxPrice: 580,
    minLevel: 5,
    maxLevel: 10,
  };
}

// Evaluates any store item based on its popularity rank, anime/character score, and favorites
export function computeItemValuation(
  rankRatio: number,
  customMeta?: {
    popularityIndex?: number;
    animeScore?: number;
    favoritesCount?: number;
    animeOrigin?: string;
    isSeasonal?: boolean;
    seasonTag?: string;
  }
): {
  popularityIndex: number;
  animeScore: number;
  favoritesCount: number;
  valuationGrade: ValuationGrade;
  marketDemand: 'مرتفع جداً 🔥' | 'رائج ⚡' | 'مستقر ✨' | 'نادر 💎';
  rarity: StoreRarity;
} {
  const clamped = Math.max(0, Math.min(1, rankRatio));
  const popularityIndex =
    customMeta?.popularityIndex ?? Number((66 + clamped * 33.6).toFixed(1));
  const animeScore = customMeta?.animeScore ?? Number((7.1 + clamped * 2.7).toFixed(1));
  const favoritesCount =
    customMeta?.favoritesCount ?? Math.round(950 + Math.pow(clamped, 2.3) * 165000);

  let valuationGrade: ValuationGrade = 'B';
  let rarity: StoreRarity = 'common';
  let marketDemand: 'مرتفع جداً 🔥' | 'رائج ⚡' | 'مستقر ✨' | 'نادر 💎' = 'مستقر ✨';

  if (clamped >= 0.85 || popularityIndex >= 94.5) {
    valuationGrade = 'SSS+';
    rarity = 'cosmic';
    marketDemand = 'مرتفع جداً 🔥';
  } else if (clamped >= 0.65 || popularityIndex >= 88.0) {
    valuationGrade = 'SS';
    rarity = 'legendary';
    marketDemand = 'مرتفع جداً 🔥';
  } else if (clamped >= 0.48 || popularityIndex >= 82.0) {
    valuationGrade = 'S';
    rarity = 'epic';
    marketDemand = 'نادر 💎';
  } else if (clamped >= 0.34 || popularityIndex >= 77.5) {
    valuationGrade = 'A+';
    rarity = 'rare';
    marketDemand = 'رائج ⚡';
  } else if (clamped >= 0.22 || popularityIndex >= 73.0) {
    valuationGrade = 'A';
    rarity = 'good';
    marketDemand = 'رائج ⚡';
  } else {
    valuationGrade = 'B';
    rarity = 'common';
    marketDemand = 'مستقر ✨';
  }

  return {
    popularityIndex,
    animeScore,
    favoritesCount,
    valuationGrade,
    marketDemand,
    rarity,
  };
}

// Convert dynamic seasonal API items into full StoreItems calibrated by true popularity & rating
export function evaluateSeasonalStoreItems(seasonalFeed: {
  seasonLabel?: string;
  banners?: any[];
  avatars?: any[];
}): StoreItem[] {
  if (!seasonalFeed) return [];
  const results: StoreItem[] = [];
  const seasonTag = seasonalFeed.seasonLabel || 'الموسم الحالي';

  // Build canonical lookup lazily from static catalog to prevent duplicate SKUs
  // where seasonal feed emits season_ban_*/season_av_* for an item already in STORE_ITEMS.
  const canonicalById = new Map<string, StoreItem>();
  const canonicalByImg = new Map<string, StoreItem>();
  try {
    if (typeof STORE_ITEMS !== 'undefined' && Array.isArray(STORE_ITEMS)) {
      for (const ci of STORE_ITEMS) {
        canonicalById.set(ci.id, ci);
        if (ci.img) {
          canonicalByImg.set(ci.img.split('?')[0].trim().toLowerCase(), ci);
        }
      }
    }
  } catch {}
  const seenResultIds = new Set<string>();
  const seenResultImgs = new Set<string>();

  // 1. Evaluate Seasonal Anime Banners
  const banners = seasonalFeed.banners || [];
  banners.forEach((b, idx) => {
    const imgKey = String(b.img || '').split('?')[0].trim().toLowerCase();
    const numericId = String(b.id || '').replace(/^season_ban_/, '');
    const canonicalHit =
      canonicalById.get(`ban_ani_${numericId}`) || (imgKey ? canonicalByImg.get(imgKey) : undefined);

    if (canonicalHit) {
      if (!seenResultIds.has(canonicalHit.id)) {
        seenResultIds.add(canonicalHit.id);
        if (imgKey) seenResultImgs.add(imgKey);
        results.push({ ...canonicalHit, isSeasonal: true, seasonTag });
      }
      return;
    }
    if (seenResultIds.has(b.id) || (imgKey && seenResultImgs.has(imgKey))) return;

    const score = Number(b.animeScore || 7.8);
    const popCount = Number(b.popularityCount || 25000);
    const favCount = Number(b.favoritesCount || 1200);
    const rankWeight = Math.max(0, Math.min(1, 1 - idx / Math.max(1, banners.length)));

    // True fame signal from AniList counts + franchise check
    const popSignal = Math.max(0, Math.min(1, Math.log10(Math.max(500, popCount)) / 5.4));
    const favSignal = Math.max(0, Math.min(1, Math.log10(Math.max(100, favCount)) / 4.5));
    const scoreSignal = Math.max(0, Math.min(1, (score - 6.5) / 2.8));
    const combinedSignal = Number(
      (popSignal * 0.4 + favSignal * 0.35 + scoreSignal * 0.15 + rankWeight * 0.1).toFixed(3)
    );

    const fame = resolveFameProfile(b.name, b.animeTitle || b.name, combinedSignal);
    // For non-established seasonal shows, cap tier by actual favorites & popularity so obscure shows stay affordable!
    let effectiveRatio = fame.rankRatio;
    let effectiveMinPrice = fame.minPrice;
    let effectiveMaxPrice = fame.maxPrice;
    let effectiveMinLvl = fame.minLevel;
    let effectiveMaxLvl = fame.maxLevel;

    if (fame.tier <= 2) {
      if (favCount < 1500 && popCount < 35000) {
        effectiveRatio = Math.min(0.24, combinedSignal * 0.35);
        effectiveMinPrice = 320;
        effectiveMaxPrice = 780;
        effectiveMinLvl = 5;
        effectiveMaxLvl = 12;
      } else if (favCount >= 12000 || popCount >= 160000) {
        effectiveRatio = Math.max(0.68, combinedSignal);
        effectiveMinPrice = 2800;
        effectiveMaxPrice = 5200;
        effectiveMinLvl = 26;
        effectiveMaxLvl = 56;
      }
    }

    const val = computeItemValuation(effectiveRatio, {
      popularityIndex: Number((68 + effectiveRatio * 31.4).toFixed(1)),
      animeScore: score,
      favoritesCount: favCount,
      animeOrigin: b.animeTitle || b.name,
      isSeasonal: true,
      seasonTag,
    });

    const price =
      Math.round(
        (effectiveMinPrice + effectiveRatio * (effectiveMaxPrice - effectiveMinPrice)) / 10
      ) * 10;
    const minLevel = Math.max(
      5,
      Math.min(100, Math.round(effectiveMinLvl + effectiveRatio * (effectiveMaxLvl - effectiveMinLvl)))
    );

    seenResultIds.add(b.id);
    if (imgKey) seenResultImgs.add(imgKey);
    results.push({
      id: b.id,
      name: `غلاف موسمي: ${b.name}`,
      desc: `غلاف حصري من موسم ${seasonTag} مقيّم حسب شعبية وتقييم أنمي ${b.animeTitle || b.name}.`,
      price,
      minLevel,
      type: 'banner',
      img: b.img,
      rarity: val.rarity,
      popularityIndex: val.popularityIndex,
      animeScore: val.animeScore,
      favoritesCount: val.favoritesCount,
      valuationGrade: val.valuationGrade,
      marketDemand: val.marketDemand,
      animeOrigin: b.animeTitle || b.name,
      isSeasonal: true,
      seasonTag,
    });
  });

  // 2. Evaluate Seasonal Character Avatars
  const avatars = seasonalFeed.avatars || [];
  avatars.forEach((av, idx) => {
    const imgKey = String(av.img || '').split('?')[0].trim().toLowerCase();
    const numericId = String(av.id || '').replace(/^season_av_/, '');
    const canonicalHit =
      canonicalById.get(`av_ani_${numericId}`) || (imgKey ? canonicalByImg.get(imgKey) : undefined);

    if (canonicalHit) {
      if (!seenResultIds.has(canonicalHit.id)) {
        seenResultIds.add(canonicalHit.id);
        if (imgKey) seenResultImgs.add(imgKey);
        results.push({ ...canonicalHit, isSeasonal: true, seasonTag });
      }
      return;
    }
    if (seenResultIds.has(av.id) || (imgKey && seenResultImgs.has(imgKey))) return;

    const score = Number(av.animeScore || 7.8);
    const charFavs = Number(av.favoritesCount || 400);
    const rankWeight = Math.max(0, Math.min(1, 1 - idx / Math.max(1, avatars.length)));
    const favWeight = Math.max(0, Math.min(1, Math.log10(Math.max(20, charFavs)) / 4.4));
    const combinedSignal = Number((favWeight * 0.75 + rankWeight * 0.25).toFixed(3));

    const fame = resolveFameProfile(av.name, av.animeTitle || av.name, combinedSignal);
    let effectiveRatio = fame.rankRatio;
    let effectiveMinPrice = fame.minPrice;
    let effectiveMaxPrice = fame.maxPrice;
    let effectiveMinLvl = fame.minLevel;
    let effectiveMaxLvl = fame.maxLevel;

    if (fame.tier <= 2) {
      if (charFavs < 600) {
        effectiveRatio = Math.min(0.23, combinedSignal * 0.35);
        effectiveMinPrice = 260;
        effectiveMaxPrice = 640;
        effectiveMinLvl = 5;
        effectiveMaxLvl = 11;
      } else if (charFavs >= 8000) {
        effectiveRatio = Math.max(0.68, combinedSignal);
        effectiveMinPrice = 2600;
        effectiveMaxPrice = 5000;
        effectiveMinLvl = 24;
        effectiveMaxLvl = 54;
      }
    }

    const val = computeItemValuation(effectiveRatio, {
      popularityIndex: Number((68 + effectiveRatio * 31.4).toFixed(1)),
      animeScore: score,
      favoritesCount: charFavs,
      animeOrigin: av.animeTitle || av.name,
      isSeasonal: true,
      seasonTag,
    });

    const price =
      Math.round(
        (effectiveMinPrice + effectiveRatio * (effectiveMaxPrice - effectiveMinPrice)) / 10
      ) * 10;
    const minLevel = Math.max(
      5,
      Math.min(100, Math.round(effectiveMinLvl + effectiveRatio * (effectiveMaxLvl - effectiveMinLvl)))
    );

    seenResultIds.add(av.id);
    if (imgKey) seenResultImgs.add(imgKey);
    results.push({
      id: av.id,
      name: `${av.name}`,
      desc: `شخصية من أنمي ${av.animeTitle || ''} (${seasonTag}) مسعرة حسب شعبيتها الحقيقية.`,
      price,
      minLevel,
      type: 'avatar',
      img: av.img,
      rarity: val.rarity,
      popularityIndex: val.popularityIndex,
      animeScore: val.animeScore,
      favoritesCount: charFavs,
      valuationGrade: val.valuationGrade,
      marketDemand: val.marketDemand,
      animeOrigin: av.animeTitle || 'أنمي الموسم',
      isSeasonal: true,
      seasonTag,
    });
  });

  // 3. Seasonal Edition Original Cosmetics linked directly to the #1 current-season anime
  const topSeasonalAnime =
    banners[0]?.animeTitle || avatars[0]?.animeTitle || seasonTag;

  results.push(
    {
      id: 'season_frame_current_1',
      name: `إطار موسم ${seasonTag}`,
      desc: `إطار هندسي موسمي مشع مستوحى من صدارة ${topSeasonalAnime} في ${seasonTag}.`,
      price: 1650,
      minLevel: 15,
      type: 'frame',
      rarity: 'epic',
      avatarShape: 'hexagon',
      frameStyle: 'border-[3px] border-amber-400 shadow-[0_0_22px_rgba(245,158,11,0.55)]',
      frameGradient: 'bg-gradient-to-br from-amber-200 via-amber-400 to-orange-600',
      frameGlow: 'drop-shadow-[0_0_12px_rgba(245,158,11,0.65)]',
      popularityIndex: 88.4,
      animeScore: 8.9,
      favoritesCount: 21500,
      valuationGrade: 'S',
      marketDemand: 'مرتفع جداً 🔥',
      animeOrigin: `${topSeasonalAnime} · ${seasonTag}`,
      isSeasonal: true,
      seasonTag,
    },
    {
      id: 'season_card_current_1',
      name: `بطاقة صدارة ${seasonTag}`,
      desc: `بطاقة تعليق موسمية بتأثير متلألئ وشعار حصري مستوحاة من ${topSeasonalAnime}.`,
      price: 1550,
      minLevel: 12,
      type: 'comment_card',
      rarity: 'legendary',
      commentCardKind: 'fx',
      commentCardDecor: 'starfield',
      commentCardAccent: 'text-amber-300',
      commentCardStyle:
        'bg-gradient-to-l from-amber-950/60 via-rose-950/40 to-purple-950/50 border border-amber-400/50 shadow-[0_0_24px_rgba(245,158,11,0.22)]',
      commentCardBadge: `👑 ${seasonTag}`,
      popularityIndex: 87.2,
      animeScore: 8.8,
      favoritesCount: 19800,
      valuationGrade: 'S',
      marketDemand: 'مرتفع جداً 🔥',
      animeOrigin: `${topSeasonalAnime} · ${seasonTag}`,
      isSeasonal: true,
      seasonTag,
    }
  );

  return results;
}

// 1. Core definitions of items (using full AniList ranking + true franchise popularity)
const totalAnilistAvatars = anilistAvatars.length;
const baseAvatars: any[] = anilistAvatars.map((item, index) => {
  const popRankRatio = Math.max(
    0.04,
    Math.min(0.99, 1 - index / Math.max(1, totalAnilistAvatars - 1))
  );
  return {
    ...item,
    type: 'avatar' as StoreCategory,
    desc: `رمز شخصي للبطل ${item.name} مسعّر وفق شعبيته الحقيقية ومكانته في عالم الأنمي.`,
    _popRatio: popRankRatio,
    animeOrigin: item.name,
  };
});

const totalAnilistBanners = anilistBanners.length;
const baseBanners: any[] = anilistBanners.map((item, index) => {
  const popRankRatio = Math.max(
    0.04,
    Math.min(0.99, 1 - index / Math.max(1, totalAnilistBanners - 1))
  );
  return {
    ...item,
    type: 'banner' as StoreCategory,
    desc: `غلاف خلفي من أنمي ${item.name} خاضع للتسعير العادل حسب شهرة العمل وشعبيته.`,
    _popRatio: popRankRatio,
    animeOrigin: item.name,
  };
});

const baseFrames: Partial<StoreItem>[] = [
  // Starter / Original Humble Designs (Tier 1 -> Low Price, Level 5+)
  {
    id: 'fr_common_1',
    name: 'إطار الخشب المصقول',
    desc: 'إطار خشبي دافئ بحواف متدرجة وزوايا ناعمة لبداية مشوارك.',
    price: 0,
    type: 'frame',
    rarity: 'common',
    avatarShape: 'squircle',
    frameStyle: 'ring-2 ring-amber-700/90 shadow-[0_0_10px_rgba(180,83,9,0.3)]',
    frameGradient: 'bg-gradient-to-br from-amber-600 via-amber-800 to-stone-700',
    frameGlow: 'drop-shadow-[0_0_6px_rgba(180,83,9,0.45)]',
    animeOrigin: 'تصميم أساسي',
  },
  {
    id: 'fr_common_2',
    name: 'إطار الفولاذ المطروق',
    desc: 'تصميم فولاذي مصقول يمنح الحساب مظهر الصمود منذ خطواتك الأولى.',
    price: 0,
    type: 'frame',
    rarity: 'common',
    avatarShape: 'square',
    frameStyle: 'ring-2 ring-slate-400/80 shadow-[0_0_10px_rgba(148,163,184,0.25)]',
    frameGradient: 'bg-gradient-to-br from-slate-300 via-zinc-500 to-slate-700',
    frameGlow: 'drop-shadow-[0_0_6px_rgba(148,163,184,0.4)]',
    animeOrigin: 'تصميم أساسي',
  },
  {
    id: 'fr_square_crystal',
    name: 'إطار الكريستال الجليدي',
    desc: 'إطار مربع شفاف اللمعان مثل بلورات الماء الصافية.',
    price: 0,
    type: 'frame',
    rarity: 'good',
    avatarShape: 'square',
    frameStyle: 'ring-2 ring-cyan-300 shadow-[0_0_12px_rgba(34,211,238,0.4)]',
    frameGradient: 'bg-gradient-to-br from-cyan-200 via-sky-400 to-teal-600',
    frameGlow: 'drop-shadow-[0_0_8px_rgba(34,211,238,0.5)]',
    animeOrigin: 'تصميم أساسي',
  },
  {
    id: 'fr_good_1',
    name: 'إطار البرونز الملكي',
    desc: 'إطار دائري من البرونز اللامع يستحقه كل متابع نشيط.',
    price: 0,
    type: 'frame',
    rarity: 'good',
    avatarShape: 'circle',
    frameStyle: 'ring-[3px] ring-amber-500/85 shadow-[0_0_12px_rgba(217,119,6,0.35)]',
    frameGradient: 'bg-gradient-to-br from-amber-300 via-amber-600 to-orange-900',
    frameGlow: 'drop-shadow-[0_0_8px_rgba(217,119,6,0.5)]',
    animeOrigin: 'تصميم أساسي',
  },
  {
    id: 'fr_circle_sakura',
    name: 'طوق الساكورا الربيعي',
    desc: 'توهج ربيعي ناعم بألوان أوراق الساكورا الوردية.',
    price: 0,
    type: 'frame',
    rarity: 'good',
    avatarShape: 'circle',
    frameStyle: 'ring-[3px] ring-rose-300 shadow-[0_0_14px_rgba(244,114,182,0.45)]',
    frameGradient: 'bg-gradient-to-br from-pink-200 via-rose-400 to-pink-600',
    frameGlow: 'drop-shadow-[0_0_9px_rgba(244,114,182,0.55)]',
    animeOrigin: 'تصميم أساسي',
  },
  // Fan-Favorite & Niche Work Frames (Tier 3 -> Balanced Mid Prices)
  {
    id: 'fr_triangle_crimson',
    name: 'المثلث الياقوتي الحاد',
    desc: 'إطار ثلاثي هندسي ملتهب مستوحى من شعلة الكيميائي.',
    price: 0,
    type: 'frame',
    rarity: 'rare',
    avatarShape: 'triangle',
    frameStyle: 'ring-[3px] ring-rose-500 shadow-[0_0_16px_rgba(244,63,94,0.6)]',
    frameGradient: 'bg-gradient-to-b from-amber-300 via-red-500 to-rose-800',
    frameGlow: 'drop-shadow-[0_0_10px_rgba(244,63,94,0.65)]',
    animeOrigin: 'Flame Alchemist',
  },
  {
    id: 'fr_1',
    name: 'إطار اللهب الملتهب',
    desc: 'نيران متأججة تحيط بصورتك الدائرية المستوحاة من فرقة الإطفاء.',
    price: 0,
    type: 'frame',
    rarity: 'epic',
    avatarShape: 'circle',
    frameStyle: 'ring-[3px] ring-orange-400 shadow-[0_0_18px_rgba(249,115,22,0.7)]',
    frameGradient: 'bg-gradient-to-tr from-red-600 via-orange-500 to-yellow-300',
    frameGlow: 'drop-shadow-[0_0_11px_rgba(249,115,22,0.7)]',
    animeOrigin: 'Fire Force',
  },
  {
    id: 'fr_hexagon_ruby',
    name: 'سداسي العقيق الناري',
    desc: 'جسم سداسي متقن بوهج قرمزي من عالم Fate.',
    price: 0,
    type: 'frame',
    rarity: 'epic',
    avatarShape: 'hexagon',
    frameStyle: 'ring-[3px] ring-rose-500 shadow-[0_0_18px_rgba(225,29,72,0.65)]',
    frameGradient: 'bg-gradient-to-br from-rose-300 via-rose-600 to-red-900',
    frameGlow: 'drop-shadow-[0_0_11px_rgba(225,29,72,0.7)]',
    animeOrigin: 'Fate/stay night',
  },
  {
    id: 'fr_7',
    name: 'إطار الصقيع الجليدي',
    desc: 'إطار مربع متجمد من رياح الجليد للمتابعين أصحاب التركيز البارد.',
    price: 0,
    type: 'frame',
    rarity: 'epic',
    avatarShape: 'square',
    frameStyle: 'ring-[3px] ring-cyan-300 border-2 border-sky-700 shadow-[0_0_18px_rgba(34,211,238,0.65)]',
    frameGradient: 'bg-gradient-to-br from-white via-cyan-300 to-sky-700',
    frameGlow: 'drop-shadow-[0_0_10px_rgba(34,211,238,0.7)]',
    animeOrigin: 'Esdeath Frost',
  },
  {
    id: 'fr_new_plasma_hex',
    name: 'إطار البلازما سداسي الأضلاع',
    desc: 'حافة سداسية تومض بطاقة السيبرانية الفائقة.',
    price: 0,
    type: 'frame',
    rarity: 'epic',
    avatarShape: 'hexagon',
    frameStyle: 'ring-[3px] ring-fuchsia-400 shadow-[0_0_20px_rgba(232,121,249,0.7)]',
    frameGradient: 'bg-gradient-to-tr from-cyan-400 via-fuchsia-500 to-purple-600',
    frameGlow: 'drop-shadow-[0_0_12px_rgba(232,121,249,0.75)]',
    animeOrigin: 'Cyberpunk Edgerunners',
  },
  {
    id: 'fr_egypt_gold',
    name: 'الملك الفرعوني المذهب',
    desc: 'إطار ذهبي عريق يحمل أسرار الأحجية الألفية.',
    price: 0,
    type: 'frame',
    rarity: 'epic',
    avatarShape: 'square',
    frameStyle: 'ring-[3px] ring-amber-400 border border-yellow-200 shadow-[0_0_20px_rgba(251,191,36,0.65)]',
    frameGradient: 'bg-gradient-to-br from-yellow-200 via-amber-400 to-yellow-800',
    frameGlow: 'drop-shadow-[0_0_11px_rgba(251,191,36,0.7)]',
    animeOrigin: 'Yu-Gi-Oh!',
  },
  {
    id: 'fr_octagon_gold',
    name: 'المثمن الإمبراطوري المرصع',
    desc: 'ثماني أبعاد ذهبي براق مستوحى من بوابة بابل.',
    price: 0,
    type: 'frame',
    rarity: 'epic',
    avatarShape: 'octagon',
    frameStyle: 'ring-[3px] ring-yellow-400 shadow-[0_0_22px_rgba(245,158,11,0.7)]',
    frameGradient: 'bg-gradient-to-br from-yellow-100 via-amber-400 to-amber-700',
    frameGlow: 'drop-shadow-[0_0_12px_rgba(245,158,11,0.75)]',
    animeOrigin: 'Fate Gilgamesh',
  },
  {
    id: 'fr_9',
    name: 'إطار المجرة السداسية الساحرة',
    desc: 'سحابة نجوم تلمع بقالب سداسي فخم لاختراق السماء.',
    price: 0,
    type: 'frame',
    rarity: 'epic',
    avatarShape: 'hexagon',
    frameStyle: 'ring-[3px] ring-fuchsia-500 shadow-[0_0_22px_rgba(217,70,239,0.75)]',
    frameGradient: 'bg-gradient-to-br from-indigo-400 via-fuchsia-500 to-rose-500',
    frameGlow: 'drop-shadow-[0_0_12px_rgba(217,70,239,0.75)]',
    animeOrigin: 'Gurren Lagann',
  },
  // Mainstream Hit Frames (Tier 4 -> High Prestige Prices)
  {
    id: 'fr_new_rose_square',
    name: 'إطار الغابة الكرزي الفاخر',
    desc: 'إطار مربع مزدان ببريق أزهار السينبونزاكورا القرمزية.',
    price: 0,
    type: 'frame',
    rarity: 'legendary',
    avatarShape: 'square',
    frameStyle: 'ring-[3px] ring-rose-400 border border-pink-200 shadow-[0_0_18px_rgba(244,63,94,0.6)]',
    frameGradient: 'bg-gradient-to-br from-pink-200 via-rose-500 to-red-800',
    frameGlow: 'drop-shadow-[0_0_11px_rgba(244,63,94,0.65)]',
    animeOrigin: 'Bleach: Senbonzakura',
  },
  {
    id: 'fr_new_cyber_squircle',
    name: 'إطار السايبر المستقبلي',
    desc: 'إطار سيبراني يحاكي قراءات جهاز Divergence Meter عبر خطوط الزمن.',
    price: 0,
    type: 'frame',
    rarity: 'legendary',
    avatarShape: 'squircle',
    frameStyle: 'ring-[3px] ring-emerald-400 border border-teal-200 shadow-[0_0_18px_rgba(52,211,153,0.6)]',
    frameGradient: 'bg-gradient-to-br from-lime-300 via-emerald-500 to-teal-800',
    frameGlow: 'drop-shadow-[0_0_11px_rgba(52,211,153,0.65)]',
    animeOrigin: 'Steins;Gate',
  },
  {
    id: 'fr_squircle_star',
    name: 'النجم السديمي الفضائي',
    desc: 'هيكل مرن مصقول بسحر السماء السحيقة لعصر ما بعد الأبطال.',
    price: 0,
    type: 'frame',
    rarity: 'legendary',
    avatarShape: 'squircle',
    frameStyle: 'ring-[3px] ring-indigo-400 shadow-[0_0_22px_rgba(99,102,241,0.7)]',
    frameGradient: 'bg-gradient-to-tr from-sky-300 via-indigo-500 to-violet-700',
    frameGlow: 'drop-shadow-[0_0_12px_rgba(99,102,241,0.75)]',
    animeOrigin: 'Sousou no Frieren',
  },
  // Global Mega-Icon Franchise Frames (Tier 5 -> Premium Iconic Prices, NEVER cheap!)
  {
    id: 'fr_ninja_leaf',
    name: 'حامي الجبين الشينوبي',
    desc: 'لوحة معدنية مصقولة مستوحاة من نينجا قرية الورق الأسطورية.',
    price: 0,
    type: 'frame',
    rarity: 'cosmic',
    avatarShape: 'square',
    frameStyle: 'ring-[3px] ring-slate-200 border border-emerald-400 shadow-[0_0_18px_rgba(16,185,129,0.55)]',
    frameGradient: 'bg-gradient-to-br from-slate-100 via-slate-400 to-emerald-600',
    frameGlow: 'drop-shadow-[0_0_11px_rgba(16,185,129,0.6)]',
    animeOrigin: 'Naruto Shippuden',
  },
  {
    id: 'fr_octagon_emerald',
    name: 'المثمن الزمردي المتألق',
    desc: 'إطار ثماني الأبعاد مصقول بطاقة النين الزمردية الخالصة.',
    price: 0,
    type: 'frame',
    rarity: 'cosmic',
    avatarShape: 'octagon',
    frameStyle: 'ring-[3px] ring-emerald-400 shadow-[0_0_20px_rgba(16,185,129,0.65)]',
    frameGradient: 'bg-gradient-to-br from-emerald-200 via-emerald-500 to-teal-900',
    frameGlow: 'drop-shadow-[0_0_12px_rgba(16,185,129,0.7)]',
    animeOrigin: 'Hunter x Hunter',
  },
  {
    id: 'fr_death_note',
    name: 'إطار الشينيغامي القوطي',
    desc: 'وهج فضي قاتم بلمسة قوطية حادة من عالم مذكرة الموت.',
    price: 0,
    type: 'frame',
    rarity: 'cosmic',
    avatarShape: 'circle',
    frameStyle: 'ring-[3px] ring-zinc-300 border border-rose-700 shadow-[0_0_20px_rgba(225,29,72,0.55)]',
    frameGradient: 'bg-gradient-to-br from-zinc-200 via-zinc-600 to-rose-700',
    frameGlow: 'drop-shadow-[0_0_11px_rgba(225,29,72,0.55)]',
    animeOrigin: 'Death Note',
  },
  {
    id: 'fr_triangle_solar',
    name: 'المثلث الشمسي المتوهج',
    desc: 'شكل ثلاثي مشرق بحرارة تنفس الشمس الأسطوري.',
    price: 0,
    type: 'frame',
    rarity: 'cosmic',
    avatarShape: 'triangle',
    frameStyle: 'ring-[3px] ring-amber-400 shadow-[0_0_20px_rgba(251,191,36,0.75)]',
    frameGradient: 'bg-gradient-to-t from-red-600 via-amber-400 to-yellow-200',
    frameGlow: 'drop-shadow-[0_0_12px_rgba(251,191,36,0.75)]',
    animeOrigin: 'Kimetsu no Yaiba',
  },
  {
    id: 'fr_rhombus_void',
    name: 'معين البلازما الملعونة',
    desc: 'معين هندسي يشع بالطاقة الملعونة البنفسجية الخارقة.',
    price: 0,
    type: 'frame',
    rarity: 'cosmic',
    avatarShape: 'rhombus',
    frameStyle: 'ring-[3px] ring-purple-400 shadow-[0_0_22px_rgba(192,132,252,0.75)]',
    frameGradient: 'bg-gradient-to-br from-fuchsia-300 via-purple-500 to-indigo-900',
    frameGlow: 'drop-shadow-[0_0_12px_rgba(192,132,252,0.8)]',
    animeOrigin: 'Jujutsu Kaisen',
  },
  {
    id: 'fr_2',
    name: 'إطار الأمواج الصافية',
    desc: 'أمواج متدفقة من أسلوب السيافين المهرة في قتلة الشياطين.',
    price: 0,
    type: 'frame',
    rarity: 'cosmic',
    avatarShape: 'squircle',
    frameStyle: 'ring-[3px] ring-sky-400 border border-cyan-200 shadow-[0_0_20px_rgba(56,189,248,0.7)]',
    frameGradient: 'bg-gradient-to-tr from-blue-600 via-cyan-400 to-white',
    frameGlow: 'drop-shadow-[0_0_12px_rgba(56,189,248,0.75)]',
    animeOrigin: 'Kimetsu no Yaiba',
  },
  {
    id: 'fr_demon_slayer',
    name: 'تنفس الماء الفيروزي',
    desc: 'تدفقات السيوف المائية المنحنية مقتبسة من قتلة الشياطين.',
    price: 0,
    type: 'frame',
    rarity: 'cosmic',
    avatarShape: 'circle',
    frameStyle: 'ring-[3px] ring-teal-300 border border-cyan-100 shadow-[0_0_22px_rgba(45,212,191,0.75)]',
    frameGradient: 'bg-gradient-to-br from-cyan-100 via-teal-400 to-blue-700',
    frameGlow: 'drop-shadow-[0_0_13px_rgba(45,212,191,0.8)]',
    animeOrigin: 'Kimetsu no Yaiba',
  },
  {
    id: 'fr_rhombus_shadow',
    name: 'إطار معين عاهل الظلال',
    desc: 'إطار هندسي يحمل وهج جيش الظلال الملكي لقائد الصيادين.',
    price: 0,
    type: 'frame',
    rarity: 'cosmic',
    avatarShape: 'rhombus',
    frameStyle: 'ring-[3px] ring-violet-400 shadow-[0_0_22px_rgba(139,92,246,0.75)]',
    frameGradient: 'bg-gradient-to-br from-sky-300 via-violet-600 to-slate-900',
    frameGlow: 'drop-shadow-[0_0_13px_rgba(139,92,246,0.8)]',
    animeOrigin: 'Solo Leveling',
  },
  {
    id: 'fr_s_1',
    name: 'أرجوان الرداء (السوسانو)',
    desc: 'دروع السوسانو الحامية لملفك الشخصي بعز ونبل عشيرة الأوتشيها.',
    price: 0,
    type: 'frame',
    rarity: 'cosmic',
    avatarShape: 'circle',
    frameStyle: 'ring-[3px] ring-fuchsia-400 border border-purple-200 shadow-[0_0_24px_rgba(192,132,252,0.8)]',
    frameGradient: 'bg-gradient-to-br from-fuchsia-300 via-purple-600 to-indigo-900',
    frameGlow: 'drop-shadow-[0_0_14px_rgba(192,132,252,0.85)]',
    animeOrigin: 'Naruto - Uchiha Susanoo',
  },
  {
    id: 'fr_3',
    name: 'غضب الهاكي الملكي',
    desc: 'هاكي ملكي متقد بلون الياقوت والذهب يرهب قلوب المنافسين.',
    price: 0,
    type: 'frame',
    rarity: 'cosmic',
    avatarShape: 'circle',
    frameStyle: 'ring-[3px] ring-rose-500 border border-amber-300 shadow-[0_0_24px_rgba(244,63,94,0.8)]',
    frameGradient: 'bg-gradient-to-tr from-red-700 via-rose-500 to-amber-400',
    frameGlow: 'drop-shadow-[0_0_14px_rgba(244,63,94,0.85)]',
    animeOrigin: 'One Piece',
  },
  {
    id: 'fr_cosmic_warp',
    name: 'نفق الالتواء اللانهائي',
    desc: 'إطار كوني يجسد مجال اللانهاية الفائق لغوجو ساتورو.',
    price: 0,
    type: 'frame',
    rarity: 'cosmic',
    avatarShape: 'squircle',
    frameStyle: 'ring-[3px] ring-indigo-300 border border-cyan-300 shadow-[0_0_25px_rgba(99,102,241,0.85)]',
    frameGradient: 'bg-gradient-to-r from-cyan-300 via-indigo-500 to-fuchsia-500',
    frameGlow: 'drop-shadow-[0_0_15px_rgba(99,102,241,0.85)]',
    animeOrigin: 'Jujutsu Kaisen - Gojo',
  },
  {
    id: 'fr_4',
    name: 'هالة السايان الفائقة',
    desc: 'وهج طاقة السوبر سايان الذهبية المتفجرة بلا نهاية.',
    price: 0,
    type: 'frame',
    rarity: 'cosmic',
    avatarShape: 'circle',
    frameStyle: 'ring-[3px] ring-yellow-300 border border-amber-500 shadow-[0_0_26px_rgba(250,204,21,0.85)]',
    frameGradient: 'bg-gradient-to-t from-amber-600 via-yellow-300 to-white',
    frameGlow: 'drop-shadow-[0_0_15px_rgba(250,204,21,0.85)]',
    animeOrigin: 'Dragon Ball Z',
  },
  {
    id: 'fr_10',
    name: 'مجد ملك القراصنة الذهبي',
    desc: 'الذهب الخالص الممزوج بإرادة الجوي بوي التي لا تُهزم.',
    price: 0,
    type: 'frame',
    rarity: 'cosmic',
    avatarShape: 'circle',
    frameStyle: 'ring-[4px] ring-amber-300 border border-white shadow-[0_0_28px_rgba(251,191,36,0.9)]',
    frameGradient: 'bg-gradient-to-br from-white via-amber-300 to-yellow-600',
    frameGlow: 'drop-shadow-[0_0_16px_rgba(251,191,36,0.9)]',
    animeOrigin: 'One Piece Gear 5',
  },
  {
    id: 'fr_5',
    name: 'الغريزة الكونية سداسية الأضلاع',
    desc: 'هالة الغريزة الفائقة الفضية لمن اعتلى قمة القوة.',
    price: 0,
    type: 'frame',
    rarity: 'cosmic',
    avatarShape: 'hexagon',
    frameStyle: 'ring-[3px] ring-slate-100 shadow-[0_0_28px_rgba(226,232,240,0.9)]',
    frameGradient: 'bg-gradient-to-br from-white via-sky-200 to-slate-400',
    frameGlow: 'drop-shadow-[0_0_16px_rgba(226,232,240,0.9)]',
    animeOrigin: 'Dragon Ball Ultra Instinct',
  },
  // --- 22 Brand-New Unique Geometric Frames (Total: 52 unique frames) ---
  {
    id: 'fr_berserk_eclipse',
    name: 'وشم الكسوف الحديدي',
    desc: 'إطار قاتم ومخضب بقرمزية الكسوف لمن يسيرون ضد القدر.',
    price: 0,
    type: 'frame',
    rarity: 'cosmic',
    avatarShape: 'hexagon',
    frameStyle: 'ring-[3px] ring-red-600 shadow-[0_0_22px_rgba(220,38,38,0.8)]',
    frameGradient: 'bg-gradient-to-br from-zinc-900 via-red-700 to-black',
    frameGlow: 'drop-shadow-[0_0_13px_rgba(220,38,38,0.85)]',
    animeOrigin: 'Berserk',
  },
  {
    id: 'fr_ghoul_kagune',
    name: 'كاجوني طوكيو القرمزي',
    desc: 'وميض أسود وأحمر دموي مستوحى من أجنحة الكاجوني.',
    price: 0,
    type: 'frame',
    rarity: 'legendary',
    avatarShape: 'rhombus',
    frameStyle: 'ring-[3px] ring-rose-600 shadow-[0_0_20px_rgba(225,29,72,0.75)]',
    frameGradient: 'bg-gradient-to-tr from-black via-rose-600 to-zinc-300',
    frameGlow: 'drop-shadow-[0_0_12px_rgba(225,29,72,0.75)]',
    animeOrigin: 'Tokyo Ghoul',
  },
  {
    id: 'fr_mob_100',
    name: 'انفجار المئة النفسي',
    desc: 'طيف قوس قزح نفسي متفجر بطاقة المئة بالمئة.',
    price: 0,
    type: 'frame',
    rarity: 'legendary',
    avatarShape: 'octagon',
    frameStyle: 'ring-[3px] ring-fuchsia-400 shadow-[0_0_22px_rgba(232,121,249,0.75)]',
    frameGradient: 'bg-gradient-to-r from-cyan-300 via-pink-500 to-yellow-300',
    frameGlow: 'drop-shadow-[0_0_12px_rgba(232,121,249,0.8)]',
    animeOrigin: 'Mob Psycho 100',
  },
  {
    id: 'fr_chainsaw_rip',
    name: 'نصل المنشار المتأجج',
    desc: 'معدن مسنن وبرتقالي صناعي مشتعل بطاقة دنجي.',
    price: 0,
    type: 'frame',
    rarity: 'epic',
    avatarShape: 'square',
    frameStyle: 'ring-[3px] ring-orange-500 shadow-[0_0_20px_rgba(249,115,22,0.7)]',
    frameGradient: 'bg-gradient-to-br from-orange-400 via-zinc-700 to-red-600',
    frameGlow: 'drop-shadow-[0_0_11px_rgba(249,115,22,0.72)]',
    animeOrigin: 'Chainsaw Man',
  },
  {
    id: 'fr_vinland_fjord',
    name: 'شمال الفايكينج الهادئ',
    desc: 'رمادي بارد وزُرقة المضائق الشمالية لرحلة السلام.',
    price: 0,
    type: 'frame',
    rarity: 'legendary',
    avatarShape: 'squircle',
    frameStyle: 'ring-[3px] ring-slate-300 shadow-[0_0_18px_rgba(148,163,184,0.65)]',
    frameGradient: 'bg-gradient-to-b from-sky-200 via-slate-500 to-stone-900',
    frameGlow: 'drop-shadow-[0_0_11px_rgba(148,163,184,0.68)]',
    animeOrigin: 'Vinland Saga',
  },
  {
    id: 'fr_geass_sigil',
    name: 'ختم الجياس الإمبراطوري',
    desc: 'مثلث أرجواني قرمزي يحمل قوة الأمر المطلق.',
    price: 0,
    type: 'frame',
    rarity: 'legendary',
    avatarShape: 'triangle',
    frameStyle: 'ring-[3px] ring-fuchsia-500 shadow-[0_0_22px_rgba(217,70,239,0.78)]',
    frameGradient: 'bg-gradient-to-tr from-black via-fuchsia-600 to-rose-400',
    frameGlow: 'drop-shadow-[0_0_12px_rgba(217,70,239,0.8)]',
    animeOrigin: 'Code Geass',
  },
  {
    id: 'fr_jojo_menacing',
    name: 'هالة ستاند الذهبية',
    desc: 'إطار صاخب بدرجات البنفسجي والذهبي بأسلوب جوجو.',
    price: 0,
    type: 'frame',
    rarity: 'epic',
    avatarShape: 'octagon',
    frameStyle: 'ring-[3px] ring-amber-300 shadow-[0_0_22px_rgba(168,85,247,0.75)]',
    frameGradient: 'bg-gradient-to-bl from-yellow-300 via-purple-600 to-pink-500',
    frameGlow: 'drop-shadow-[0_0_12px_rgba(168,85,247,0.78)]',
    animeOrigin: 'JoJo Bizarre Adventure',
  },
  {
    id: 'fr_bleach_bankai',
    name: 'تنسا زانجيتسو المظلم',
    desc: 'نصل أسود حاد يقطعه خط أزرق روحي ساطع.',
    price: 0,
    type: 'frame',
    rarity: 'legendary',
    avatarShape: 'rhombus',
    frameStyle: 'ring-[3px] ring-sky-400 shadow-[0_0_22px_rgba(56,189,248,0.75)]',
    frameGradient: 'bg-gradient-to-r from-black via-sky-500 to-zinc-900',
    frameGlow: 'drop-shadow-[0_0_12px_rgba(56,189,248,0.8)]',
    animeOrigin: 'Bleach',
  },
  {
    id: 'fr_eva_unit01',
    name: 'درع الوحدة 01',
    desc: 'بنفسجي ونيون أخضر مستوحى من إيفانجيليون الكلاسيكي.',
    price: 0,
    type: 'frame',
    rarity: 'epic',
    avatarShape: 'hexagon',
    frameStyle: 'ring-[3px] ring-lime-400 shadow-[0_0_20px_rgba(163,230,53,0.7)]',
    frameGradient: 'bg-gradient-to-br from-purple-700 via-violet-900 to-lime-400',
    frameGlow: 'drop-shadow-[0_0_12px_rgba(163,230,53,0.72)]',
    animeOrigin: 'Evangelion',
  },
  {
    id: 'fr_opm_serious',
    name: 'لكمة الجدية الصفراء',
    desc: 'إطار صريح بصفار البطل والأحمر الداكن الناري.',
    price: 0,
    type: 'frame',
    rarity: 'epic',
    avatarShape: 'circle',
    frameStyle: 'ring-[3px] ring-yellow-400 shadow-[0_0_20px_rgba(250,204,21,0.75)]',
    frameGradient: 'bg-gradient-to-br from-yellow-300 via-amber-500 to-red-600',
    frameGlow: 'drop-shadow-[0_0_12px_rgba(250,204,21,0.75)]',
    animeOrigin: 'One Punch Man',
  },
  {
    id: 'fr_bluelock_ego',
    name: 'هالة الأنانية الزرقاء',
    desc: 'زُرقة كهربائية حادة مستوحاة من ملاعب بلو لوك.',
    price: 0,
    type: 'frame',
    rarity: 'epic',
    avatarShape: 'octagon',
    frameStyle: 'ring-[3px] ring-blue-400 shadow-[0_0_22px_rgba(59,130,246,0.75)]',
    frameGradient: 'bg-gradient-to-tr from-blue-900 via-blue-500 to-cyan-200',
    frameGlow: 'drop-shadow-[0_0_12px_rgba(59,130,246,0.78)]',
    animeOrigin: 'Blue Lock',
  },
  {
    id: 'fr_haikyuu_court',
    name: 'أجنحة الغراب البرتقالية',
    desc: 'برتقالي متقد مع أسود أنيق مستوحى من فريق كاراسونو.',
    price: 0,
    type: 'frame',
    rarity: 'rare',
    avatarShape: 'squircle',
    frameStyle: 'ring-[3px] ring-orange-400 shadow-[0_0_18px_rgba(251,146,60,0.65)]',
    frameGradient: 'bg-gradient-to-tr from-zinc-900 via-orange-500 to-amber-300',
    frameGlow: 'drop-shadow-[0_0_10px_rgba(251,146,60,0.68)]',
    animeOrigin: 'Haikyuu!!',
  },
  {
    id: 'fr_oshinoko_star',
    name: 'عين النجم اللامعة',
    desc: 'بريق نجمي متدرج بين البنفسجي والوردي والسيان.',
    price: 0,
    type: 'frame',
    rarity: 'epic',
    avatarShape: 'rhombus',
    frameStyle: 'ring-[3px] ring-pink-300 shadow-[0_0_22px_rgba(244,114,182,0.78)]',
    frameGradient: 'bg-gradient-to-br from-fuchsia-400 via-purple-400 to-cyan-300',
    frameGlow: 'drop-shadow-[0_0_12px_rgba(244,114,182,0.8)]',
    animeOrigin: 'Oshi no Ko',
  },
  {
    id: 'fr_dandadan_turbo',
    name: 'طاقة توربو الخارقة',
    desc: 'إطار سريع التباين بالأحمر النيون والتركواز الكهربائي.',
    price: 0,
    type: 'frame',
    rarity: 'rare',
    avatarShape: 'triangle',
    frameStyle: 'ring-[3px] ring-teal-300 shadow-[0_0_20px_rgba(45,212,191,0.72)]',
    frameGradient: 'bg-gradient-to-br from-rose-500 via-black to-teal-300',
    frameGlow: 'drop-shadow-[0_0_11px_rgba(45,212,191,0.75)]',
    animeOrigin: 'Dandadan',
  },
  {
    id: 'fr_kaiju_no8',
    name: 'نواة الكايجو الفيروزية',
    desc: 'سواد مصفح يتخلله خط طاقة أزرق فيروزي مشع.',
    price: 0,
    type: 'frame',
    rarity: 'rare',
    avatarShape: 'hexagon',
    frameStyle: 'ring-[3px] ring-cyan-400 shadow-[0_0_20px_rgba(34,211,238,0.7)]',
    frameGradient: 'bg-gradient-to-b from-zinc-800 via-teal-500 to-slate-950',
    frameGlow: 'drop-shadow-[0_0_11px_rgba(34,211,238,0.72)]',
    animeOrigin: 'Kaiju No. 8',
  },
  {
    id: 'fr_tog_shinsu',
    name: 'تيار الشينسو الذهبي',
    desc: 'أمواج مائية ذهبية مستوحاة من طوابق برج الإله.',
    price: 0,
    type: 'frame',
    rarity: 'epic',
    avatarShape: 'circle',
    frameStyle: 'ring-[3px] ring-sky-300 shadow-[0_0_20px_rgba(125,211,252,0.72)]',
    frameGradient: 'bg-gradient-to-tr from-blue-700 via-sky-300 to-amber-300',
    frameGlow: 'drop-shadow-[0_0_12px_rgba(125,211,252,0.75)]',
    animeOrigin: 'Tower of God',
  },
  {
    id: 'fr_orv_constellation',
    name: 'عقد الكوكبة الفضية',
    desc: 'حواف بيضاء ليلية متلألئة لعشاق المانهوا الأسطورية.',
    price: 0,
    type: 'frame',
    rarity: 'legendary',
    avatarShape: 'octagon',
    frameStyle: 'ring-[3px] ring-indigo-200 shadow-[0_0_22px_rgba(199,210,254,0.78)]',
    frameGradient: 'bg-gradient-to-br from-slate-950 via-indigo-400 to-white',
    frameGlow: 'drop-shadow-[0_0_13px_rgba(199,210,254,0.82)]',
    animeOrigin: 'Omniscient Reader',
  },
  {
    id: 'fr_vagabond_ink',
    name: 'حبر الساموراي الحر',
    desc: 'إطار فني بالأبيض والأسود والحبر الرمادي المتدرج.',
    price: 0,
    type: 'frame',
    rarity: 'legendary',
    avatarShape: 'square',
    frameStyle: 'ring-[3px] ring-neutral-200 shadow-[0_0_18px_rgba(229,229,229,0.55)]',
    frameGradient: 'bg-gradient-to-tr from-neutral-950 via-neutral-500 to-stone-100',
    frameGlow: 'drop-shadow-[0_0_10px_rgba(229,229,229,0.6)]',
    animeOrigin: 'Vagabond',
  },
  {
    id: 'fr_fma_transmute',
    name: 'دائرة الخيمياء القرمزية',
    desc: 'تدرج قرمزي ذهبي يحاكي حجر الفيلسوف المتقد.',
    price: 0,
    type: 'frame',
    rarity: 'epic',
    avatarShape: 'circle',
    frameStyle: 'ring-[3px] ring-amber-400 shadow-[0_0_20px_rgba(245,158,11,0.72)]',
    frameGradient: 'bg-gradient-to-r from-red-800 via-rose-500 to-amber-300',
    frameGlow: 'drop-shadow-[0_0_12px_rgba(245,158,11,0.75)]',
    animeOrigin: 'Fullmetal Alchemist',
  },
  {
    id: 'fr_jade_lotus',
    name: 'زهرة اليشم المضيئة',
    desc: 'يشم أخضر ناعم يتلاقى مع لمعان اللؤلؤ الهادئ.',
    price: 0,
    type: 'frame',
    rarity: 'good',
    avatarShape: 'squircle',
    frameStyle: 'ring-[3px] ring-emerald-300 shadow-[0_0_16px_rgba(110,231,183,0.55)]',
    frameGradient: 'bg-gradient-to-br from-emerald-100 via-emerald-400 to-green-800',
    frameGlow: 'drop-shadow-[0_0_9px_rgba(110,231,183,0.58)]',
    animeOrigin: 'تصميم أصلي',
  },
  {
    id: 'fr_copper_steampunk',
    name: 'تروس البخار النحاسية',
    desc: 'نحاس عتيق مع بريق دافئ مستوحى من عالم البخار.',
    price: 0,
    type: 'frame',
    rarity: 'common',
    avatarShape: 'octagon',
    frameStyle: 'ring-2 ring-orange-700 shadow-[0_0_12px_rgba(194,65,12,0.4)]',
    frameGradient: 'bg-gradient-to-br from-amber-500 via-orange-700 to-stone-800',
    frameGlow: 'drop-shadow-[0_0_8px_rgba(194,65,12,0.45)]',
    animeOrigin: 'تصميم أصلي',
  },
  {
    id: 'fr_midnight_opal',
    name: 'أوبال منتصف الليل',
    desc: 'انعكاس هادئ للأزرق الليلي والأرجواني المخملي.',
    price: 0,
    type: 'frame',
    rarity: 'rare',
    avatarShape: 'triangle',
    frameStyle: 'ring-[3px] ring-indigo-300 shadow-[0_0_16px_rgba(129,140,248,0.65)]',
    frameGradient: 'bg-gradient-to-b from-indigo-300 via-slate-700 to-purple-900',
    frameGlow: 'drop-shadow-[0_0_10px_rgba(129,140,248,0.68)]',
    animeOrigin: 'تصميم أصلي',
  },
  // --- 3 Ultra-Exclusive Animated Showcase Frames (VIP-Only & Real-Money-Only) ---
  {
    id: 'fr_vip_obsidian_sovereign',
    name: 'عرش الأوبسيديان والذهب',
    desc: 'إطار ملكي متحرك بنقوش الأوبسيديان الأسود والذهب المنصهر مع تاج عائم وأنصال جانبية — حصري لأعضاء VIP فقط.',
    price: 0,
    type: 'frame',
    rarity: 'cosmic',
    avatarShape: 'circle',
    frameDesign: 'obsidian_sovereign',
    frameStyle: 'ring-[3px] ring-amber-300 shadow-[0_0_28px_rgba(251,191,36,0.9)]',
    frameGradient: 'bg-gradient-to-br from-amber-200 via-amber-600 to-zinc-950',
    frameGlow: 'drop-shadow-[0_0_18px_rgba(251,191,36,0.9)]',
    animeOrigin: 'مجموعة VIP الملكية',
  },
  {
    id: 'fr_paid_cosmic_phoenix',
    name: 'أجنحة العنقاء الكونية',
    desc: 'أجنحة لهب ذهبية متحركة وتاج ريش سماوي متوهج يحلق حول صورتك — شراء مباشر حصري فقط.',
    price: 0,
    type: 'frame',
    rarity: 'cosmic',
    avatarShape: 'circle',
    frameDesign: 'cosmic_phoenix',
    frameStyle: 'ring-[3px] ring-orange-400 shadow-[0_0_30px_rgba(249,115,22,0.95)]',
    frameGradient: 'bg-gradient-to-tr from-rose-600 via-orange-400 to-yellow-200',
    frameGlow: 'drop-shadow-[0_0_18px_rgba(249,115,22,0.95)]',
    animeOrigin: 'إصدار الأساطير',
  },
  {
    id: 'fr_paid_abyss_leviathan',
    name: 'تاج ليفياثان الأعماق',
    desc: 'زعانف تنين بحري مضيئة وتيارات أعماق دوّارة مع لؤلؤة سماوية — شراء مباشر حصري فقط.',
    price: 0,
    type: 'frame',
    rarity: 'cosmic',
    avatarShape: 'circle',
    frameDesign: 'abyss_leviathan',
    frameStyle: 'ring-[3px] ring-cyan-300 shadow-[0_0_30px_rgba(34,211,238,0.95)]',
    frameGradient: 'bg-gradient-to-br from-cyan-100 via-cyan-500 to-blue-900',
    frameGlow: 'drop-shadow-[0_0_18px_rgba(34,211,238,0.95)]',
    animeOrigin: 'إصدار الأساطير',
  },
];

// Comment & Discussion Cards (Emoji, Symbols, Illustrations, and Animated FX)
const baseCommentCards: Partial<StoreItem>[] = [
  // --- 1. بطاقات بالإيموجي (Emoji Cards) ---
  {
    id: 'cc_starter_note',
    name: 'بطاقة بستان الساكورا',
    desc: 'خلفية ربيعية ناعمة مزينة بإيموجي أزهار الساكورا لإطلالتك الأولى في النقاشات.',
    type: 'comment_card',
    rarity: 'common',
    commentCardKind: 'emoji',
    commentCardDecor: '🌸 🍡 ✨',
    commentCardAccent: 'text-pink-300',
    commentCardStyle:
      'bg-gradient-to-l from-rose-950/45 via-[#110c14] to-pink-950/30 border border-rose-400/25',
    commentCardBadge: '🌸 ساكورا',
    animeOrigin: 'تصميم أساسي',
  },
  {
    id: 'cc_ramen_ichi',
    name: 'بطاقة إيشيراكو رامين',
    desc: 'بطاقة مرحة ودافئة لعشاق النينجا والرامن الساخن بإيموجي أيقونية.',
    type: 'comment_card',
    rarity: 'good',
    commentCardKind: 'emoji',
    commentCardDecor: '🍜 🍥 🔥',
    commentCardAccent: 'text-amber-300',
    commentCardStyle:
      'bg-gradient-to-l from-amber-950/50 via-[#120e09] to-orange-950/35 border border-amber-500/35',
    commentCardBadge: '🍜 رامين كونوها',
    animeOrigin: 'Naruto',
  },
  {
    id: 'cc_thunder_clap',
    name: 'بطاقة وميض الرعد الخاطف',
    desc: 'بطاقة سريعة التوهج مزينة بإيموجي الصواعق لتنفس الرعد.',
    type: 'comment_card',
    rarity: 'epic',
    commentCardKind: 'emoji',
    commentCardDecor: '⚡ 🌩️ 💥',
    commentCardAccent: 'text-yellow-300',
    commentCardStyle:
      'bg-gradient-to-l from-yellow-950/50 via-[#121007] to-amber-950/40 border border-yellow-400/45 shadow-[0_0_16px_rgba(250,204,21,0.14)]',
    commentCardBadge: '⚡ تنفس الرعد',
    animeOrigin: 'Kimetsu no Yaiba',
  },

  // --- 2. بطاقات بالرموز (Symbol / Emblem Cards) ---
  {
    id: 'cc_leaf_scroll',
    name: 'لفافة الشينوبي المختومة',
    desc: 'بطاقة ذات رموز نينجا منحوتة وإطار زمردي مستوحى من كونوها.',
    type: 'comment_card',
    rarity: 'cosmic',
    commentCardKind: 'symbol',
    commentCardDecor: 'wind',
    commentCardAccent: 'text-emerald-300',
    commentCardStyle:
      'bg-gradient-to-l from-emerald-950/50 via-[#08120e] to-teal-950/35 border border-emerald-500/35',
    commentCardBadge: '✦ شينوبي كونوها',
    animeOrigin: 'Naruto Shippuden',
  },
  {
    id: 'cc_survey_corps',
    name: 'ختم فيلق الاستطلاع',
    desc: 'بطاقة عسكرية مرمزة بسيوف الحرية وأجنحة الكشافة.',
    type: 'comment_card',
    rarity: 'cosmic',
    commentCardKind: 'symbol',
    commentCardDecor: 'swords',
    commentCardAccent: 'text-amber-300',
    commentCardStyle:
      'bg-gradient-to-l from-amber-950/45 via-[#100e0b] to-stone-900/50 border border-amber-500/40',
    commentCardBadge: '⚔ فيلق الاستطلاع',
    animeOrigin: 'Shingeki no Kyojin',
  },
  {
    id: 'cc_shinigami_seal',
    name: 'رمز المذكرة القوطي',
    desc: 'بطاقة سوداء حادة مرصعة برموز قوطية وجمجمة الشينيغامي.',
    type: 'comment_card',
    rarity: 'cosmic',
    commentCardKind: 'symbol',
    commentCardDecor: 'skull',
    commentCardAccent: 'text-rose-400',
    commentCardStyle:
      'bg-gradient-to-l from-zinc-900 via-[#070709] to-rose-950/45 border border-rose-500/35',
    commentCardBadge: '† الشينيغامي',
    animeOrigin: 'Death Note',
  },

  // --- 3. بطاقات بالرسومات (Illustrated Pattern Cards) ---
  {
    id: 'cc_blood_moon',
    name: 'لوحة القمر القرمزي',
    desc: 'بطاقة مرسومة بغيوم حمراء وقمر دموي ساطع يميز تعليقاتك النقدية.',
    type: 'comment_card',
    rarity: 'cosmic',
    commentCardKind: 'art',
    commentCardDecor: 'crimson_moon',
    commentCardAccent: 'text-rose-300',
    commentCardStyle:
      'bg-gradient-to-l from-rose-950/65 via-[#0d0507] to-red-950/45 border border-rose-500/50 shadow-[0_0_20px_rgba(244,63,94,0.18)]',
    commentCardBadge: 'الأكاتسوكي',
    animeOrigin: 'Naruto - Akatsuki',
  },
  {
    id: 'cc_water_wave_art',
    name: 'رسمة أمواج السياف الهادئة',
    desc: 'زخرفة فنية يابانية لأمواج البحر المتلاطمة بأسلوب أوكيو-إي.',
    type: 'comment_card',
    rarity: 'cosmic',
    commentCardKind: 'art',
    commentCardDecor: 'ukiyo_wave',
    commentCardAccent: 'text-cyan-300',
    commentCardStyle:
      'bg-gradient-to-l from-sky-950/60 via-[#07111a] to-cyan-950/45 border border-cyan-400/40 shadow-[0_0_18px_rgba(34,211,238,0.14)]',
    commentCardBadge: 'تنفس الماء',
    animeOrigin: 'Kimetsu no Yaiba',
  },
  {
    id: 'cc_shadow_spires_art',
    name: 'لوحة عرش الظلال',
    desc: 'رسومات هندسية لأبراج الظلال الأرجوانية المتصاعدة لعاهل الظلال.',
    type: 'comment_card',
    rarity: 'cosmic',
    commentCardKind: 'art',
    commentCardDecor: 'shadow_spires',
    commentCardAccent: 'text-violet-300',
    commentCardStyle:
      'bg-gradient-to-l from-violet-950/65 via-[#090612] to-indigo-950/50 border border-violet-500/45 shadow-[0_0_20px_rgba(139,92,246,0.2)]',
    commentCardBadge: 'Arise',
    animeOrigin: 'Solo Leveling',
  },

  // --- 4. بطاقات بالتأثيرات (Animated FX Cards) ---
  {
    id: 'cc_unlimited_void',
    name: 'بطاقة مجال اللانهاية الفضائية',
    desc: 'تأثير سديم كوني متحرك وبريق أزرق وبنفسجي عميق يجذب الأنظار فوراً.',
    type: 'comment_card',
    rarity: 'cosmic',
    commentCardKind: 'fx',
    commentCardDecor: 'nebula_glow',
    commentCardAccent: 'text-indigo-300',
    commentCardStyle:
      'bg-gradient-to-l from-indigo-950/65 via-purple-950/45 to-sky-950/50 border border-indigo-400/50 shadow-[0_0_22px_rgba(99,102,241,0.22)]',
    commentCardBadge: '∞ مجال اللانهاية',
    animeOrigin: 'Jujutsu Kaisen',
  },
  {
    id: 'cc_cyber_prism_fx',
    name: 'بطاقة المنشور السيبراني',
    desc: 'تأثير انعكاس ضوئي وخطوط مسح مستقبلية بألوان السيان والماجنتا.',
    type: 'comment_card',
    rarity: 'legendary',
    commentCardKind: 'fx',
    commentCardDecor: 'cyber_scan',
    commentCardAccent: 'text-fuchsia-300',
    commentCardStyle:
      'bg-gradient-to-l from-fuchsia-950/55 via-[#0d0814] to-cyan-950/45 border border-fuchsia-400/45 shadow-[0_0_20px_rgba(232,121,249,0.2)]',
    commentCardBadge: '◈ سايبر بانك',
    animeOrigin: 'Cyberpunk Edgerunners',
  },
  {
    id: 'cc_gear_fifth',
    name: 'بطاقة الجير الخامس المتألقة',
    desc: 'أفخم بطاقة تعليق؛ تأثير بريق ذهبي متموج مع هالة سحب الجوي بوي.',
    type: 'comment_card',
    rarity: 'cosmic',
    commentCardKind: 'fx',
    commentCardDecor: 'golden_shimmer',
    commentCardAccent: 'text-amber-300',
    commentCardStyle:
      'bg-gradient-to-l from-yellow-950/60 via-purple-950/45 to-rose-950/50 border border-yellow-400/55 shadow-[0_0_26px_rgba(250,204,21,0.26)]',
    commentCardBadge: '☀ Nika Gear 5',
    animeOrigin: 'One Piece',
  },
  // --- 38 Brand-New Unique Comment Cards (Total: 50 unique cards) ---
  // Emoji (9 new)
  {
    id: 'cc_coffee_break',
    name: 'بطاقة قهوة أنتيكو',
    desc: 'أجواء مقهى دافئة وهادئة لنقاشات منتصف الليل.',
    type: 'comment_card',
    rarity: 'common',
    commentCardKind: 'emoji',
    commentCardDecor: '☕ 🍪 🌙',
    commentCardAccent: 'text-amber-200',
    commentCardStyle: 'bg-gradient-to-l from-stone-900/90 via-[#14100d] to-amber-950/40 border border-amber-700/35',
    commentCardBadge: '☕ أنتيـكو',
    animeOrigin: 'Tokyo Ghoul',
  },
  {
    id: 'cc_peanuts_spy',
    name: 'بطاقة الفول السوداني السرية',
    desc: 'بطاقة لطيفة مستوحاة من آنيا والمهام العائلية السرية.',
    type: 'comment_card',
    rarity: 'good',
    commentCardKind: 'emoji',
    commentCardDecor: '🥜 ⭐ 🕵️',
    commentCardAccent: 'text-pink-300',
    commentCardStyle: 'bg-gradient-to-l from-pink-950/45 via-[#120d10] to-rose-950/35 border border-pink-400/35',
    commentCardBadge: '🥜 واكو واكو',
    animeOrigin: 'SPY×FAMILY',
  },
  {
    id: 'cc_straw_hat_feast',
    name: 'بطاقة وليمة طاقم القراصنة',
    desc: 'حيوية البحر ومغامرات الجراند لاين بطابع مرح.',
    type: 'comment_card',
    rarity: 'rare',
    commentCardKind: 'emoji',
    commentCardDecor: '🍖 ☠️ 🌊',
    commentCardAccent: 'text-orange-300',
    commentCardStyle: 'bg-gradient-to-l from-orange-950/50 via-[#120c09] to-sky-950/40 border border-orange-400/40',
    commentCardBadge: '🍖 ناكامـا',
    animeOrigin: 'One Piece',
  },
  {
    id: 'cc_strawberry_milk',
    name: 'بطاقة حليب الفراولة',
    desc: 'لمسة ساخرة خفيفة لعشاق الكوميديا اليابانية.',
    type: 'comment_card',
    rarity: 'good',
    commentCardKind: 'emoji',
    commentCardDecor: '🍓 🥛 🍡',
    commentCardAccent: 'text-rose-200',
    commentCardStyle: 'bg-gradient-to-l from-rose-900/40 via-[#150c12] to-sky-950/30 border border-rose-300/30',
    commentCardBadge: '🍓 يوروزويا',
    animeOrigin: 'Gintama',
  },
  {
    id: 'cc_dragon_balls_7',
    name: 'بطاقة كرات التنين السبع',
    desc: 'سبع كرات مضيئة تستدعي شينرون في كل نقاش.',
    type: 'comment_card',
    rarity: 'epic',
    commentCardKind: 'emoji',
    commentCardDecor: '🟠 🐉 ✨',
    commentCardAccent: 'text-amber-300',
    commentCardStyle: 'bg-gradient-to-l from-orange-950/60 via-[#140e07] to-amber-950/45 border border-amber-400/45',
    commentCardBadge: '🐉 شينرون',
    animeOrigin: 'Dragon Ball',
  },
  {
    id: 'cc_apothecary_tea',
    name: 'بطاقة أعشاب القصر الإمبراطوري',
    desc: 'أجواء الغموض والطب الشرقي بإيموجي هادئة.',
    type: 'comment_card',
    rarity: 'rare',
    commentCardKind: 'emoji',
    commentCardDecor: '🍵 🌿 🏮',
    commentCardAccent: 'text-emerald-300',
    commentCardStyle: 'bg-gradient-to-l from-emerald-950/50 via-[#09120f] to-lime-950/35 border border-emerald-400/35',
    commentCardBadge: '🍵 القصر الداخلي',
    animeOrigin: 'Kusuriya no Hitorigoto',
  },
  {
    id: 'cc_soccer_fire',
    name: 'بطاقة الهدف الحاسم',
    desc: 'حماس الملاعب وركلات المرمى الخارقة.',
    type: 'comment_card',
    rarity: 'rare',
    commentCardKind: 'emoji',
    commentCardDecor: '⚽ 🔥 🎯',
    commentCardAccent: 'text-sky-300',
    commentCardStyle: 'bg-gradient-to-l from-blue-950/55 via-[#070d18] to-cyan-950/40 border border-blue-400/40',
    commentCardBadge: '⚽ هداف',
    animeOrigin: 'Blue Lock',
  },
  {
    id: 'cc_volleyball_spike',
    name: 'بطاقة الضربة السريعة',
    desc: 'طيران الغراب فوق الشبكة بلمسة رياضية دافئة.',
    type: 'comment_card',
    rarity: 'good',
    commentCardKind: 'emoji',
    commentCardDecor: '🏐 🦅 ⚡',
    commentCardAccent: 'text-orange-300',
    commentCardStyle: 'bg-gradient-to-l from-amber-950/50 via-[#120e0a] to-zinc-900/60 border border-orange-500/35',
    commentCardBadge: '🏐 كاراسونو',
    animeOrigin: 'Haikyuu!!',
  },
  {
    id: 'cc_ghost_gamer',
    name: 'بطاقة تحدي الليل',
    desc: 'بطاقة لعشاق الألعاب والخيال العلمي.',
    type: 'comment_card',
    rarity: 'common',
    commentCardKind: 'emoji',
    commentCardDecor: '🎮 👾 🔮',
    commentCardAccent: 'text-purple-300',
    commentCardStyle: 'bg-gradient-to-l from-purple-950/50 via-[#0d0a16] to-indigo-950/40 border border-purple-400/30',
    commentCardBadge: '🎮 لاعب',
    animeOrigin: 'تصميم أصلي',
  },
  // Symbol (10 new)
  {
    id: 'cc_berserk_brand',
    name: 'بطاقة وسم المقاتل',
    desc: 'رموز حديدية قاتمة وسيوف ثقيلة لمن لا يستسلم.',
    type: 'comment_card',
    rarity: 'cosmic',
    commentCardKind: 'symbol',
    commentCardDecor: 'swords',
    commentCardAccent: 'text-red-400',
    commentCardStyle: 'bg-gradient-to-l from-red-950/60 via-[#0c0607] to-zinc-950 border border-red-600/45',
    commentCardBadge: '⚔ السياف الأسود',
    animeOrigin: 'Berserk',
  },
  {
    id: 'cc_geass_eye',
    name: 'بطاقة عين الجياس',
    desc: 'رمز العين البنفسجية لمن يخطط لكل خطوة بدقة.',
    type: 'comment_card',
    rarity: 'legendary',
    commentCardKind: 'symbol',
    commentCardDecor: 'eye',
    commentCardAccent: 'text-fuchsia-300',
    commentCardStyle: 'bg-gradient-to-l from-fuchsia-950/55 via-[#100814] to-rose-950/40 border border-fuchsia-400/45',
    commentCardBadge: '◈ زيرو',
    animeOrigin: 'Code Geass',
  },
  {
    id: 'cc_hunter_crown',
    name: 'بطاقة رخصة الصياد الذهبية',
    desc: 'تاج الفخامة لعشاق المغامرات والتحليل العميق.',
    type: 'comment_card',
    rarity: 'epic',
    commentCardKind: 'symbol',
    commentCardDecor: 'crown',
    commentCardAccent: 'text-amber-300',
    commentCardStyle: 'bg-gradient-to-l from-emerald-950/55 via-[#0a120d] to-amber-950/40 border border-amber-400/45',
    commentCardBadge: '♛ صياد',
    animeOrigin: 'Hunter × Hunter',
  },
  {
    id: 'cc_flame_hashira',
    name: 'بطاقة إرادة اللهب',
    desc: 'أشعل قلبك بلهب متقد في كل رد ومراجعة.',
    type: 'comment_card',
    rarity: 'legendary',
    commentCardKind: 'symbol',
    commentCardDecor: 'flame',
    commentCardAccent: 'text-orange-400',
    commentCardStyle: 'bg-gradient-to-l from-orange-950/60 via-[#160906] to-red-950/50 border border-orange-500/50',
    commentCardBadge: '🔥 هاشيرا اللهب',
    animeOrigin: 'Kimetsu no Yaiba',
  },
  {
    id: 'cc_moon_breathing',
    name: 'بطاقة سكون القمر',
    desc: 'هلال فضي هادئ على خلفية كحلية عميقة.',
    type: 'comment_card',
    rarity: 'rare',
    commentCardKind: 'symbol',
    commentCardDecor: 'moon',
    commentCardAccent: 'text-indigo-200',
    commentCardStyle: 'bg-gradient-to-l from-indigo-950/55 via-[#090915] to-slate-900/70 border border-indigo-400/35',
    commentCardBadge: '☾ ليلي',
    animeOrigin: 'تصميم أصلي',
  },
  {
    id: 'cc_alchemist_shield',
    name: 'بطاقة قانون التبادل المتكافئ',
    desc: 'درع خيميائي ذهبي لعشاق الأعمال المتقنة.',
    type: 'comment_card',
    rarity: 'epic',
    commentCardKind: 'symbol',
    commentCardDecor: 'shield',
    commentCardAccent: 'text-yellow-300',
    commentCardStyle: 'bg-gradient-to-l from-amber-950/50 via-[#110e0a] to-red-950/35 border border-amber-500/40',
    commentCardBadge: '⛨ الكيميائي',
    animeOrigin: 'Fullmetal Alchemist',
  },
  {
    id: 'cc_volt_pikachu',
    name: 'بطاقة الصدمة الكهربائية',
    desc: 'خطوط برق حادة لمناقشات حماسية وسريعة.',
    type: 'comment_card',
    rarity: 'good',
    commentCardKind: 'symbol',
    commentCardDecor: 'zap',
    commentCardAccent: 'text-yellow-300',
    commentCardStyle: 'bg-gradient-to-l from-yellow-950/45 via-[#12110a] to-zinc-900/60 border border-yellow-400/35',
    commentCardBadge: '⚡ برق',
    animeOrigin: 'تصميم أصلي',
  },
  {
    id: 'cc_angel_feather',
    name: 'بطاقة ريشة المسافر',
    desc: 'هدوء أبيض سماوي مستوحى من الرسائل والذكريات.',
    type: 'comment_card',
    rarity: 'rare',
    commentCardKind: 'symbol',
    commentCardDecor: 'feather',
    commentCardAccent: 'text-sky-200',
    commentCardStyle: 'bg-gradient-to-l from-sky-950/50 via-[#0a1017] to-indigo-950/35 border border-sky-300/35',
    commentCardBadge: '✦ ذكريات',
    animeOrigin: 'Violet Evergarden',
  },
  {
    id: 'cc_sun_knight',
    name: 'بطاقة شمس الظهيرة',
    desc: 'شمس ساطعة تعكس القوة والفخر في التعليقات.',
    type: 'comment_card',
    rarity: 'epic',
    commentCardKind: 'symbol',
    commentCardDecor: 'sun',
    commentCardAccent: 'text-amber-300',
    commentCardStyle: 'bg-gradient-to-l from-amber-900/50 via-[#150f06] to-yellow-950/45 border border-amber-300/45',
    commentCardBadge: '☀ الفخر',
    animeOrigin: 'Nanatsu no Taizai',
  },
  {
    id: 'cc_rose_heart',
    name: 'بطاقة نبض الشوجو',
    desc: 'رمز قلب ناعم بدرجات الكرز والوردي الدافئ.',
    type: 'comment_card',
    rarity: 'common',
    commentCardKind: 'symbol',
    commentCardDecor: 'heart',
    commentCardAccent: 'text-pink-300',
    commentCardStyle: 'bg-gradient-to-l from-pink-950/45 via-[#140a10] to-fuchsia-950/30 border border-pink-400/30',
    commentCardBadge: '♥ رومانس',
    animeOrigin: 'تصميم أصلي',
  },
  // Art (10 new using our new SVG layers!)
  {
    id: 'cc_kyoto_torii',
    name: 'لوحة بوابة توري القرمزية',
    desc: 'بوابة معبد ياباني أحمر أمام قرص شمس غاربة.',
    type: 'comment_card',
    rarity: 'legendary',
    commentCardKind: 'art',
    commentCardDecor: 'torii_gate',
    commentCardAccent: 'text-red-300',
    commentCardStyle: 'bg-gradient-to-l from-red-950/60 via-[#120808] to-orange-950/40 border border-red-400/45',
    commentCardBadge: '⛩ كيوتو',
    animeOrigin: 'تصميم ياباني',
  },
  {
    id: 'cc_eclipse_horizon',
    name: 'لوحة أفق الكسوف الأسود',
    desc: 'حلقة كسوف قرمزية معلقة فوق سماء مظلمة.',
    type: 'comment_card',
    rarity: 'cosmic',
    commentCardKind: 'art',
    commentCardDecor: 'eclipse_ring',
    commentCardAccent: 'text-rose-300',
    commentCardStyle: 'bg-gradient-to-l from-rose-950/65 via-[#070507] to-zinc-950 border border-rose-500/50',
    commentCardBadge: '◉ الكسوف',
    animeOrigin: 'Berserk',
  },
  {
    id: 'cc_nordic_aurora',
    name: 'لوحة شفق الشمال الساحر',
    desc: 'جبال صامتة يزينها شفق زمردي سماوي.',
    type: 'comment_card',
    rarity: 'legendary',
    commentCardKind: 'art',
    commentCardDecor: 'aurora_peaks',
    commentCardAccent: 'text-teal-300',
    commentCardStyle: 'bg-gradient-to-l from-teal-950/60 via-[#071115] to-sky-950/45 border border-teal-400/45',
    commentCardBadge: '✦ فينلاند',
    animeOrigin: 'Vinland Saga',
  },
  {
    id: 'cc_bamboo_zen',
    name: 'لوحة غابة الخيزران الهادئة',
    desc: 'سيقان خيزران خضراء تعكس روح الساموراي المتزن.',
    type: 'comment_card',
    rarity: 'rare',
    commentCardKind: 'art',
    commentCardDecor: 'bamboo_grove',
    commentCardAccent: 'text-emerald-300',
    commentCardStyle: 'bg-gradient-to-l from-emerald-950/55 via-[#07100c] to-teal-950/35 border border-emerald-400/35',
    commentCardBadge: '✧ زِن',
    animeOrigin: 'Vagabond',
  },
  {
    id: 'cc_lotus_serenity',
    name: 'لوحة بركة اللوتس الوردية',
    desc: 'زهرة لوتس متفتحة فوق ماء سماوي ناعم.',
    type: 'comment_card',
    rarity: 'rare',
    commentCardKind: 'art',
    commentCardDecor: 'lotus_pond',
    commentCardAccent: 'text-pink-200',
    commentCardStyle: 'bg-gradient-to-l from-pink-950/45 via-[#0b0e17] to-sky-950/40 border border-pink-300/35',
    commentCardBadge: '❀ لوتس',
    animeOrigin: 'تصميم أصلي',
  },
  {
    id: 'cc_imperial_torii',
    name: 'لوحة الضريح الذهبي',
    desc: 'تباين دافئ لبوابة توري مع توهج العنبر الذهبي.',
    type: 'comment_card',
    rarity: 'epic',
    commentCardKind: 'art',
    commentCardDecor: 'torii_gate',
    commentCardAccent: 'text-amber-300',
    commentCardStyle: 'bg-gradient-to-l from-amber-950/60 via-[#140e06] to-red-950/40 border border-amber-400/45',
    commentCardBadge: '⛩ معبد',
    animeOrigin: 'Jujutsu Kaisen',
  },
  {
    id: 'cc_midnight_wave',
    name: 'لوحة أمواج الليل الكحلي',
    desc: 'تيار بحري عميق مستوحى من هدوء ما بعد المعركة.',
    type: 'comment_card',
    rarity: 'epic',
    commentCardKind: 'art',
    commentCardDecor: 'ukiyo_wave',
    commentCardAccent: 'text-blue-200',
    commentCardStyle: 'bg-gradient-to-l from-blue-950/65 via-[#050914] to-indigo-950/50 border border-blue-400/40',
    commentCardBadge: '≈ المد الهادئ',
    animeOrigin: 'One Piece',
  },
  {
    id: 'cc_blood_spires',
    name: 'لوحة أبراج الدماء القرمزية',
    desc: 'أبراج شاهقة تحت سماء أرجوانية قانية.',
    type: 'comment_card',
    rarity: 'legendary',
    commentCardKind: 'art',
    commentCardDecor: 'shadow_spires',
    commentCardAccent: 'text-rose-300',
    commentCardStyle: 'bg-gradient-to-l from-rose-950/60 via-[#12060c] to-purple-950/50 border border-rose-400/45',
    commentCardBadge: '⛫ القلعة',
    animeOrigin: 'Castlevania',
  },
  {
    id: 'cc_frost_aurora',
    name: 'لوحة قمم الجليد النقية',
    desc: 'أفق أزرق ثلجي ناصع بإيحاء السحر القديم.',
    type: 'comment_card',
    rarity: 'epic',
    commentCardKind: 'art',
    commentCardDecor: 'aurora_peaks',
    commentCardAccent: 'text-sky-200',
    commentCardStyle: 'bg-gradient-to-l from-sky-950/60 via-[#08101a] to-indigo-950/40 border border-sky-300/40',
    commentCardBadge: '❄ فريرن',
    animeOrigin: 'Sousou no Frieren',
  },
  {
    id: 'cc_silver_eclipse',
    name: 'لوحة الخسوف الفضي',
    desc: 'هالة بيضاء فضية تحيط بقمر مظلم فاخر.',
    type: 'comment_card',
    rarity: 'legendary',
    commentCardKind: 'art',
    commentCardDecor: 'eclipse_ring',
    commentCardAccent: 'text-slate-200',
    commentCardStyle: 'bg-gradient-to-l from-slate-800/70 via-[#08090d] to-zinc-900 border border-slate-300/45',
    commentCardBadge: '○ خسوف',
    animeOrigin: 'تصميم أصلي',
  },
  // Animated FX (9 new using our new FX layers!)
  {
    id: 'cc_steins_matrix',
    name: 'بطاقة عدّاد خط الزمن',
    desc: 'شبكة خضراء رقمية تنبض بتقلبات الخط الزمني.',
    type: 'comment_card',
    rarity: 'legendary',
    commentCardKind: 'fx',
    commentCardDecor: 'emerald_matrix',
    commentCardAccent: 'text-emerald-300',
    commentCardStyle: 'bg-gradient-to-l from-emerald-950/60 via-[#06110c] to-lime-950/40 border border-emerald-400/45 shadow-[0_0_20px_rgba(16,185,129,0.2)]',
    commentCardBadge: '1.048596',
    animeOrigin: 'Steins;Gate',
  },
  {
    id: 'cc_kaiju_matrix',
    name: 'بطاقة شبكة الدفاع الثامن',
    desc: 'تأثير مسح زمردي سماوي بطابع الخيال العلمي العسكري.',
    type: 'comment_card',
    rarity: 'epic',
    commentCardKind: 'fx',
    commentCardDecor: 'emerald_matrix',
    commentCardAccent: 'text-cyan-300',
    commentCardStyle: 'bg-gradient-to-l from-teal-950/60 via-[#061012] to-cyan-950/45 border border-cyan-400/40',
    commentCardBadge: '◈ الكايجو 8',
    animeOrigin: 'Kaiju No. 8',
  },
  {
    id: 'cc_hellfire_ember',
    name: 'بطاقة جمر الجحيم المتطاير',
    desc: 'شرارات نار متوهجة تطفو خلف تعليقك.',
    type: 'comment_card',
    rarity: 'legendary',
    commentCardKind: 'fx',
    commentCardDecor: 'crimson_ember',
    commentCardAccent: 'text-orange-300',
    commentCardStyle: 'bg-gradient-to-l from-orange-950/65 via-[#160806] to-rose-950/50 border border-orange-400/50 shadow-[0_0_22px_rgba(249,115,22,0.24)]',
    commentCardBadge: '✦ جمر',
    animeOrigin: 'Fire Force',
  },
  {
    id: 'cc_sukuna_ember',
    name: 'بطاقة الضريح الخبيث',
    desc: 'تأثير جمر قرمزي داكن يجسد هيبة ملك اللعنات.',
    type: 'comment_card',
    rarity: 'cosmic',
    commentCardKind: 'fx',
    commentCardDecor: 'crimson_ember',
    commentCardAccent: 'text-rose-300',
    commentCardStyle: 'bg-gradient-to-l from-red-950/75 via-[#110407] to-zinc-950 border border-red-500/55 shadow-[0_0_24px_rgba(225,29,72,0.28)]',
    commentCardBadge: '⛩ الضريح',
    animeOrigin: 'Jujutsu Kaisen',
  },
  {
    id: 'cc_absolute_frost',
    name: 'بطاقة الصقيع المطلق',
    desc: 'بلورات ثلجية تلمع بهالة سماوية ناصعة.',
    type: 'comment_card',
    rarity: 'epic',
    commentCardKind: 'fx',
    commentCardDecor: 'frost_crystals',
    commentCardAccent: 'text-cyan-200',
    commentCardStyle: 'bg-gradient-to-l from-sky-950/65 via-[#07111a] to-cyan-950/50 border border-cyan-300/45 shadow-[0_0_20px_rgba(56,189,248,0.2)]',
    commentCardBadge: '❄ صقيع',
    animeOrigin: 'تصميم أصلي',
  },
  {
    id: 'cc_winter_monarch',
    name: 'بطاقة بلورات الشتاء الملكي',
    desc: 'انهمار ثلجي بارد وأناقة فضية زرقاء.',
    type: 'comment_card',
    rarity: 'legendary',
    commentCardKind: 'fx',
    commentCardDecor: 'frost_crystals',
    commentCardAccent: 'text-sky-200',
    commentCardStyle: 'bg-gradient-to-l from-indigo-950/65 via-[#080e1a] to-sky-900/50 border border-sky-300/50 shadow-[0_0_22px_rgba(125,211,252,0.22)]',
    commentCardBadge: '✧ جليد',
    animeOrigin: 'Bleach - Rukia',
  },
  {
    id: 'cc_starlight_idol',
    name: 'بطاقة نجوم المسرح',
    desc: 'تأثير بريق نجمي متلألئ بدرجات البنفسجي والوردي.',
    type: 'comment_card',
    rarity: 'epic',
    commentCardKind: 'fx',
    commentCardDecor: 'starfield',
    commentCardAccent: 'text-pink-200',
    commentCardStyle: 'bg-gradient-to-l from-fuchsia-950/60 via-[#120818] to-purple-950/50 border border-pink-400/45 shadow-[0_0_20px_rgba(244,114,182,0.2)]',
    commentCardBadge: '★ نجمة',
    animeOrigin: 'Oshi no Ko',
  },
  {
    id: 'cc_orv_starstream',
    name: 'بطاقة تيار النجوم',
    desc: 'هالة سديم فضي ليلي من عالم القارئ العليم.',
    type: 'comment_card',
    rarity: 'cosmic',
    commentCardKind: 'fx',
    commentCardDecor: 'nebula_glow',
    commentCardAccent: 'text-slate-200',
    commentCardStyle: 'bg-gradient-to-l from-slate-900 via-[#080b14] to-indigo-950/60 border border-slate-200/45 shadow-[0_0_24px_rgba(226,232,240,0.2)]',
    commentCardBadge: '✦ الكوكبة',
    animeOrigin: 'Omniscient Reader',
  },
  {
    id: 'cc_neon_arcade',
    name: 'بطاقة الأركيد الليلية',
    desc: 'أضواء مسح كهربائية بطابع الثمانينات المستقبلي.',
    type: 'comment_card',
    rarity: 'rare',
    commentCardKind: 'fx',
    commentCardDecor: 'cyber_scan',
    commentCardAccent: 'text-cyan-300',
    commentCardStyle: 'bg-gradient-to-l from-cyan-950/55 via-[#070a14] to-violet-950/50 border border-cyan-400/40',
    commentCardBadge: '◈ أركيد',
    animeOrigin: 'تصميم أصلي',
  },
  // --- 3 Ultra-Exclusive Collectible Showcase Comment Cards (VIP-Only & Real-Money-Only) ---
  {
    id: 'cc_vip_obsidian_royal',
    name: 'بطاقة العرش الملكي',
    desc: 'تصميم الأوبسيديان الأسود والذهب المنصهر مع تاج ملكي وزوايا مذهبة — حصرية لأعضاء VIP فقط.',
    type: 'comment_card',
    rarity: 'cosmic',
    commentCardKind: 'fx',
    commentCardDecor: 'golden_shimmer',
    commentCardDesign: 'obsidian_royal',
    commentCardAccent: 'text-amber-300',
    commentCardStyle: 'bg-gradient-to-l from-amber-950/55 via-[#070609] to-zinc-950 border border-amber-400/55 shadow-[0_0_24px_rgba(251,191,36,0.22)]',
    commentCardBadge: '♛ عرش',
    animeOrigin: 'مجموعة VIP الملكية',
  },
  {
    id: 'cc_paid_phoenix_scroll',
    name: 'مخطوطة العنقاء الذهبية',
    desc: 'أجنحة لهب العنقاء المنسابة وزخارف نارية ذهبية تؤطر تعليقك بفخامة — شراء مباشر حصري فقط.',
    type: 'comment_card',
    rarity: 'cosmic',
    commentCardKind: 'fx',
    commentCardDecor: 'crimson_ember',
    commentCardDesign: 'phoenix_scroll',
    commentCardAccent: 'text-orange-300',
    commentCardStyle: 'bg-gradient-to-l from-rose-950/60 via-[#120605] to-orange-950/55 border border-orange-400/55 shadow-[0_0_24px_rgba(249,115,22,0.24)]',
    commentCardBadge: '✦ عنقاء',
    animeOrigin: 'إصدار الأساطير',
  },
  {
    id: 'cc_paid_leviathan_tide',
    name: 'لوحة ليفياثان الأعماق',
    desc: 'أمواج تنين بحري مضيئة وختم رمح ثلاثي ولآلئ سماوية — شراء مباشر حصري فقط.',
    type: 'comment_card',
    rarity: 'cosmic',
    commentCardKind: 'fx',
    commentCardDecor: 'nebula_glow',
    commentCardDesign: 'leviathan_tide',
    commentCardAccent: 'text-cyan-300',
    commentCardStyle: 'bg-gradient-to-l from-cyan-950/65 via-[#040c18] to-blue-950/60 border border-cyan-400/55 shadow-[0_0_24px_rgba(34,211,238,0.24)]',
    commentCardBadge: '❖ أعماق',
    animeOrigin: 'إصدار الأساطير',
  },
];

// Tactical Boosters & Consumables (kept accessible and fairly calibrated)
const baseBoosters: StoreItem[] = [
  {
    id: 'boost_xp_24h',
    name: 'جرعة مضاعفة الخبرة (2x XP)',
    desc: 'تضاعف نقاط الخبرة المكتسبة من مشاهدة الحلقات والألعاب والتعليقات لمدة 24 ساعة.',
    price: 420,
    minLevel: 5,
    type: 'booster',
    rarity: 'rare',
    icon: Zap,
    color: 'text-sky-400',
    boosterKey: 'doubleXpUntil',
    boosterDurationHours: 24,
    popularityIndex: 82.5,
    animeScore: 8.6,
    favoritesCount: 16200,
    valuationGrade: 'A+',
    marketDemand: 'رائج ⚡',
    animeOrigin: 'معززات التدريب المكثف',
  },
  {
    id: 'boost_anticheat_hint',
    name: 'عدسة البصيرة (3 تلميحات)',
    desc: 'تمنحك 3 تلميحات ذكية لاستبعاد إجابتين خاطئتين في اختبارات التحقق من المشاهدة.',
    price: 350,
    minLevel: 5,
    type: 'booster',
    rarity: 'rare',
    icon: Eye,
    color: 'text-rose-400',
    boosterKey: 'antiCheatHintCount',
    boosterAmount: 3,
    popularityIndex: 80.2,
    animeScore: 8.4,
    favoritesCount: 12400,
    valuationGrade: 'A+',
    marketDemand: 'رائج ⚡',
    animeOrigin: 'أدوات الاختبار',
  },
  {
    id: 'boost_streak_shield',
    name: 'درع حماية الستريك الذهبي',
    desc: 'يحمي سلسلة حضورك اليومي (Streak) من الانقطاع تلقائياً ليوم كامل في حال غيابك.',
    price: 480,
    minLevel: 5,
    type: 'booster',
    rarity: 'epic',
    icon: Shield,
    color: 'text-emerald-400',
    boosterKey: 'streakShieldCount',
    boosterAmount: 1,
    popularityIndex: 85.4,
    animeScore: 8.8,
    favoritesCount: 22900,
    valuationGrade: 'S',
    marketDemand: 'نادر 💎',
    animeOrigin: 'ترس الحماية اليومي',
  },
  {
    id: 'boost_coins_24h',
    name: 'تميمة الثروة المضاعفة (2x Coins)',
    desc: 'تمنحك ضعف الكوينز عند إنهاء الحلقات والفوز في تحديات الحلبة لمدة 24 ساعة.',
    price: 680,
    minLevel: 7,
    type: 'booster',
    rarity: 'legendary',
    icon: Gem,
    color: 'text-yellow-400',
    boosterKey: 'doubleCoinsUntil',
    boosterDurationHours: 24,
    popularityIndex: 91.8,
    animeScore: 9.1,
    favoritesCount: 38800,
    valuationGrade: 'SS',
    marketDemand: 'مرتفع جداً 🔥',
    animeOrigin: 'خزانة الكنوز',
  },
  {
    id: 'boost_arena_stamina',
    name: 'حبة السِنزو الخالدة (طاقة الحلبة)',
    desc: 'تستعيد طاقة الحلبة بالكامل وتمنحك +150 XP و +50 نقطة في حلبة الألعاب.',
    price: 950,
    minLevel: 10,
    type: 'booster',
    rarity: 'cosmic',
    icon: Flame,
    color: 'text-amber-400',
    boosterKey: 'staminaRefill',
    boosterAmount: 5,
    popularityIndex: 96.4,
    animeScore: 9.5,
    favoritesCount: 64000,
    valuationGrade: 'SSS+',
    marketDemand: 'مرتفع جداً 🔥',
    animeOrigin: 'Dragon Ball Z - Senzu Bean',
  },
  {
    id: 'boost_xp_6h',
    name: 'جرعة خبرة سريعة (6 ساعات)',
    desc: 'مضاعفة خبرة سريعة مثالية لجلسة مشاهدة أو قراءة واحدة.',
    price: 180,
    minLevel: 5,
    type: 'booster',
    rarity: 'common',
    icon: Zap,
    color: 'text-cyan-300',
    boosterKey: 'doubleXpUntil',
    boosterDurationHours: 6,
    popularityIndex: 74.5,
    animeScore: 8.1,
    favoritesCount: 8400,
    valuationGrade: 'A',
    marketDemand: 'مستقر ✨',
    animeOrigin: 'معززات سريعة',
  },
  {
    id: 'boost_xp_72h',
    name: 'إكسير الخبرة الملكي (72 ساعة)',
    desc: 'مضاعفة XP لمدة 3 أيام متواصلة للأنمي والمانجا معاً.',
    price: 980,
    minLevel: 12,
    type: 'booster',
    rarity: 'legendary',
    icon: Zap,
    color: 'text-indigo-300',
    boosterKey: 'doubleXpUntil',
    boosterDurationHours: 72,
    popularityIndex: 92.2,
    animeScore: 9.2,
    favoritesCount: 41000,
    valuationGrade: 'SS',
    marketDemand: 'مرتفع جداً 🔥',
    animeOrigin: 'معززات النخبة',
  },
  {
    id: 'boost_coins_6h',
    name: 'تعويذة الكوينز السريعة (6 ساعات)',
    desc: 'مضاعفة كوينز الحلقات والفصول لجلسة مركّزة.',
    price: 260,
    minLevel: 5,
    type: 'booster',
    rarity: 'good',
    icon: Gem,
    color: 'text-amber-300',
    boosterKey: 'doubleCoinsUntil',
    boosterDurationHours: 6,
    popularityIndex: 79.0,
    animeScore: 8.4,
    favoritesCount: 11200,
    valuationGrade: 'A+',
    marketDemand: 'رائج ⚡',
    animeOrigin: 'خزانة الكنوز',
  },
  {
    id: 'boost_coins_72h',
    name: 'ختم الثروة الإمبراطوري (72 ساعة)',
    desc: 'مضاعفة الكوينز لثلاثة أيام كاملة — مثالي لعطلة نهاية الأسبوع.',
    price: 1450,
    minLevel: 15,
    type: 'booster',
    rarity: 'cosmic',
    icon: Gem,
    color: 'text-yellow-300',
    boosterKey: 'doubleCoinsUntil',
    boosterDurationHours: 72,
    popularityIndex: 95.8,
    animeScore: 9.4,
    favoritesCount: 52000,
    valuationGrade: 'SSS+',
    marketDemand: 'مرتفع جداً 🔥',
    animeOrigin: 'خزانة الكنوز',
  },
  {
    id: 'boost_shield_pack3',
    name: 'حزمة 3 دروع لحماية الستريك',
    desc: 'ثلاثة دروع اقتصادية تحمي سلسلتك اليومية طوال الشهر.',
    price: 1250,
    minLevel: 8,
    type: 'booster',
    rarity: 'epic',
    icon: Shield,
    color: 'text-emerald-300',
    boosterKey: 'streakShieldCount',
    boosterAmount: 3,
    popularityIndex: 88.6,
    animeScore: 8.9,
    favoritesCount: 28400,
    valuationGrade: 'S',
    marketDemand: 'نادر 💎',
    animeOrigin: 'ترس الحماية اليومي',
  },
  {
    id: 'boost_hint_pack10',
    name: 'حقيبة 10 تلميحات بصيرة',
    desc: 'عشرة تلميحات لاختبارات التحقق بسعر موفّر مقارنة بالشراء الفردي.',
    price: 890,
    minLevel: 8,
    type: 'booster',
    rarity: 'epic',
    icon: Eye,
    color: 'text-pink-300',
    boosterKey: 'antiCheatHintCount',
    boosterAmount: 10,
    popularityIndex: 84.9,
    animeScore: 8.6,
    favoritesCount: 19300,
    valuationGrade: 'S',
    marketDemand: 'رائج ⚡',
    animeOrigin: 'أدوات الاختبار',
  },
  {
    id: 'boost_shield_pack5',
    name: 'خزنة 5 دروع ستريك (VIP)',
    desc: 'أفضل صفقة لحماية الستريك لمدة طويلة — مخصصة لأعضاء VIP.',
    price: 1850,
    minLevel: 10,
    type: 'booster',
    rarity: 'cosmic',
    icon: Shield,
    color: 'text-amber-300',
    boosterKey: 'streakShieldCount',
    boosterAmount: 5,
    vipOnly: true,
    popularityIndex: 94.1,
    animeScore: 9.3,
    favoritesCount: 44800,
    valuationGrade: 'SS',
    marketDemand: 'نادر 💎',
    animeOrigin: 'مزايا VIP',
  },
];

const baseTitles: Partial<StoreItem>[] = [
  {
    id: 'title_common_1',
    name: 'المبتدئ',
    desc: 'بداية رحلتك في عالم الأنمي.',
    price: 0,
    type: 'title',
    rarity: 'common',
    color: 'text-neutral-400',
    bg: 'bg-black/40',
    border: 'border-neutral-900',
    icon: Shield,
    animeOrigin: 'رتب الأوتاكو',
  },
  {
    id: 'title_good_1',
    name: 'المتابع',
    desc: 'لمن يواظب على المشاهدة والتفاعل.',
    price: 0,
    type: 'title',
    rarity: 'good',
    color: 'text-green-400',
    bg: 'bg-black/60',
    border: 'border-neutral-800',
    icon: Star,
    animeOrigin: 'مجتمع النقاش',
  },
  {
    id: 'title_good_2',
    name: 'الناقد',
    desc: 'تقييمات دقيقة وآراء موزونة.',
    price: 0,
    type: 'title',
    rarity: 'good',
    color: 'text-cyan-400',
    bg: 'bg-black/70',
    border: 'border-cyan-950',
    icon: Palette,
    animeOrigin: 'نخبة النقاد',
  },
  {
    id: 'title_good_3',
    name: 'المكتشف',
    desc: 'باحث دائم عن الروائع المخفية.',
    price: 0,
    type: 'title',
    rarity: 'good',
    color: 'text-sky-400',
    bg: 'bg-black/70',
    border: 'border-sky-950',
    icon: Compass,
    animeOrigin: 'رحالة الأنمي',
  },
  {
    id: 'title_rare_1',
    name: 'ظل الليل',
    desc: 'حضور هادئ وبصمة واثقة.',
    price: 0,
    type: 'title',
    rarity: 'rare',
    color: 'text-indigo-300',
    bg: 'bg-black/80',
    border: 'border-indigo-950',
    icon: Moon,
    animeOrigin: 'عالم الظلال',
  },
  {
    id: 'title_rare_2',
    name: 'لهيب العزم',
    desc: 'شغف متجدد لا يعرف الفتور.',
    price: 0,
    type: 'title',
    rarity: 'rare',
    color: 'text-amber-400',
    bg: 'bg-black/80',
    border: 'border-amber-950',
    icon: Flame,
    animeOrigin: 'إرادة الشونين',
  },
  {
    id: 'title_1',
    name: 'سيد الظل',
    desc: 'هيبة غامضة تفرض احترامها.',
    price: 0,
    type: 'title',
    rarity: 'epic',
    color: 'text-purple-400',
    bg: 'bg-black',
    border: 'border-neutral-800',
    icon: Moon,
    animeOrigin: 'Eminence in Shadow',
  },
  {
    id: 'title_2',
    name: 'إمبراطور النار',
    desc: 'طاقة مشتعلة وإصرار لا يلين.',
    price: 0,
    type: 'title',
    rarity: 'epic',
    color: 'text-orange-400',
    bg: 'bg-black',
    border: 'border-neutral-800',
    icon: Flame,
    animeOrigin: 'One Piece - Ace',
  },
  {
    id: 'title_3',
    name: 'الشبح',
    desc: 'نادر وخفي، يترك أثراً بصمت.',
    price: 0,
    type: 'title',
    rarity: 'epic',
    color: 'text-slate-300',
    bg: 'bg-black',
    border: 'border-neutral-800',
    icon: Ghost,
    animeOrigin: 'Phantom Troupe',
  },
  {
    id: 'title_epic_4',
    name: 'النصل الحر',
    desc: 'حسم سريع وأسلوب لا يُجارى.',
    price: 0,
    type: 'title',
    rarity: 'epic',
    color: 'text-emerald-300',
    bg: 'bg-black',
    border: 'border-neutral-800',
    icon: Wind,
    animeOrigin: 'عالم السيافين',
  },
  {
    id: 'title_epic_5',
    name: 'فارس الفجر',
    desc: 'طليعة المخلصين في كل موسم.',
    price: 0,
    type: 'title',
    rarity: 'epic',
    color: 'text-amber-300',
    bg: 'bg-black',
    border: 'border-neutral-800',
    icon: Sun,
    animeOrigin: 'فرسان الفجر',
  },
  {
    id: 'title_9',
    name: 'شينوبي S',
    desc: 'خبرة قتالية وقدرات استثنائية.',
    price: 0,
    type: 'title',
    rarity: 'legendary',
    color: 'text-emerald-400',
    bg: 'bg-black',
    border: 'border-neutral-800',
    icon: Swords,
    animeOrigin: 'Naruto Shippuden',
  },
  {
    id: 'title_4',
    name: 'سياف الغسق',
    desc: 'شفرة عابرة للأزمنة والبحار.',
    price: 0,
    type: 'title',
    rarity: 'legendary',
    color: 'text-indigo-400',
    bg: 'bg-black',
    border: 'border-neutral-800',
    icon: Swords,
    animeOrigin: 'Roronoa Zoro',
  },
  {
    id: 'title_5',
    name: 'إله الدمار',
    desc: 'قوة عارمة تتجاوز الحدود.',
    price: 0,
    type: 'title',
    rarity: 'legendary',
    color: 'text-red-500',
    bg: 'bg-black',
    border: 'border-neutral-800',
    icon: Skull,
    animeOrigin: 'Dragon Ball Super',
  },
  {
    id: 'title_10',
    name: 'صائد العمالقة',
    desc: 'صمود لا يعرف التراجع أمام المستحيل.',
    price: 0,
    type: 'title',
    rarity: 'legendary',
    color: 'text-cyan-400',
    bg: 'bg-black',
    border: 'border-emerald-950',
    icon: Crosshair,
    animeOrigin: 'Attack on Titan',
  },
  {
    id: 'title_leg_6',
    name: 'سيد الرعد',
    desc: 'سرعة خاطفة وحضور مزلزل.',
    price: 0,
    type: 'title',
    rarity: 'legendary',
    color: 'text-sky-400',
    bg: 'bg-black',
    border: 'border-sky-950',
    icon: Zap,
    animeOrigin: 'عواصف القوة',
  },
  {
    id: 'title_leg_7',
    name: 'حارس البوابة',
    desc: 'مخضرم ختم مئات السلاسل.',
    price: 0,
    type: 'title',
    rarity: 'legendary',
    color: 'text-teal-300',
    bg: 'bg-black',
    border: 'border-teal-950',
    icon: Shield,
    animeOrigin: 'حراس الأرشيف',
  },
  {
    id: 'title_6',
    name: 'العتيق',
    desc: 'حامل الشعلة من أعماق التاريخ.',
    price: 0,
    type: 'title',
    rarity: 'cosmic',
    color: 'text-yellow-400',
    bg: 'bg-black',
    border: 'border-neutral-800',
    icon: Sun,
    animeOrigin: 'One Piece',
  },
  {
    id: 'title_8',
    name: 'الهاكي الملكي',
    desc: 'سطوة تهابها الساحات والمنافسون.',
    price: 0,
    type: 'title',
    rarity: 'cosmic',
    color: 'text-red-400',
    bg: 'bg-neutral-950',
    border: 'border-red-900',
    icon: Zap,
    animeOrigin: 'Shanks Red Hair',
  },
  {
    id: 'title_cos_1',
    name: 'تنين النار',
    desc: 'لهيب أسطوري يضيء القمة.',
    price: 0,
    type: 'title',
    rarity: 'cosmic',
    color: 'text-orange-400',
    bg: 'bg-neutral-950',
    border: 'border-orange-950',
    icon: Flame,
    animeOrigin: 'Fairy Tail',
  },
  {
    id: 'title_cos_2',
    name: 'ملك القراصنة',
    desc: 'سيد البحار وذروة الطموح.',
    price: 0,
    type: 'title',
    rarity: 'cosmic',
    color: 'text-amber-300',
    bg: 'bg-neutral-950',
    border: 'border-amber-900',
    icon: Anchor,
    animeOrigin: 'One Piece',
  },
  {
    id: 'title_cos_3',
    name: 'نجم المجرة',
    desc: 'بريق نادر بين كبار المنصة.',
    price: 0,
    type: 'title',
    rarity: 'cosmic',
    color: 'text-violet-300',
    bg: 'bg-neutral-950',
    border: 'border-violet-900',
    icon: Gem,
    animeOrigin: 'نجوم السماء',
  },
  {
    id: 'title_7',
    name: 'أسطورة الأوتاكو',
    desc: 'لمن اعتلى قمة عالم الأنمي والمانجا.',
    price: 0,
    type: 'title',
    rarity: 'cosmic',
    color: 'text-yellow-400',
    bg: 'bg-black',
    border: 'border-neutral-800',
    icon: Crown,
    animeOrigin: 'عرش الأوتاكو',
  },
  {
    id: 'title_god',
    name: 'الماورائي',
    desc: 'الذروة القصوى لمن أتم التحديات الكبرى.',
    price: 0,
    type: 'title',
    rarity: 'cosmic',
    color: 'text-rose-400 font-bold',
    bg: 'bg-black',
    border: 'border-neutral-800',
    icon: Sparkles,
    animeOrigin: 'القمة المطلقة',
  },
];

const baseBadges: Partial<StoreItem>[] = [
  {
    id: 'badge_common_1',
    name: 'البداية الفتية',
    desc: 'رمز المشاركة الأولى والانطلاق في المجتمع.',
    price: 0,
    type: 'badge',
    rarity: 'common',
    color: 'text-neutral-400',
    bg: 'bg-black/50',
    border: 'border-neutral-950',
    icon: Shield,
    animeOrigin: 'وسام الترحيب',
  },
  {
    id: 'badge_good_1',
    name: 'الباحث الذكي',
    desc: 'لمن يستكشف الأعمال ويبني مكتبته.',
    price: 0,
    type: 'badge',
    rarity: 'good',
    color: 'text-amber-500',
    bg: 'bg-black/50',
    border: 'border-neutral-800',
    icon: Search,
    animeOrigin: 'أرشيف المعرفة',
  },
  {
    id: 'badge_1',
    name: 'عين الصقر',
    desc: 'دقة الملاحظة في متابعة النقاشات.',
    price: 0,
    type: 'badge',
    rarity: 'rare',
    color: 'text-amber-500',
    bg: 'bg-black',
    border: 'border-neutral-800',
    icon: Eye,
    animeOrigin: 'One Piece - Mihawk',
  },
  {
    id: 'badge_rare_2',
    name: 'رفيق المانجا',
    desc: 'شغف مستمر ببناء القوائم والأعمال.',
    price: 0,
    type: 'badge',
    rarity: 'rare',
    color: 'text-sky-400',
    bg: 'bg-black',
    border: 'border-neutral-800',
    icon: BookOpen,
    animeOrigin: 'مكتبة المانجا',
  },
  {
    id: 'badge_2',
    name: 'قلب شجاع',
    desc: 'مواظبة متواصلة وحماس يومي لا يتوقف.',
    price: 0,
    type: 'badge',
    rarity: 'epic',
    color: 'text-rose-500',
    bg: 'bg-black',
    border: 'border-neutral-800',
    icon: Heart,
    animeOrigin: 'إرادة الأبطال',
  },
  {
    id: 'badge_3',
    name: 'سيد الحلبة',
    desc: 'لمحاربي حلبة الذكاء والتحديات.',
    price: 0,
    type: 'badge',
    rarity: 'epic',
    color: 'text-fuchsia-500',
    bg: 'bg-black',
    border: 'border-neutral-800',
    icon: Ghost,
    animeOrigin: 'ساحة الذكاء',
  },
  {
    id: 'badge_epic_4',
    name: 'ميزان النقاد',
    desc: 'تقييمات فاعلة ترشد باقي المتابعين.',
    price: 0,
    type: 'badge',
    rarity: 'epic',
    color: 'text-indigo-400',
    bg: 'bg-black',
    border: 'border-neutral-800',
    icon: Star,
    animeOrigin: 'مجلس النقد',
  },
  {
    id: 'badge_5',
    name: 'الجوتسو السري',
    desc: 'إتقان النقاشات والمشاركة المؤثرة.',
    price: 0,
    type: 'badge',
    rarity: 'legendary',
    color: 'text-teal-400',
    bg: 'bg-black',
    border: 'border-neutral-800',
    icon: Wind,
    animeOrigin: 'Naruto Shippuden',
  },
  {
    id: 'badge_4',
    name: 'الشارينغان',
    desc: 'توصيات معتمدة وتفاعل يلهم الجميع.',
    price: 0,
    type: 'badge',
    rarity: 'legendary',
    color: 'text-red-500',
    bg: 'bg-black',
    border: 'border-red-950',
    icon: Eye,
    animeOrigin: 'Naruto - Itachi Uchiha',
  },
  {
    id: 'badge_leg_3',
    name: 'روح المجتمع',
    desc: 'حضور لامع يحصد الإعجاب في التعليقات.',
    price: 0,
    type: 'badge',
    rarity: 'legendary',
    color: 'text-amber-300',
    bg: 'bg-black',
    border: 'border-amber-950',
    icon: Trophy,
    animeOrigin: 'نخبة المجتمع',
  },
  {
    id: 'badge_6',
    name: 'إرادة D',
    desc: 'إنجازات مكتملة عبر مواسم طويلة.',
    price: 0,
    type: 'badge',
    rarity: 'cosmic',
    color: 'text-amber-400',
    bg: 'bg-neutral-950',
    border: 'border-yellow-950',
    icon: Anchor,
    animeOrigin: 'One Piece',
  },
  {
    id: 'badge_cos_2',
    name: 'ختم الأساطير',
    desc: 'وسام المخضرمين وأصحاب السجل الحافل.',
    price: 0,
    type: 'badge',
    rarity: 'cosmic',
    color: 'text-purple-400',
    bg: 'bg-neutral-950',
    border: 'border-purple-950',
    icon: Crown,
    animeOrigin: 'قاعة الخالدين',
  },
];

// Universal popularity-calibrated mapper
const mapCategoryByPopularity = (
  items: any[],
  categoryScaleMultiplier = 1.0
): StoreItem[] => {
  return items.map((item) => {
    const fame = resolveFameProfile(item.name, item.animeOrigin, item._popRatio);
    const tierStart = fame.minPrice;
    const tierEnd = fame.maxPrice;

    // Position smoothly within this fame tier's bracket [tierStart .. tierEnd]
    const withinTierProgress =
      fame.tier === 5
        ? (fame.rankRatio - 0.85) / 0.14
        : fame.tier === 4
        ? (fame.rankRatio - 0.65) / 0.19
        : fame.tier === 3
        ? (fame.rankRatio - 0.45) / 0.19
        : fame.tier === 2
        ? (fame.rankRatio - 0.26) / 0.18
        : (fame.rankRatio - 0.08) / 0.17;

    const clampedLocal = Math.max(0, Math.min(1, withinTierProgress));
    const rawPrice =
      (tierStart + clampedLocal * (tierEnd - tierStart)) * categoryScaleMultiplier;
    const price = Math.max(180, Math.round(rawPrice / 10) * 10);

    const minLevel = Math.max(
      5,
      Math.min(100, Math.round(fame.minLevel + clampedLocal * (fame.maxLevel - fame.minLevel)))
    );

    const valuation = computeItemValuation(fame.rankRatio);

    return {
      ...item,
      price,
      minLevel,
      rarity: valuation.rarity,
      popularityIndex: valuation.popularityIndex,
      animeScore: valuation.animeScore,
      favoritesCount: valuation.favoritesCount,
      valuationGrade: valuation.valuationGrade,
      marketDemand: valuation.marketDemand,
      animeOrigin: item.animeOrigin || item.name,
    } as StoreItem;
  });
};

// Map each category strictly by real franchise/character popularity
const mappedAvatars = mapCategoryByPopularity(baseAvatars, 1.0);
const mappedBanners = mapCategoryByPopularity(baseBanners, 1.0);
const mappedFrames = mapCategoryByPopularity(baseFrames, 0.88);
const mappedCommentCards = mapCategoryByPopularity(baseCommentCards, 0.86);

// Map earned honors (Titles & Badges): free (price: 0), level-gated up to Level 100
const getRarityWeight = (rarity?: StoreRarity): number => {
  if (rarity === 'common') return 1;
  if (rarity === 'good') return 2;
  if (rarity === 'rare') return 3;
  if (rarity === 'epic') return 4;
  if (rarity === 'legendary') return 5;
  if (rarity === 'cosmic') return 6;
  return 1;
};

const honorsList = [...baseTitles, ...baseBadges].sort((a, b) => {
  const rA = getRarityWeight(a.rarity);
  const rB = getRarityWeight(b.rarity);
  if (rA !== rB) return rA - rB;
  return (a.name || '').localeCompare(b.name || '');
});

const mappedHonors: StoreItem[] = honorsList.map((item, idx) => {
  const ratio = idx / Math.max(1, honorsList.length - 1);
  const level = Math.min(100, Math.floor(6 + ratio * 94));
  const valuation = computeItemValuation(Math.max(0.2, ratio));

  let rarity: StoreRarity = 'common';
  if (level >= 92) rarity = 'cosmic';
  else if (level >= 72) rarity = 'legendary';
  else if (level >= 45) rarity = 'epic';
  else if (level >= 25) rarity = 'rare';
  else if (level >= 12) rarity = 'good';

  return {
    ...(item as StoreItem),
    price: 0,
    minLevel: level,
    rarity,
    popularityIndex: valuation.popularityIndex,
    animeScore: valuation.animeScore,
    favoritesCount: valuation.favoritesCount,
    valuationGrade: valuation.valuationGrade,
    marketDemand: valuation.marketDemand,
    animeOrigin: item.animeOrigin || 'أوسمة الشرف',
  };
});

// Curated standout VIP-only (coin-priced) and Real-Money ($) collectibles.
// Strictly mutually exclusive: 50 VIP-only total (49 here + boost_shield_pack5) & 50 Real-Money-only total.
const CURATED_VIP_ITEMS: Record<string, { price: number; minLevel?: number }> = {
  // Avatars (19 iconic fan favorites)
  av_ani_127691: { price: 2400, minLevel: 10 }, // Satoru Gojou
  av_ani_14: { price: 2100, minLevel: 10 }, // Itachi Uchiha
  av_ani_27: { price: 2000, minLevel: 10 }, // Killua Zoldyck
  av_ani_417: { price: 2150, minLevel: 10 }, // Lelouch Lamperouge
  av_ani_71: { price: 2050, minLevel: 10 }, // L Lawliet
  av_ani_40881: { price: 2000, minLevel: 10 }, // Mikasa Ackerman
  av_ani_87275: { price: 1950, minLevel: 10 }, // Ken Kaneki
  av_ani_85: { price: 2100, minLevel: 10 }, // Kakashi Hatake
  av_ani_176754: { price: 2200, minLevel: 10 }, // Frieren
  av_ani_127222: { price: 1900, minLevel: 10 }, // Mai Sakurajima
  av_ani_88572: { price: 1950, minLevel: 10 }, // Emilia
  av_ani_89334: { price: 1900, minLevel: 10 }, // Arataka Reigen
  av_ani_34470: { price: 2050, minLevel: 10 }, // Kurisu Makise
  av_ani_35252: { price: 2100, minLevel: 10 }, // Rintarou Okabe
  av_ani_120649: { price: 1950, minLevel: 10 }, // Kaguya Shinomiya
  av_ani_28: { price: 2050, minLevel: 10 }, // Kurapika
  av_ani_126824: { price: 2000, minLevel: 10 }, // Maomao
  av_ani_90169: { price: 2150, minLevel: 10 }, // Violet Evergarden
  av_ani_89198: { price: 2100, minLevel: 10 }, // Osamu Dazai
  // Banners (18 cinematic masterpieces)
  ban_ani_110277: { price: 2300, minLevel: 10 }, // Shingeki no Kyojin: The Final Season
  ban_ani_11061: { price: 2000, minLevel: 10 }, // HUNTER×HUNTER (2011)
  ban_ani_1535: { price: 2100, minLevel: 10 }, // DEATH NOTE
  ban_ani_5114: { price: 2150, minLevel: 10 }, // Fullmetal Alchemist: Brotherhood
  ban_ani_1735: { price: 2200, minLevel: 10 }, // NARUTO: Shippuuden
  ban_ani_9253: { price: 2000, minLevel: 10 }, // Steins;Gate
  ban_ani_21827: { price: 2100, minLevel: 10 }, // Violet Evergarden
  ban_ani_21507: { price: 1950, minLevel: 10 }, // Mob Psycho 100
  ban_ani_104578: { price: 2250, minLevel: 10 }, // Shingeki no Kyojin S3 Part 2
  ban_ani_140960: { price: 1950, minLevel: 10 }, // SPY×FAMILY
  ban_ani_20954: { price: 2000, minLevel: 10 }, // Koe no Katachi
  ban_ani_20665: { price: 1950, minLevel: 10 }, // Your Lie in April
  ban_ani_21234: { price: 1900, minLevel: 10 }, // Erased
  ban_ani_101291: { price: 1950, minLevel: 10 }, // Bunny Girl Senpai
  ban_ani_101921: { price: 1950, minLevel: 10 }, // Kaguya-sama
  ban_ani_19815: { price: 2000, minLevel: 10 }, // No Game No Life
  ban_ani_20447: { price: 1900, minLevel: 10 }, // Noragami
  ban_ani_124080: { price: 1900, minLevel: 10 }, // Horimiya
  // Frames (6 — flagship animated SVG crests)
  fr_vip_obsidian_sovereign: { price: 2500, minLevel: 1 }, // عرش الأوبسيديان والذهب
  fr_s_1: { price: 1900, minLevel: 10 }, // أرجوان الرداء (السوسانو)
  fr_3: { price: 2100, minLevel: 10 }, // غضب الهاكي الملكي
  fr_orv_constellation: { price: 2050, minLevel: 10 }, // عقد الكوكبة الفضية
  fr_egypt_gold: { price: 2000, minLevel: 10 }, // فرعون الذهب
  fr_octagon_gold: { price: 1950, minLevel: 10 }, // المثمّن الذهبي
  // Comment Cards (6 — ornate collectible cards)
  cc_vip_obsidian_royal: { price: 2400, minLevel: 1 }, // بطاقة العرش الملكي
  cc_unlimited_void: { price: 2200, minLevel: 10 }, // بطاقة مجال اللانهاية الفضائية
  cc_eclipse_horizon: { price: 2100, minLevel: 10 }, // لوحة أفق الكسوف الأسود
  cc_steins_matrix: { price: 1950, minLevel: 10 }, // بطاقة عدّاد خط الزمن
  cc_shinigami_seal: { price: 1950, minLevel: 10 }, // ختم الشينيغامي
  cc_blood_moon: { price: 2000, minLevel: 10 }, // قمر الدم القرمزي
};

const CURATED_REAL_MONEY_ITEMS: Record<string, { realPriceLabel: string }> = {
  // Avatars (19 mega-icons)
  av_ani_45627: { realPriceLabel: '$2' }, // Levi
  av_ani_40: { realPriceLabel: '$2.5' }, // Luffy Monkey
  av_ani_40882: { realPriceLabel: '$2.5' }, // Eren Yeager
  av_ani_62: { realPriceLabel: '$2.5' }, // Zoro Roronoa
  av_ani_422: { realPriceLabel: '$3' }, // Guts
  av_ani_137080: { realPriceLabel: '$2.5' }, // Makima
  av_ani_10138: { realPriceLabel: '$2' }, // Thorfinn Karlsefni
  av_ani_17: { realPriceLabel: '$2.5' }, // Naruto Uzumaki
  av_ani_126071: { realPriceLabel: '$2' }, // Tanjirou Kamado
  av_ani_80: { realPriceLabel: '$2' }, // Light Yagami
  av_ani_127212: { realPriceLabel: '$2' }, // Yuuji Itadori
  av_ani_130102: { realPriceLabel: '$2' }, // Denji
  av_ani_137079: { realPriceLabel: '$2' }, // Power
  av_ani_89616: { realPriceLabel: '$2' }, // Shigeo Kageyama
  av_ani_11: { realPriceLabel: '$2.5' }, // Edward Elric
  av_ani_89220: { realPriceLabel: '$2' }, // Shouto Todoroki
  av_ani_88892: { realPriceLabel: '$2' }, // Katsuki Bakugou
  av_ani_126635: { realPriceLabel: '$2' }, // Megumi Fushiguro
  av_ani_88575: { realPriceLabel: '$2' }, // Rem
  // Banners (18 blockbuster covers)
  ban_ani_113415: { realPriceLabel: '$2.5' }, // Jujutsu Kaisen
  ban_ani_21: { realPriceLabel: '$3' }, // ONE PIECE
  ban_ani_16498: { realPriceLabel: '$2.5' }, // Shingeki no Kyojin
  ban_ani_101922: { realPriceLabel: '$2.5' }, // Kimetsu no Yaiba
  ban_ani_127230: { realPriceLabel: '$2.5' }, // Chainsaw Man
  ban_ani_20605: { realPriceLabel: '$2' }, // Tokyo Ghoul
  ban_ani_21087: { realPriceLabel: '$2' }, // One Punch Man
  ban_ani_21519: { realPriceLabel: '$2' }, // Kimi no Na wa.
  ban_ani_20: { realPriceLabel: '$2' }, // NARUTO
  ban_ani_21459: { realPriceLabel: '$2' }, // Boku no Hero Academia
  ban_ani_20958: { realPriceLabel: '$2' }, // Shingeki no Kyojin S2
  ban_ani_11757: { realPriceLabel: '$2' }, // Sword Art Online
  ban_ani_99147: { realPriceLabel: '$2.5' }, // Shingeki no Kyojin S3
  ban_ani_21856: { realPriceLabel: '$1.5' }, // Boku no Hero Academia 2
  ban_ani_101759: { realPriceLabel: '$2' }, // Yakusoku no Neverland
  ban_ani_20464: { realPriceLabel: '$2' }, // Haikyuu!!
  ban_ani_97940: { realPriceLabel: '$2' }, // Black Clover
  ban_ani_101348: { realPriceLabel: '$2.5' }, // Vinland Saga
  // Frames (7 — flagship animated SVG crests)
  fr_paid_cosmic_phoenix: { realPriceLabel: '$3.5' }, // أجنحة العنقاء الكونية
  fr_paid_abyss_leviathan: { realPriceLabel: '$3.5' }, // تاج ليفياثان الأعماق
  fr_10: { realPriceLabel: '$2.5' }, // مجد ملك القراصنة الذهبي
  fr_5: { realPriceLabel: '$3' }, // الغريزة الكونية سداسية الأضلاع
  fr_berserk_eclipse: { realPriceLabel: '$2.5' }, // وشم الكسوف الحديدي
  fr_new_plasma_hex: { realPriceLabel: '$2.5' }, // السداسي البلازمي
  fr_hexagon_ruby: { realPriceLabel: '$2' }, // السداسي الياقوتي
  // Comment Cards (6 — ornate collectible cards)
  cc_paid_phoenix_scroll: { realPriceLabel: '$3.5' }, // مخطوطة العنقاء الذهبية
  cc_paid_leviathan_tide: { realPriceLabel: '$3.5' }, // لوحة ليفياثان الأعماق
  cc_gear_fifth: { realPriceLabel: '$3' }, // بطاقة الجير الخامس المتألقة
  cc_sukuna_ember: { realPriceLabel: '$2.5' }, // بطاقة الضريح الخبيث
  cc_orv_starstream: { realPriceLabel: '$2.5' }, // بطاقة تيار النجوم
  cc_cyber_prism_fx: { realPriceLabel: '$2.5' }, // منشور السايبر
};

export const STORE_ITEMS: StoreItem[] = [
  ...mappedAvatars,
  ...mappedBanners,
  ...mappedFrames,
  ...mappedCommentCards,
  ...baseBoosters,
  ...mappedHonors,
].map((item) => {
  const vipCfg = CURATED_VIP_ITEMS[item.id];
  const paidCfg = CURATED_REAL_MONEY_ITEMS[item.id];
  // Strictly mutually exclusive: Real-Money-only items never carry vipOnly or adTrialEligible.
  if (paidCfg) {
    return {
      ...item,
      vipOnly: false,
      price: 0,
      realPriceLabel: paidCfg.realPriceLabel,
      adTrialEligible: false,
    };
  }
  // Strictly mutually exclusive: VIP-only items never carry realPriceLabel or adTrialEligible.
  if (vipCfg) {
    return {
      ...item,
      vipOnly: true,
      realPriceLabel: undefined,
      adTrialEligible: false,
      price: vipCfg.price,
      ...(vipCfg.minLevel ? { minLevel: vipCfg.minLevel } : {}),
    };
  }
  return item;
});

// Default store order: Starter/accessible progression first, then ascending price & popularity
export const STORE_ITEMS_SORTED = [...STORE_ITEMS].sort((a, b) => {
  const lvlA = a.minLevel || 5;
  const lvlB = b.minLevel || 5;
  if (lvlA !== lvlB) return lvlA - lvlB;
  return a.price - b.price;
});

// Deterministic Daily Flash Deals (modest 15%-25% discounts, never slashing flagship SSS+, VIP, or real-money items)
export function getDailyFlashDeals(allItems: StoreItem[] = STORE_ITEMS_SORTED): {
  item: StoreItem;
  originalPrice: number;
  discountedPrice: number;
  discountPercent: number;
}[] {
  const todayStr = new Date().toISOString().split('T')[0];
  let seed = 0;
  for (let i = 0; i < todayStr.length; i++) {
    seed = (seed * 31 + todayStr.charCodeAt(i)) % 100000;
  }

  // Keep daily deals focused on well-known mid/upper items (S / A+ / SS), protecting SSS+ prestige, VIP, and real-money pricing
  const eligible = allItems.filter(
    (i) =>
      i.price >= 400 &&
      !i.vipOnly &&
      !i.realPriceLabel &&
      i.valuationGrade !== 'SSS+' &&
      i.type !== 'title' &&
      i.type !== 'badge'
  );
  if (eligible.length === 0) return [];

  const deals: {
    item: StoreItem;
    originalPrice: number;
    discountedPrice: number;
    discountPercent: number;
  }[] = [];

  const usedIds = new Set<string>();
  const discountOptions = [15, 20, 25];

  for (let slot = 0; slot < 4; slot++) {
    const idx = (seed + slot * 97) % eligible.length;
    const candidate = eligible[idx];
    if (candidate && !usedIds.has(candidate.id)) {
      usedIds.add(candidate.id);
      const discountPercent = discountOptions[(seed + slot) % discountOptions.length];
      const discountedPrice = Math.max(
        180,
        Math.round((candidate.price * (100 - discountPercent)) / 1000) * 10
      );
      deals.push({
        item: candidate,
        originalPrice: candidate.price,
        discountedPrice,
        discountPercent,
      });
    }
  }

  return deals;
}

export function isBadgeUnlocked(badgeId: string, userData: any): boolean {
  if (!userData) return false;
  if (Array.isArray(userData.purchasedItems) && userData.purchasedItems.includes(badgeId)) {
    return true;
  }
  const level = userData.level || 1;

  const badgeItem = STORE_ITEMS.find((i) => i.id === badgeId);
  const requiredLevel = badgeItem?.minLevel || 6;

  if (level < requiredLevel) return false;

  const commentsCount = userData.commentsCount || 0;
  const ratingsCount = userData.ratingsCount || 0;
  const streakDays = userData.streakDays || 0;
  const aiGamesPoints = userData.aiGamesPoints || 0;
  const likesReceived = userData.likesReceived || 0;
  const approvedRecommendationsCount = userData.approvedRecommendationsCount || 0;
  const completedAnimeCount = userData.completedAnimeCount || 0;
  const completedMangaCount = userData.completedMangaCount || 0;
  const totalCompletedWorks = completedAnimeCount + completedMangaCount;
  const totalEpisodesWatched = userData.totalEpisodesWatched || 0;
  const totalChaptersRead = userData.totalChaptersRead || 0;
  const listCount = userData.listCount || 0;

  switch (badgeId) {
    case 'badge_common_1':
      return commentsCount >= 1;
    case 'badge_good_1':
      return ratingsCount >= 1 || listCount >= 3 || totalChaptersRead >= 5;
    case 'badge_1':
      return commentsCount >= 5;
    case 'badge_rare_2':
      return listCount >= 5 || totalChaptersRead >= 15;
    case 'badge_2':
      return streakDays >= 7;
    case 'badge_3':
      return aiGamesPoints >= 100;
    case 'badge_epic_4':
      return ratingsCount >= 5;
    case 'badge_5':
      return commentsCount >= 15;
    case 'badge_4':
      return likesReceived >= 3 || approvedRecommendationsCount >= 1;
    case 'badge_leg_3':
      return likesReceived >= 15 || commentsCount >= 30;
    case 'badge_6':
      return totalCompletedWorks >= 5 || totalEpisodesWatched >= 40 || totalChaptersRead >= 80;
    case 'badge_cos_2':
      return totalCompletedWorks >= 15 || totalEpisodesWatched >= 120 || totalChaptersRead >= 250;
    default:
      return true;
  }
}

export function getBadgeRequirementDesc(badgeId: string): string {
  const badgeItem = STORE_ITEMS.find((i) => i.id === badgeId);
  const requiredLevel = badgeItem?.minLevel || 6;

  const baseDesc = (() => {
    switch (badgeId) {
      case 'badge_common_1':
        return 'كتابة تعليق واحد على الأقل';
      case 'badge_good_1':
        return 'إرسال تقييم واحد، وجود 3 أعمال بالقائمة، أو قراءة 5 فصول مانجا';
      case 'badge_1':
        return 'نشر 5 تعليقات أو ردود نقاشية في الأنمي أو المانجا';
      case 'badge_rare_2':
        return 'إضافة 5 أعمال لمكتبتك أو قراءة 15 فصلاً';
      case 'badge_2':
        return 'تحقيق سلسلة دخول يومية متتالية لـ 7 أيام بلا انقطاع';
      case 'badge_3':
        return 'إحراز 100 نقطة فما فوق في ساحة ألعاب الأنمي';
      case 'badge_epic_4':
        return 'إرسال 5 تقييمات للأعمال';
      case 'badge_5':
        return 'كتابة ما لا يقل عن 15 تعليقاً فاعلاً';
      case 'badge_4':
        return 'تلقي 3 إعجابات تفاعل، أو قبول توصية لك من المشرفين';
      case 'badge_leg_3':
        return 'نيل 15 إعجاباً أو نشر 30 تعليقاً';
      case 'badge_6':
        return 'إنهاء 5 أعمال (أنمي/مانجا)، مشاهدة 40 حلقة، أو قراءة 80 فصلاً';
      case 'badge_cos_2':
        return 'إنهاء 15 عملاً (أنمي/مانجا)، مشاهدة 120 حلقة، أو قراءة 250 فصلاً';
      default:
        return 'تتطلب تفاعلاً مستمراً وإثبات جدارة في مجتمع الأوتاكو';
    }
  })();

  return `${baseDesc} (المستوى ${requiredLevel})`;
}

export function isTitleUnlocked(item: StoreItem, userData: any): boolean {
  if (!userData) return false;
  if (Array.isArray(userData.purchasedItems) && userData.purchasedItems.includes(item.id)) {
    return true;
  }
  if (item.isCustom) return false;
  const level = userData.level || 1;
  return level >= (item.minLevel || 1);
}

export type BannerStyle = 'classic' | 'split' | 'glass' | 'spotlight';

export type AnimeSliderMode =
  | 'best_season'
  | 'trending_season'
  | 'all_time_best'
  | 'classic_historical'
  | 'custom';

export type MangaSliderMode =
  | 'trending'
  | 'latest'
  | 'manhwa_kr'
  | 'manga_jp'
  | 'manhua_cn'
  | 'custom';

export interface BannerCustomItem {
  _id: string;
  title: string;
  posterUrl: string;
  bannerUrl?: string;
  rating?: number;
  genres?: string[];
  originLabel?: string;
  chaptersCount?: number | null;
  status?: string;
  badgeText?: string;
}

export interface AnimeSectionsVisibility {
  pinnedWorks?: boolean;
  continueWatching: boolean;
  latestEpisodes: boolean;
  trending: boolean;
  currentSeason: boolean;
  topAnime: boolean;
  movies: boolean;
  dubbedAnime: boolean;
  schedule: boolean;
  quotes: boolean;
}

export interface MangaSectionsVisibility {
  pinnedWorks?: boolean;
  continueReading: boolean;
  latestChapters?: boolean;
  trending: boolean;
  latestCatalog: boolean;
}

export interface DualHomeConfig {
  defaultVisitorHome: 'anime' | 'manga';
  enableAnimeHome: boolean;
  enableMangaHome: boolean;
  animeSections: AnimeSectionsVisibility;
  mangaSections: MangaSectionsVisibility;
}

export interface PlatformSliderConfig {
  // Anime Banner
  limit: number;
  season: string;
  sliderMode: AnimeSliderMode;
  animeBannerStyle: BannerStyle;
  customAnime: BannerCustomItem[];
  speed: number;
  globalAnnouncement: string;
  // Manga Banner
  mangaBannerLimit: number;
  mangaSliderMode: MangaSliderMode;
  mangaBannerStyle: BannerStyle;
  customMangaBanner: BannerCustomItem[];
  mangaBannerSpeed: number;
  mangaAnnouncement: string;
  // Dual Homes
  dualHomeConfig: DualHomeConfig;
}

export const DEFAULT_DUAL_HOME_CONFIG: DualHomeConfig = {
  defaultVisitorHome: 'anime',
  enableAnimeHome: true,
  enableMangaHome: true,
  animeSections: {
    pinnedWorks: true,
    continueWatching: true,
    latestEpisodes: true,
    trending: true,
    currentSeason: true,
    topAnime: true,
    movies: true,
    dubbedAnime: true,
    schedule: true,
    quotes: true,
  },
  mangaSections: {
    pinnedWorks: true,
    continueReading: true,
    latestChapters: true,
    trending: true,
    latestCatalog: true,
  },
};

export const DEFAULT_PLATFORM_SLIDER_CONFIG: PlatformSliderConfig = {
  limit: 5,
  season: 'auto',
  sliderMode: 'best_season',
  animeBannerStyle: 'classic',
  customAnime: [],
  speed: 4,
  globalAnnouncement: '',
  mangaBannerLimit: 5,
  mangaSliderMode: 'trending',
  mangaBannerStyle: 'split',
  customMangaBanner: [],
  mangaBannerSpeed: 5,
  mangaAnnouncement: '',
  dualHomeConfig: DEFAULT_DUAL_HOME_CONFIG,
};

export const BANNER_STYLE_OPTIONS: {
  id: BannerStyle;
  label: string;
  description: string;
}[] = [
  {
    id: 'classic',
    label: 'المسرح الكامل',
    description: 'عرض سينمائي موحّد كامل الحافة يندمج بسلاسة مع الشريط العلوي',
  },
  {
    id: 'split',
    label: 'البطاقة التحريرية',
    description: 'غلاف بارز أمام خلفية من عمل الأنمي نفسه بتفاصيل نظيفة',
  },
  {
    id: 'glass',
    label: 'دوار البطاقات الزجاجي',
    description: 'شريط بطاقات عمودية متناسقة مع لمحة من البطاقات المجاورة',
  },
  {
    id: 'spotlight',
    label: 'إطار المعرض',
    description: 'شريط بوسترات عمودية متلاصقة بتمرير أفقي بطيء ومستمر يناسب جميع الشاشات',
  },
];

export function normalizeDualHomeConfig(raw?: Partial<DualHomeConfig> | null): DualHomeConfig {
  return {
    defaultVisitorHome: raw?.defaultVisitorHome === 'manga' ? 'manga' : 'anime',
    enableAnimeHome: raw?.enableAnimeHome !== false,
    enableMangaHome: raw?.enableMangaHome !== false,
    animeSections: {
      ...DEFAULT_DUAL_HOME_CONFIG.animeSections,
      ...(raw?.animeSections || {}),
    },
    mangaSections: {
      ...DEFAULT_DUAL_HOME_CONFIG.mangaSections,
      ...(raw?.mangaSections || {}),
    },
  };
}

export const SLIDER_SETTINGS_CACHE_KEY = 'adminSliderSettings';
export const ANIME_CURATION_CACHE_KEY = 'adminAnimeCuration';
export const MANGA_CURATION_CACHE_KEY = 'adminMangaCuration';

export function readCachedSliderSettings(): Partial<PlatformSliderConfig> | null {
  try {
    const raw = localStorage.getItem(SLIDER_SETTINGS_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed as Partial<PlatformSliderConfig>;
  } catch {
    return null;
  }
}

export function writeCachedSliderSettings(payload: Partial<PlatformSliderConfig> & Record<string, any>): void {
  try {
    localStorage.setItem(SLIDER_SETTINGS_CACHE_KEY, JSON.stringify(payload));
  } catch {}
}

export interface AnimeCurationConfig {
  pinnedAnime: any[];
  hiddenAnime: any[];
}

export interface MangaCurationConfig {
  pinnedManga: any[];
  hiddenManga: any[];
}

export function readCachedAnimeCuration(): AnimeCurationConfig {
  try {
    const raw = localStorage.getItem(ANIME_CURATION_CACHE_KEY);
    if (!raw) return { pinnedAnime: [], hiddenAnime: [] };
    const d = JSON.parse(raw);
    return {
      pinnedAnime: Array.isArray(d?.pinnedAnime) ? d.pinnedAnime : [],
      hiddenAnime: Array.isArray(d?.hiddenAnime) ? d.hiddenAnime : [],
    };
  } catch {
    return { pinnedAnime: [], hiddenAnime: [] };
  }
}

export function writeCachedAnimeCuration(payload: AnimeCurationConfig & Record<string, any>): void {
  try {
    localStorage.setItem(ANIME_CURATION_CACHE_KEY, JSON.stringify(payload));
  } catch {}
}

export function readCachedMangaCuration(): MangaCurationConfig {
  try {
    const raw = localStorage.getItem(MANGA_CURATION_CACHE_KEY);
    if (!raw) return { pinnedManga: [], hiddenManga: [] };
    const d = JSON.parse(raw);
    return {
      pinnedManga: Array.isArray(d?.pinnedManga) ? d.pinnedManga : [],
      hiddenManga: Array.isArray(d?.hiddenManga) ? d.hiddenManga : [],
    };
  } catch {
    return { pinnedManga: [], hiddenManga: [] };
  }
}

export function writeCachedMangaCuration(payload: MangaCurationConfig & Record<string, any>): void {
  try {
    localStorage.setItem(MANGA_CURATION_CACHE_KEY, JSON.stringify(payload));
  } catch {}
}

export interface RankBand {
  title: string;
  tier: number;
  accentClass: string;
}

export interface CalendarSeasonInfo {
  seasonKey: string;
  monthLabel: string;
  seasonLabel: string;
  fullTitle: string;
  daysLeft: number;
  year: number;
  month: number;
}

export interface SeasonTierDef {
  id: string;
  tierIndex: number;
  xpRequired: number;
  title: string;
  desc: string;
  rewardCoins: number;
  rewardModPoints: number;
  isInfiniteBonus?: boolean;
}

export interface LevelMilestoneDef {
  id: string;
  level: number;
  title: string;
  desc: string;
  rewardCoins: number;
  rewardXp: number;
  rewardModPoints: number;
  assetId?: string;
  legacyId?: string;
}

export interface UnboundedAchievementDef {
  id: string;
  track: 'episodes' | 'chapters' | 'completed' | 'library' | 'level' | 'streak' | 'games' | 'social';
  title: string;
  req: string;
  rewardType: 'xp' | 'coins' | 'modPoints';
  rewardVal: number;
  progress: (u: any, animeStats?: any, mangaStats?: any) => number;
  max: number;
  isInfinite?: boolean;
}

const ARABIC_MONTHS = [
  'يناير',
  'فبراير',
  'مارس',
  'أبريل',
  'مايو',
  'يونيو',
  'يوليو',
  'أغسطس',
  'سبتمبر',
  'أكتوبر',
  'نوفمبر',
  'ديسمبر',
];

export const MAX_ACCOUNT_LEVEL = 100;
export const LEVEL_100_PRESTIGE_XP_STEP = 2000;

/**
 * XP requirement curve capped cleanly at Level 100.
 * - Welcoming early levels (Level 1 -> 650 XP) so newcomers progress immediately.
 * - Balanced mid/high growth through Level 99 -> 100.
 * - Once at Level 100, returns the repeating Prestige Gift Chest step (2,000 XP).
 */
export function getRequiredXpForLevel(level: number): number {
  const safeLevel = Math.max(1, Math.floor(Number(level) || 1));
  if (safeLevel >= MAX_ACCOUNT_LEVEL) return LEVEL_100_PRESTIGE_XP_STEP;
  if (safeLevel === 1) return 650;
  return Math.floor(Math.pow(safeLevel, 1.45) * 450) + 500;
}

/**
 * Level-up bonus rewards scaling cleanly up to Level 100.
 */
export function getLevelUpRewards(newLevel: number): { modPoints: number; coins: number } {
  const lvl = Math.min(MAX_ACCOUNT_LEVEL, Math.max(2, Math.floor(Number(newLevel) || 2)));
  const tierFactor = Math.min(20, Math.floor(lvl / 5));
  let modPoints = 50 + tierFactor * 10;
  let coins = 100 + tierFactor * 20;

  if (lvl % 25 === 0) {
    modPoints *= 2;
    coins *= 2;
  } else if (lvl % 10 === 0) {
    modPoints = Math.round(modPoints * 1.5);
    coins = Math.round(coins * 1.5);
  }

  return { modPoints, coins };
}

/**
 * User rank band naming up to Level 100 (Emperor).
 */
export function getRankBand(level: number): RankBand {
  const lvl = Math.min(MAX_ACCOUNT_LEVEL, Math.max(1, Math.floor(Number(level) || 1)));
  if (lvl < 5) return { title: 'مستكشف جديد', tier: 1, accentClass: 'text-sky-400' };
  if (lvl < 15) return { title: 'متابع نشط', tier: 2, accentClass: 'text-emerald-400' };
  if (lvl < 30) return { title: 'منافس الساحة', tier: 3, accentClass: 'text-blue-400' };
  if (lvl < 50) return { title: 'فارس الأوتاكو', tier: 4, accentClass: 'text-purple-400' };
  if (lvl < 75) return { title: 'نخبة العوالم', tier: 5, accentClass: 'text-amber-400' };
  if (lvl < 100) return { title: 'سيد الأرشيف', tier: 6, accentClass: 'text-orange-400' };
  return {
    title: 'إمبراطور الأوتاكو',
    tier: 7,
    accentClass: 'text-rose-400',
  };
}

/**
 * Loyalty multiplier from total consecutive streak days (+5% per 7 days, capped at +100% / 2.0x).
 */
export function getStreakLoyaltyMultiplier(streakDays: number): {
  multiplier: number;
  bonusPercent: number;
} {
  const safeDays = Math.max(0, Math.floor(Number(streakDays) || 0));
  const completedWeeks = Math.floor(safeDays / 7);
  const bonusPercent = Math.min(100, completedWeeks * 5);
  return {
    multiplier: 1 + bonusPercent / 100,
    bonusPercent,
  };
}

/**
 * Evergreen calendar season identifier (rotates automatically every month/year forever).
 */
export function getActiveCalendarSeason(date: Date = new Date()): CalendarSeasonInfo {
  const year = date.getFullYear();
  const monthIdx = date.getMonth(); // 0..11
  const month = monthIdx + 1;
  const seasonKey = `${year}_M${String(month).padStart(2, '0')}`;
  const monthLabel = `${ARABIC_MONTHS[monthIdx]} ${year}`;

  let seasonName = 'شتاء';
  if (month >= 3 && month <= 5) seasonName = 'ربيع';
  else if (month >= 6 && month <= 8) seasonName = 'صيف';
  else if (month >= 9 && month <= 11) seasonName = 'خريف';

  const seasonLabel = `${seasonName} ${year}`;
  const lastDayOfMonth = new Date(year, month, 0).getDate();
  const daysLeft = Math.max(1, lastDayOfMonth - date.getDate() + 1);

  return {
    seasonKey,
    monthLabel,
    seasonLabel,
    fullTitle: `موسم ${seasonLabel} · ${ARABIC_MONTHS[monthIdx]}`,
    daysLeft,
    year,
    month,
  };
}

/**
 * ISO-style Monday-based week key (rotates cleanly across years).
 */
export function getCurrentWeekKey(date: Date = new Date()): string {
  const utc = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((utc.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${utc.getUTCFullYear()}_W${String(weekNo).padStart(2, '0')}`;
}

const BASE_MONTHLY_SEASON_TIERS: Array<{
  xpRequired: number;
  title: string;
  desc: string;
  rewardCoins: number;
  rewardModPoints: number;
}> = [
  { xpRequired: 100, title: 'بداية الموسم', desc: 'اجمع 100 نقطة خبرة خلال هذا الشهر', rewardCoins: 30, rewardModPoints: 15 },
  { xpRequired: 300, title: 'انطلاقة متسارعة', desc: 'اجمع 300 نقطة خبرة خلال هذا الشهر', rewardCoins: 45, rewardModPoints: 20 },
  { xpRequired: 600, title: 'إيقاع ثابت', desc: 'اجمع 600 نقطة خبرة خلال هذا الشهر', rewardCoins: 65, rewardModPoints: 30 },
  { xpRequired: 1000, title: 'متابع متمرس', desc: 'اجمع 1,000 نقطة خبرة خلال هذا الشهر', rewardCoins: 90, rewardModPoints: 40 },
  { xpRequired: 1600, title: 'منتصف الرحلة', desc: 'اجمع 1,600 نقطة خبرة خلال هذا الشهر', rewardCoins: 120, rewardModPoints: 55 },
  { xpRequired: 2400, title: 'تحدي النخبة', desc: 'اجمع 2,400 نقطة خبرة خلال هذا الشهر', rewardCoins: 160, rewardModPoints: 75 },
  { xpRequired: 3400, title: 'حاصد الجوائز', desc: 'اجمع 3,400 نقطة خبرة خلال هذا الشهر', rewardCoins: 210, rewardModPoints: 95 },
  { xpRequired: 4600, title: 'تألق موسمي', desc: 'اجمع 4,600 نقطة خبرة خلال هذا الشهر', rewardCoins: 280, rewardModPoints: 120 },
  { xpRequired: 6000, title: 'وصيف الموسم', desc: 'اجمع 6,000 نقطة خبرة خلال هذا الشهر', rewardCoins: 360, rewardModPoints: 160 },
  { xpRequired: 8000, title: 'تاج الموسم الذهبي', desc: 'اجمع 8,000 نقطة خبرة لإتمام مسار الشهر', rewardCoins: 500, rewardModPoints: 240 },
];

/**
 * Generates the current month's 10 Season Tiers PLUS infinite overflow prestige tiers
 * (+1,500 XP per bonus tier forever until the month ends).
 */
export function buildSeasonTiersForMonth(
  seasonKey: string,
  currentSeasonXp: number,
  claimedTiers: string[] = [],
): SeasonTierDef[] {
  const tiers: SeasonTierDef[] = BASE_MONTHLY_SEASON_TIERS.map((t, idx) => ({
    id: `${seasonKey}_t${idx + 1}`,
    tierIndex: idx + 1,
    ...t,
  }));

  const baseMax = 8000;
  const step = 1500;
  const overflowCount = Math.max(
    1,
    Math.floor(Math.max(0, currentSeasonXp - baseMax) / step) + 2,
  );
  // Also include any higher claimed overflow tier if present
  let highestClaimedOverflow = 0;
  claimedTiers.forEach((cid) => {
    const match = cid.match(new RegExp(`^${seasonKey}_inf_(\\d+)$`));
    if (match) {
      highestClaimedOverflow = Math.max(highestClaimedOverflow, Number(match[1]) || 0);
    }
  });
  const totalOverflow = Math.max(overflowCount, highestClaimedOverflow + 1);

  for (let i = 1; i <= totalOverflow; i++) {
    const xpRequired = baseMax + i * step;
    tiers.push({
      id: `${seasonKey}_inf_${i}`,
      tierIndex: 10 + i,
      xpRequired,
      title: `صندوق الاستمرار الإضافي #${i}`,
      desc: `تجاوز حدود الموسم واجمع ${xpRequired.toLocaleString('en-US')} XP هذا الشهر`,
      rewardCoins: 180 + Math.min(220, i * 20),
      rewardModPoints: 90 + Math.min(110, i * 10),
      isInfiniteBonus: true,
    });
  }

  return tiers;
}

/**
 * Classic cosmetic milestones + level milestone rewards up to Level 100.
 */
export function buildInfiniteLevelMilestones(
  _userLevel: number,
  _claimedMilestones: string[] = [],
): LevelMilestoneDef[] {
  const classicCosmetics: LevelMilestoneDef[] = [
    {
      id: 'season_m1',
      legacyId: 'season_m1',
      level: 5,
      title: 'قلادة الربيع الأسطورية',
      desc: 'شعار حصري + 100 كوينز',
      rewardCoins: 100,
      rewardXp: 80,
      rewardModPoints: 30,
      assetId: 'badge_spring_pennant',
    },
    {
      id: 'season_m2',
      legacyId: 'season_m2',
      level: 12,
      title: 'لقب "ملك التقييم"',
      desc: 'لقب ساطع لملفك + 200 كوينز',
      rewardCoins: 200,
      rewardXp: 150,
      rewardModPoints: 50,
      assetId: 'title_rate_king',
    },
    {
      id: 'season_m3',
      legacyId: 'season_m3',
      level: 22,
      title: 'إطار هالة السايان المتوهجة',
      desc: 'إطار متوهج للحساب + 400 كوينز',
      rewardCoins: 400,
      rewardXp: 250,
      rewardModPoints: 80,
      assetId: 'frame_saiyan_aura',
    },
    {
      id: 'season_m4',
      legacyId: 'season_m4',
      level: 35,
      title: 'خلوة الفضاء الكوزميك المظلم',
      desc: 'مظهر فاخر للحساب + 650 كوينز',
      rewardCoins: 650,
      rewardXp: 400,
      rewardModPoints: 120,
      assetId: 'theme_cosmic_space',
    },
    {
      id: 'season_m5',
      legacyId: 'season_m5',
      level: 50,
      title: 'شعار أوتاكو المليار الأسطوري',
      desc: 'وسام نادر + 1,200 كوينز',
      rewardCoins: 1200,
      rewardXp: 700,
      rewardModPoints: 250,
      assetId: 'badge_billion_otaku',
    },
  ];

  const milestoneLevels: number[] = [3, 8, 15, 20, 30, 40, 60, 75, 90, 100];

  const dynamicNodes: LevelMilestoneDef[] = milestoneLevels.map((lvl) => ({
    id: `lvl_ms_${lvl}`,
    level: lvl,
    title: lvl === 100 ? 'قمة الأساطير · المستوى 100' : `محطة التقدم · المستوى ${lvl}`,
    desc:
      lvl === 100
        ? 'جائزة بلوغ الحد الأقصى للمستوى + فتح صناديق الهيبة المستمرة'
        : `مكافأة الوصول للمستوى ${lvl} في مسيرتك`,
    rewardCoins: 90 + lvl * 10,
    rewardXp: lvl === 100 ? 0 : 80 + lvl * 8,
    rewardModPoints: 30 + lvl * 3,
  }));

  return [...classicCosmetics, ...dynamicNodes].sort((a, b) => a.level - b.level);
}

/**
 * Legacy-compatible + Unbounded Multi-Track Achievements Generator.
 * Preserves all existing achievement IDs while dynamically extending infinitely
 * past any fixed ceiling for both Anime & Manga & Community & Arena.
 */
export function buildUnboundedAchievements(
  userData: any,
  animeStats?: any,
  mangaStats?: any,
): UnboundedAchievementDef[] {
  const epCount = Math.max(
    Number(animeStats?.sumEpisodesFromEntries || 0),
    Number(userData?.totalEpisodesWatched || 0),
  );
  const chCount = Math.max(
    Number(mangaStats?.totalChaptersRead || 0),
    Number(userData?.totalChaptersRead || 0),
  );
  const completedAnime = Math.max(
    Number(animeStats?.completedAnimeCount || 0),
    Number(userData?.completedAnimeCount || 0),
  );
  const completedManga = Math.max(
    Number(mangaStats?.completedMangaCount || 0),
    Number(userData?.completedMangaCount || 0),
  );
  const totalCompleted = completedAnime + completedManga;
  const totalList =
    Math.max(Number(animeStats?.totalListCount || 0), Number(userData?.listCount || 0)) +
    Number(mangaStats?.totalListCount || 0);
  const levelVal = Math.max(1, Number(userData?.level || 1));
  const streakVal = Math.max(0, Number(userData?.streakDays || 0));
  const gamesVal = Math.max(0, Number(userData?.aiGamesPoints || 0));
  const commentsVal = Math.max(0, Number(userData?.commentsCount || 0));
  const likesVal = Math.max(0, Number(userData?.likesReceived || 0));
  const recsVal = Math.max(0, Number(userData?.recommendationsAccepted || 0));

  const list: UnboundedAchievementDef[] = [];

  // Helper to push static milestones + infinite steps past current progress
  const addProgressiveTrack = (config: {
    track: UnboundedAchievementDef['track'];
    baseSteps: Array<{ id: string; max: number; title: string; rewardType: 'xp' | 'coins' | 'modPoints'; rewardVal: number }>;
    currentVal: number;
    infPrefix: string;
    infStep: number;
    infTitle: (n: number) => string;
    reqText: (n: number) => string;
    progressFn: (u: any, a?: any, m?: any) => number;
    rewardFormula: (n: number, idx: number) => { type: 'xp' | 'coins' | 'modPoints'; val: number };
  }) => {
    const claimedSet = new Set<string>(Array.isArray(userData?.claimedAchievements) ? userData.claimedAchievements : []);
    let maxBase = 0;

    config.baseSteps.forEach((step) => {
      maxBase = Math.max(maxBase, step.max);
      list.push({
        id: step.id,
        track: config.track,
        title: step.title,
        req: config.reqText(step.max),
        rewardType: step.rewardType,
        rewardVal: step.rewardVal,
        progress: config.progressFn,
        max: step.max,
      });
    });

    // Generate unbounded infinite steps cleanly beyond currentVal & maxBase
    let highestTargetNeeded = Math.max(maxBase + config.infStep * 2, config.currentVal + config.infStep * 2);
    claimedSet.forEach((cid) => {
      if (cid.startsWith(config.infPrefix)) {
        const val = Number(cid.slice(config.infPrefix.length));
        if (val > 0) highestTargetNeeded = Math.max(highestTargetNeeded, val + config.infStep);
      }
    });

    const startInf = Math.ceil((maxBase + 1) / config.infStep) * config.infStep;
    let idx = 0;
    for (let target = startInf; target <= highestTargetNeeded; target += config.infStep) {
      idx += 1;
      const rew = config.rewardFormula(target, idx);
      list.push({
        id: `${config.infPrefix}${target}`,
        track: config.track,
        title: config.infTitle(target),
        req: config.reqText(target),
        rewardType: rew.type,
        rewardVal: rew.val,
        progress: config.progressFn,
        max: target,
        isInfinite: true,
      });
      if (idx > 60 && target > config.currentVal + config.infStep) break;
    }
  };

  // 1. Account Birth
  list.push({
    id: 'first_login',
    track: 'level',
    title: 'البداية',
    req: 'تسجيل الدخول لأول مرة في المنصة',
    rewardType: 'xp',
    rewardVal: 60,
    progress: (u) => (u ? 1 : 0),
    max: 1,
  });

  // 2. Episodes Watched (Legacy IDs preserved + infinite every 500 eps)
  addProgressiveTrack({
    track: 'episodes',
    currentVal: epCount,
    infPrefix: 'inf_ep_',
    infStep: 500,
    baseSteps: [
      { id: 'watch_1', max: 1, title: 'أول حلقة أنمي', rewardType: 'xp', rewardVal: 50 },
      { id: 'watch_25', max: 25, title: 'متابع وفي', rewardType: 'coins', rewardVal: 35 },
      { id: 'watch_100', max: 100, title: 'مكتشف العوالم', rewardType: 'coins', rewardVal: 120 },
      { id: 'watch_500', max: 500, title: 'سيد المشاهدة', rewardType: 'xp', rewardVal: 1000 },
      { id: 'watch_1000', max: 1000, title: 'إمبراطور المشاهدة', rewardType: 'modPoints', rewardVal: 500 },
    ],
    infTitle: (n) => `أسطورة الحلقات · ${n.toLocaleString('en-US')}`,
    reqText: (n) => `مشاهدة ${n.toLocaleString('en-US')} حلقة أنمي`,
    progressFn: (u, a) => Math.max(Number(a?.sumEpisodesFromEntries || 0), Number(u?.totalEpisodesWatched || 0)),
    rewardFormula: (n, idx) => ({
      type: idx % 2 === 0 ? 'modPoints' : 'coins',
      val: Math.min(2500, Math.round(n * 0.45)),
    }),
  });

  // 3. Manga & Manhwa Chapters Read (New track + infinite every 250 chapters)
  addProgressiveTrack({
    track: 'chapters',
    currentVal: chCount,
    infPrefix: 'inf_ch_',
    infStep: 250,
    baseSteps: [
      { id: 'manga_ch_1', max: 1, title: 'الصفحة الأولى', rewardType: 'xp', rewardVal: 50 },
      { id: 'manga_ch_15', max: 15, title: 'قارئ شغوف', rewardType: 'coins', rewardVal: 30 },
      { id: 'manga_ch_50', max: 50, title: 'غواص المانهوا', rewardType: 'coins', rewardVal: 75 },
      { id: 'manga_ch_150', max: 150, title: 'مكتبة الفصول', rewardType: 'xp', rewardVal: 450 },
      { id: 'manga_ch_500', max: 500, title: 'سيد الحبر والورق', rewardType: 'modPoints', rewardVal: 300 },
    ],
    infTitle: (n) => `موسوعة الفصول · ${n.toLocaleString('en-US')}`,
    reqText: (n) => `قراءة ${n.toLocaleString('en-US')} فصل مانجا أو مانهوا`,
    progressFn: (u, _a, m) => Math.max(Number(m?.totalChaptersRead || 0), Number(u?.totalChaptersRead || 0)),
    rewardFormula: (n, idx) => ({
      type: idx % 2 === 0 ? 'modPoints' : 'coins',
      val: Math.min(2000, Math.round(n * 0.5)),
    }),
  });

  // 4. Library Size (Legacy IDs preserved + infinite every 250 works)
  addProgressiveTrack({
    track: 'library',
    currentVal: totalList,
    infPrefix: 'inf_lib_',
    infStep: 250,
    baseSteps: [
      { id: 'list_1', max: 1, title: 'أول عمل بالقائمة', rewardType: 'xp', rewardVal: 100 },
      { id: 'list_5', max: 5, title: 'جامع الأعمال', rewardType: 'coins', rewardVal: 35 },
      { id: 'list_20', max: 20, title: 'مكتبة متنامية', rewardType: 'modPoints', rewardVal: 50 },
      { id: 'list_50', max: 50, title: 'هاوي الأنمي والمانجا', rewardType: 'coins', rewardVal: 110 },
      { id: 'list_100', max: 100, title: 'مكتبة ضخمة', rewardType: 'xp', rewardVal: 1000 },
      { id: 'list_250', max: 250, title: 'أمين المكتبة', rewardType: 'coins', rewardVal: 220 },
      { id: 'list_500', max: 500, title: 'أرشيف الأساطير', rewardType: 'coins', rewardVal: 360 },
      { id: 'list_1000', max: 1000, title: 'مجمع المجلدات', rewardType: 'modPoints', rewardVal: 1000 },
    ],
    infTitle: (n) => `أمين الأرشيف الأعظم · ${n.toLocaleString('en-US')}`,
    reqText: (n) => `حفظ ${n.toLocaleString('en-US')} عمل في قوائمك (أنمي ومانجا)`,
    progressFn: (u, a, m) =>
      Math.max(Number(a?.totalListCount || 0), Number(u?.listCount || 0)) + Number(m?.totalListCount || 0),
    rewardFormula: (n, idx) => ({
      type: idx % 2 === 0 ? 'modPoints' : 'coins',
      val: Math.min(2500, Math.round(n * 0.8)),
    }),
  });

  // 5. Completed Works (Anime + Manga, legacy IDs preserved + infinite every 250)
  addProgressiveTrack({
    track: 'completed',
    currentVal: totalCompleted,
    infPrefix: 'inf_comp_',
    infStep: 250,
    baseSteps: [
      { id: 'complete_1', max: 1, title: 'البداية الحقيقية', rewardType: 'coins', rewardVal: 25 },
      { id: 'complete_5', max: 5, title: 'متابع متفانٍ', rewardType: 'xp', rewardVal: 200 },
      { id: 'complete_10', max: 10, title: 'مخضرم الأعمال', rewardType: 'xp', rewardVal: 500 },
      { id: 'complete_25', max: 25, title: 'عاشق القصص', rewardType: 'coins', rewardVal: 60 },
      { id: 'complete_50', max: 50, title: 'خاتم العوالم', rewardType: 'coins', rewardVal: 120 },
      { id: 'complete_100', max: 100, title: 'موسوعة حية', rewardType: 'modPoints', rewardVal: 320 },
      { id: 'complete_250', max: 250, title: 'المختم الخارق', rewardType: 'coins', rewardVal: 550 },
      { id: 'complete_500', max: 500, title: 'عميد الأوتاكو', rewardType: 'xp', rewardVal: 5000 },
    ],
    infTitle: (n) => `خاتم الملاحم · ${n.toLocaleString('en-US')}`,
    reqText: (n) => `إنهاء ${n.toLocaleString('en-US')} عمل أنمي أو مانجا بالكامل`,
    progressFn: (u, a, m) =>
      Math.max(Number(a?.completedAnimeCount || 0), Number(u?.completedAnimeCount || 0)) +
      Math.max(Number(m?.completedMangaCount || 0), Number(u?.completedMangaCount || 0)),
    rewardFormula: (n, idx) => ({
      type: idx % 2 === 0 ? 'modPoints' : 'coins',
      val: Math.min(4000, Math.round(n * 2)),
    }),
  });

  // 6. Account Level (Capped strictly at Level 100)
  const levelBaseSteps: Array<{
    id: string;
    max: number;
    title: string;
    rewardType: 'xp' | 'coins' | 'modPoints';
    rewardVal: number;
  }> = [
    { id: 'level_5', max: 5, title: 'الارتقاء الأول', rewardType: 'modPoints', rewardVal: 100 },
    { id: 'level_10', max: 10, title: 'مقاتل ناشئ', rewardType: 'coins', rewardVal: 100 },
    { id: 'level_20', max: 20, title: 'أوتاكو محترف', rewardType: 'coins', rewardVal: 160 },
    { id: 'level_30', max: 30, title: 'قائد فرقة', rewardType: 'xp', rewardVal: 1000 },
    { id: 'level_40', max: 40, title: 'شينوبي مخضرم', rewardType: 'coins', rewardVal: 300 },
    { id: 'level_50', max: 50, title: 'ملك الأنمي', rewardType: 'modPoints', rewardVal: 500 },
    { id: 'level_60', max: 60, title: 'أسطورة حية', rewardType: 'coins', rewardVal: 600 },
    { id: 'level_70', max: 70, title: 'بطل العوالم', rewardType: 'xp', rewardVal: 3000 },
    { id: 'level_80', max: 80, title: 'نصف حاكم', rewardType: 'coins', rewardVal: 1000 },
    { id: 'level_90', max: 90, title: 'حاكم الظلال', rewardType: 'modPoints', rewardVal: 1500 },
    { id: 'level_100', max: 100, title: 'إمبراطور الأنمي (الحد الأقصى)', rewardType: 'coins', rewardVal: 5000 },
  ];
  levelBaseSteps.forEach((step) => {
    list.push({
      id: step.id,
      track: 'level',
      title: step.title,
      req: `الوصول إلى المستوى ${step.max}`,
      rewardType: step.rewardType,
      rewardVal: step.rewardVal,
      progress: (u) => Math.min(MAX_ACCOUNT_LEVEL, Math.max(1, Number(u?.level || 1))),
      max: step.max,
    });
  });

  // 7. Streak Loyalty (Legacy IDs preserved + infinite every 100 days across years!)
  addProgressiveTrack({
    track: 'streak',
    currentVal: streakVal,
    infPrefix: 'inf_streak_',
    infStep: 100,
    baseSteps: [
      { id: 'streak_3', max: 3, title: 'بداية الالتزام', rewardType: 'coins', rewardVal: 20 },
      { id: 'streak_7', max: 7, title: 'أسبوع متواصل', rewardType: 'coins', rewardVal: 60 },
      { id: 'streak_14', max: 14, title: 'أسبوعان من الشغف', rewardType: 'coins', rewardVal: 110 },
      { id: 'streak_30', max: 30, title: 'روح الانضباط', rewardType: 'modPoints', rewardVal: 200 },
      { id: 'streak_100', max: 100, title: 'بطل المئة يوم', rewardType: 'coins', rewardVal: 500 },
      { id: 'streak_365', max: 365, title: 'عام كامل من الأوتاكو', rewardType: 'coins', rewardVal: 2000 },
    ],
    infTitle: (n) => `عهد الوفاء · ${n} يوم`,
    reqText: (n) => `تسجيل حضور وتفاعل ${n} يوم متتالي`,
    progressFn: (u) => Number(u?.streakDays || 0),
    rewardFormula: (n, idx) => ({
      type: idx % 2 === 0 ? 'modPoints' : 'coins',
      val: Math.min(5000, Math.round(n * 4)),
    }),
  });

  // 8. Mini-Games & Arena
  addProgressiveTrack({
    track: 'games',
    currentVal: gamesVal,
    infPrefix: 'inf_games_',
    infStep: 2500,
    baseSteps: [
      { id: 'smart_100', max: 100, title: 'بداية التحدي', rewardType: 'xp', rewardVal: 100 },
      { id: 'smart_500', max: 500, title: 'محارب الساحة', rewardType: 'coins', rewardVal: 55 },
      { id: 'smart', max: 1000, title: 'خبير الألعاب', rewardType: 'coins', rewardVal: 120 },
      { id: 'smart_5000', max: 5000, title: 'سيد الحلبة', rewardType: 'modPoints', rewardVal: 500 },
    ],
    infTitle: (n) => `أسطورة الحلبة · ${n.toLocaleString('en-US')}`,
    reqText: (n) => `حصد ${n.toLocaleString('en-US')} نقطة في الألعاب والساحة`,
    progressFn: (u) => Number(u?.aiGamesPoints || 0),
    rewardFormula: (n, idx) => ({
      type: idx % 2 === 0 ? 'modPoints' : 'coins',
      val: Math.min(2500, Math.round(n * 0.08)),
    }),
  });

  // 9. Community & Social (Comments + Likes + Recommendations)
  addProgressiveTrack({
    track: 'social',
    currentVal: commentsVal,
    infPrefix: 'inf_comm_',
    infStep: 250,
    baseSteps: [
      { id: 'comment_1', max: 1, title: 'صوتك مسموع', rewardType: 'coins', rewardVal: 15 },
      { id: 'comment_10', max: 10, title: 'ناقد فني', rewardType: 'xp', rewardVal: 200 },
      { id: 'comment_50', max: 50, title: 'صانع النقاش', rewardType: 'modPoints', rewardVal: 200 },
      { id: 'comment_200', max: 200, title: 'صوت المجتمع', rewardType: 'coins', rewardVal: 1000 },
    ],
    infTitle: (n) => `منبر المجتمع · ${n.toLocaleString('en-US')}`,
    reqText: (n) => `كتابة ${n.toLocaleString('en-US')} تعليق ومراجعة`,
    progressFn: (u) => Number(u?.commentsCount || 0),
    rewardFormula: (n, idx) => ({
      type: idx % 2 === 0 ? 'modPoints' : 'coins',
      val: Math.min(2500, Math.round(n * 2)),
    }),
  });

  addProgressiveTrack({
    track: 'social',
    currentVal: likesVal,
    infPrefix: 'inf_likes_',
    infStep: 250,
    baseSteps: [
      { id: 'likes_5', max: 5, title: 'حضور لافت', rewardType: 'coins', rewardVal: 25 },
      { id: 'likes_50', max: 50, title: 'نجم المجتمع', rewardType: 'xp', rewardVal: 500 },
      { id: 'likes_200', max: 200, title: 'محبوب الجماهير', rewardType: 'modPoints', rewardVal: 500 },
    ],
    infTitle: (n) => `إعجاب الجماهير · ${n.toLocaleString('en-US')}`,
    reqText: (n) => `الحصول على ${n.toLocaleString('en-US')} إعجاب على مشاركاتك`,
    progressFn: (u) => Number(u?.likesReceived || 0),
    rewardFormula: (n, idx) => ({
      type: idx % 2 === 0 ? 'modPoints' : 'coins',
      val: Math.min(2500, Math.round(n * 2)),
    }),
  });

  addProgressiveTrack({
    track: 'social',
    currentVal: recsVal,
    infPrefix: 'inf_rec_',
    infStep: 50,
    baseSteps: [
      { id: 'rec_1', max: 1, title: 'مرشد الأوتاكو', rewardType: 'coins', rewardVal: 35 },
      { id: 'rec_10', max: 10, title: 'دليل السائلين', rewardType: 'xp', rewardVal: 600 },
      { id: 'rec_50', max: 50, title: 'عراب الترشيحات', rewardType: 'modPoints', rewardVal: 1000 },
    ],
    infTitle: (n) => `مرجع التوصيات · ${n.toLocaleString('en-US')}`,
    reqText: (n) => `قبول ${n.toLocaleString('en-US')} توصية من ترشيحاتك`,
    progressFn: (u) => Number(u?.recommendationsAccepted || 0),
    rewardFormula: (n, idx) => ({
      type: idx % 2 === 0 ? 'modPoints' : 'coins',
      val: Math.min(3000, Math.round(n * 15)),
    }),
  });

  return list;
}

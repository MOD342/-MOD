import React, { useMemo, useState, useEffect } from 'react';
import {
  ChevronRight,
  Award,
  Trophy,
  Zap,
  Gift,
  CheckCircle2,
  Lock,
  Flame,
  Target,
  Star,
  Sparkles,
  Calendar,
  Heart,
  MessageSquare,
  Compass,
  Clock,
  Layers,
  BookOpen,
  Shield,
  Rocket,
  CheckCheck,
  Crown,
  TrendingUp,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useAuth } from '../contexts/AuthContext';
import { doc, getDoc, updateDoc, increment, arrayUnion } from 'firebase/firestore';
import { db } from '../firebase';
import { emitInstantBanner } from '../services/notificationsService';
import { listService, AnimeEntry, computeLibraryStats } from '../services/listService';
import { mangaListService, MangaEntry, computeMangaStats } from '../services/mangaListService';
import {
  awardXP,
  normalizeDailyStats,
  normalizeBoostersTrackers,
  reconcileAllProgressionStats,
} from '../services/gamificationService';
import {
  MAX_ACCOUNT_LEVEL,
  getRequiredXpForLevel,
  getRankBand,
  getStreakLoyaltyMultiplier,
  getActiveCalendarSeason,
  getCurrentWeekKey,
  buildSeasonTiersForMonth,
  buildInfiniteLevelMilestones,
  buildUnboundedAchievements,
  SeasonTierDef,
  LevelMilestoneDef,
  UnboundedAchievementDef,
} from '../utils/progressionEngine';
import ViewportPortal from '../components/ViewportPortal';
import { useDeviceDisplay } from '../hooks/useDeviceDisplay';

type RewardsTab = 'daily_claim' | 'daily_quests' | 'season_pass' | 'achievements';
type AchFilter = 'all' | 'ready' | 'episodes' | 'chapters' | 'progression' | 'community';

interface DailyQuestDef {
  id: string;
  claimKey:
    | 'questWatchClaimed'
    | 'questChapterClaimed'
    | 'questCommentClaimed'
    | 'questRateClaimed'
    | 'questGamesClaimed'
    | 'questXpClaimed';
  title: string;
  desc: string;
  max: number;
  current: number;
  isClaimed: boolean;
  rewardCoins: number;
  rewardXp: number;
  rewardModPoints?: number;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  accentClass: string;
}

interface WeeklyQuestDef {
  id: string;
  title: string;
  desc: string;
  max: number;
  current: number;
  isClaimed: boolean;
  rewardCoins: number;
  rewardXp: number;
  rewardModPoints?: number;
  icon: React.ComponentType<{ size?: number; className?: string }>;
}

interface StarterQuestDef {
  id: string;
  title: string;
  desc: string;
  current: number;
  max: number;
  isClaimed: boolean;
  rewardCoins: number;
  rewardXp: number;
}

export default function RewardsView({ onBack }: { onBack: () => void }) {
  const { user, userData } = useAuth();
  const display = useDeviceDisplay();

  const [activeTab, setActiveTab] = useState<RewardsTab>('daily_claim');
  const [achFilter, setAchFilter] = useState<AchFilter>('all');
  const [achLimit, setAchLimit] = useState(40);
  const [optimisticClaimed, setOptimisticClaimed] = useState<string[]>([]);
  const [claimingId, setClaimingId] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [promoCodeInput, setPromoCodeInput] = useState('');
  const [redeemingPromo, setRedeemingPromo] = useState(false);

  const [animeEntries, setAnimeEntries] = useState<AnimeEntry[]>(
    () => (user?.id ? listService.peekAnimeEntries(user.id) || [] : []),
  );
  const [mangaEntries, setMangaEntries] = useState<MangaEntry[]>(
    () => (user?.id ? mangaListService.peekMangaEntries(user.id) || [] : []),
  );

  useEffect(() => {
    if (!user?.id) return;
    let active = true;
    void reconcileAllProgressionStats(user.id, userData);
    Promise.all([
      listService.getAnimeEntries(user.id).catch(() => []),
      mangaListService.getMangaEntries(user.id).catch(() => []),
    ]).then(([aList, mList]) => {
      if (!active) return;
      setAnimeEntries(aList);
      setMangaEntries(mList);
    });
    return () => {
      active = false;
    };
  }, [user?.id]);

  const animeStats = useMemo(
    () => computeLibraryStats(animeEntries, userData),
    [animeEntries, userData],
  );
  const mangaStats = useMemo(
    () => computeMangaStats(mangaEntries, userData),
    [mangaEntries, userData],
  );

  const isCoinsRestricted = userData?.isCoinsRestricted === true;

  const claimedAchievements = useMemo(() => {
    const serverClaimed: string[] = Array.isArray(userData?.claimedAchievements)
      ? userData.claimedAchievements
      : [];
    return Array.from(new Set([...serverClaimed, ...optimisticClaimed]));
  }, [userData?.claimedAchievements, optimisticClaimed]);

  const showRewardToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  // Core User Progression (Level capped at 100; rewards & gifts continue forever)
  const userLevel = Math.min(MAX_ACCOUNT_LEVEL, Math.max(1, Number(userData?.level || 1)));
  const isMaxLevel = userLevel >= MAX_ACCOUNT_LEVEL;
  const rankBand = useMemo(() => getRankBand(userLevel), [userLevel]);
  const xpNeeded = getRequiredXpForLevel(userLevel);
  const currentXp = Math.max(0, Number(userData?.xp || 0));
  const levelProgress = Math.min(100, Math.max(0, (currentXp / Math.max(1, xpNeeded)) * 100));

  const streakDays = Math.max(0, Number(userData?.streakDays || 0));
  const loyalty = useMemo(() => getStreakLoyaltyMultiplier(streakDays), [streakDays]);
  const streakShieldCount = Math.max(0, Number(userData?.streakShieldCount || 0));

  const nowMs = Date.now();
  const hasDoubleXp = Number(userData?.doubleXpUntil || 0) > nowMs;
  const hasDoubleCoins = Number(userData?.doubleCoinsUntil || 0) > nowMs;

  const totalEpisodesDisplay = Math.max(
    Number(animeStats?.sumEpisodesFromEntries || 0),
    Number(userData?.totalEpisodesWatched || 0),
  );
  const totalChaptersDisplay = Math.max(
    Number(mangaStats?.totalChaptersRead || 0),
    Number(userData?.totalChaptersRead || 0),
  );
  const completedTotalDisplay =
    Math.max(Number(animeStats?.completedAnimeCount || 0), Number(userData?.completedAnimeCount || 0)) +
    Math.max(Number(mangaStats?.completedMangaCount || 0), Number(userData?.completedMangaCount || 0));
  const libraryTotalDisplay =
    Math.max(Number(animeStats?.totalListCount || 0), Number(userData?.listCount || 0)) +
    Number(mangaStats?.totalListCount || 0);

  // Promo Code Redemption
  const handleRedeemPromoCode = async () => {
    if (!user || redeemingPromo) return;
    const cleanCode = promoCodeInput.trim().toUpperCase().replace(/\s+/g, '');
    if (!cleanCode) return;
    setRedeemingPromo(true);
    try {
      const codeRef = doc(db, 'promoCodes', cleanCode);
      const snap = await getDoc(codeRef);
      if (!snap.exists()) {
        showRewardToast('كود الهدية غير صحيح أو غير موجود');
        return;
      }
      const data = snap.data();
      if (!data.active) {
        showRewardToast('هذا الكود متوقف حالياً');
        return;
      }
      const redeemedBy: string[] = Array.isArray(data.redeemedBy) ? data.redeemedBy : [];
      if (redeemedBy.includes(user.id) || (userData?.redeemedPromoCodes || []).includes(cleanCode)) {
        showRewardToast('لقد قمت باستخدام هذا الكود مسبقاً');
        return;
      }
      if ((data.usedCount || 0) >= (data.maxUses || 1)) {
        showRewardToast('انتهت صلاحية الكود لاكتمال العدد المسموح به');
        return;
      }

      const coinsGain = isCoinsRestricted ? 0 : Number(data.rewardCoins || 0);
      const xpGain = Number(data.rewardXp || 0);

      await updateDoc(codeRef, {
        usedCount: (data.usedCount || 0) + 1,
        redeemedBy: arrayUnion(user.id),
      });

      const userRef = doc(db, 'users', user.id);
      const userUpdates: Record<string, any> = {
        redeemedPromoCodes: arrayUnion(cleanCode),
      };
      if (coinsGain > 0) userUpdates.coins = increment(coinsGain);
      await updateDoc(userRef, userUpdates);

      if (xpGain > 0) {
        await awardXP(user.id, xpGain, false, undefined, { suppressToast: true });
      }

      emitInstantBanner({
        title: 'تم تفعيل كود الهدية',
        body: `تم استرداد (${cleanCode}) · +${coinsGain} كوينز و +${xpGain} XP`,
        type: 'reward',
      });

      setPromoCodeInput('');
    } catch (e) {
      console.error(e);
      showRewardToast('تعذر تفعيل الكود حالياً، حاول مجدداً');
    } finally {
      setRedeemingPromo(false);
    }
  };

  // --- TAB 1: DAILY CHECK-IN + LONG-TERM LOYALTY ---
  const todayStr = new Date().toISOString().split('T')[0];
  const hasClaimedCheckInToday = userData?.lastDailyClaim === todayStr;
  const currentDailyStreak = Number(userData?.dailyClaimStreak || 0);
  const claimStreakToShow = hasClaimedCheckInToday
    ? currentDailyStreak
    : currentDailyStreak >= 7
    ? 0
    : currentDailyStreak;

  const dailyCheckInRewards = useMemo(() => {
    const base = [
      { day: 1, coins: 20, xp: 30, special: false },
      { day: 2, coins: 25, xp: 50, special: false },
      { day: 3, coins: 35, xp: 80, special: false },
      { day: 4, coins: 45, xp: 120, special: false },
      { day: 5, coins: 60, xp: 160, special: false },
      { day: 6, coins: 75, xp: 220, special: false },
      { day: 7, coins: 150, xp: 500, special: true },
    ];
    return base.map((b) => ({
      ...b,
      effectiveCoins: Math.round(b.coins * loyalty.multiplier),
      effectiveXp: Math.round(b.xp * loyalty.multiplier),
    }));
  }, [loyalty.multiplier]);

  const handleClaimDailyCheckIn = async () => {
    if (!user || hasClaimedCheckInToday || claimingId === 'check_in') return;
    setClaimingId('check_in');

    let newCycleStreak = 1;
    let shieldConsumedForCheckIn = false;
    const lastClaim = userData?.lastDailyClaim;

    if (lastClaim) {
      const lastClaimDate = new Date(lastClaim);
      const todayDate = new Date(todayStr);
      const diffDays = Math.ceil(Math.abs(todayDate.getTime() - lastClaimDate.getTime()) / 86400000);

      if (diffDays === 1) {
        newCycleStreak = (currentDailyStreak % 7) + 1;
      } else if (diffDays > 1 && diffDays <= 3 && streakShieldCount > 0) {
        newCycleStreak = (currentDailyStreak % 7) + 1;
        shieldConsumedForCheckIn = true;
      } else {
        newCycleStreak = 1;
      }
    }

    const reward = dailyCheckInRewards[newCycleStreak - 1] || dailyCheckInRewards[0];
    const coinsToGrant = isCoinsRestricted ? 0 : reward.effectiveCoins;

    try {
      const userRef = doc(db, 'users', user.id);
      const updateData: Record<string, any> = {
        lastDailyClaim: todayStr,
        dailyClaimStreak: newCycleStreak,
      };
      if (coinsToGrant > 0) {
        updateData.coins = increment(coinsToGrant);
      }
      if (shieldConsumedForCheckIn) {
        updateData.streakShieldCount = increment(-1);
      }
      if (newCycleStreak === 7) {
        updateData.purchasedItems = arrayUnion('title_daily_samurai');
      }

      await updateDoc(userRef, updateData);
      await awardXP(user.id, reward.effectiveXp, false, undefined, { suppressToast: true });

      emitInstantBanner({
        title: `حضور اليوم ${newCycleStreak}`,
        body: `${shieldConsumedForCheckIn ? 'تم تفعيل درع الستريك للحفاظ على سلسلتك · ' : ''}+${coinsToGrant} كوينز و +${reward.effectiveXp} XP`,
        type: 'reward',
      });
    } catch (e) {
      console.error(e);
      showRewardToast('تعذر تسجيل الحضور حالياً');
    } finally {
      setClaimingId(null);
    }
  };

  // --- TAB 2: STARTER JOURNEY + DAILY + WEEKLY QUESTS ---
  const todayStats = useMemo(() => normalizeDailyStats(userData?.dailyStats), [userData?.dailyStats]);
  const normalizedBoosters = useMemo(
    () => normalizeBoostersTrackers(userData?.boosters),
    [userData?.boosters],
  );
  const starterClaimed: string[] = Array.isArray(normalizedBoosters.starterClaimed)
    ? normalizedBoosters.starterClaimed
    : [];

  const starterQuests: StarterQuestDef[] = useMemo(() => {
    const gamesCountEver = Math.max(
      todayStats.gamesPlayed,
      Number(userData?.aiGamesPoints || 0) > 0 ? 1 : 0,
    );
    const interactionsEver =
      Number(userData?.commentsCount || 0) + Number(userData?.ratingsCount || 0) + todayStats.commentsAdded + todayStats.ratingsAdded;

    return [
      {
        id: 'starter_list',
        title: 'ابنِ مكتبتك الأولى',
        desc: 'أضف أول عمل أنمي أو مانجا إلى قائمتك',
        current: Math.min(1, libraryTotalDisplay),
        max: 1,
        isClaimed: starterClaimed.includes('starter_list'),
        rewardCoins: 30,
        rewardXp: 80,
      },
      {
        id: 'starter_watch_read',
        title: 'الخطوة الأولى في العوالم',
        desc: 'شاهد حلقة أنمي واحدة أو اقرأ فصلاً واحداً',
        current: Math.min(1, totalEpisodesDisplay + totalChaptersDisplay),
        max: 1,
        isClaimed: starterClaimed.includes('starter_watch_read'),
        rewardCoins: 35,
        rewardXp: 100,
      },
      {
        id: 'starter_interact',
        title: 'اترك بصمتك في المجتمع',
        desc: 'أضف أول تعليق أو تقييم لأي عمل',
        current: Math.min(1, interactionsEver),
        max: 1,
        isClaimed: starterClaimed.includes('starter_interact'),
        rewardCoins: 25,
        rewardXp: 70,
      },
      {
        id: 'starter_arena',
        title: 'اختبر مهاراتك في الحلبة',
        desc: 'العب أي تحدٍ من تحديات ألعاب الأوتاكو',
        current: Math.min(1, gamesCountEver),
        max: 1,
        isClaimed: starterClaimed.includes('starter_arena'),
        rewardCoins: 35,
        rewardXp: 90,
      },
      {
        id: 'starter_level2',
        title: 'الارتقاء الأول',
        desc: 'صل بحسابك إلى المستوى 2 لفتح رحلتك المستمرة',
        current: Math.min(2, userLevel),
        max: 2,
        isClaimed: starterClaimed.includes('starter_level2'),
        rewardCoins: 60,
        rewardXp: 140,
      },
    ];
  }, [
    libraryTotalDisplay,
    totalEpisodesDisplay,
    totalChaptersDisplay,
    todayStats.gamesPlayed,
    todayStats.commentsAdded,
    todayStats.ratingsAdded,
    userData?.aiGamesPoints,
    userData?.commentsCount,
    userData?.ratingsCount,
    userLevel,
    starterClaimed,
  ]);

  const allStarterClaimed = starterQuests.every((q) => q.isClaimed);
  const claimableStarterQuests = starterQuests.filter((q) => q.current >= q.max && !q.isClaimed);

  const dailyQuests: DailyQuestDef[] = useMemo(
    () => [
      {
        id: 'episodesWatched',
        claimKey: 'questWatchClaimed',
        title: 'مشاهدة حلقة أنمي',
        desc: 'شاهد حلقة واحدة على الأقل اليوم',
        max: 1,
        current: todayStats.episodesWatched,
        isClaimed: todayStats.questWatchClaimed,
        rewardCoins: 20,
        rewardXp: 60,
        icon: Clock,
        accentClass: 'text-sky-400 bg-sky-500/10',
      },
      {
        id: 'chaptersRead',
        claimKey: 'questChapterClaimed',
        title: 'قراءة فصل مانجا أو مانهوا',
        desc: 'اقرأ فصلاً جديداً في قارئ المانجا اليوم',
        max: 1,
        current: todayStats.chaptersRead,
        isClaimed: todayStats.questChapterClaimed,
        rewardCoins: 20,
        rewardXp: 60,
        icon: BookOpen,
        accentClass: 'text-emerald-400 bg-emerald-500/10',
      },
      {
        id: 'commentsAdded',
        claimKey: 'questCommentClaimed',
        title: 'مشاركة رأي في المجتمع',
        desc: 'أضف تعليقاً واحداً في نقاشات الأعمال والحلقات',
        max: 1,
        current: todayStats.commentsAdded,
        isClaimed: todayStats.questCommentClaimed,
        rewardCoins: 15,
        rewardXp: 40,
        icon: MessageSquare,
        accentClass: 'text-purple-400 bg-purple-500/10',
      },
      {
        id: 'ratingsAdded',
        claimKey: 'questRateClaimed',
        title: 'تقييم عمل',
        desc: 'أضف تقييمك لأي أنمي أو مانجا اليوم',
        max: 1,
        current: todayStats.ratingsAdded,
        isClaimed: todayStats.questRateClaimed,
        rewardCoins: 15,
        rewardXp: 35,
        icon: Heart,
        accentClass: 'text-amber-400 bg-amber-500/10',
      },
      {
        id: 'gamesPlayed',
        claimKey: 'questGamesClaimed',
        title: 'تحديات الساحة (3 ألعاب)',
        desc: 'أكمل 3 جولات في حلبة الألعاب الذكية اليوم',
        max: 3,
        current: todayStats.gamesPlayed,
        isClaimed: todayStats.questGamesClaimed,
        rewardCoins: 30,
        rewardXp: 90,
        icon: Target,
        accentClass: 'text-rose-400 bg-rose-500/10',
      },
      {
        id: 'xpGained',
        claimKey: 'questXpClaimed',
        title: 'حصد 100 نقطة خبرة يومية',
        desc: 'اجمع 100 XP من أي نشاط داخل المنصة اليوم',
        max: 100,
        current: todayStats.xpGained,
        isClaimed: todayStats.questXpClaimed,
        rewardCoins: 25,
        rewardXp: 0,
        rewardModPoints: 50,
        icon: Zap,
        accentClass: 'text-yellow-400 bg-yellow-500/10',
      },
    ],
    [todayStats],
  );

  const completedDailyCount = dailyQuests.filter((q) => q.current >= q.max).length;
  const canClaimDailyBonus = completedDailyCount >= 4 && !todayStats.dailyBonusClaimed;
  const claimableDailyQuests = dailyQuests.filter((q) => q.current >= q.max && !q.isClaimed);

  const weeklyProgress = normalizedBoosters.weeklyProgress;
  const weeklyClaimedIds: string[] = Array.isArray(weeklyProgress.claimedIds)
    ? weeklyProgress.claimedIds
    : [];

  const weeklyQuests: WeeklyQuestDef[] = useMemo(
    () => [
      {
        id: 'w_ep_5',
        title: 'ماراثون الأسبوع (5 حلقات)',
        desc: 'شاهد 5 حلقات أنمي خلال هذا الأسبوع',
        max: 5,
        current: Number(weeklyProgress.episodes || 0),
        isClaimed: weeklyClaimedIds.includes('w_ep_5'),
        rewardCoins: 65,
        rewardXp: 180,
        icon: Clock,
      },
      {
        id: 'w_ch_10',
        title: 'قراءة أسبوعية (10 فصول)',
        desc: 'اقرأ 10 فصول مانجا أو مانهوا هذا الأسبوع',
        max: 10,
        current: Number(weeklyProgress.chapters || 0),
        isClaimed: weeklyClaimedIds.includes('w_ch_10'),
        rewardCoins: 65,
        rewardXp: 180,
        icon: BookOpen,
      },
      {
        id: 'w_int_5',
        title: 'صوت نشط (5 تفاعلات)',
        desc: 'شارك بـ 5 تعليقات أو تقييمات خلال الأسبوع',
        max: 5,
        current: Number(weeklyProgress.interactions || 0),
        isClaimed: weeklyClaimedIds.includes('w_int_5'),
        rewardCoins: 50,
        rewardXp: 140,
        icon: MessageSquare,
      },
      {
        id: 'w_game_10',
        title: 'منافس الحلبة (10 جولات)',
        desc: 'أكمل 10 تحديات في حلبة الألعاب خلال الأسبوع',
        max: 10,
        current: Number(weeklyProgress.games || 0),
        isClaimed: weeklyClaimedIds.includes('w_game_10'),
        rewardCoins: 80,
        rewardXp: 220,
        icon: Target,
      },
      {
        id: 'w_xp_1000',
        title: 'حصاد الأسبوع (1,000 XP)',
        desc: 'اجمع 1,000 نقطة خبرة إجمالية خلال هذا الأسبوع',
        max: 1000,
        current: Number(weeklyProgress.xp || 0),
        isClaimed: weeklyClaimedIds.includes('w_xp_1000'),
        rewardCoins: 110,
        rewardXp: 0,
        rewardModPoints: 80,
        icon: TrendingUp,
      },
    ],
    [weeklyProgress, weeklyClaimedIds],
  );

  const claimableWeeklyQuests = weeklyQuests.filter((q) => q.current >= q.max && !q.isClaimed);

  const handleClaimStarterQuests = async (targets: StarterQuestDef[]) => {
    if (!user || targets.length === 0 || claimingId) return;
    setClaimingId(targets.length === 1 ? targets[0].id : 'starter_all');
    try {
      const nextBoosters = normalizeBoostersTrackers(userData?.boosters);
      const prevIds: string[] = Array.isArray(nextBoosters.starterClaimed)
        ? nextBoosters.starterClaimed
        : [];
      nextBoosters.starterClaimed = Array.from(new Set([...prevIds, ...targets.map((t) => t.id)]));

      const totalCoins = isCoinsRestricted
        ? 0
        : targets.reduce((sum, t) => sum + t.rewardCoins, 0);
      const totalXp = targets.reduce((sum, t) => sum + t.rewardXp, 0);

      const updatePayload: Record<string, any> = { boosters: nextBoosters };
      if (totalCoins > 0) updatePayload.coins = increment(totalCoins);

      await updateDoc(doc(db, 'users', user.id), updatePayload);
      if (totalXp > 0) {
        await awardXP(user.id, totalXp, false, undefined, { suppressToast: true });
      }
      emitInstantBanner({
        title: targets.length > 1 ? 'مكافآت رحلة البداية' : targets[0].title,
        body: `+${totalCoins} كوينز · +${totalXp} XP`,
        type: 'reward',
      });
    } catch (e) {
      console.error(e);
    } finally {
      setClaimingId(null);
    }
  };

  const handleClaimDailyQuests = async (targets: DailyQuestDef[], includeBonus = false) => {
    if (!user || (targets.length === 0 && !includeBonus) || claimingId) return;
    setClaimingId(includeBonus && targets.length === 0 ? 'daily_bonus' : targets.length === 1 ? targets[0].id : 'daily_all');
    try {
      const nextDaily = normalizeDailyStats(userData?.dailyStats);
      targets.forEach((t) => {
        nextDaily[t.claimKey] = true;
      });
      if (includeBonus) {
        nextDaily.dailyBonusClaimed = true;
      }

      const bonusCoins = includeBonus ? 50 : 0;
      const bonusXp = includeBonus ? 120 : 0;
      const totalCoins = isCoinsRestricted
        ? 0
        : targets.reduce((s, t) => s + t.rewardCoins, 0) + bonusCoins;
      const totalXp = targets.reduce((s, t) => s + t.rewardXp, 0) + bonusXp;
      const totalMod = targets.reduce((s, t) => s + (t.rewardModPoints || 0), 0);

      const updatePayload: Record<string, any> = { dailyStats: nextDaily };
      if (totalCoins > 0) updatePayload.coins = increment(totalCoins);
      if (totalMod > 0) updatePayload.modPoints = increment(totalMod);

      await updateDoc(doc(db, 'users', user.id), updatePayload);
      if (totalXp > 0) {
        await awardXP(user.id, totalXp, false, undefined, { suppressToast: true });
      }

      const parts = [];
      if (totalCoins > 0) parts.push(`+${totalCoins} كوينز`);
      if (totalXp > 0) parts.push(`+${totalXp} XP`);
      if (totalMod > 0) parts.push(`+${totalMod} Mod`);
      emitInstantBanner({
        title: includeBonus && targets.length === 0 ? 'صندوق إتمام اليوم!' : 'مكافأة المهام اليومية',
        body: parts.join(' · '),
        type: 'reward',
      });
    } catch (e) {
      console.error(e);
    } finally {
      setClaimingId(null);
    }
  };

  const handleClaimWeeklyQuests = async (targets: WeeklyQuestDef[]) => {
    if (!user || targets.length === 0 || claimingId) return;
    setClaimingId(targets.length === 1 ? targets[0].id : 'weekly_all');
    try {
      const nextBoosters = normalizeBoostersTrackers(userData?.boosters);
      const prevIds: string[] = Array.isArray(nextBoosters.weeklyProgress?.claimedIds)
        ? nextBoosters.weeklyProgress.claimedIds
        : [];
      nextBoosters.weeklyProgress = {
        ...nextBoosters.weeklyProgress,
        claimedIds: Array.from(new Set([...prevIds, ...targets.map((t) => t.id)])),
      };

      const totalCoins = isCoinsRestricted
        ? 0
        : targets.reduce((s, t) => s + t.rewardCoins, 0);
      const totalXp = targets.reduce((s, t) => s + t.rewardXp, 0);
      const totalMod = targets.reduce((s, t) => s + (t.rewardModPoints || 0), 0);

      const updatePayload: Record<string, any> = { boosters: nextBoosters };
      if (totalCoins > 0) updatePayload.coins = increment(totalCoins);
      if (totalMod > 0) updatePayload.modPoints = increment(totalMod);

      await updateDoc(doc(db, 'users', user.id), updatePayload);
      if (totalXp > 0) {
        await awardXP(user.id, totalXp, false, undefined, { suppressToast: true });
      }

      const parts = [];
      if (totalCoins > 0) parts.push(`+${totalCoins} كوينز`);
      if (totalXp > 0) parts.push(`+${totalXp} XP`);
      if (totalMod > 0) parts.push(`+${totalMod} Mod`);
      emitInstantBanner({
        title: targets.length > 1 ? 'مكافآت الأسبوع' : targets[0].title,
        body: parts.join(' · '),
        type: 'reward',
      });
    } catch (e) {
      console.error(e);
    } finally {
      setClaimingId(null);
    }
  };

  // --- TAB 3: EVERGREEN MONTHLY SEASON PASS + INFINITE LEVEL MILESTONES ---
  const seasonInfo = useMemo(() => getActiveCalendarSeason(), []);
  const seasonProgress = normalizedBoosters.seasonProgress;
  const seasonXp = Number(seasonProgress.xp || 0);
  const claimedSeasonTiers: string[] = Array.isArray(seasonProgress.claimedTiers)
    ? seasonProgress.claimedTiers
    : [];

  const seasonTiers = useMemo(
    () => buildSeasonTiersForMonth(seasonInfo.seasonKey, seasonXp, claimedSeasonTiers),
    [seasonInfo.seasonKey, seasonXp, claimedSeasonTiers],
  );
  const claimableSeasonTiers = seasonTiers.filter(
    (t) => seasonXp >= t.xpRequired && !claimedSeasonTiers.includes(t.id),
  );

  const claimedMilestones: string[] = Array.isArray(userData?.claimedSeasonMilestones)
    ? userData.claimedSeasonMilestones
    : [];
  const levelMilestones = useMemo(
    () => buildInfiniteLevelMilestones(userLevel, claimedMilestones),
    [userLevel, claimedMilestones],
  );
  const sortedLevelMilestones = useMemo(() => {
    return [...levelMilestones].sort((a, b) => {
      const aClaimed = claimedMilestones.includes(a.id);
      const bClaimed = claimedMilestones.includes(b.id);
      const aReady = userLevel >= a.level && !aClaimed;
      const bReady = userLevel >= b.level && !bClaimed;
      if (aReady !== bReady) return aReady ? -1 : 1;
      if (aClaimed !== bClaimed) return aClaimed ? 1 : -1;
      return a.level - b.level;
    });
  }, [levelMilestones, claimedMilestones, userLevel]);

  const claimableMilestones = sortedLevelMilestones.filter(
    (ms) => userLevel >= ms.level && !claimedMilestones.includes(ms.id),
  );

  const handleClaimSeasonTiers = async (targets: SeasonTierDef[]) => {
    if (!user || targets.length === 0 || claimingId) return;
    setClaimingId(targets.length === 1 ? targets[0].id : 'season_tiers_all');
    try {
      const nextBoosters = normalizeBoostersTrackers(userData?.boosters);
      const prevIds: string[] = Array.isArray(nextBoosters.seasonProgress?.claimedTiers)
        ? nextBoosters.seasonProgress.claimedTiers
        : [];
      nextBoosters.seasonProgress = {
        ...nextBoosters.seasonProgress,
        claimedTiers: Array.from(new Set([...prevIds, ...targets.map((t) => t.id)])),
      };

      const totalCoins = isCoinsRestricted
        ? 0
        : targets.reduce((s, t) => s + t.rewardCoins, 0);
      const totalMod = targets.reduce((s, t) => s + t.rewardModPoints, 0);

      const updatePayload: Record<string, any> = { boosters: nextBoosters };
      if (totalCoins > 0) updatePayload.coins = increment(totalCoins);
      if (totalMod > 0) updatePayload.modPoints = increment(totalMod);

      await updateDoc(doc(db, 'users', user.id), updatePayload);
      emitInstantBanner({
        title: `جوائز ${seasonInfo.monthLabel}`,
        body: `+${totalCoins} كوينز · +${totalMod} نقطة إشراف`,
        type: 'reward',
      });
    } catch (e) {
      console.error(e);
    } finally {
      setClaimingId(null);
    }
  };

  const handleClaimLevelMilestones = async (targets: LevelMilestoneDef[]) => {
    if (!user || targets.length === 0 || claimingId) return;
    setClaimingId(targets.length === 1 ? targets[0].id : 'milestones_all');
    try {
      const totalCoins = isCoinsRestricted
        ? 0
        : targets.reduce((s, t) => s + t.rewardCoins, 0);
      const totalXp = targets.reduce((s, t) => s + t.rewardXp, 0);
      const totalMod = targets.reduce((s, t) => s + t.rewardModPoints, 0);
      const assets = targets.map((t) => t.assetId).filter(Boolean) as string[];

      const updatePayload: Record<string, any> = {
        claimedSeasonMilestones: arrayUnion(...targets.map((t) => t.id)),
      };
      if (totalCoins > 0) updatePayload.coins = increment(totalCoins);
      if (totalMod > 0) updatePayload.modPoints = increment(totalMod);
      if (assets.length > 0) updatePayload.purchasedItems = arrayUnion(...assets);

      await updateDoc(doc(db, 'users', user.id), updatePayload);
      if (totalXp > 0) {
        await awardXP(user.id, totalXp, false, undefined, { suppressToast: true });
      }
      emitInstantBanner({
        title: targets.length > 1 ? 'محطات المستوى الدائمة' : targets[0].title,
        body: `+${totalCoins} كوينز · +${totalXp} XP · +${totalMod} Mod`,
        type: 'reward',
      });
    } catch (e) {
      console.error(e);
    } finally {
      setClaimingId(null);
    }
  };

  // --- TAB 4: UNBOUNDED MULTI-TRACK ACHIEVEMENTS ---
  const allAchievements = useMemo(
    () => buildUnboundedAchievements(userData, animeStats, mangaStats),
    [userData, animeStats, mangaStats],
  );

  const enrichedAchievements = useMemo(() => {
    return allAchievements
      .map((ach) => {
        const currentProgress = Math.max(0, ach.progress(userData, animeStats, mangaStats));
        const clamped = Math.min(ach.max, currentProgress);
        const isUnlocked = currentProgress >= ach.max;
        const isClaimed = claimedAchievements.includes(ach.id);
        const ratio = Math.min(1, clamped / Math.max(1, ach.max));
        const remaining = Math.max(0, ach.max - clamped);
        const rankBucket = isUnlocked && !isClaimed ? 0 : !isUnlocked ? (clamped > 0 ? 1 : 2) : 3;
        return { ach, currentProgress: clamped, isUnlocked, isClaimed, ratio, remaining, rankBucket };
      })
      .sort((a, b) => {
        if (a.rankBucket !== b.rankBucket) return a.rankBucket - b.rankBucket;
        if (a.rankBucket === 1 && Math.abs(b.ratio - a.ratio) > 0.0001) return b.ratio - a.ratio;
        return a.ach.max - b.ach.max;
      });
  }, [allAchievements, userData, animeStats, mangaStats, claimedAchievements]);

  const claimableAchievements = useMemo(
    () => enrichedAchievements.filter((item) => item.isUnlocked && !item.isClaimed),
    [enrichedAchievements],
  );
  const unlockedCount = useMemo(
    () => enrichedAchievements.filter((item) => item.isUnlocked).length,
    [enrichedAchievements],
  );

  const filteredAchievements = useMemo(() => {
    return enrichedAchievements.filter(({ ach, isUnlocked, isClaimed }) => {
      if (achFilter === 'ready') return isUnlocked && !isClaimed;
      if (achFilter === 'episodes') return ach.track === 'episodes';
      if (achFilter === 'chapters') return ach.track === 'chapters';
      if (achFilter === 'progression')
        return ach.track === 'level' || ach.track === 'streak' || ach.track === 'completed' || ach.track === 'library';
      if (achFilter === 'community') return ach.track === 'games' || ach.track === 'social';
      return true;
    });
  }, [enrichedAchievements, achFilter]);

  const handleClaimAchievements = async (targets: UnboundedAchievementDef[]) => {
    if (!user || targets.length === 0 || claimingId) return;
    setClaimingId(targets.length === 1 ? targets[0].id : 'ach_all');
    try {
      let coinsGain = 0;
      let xpGain = 0;
      let modGain = 0;
      targets.forEach((t) => {
        if (t.rewardType === 'coins' && !isCoinsRestricted) coinsGain += t.rewardVal;
        else if (t.rewardType === 'xp') xpGain += t.rewardVal;
        else if (t.rewardType === 'modPoints') modGain += t.rewardVal;
      });

      const payload: Record<string, any> = {
        claimedAchievements: arrayUnion(...targets.map((t) => t.id)),
      };
      if (coinsGain > 0) payload.coins = increment(coinsGain);
      if (modGain > 0) payload.modPoints = increment(modGain);

      await updateDoc(doc(db, 'users', user.id), payload);
      if (xpGain > 0) {
        await awardXP(user.id, xpGain, false, undefined, { suppressToast: true });
      }

      const parts: string[] = [];
      if (coinsGain > 0) parts.push(`+${coinsGain} كوينز`);
      if (xpGain > 0) parts.push(`+${xpGain} XP`);
      if (modGain > 0) parts.push(`+${modGain} Mod`);

      emitInstantBanner({
        title: targets.length > 1 ? `استلام ${targets.length} إنجازات` : `إنجاز: ${targets[0].title}`,
        body: parts.join(' · ') || 'تم الاستلام بنجاح',
        type: 'reward',
      });
      setOptimisticClaimed((prev) => [...prev, ...targets.map((t) => t.id)]);
    } catch (e) {
      console.error(e);
    } finally {
      setClaimingId(null);
    }
  };

  if (!user) {
    return (
      <div className="bg-[#09090b] min-h-screen text-white flex items-center justify-center p-4">
        <div className="text-center p-8 bg-[#121215] border border-white/10 rounded-3xl max-w-md w-full">
          <Lock size={42} className="mx-auto mb-3 text-neutral-500" />
          <p className="text-sm font-black text-neutral-300">
            سجّل الدخول لمتابعة رصيد الكوينز والمهام والمواسم المستمرة والإنجازات.
          </p>
        </div>
      </div>
    );
  }

  const totalQuestsBadge =
    claimableStarterQuests.length +
    claimableDailyQuests.length +
    (canClaimDailyBonus ? 1 : 0) +
    claimableWeeklyQuests.length;
  const totalSeasonBadge = claimableSeasonTiers.length + claimableMilestones.length;

  const nextStreakAchievement = enrichedAchievements.find(
    (item) => item.ach.track === 'streak' && !item.isUnlocked,
  );

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="min-h-[var(--vv-height,100dvh)] bg-[#09090b] text-white pb-24 font-sans select-none"
    >
      <ViewportPortal>
        <AnimatePresence>
          {toastMessage && (
            <motion.div
              initial={{ opacity: 0, y: -25 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              style={{ top: 'calc(var(--cutout-header-top, var(--safe-top, 0px)) + 0.35rem)' }}
              className="fixed left-4 right-4 z-[9999] max-w-md mx-auto bg-zinc-900/95 border border-yellow-500/40 px-4 py-3.5 rounded-2xl shadow-2xl flex items-center gap-3 backdrop-blur-md pointer-events-none"
            >
              <div className="w-9 h-9 rounded-xl bg-yellow-500/20 text-yellow-400 flex items-center justify-center shrink-0">
                <Gift size={18} />
              </div>
              <p className="text-xs font-bold text-white leading-relaxed">{toastMessage}</p>
            </motion.div>
          )}
        </AnimatePresence>
      </ViewportPortal>

      {/* Sticky Header */}
      <div
        style={{ paddingTop: 'var(--cutout-header-top, var(--safe-top, 0px))' }}
        className="sticky top-0 z-50 bg-[#09090b]/90 backdrop-blur-2xl border-b border-white/5 px-4 pb-3"
      >
        <div className="max-w-5xl mx-auto flex items-center justify-between pt-1.5 gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={onBack}
              className="w-11 h-11 bg-white/5 rounded-xl hover:bg-white/10 transition-colors border border-white/10 flex items-center justify-center text-neutral-300 shrink-0 cursor-pointer"
              aria-label="رجوع"
            >
              <ChevronRight size={20} />
            </button>
            <div className="min-w-0">
              <h1 className="font-black text-lg md:text-2xl tracking-tight truncate">
                المكافآت والتقدم المستمر
              </h1>
              <p className="text-[11px] text-neutral-400 font-medium truncate">
                مكافآت وهدايا بلا حدود · {seasonInfo.fullTitle}
              </p>
            </div>
          </div>
          <span className={`text-xs font-black shrink-0 ${rankBand.accentClass}`}>
            {rankBand.title}
          </span>
        </div>
      </div>

      <div className="max-w-5xl mx-auto p-4 space-y-5 mt-1">
        {/* Hero Progression & Currencies Card */}
        <div className="bg-[#121217] border border-white/10 rounded-3xl p-5 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="w-14 h-14 rounded-2xl bg-yellow-500/15 border border-yellow-500/30 flex items-center justify-center shrink-0">
                <Crown className="text-yellow-400" size={28} />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xl font-black text-white tabular-nums">
                    المستوى {userLevel}{isMaxLevel ? ' (الحد الأقصى)' : ''}
                  </span>
                  <span className="text-neutral-500">·</span>
                  <span className={`text-xs font-black ${rankBand.accentClass}`}>{rankBand.title}</span>
                </div>
                <p className="text-xs text-neutral-400 mt-1 tabular-nums">
                  {totalEpisodesDisplay.toLocaleString('en-US')} حلقة ·{' '}
                  {totalChaptersDisplay.toLocaleString('en-US')} فصل ·{' '}
                  {completedTotalDisplay.toLocaleString('en-US')} عمل مكتمل · {streakDays} يوم متتالي
                </p>
              </div>
            </div>

            {(loyalty.bonusPercent > 0 || hasDoubleXp || hasDoubleCoins || streakShieldCount > 0) && (
              <div className="text-xs font-bold text-neutral-300 flex flex-wrap items-center gap-2">
                {loyalty.bonusPercent > 0 && (
                  <span className="text-amber-400 tabular-nums">ولاء +{loyalty.bonusPercent}%</span>
                )}
                {hasDoubleXp && <span className="text-sky-400">· مضاعف 2x XP</span>}
                {hasDoubleCoins && <span className="text-yellow-400">· مضاعف 2x كوينز</span>}
                {streakShieldCount > 0 && (
                  <span className="text-emerald-400 tabular-nums">· دروع: {streakShieldCount}</span>
                )}
              </div>
            )}
          </div>

          {/* 3 Balances Row */}
          <div
            className={`grid gap-3 ${
              display.isCoverScreen ? 'grid-cols-1' : 'grid-cols-3'
            }`}
          >
            <div className="bg-black/40 border border-white/5 rounded-2xl p-3.5 flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-yellow-500/10 flex items-center justify-center text-yellow-400 shrink-0">
                <Trophy size={20} />
              </div>
              <div>
                <span className="block text-xl font-black text-white leading-none tabular-nums">
                  {(userData?.coins || 0).toLocaleString('en-US')}
                </span>
                <span className="text-[11px] text-neutral-400 font-bold mt-1 block">الكوينز</span>
              </div>
            </div>

            <div className="bg-black/40 border border-white/5 rounded-2xl p-3.5 flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-sky-500/10 flex items-center justify-center text-sky-400 shrink-0">
                <Zap size={20} />
              </div>
              <div>
                <span className="block text-xl font-black text-white leading-none tabular-nums">
                  {currentXp.toLocaleString('en-US')}
                </span>
                <span className="text-[11px] text-neutral-400 font-bold mt-1 block">XP الحالي</span>
              </div>
            </div>

            <div className="bg-black/40 border border-white/5 rounded-2xl p-3.5 flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-purple-500/10 flex items-center justify-center text-purple-400 shrink-0">
                <Star size={20} />
              </div>
              <div>
                <span className="block text-xl font-black text-white leading-none tabular-nums">
                  {(userData?.modPoints || 0).toLocaleString('en-US')}
                </span>
                <span className="text-[11px] text-neutral-400 font-bold mt-1 block">نقاط Mod</span>
              </div>
            </div>
          </div>

          {/* Level Progress Bar (turns into repeating Prestige Chest bar at Lv 100) */}
          <div className="bg-black/35 rounded-2xl p-3.5 border border-white/5">
            <div className="flex justify-between items-center mb-2 text-xs font-bold">
              <span className="text-neutral-300">
                {isMaxLevel ? 'صندوق هيبة المستوى 100 القادم' : `التقدم للمستوى ${userLevel + 1}`}
              </span>
              <span className="text-neutral-400 font-mono tabular-nums">
                {currentXp.toLocaleString('en-US')} / {xpNeeded.toLocaleString('en-US')} XP ({levelProgress.toFixed(0)}%)
              </span>
            </div>
            <div className="h-2.5 bg-black rounded-full overflow-hidden border border-white/5">
              <div
                className="h-full bg-gradient-to-r from-yellow-500 via-amber-400 to-orange-500 rounded-full transition-all duration-700"
                style={{ width: `${levelProgress}%` }}
              />
            </div>
          </div>
        </div>

        {/* Promo Code Redemption Card */}
        <div className="bg-[#121215] border border-white/10 rounded-3xl p-4 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-yellow-500/15 border border-yellow-500/30 flex items-center justify-center text-yellow-400 shrink-0">
              <Gift size={18} />
            </div>
            <div>
              <h3 className="text-xs md:text-sm font-black text-white">استرداد كود مكافأة</h3>
              <p className="text-[11px] text-neutral-400">
                أدخل كود الفعالية أو الهدية للحصول على كوينز ونقاط خبرة فورية
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 sm:w-72">
            <input
              type="text"
              dir="ltr"
              value={promoCodeInput}
              onChange={(e) => setPromoCodeInput(e.target.value.toUpperCase())}
              placeholder="OTAKU500"
              className="flex-1 min-h-[44px] bg-black/60 border border-white/10 rounded-xl px-3 py-2 text-xs font-mono font-black text-yellow-400 uppercase tracking-wider focus:outline-none focus:border-yellow-500/50 text-center select-text"
            />
            <button
              onClick={handleRedeemPromoCode}
              disabled={redeemingPromo || !promoCodeInput.trim()}
              className="min-h-[44px] px-4 rounded-xl bg-yellow-500 hover:bg-yellow-400 disabled:opacity-40 text-black font-black text-xs transition shrink-0 cursor-pointer"
            >
              {redeemingPromo ? '...' : 'تفعيل'}
            </button>
          </div>
        </div>

        {/* 4 Clean Navigation Tabs */}
        <div className="flex gap-1.5 overflow-x-auto hide-scrollbar bg-neutral-900/70 p-1.5 rounded-2xl border border-white/5">
          {[
            {
              id: 'daily_claim' as const,
              label: 'الحضور والولاء',
              icon: Calendar,
              badge: hasClaimedCheckInToday ? 0 : 1,
              activeCls: 'bg-yellow-500 text-black',
            },
            {
              id: 'daily_quests' as const,
              label: 'المهام',
              icon: Target,
              badge: totalQuestsBadge,
              activeCls: 'bg-blue-600 text-white',
            },
            {
              id: 'season_pass' as const,
              label: 'الموسم المستمر',
              icon: Sparkles,
              badge: totalSeasonBadge,
              activeCls: 'bg-purple-600 text-white',
            },
            {
              id: 'achievements' as const,
              label: 'الإنجازات',
              icon: Trophy,
              badge: claimableAchievements.length,
              activeCls: 'bg-amber-600 text-white',
            },
          ].map((tab) => {
            const IconComp = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex-1 min-w-[125px] min-h-[44px] px-3 text-xs md:text-sm font-black rounded-xl transition flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer ${
                  isActive ? `${tab.activeCls} shadow-md` : 'text-neutral-400 hover:text-white'
                }`}
              >
                <IconComp size={15} />
                <span>{tab.label}</span>
                {tab.badge > 0 && (
                  <span
                    className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono tabular-nums ${
                      isActive ? 'bg-black/25 text-current' : 'bg-emerald-500 text-black'
                    }`}
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Dynamic Display Area */}
        <div className="mt-2">
          <AnimatePresence mode="wait">
            {/* TAB 1: DAILY CHECK-IN & LOYALTY MULTIPLIER */}
            {activeTab === 'daily_claim' && (
              <motion.div
                key="daily_claim"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -12 }}
                className="space-y-5"
              >
                <div className="bg-[#121215] border border-white/10 rounded-3xl p-5 space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/5 pb-4">
                    <div>
                      <h2 className="text-base md:text-lg font-black text-white flex items-center gap-2">
                        <Gift className="text-yellow-500" size={20} />
                        الحضور اليومي ومكافأة الولاء
                      </h2>
                      <p className="text-xs text-neutral-400 mt-1">
                        كل أسبوع من الاستمرار يزيد مكافآتك +5% تلقائياً حتى +100% دائماً!
                      </p>
                    </div>
                    <div className="flex items-center gap-3 text-xs font-bold text-neutral-300 tabular-nums">
                      <span className="flex items-center gap-1 text-orange-400">
                        <Flame size={15} /> {streakDays} يوم تواصل
                      </span>
                      <span className="text-neutral-600">·</span>
                      <span className="text-amber-400">مضاعف ×{loyalty.multiplier.toFixed(2)}</span>
                    </div>
                  </div>

                  {/* 7-Day Grid */}
                  <div
                    className={`grid gap-3 ${
                      display.isCoverScreen
                        ? 'grid-cols-2'
                        : 'grid-cols-2 sm:grid-cols-4 md:grid-cols-7'
                    }`}
                  >
                    {dailyCheckInRewards.map((rew) => {
                      const isPast =
                        rew.day < claimStreakToShow ||
                        (rew.day === claimStreakToShow && hasClaimedCheckInToday);
                      const isCurrent = rew.day === claimStreakToShow + 1 && !hasClaimedCheckInToday;

                      return (
                        <div
                          key={rew.day}
                          className={`rounded-2xl border p-3.5 flex flex-col items-center justify-center text-center transition-all ${
                            isPast
                              ? 'bg-emerald-500/5 border-emerald-500/20 text-emerald-400 opacity-70'
                              : isCurrent
                              ? 'bg-yellow-500/10 border-yellow-500/50 text-yellow-400'
                              : 'bg-neutral-900/90 border-white/5 text-neutral-400'
                          }`}
                        >
                          <span className="text-[11px] font-black mb-2">اليوم {rew.day}</span>
                          <div
                            className={`w-10 h-10 rounded-xl flex items-center justify-center mb-2 ${
                              isPast
                                ? 'bg-emerald-500/15'
                                : isCurrent
                                ? 'bg-yellow-500/20'
                                : 'bg-neutral-800'
                            }`}
                          >
                            {isPast ? (
                              <CheckCircle2 size={20} />
                            ) : rew.special ? (
                              <Sparkles size={20} />
                            ) : (
                              <Trophy size={18} />
                            )}
                          </div>
                          <span className="text-xs font-black text-white tabular-nums">
                            {rew.effectiveCoins} كوينز
                          </span>
                          <span className="text-[11px] text-neutral-400 font-bold mt-0.5 tabular-nums">
                            +{rew.effectiveXp} XP
                          </span>
                          {rew.special && (
                            <span className="text-[10px] text-amber-400 font-bold mt-1">
                              + لقب الساموراي
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {hasClaimedCheckInToday ? (
                    <div className="bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 font-bold text-xs md:text-sm text-center p-4 rounded-2xl flex items-center justify-center gap-2">
                      <CheckCircle2 size={18} />
                      تم استلام مكافأة اليوم بنجاح — عد غداً لمواصلة مضاعف الولاء!
                    </div>
                  ) : (
                    <button
                      onClick={handleClaimDailyCheckIn}
                      disabled={claimingId === 'check_in'}
                      className="w-full min-h-[48px] bg-gradient-to-r from-yellow-500 to-amber-600 text-black font-black text-sm rounded-2xl hover:from-yellow-400 hover:to-amber-500 transition cursor-pointer"
                    >
                      {claimingId === 'check_in'
                        ? 'جاري التسليم...'
                        : `استلم مكافأة اليوم ${claimStreakToShow + 1} (${dailyCheckInRewards[claimStreakToShow]?.effectiveCoins || 20} كوينز)`}
                    </button>
                  )}

                  {/* Streak Shield & Next Loyalty Milestone */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2">
                    <div className="bg-black/40 border border-white/5 rounded-2xl p-4 flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-400 flex items-center justify-center shrink-0">
                        <Shield size={20} />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-black text-white tabular-nums">
                          حماية السلسلة · {streakShieldCount} دروع متاحة
                        </div>
                        <p className="text-[11px] text-neutral-400 mt-0.5">
                          درع الستريك من المتجر يحمي سلسلتك تلقائياً إذا غبت ليوم أو يومين.
                        </p>
                      </div>
                    </div>

                    {nextStreakAchievement && (
                      <div className="bg-black/40 border border-white/5 rounded-2xl p-4 flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-orange-500/10 text-orange-400 flex items-center justify-center shrink-0">
                          <Flame size={20} />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2 text-xs font-black text-white">
                            <span className="truncate">{nextStreakAchievement.ach.title}</span>
                            <span className="font-mono text-orange-400 tabular-nums shrink-0">
                              {nextStreakAchievement.currentProgress}/{nextStreakAchievement.ach.max}
                            </span>
                          </div>
                          <div className="h-1.5 bg-neutral-900 rounded-full overflow-hidden mt-2">
                            <div
                              className="h-full bg-orange-500 rounded-full"
                              style={{ width: `${Math.round(nextStreakAchievement.ratio * 100)}%` }}
                            />
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </motion.div>
            )}

            {/* TAB 2: STARTER JOURNEY + DAILY QUESTS + WEEKLY QUESTS */}
            {activeTab === 'daily_quests' && (
              <motion.div
                key="daily_quests"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -12 }}
                className="space-y-6"
              >
                {/* Section A: Newcomer Starter Journey (Auto-hides once all 5 are claimed) */}
                {!allStarterClaimed && (
                  <div className="bg-[#121217] border border-emerald-500/20 rounded-3xl p-5 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-2xl bg-emerald-500/15 text-emerald-400 flex items-center justify-center shrink-0">
                          <Rocket size={20} />
                        </div>
                        <div>
                          <h3 className="text-base font-black text-white">رحلة البداية السريعة</h3>
                          <p className="text-xs text-neutral-400">
                            مهام ترحيبية تُختتم لمرة واحدة لمضاعفة انطلاقتك الأولى ({starterClaimed.length}/5)
                          </p>
                        </div>
                      </div>
                      {claimableStarterQuests.length > 0 && (
                        <button
                          onClick={() => handleClaimStarterQuests(claimableStarterQuests)}
                          disabled={claimingId !== null}
                          className="min-h-[44px] px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
                        >
                          <CheckCheck size={16} />
                          <span>استلام الكل ({claimableStarterQuests.length})</span>
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {starterQuests.map((sq) => {
                        const ready = sq.current >= sq.max && !sq.isClaimed;
                        return (
                          <div
                            key={sq.id}
                            className={`rounded-2xl border p-4 flex items-center justify-between gap-3 ${
                              sq.isClaimed
                                ? 'bg-black/30 border-white/5 opacity-55'
                                : ready
                                ? 'bg-emerald-500/10 border-emerald-500/35'
                                : 'bg-black/40 border-white/10'
                            }`}
                          >
                            <div className="min-w-0">
                              <h4 className="text-sm font-black text-white">{sq.title}</h4>
                              <p className="text-[11px] text-neutral-400 mt-0.5">{sq.desc}</p>
                              <div className="text-[11px] font-bold text-amber-400 mt-1.5 tabular-nums">
                                +{sq.rewardCoins} كوينز · +{sq.rewardXp} XP
                              </div>
                            </div>
                            <div className="shrink-0">
                              {sq.isClaimed ? (
                                <CheckCircle2 size={20} className="text-emerald-400" />
                              ) : ready ? (
                                <button
                                  onClick={() => handleClaimStarterQuests([sq])}
                                  disabled={claimingId !== null}
                                  className="min-h-[44px] px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs cursor-pointer"
                                >
                                  استلام
                                </button>
                              ) : (
                                <span className="text-xs font-mono text-neutral-400 tabular-nums">
                                  {sq.current}/{sq.max}
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Section B: Daily Quests (Anime + Manga + Arena + Social + XP + Daily Chest) */}
                <div className="space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <h3 className="text-base md:text-lg font-black text-white">المهام اليومية</h3>
                      <p className="text-xs text-neutral-400">
                        تتجدد يومياً لتشمل الأنمي والمانجا والساحة والتفاعل ({completedDailyCount}/6 مكتمل)
                      </p>
                    </div>
                    {(claimableDailyQuests.length > 0 || canClaimDailyBonus) && (
                      <button
                        onClick={() => handleClaimDailyQuests(claimableDailyQuests, canClaimDailyBonus)}
                        disabled={claimingId !== null}
                        className="min-h-[44px] px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
                      >
                        <CheckCheck size={16} />
                        <span>
                          استلام جاهز ({claimableDailyQuests.length + (canClaimDailyBonus ? 1 : 0)})
                        </span>
                      </button>
                    )}
                  </div>

                  {/* Daily Completion Bonus Chest */}
                  <div
                    className={`rounded-3xl border p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 ${
                      todayStats.dailyBonusClaimed
                        ? 'bg-black/35 border-white/5 opacity-60'
                        : canClaimDailyBonus
                        ? 'bg-amber-500/10 border-amber-500/40'
                        : 'bg-[#121215] border-white/10'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-11 h-11 rounded-2xl bg-amber-500/15 text-amber-400 flex items-center justify-center shrink-0">
                        <Gift size={22} />
                      </div>
                      <div>
                        <h4 className="text-sm font-black text-white">
                          صندوق إتمام اليوم ({Math.min(4, completedDailyCount)}/4 مهام)
                        </h4>
                        <p className="text-xs text-neutral-400">
                          أنجز 4 مهام يومية على الأقل لفتح مكافأة إضافية: +50 كوينز · +120 XP
                        </p>
                      </div>
                    </div>
                    <div className="shrink-0 w-full sm:w-auto flex justify-end">
                      {todayStats.dailyBonusClaimed ? (
                        <span className="text-xs font-bold text-emerald-400 flex items-center gap-1">
                          <CheckCircle2 size={16} /> تم الاستلام
                        </span>
                      ) : canClaimDailyBonus ? (
                        <button
                          onClick={() => handleClaimDailyQuests([], true)}
                          disabled={claimingId !== null}
                          className="min-h-[44px] px-5 rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-black text-xs cursor-pointer"
                        >
                          فتح الصندوق
                        </button>
                      ) : (
                        <span className="text-xs font-bold text-neutral-500 flex items-center gap-1">
                          <Lock size={14} /> متبقي {Math.max(0, 4 - completedDailyCount)} مهام
                        </span>
                      )}
                    </div>
                  </div>

                  <div
                    className="grid grid-cols-1 lg:grid-cols-2 gap-3"
                    style={display.isBookPosture ? { gap: 'var(--fold-hinge-gap, 20px)' } : undefined}
                  >
                    {dailyQuests.map((quest) => {
                      const isCompleted = quest.current >= quest.max;
                      const canClaim = isCompleted && !quest.isClaimed;
                      const QuestIcon = quest.icon;
                      const pct = Math.min(100, Math.round((quest.current / Math.max(1, quest.max)) * 100));

                      return (
                        <div
                          key={quest.id}
                          className={`p-4 rounded-2xl border flex items-center justify-between gap-3 ${
                            quest.isClaimed
                              ? 'bg-[#121215]/50 border-white/5 opacity-55'
                              : canClaim
                              ? 'bg-[#121b15] border-emerald-500/35'
                              : 'bg-[#121215] border-white/10'
                          }`}
                        >
                          <div className="flex items-start gap-3 min-w-0 flex-1">
                            <div
                              className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${quest.accentClass}`}
                            >
                              {quest.isClaimed ? (
                                <CheckCircle2 size={20} className="text-emerald-400" />
                              ) : (
                                <QuestIcon size={20} />
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <h4
                                className={`font-black text-sm ${
                                  quest.isClaimed ? 'text-neutral-500 line-through' : 'text-white'
                                }`}
                              >
                                {quest.title}
                              </h4>
                              <p className="text-[11px] text-neutral-400 mt-0.5">{quest.desc}</p>
                              <div className="text-[11px] font-bold text-yellow-400 mt-1.5 tabular-nums">
                                +{quest.rewardCoins} كوينز
                                {quest.rewardXp > 0 ? ` · +${quest.rewardXp} XP` : ''}
                                {quest.rewardModPoints ? ` · +${quest.rewardModPoints} Mod` : ''}
                              </div>
                              {!quest.isClaimed && (
                                <div className="mt-2 flex items-center gap-2">
                                  <div className="flex-1 h-1.5 bg-black rounded-full overflow-hidden">
                                    <div
                                      className="h-full bg-yellow-500 rounded-full transition-all"
                                      style={{ width: `${pct}%` }}
                                    />
                                  </div>
                                  <span className="text-[11px] font-mono text-neutral-400 tabular-nums shrink-0">
                                    {Math.min(quest.current, quest.max)}/{quest.max}
                                  </span>
                                </div>
                              )}
                            </div>
                          </div>

                          <div className="shrink-0">
                            {quest.isClaimed ? (
                              <span className="text-xs font-bold text-emerald-400">مكتمل</span>
                            ) : canClaim ? (
                              <button
                                onClick={() => handleClaimDailyQuests([quest], false)}
                                disabled={claimingId !== null}
                                className="min-h-[44px] px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs cursor-pointer"
                              >
                                استلام
                              </button>
                            ) : (
                              <Lock size={15} className="text-neutral-600" />
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Section C: Evergreen Weekly Quests */}
                <div className="space-y-3 pt-2">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <h3 className="text-base md:text-lg font-black text-white">
                        المهام الأسبوعية المتجددة
                      </h3>
                      <p className="text-xs text-neutral-400">
                        أهداف أسبوعية أكبر تتجدد تلقائياً كل أسبوع ({getCurrentWeekKey()})
                      </p>
                    </div>
                    {claimableWeeklyQuests.length > 0 && (
                      <button
                        onClick={() => handleClaimWeeklyQuests(claimableWeeklyQuests)}
                        disabled={claimingId !== null}
                        className="min-h-[44px] px-4 rounded-xl bg-blue-500 hover:bg-blue-400 text-white font-black text-xs flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
                      >
                        <CheckCheck size={16} />
                        <span>استلام الأسبوع ({claimableWeeklyQuests.length})</span>
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                    {weeklyQuests.map((wq) => {
                      const canClaim = wq.current >= wq.max && !wq.isClaimed;
                      const WIcon = wq.icon;
                      const pct = Math.min(100, Math.round((wq.current / Math.max(1, wq.max)) * 100));

                      return (
                        <div
                          key={wq.id}
                          className={`p-4 rounded-2xl border flex items-center justify-between gap-3 ${
                            wq.isClaimed
                              ? 'bg-[#121215]/50 border-white/5 opacity-55'
                              : canClaim
                              ? 'bg-[#121622] border-blue-500/40'
                              : 'bg-[#121215] border-white/10'
                          }`}
                        >
                          <div className="flex items-start gap-3 min-w-0 flex-1">
                            <div className="w-11 h-11 rounded-xl bg-blue-500/10 text-blue-400 flex items-center justify-center shrink-0">
                              {wq.isClaimed ? <CheckCircle2 size={20} className="text-emerald-400" /> : <WIcon size={20} />}
                            </div>
                            <div className="min-w-0 flex-1">
                              <h4 className="text-sm font-black text-white">{wq.title}</h4>
                              <p className="text-[11px] text-neutral-400 mt-0.5">{wq.desc}</p>
                              <div className="text-[11px] font-bold text-amber-400 mt-1.5 tabular-nums">
                                +{wq.rewardCoins} كوينز
                                {wq.rewardXp > 0 ? ` · +${wq.rewardXp} XP` : ''}
                                {wq.rewardModPoints ? ` · +${wq.rewardModPoints} Mod` : ''}
                              </div>
                              {!wq.isClaimed && (
                                <div className="mt-2 flex items-center gap-2">
                                  <div className="flex-1 h-1.5 bg-black rounded-full overflow-hidden">
                                    <div
                                      className="h-full bg-blue-500 rounded-full transition-all"
                                      style={{ width: `${pct}%` }}
                                    />
                                  </div>
                                  <span className="text-[11px] font-mono text-neutral-400 tabular-nums shrink-0">
                                    {Math.min(wq.current, wq.max).toLocaleString('en-US')}/
                                    {wq.max.toLocaleString('en-US')}
                                  </span>
                                </div>
                              )}
                            </div>
                          </div>
                          <div className="shrink-0">
                            {wq.isClaimed ? (
                              <span className="text-xs font-bold text-emerald-400">تم</span>
                            ) : canClaim ? (
                              <button
                                onClick={() => handleClaimWeeklyQuests([wq])}
                                disabled={claimingId !== null}
                                className="min-h-[44px] px-4 rounded-xl bg-blue-500 hover:bg-blue-400 text-white font-black text-xs cursor-pointer"
                              >
                                استلام
                              </button>
                            ) : (
                              <Lock size={15} className="text-neutral-600" />
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </motion.div>
            )}

            {/* TAB 3: EVERGREEN MONTHLY SEASON PASS + INFINITE LEVEL MILESTONES */}
            {activeTab === 'season_pass' && (
              <motion.div
                key="season_pass"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -12 }}
                className="space-y-6"
              >
                {/* Monthly Evergreen Season Banner */}
                <div className="bg-[#151220] border border-purple-500/20 rounded-3xl p-5 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <h2 className="text-lg font-black text-white flex items-center gap-2">
                        <Sparkles className="text-purple-400" size={20} />
                        {seasonInfo.fullTitle}
                      </h2>
                      <p className="text-xs text-neutral-300 mt-1">
                        موسم شهري متجدد تلقائياً على مدار الأعوام مع صناديق إضافية لا نهائية بعد إتمام المسار الأساسي!
                      </p>
                    </div>
                    {claimableSeasonTiers.length > 0 && (
                      <button
                        onClick={() => handleClaimSeasonTiers(claimableSeasonTiers)}
                        disabled={claimingId !== null}
                        className="min-h-[44px] px-4 rounded-xl bg-purple-500 hover:bg-purple-400 text-white font-black text-xs flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
                      >
                        <CheckCheck size={16} />
                        <span>استلام الكل ({claimableSeasonTiers.length})</span>
                      </button>
                    )}
                  </div>

                  <div className="bg-black/40 rounded-2xl p-4 border border-white/5 flex flex-wrap items-center justify-between gap-3 text-xs font-bold">
                    <span className="text-white tabular-nums">
                      خبرة هذا الشهر: <span className="text-purple-400 font-mono">{seasonXp.toLocaleString('en-US')} XP</span>
                    </span>
                    <span className="text-neutral-400 tabular-nums">
                      متبقي على تجديد الموسم: {seasonInfo.daysLeft} يوم
                    </span>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                    {seasonTiers.map((tier) => {
                      const unlocked = seasonXp >= tier.xpRequired;
                      const isClaimed = claimedSeasonTiers.includes(tier.id);
                      const canClaim = unlocked && !isClaimed;
                      const pct = Math.min(100, Math.round((seasonXp / Math.max(1, tier.xpRequired)) * 100));

                      return (
                        <div
                          key={tier.id}
                          className={`p-4 rounded-2xl border flex items-center justify-between gap-3 ${
                            isClaimed
                              ? 'bg-black/30 border-white/5 opacity-55'
                              : canClaim
                              ? 'bg-purple-500/10 border-purple-500/40'
                              : 'bg-black/40 border-white/10'
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 text-xs">
                              <span className="font-mono font-black text-purple-400 tabular-nums">
                                #{tier.tierIndex}
                              </span>
                              <span className="text-neutral-600">·</span>
                              <h4 className="font-black text-white truncate">{tier.title}</h4>
                            </div>
                            <p className="text-[11px] text-neutral-400 mt-0.5">{tier.desc}</p>
                            <div className="text-[11px] font-bold text-amber-400 mt-1.5 tabular-nums">
                              +{tier.rewardCoins} كوينز · +{tier.rewardModPoints} Mod
                            </div>
                            {!unlocked && (
                              <div className="mt-2 flex items-center gap-2">
                                <div className="flex-1 h-1.5 bg-black rounded-full overflow-hidden">
                                  <div
                                    className="h-full bg-purple-500 rounded-full"
                                    style={{ width: `${pct}%` }}
                                  />
                                </div>
                                <span className="text-[11px] font-mono text-neutral-400 tabular-nums shrink-0">
                                  {pct}%
                                </span>
                              </div>
                            )}
                          </div>
                          <div className="shrink-0">
                            {isClaimed ? (
                              <CheckCircle2 size={20} className="text-emerald-400" />
                            ) : canClaim ? (
                              <button
                                onClick={() => handleClaimSeasonTiers([tier])}
                                disabled={claimingId !== null}
                                className="min-h-[44px] px-4 rounded-xl bg-purple-500 hover:bg-purple-400 text-white font-black text-xs cursor-pointer"
                              >
                                استلام
                              </button>
                            ) : (
                              <Lock size={15} className="text-neutral-600" />
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Lifetime Level Milestones (up to Level 100) */}
                <div className="space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <h3 className="text-base md:text-lg font-black text-white flex items-center gap-2">
                        <Award className="text-amber-400" size={20} />
                        محطات المستوى (1 حتى 100)
                      </h3>
                      <p className="text-xs text-neutral-400">
                        هدايا ومزايا وصولاً للمستوى 100، مع استمرار المواسم والمهام وصناديق الهيبة بلا حدود
                      </p>
                    </div>
                    {claimableMilestones.length > 0 && (
                      <button
                        onClick={() => handleClaimLevelMilestones(claimableMilestones)}
                        disabled={claimingId !== null}
                        className="min-h-[44px] px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-black text-xs flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
                      >
                        <CheckCheck size={16} />
                        <span>استلام المحطات ({claimableMilestones.length})</span>
                      </button>
                    )}
                  </div>

                  <div
                    className="grid grid-cols-1 lg:grid-cols-2 gap-3"
                    style={display.isBookPosture ? { gap: 'var(--fold-hinge-gap, 20px)' } : undefined}
                  >
                    {sortedLevelMilestones.map((ms) => {
                      const isUnlocked = userLevel >= ms.level;
                      const isClaimed = claimedMilestones.includes(ms.id);
                      const canClaim = isUnlocked && !isClaimed;

                      return (
                        <div
                          key={ms.id}
                          className={`p-4 rounded-2xl border flex items-center justify-between gap-3 ${
                            isClaimed
                              ? 'bg-[#121215]/50 border-white/5 opacity-55'
                              : canClaim
                              ? 'bg-[#191522] border-amber-500/40'
                              : 'bg-[#121215] border-white/10'
                          }`}
                        >
                          <div className="flex items-start gap-3 min-w-0 flex-1">
                            <div
                              className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                                isClaimed
                                  ? 'bg-emerald-500/10 text-emerald-400'
                                  : isUnlocked
                                  ? 'bg-amber-500/15 text-amber-400'
                                  : 'bg-neutral-900 text-neutral-500'
                              }`}
                            >
                              {isClaimed ? (
                                <CheckCircle2 size={20} />
                              ) : ms.assetId ? (
                                <Layers size={20} />
                              ) : (
                                <Compass size={20} />
                              )}
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 text-xs">
                                <span className="font-mono font-black text-purple-400 tabular-nums">
                                  Lv {ms.level}
                                </span>
                                <span className="text-neutral-600">·</span>
                                <h4 className="font-black text-white truncate">{ms.title}</h4>
                              </div>
                              <p className="text-[11px] text-neutral-400 mt-0.5">{ms.desc}</p>
                              <div className="text-[11px] font-bold text-yellow-400 mt-1.5 tabular-nums">
                                +{ms.rewardCoins} كوينز · +{ms.rewardXp} XP · +{ms.rewardModPoints} Mod
                              </div>
                            </div>
                          </div>

                          <div className="shrink-0">
                            {isClaimed ? (
                              <span className="text-xs font-bold text-emerald-400">ممتلك</span>
                            ) : canClaim ? (
                              <button
                                onClick={() => handleClaimLevelMilestones([ms])}
                                disabled={claimingId !== null}
                                className="min-h-[44px] px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-black text-xs cursor-pointer"
                              >
                                استلام
                              </button>
                            ) : (
                              <Lock size={15} className="text-neutral-600" />
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </motion.div>
            )}

            {/* TAB 4: UNBOUNDED ACHIEVEMENTS */}
            {activeTab === 'achievements' && (
              <motion.div
                key="achievements"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -12 }}
                className="space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base md:text-lg font-black text-white">
                      الإنجازات والتحديات اللانهائية
                    </h2>
                    <p className="text-xs text-neutral-400 tabular-nums">
                      تتوسع المحطات تلقائياً كلما تقدمت · {unlockedCount} منجز · {claimedAchievements.length} مستلم
                    </p>
                  </div>
                  {claimableAchievements.length > 0 && (
                    <button
                      onClick={() =>
                        handleClaimAchievements(claimableAchievements.map((c) => c.ach))
                      }
                      disabled={claimingId !== null}
                      className="min-h-[44px] px-4 rounded-xl bg-yellow-500 hover:bg-yellow-400 text-black font-black text-xs flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
                    >
                      <CheckCheck size={16} />
                      <span>استلام الكل ({claimableAchievements.length})</span>
                    </button>
                  )}
                </div>

                {/* Category Filters */}
                <div className="flex gap-1.5 overflow-x-auto hide-scrollbar pb-1">
                  {[
                    { id: 'all' as const, label: `الكل (${enrichedAchievements.length})` },
                    { id: 'ready' as const, label: `جاهز (${claimableAchievements.length})` },
                    { id: 'episodes' as const, label: 'الأنمي' },
                    { id: 'chapters' as const, label: 'المانجا' },
                    { id: 'progression' as const, label: 'المستوى والمكتبة' },
                    { id: 'community' as const, label: 'الساحة والمجتمع' },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      onClick={() => {
                        setAchFilter(tab.id);
                        setAchLimit(40);
                      }}
                      className={`min-h-[40px] px-3.5 rounded-xl text-xs font-black whitespace-nowrap transition cursor-pointer ${
                        achFilter === tab.id
                          ? 'bg-amber-500 text-black'
                          : 'bg-neutral-900 text-neutral-400 hover:text-white border border-white/5'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {filteredAchievements.length === 0 ? (
                  <div className="bg-[#121215] border border-white/10 rounded-2xl p-8 text-center text-xs font-bold text-neutral-400">
                    لا توجد عناصر مطابقة في هذا التصنيف حالياً.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                    {filteredAchievements
                      .slice(0, achLimit)
                      .map(({ ach, isClaimed, isUnlocked, currentProgress, ratio }) => {
                        const pct = Math.round(ratio * 100);
                        const rewardLabel =
                          ach.rewardType === 'coins'
                            ? 'كوينز'
                            : ach.rewardType === 'xp'
                            ? 'XP'
                            : 'Mod';
                        const RewardIcon =
                          ach.rewardType === 'coins'
                            ? Trophy
                            : ach.rewardType === 'xp'
                            ? Zap
                            : Star;

                        return (
                          <div
                            key={ach.id}
                            className={`bg-[#121215] border rounded-2xl p-4 flex items-center justify-between gap-3 ${
                              isUnlocked && !isClaimed
                                ? 'border-yellow-500/45'
                                : isClaimed
                                ? 'border-emerald-500/20 opacity-65'
                                : 'border-white/10'
                            }`}
                          >
                            <div className="flex items-start gap-3 min-w-0 flex-1">
                              <div
                                className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                                  isClaimed
                                    ? 'bg-emerald-500/10 text-emerald-400'
                                    : isUnlocked
                                    ? 'bg-yellow-500/15 text-yellow-400'
                                    : 'bg-neutral-900 text-neutral-500'
                                }`}
                              >
                                {isClaimed ? (
                                  <CheckCircle2 size={20} />
                                ) : (
                                  <RewardIcon size={20} />
                                )}
                              </div>
                              <div className="min-w-0 flex-1">
                                <h3 className="font-black text-sm text-white truncate">
                                  {ach.title}
                                </h3>
                                <p className="text-[11px] text-neutral-400 mt-0.5">{ach.req}</p>
                                <div className="text-[11px] font-bold text-amber-400 mt-1 tabular-nums">
                                  +{ach.rewardVal.toLocaleString('en-US')} {rewardLabel}
                                </div>
                                {!isUnlocked && (
                                  <div className="mt-2 flex items-center gap-2">
                                    <div className="flex-1 h-1.5 bg-black rounded-full overflow-hidden">
                                      <div
                                        className="h-full bg-blue-500 rounded-full"
                                        style={{ width: `${pct}%` }}
                                      />
                                    </div>
                                    <span className="text-[11px] font-mono text-neutral-400 tabular-nums shrink-0">
                                      {currentProgress.toLocaleString('en-US')}/
                                      {ach.max.toLocaleString('en-US')}
                                    </span>
                                  </div>
                                )}
                              </div>
                            </div>

                            <div className="shrink-0">
                              {isClaimed ? (
                                <span className="text-xs font-bold text-emerald-400">مستلم</span>
                              ) : isUnlocked ? (
                                <button
                                  onClick={() => handleClaimAchievements([ach])}
                                  disabled={claimingId !== null}
                                  className="min-h-[44px] px-4 rounded-xl bg-yellow-500 hover:bg-yellow-400 text-black font-black text-xs cursor-pointer"
                                >
                                  استلام
                                </button>
                              ) : (
                                <Lock size={15} className="text-neutral-600" />
                              )}
                            </div>
                          </div>
                        );
                      })}
                  </div>
                )}

                {filteredAchievements.length > achLimit && (
                  <div className="flex justify-center pt-2">
                    <button
                      onClick={() => setAchLimit((prev) => prev + 40)}
                      className="min-h-[44px] px-6 rounded-xl bg-[#121215] hover:bg-[#1a1a20] border border-white/10 text-xs font-black text-white cursor-pointer"
                    >
                      عرض المزيد ({filteredAchievements.length - achLimit}+)
                    </button>
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </motion.div>
  );
}

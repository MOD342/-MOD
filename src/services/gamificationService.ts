import { db, auth } from '../firebase';
import { doc, getDoc, updateDoc, setDoc, increment, serverTimestamp } from 'firebase/firestore';
import { emitInstantBanner } from './notificationsService';
import {
  MAX_ACCOUNT_LEVEL,
  LEVEL_100_PRESTIGE_XP_STEP,
  getRequiredXpForLevel,
  getLevelUpRewards,
  getActiveCalendarSeason,
  getCurrentWeekKey,
} from '../utils/progressionEngine';

import {
  getEconomyConfig,
  computeScaledDailyReward,
} from './economyConfigService';
import {
  checkActionCooldown,
  recordActionTimestamp,
  consumeDailyInteractionXpQuota,
} from '../utils/antiCheatEngine';

export interface GamificationBannerOptions {
  suppressToast?: boolean;
  bannerTitle?: string;
  bannerBody?: string;
}

function isAuthenticatedOwner(userId: string): boolean {
  return Boolean(auth.currentUser && auth.currentUser.uid === userId);
}

export function normalizeDailyStats(rawStats: any, dateStr: string = new Date().toDateString()) {
  const existingScores =
    rawStats?.gameHighScores && typeof rawStats.gameHighScores === 'object'
      ? rawStats.gameHighScores
      : {};

  if (rawStats && rawStats.date === dateStr) {
    return {
      date: dateStr,
      xpGained: Number(rawStats.xpGained || 0),
      gamesPlayed: Number(rawStats.gamesPlayed || 0),
      commentsAdded: Number(rawStats.commentsAdded || 0),
      ratingsAdded: Number(rawStats.ratingsAdded || 0),
      episodesWatched: Number(rawStats.episodesWatched || 0),
      chaptersRead: Number(rawStats.chaptersRead || 0),
      manualCompletionsRewarded: Number(rawStats.manualCompletionsRewarded || 0),
      questWatchClaimed: Boolean(rawStats.questWatchClaimed),
      questChapterClaimed: Boolean(rawStats.questChapterClaimed),
      questCommentClaimed: Boolean(rawStats.questCommentClaimed),
      questGamesClaimed: Boolean(rawStats.questGamesClaimed),
      questRateClaimed: Boolean(rawStats.questRateClaimed),
      questXpClaimed: Boolean(rawStats.questXpClaimed),
      dailyBonusClaimed: Boolean(rawStats.dailyBonusClaimed),
      gameHighScores: existingScores,
    };
  }

  return {
    date: dateStr,
    xpGained: 0,
    gamesPlayed: 0,
    commentsAdded: 0,
    ratingsAdded: 0,
    episodesWatched: 0,
    chaptersRead: 0,
    manualCompletionsRewarded: 0,
    questWatchClaimed: false,
    questChapterClaimed: false,
    questCommentClaimed: false,
    questGamesClaimed: false,
    questRateClaimed: false,
    questXpClaimed: false,
    dailyBonusClaimed: false,
    gameHighScores: existingScores,
  };
}

export function normalizeBoostersTrackers(
  rawBoosters: any,
  delta?: {
    xp?: number;
    episodes?: number;
    chapters?: number;
    games?: number;
    interactions?: number;
  },
) {
  const base = rawBoosters && typeof rawBoosters === 'object' ? { ...rawBoosters } : {};
  const weekKey = getCurrentWeekKey();
  const seasonKey = getActiveCalendarSeason().seasonKey;

  const prevWeekly =
    base.weeklyProgress && base.weeklyProgress.weekKey === weekKey
      ? base.weeklyProgress
      : {
          weekKey,
          episodes: 0,
          chapters: 0,
          games: 0,
          interactions: 0,
          xp: 0,
          claimedIds: [] as string[],
        };

  const prevSeason =
    base.seasonProgress && base.seasonProgress.seasonKey === seasonKey
      ? base.seasonProgress
      : {
          seasonKey,
          xp: 0,
          claimedTiers: [] as string[],
        };

  base.weeklyProgress = {
    weekKey,
    episodes: Number(prevWeekly.episodes || 0) + Math.max(0, delta?.episodes || 0),
    chapters: Number(prevWeekly.chapters || 0) + Math.max(0, delta?.chapters || 0),
    games: Number(prevWeekly.games || 0) + Math.max(0, delta?.games || 0),
    interactions: Number(prevWeekly.interactions || 0) + Math.max(0, delta?.interactions || 0),
    xp: Number(prevWeekly.xp || 0) + Math.max(0, delta?.xp || 0),
    claimedIds: Array.isArray(prevWeekly.claimedIds) ? prevWeekly.claimedIds : [],
  };

  base.seasonProgress = {
    seasonKey,
    xp: Number(prevSeason.xp || 0) + Math.max(0, delta?.xp || 0),
    claimedTiers: Array.isArray(prevSeason.claimedTiers) ? prevSeason.claimedTiers : [],
  };

  return base;
}

export const updateDailyStreak = async (userId: string) => {
  if (!isAuthenticatedOwner(userId)) return;
  try {
    const userRef = doc(db, 'users', userId);
    const snap = await getDoc(userRef);
    if (!snap.exists()) return;

    const data = snap.data();
    const lastActive = data.lastActiveDate;
    const today = new Date().toISOString().split('T')[0];

    if (lastActive === today) {
      return;
    }

    let newStreak = Number(data.streakDays || 0);
    let consumedShield = false;

    if (lastActive) {
      const lastDate = new Date(lastActive);
      const currentDate = new Date(today);
      const diffTime = Math.abs(currentDate.getTime() - lastDate.getTime());
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

      if (diffDays === 1) {
        newStreak += 1;
      } else if (diffDays > 1 && diffDays <= 3 && Number(data.streakShieldCount || 0) > 0) {
        newStreak += 1;
        consumedShield = true;
      } else {
        newStreak = 1;
      }
    } else {
      newStreak = 1;
    }

    const streakUpdate: Record<string, any> = {
      streakDays: newStreak,
      lastActiveDate: today,
    };
    if (consumedShield) {
      streakUpdate.streakShieldCount = increment(-1);
    }

    await updateDoc(userRef, streakUpdate);

    if (consumedShield) {
      emitInstantBanner({
        title: 'درع الستريك حمى سلسلتك!',
        body: `تم استخدام درع لحماية سلسلتك المتواصلة (${newStreak} يوم)`,
        type: 'reward',
      });
    }

    if (newStreak % 5 === 0) {
      const bonusMod = 50 + Math.min(150, Math.floor(newStreak / 10) * 15);
      const bonusXp = 100 + Math.min(300, Math.floor(newStreak / 10) * 25);
      await awardModPoints(userId, bonusMod, { suppressToast: true });
      await awardXP(userId, bonusXp, false, undefined, { suppressToast: true });
      emitInstantBanner({
        title: `سلسلة حضور ${newStreak} أيام!`,
        body: `مكافأة المواظبة: +${bonusMod} نقطة إشراف و +${bonusXp} XP`,
        type: 'reward',
      });
    }
  } catch (error) {
    console.error('Error updating streak:', error);
  }
};

export const awardXP = async (
  userId: string,
  xpAmount: number,
  giveCoins: boolean | number = false,
  additionalFields?: Record<string, any>,
  options?: GamificationBannerOptions,
) => {
  if (!isAuthenticatedOwner(userId)) return;
  try {
    const userRef = doc(db, 'users', userId);
    const snap = await getDoc(userRef);
    if (!snap.exists()) return;

    const data = snap.data();
    const now = Date.now();
    const isCoinsRestricted = data.isCoinsRestricted === true;
    const hasDoubleXp = Number(data.doubleXpUntil || 0) > now;
    const hasDoubleCoins = Number(data.doubleCoinsUntil || 0) > now;

    const rawXp = Math.max(0, Number(xpAmount) || 0);
    const effectiveXp = hasDoubleXp && rawXp > 0 ? rawXp * 2 : rawXp;

    let newXp = Number(data.xp || 0) + effectiveXp;
    const rawCurrentLevel = Math.max(1, Number(data.level || 1));
    let newLevel = Math.min(MAX_ACCOUNT_LEVEL, rawCurrentLevel);

    // Account level capped at 100; rewards & overflow prestige chests continue endlessly
    let requiredXpForNextLevel = getRequiredXpForLevel(newLevel);
    let leveledUp = false;
    let totalLevelModPoints = 0;
    let totalLevelCoins = 0;

    while (newLevel < MAX_ACCOUNT_LEVEL && newXp >= requiredXpForNextLevel) {
      newXp -= requiredXpForNextLevel;
      newLevel += 1;
      leveledUp = true;
      const lvlRew = getLevelUpRewards(newLevel);
      totalLevelModPoints += lvlRew.modPoints;
      if (!isCoinsRestricted) {
        totalLevelCoins += lvlRew.coins;
      }
      requiredXpForNextLevel = getRequiredXpForLevel(newLevel);
    }

    let prestigeChests = 0;
    let prestigeModPoints = 0;
    let prestigeCoins = 0;
    if (newLevel >= MAX_ACCOUNT_LEVEL && newXp >= LEVEL_100_PRESTIGE_XP_STEP) {
      prestigeChests = Math.floor(newXp / LEVEL_100_PRESTIGE_XP_STEP);
      newXp = newXp % LEVEL_100_PRESTIGE_XP_STEP;
      prestigeModPoints = prestigeChests * 60;
      if (!isCoinsRestricted) {
        prestigeCoins = prestigeChests * 120;
      }
    }

    const updateObj: Record<string, any> = { xp: newXp };
    if (additionalFields) {
      Object.assign(updateObj, additionalFields);
    }

    let coinsDelta = totalLevelCoins + prestigeCoins;
    let positiveCoinsEarned = 0;
    const totalModDelta = totalLevelModPoints + prestigeModPoints;

    if (leveledUp || rawCurrentLevel > MAX_ACCOUNT_LEVEL) {
      updateObj.level = MAX_ACCOUNT_LEVEL < newLevel ? MAX_ACCOUNT_LEVEL : newLevel;
    }
    if (totalModDelta > 0) {
      updateObj.modPoints = increment(totalModDelta);
    }

    if (giveCoins && !isCoinsRestricted) {
      if (typeof giveCoins === 'number') {
        const applied = giveCoins > 0 && hasDoubleCoins ? giveCoins * 2 : giveCoins;
        coinsDelta += applied;
        if (applied > 0) positiveCoinsEarned += applied;
      } else if (effectiveXp > 0) {
        const baseCalc = Math.max(1, Math.floor(effectiveXp / 5));
        const applied = hasDoubleCoins ? baseCalc * 2 : baseCalc;
        coinsDelta += applied;
        positiveCoinsEarned += applied;
      }
    }

    if (coinsDelta !== 0) {
      updateObj.coins = increment(coinsDelta);
    }

    const dailyStats = normalizeDailyStats(additionalFields?.dailyStats || data.dailyStats);
    if (effectiveXp > 0) {
      dailyStats.xpGained += effectiveXp;
    }
    updateObj.dailyStats = dailyStats;

    updateObj.boosters = normalizeBoostersTrackers(additionalFields?.boosters || data.boosters, {
      xp: effectiveXp,
    });

    await updateDoc(userRef, updateObj);

    if (leveledUp) {
      emitInstantBanner({
        title: newLevel >= MAX_ACCOUNT_LEVEL ? 'وصلت للحد الأقصى: المستوى 100!' : `ترقية للمستوى ${newLevel}!`,
        body: isCoinsRestricted
          ? `حصلت على +${totalLevelModPoints} نقطة إشراف كمكافأة ترقية`
          : `حصلت على +${totalLevelModPoints} نقطة إشراف و +${totalLevelCoins} كوينز كمكافأة ترقية`,
        type: 'reward',
      });
    } else if (prestigeChests > 0) {
      emitInstantBanner({
        title: prestigeChests > 1 ? `${prestigeChests} صناديق هيبة المستوى 100!` : 'صندوق هيبة المستوى 100!',
        body: isCoinsRestricted
          ? `مكافأة استمرار الخبرة: +${prestigeModPoints} نقطة إشراف`
          : `مكافأة استمرار الخبرة: +${prestigeCoins} كوينز و +${prestigeModPoints} نقطة إشراف`,
        type: 'reward',
      });
    } else if (!options?.suppressToast && (effectiveXp > 0 || positiveCoinsEarned > 0)) {
      const parts: string[] = [];
      if (effectiveXp > 0) parts.push(`+${effectiveXp} XP${hasDoubleXp ? ' (2x)' : ''}`);
      if (positiveCoinsEarned > 0) {
        parts.push(`+${positiveCoinsEarned} كوينز${hasDoubleCoins ? ' (2x)' : ''}`);
      }
      emitInstantBanner({
        title:
          options?.bannerTitle ||
          (positiveCoinsEarned > 0 ? 'كوينز ونقاط مكتسبة' : 'نقاط خبرة مكتسبة'),
        body: options?.bannerBody || parts.join(' · '),
        type: 'reward',
      });
    }

    return {
      leveledUp,
      newLevel,
      newXp,
      awardedXp: effectiveXp,
      awardedCoins: positiveCoinsEarned + totalLevelCoins + prestigeCoins,
    };
  } catch (error) {
    console.error('Error awarding XP:', error);
  }
};

export const awardModPoints = async (
  userId: string,
  pointsAmount: number,
  options?: GamificationBannerOptions,
) => {
  if (!isAuthenticatedOwner(userId)) return;
  try {
    const userRef = doc(db, 'users', userId);
    await updateDoc(userRef, { modPoints: increment(pointsAmount) });
    if (!options?.suppressToast && pointsAmount > 0) {
      emitInstantBanner({
        title: options?.bannerTitle || 'نقاط إشراف مكتسبة',
        body: options?.bannerBody || `+${pointsAmount} نقطة إشراف (Mod)`,
        type: 'reward',
      });
    }
  } catch (error) {
    console.error('Error awarding mod points:', error);
  }
};

export const recordGamePlayed = async (userId: string) => {
  if (!isAuthenticatedOwner(userId)) return;
  try {
    const userRef = doc(db, 'users', userId);
    const snap = await getDoc(userRef);
    if (!snap.exists()) return;
    const data = snap.data();

    const dailyStats = normalizeDailyStats(data.dailyStats);
    dailyStats.gamesPlayed += 1;

    const boosters = normalizeBoostersTrackers(data.boosters, { games: 1 });
    await updateDoc(userRef, { dailyStats, boosters });
  } catch (error) {
    console.error('Error recording game played:', error);
  }
};

export const incrementInteraction = async (
  userId: string,
  type: 'like' | 'comment' | 'recommendation' | 'rating' | 'chat',
) => {
  if (!isAuthenticatedOwner(userId)) return;
  try {
    const fieldMap: Record<string, string> = {
      like: 'likesReceived',
      comment: 'commentsCount',
      recommendation: 'recommendationsAccepted',
      rating: 'ratingsCount',
      chat: 'chatMessagesCount',
    };

    if (fieldMap[type]) {
      const userRef = doc(db, 'users', userId);
      const snap = await getDoc(userRef);
      if (!snap.exists()) return;
      const data = snap.data();

      const updateObj: Record<string, any> = {
        [fieldMap[type]]: increment(1),
      };

      const dailyStats = normalizeDailyStats(data.dailyStats);
      let weeklyInteractionDelta = 0;

      if (type === 'comment') {
        dailyStats.commentsAdded += 1;
        weeklyInteractionDelta = 1;
      } else if (type === 'rating') {
        dailyStats.ratingsAdded += 1;
        weeklyInteractionDelta = 1;
      }

      updateObj.dailyStats = dailyStats;
      if (weeklyInteractionDelta > 0) {
        updateObj.boosters = normalizeBoostersTrackers(data.boosters, {
          interactions: weeklyInteractionDelta,
        });
      }

      await updateDoc(userRef, updateObj);

      let xpToAward = 0;
      if (type === 'comment') xpToAward = 10;
      else if (type === 'recommendation') xpToAward = 50;
      else if (type === 'rating') xpToAward = 5;
      else if (type === 'chat') xpToAward = 2;
      else if (type === 'like') xpToAward = 5;

      const cooldownMsMap: Record<typeof type, number> = {
        chat: 8_000,
        comment: 10_000,
        rating: 3_000,
        like: 2_000,
        recommendation: 15_000,
      };
      const cdKey = `ix:${userId}:${type}`;
      const canAwardByCooldown = checkActionCooldown(cdKey, cooldownMsMap[type]).allowed;
      const canAwardByQuota = consumeDailyInteractionXpQuota(userId, type);

      if (xpToAward > 0 && canAwardByCooldown && canAwardByQuota) {
        recordActionTimestamp(cdKey);
        await awardXP(userId, xpToAward, false, undefined, {
          suppressToast: type === 'chat',
        });
      }
    }
  } catch (error) {
    console.error('Error incrementing interaction:', error);
  }
};

export const recordEpisodeWatch = async (
  userId: string,
  anime?: {
    _id: string;
    title: string;
    posterUrl: string;
    releaseYear: string;
    episodes?: any[];
    episodesCount?: number;
  },
  episodeNum?: number,
) => {
  if (!isAuthenticatedOwner(userId)) {
    if (anime && episodeNum !== undefined) {
      try {
        const { listService } = await import('./listService');
        const entries = await listService.getAnimeEntries(userId);
        const existing = entries.find((e) => e.id === anime._id);
        const watched = Array.isArray(existing?.watchedEpisodes) ? [...existing.watchedEpisodes] : [];
        if (!watched.some((w) => Number(w) === Number(episodeNum))) {
          watched.push(Number(episodeNum));
          await listService.saveAnimeEntry(userId, anime._id, {
            title: anime.title,
            posterUrl: anime.posterUrl,
            releaseYear: anime.releaseYear || '',
            status: !existing?.status || existing.status === 'none' ? 'watching' : existing.status,
            watchedEpisodes: watched,
            progress: watched.length,
          });
        }
      } catch {}
    }
    return;
  }

  try {
    const userRef = doc(db, 'users', userId);
    const snap = await getDoc(userRef);
    if (!snap.exists()) return;
    const userData = snap.data();

    let isAlreadyWatched = false;
    let newlyCompleted = false;
    let playedNewEpisode = false;
    let watchedEpisodes: number[] = [];
    let currentStatus = 'none';

    if (anime && episodeNum !== undefined) {
      const entryRef = doc(db, 'users', userId, 'animeEntries', anime._id);
      const entrySnap = await getDoc(entryRef);
      const exists = entrySnap.exists();

      if (exists) {
        const entryData = entrySnap.data();
        watchedEpisodes = entryData.watchedEpisodes || [];
        currentStatus = entryData.status || 'none';
      }

      isAlreadyWatched = watchedEpisodes.some((w: any) => Number(w) === Number(episodeNum));

      if (!isAlreadyWatched) {
        playedNewEpisode = true;
        watchedEpisodes.push(Number(episodeNum));
        watchedEpisodes = Array.from(
          new Set(watchedEpisodes.map((w: any) => Number(w)).filter((w: number) => !isNaN(w) && w > 0)),
        ).sort((a, b) => a - b);

        const totalEps = Number(anime.episodesCount || anime.episodes?.length || 0);
        let statusToSave = currentStatus;
        if (totalEps > 0 && watchedEpisodes.length >= totalEps && currentStatus !== 'completed') {
          statusToSave = 'completed';
          newlyCompleted = true;
        } else if (statusToSave === 'none' || !statusToSave) {
          statusToSave = 'watching';
        }

        const payload: any = {
          animeId: anime._id,
          title: anime.title,
          posterUrl: anime.posterUrl,
          releaseYear: anime.releaseYear || '',
          updatedAt: serverTimestamp(),
          watchedEpisodes,
          progress: watchedEpisodes.length,
          status: statusToSave,
        };

        if (!exists) {
          payload.addedAt = serverTimestamp();
        }

        await setDoc(entryRef, payload, { merge: true });

        try {
          const { listService } = await import('./listService');
          listService.invalidateUserCache(userId, anime._id);
        } catch {}
      }
    } else {
      playedNewEpisode = true;
    }

    if (playedNewEpisode) {
      const dailyStats = normalizeDailyStats(userData.dailyStats);
      dailyStats.episodesWatched += 1;

      const boosters = normalizeBoostersTrackers(userData.boosters, { episodes: 1 });

      const userUpdate: any = {
        dailyStats,
        boosters,
        totalEpisodesWatched: increment(1),
      };

      if (anime && currentStatus === 'none') {
        userUpdate.listCount = increment(1);
      }

      if (newlyCompleted) {
        userUpdate.completedAnimeCount = increment(1);
      }

      await updateDoc(userRef, userUpdate);
      const eco = getEconomyConfig();
      const priorEpisodesToday = Math.max(0, Number(normalizeDailyStats(userData.dailyStats).episodesWatched || 0));
      const epScaled = computeScaledDailyReward(
        eco.episodeXp,
        eco.episodeCoins,
        priorEpisodesToday,
        eco.episodeFullCapPerDay,
        eco.episodeOverflowFactor,
      );
      const epCdKey = `ep_reward:${userId}`;
      const epCooldownOk = checkActionCooldown(epCdKey, 20_000).allowed;
      let epRes: any = null;
      if (epCooldownOk) {
        recordActionTimestamp(epCdKey);
        epRes = await awardXP(userId, epScaled.xp, epScaled.coins, undefined, { suppressToast: true });
      }

      if (anime && epCooldownOk) {
        const gainedXp = epRes?.awardedXp ?? epScaled.xp;
        const gainedCoins = epRes?.awardedCoins ?? epScaled.coins;
        emitInstantBanner({
          title: 'تم تسجيل مشاهدة الحلقة',
          body: `الحلقة ${episodeNum} من ${anime.title} · +${gainedXp} XP و +${gainedCoins} كوينز${epScaled.isReduced ? ' (معدل مخفف بعد الحد اليومي)' : ''}`,
          type: 'activity',
          imageUrl: anime.posterUrl,
          linkTo: `anime_details:${anime._id}`,
        });
      }

      if (newlyCompleted && anime) {
        const compRes = await awardXP(userId, eco.animeCompleteXp, eco.animeCompleteCoins, undefined, { suppressToast: true });
        emitInstantBanner({
          title: 'أكملت الأنمي بالكامل!',
          body: `${anime.title} · مكافأة الإتمام: +${compRes?.awardedXp ?? eco.animeCompleteXp} XP و +${compRes?.awardedCoins ?? eco.animeCompleteCoins} كوينز`,
          type: 'reward',
          imageUrl: anime.posterUrl,
          linkTo: `anime_details:${anime._id}`,
        });
      }
    }
  } catch (error) {
    console.error('Error updates episode watch:', error);
  }
};

export const awardAiGamePoints = async (userId: string, score: number) => {
  if (!isAuthenticatedOwner(userId)) return;
  try {
    const userRef = doc(db, 'users', userId);
    const snap = await getDoc(userRef);
    if (!snap.exists()) return;

    const data = snap.data();
    const currentHigh = data.aiGamesPoints || 0;

    if (score > currentHigh) {
      await updateDoc(userRef, { aiGamesPoints: score });
    }
    await recordGamePlayed(userId);
    const gameCdKey = `ai_game:${userId}`;
    if (checkActionCooldown(gameCdKey, 25_000).allowed) {
      recordActionTimestamp(gameCdKey);
      await awardXP(userId, 50);
    }
  } catch (error) {
    console.error('Error awarding ai points', error);
  }
};

export const recordChapterRead = async (
  userId: string,
  manga?: {
    _id: string;
    title: string;
    posterUrl: string;
    mediaFormat?: string;
    countryOfOrigin?: string;
    releaseYear?: string | number;
    chaptersCount?: number | null;
  },
  chapterNum?: number,
  lastReadPage = 1,
) => {
  if (!manga || chapterNum === undefined || isNaN(chapterNum)) return;

  try {
    const { mangaListService } = await import('./mangaListService');
    const entries = await mangaListService.getMangaEntries(userId);
    const existing = entries.find((e) => e.id === manga._id);
    const readList = Array.isArray(existing?.readChapters) ? [...existing.readChapters] : [];
    const isNewChapter = !readList.some((c) => Number(c) === Number(chapterNum));

    if (isNewChapter) {
      readList.push(Number(chapterNum));
    }

    const sortedRead = Array.from(
      new Set(readList.map((n) => Number(n)).filter((n) => !isNaN(n) && n >= 0)),
    ).sort((a, b) => a - b);

    const totalChapters = Number(manga.chaptersCount || existing?.chaptersCount || 0);
    const isNewlyCompleted =
      totalChapters > 0 && sortedRead.length >= totalChapters && existing?.status !== 'completed';

    const nextStatus = isNewlyCompleted
      ? 'completed'
      : !existing?.status || existing.status === 'none' || existing.status === 'plan_to_watch'
      ? 'watching'
      : existing.status;

    await mangaListService.saveMangaEntry(userId, manga._id, {
      title: manga.title,
      posterUrl: manga.posterUrl || existing?.posterUrl || '',
      mediaFormat: manga.mediaFormat || existing?.mediaFormat || 'manga',
      countryOfOrigin: manga.countryOfOrigin || existing?.countryOfOrigin || 'JP',
      releaseYear: manga.releaseYear ? String(manga.releaseYear) : existing?.releaseYear || '',
      chaptersCount: manga.chaptersCount || existing?.chaptersCount || undefined,
      status: nextStatus,
      readChapters: sortedRead,
      lastReadChapter: Number(chapterNum),
      lastReadPage: Math.max(1, Number(lastReadPage) || 1),
      progress: sortedRead.length,
    });

    if (isNewChapter && isAuthenticatedOwner(userId)) {
      const userRef = doc(db, 'users', userId);
      const userSnap = await getDoc(userRef);
      const userData = userSnap.exists() ? userSnap.data() : {};

      const dailyStats = normalizeDailyStats(userData.dailyStats);
      dailyStats.chaptersRead += 1;
      const boosters = normalizeBoostersTrackers(userData.boosters, { chapters: 1 });

      await updateDoc(userRef, {
        totalChaptersRead: increment(1),
        dailyStats,
        boosters,
      }).catch(() => {});

      const eco = getEconomyConfig();
      const priorChaptersToday = Math.max(0, Number(normalizeDailyStats(userData.dailyStats).chaptersRead || 0));
      const chScaled = computeScaledDailyReward(
        eco.chapterXp,
        eco.chapterCoins,
        priorChaptersToday,
        eco.chapterFullCapPerDay,
        eco.chapterOverflowFactor,
      );
      const chCdKey = `ch_reward:${userId}`;
      const chCooldownOk = checkActionCooldown(chCdKey, 12_000).allowed;
      if (chCooldownOk) {
        recordActionTimestamp(chCdKey);
        const chRes = await awardXP(userId, chScaled.xp, chScaled.coins, undefined, { suppressToast: true });
        emitInstantBanner({
          title: 'تم تسجيل قراءة الفصل',
          body: `الفصل ${chapterNum} من ${manga.title} · +${chRes?.awardedXp ?? chScaled.xp} XP و +${chRes?.awardedCoins ?? chScaled.coins} كوينز${chScaled.isReduced ? ' (معدل مخفف بعد الحد اليومي)' : ''}`,
          type: 'activity',
          imageUrl: manga.posterUrl,
          linkTo: `manga_details:${manga._id}`,
        });
      }

      if (isNewlyCompleted) {
        const compRes = await awardXP(userId, eco.mangaCompleteXp, eco.mangaCompleteCoins, undefined, { suppressToast: true });
        emitInstantBanner({
          title: 'أكملت العمل بالكامل!',
          body: `${manga.title} · مكافأة الإتمام: +${compRes?.awardedXp ?? eco.mangaCompleteXp} XP و +${compRes?.awardedCoins ?? eco.mangaCompleteCoins} كوينز`,
          type: 'reward',
          imageUrl: manga.posterUrl,
          linkTo: `manga_details:${manga._id}`,
        });
      }
    }
  } catch (error) {
    console.warn('recordChapterRead error:', error);
  }
};

export const reconcileAllProgressionStats = async (userId: string, existingUserData?: any) => {
  if (!isAuthenticatedOwner(userId)) return;
  try {
    const [{ listService }, { mangaListService }] = await Promise.all([
      import('./listService'),
      import('./mangaListService'),
    ]);
    await Promise.all([
      listService.reconcileUserStats(userId, undefined, existingUserData),
      mangaListService.reconcileMangaStats(userId, existingUserData),
    ]);
  } catch {}
};

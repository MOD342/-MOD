import { useEffect, useState } from 'react';
import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { handleFirestoreError, OperationType } from '../firebaseUtils';

export interface EconomyConfig {
  // Anime episode watching (in-app / offline player)
  episodeXp: number;
  episodeCoins: number;
  episodeFullCapPerDay: number;
  episodeOverflowFactor: number; // 0..1 after daily cap

  // Anime completion bonus when completed organically in-app
  animeCompleteXp: number;
  animeCompleteCoins: number;

  // Manga/Manhwa chapter reading (in-app reader)
  chapterXp: number;
  chapterCoins: number;
  chapterFullCapPerDay: number;
  chapterOverflowFactor: number; // 0..1 after daily cap

  // Manga completion bonus when completed organically in-app
  mangaCompleteXp: number;
  mangaCompleteCoins: number;

  // Manual completion (external tracker / binge / import) unified caps
  manualCompleteDailyCap: number;
  manualTier1Xp: number;
  manualTier1Coins: number;
  manualTier2Xp: number;
  manualTier2Coins: number;
  manualTier3Xp: number;
  manualTier3Coins: number;
  manualTier4Xp: number;
  manualTier4Coins: number;
  manualTier5Xp: number;
  manualTier5Coins: number;

  // Support Ads defaults (can also be overridden in monetization doc)
  adRewardCoins: number;
  adRewardXp: number;
  adDailyLimit: number;
  adStreakStep: number;
  adStreakBonusCoins: number;

  updatedAt?: string;
}

export const DEFAULT_ECONOMY_CONFIG: EconomyConfig = {
  episodeXp: 25,
  episodeCoins: 10,
  episodeFullCapPerDay: 8,
  episodeOverflowFactor: 0.4,

  animeCompleteXp: 120,
  animeCompleteCoins: 40,

  chapterXp: 8,
  chapterCoins: 3,
  chapterFullCapPerDay: 15,
  chapterOverflowFactor: 0.3,

  mangaCompleteXp: 100,
  mangaCompleteCoins: 30,

  manualCompleteDailyCap: 5,
  manualTier1Xp: 40,
  manualTier1Coins: 10,
  manualTier2Xp: 80,
  manualTier2Coins: 20,
  manualTier3Xp: 140,
  manualTier3Coins: 35,
  manualTier4Xp: 220,
  manualTier4Coins: 55,
  manualTier5Xp: 300,
  manualTier5Coins: 75,

  adRewardCoins: 15,
  adRewardXp: 40,
  adDailyLimit: 8,
  adStreakStep: 4,
  adStreakBonusCoins: 50,
};

const STORAGE_KEY = 'otaku_economy_config_v1';

function sanitizeNumber(value: unknown, fallback: number, min: number, max: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function normalizeEconomyConfig(raw?: Partial<EconomyConfig> | null): EconomyConfig {
  const src = raw && typeof raw === 'object' ? raw : {};
  const d = DEFAULT_ECONOMY_CONFIG;
  return {
    episodeXp: Math.round(sanitizeNumber(src.episodeXp, d.episodeXp, 0, 500)),
    episodeCoins: Math.round(sanitizeNumber(src.episodeCoins, d.episodeCoins, 0, 200)),
    episodeFullCapPerDay: Math.round(sanitizeNumber(src.episodeFullCapPerDay, d.episodeFullCapPerDay, 1, 100)),
    episodeOverflowFactor: Number(sanitizeNumber(src.episodeOverflowFactor, d.episodeOverflowFactor, 0, 1).toFixed(2)),

    animeCompleteXp: Math.round(sanitizeNumber(src.animeCompleteXp, d.animeCompleteXp, 0, 1000)),
    animeCompleteCoins: Math.round(sanitizeNumber(src.animeCompleteCoins, d.animeCompleteCoins, 0, 500)),

    chapterXp: Math.round(sanitizeNumber(src.chapterXp, d.chapterXp, 0, 200)),
    chapterCoins: Math.round(sanitizeNumber(src.chapterCoins, d.chapterCoins, 0, 100)),
    chapterFullCapPerDay: Math.round(sanitizeNumber(src.chapterFullCapPerDay, d.chapterFullCapPerDay, 1, 200)),
    chapterOverflowFactor: Number(sanitizeNumber(src.chapterOverflowFactor, d.chapterOverflowFactor, 0, 1).toFixed(2)),

    mangaCompleteXp: Math.round(sanitizeNumber(src.mangaCompleteXp, d.mangaCompleteXp, 0, 1000)),
    mangaCompleteCoins: Math.round(sanitizeNumber(src.mangaCompleteCoins, d.mangaCompleteCoins, 0, 500)),

    manualCompleteDailyCap: Math.round(sanitizeNumber(src.manualCompleteDailyCap, d.manualCompleteDailyCap, 0, 50)),
    manualTier1Xp: Math.round(sanitizeNumber(src.manualTier1Xp, d.manualTier1Xp, 0, 500)),
    manualTier1Coins: Math.round(sanitizeNumber(src.manualTier1Coins, d.manualTier1Coins, 0, 200)),
    manualTier2Xp: Math.round(sanitizeNumber(src.manualTier2Xp, d.manualTier2Xp, 0, 500)),
    manualTier2Coins: Math.round(sanitizeNumber(src.manualTier2Coins, d.manualTier2Coins, 0, 200)),
    manualTier3Xp: Math.round(sanitizeNumber(src.manualTier3Xp, d.manualTier3Xp, 0, 800)),
    manualTier3Coins: Math.round(sanitizeNumber(src.manualTier3Coins, d.manualTier3Coins, 0, 300)),
    manualTier4Xp: Math.round(sanitizeNumber(src.manualTier4Xp, d.manualTier4Xp, 0, 1000)),
    manualTier4Coins: Math.round(sanitizeNumber(src.manualTier4Coins, d.manualTier4Coins, 0, 400)),
    manualTier5Xp: Math.round(sanitizeNumber(src.manualTier5Xp, d.manualTier5Xp, 0, 1500)),
    manualTier5Coins: Math.round(sanitizeNumber(src.manualTier5Coins, d.manualTier5Coins, 0, 500)),

    adRewardCoins: Math.round(sanitizeNumber(src.adRewardCoins, d.adRewardCoins, 0, 200)),
    adRewardXp: Math.round(sanitizeNumber(src.adRewardXp, d.adRewardXp, 0, 500)),
    adDailyLimit: Math.round(sanitizeNumber(src.adDailyLimit, d.adDailyLimit, 1, 50)),
    adStreakStep: Math.round(sanitizeNumber(src.adStreakStep, d.adStreakStep, 2, 20)),
    adStreakBonusCoins: Math.round(sanitizeNumber(src.adStreakBonusCoins, d.adStreakBonusCoins, 0, 500)),

    updatedAt: typeof src.updatedAt === 'string' ? src.updatedAt : undefined,
  };
}

function readCachedConfig(): EconomyConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_ECONOMY_CONFIG;
    return normalizeEconomyConfig(JSON.parse(raw));
  } catch {
    return DEFAULT_ECONOMY_CONFIG;
  }
}

let memoryConfig: EconomyConfig = readCachedConfig();
let hasSubscribed = false;
let unsubscribeFn: (() => void) | null = null;
const listeners = new Set<() => void>();

function notifyAll() {
  listeners.forEach((fn) => {
    try {
      fn();
    } catch {}
  });
}

export function ensureEconomyConfigSubscribed() {
  if (hasSubscribed) return;
  hasSubscribed = true;
  try {
    unsubscribeFn = onSnapshot(
      doc(db, 'globalSettings', 'economyConfig'),
      (snap) => {
        if (snap.exists()) {
          memoryConfig = normalizeEconomyConfig(snap.data() as Partial<EconomyConfig>);
          try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(memoryConfig));
          } catch {}
        } else {
          memoryConfig = DEFAULT_ECONOMY_CONFIG;
        }
        notifyAll();
      },
      (err) => {
        console.warn('economyConfig listener warning:', err);
      },
    );
  } catch (err) {
    console.warn('economyConfig setup failed:', err);
  }
}

export function stopEconomyConfigSubscription() {
  if (unsubscribeFn) {
    unsubscribeFn();
    unsubscribeFn = null;
  }
  hasSubscribed = false;
}

export function getEconomyConfig(): EconomyConfig {
  ensureEconomyConfigSubscribed();
  return memoryConfig;
}

export function useEconomyConfig(): EconomyConfig {
  const [cfg, setCfg] = useState<EconomyConfig>(() => getEconomyConfig());
  useEffect(() => {
    ensureEconomyConfigSubscribed();
    const update = () => setCfg(memoryConfig);
    listeners.add(update);
    update();
    return () => {
      listeners.delete(update);
    };
  }, []);
  return cfg;
}

export async function saveEconomyConfig(next: Partial<EconomyConfig>): Promise<EconomyConfig> {
  const normalized = normalizeEconomyConfig({
    ...memoryConfig,
    ...next,
    updatedAt: new Date().toISOString(),
  });
  const firestorePayload: Record<string, any> = {};
  for (const [k, v] of Object.entries(normalized)) {
    if (v !== undefined) firestorePayload[k] = v;
  }
  try {
    await setDoc(doc(db, 'globalSettings', 'economyConfig'), firestorePayload, { merge: true });
    // Keep monetization doc ad reward fields aligned with economy config
    setDoc(
      doc(db, 'globalSettings', 'monetization'),
      {
        rewardCoins: normalized.adRewardCoins,
        rewardXp: normalized.adRewardXp,
        dailyLimit: normalized.adDailyLimit,
        updatedAt: normalized.updatedAt,
      },
      { merge: true },
    ).catch(() => {});
    memoryConfig = normalized;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
    } catch {}
    notifyAll();
    return normalized;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'globalSettings/economyConfig');
    throw error;
  }
}

/**
 * Computes scaled daily reward (full payout up to daily full cap, softer payout afterwards).
 */
export function computeScaledDailyReward(
  baseXp: number,
  baseCoins: number,
  priorCountToday: number,
  fullCapPerDay: number,
  overflowFactor: number,
): { xp: number; coins: number; isReduced: boolean } {
  const isReduced = priorCountToday >= fullCapPerDay;
  if (!isReduced) {
    return {
      xp: Math.max(0, Math.round(baseXp)),
      coins: Math.max(0, Math.round(baseCoins)),
      isReduced: false,
    };
  }
  const factor = Math.max(0, Math.min(1, overflowFactor));
  return {
    xp: baseXp > 0 && factor > 0 ? Math.max(1, Math.round(baseXp * factor)) : 0,
    coins: baseCoins > 0 && factor > 0 ? Math.max(1, Math.round(baseCoins * factor)) : 0,
    isReduced: true,
  };
}

/**
 * Unified, capped manual completion reward for BOTH Anime and Manga/Manhwa.
 * Prevents large-work inflation (e.g., 1,100-ep anime or 500-ch manhwa marked completed at once).
 */
export function computeManualCompletionReward(
  kind: 'anime' | 'manga',
  countRaw: number,
  config: EconomyConfig = getEconomyConfig(),
): { xp: number; coins: number; requiredQuestions: 1 | 2 | 3; tierLabel: string } {
  const count = Math.max(1, Number(countRaw) || (kind === 'anime' ? 12 : 24));

  if (kind === 'anime') {
    if (count <= 1) {
      return { xp: config.manualTier1Xp, coins: config.manualTier1Coins, requiredQuestions: 1, tierLabel: 'فيلم / حلقة واحدة' };
    }
    if (count <= 13) {
      return { xp: config.manualTier2Xp, coins: config.manualTier2Coins, requiredQuestions: 1, tierLabel: 'عمل قصير' };
    }
    if (count <= 26) {
      return { xp: config.manualTier3Xp, coins: config.manualTier3Coins, requiredQuestions: 2, tierLabel: 'عمل متوسط' };
    }
    if (count <= 100) {
      return { xp: config.manualTier4Xp, coins: config.manualTier4Coins, requiredQuestions: 2, tierLabel: 'عمل طويل' };
    }
    return { xp: config.manualTier5Xp, coins: config.manualTier5Coins, requiredQuestions: 3, tierLabel: 'عمل ضخم (+100)' };
  }

  // Manga / Manhwa / Manhua
  if (count <= 5) {
    return { xp: config.manualTier1Xp, coins: config.manualTier1Coins, requiredQuestions: 1, tierLabel: 'ون شوت / قصير جداً' };
  }
  if (count <= 30) {
    return { xp: config.manualTier2Xp, coins: config.manualTier2Coins, requiredQuestions: 1, tierLabel: 'عمل قصير' };
  }
  if (count <= 80) {
    return { xp: config.manualTier3Xp, coins: config.manualTier3Coins, requiredQuestions: 2, tierLabel: 'عمل متوسط' };
  }
  if (count <= 200) {
    return { xp: config.manualTier4Xp, coins: config.manualTier4Coins, requiredQuestions: 2, tierLabel: 'عمل طويل' };
  }
  return { xp: config.manualTier5Xp, coins: config.manualTier5Coins, requiredQuestions: 3, tierLabel: 'عمل ضخم (+200)' };
}

import { BOSS_ORDER } from './data';
import type { BossId, BossMasteryRecord, MasterySaveData } from './types';

const STORAGE_KEY = 'otakuhub_kage_blade_v1';

function createDefaultBossRecord(unlockedDojo = false): BossMasteryRecord {
  return {
    wins: 0,
    bestTimeSec: null,
    noHitAscensions: [],
    unlockedDojo,
  };
}

export function createDefaultSave(): MasterySaveData {
  const bosses = {} as Record<BossId, BossMasteryRecord>;
  for (const id of BOSS_ORDER) {
    bosses[id] = createDefaultBossRecord(id === 'gate_warden');
  }

  return {
    version: 1,
    unlockedAscension: 1,
    inkShards: 0,
    totalRuns: 0,
    totalDeaths: 0,
    totalWins: 0,
    bestRank: null,
    bestAscensionCleared: 0,
    secretBossDefeated: false,
    muted: false,
    upgrades: {
      vitality: 0,
      blade: 0,
      flasks: 0,
      focus: 0,
      resilience: 0,
    },
    bosses,
    ascensionClears: {},
  };
}

export function loadMasterySave(): MasterySaveData {
  const base = createDefaultSave();
  if (typeof window === 'undefined') return base;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw) as Partial<MasterySaveData>;
    if (!parsed || typeof parsed !== 'object') return base;

    const merged: MasterySaveData = {
      ...base,
      ...parsed,
      unlockedAscension: (Math.min(5, Math.max(1, Number(parsed.unlockedAscension || 1))) as 1 | 2 | 3 | 4 | 5),
      inkShards: Math.max(0, Math.floor(Number(parsed.inkShards || 0))),
      totalRuns: Math.max(0, Math.floor(Number(parsed.totalRuns || 0))),
      totalDeaths: Math.max(0, Math.floor(Number(parsed.totalDeaths || 0))),
      totalWins: Math.max(0, Math.floor(Number(parsed.totalWins || 0))),
      bestAscensionCleared: Math.min(5, Math.max(0, Math.floor(Number(parsed.bestAscensionCleared || 0)))),
      secretBossDefeated: Boolean(parsed.secretBossDefeated),
      muted: Boolean(parsed.muted),
      upgrades: {
        ...base.upgrades,
        ...(parsed.upgrades || {}),
      },
      bosses: { ...base.bosses },
      ascensionClears: parsed.ascensionClears || {},
    };

    for (const id of BOSS_ORDER) {
      const existing = parsed.bosses?.[id];
      merged.bosses[id] = {
        wins: Math.max(0, Math.floor(Number(existing?.wins || 0))),
        bestTimeSec: typeof existing?.bestTimeSec === 'number' && Number.isFinite(existing.bestTimeSec) ? existing.bestTimeSec : null,
        noHitAscensions: Array.isArray(existing?.noHitAscensions) ? existing.noHitAscensions.filter((n) => n >= 1 && n <= 5) : [],
        unlockedDojo: id === 'gate_warden' || Boolean(existing?.unlockedDojo),
      };
    }

    return merged;
  } catch {
    return base;
  }
}

export function persistMasterySave(save: MasterySaveData): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(save));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function rankWeight(rank: 'S+' | 'S' | 'A' | 'B' | 'C' | null): number {
  switch (rank) {
    case 'S+':
      return 5;
    case 'S':
      return 4;
    case 'A':
      return 3;
    case 'B':
      return 2;
    case 'C':
      return 1;
    default:
      return 0;
  }
}

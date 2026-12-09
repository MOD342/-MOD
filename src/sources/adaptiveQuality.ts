// Pure-JS Adaptive Bitrate & Network-Aware Quality Controller
// Safe in Browser Vite, Capacitor APK, and non-DOM contexts.

import { getDataSaverEnabled } from '../utils/appPreferences';

export type NetworkSpeedTier = 'low' | 'medium' | 'high';

export interface AdaptiveNetworkProfile {
  tier: NetworkSpeedTier;
  effectiveType: string;
  downlinkMbps: number | null;
  saveData: boolean;
  recommendedStartBitrate: number;
  maxAutoHeightCap: number | null;
  maxBufferLength: number;
  labelAr: string;
}

export interface HlsQualityLevelOption {
  index: number;
  height: number;
  bitrate: number;
  label: string;
}

export function getAdaptiveNetworkProfile(dataSaverOverride?: boolean): AdaptiveNetworkProfile {
  const prefDataSaver =
    typeof dataSaverOverride === 'boolean' ? dataSaverOverride : getDataSaverEnabled();

  let effectiveType = 'unknown';
  let downlinkMbps: number | null = null;
  let browserSaveData = false;

  try {
    const nav = typeof navigator !== 'undefined' ? (navigator as any) : null;
    const conn = nav?.connection || nav?.mozConnection || nav?.webkitConnection;
    if (conn) {
      if (typeof conn.effectiveType === 'string') effectiveType = conn.effectiveType;
      if (typeof conn.downlink === 'number' && Number.isFinite(conn.downlink) && conn.downlink > 0) {
        downlinkMbps = conn.downlink;
      }
      browserSaveData = Boolean(conn.saveData);
    }
  } catch {}

  const saveData = prefDataSaver || browserSaveData;

  if (
    saveData ||
    effectiveType === 'slow-2g' ||
    effectiveType === '2g' ||
    (downlinkMbps !== null && downlinkMbps < 1.8)
  ) {
    return {
      tier: 'low',
      effectiveType,
      downlinkMbps,
      saveData,
      recommendedStartBitrate: 450_000,
      maxAutoHeightCap: 480,
      maxBufferLength: 18,
      labelAr: saveData ? 'توفير البيانات (480p)' : 'شبكة بطيئة · تكيّف تلقائي',
    };
  }

  if (effectiveType === '3g' || (downlinkMbps !== null && downlinkMbps < 4.5)) {
    return {
      tier: 'medium',
      effectiveType,
      downlinkMbps,
      saveData: false,
      recommendedStartBitrate: 1_400_000,
      maxAutoHeightCap: 720,
      maxBufferLength: 28,
      labelAr: 'اتصال متوسط · حتى 720p',
    };
  }

  return {
    tier: 'high',
    effectiveType,
    downlinkMbps,
    saveData: false,
    recommendedStartBitrate: 3_500_000,
    maxAutoHeightCap: null,
    maxBufferLength: 35,
    labelAr: 'اتصال سريع · جودة تلقائية كاملة',
  };
}

export function normalizeHlsLevels(
  levels: Array<{ height?: number; bitrate?: number }>,
): HlsQualityLevelOption[] {
  if (!Array.isArray(levels) || levels.length === 0) return [];
  const byHeight = new Map<number, HlsQualityLevelOption>();

  levels.forEach((lvl, idx) => {
    const height = Number(lvl?.height || 0);
    const bitrate = Number(lvl?.bitrate || 0);
    const key = height > 0 ? height : -idx - 1;
    const label =
      height > 0
        ? `${height}p`
        : bitrate > 0
        ? `${Math.max(100, Math.round(bitrate / 1000))} kbps`
        : `جودة ${idx + 1}`;
    const existing = byHeight.get(key);
    if (!existing || bitrate > existing.bitrate) {
      byHeight.set(key, { index: idx, height, bitrate, label });
    }
  });

  return Array.from(byHeight.values()).sort((a, b) => {
    if (a.height !== b.height) return b.height - a.height;
    return b.bitrate - a.bitrate;
  });
}

export function selectHlsAutoLevelCap(
  levels: Array<{ height?: number; bitrate?: number }>,
  maxHeightCap: number | null,
): number {
  if (maxHeightCap === null || !Array.isArray(levels) || levels.length === 0) {
    return -1;
  }

  let bestIdx = -1;
  let bestHeight = -1;
  levels.forEach((lvl, idx) => {
    const h = Number(lvl?.height || 0);
    if (h > 0 && h <= maxHeightCap && h >= bestHeight) {
      bestHeight = h;
      bestIdx = idx;
    }
  });

  if (bestIdx !== -1) return bestIdx;

  // If all available levels exceed maxHeightCap, cap to the lowest height level
  let lowestIdx = -1;
  let lowestHeight = Infinity;
  levels.forEach((lvl, idx) => {
    const h = Number(lvl?.height || 0);
    if (h > 0 && h < lowestHeight) {
      lowestHeight = h;
      lowestIdx = idx;
    }
  });
  return lowestIdx;
}

export function parseResolutionHeightFromLabel(label?: string): number {
  const raw = String(label || '').trim().toLowerCase();
  const numMatch = raw.match(/(\d{3,4})\s*p?/);
  if (numMatch?.[1]) {
    const n = parseInt(numMatch[1], 10);
    if (Number.isFinite(n) && n >= 144 && n <= 2160) return n;
  }
  if (raw.includes('fhd') || raw.includes('full')) return 1080;
  if (raw.includes('hd')) return 720;
  if (raw.includes('sd') || raw.includes('low')) return 480;
  return 720;
}

export function pickBestAdaptiveMp4SourceIndex<
  T extends { label?: string; type?: string; file?: string },
>(sources: T[], profile: AdaptiveNetworkProfile): number {
  if (!Array.isArray(sources) || sources.length === 0) return 0;
  const maxHeight = profile.maxAutoHeightCap ?? 2160;

  let bestEligibleIdx = -1;
  let bestEligibleHeight = -1;
  let lowestIdx = 0;
  let lowestHeight = Infinity;

  sources.forEach((src, idx) => {
    if (!src?.file) return;
    const h = parseResolutionHeightFromLabel(src.label);
    if (h < lowestHeight) {
      lowestHeight = h;
      lowestIdx = idx;
    }
    if (h <= maxHeight && h > bestEligibleHeight) {
      bestEligibleHeight = h;
      bestEligibleIdx = idx;
    }
  });

  if (bestEligibleIdx !== -1) return bestEligibleIdx;
  return lowestIdx;
}

export function pickDowngradedMp4Source<
  T extends { file: string; label?: string; type?: string },
>(sources: T[], currentUrl: string): T | null {
  if (!Array.isArray(sources) || sources.length < 2) return null;
  const current = sources.find((s) => s.file === currentUrl);
  const currentHeight = parseResolutionHeightFromLabel(current?.label);

  const lowerCandidates = sources
    .filter((s) => s.file && s.file !== currentUrl && parseResolutionHeightFromLabel(s.label) < currentHeight)
    .sort((a, b) => parseResolutionHeightFromLabel(b.label) - parseResolutionHeightFromLabel(a.label));

  return lowerCandidates[0] || null;
}

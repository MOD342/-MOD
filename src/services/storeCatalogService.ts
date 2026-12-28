import { useEffect, useState } from 'react';
import {
  Sparkles,
  Crown,
  Flame,
  Star,
  Shield,
  Gem,
  Zap,
  Swords,
  Ghost,
  Moon,
  Sun,
  Heart,
  Eye,
  Skull,
  Award,
  Trophy,
  Palette,
} from 'lucide-react';
import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { handleFirestoreError, OperationType } from '../firebaseUtils';
import {
  STORE_ITEMS_SORTED,
  StoreCategory,
  StoreItem,
  ValuationGrade,
  computeItemValuation,
  evaluateSeasonalStoreItems,
} from '../data/storeItems';
import { clientCache } from '../utils/clientCache';

export const STORE_ICON_MAP: Record<string, any> = {
  Crown,
  Sparkles,
  Flame,
  Star,
  Shield,
  Gem,
  Zap,
  Swords,
  Ghost,
  Moon,
  Sun,
  Heart,
  Eye,
  Skull,
  Award,
  Trophy,
  Palette,
};

export const STORE_ICON_OPTIONS = Object.keys(STORE_ICON_MAP);

export interface CustomFramePreset {
  id: string;
  label: string;
  frameGradient: string;
  frameGlow: string;
  avatarShape: NonNullable<StoreItem['avatarShape']>;
}

export const CUSTOM_FRAME_PRESETS: CustomFramePreset[] = [
  {
    id: 'royal_crimson',
    label: 'قرمزي ملكي (سداسي)',
    frameGradient: 'bg-gradient-to-br from-[#FF1744] via-amber-400 to-rose-700',
    frameGlow: 'shadow-[0_0_24px_rgba(255,23,68,0.5)]',
    avatarShape: 'hexagon',
  },
  {
    id: 'cosmic_gold',
    label: 'ذهب كوني (مثمن)',
    frameGradient: 'bg-gradient-to-tr from-amber-300 via-yellow-500 to-purple-600',
    frameGlow: 'shadow-[0_0_24px_rgba(251,191,36,0.5)]',
    avatarShape: 'octagon',
  },
  {
    id: 'cyber_emerald',
    label: 'زمردي نيون (معين)',
    frameGradient: 'bg-gradient-to-br from-emerald-300 via-cyan-400 to-blue-600',
    frameGlow: 'shadow-[0_0_24px_rgba(16,185,129,0.5)]',
    avatarShape: 'rhombus',
  },
  {
    id: 'shadow_violet',
    label: 'بنفسجي ظلال (منحني)',
    frameGradient: 'bg-gradient-to-tr from-fuchsia-500 via-purple-500 to-indigo-500',
    frameGlow: 'shadow-[0_0_24px_rgba(168,85,247,0.5)]',
    avatarShape: 'squircle',
  },
  {
    id: 'inferno_circle',
    label: 'ناري متوهج (دائري)',
    frameGradient: 'bg-gradient-to-r from-orange-500 via-red-500 to-amber-300',
    frameGlow: 'shadow-[0_0_22px_rgba(249,115,22,0.5)]',
    avatarShape: 'circle',
  },
];

export interface CustomCardPreset {
  id: string;
  label: string;
  commentCardStyle: string;
  commentCardDecor: string;
  commentCardAccent: string;
  commentCardKind: NonNullable<StoreItem['commentCardKind']>;
}

export const CUSTOM_CARD_PRESETS: CustomCardPreset[] = [
  {
    id: 'vip_obsidian',
    label: 'أوبسيديان ذهبي فاخر',
    commentCardStyle:
      'bg-gradient-to-br from-[#16121e] via-[#0c0a12] to-[#1a140d] border border-amber-400/50 shadow-[0_0_24px_rgba(251,191,36,0.16)]',
    commentCardDecor: 'sparkle_dust',
    commentCardAccent: '#fbbf24',
    commentCardKind: 'fx',
  },
  {
    id: 'crimson_eclipse',
    label: 'كسوف قرمزي',
    commentCardStyle:
      'bg-gradient-to-l from-[#240b14] via-[#10090e] to-[#09090d] border border-[#FF1744]/50 shadow-[0_0_24px_rgba(255,23,68,0.18)]',
    commentCardDecor: 'sakura',
    commentCardAccent: '#ff1744',
    commentCardKind: 'art',
  },
  {
    id: 'aurora_cyan',
    label: 'شفق أزرق نيون',
    commentCardStyle:
      'bg-gradient-to-br from-[#091826] via-[#0b101b] to-[#110c22] border border-cyan-400/45 shadow-[0_0_24px_rgba(34,211,238,0.15)]',
    commentCardDecor: 'prism',
    commentCardAccent: '#22d3ee',
    commentCardKind: 'fx',
  },
  {
    id: 'imperial_violet',
    label: 'بنفسجي إمبراطوري',
    commentCardStyle:
      'bg-gradient-to-r from-[#1d0f2e] via-[#120b1d] to-[#0d0d16] border border-purple-400/50 shadow-[0_0_22px_rgba(192,132,252,0.18)]',
    commentCardDecor: 'constellation',
    commentCardAccent: '#c084fc',
    commentCardKind: 'symbol',
  },
];

export interface CustomStoreItemRecord {
  id: string;
  name: string;
  desc: string;
  type: Exclude<StoreCategory, 'aura' | 'booster'>;
  price: number;
  minLevel: number;
  valuationGrade: ValuationGrade;
  animeOrigin?: string;
  img?: string;
  color?: string;
  iconName?: string;
  frameGradient?: string;
  frameGlow?: string;
  avatarShape?: StoreItem['avatarShape'];
  commentCardStyle?: string;
  commentCardBadge?: string;
  commentCardDecor?: string;
  commentCardAccent?: string;
  commentCardKind?: StoreItem['commentCardKind'];
  visibility: 'exclusive_gift' | 'public';
  adTrialEligible?: boolean;
  vipOnly?: boolean;
  realPriceLabel?: string;
  createdAt?: string;
}

const LOCAL_STORAGE_KEY = 'otaku_custom_store_catalog_v1';

let memoryCustomItems: StoreItem[] = loadCachedCustomItems();
let memoryItemMap = new Map<string, StoreItem>();
let hasSubscribedCatalog = false;
let unsubscribeFirestore: (() => void) | null = null;
const listeners = new Set<() => void>();

function hydrateCustomItem(raw: CustomStoreItemRecord): StoreItem {
  const gradeRatioMap: Record<ValuationGrade, number> = {
    'SSS+': 0.96,
    SS: 0.78,
    S: 0.56,
    'A+': 0.4,
    A: 0.28,
    B: 0.14,
  };
  const ratio = gradeRatioMap[raw.valuationGrade] ?? 0.92;
  const val = computeItemValuation(ratio, {
    animeOrigin: raw.animeOrigin || 'إصدار بالطلب',
  });
  const iconComp = raw.iconName && STORE_ICON_MAP[raw.iconName] ? STORE_ICON_MAP[raw.iconName] : Sparkles;

  return {
    id: raw.id,
    name: raw.name,
    desc: raw.desc || 'عنصر مخصص بالطلب من إدارة اوتاكو MOD',
    type: raw.type,
    price: Math.max(0, Number(raw.price) || 0),
    minLevel: Math.max(1, Math.min(100, Number(raw.minLevel) || 1)),
    rarity: val.rarity,
    img: raw.img || undefined,
    icon: iconComp,
    iconName: raw.iconName || 'Sparkles',
    color: raw.color || 'text-amber-300',
    frameGradient: raw.frameGradient,
    frameGlow: raw.frameGlow,
    avatarShape: raw.avatarShape,
    commentCardStyle: raw.commentCardStyle,
    commentCardBadge: raw.commentCardBadge,
    commentCardDecor: raw.commentCardDecor,
    commentCardAccent: raw.commentCardAccent,
    commentCardKind: raw.commentCardKind,
    popularityIndex: val.popularityIndex,
    animeScore: val.animeScore,
    favoritesCount: val.favoritesCount,
    valuationGrade: raw.valuationGrade || val.valuationGrade,
    marketDemand: val.marketDemand,
    animeOrigin: raw.animeOrigin || 'إصدار خاص',
    isCustom: true,
    customVisibility: raw.visibility || 'exclusive_gift',
    adTrialEligible: Boolean(raw.adTrialEligible),
    vipOnly: Boolean(raw.vipOnly),
    ...(raw.realPriceLabel ? { realPriceLabel: String(raw.realPriceLabel).trim().slice(0, 40) } : {}),
  };
}

function rebuildCatalogIndex() {
  const map = new Map<string, StoreItem>();
  STORE_ITEMS_SORTED.forEach((item) => map.set(item.id, item));

  // Merge cached seasonal items if available so comments/profile resolve them too
  try {
    const cachedSeasonal = clientCache.get<any>('client_store_seasonal_v2');
    if (cachedSeasonal) {
      evaluateSeasonalStoreItems(cachedSeasonal).forEach((item) => {
        map.set(item.id, item);
      });
    }
  } catch {}

  memoryCustomItems.forEach((item) => map.set(item.id, item));
  memoryItemMap = map;
}

function loadCachedCustomItems(): StoreItem[] {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && typeof item.id === 'string' && typeof item.name === 'string')
      .map(hydrateCustomItem);
  } catch {
    return [];
  }
}

rebuildCatalogIndex();

function notifyListeners() {
  listeners.forEach((fn) => {
    try {
      fn();
    } catch {}
  });
}

export function ensureStoreCatalogSubscribed() {
  if (hasSubscribedCatalog) return;
  hasSubscribedCatalog = true;

  try {
    unsubscribeFirestore = onSnapshot(
      doc(db, 'globalSettings', 'customStoreCatalog'),
      (snap) => {
        if (!snap.exists()) {
          memoryCustomItems = [];
          try {
            localStorage.removeItem(LOCAL_STORAGE_KEY);
          } catch {}
        } else {
          const data = snap.data();
          const list = Array.isArray(data?.items) ? (data.items as CustomStoreItemRecord[]) : [];
          memoryCustomItems = list
            .filter((item) => item && typeof item.id === 'string' && typeof item.name === 'string')
            .map(hydrateCustomItem);
          try {
            localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(list));
          } catch {}
        }
        rebuildCatalogIndex();
        notifyListeners();
      },
      (err) => {
        console.warn('Could not subscribe to customStoreCatalog:', err);
      }
    );
  } catch (err) {
    console.warn('Custom store catalog listener setup failed:', err);
  }
}

export function stopStoreCatalogSubscription() {
  if (unsubscribeFirestore) {
    unsubscribeFirestore();
    unsubscribeFirestore = null;
  }
  hasSubscribedCatalog = false;
}

export function getCustomStoreItems(): StoreItem[] {
  ensureStoreCatalogSubscribed();
  return memoryCustomItems;
}

const PURCHASED_SNAPSHOT_PREFIX = 'otaku_purchased_snapshots_v1_';

interface StoredItemSnapshot {
  id: string;
  name: string;
  desc?: string;
  type: StoreItem['type'];
  price: number;
  minLevel?: number;
  rarity?: StoreItem['rarity'];
  valuationGrade?: StoreItem['valuationGrade'];
  img?: string;
  imageStyle?: string;
  color?: string;
  bg?: string;
  border?: string;
  iconName?: string;
  frameGradient?: string;
  frameGlow?: string;
  avatarShape?: StoreItem['avatarShape'];
  commentCardStyle?: string;
  commentCardBadge?: string;
  commentCardDecor?: string;
  commentCardAccent?: string;
  commentCardKind?: StoreItem['commentCardKind'];
  animeOrigin?: string;
  popularityIndex?: number;
  animeScore?: number;
  favoritesCount?: number;
  marketDemand?: string;
}

export function getEquivalentStoreItemIds(rawId?: string | null): string[] {
  const id = String(rawId || '').trim();
  if (!id) return [];
  const ids = new Set<string>([id]);
  if (id.startsWith('season_av_')) {
    ids.add(`av_ani_${id.slice('season_av_'.length)}`);
  } else if (id.startsWith('av_ani_')) {
    ids.add(`season_av_${id.slice('av_ani_'.length)}`);
  } else if (id.startsWith('season_ban_')) {
    ids.add(`ban_ani_${id.slice('season_ban_'.length)}`);
  } else if (id.startsWith('ban_ani_')) {
    ids.add(`season_ban_${id.slice('ban_ani_'.length)}`);
  }
  return Array.from(ids);
}

export function isStoreItemOwned(
  itemOrId: StoreItem | string | null | undefined,
  purchasedItems?: string[] | null
): boolean {
  if (!itemOrId || !Array.isArray(purchasedItems) || purchasedItems.length === 0) {
    return false;
  }
  const id = typeof itemOrId === 'string' ? itemOrId : itemOrId.id;
  if (!id) return false;
  const ownedSet = new Set(purchasedItems);
  const candidates = getEquivalentStoreItemIds(id);
  return candidates.some((candidate) => ownedSet.has(candidate));
}

export function savePurchasedItemSnapshot(
  uid: string | null | undefined,
  item: StoreItem | null | undefined
): void {
  if (!uid || !item || !item.id || item.type === 'booster') return;
  try {
    const key = `${PURCHASED_SNAPSHOT_PREFIX}${uid}`;
    const raw = localStorage.getItem(key);
    const list: StoredItemSnapshot[] = raw ? JSON.parse(raw) : [];
    const filtered = Array.isArray(list) ? list.filter((s) => s && s.id !== item.id) : [];
    const snapshot: StoredItemSnapshot = {
      id: item.id,
      name: item.name,
      desc: item.desc,
      type: item.type,
      price: item.price,
      minLevel: item.minLevel,
      rarity: item.rarity,
      valuationGrade: item.valuationGrade,
      img: item.img,
      imageStyle: item.imageStyle,
      color: item.color,
      bg: item.bg,
      border: item.border,
      iconName: item.iconName,
      frameGradient: item.frameGradient,
      frameGlow: item.frameGlow,
      avatarShape: item.avatarShape,
      commentCardStyle: item.commentCardStyle,
      commentCardBadge: item.commentCardBadge,
      commentCardDecor: item.commentCardDecor,
      commentCardAccent: item.commentCardAccent,
      commentCardKind: item.commentCardKind,
      animeOrigin: item.animeOrigin,
      popularityIndex: item.popularityIndex,
      animeScore: item.animeScore,
      favoritesCount: item.favoritesCount,
      marketDemand: item.marketDemand,
    };
    filtered.unshift(snapshot);
    localStorage.setItem(key, JSON.stringify(filtered.slice(0, 180)));
  } catch {}
}

export function getPurchasedItemSnapshots(uid?: string | null): StoreItem[] {
  if (!uid) return [];
  try {
    const raw = localStorage.getItem(`${PURCHASED_SNAPSHOT_PREFIX}${uid}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((s) => s && typeof s.id === 'string' && typeof s.name === 'string' && s.type)
      .map((s: StoredItemSnapshot) => ({
        ...s,
        desc: s.desc || 'عنصر محفوظ في حقيبتك',
        rarity: s.rarity || 'common',
        icon: s.iconName && STORE_ICON_MAP[s.iconName] ? STORE_ICON_MAP[s.iconName] : Sparkles,
        popularityIndex: Number(s.popularityIndex || 0),
        animeScore: Number(s.animeScore || 0),
        favoritesCount: Number(s.favoritesCount || 0),
        valuationGrade: s.valuationGrade || 'A',
        marketDemand: (s.marketDemand || 'مستقر') as StoreItem['marketDemand'],
      }));
  } catch {
    return [];
  }
}

export function getAllKnownStoreItems(
  seasonalItems: StoreItem[] = [],
  extraSnapshots: StoreItem[] = []
): StoreItem[] {
  ensureStoreCatalogSubscribed();
  const map = new Map<string, StoreItem>(memoryItemMap);
  const canonicalImgs = new Set<string>();
  map.forEach((item) => {
    if (item.img) {
      canonicalImgs.add(item.img.split('?')[0].trim().toLowerCase());
    }
  });
  seasonalItems.forEach((item) => {
    if (map.has(item.id)) {
      map.set(item.id, item);
      return;
    }
    const imgKey = item.img ? item.img.split('?')[0].trim().toLowerCase() : '';
    if (imgKey && canonicalImgs.has(imgKey)) {
      return;
    }
    if (imgKey) canonicalImgs.add(imgKey);
    map.set(item.id, item);
  });
  extraSnapshots.forEach((item) => {
    const equivIds = getEquivalentStoreItemIds(item.id);
    if (equivIds.some((eqId) => map.has(eqId))) {
      return;
    }
    map.set(item.id, item);
  });
  return Array.from(map.values());
}

export function resolveStoreItemById(
  id?: string | null,
  extraItems?: StoreItem[]
): StoreItem | undefined {
  if (!id) return undefined;
  ensureStoreCatalogSubscribed();
  const equivIds = getEquivalentStoreItemIds(id);

  if (extraItems && extraItems.length > 0) {
    const hit = extraItems.find((i) => equivIds.includes(i.id));
    if (hit) return hit;
  }
  for (const candidateId of equivIds) {
    const direct = memoryItemMap.get(candidateId);
    if (direct) return direct;
  }

  // Re-check seasonal cache in case it updated after module init
  try {
    const cachedSeasonal = clientCache.get<any>('client_store_seasonal_v2');
    if (cachedSeasonal) {
      const evaluated = evaluateSeasonalStoreItems(cachedSeasonal);
      const hit = evaluated.find((i) => equivIds.includes(i.id));
      if (hit) {
        memoryItemMap.set(hit.id, hit);
        return hit;
      }
    }
  } catch {}
  return undefined;
}

export function useStoreCatalog() {
  const [, setVersion] = useState(0);

  useEffect(() => {
    ensureStoreCatalogSubscribed();
    const onUpdate = () => setVersion((v) => v + 1);
    listeners.add(onUpdate);
    return () => {
      listeners.delete(onUpdate);
    };
  }, []);

  return {
    customItems: memoryCustomItems,
    resolveItem: (id?: string | null, extraItems?: StoreItem[]) =>
      resolveStoreItemById(id, extraItems),
  };
}

export async function saveCustomStoreCatalog(items: CustomStoreItemRecord[]): Promise<void> {
  const cleaned: CustomStoreItemRecord[] = items.map((item) => ({
    id: String(item.id).trim(),
    name: String(item.name).trim().slice(0, 80),
    desc: String(item.desc || '').trim().slice(0, 240),
    type: item.type,
    price: Math.max(0, Math.round(Number(item.price) || 0)),
    minLevel: Math.max(1, Math.min(100, Math.round(Number(item.minLevel) || 1))),
    valuationGrade: item.valuationGrade || 'SSS+',
    animeOrigin: String(item.animeOrigin || 'إصدار خاص').trim().slice(0, 60),
    ...(item.img ? { img: String(item.img).trim() } : {}),
    ...(item.color ? { color: String(item.color).trim() } : {}),
    ...(item.iconName ? { iconName: String(item.iconName).trim() } : {}),
    ...(item.frameGradient ? { frameGradient: item.frameGradient } : {}),
    ...(item.frameGlow ? { frameGlow: item.frameGlow } : {}),
    ...(item.avatarShape ? { avatarShape: item.avatarShape } : {}),
    ...(item.commentCardStyle ? { commentCardStyle: item.commentCardStyle } : {}),
    ...(item.commentCardBadge ? { commentCardBadge: item.commentCardBadge } : {}),
    ...(item.commentCardDecor ? { commentCardDecor: item.commentCardDecor } : {}),
    ...(item.commentCardAccent ? { commentCardAccent: item.commentCardAccent } : {}),
    ...(item.commentCardKind ? { commentCardKind: item.commentCardKind } : {}),
    visibility: (item.visibility === 'public' ? 'public' : 'exclusive_gift') as CustomStoreItemRecord['visibility'],
    adTrialEligible: Boolean(item.adTrialEligible),
    vipOnly: Boolean(item.vipOnly),
    ...(item.realPriceLabel ? { realPriceLabel: String(item.realPriceLabel).trim().slice(0, 40) } : {}),
    createdAt: item.createdAt || new Date().toISOString(),
  }));

  try {
    await setDoc(
      doc(db, 'globalSettings', 'customStoreCatalog'),
      {
        items: cleaned,
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );
    memoryCustomItems = cleaned.map(hydrateCustomItem);
    try {
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(cleaned));
    } catch {}
    rebuildCatalogIndex();
    notifyListeners();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'globalSettings/customStoreCatalog');
  }
}

export function isUserVipActive(userData: any): boolean {
  if (!userData) return false;
  const tier = userData.vipTier;
  if (!tier || tier === 'none') {
    return typeof userData.vipUntil === 'number' && userData.vipUntil > Date.now();
  }
  if (userData.vipUntil === -1) return true;
  if (typeof userData.vipUntil === 'number') {
    return userData.vipUntil > Date.now();
  }
  return false;
}

export function getVipRemainingLabel(userData: any): string {
  if (!isUserVipActive(userData)) return '';
  if (userData.vipUntil === -1) return 'دائم';
  const diffMs = Math.max(0, Number(userData.vipUntil) - Date.now());
  const days = Math.ceil(diffMs / (24 * 60 * 60 * 1000));
  return days <= 1 ? 'أقل من يوم' : `${days} يوم`;
}

export function hasActiveAdTrial(userData: any, itemId?: string | null): boolean {
  if (!userData || !itemId) return false;
  const trials = userData.adTrialItems;
  if (!trials || typeof trials !== 'object') return false;
  const expiresAt = Number(trials[itemId] || 0);
  return expiresAt > Date.now();
}

export function isAdTrialEligibleItem(item: StoreItem): boolean {
  if (!item) return false;
  if (item.type === 'booster' || item.type === 'title' || item.type === 'badge') return false;
  if (item.isCustom && item.customVisibility === 'exclusive_gift') return false;
  // Strictly NO ad-trial bypass for exclusive VIP-only or real-money-only items
  if (item.vipOnly || item.realPriceLabel) return false;
  if (item.adTrialEligible) return true;
  // High-tier or flagship regular coin items can be sampled via an optional 30s ad trial
  return (item.minLevel || 1) >= 20 || item.valuationGrade === 'SSS+' || item.valuationGrade === 'SS' || item.valuationGrade === 'S';
}

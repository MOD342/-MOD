import { useEffect, useState } from 'react';
import {
  addDoc,
  arrayUnion,
  collection,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db } from '../firebase';
import { handleFirestoreError, OperationType } from '../firebaseUtils';
import { notificationsService } from './notificationsService';

export type OfferType = 'vip_plan' | 'bundle' | 'custom_service' | 'coins_pack' | 'exclusive_item';
export type OfferPaymentMode = 'paid_contact' | 'mod_points';
export type OrderContactChannel = 'telegram' | 'whatsapp' | 'support';
export type StoreOrderStatus = 'pending' | 'delivered' | 'rejected' | 'cancelled';

export interface MerchantContactConfig {
  merchantTelegramUrl: string;
  merchantWhatsappNumber: string; // digits with country code, e.g. 9665XXXXXXXX
  merchantEmail: string;
  paymentMethodsText: string;
  storeBannerNote: string;
  supportNote: string;
}

export interface StoreOfferRecord {
  id: string;
  title: string;
  desc: string;
  type: OfferType;
  paymentMode: OfferPaymentMode;
  realPriceLabel?: string; // e.g. "$3 / شهر" or "15 ر.س"
  originalPriceLabel?: string; // strike-through price
  modPointsPrice?: number;
  discountTag?: string;
  badgeLabel?: string;
  perks: string[];
  // Automated delivery grants when Admin approves (or immediate client-safe grants for modPoints!)
  grantVipDays?: number; // -1 for permanent VIP
  grantVipTier?: 'vip' | 'vip_plus';
  grantCoins?: number;
  grantModPoints?: number;
  grantStreakShields?: number;
  grantHints?: number;
  grantDoubleXpHours?: number;
  grantDoubleCoinsHours?: number;
  grantItemIds?: string[];
  stockLimit?: number;
  soldCount?: number;
  expiresAt?: string; // ISO date YYYY-MM-DD
  featured?: boolean;
  active: boolean;
  createdAt?: string;
}

export interface StoreOffersConfig {
  merchant: MerchantContactConfig;
  offers: StoreOfferRecord[];
  updatedAt?: string;
}

export interface StoreOrderRecord {
  id: string;
  orderCode: string;
  userId: string;
  userDisplayName: string;
  userEmail: string;
  offerId: string;
  offerTitle: string;
  offerType: OfferType;
  priceLabel: string;
  contactChannel: OrderContactChannel;
  userNote?: string;
  status: StoreOrderStatus;
  adminNote?: string;
  deliveredBy?: string;
  createdAt?: any;
  updatedAt?: any;
  deliveredAt?: any;
}

export const DEFAULT_MERCHANT_CONFIG: MerchantContactConfig = {
  merchantTelegramUrl: '',
  merchantWhatsappNumber: '',
  merchantEmail: '',
  paymentMethodsText: 'تحويل محلي · USDT · بطاقات رقمية · حسب الاتفاق مع التاجر',
  storeBannerNote: 'جميع الباقات والعناصر المخصصة يتم تفعيلها يدوياً بعد تأكيد الطلب عبر التاجر أو الدعم.',
  supportNote: 'أرفق رقم الطلب عند مراسلة التاجر لضمان سرعة التسليم.',
};

export const DEFAULT_STORE_OFFERS: StoreOfferRecord[] = [
  {
    id: 'offer_vip_monthly',
    title: 'اشتراك VIP شهري',
    desc: 'افتح العناصر الحصرية لـ VIP وشارة التميز الذهبية مع حزمة معززات شهرية.',
    type: 'vip_plan',
    paymentMode: 'paid_contact',
    realPriceLabel: '$3 / شهر',
    badgeLabel: 'الأكثر طلباً',
    perks: [
      'فتح جميع العناصر الموسومة بـ VIP داخل المتجر',
      'شارة VIP مميزة بجانب اسمك في التعليقات والملف',
      '3 دروع لحماية الستريك + 1,000 كوينز هدية',
      'أولوية في الدعم وتنفيذ الاقتراحات',
    ],
    grantVipDays: 30,
    grantVipTier: 'vip',
    grantCoins: 1000,
    grantStreakShields: 3,
    featured: true,
    active: true,
  },
  {
    id: 'offer_vip_permanent',
    title: 'عضوية VIP الدائمة (مؤسس)',
    desc: 'امتلاك دائم لمزايا VIP بدون تجديد شهري مع مكافأة ترحيبية ضخمة.',
    type: 'vip_plan',
    paymentMode: 'paid_contact',
    realPriceLabel: '$15 / مدى الحياة',
    originalPriceLabel: '$25',
    discountTag: 'وفر 40%',
    badgeLabel: 'إصدار المؤسسين',
    perks: [
      'تفعيل VIP دائم مدى الحياة بدون أي تجديد',
      '3,500 كوينز + 500 نقطة هيبة (ModPoints)',
      '5 دروع ستريك + 10 تلميحات تحقق',
      'أولوية قصوى عند طلب الإطارات والبطاقات الخاصة',
    ],
    grantVipDays: -1,
    grantVipTier: 'vip_plus',
    grantCoins: 3500,
    grantModPoints: 500,
    grantStreakShields: 5,
    grantHints: 10,
    featured: true,
    active: true,
  },
  {
    id: 'offer_custom_cosmetic',
    title: 'تصميم عنصر حصري باسمك',
    desc: 'اطلب إطاراً أو بطاقة تعليق أو صورة/غلاف مصمماً خصيصاً لك لا يملكه أي مستخدم آخر.',
    type: 'custom_service',
    paymentMode: 'paid_contact',
    realPriceLabel: 'يبدأ من $4',
    badgeLabel: 'حصري 1/1',
    perks: [
      'تصميم وإضافة عنصر مخصص مخفي يُهدى لحسابك فقط',
      'إمكانية اختيار الاسم والألوان والأسلوب أو الشخصية',
      'يبقى ملكاً دائماً لحسابك بغض النظر عن المستوى',
    ],
    active: true,
  },
  {
    id: 'offer_starter_bundle',
    title: 'حزمة الأوتاكو المتكاملة',
    desc: 'دفعة بداية قوية تجمع بين الكوينز والدروع والمضاعفات لتسريع تقدمك.',
    type: 'bundle',
    paymentMode: 'paid_contact',
    realPriceLabel: '$5',
    originalPriceLabel: '$8',
    discountTag: 'عرض باقة',
    perks: [
      '4,000 كوينز مباشرة في حسابك',
      '200 نقطة هيبة (ModPoints)',
      '4 دروع ستريك + مضاعفة خبرة وكوينز 72 ساعة',
    ],
    grantCoins: 4000,
    grantModPoints: 200,
    grantStreakShields: 4,
    grantDoubleXpHours: 72,
    grantDoubleCoinsHours: 72,
    active: true,
  },
  // Prestige ModPoints Offers (redeemed instantly with zero real money!)
  {
    id: 'mp_coins_chest',
    title: 'صندوق كوينز الهيبة',
    desc: 'استبدل نقاط الهيبة المكتسبة من المواسم والإنجازات برصيد كوينز فوري.',
    type: 'coins_pack',
    paymentMode: 'mod_points',
    modPointsPrice: 200,
    badgeLabel: 'فوري',
    perks: ['+600 كوينز تُضاف فوراً لحسابك'],
    grantCoins: 600,
    active: true,
  },
  {
    id: 'mp_double_boost_48h',
    title: 'جرعة التفوق المزدوج (48 ساعة)',
    desc: 'ضاعف نقاط الخبرة والكوينز من الأنمي والمانجا لمدة يومين كاملين.',
    type: 'bundle',
    paymentMode: 'mod_points',
    modPointsPrice: 180,
    badgeLabel: 'للأنمي والمانجا',
    perks: ['مضاعفة XP لمدة 48 ساعة', 'مضاعفة الكوينز لمدة 48 ساعة'],
    grantDoubleXpHours: 48,
    grantDoubleCoinsHours: 48,
    active: true,
  },
  {
    id: 'mp_shield_pack',
    title: 'طقم حماية الستريك والتحدي',
    desc: 'دروع إضافية لحماية سلسلتك اليومية مع تلميحات لاختبارات التحقق.',
    type: 'bundle',
    paymentMode: 'mod_points',
    modPointsPrice: 120,
    perks: ['+2 درع حماية ستريك', '+4 تلميحات تحقق ذكية'],
    grantStreakShields: 2,
    grantHints: 4,
    active: true,
  },
];

const LOCAL_CACHE_KEY = 'otaku_store_offers_config_v1';

function readCachedOffers(): StoreOffersConfig {
  try {
    const raw = localStorage.getItem(LOCAL_CACHE_KEY);
    if (!raw) return { merchant: DEFAULT_MERCHANT_CONFIG, offers: DEFAULT_STORE_OFFERS };
    const parsed = JSON.parse(raw);
    return normalizeStoreOffersConfig(parsed);
  } catch {
    return { merchant: DEFAULT_MERCHANT_CONFIG, offers: DEFAULT_STORE_OFFERS };
  }
}

export function normalizeStoreOffersConfig(raw: any): StoreOffersConfig {
  const merchantRaw = raw?.merchant && typeof raw.merchant === 'object' ? raw.merchant : {};
  const merchant: MerchantContactConfig = {
    merchantTelegramUrl: String(merchantRaw.merchantTelegramUrl || '').trim(),
    merchantWhatsappNumber: String(merchantRaw.merchantWhatsappNumber || '').replace(/[^\d+]/g, ''),
    merchantEmail: String(merchantRaw.merchantEmail || '').trim(),
    paymentMethodsText: String(merchantRaw.paymentMethodsText || DEFAULT_MERCHANT_CONFIG.paymentMethodsText).trim(),
    storeBannerNote: String(merchantRaw.storeBannerNote || '').trim(),
    supportNote: String(merchantRaw.supportNote || DEFAULT_MERCHANT_CONFIG.supportNote).trim(),
  };

  const hasSavedOffers = Array.isArray(raw?.offers);
  const offers: StoreOfferRecord[] = hasSavedOffers
    ? raw.offers
        .filter((o: any) => o && typeof o.id === 'string' && typeof o.title === 'string')
        .map((o: any) => ({
          id: String(o.id).trim(),
          title: String(o.title).trim().slice(0, 100),
          desc: String(o.desc || '').trim().slice(0, 320),
          type: (['vip_plan', 'bundle', 'custom_service', 'coins_pack', 'exclusive_item'].includes(o.type)
            ? o.type
            : 'bundle') as OfferType,
          paymentMode: (o.paymentMode === 'mod_points' ? 'mod_points' : 'paid_contact') as OfferPaymentMode,
          realPriceLabel: o.realPriceLabel ? String(o.realPriceLabel).trim().slice(0, 48) : undefined,
          originalPriceLabel: o.originalPriceLabel ? String(o.originalPriceLabel).trim().slice(0, 48) : undefined,
          modPointsPrice:
            typeof o.modPointsPrice === 'number' && Number.isFinite(o.modPointsPrice)
              ? Math.max(0, Math.round(o.modPointsPrice))
              : undefined,
          discountTag: o.discountTag ? String(o.discountTag).trim().slice(0, 32) : undefined,
          badgeLabel: o.badgeLabel ? String(o.badgeLabel).trim().slice(0, 32) : undefined,
          perks: Array.isArray(o.perks) ? o.perks.map((p: any) => String(p).trim()).filter(Boolean).slice(0, 12) : [],
          grantVipDays:
            o.grantVipDays !== undefined && o.grantVipDays !== null && o.grantVipDays !== '' && Number.isFinite(Number(o.grantVipDays))
              ? Math.round(Number(o.grantVipDays))
              : undefined,
          grantVipTier: o.grantVipTier === 'vip_plus' ? 'vip_plus' : o.grantVipTier === 'vip' ? 'vip' : undefined,
          grantCoins:
            o.grantCoins && Number.isFinite(Number(o.grantCoins)) && Number(o.grantCoins) > 0
              ? Math.round(Number(o.grantCoins))
              : undefined,
          grantModPoints:
            o.grantModPoints && Number.isFinite(Number(o.grantModPoints)) && Number(o.grantModPoints) > 0
              ? Math.round(Number(o.grantModPoints))
              : undefined,
          grantStreakShields:
            o.grantStreakShields && Number.isFinite(Number(o.grantStreakShields)) && Number(o.grantStreakShields) > 0
              ? Math.round(Number(o.grantStreakShields))
              : undefined,
          grantHints:
            o.grantHints && Number.isFinite(Number(o.grantHints)) && Number(o.grantHints) > 0
              ? Math.round(Number(o.grantHints))
              : undefined,
          grantDoubleXpHours:
            o.grantDoubleXpHours && Number.isFinite(Number(o.grantDoubleXpHours)) && Number(o.grantDoubleXpHours) > 0
              ? Math.round(Number(o.grantDoubleXpHours))
              : undefined,
          grantDoubleCoinsHours:
            o.grantDoubleCoinsHours && Number.isFinite(Number(o.grantDoubleCoinsHours)) && Number(o.grantDoubleCoinsHours) > 0
              ? Math.round(Number(o.grantDoubleCoinsHours))
              : undefined,
          grantItemIds: Array.isArray(o.grantItemIds)
            ? o.grantItemIds.map((x: any) => String(x).trim()).filter(Boolean).slice(0, 20)
            : undefined,
          stockLimit:
            o.stockLimit && Number.isFinite(Number(o.stockLimit)) && Number(o.stockLimit) > 0
              ? Math.round(Number(o.stockLimit))
              : undefined,
          soldCount:
            o.soldCount && Number.isFinite(Number(o.soldCount)) && Number(o.soldCount) > 0
              ? Math.round(Number(o.soldCount))
              : 0,
          expiresAt: o.expiresAt ? String(o.expiresAt).trim() : undefined,
          featured: Boolean(o.featured),
          active: o.active !== false,
          createdAt: typeof o.createdAt === 'string' ? o.createdAt : undefined,
        }))
    : DEFAULT_STORE_OFFERS;

  return {
    merchant,
    offers,
    updatedAt: typeof raw?.updatedAt === 'string' ? raw.updatedAt : undefined,
  };
}

let memoryOffersConfig: StoreOffersConfig = readCachedOffers();
let hasSubscribedOffers = false;
let unsubscribeOffersFn: (() => void) | null = null;
const offersListeners = new Set<() => void>();

function notifyOffersListeners() {
  offersListeners.forEach((fn) => {
    try {
      fn();
    } catch {}
  });
}

export function ensureStoreOffersSubscribed() {
  if (hasSubscribedOffers) return;
  hasSubscribedOffers = true;
  try {
    unsubscribeOffersFn = onSnapshot(
      doc(db, 'globalSettings', 'storeOffers'),
      (snap) => {
        if (snap.exists()) {
          memoryOffersConfig = normalizeStoreOffersConfig(snap.data());
          try {
            localStorage.setItem(LOCAL_CACHE_KEY, JSON.stringify(memoryOffersConfig));
          } catch {}
        } else {
          memoryOffersConfig = { merchant: DEFAULT_MERCHANT_CONFIG, offers: DEFAULT_STORE_OFFERS };
        }
        notifyOffersListeners();
      },
      (err) => {
        console.warn('storeOffers listener warning:', err);
      },
    );
  } catch (err) {
    console.warn('storeOffers setup failed:', err);
  }
}

export function useStoreOffersConfig(): StoreOffersConfig {
  const [cfg, setCfg] = useState<StoreOffersConfig>(() => {
    ensureStoreOffersSubscribed();
    return memoryOffersConfig;
  });

  useEffect(() => {
    ensureStoreOffersSubscribed();
    const onChange = () => setCfg(memoryOffersConfig);
    offersListeners.add(onChange);
    onChange();
    return () => {
      offersListeners.delete(onChange);
    };
  }, []);

  return cfg;
}

function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(value as Record<string, any>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

export async function saveStoreOffersConfig(next: StoreOffersConfig): Promise<void> {
  const normalized = stripUndefinedDeep(
    normalizeStoreOffersConfig({
      ...next,
      updatedAt: new Date().toISOString(),
    }),
  );
  try {
    await setDoc(doc(db, 'globalSettings', 'storeOffers'), normalized);
    memoryOffersConfig = normalized;
    try {
      localStorage.setItem(LOCAL_CACHE_KEY, JSON.stringify(normalized));
    } catch {}
    notifyOffersListeners();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'globalSettings/storeOffers');
    throw error;
  }
}

export function generateOrderCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 6; i++) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `ORD-${suffix}`;
}

export function buildOrderPrefillMessage(params: {
  orderCode: string;
  offerTitle: string;
  priceLabel: string;
  userDisplayName: string;
  userId: string;
  userNote?: string;
}): string {
  const lines = [
    'مرحباً، أرغب في إتمام طلب شراء من تطبيق اوتاكو MOD:',
    `رقم الطلب: ${params.orderCode}`,
    `العنصر / الباقة: ${params.offerTitle}`,
    `السعر: ${params.priceLabel}`,
    `الاسم: ${params.userDisplayName || 'عضو'}`,
    `UID: ${params.userId}`,
  ];
  if (params.userNote && params.userNote.trim()) {
    lines.push(`ملاحظة: ${params.userNote.trim()}`);
  }
  return lines.join('\n');
}

export function buildTelegramOrderUrl(baseTelegramUrl: string, message: string): string {
  const clean = (baseTelegramUrl || '').trim();
  if (!clean) return '';
  if (/^https?:\/\/t\.me\//i.test(clean)) {
    const sep = clean.includes('?') ? '&' : '?';
    return `${clean}${sep}text=${encodeURIComponent(message)}`;
  }
  const username = clean.replace(/^@/, '').trim();
  if (/^[a-zA-Z0-9_]{3,64}$/.test(username)) {
    return `https://t.me/${username}?text=${encodeURIComponent(message)}`;
  }
  return clean;
}

export function buildWhatsappOrderUrl(rawNumber: string, message: string): string {
  const digits = String(rawNumber || '').replace(/[^\d]/g, '');
  if (!digits || digits.length < 7) return '';
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

export async function createStoreOrder(params: {
  userId: string;
  userDisplayName: string;
  userEmail: string;
  offer: StoreOfferRecord;
  contactChannel: OrderContactChannel;
  userNote?: string;
}): Promise<{ id: string; orderCode: string; prefillMessage: string }> {
  const orderCode = generateOrderCode();
  const priceLabel = params.offer.realPriceLabel || `${params.offer.modPointsPrice || 0} نقطة هيبة`;
  const cleanNote = String(params.userNote || '').trim().slice(0, 500);

  const payload = {
    orderCode,
    userId: params.userId,
    userDisplayName: String(params.userDisplayName || 'مستخدم').slice(0, 100),
    userEmail: String(params.userEmail || '').slice(0, 128),
    offerId: String(params.offer.id).slice(0, 128),
    offerTitle: String(params.offer.title).slice(0, 120),
    offerType: params.offer.type,
    priceLabel: String(priceLabel).slice(0, 64),
    contactChannel: params.contactChannel,
    userNote: cleanNote,
    status: 'pending' as StoreOrderStatus,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    const ref = await addDoc(collection(db, 'storeOrders'), payload);
    const prefillMessage = buildOrderPrefillMessage({
      orderCode,
      offerTitle: params.offer.title,
      priceLabel,
      userDisplayName: payload.userDisplayName,
      userId: params.userId,
      userNote: cleanNote,
    });
    return { id: ref.id, orderCode, prefillMessage };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'storeOrders');
    throw error;
  }
}

export async function fetchMyStoreOrders(userId: string): Promise<StoreOrderRecord[]> {
  if (!userId) return [];
  try {
    const q = query(
      collection(db, 'storeOrders'),
      where('userId', '==', userId),
      orderBy('createdAt', 'desc'),
      limit(40),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) }));
  } catch {
    // Fallback without orderBy if composite index is not created yet
    try {
      const q2 = query(collection(db, 'storeOrders'), where('userId', '==', userId), limit(40));
      const snap2 = await getDocs(q2);
      return snap2.docs
        .map((d) => ({ id: d.id, ...(d.data() as any) }))
        .sort((a, b) => {
          const ta = a.createdAt?.toMillis?.() || 0;
          const tb = b.createdAt?.toMillis?.() || 0;
          return tb - ta;
        });
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'storeOrders');
      return [];
    }
  }
}

export async function cancelStoreOrder(orderId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'storeOrders', orderId), {
      status: 'cancelled',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `storeOrders/${orderId}`);
    throw error;
  }
}

export async function fetchAllStoreOrders(maxItems = 120): Promise<StoreOrderRecord[]> {
  try {
    const q = query(collection(db, 'storeOrders'), orderBy('createdAt', 'desc'), limit(maxItems));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'storeOrders');
    return [];
  }
}

/**
 * Redeems a `mod_points` prestige offer directly for the signed-in user
 * using only owner-writable user fields (never touches vipTier/vipUntil).
 */
export async function redeemModPointsOffer(userId: string, userData: any, offer: StoreOfferRecord): Promise<void> {
  if (offer.paymentMode !== 'mod_points') {
    throw new Error('هذا العرض يتطلب التواصل مع التاجر.');
  }
  const cost = Math.max(0, Number(offer.modPointsPrice) || 0);
  const currentMp = Number(userData?.modPoints || 0);
  if (cost <= 0 || currentMp < cost) {
    throw new Error('رصيد نقاط الهيبة (ModPoints) غير كافٍ.');
  }

  const now = Date.now();
  const updates: Record<string, any> = {
    modPoints: increment(-cost),
  };

  if (offer.grantCoins && offer.grantCoins > 0) {
    updates.coins = increment(offer.grantCoins);
  }
  if (offer.grantStreakShields && offer.grantStreakShields > 0) {
    updates.streakShieldCount = increment(offer.grantStreakShields);
  }
  if (offer.grantHints && offer.grantHints > 0) {
    updates.antiCheatHintCount = increment(offer.grantHints);
  }
  if (offer.grantDoubleXpHours && offer.grantDoubleXpHours > 0) {
    const base = Math.max(now, Number(userData?.doubleXpUntil || 0));
    updates.doubleXpUntil = base + offer.grantDoubleXpHours * 3600 * 1000;
  }
  if (offer.grantDoubleCoinsHours && offer.grantDoubleCoinsHours > 0) {
    const base = Math.max(now, Number(userData?.doubleCoinsUntil || 0));
    updates.doubleCoinsUntil = base + offer.grantDoubleCoinsHours * 3600 * 1000;
  }
  if (Array.isArray(offer.grantItemIds) && offer.grantItemIds.length > 0) {
    updates.purchasedItems = arrayUnion(...offer.grantItemIds);
  }

  try {
    await updateDoc(doc(db, 'users', userId), updates);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${userId}`);
    throw error;
  }
}

/**
 * Admin-only automatic order delivery: grants VIP, coins, modPoints, shields, boosters, items,
 * marks order as delivered, increments soldCount if tracked, and pushes instant user notification.
 */
export async function deliverStoreOrder(
  order: StoreOrderRecord,
  adminUid: string,
  adminNote = '',
  offerOverride?: StoreOfferRecord,
): Promise<string[]> {
  const offer =
    offerOverride || memoryOffersConfig.offers.find((o) => o.id === order.offerId) || null;
  const userRef = doc(db, 'users', order.userId);
  const userSnap = await getDoc(userRef);
  if (!userSnap.exists()) {
    throw new Error('حساب المستخدم غير موجود.');
  }
  const uData = userSnap.data();
  const now = Date.now();
  const updates: Record<string, any> = {};
  const grantedSummary: string[] = [];

  if (offer) {
    if (offer.grantVipDays !== undefined) {
      updates.vipTier = offer.grantVipTier || 'vip';
      if (offer.grantVipDays === -1) {
        updates.vipUntil = -1;
        grantedSummary.push('VIP دائم');
      } else if (offer.grantVipDays > 0) {
        const currentUntil =
          uData.vipUntil === -1
            ? -1
            : Math.max(now, typeof uData.vipUntil === 'number' ? uData.vipUntil : 0);
        updates.vipUntil =
          currentUntil === -1 ? -1 : currentUntil + offer.grantVipDays * 24 * 3600 * 1000;
        grantedSummary.push(`VIP لمدة ${offer.grantVipDays} يوم`);
      }
    }
    if (offer.grantCoins && offer.grantCoins > 0) {
      updates.coins = increment(offer.grantCoins);
      grantedSummary.push(`+${offer.grantCoins} كوينز`);
    }
    if (offer.grantModPoints && offer.grantModPoints > 0) {
      updates.modPoints = increment(offer.grantModPoints);
      grantedSummary.push(`+${offer.grantModPoints} نقطة هيبة`);
    }
    if (offer.grantStreakShields && offer.grantStreakShields > 0) {
      updates.streakShieldCount = increment(offer.grantStreakShields);
      grantedSummary.push(`+${offer.grantStreakShields} درع ستريك`);
    }
    if (offer.grantHints && offer.grantHints > 0) {
      updates.antiCheatHintCount = increment(offer.grantHints);
      grantedSummary.push(`+${offer.grantHints} تلميح`);
    }
    if (offer.grantDoubleXpHours && offer.grantDoubleXpHours > 0) {
      const base = Math.max(now, Number(uData.doubleXpUntil || 0));
      updates.doubleXpUntil = base + offer.grantDoubleXpHours * 3600 * 1000;
      grantedSummary.push(`2x XP (${offer.grantDoubleXpHours}س)`);
    }
    if (offer.grantDoubleCoinsHours && offer.grantDoubleCoinsHours > 0) {
      const base = Math.max(now, Number(uData.doubleCoinsUntil || 0));
      updates.doubleCoinsUntil = base + offer.grantDoubleCoinsHours * 3600 * 1000;
      grantedSummary.push(`2x Coins (${offer.grantDoubleCoinsHours}س)`);
    }
    if (Array.isArray(offer.grantItemIds) && offer.grantItemIds.length > 0) {
      updates.purchasedItems = arrayUnion(...offer.grantItemIds);
      grantedSummary.push(`${offer.grantItemIds.length} عنصر`);
    }
  } else if (order.offerType === 'exclusive_item' && order.offerId) {
    updates.purchasedItems = arrayUnion(order.offerId);
    grantedSummary.push(`عنصر "${order.offerTitle}"`);
  }

  if (Object.keys(updates).length > 0) {
    await updateDoc(userRef, updates);
  }

  await updateDoc(doc(db, 'storeOrders', order.id), {
    status: 'delivered',
    adminNote: String(adminNote || '').trim().slice(0, 500),
    deliveredBy: adminUid,
    deliveredAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // Update sold count on catalog if offer tracks stockLimit
  if (offer && offer.stockLimit) {
    try {
      const nextOffers = memoryOffersConfig.offers.map((o) =>
        o.id === offer.id ? { ...o, soldCount: (o.soldCount || 0) + 1 } : o,
      );
      await saveStoreOffersConfig({ ...memoryOffersConfig, offers: nextOffers });
    } catch {}
  }

  // Send instant notification to buyer
  try {
    const summaryText = grantedSummary.length > 0 ? ` (${grantedSummary.join(' · ')})` : '';
    await notificationsService.createUserNotification(order.userId, {
      title: 'تم تسليم طلبك بنجاح!',
      body: `طلب ${order.orderCode}: "${order.offerTitle}"${summaryText}${adminNote ? ` — ${adminNote}` : ''}`,
      type: 'reward',
      linkTo: 'store',
    });
  } catch {}

  return grantedSummary;
}

export async function rejectStoreOrder(
  order: StoreOrderRecord,
  adminUid: string,
  adminNote = '',
): Promise<void> {
  await updateDoc(doc(db, 'storeOrders', order.id), {
    status: 'rejected',
    adminNote: String(adminNote || '').trim().slice(0, 500),
    deliveredBy: adminUid,
    updatedAt: serverTimestamp(),
  });

  try {
    await notificationsService.createUserNotification(order.userId, {
      title: 'تحديث بخصوص طلبك',
      body: `تم إلغاء/رفض طلب ${order.orderCode} (${order.offerTitle})${adminNote ? `: ${adminNote}` : ''}`,
      type: 'system',
      linkTo: 'store',
    });
  } catch {}
}

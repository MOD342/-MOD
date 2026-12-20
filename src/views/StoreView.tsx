import React, { useState, useMemo, useRef, useCallback, useEffect } from 'react';
import {
  ArrowRight,
  ArrowUpDown,
  Check,
  RefreshCw,
  Coins,
  Lock,
  Sparkles,
  MessageSquare,
  Gift,
  Search,
  Send,
  X,
  CheckCircle2,
  AlertCircle,
  Zap,
  Shield,
  Eye,
  Crown,
  Clock,
  ArrowLeftRight,
  Play,
  CreditCard,
} from 'lucide-react';
import {
  doc,
  updateDoc,
  increment,
  arrayUnion,
  arrayRemove,
  collection,
  query,
  where,
  getDocs,
  getDoc,
  setDoc,
  writeBatch,
  serverTimestamp,
  limit,
} from 'firebase/firestore';
import { db } from '../firebase';
import { useAuth } from '../contexts/AuthContext';
import { notificationsService } from '../services/notificationsService';
import {
  StoreItem,
  GRADE_META,
  getAvatarShapeClass,
  cleanTitleName,
  isBadgeUnlocked,
  isTitleUnlocked,
  getBadgeRequirementDesc,
  evaluateSeasonalStoreItems,
  getDailyFlashDeals,
} from '../data/storeItems';
import {
  useStoreCatalog,
  getAllKnownStoreItems,
  isUserVipActive,
  hasActiveAdTrial,
  isAdTrialEligibleItem,
  getVipRemainingLabel,
} from '../services/storeCatalogService';
import { isStaffEmail } from '../services/moderationService';
import { MAX_ACCOUNT_LEVEL } from '../utils/progressionEngine';
import ViewportPortal from '../components/ViewportPortal';
import PullToRefresh from '../components/PullToRefresh';
import ImageLightboxModal from '../components/ImageLightboxModal';
import RewardedVideoAdModal, { MonetizationConfig } from '../components/RewardedVideoAdModal';
import { CommentCardDecorLayer } from '../components/CommentCardVisual';
import { useDeviceDisplay } from '../hooks/useDeviceDisplay';
import { useAutoHideOnPhoneScroll } from '../hooks/useAutoHideOnPhoneScroll';
import { clientCache } from '../utils/clientCache';
import PaidOffersTab from '../components/PaidOffersTab';
import DirectItemOrderModal from '../components/DirectItemOrderModal';

interface StoreViewProps {
  onBack: () => void;
  onNavigate?: (view: any, params?: any) => void;
  initialTab?: MainTab;
  initialSearch?: string;
}

type MainTab =
  | 'offers'
  | 'seasonal'
  | 'avatar'
  | 'banner'
  | 'frame'
  | 'comment_card'
  | 'booster'
  | 'inventory';

type InventorySubTab =
  | 'avatar'
  | 'banner'
  | 'frame'
  | 'comment_card'
  | 'title'
  | 'badge';

type CommentCardFilter = 'all' | 'emoji' | 'symbol' | 'art' | 'fx';

const CATEGORY_LABELS: Partial<Record<StoreItem['type'], string>> = {
  avatar: 'صورة حساب',
  banner: 'غلاف ملف',
  frame: 'إطار هندسي',
  comment_card: 'بطاقة نقاش',
  booster: 'معزز تكتيكي',
  title: 'لقب',
  badge: 'شارة',
};

// Standardized geometric avatar frame component with layered gradient bezel
export const GeometricAvatar = ({
  avatarUrl,
  frame,
  size = 'w-16 h-16',
}: {
  avatarUrl: string;
  frame?: StoreItem | null;
  size?: string;
}) => {
  const shapeClass = getAvatarShapeClass(frame?.avatarShape);
  const isPolygon = ['hexagon', 'octagon', 'triangle', 'rhombus'].includes(
    frame?.avatarShape || ''
  );
  const isTriangle = frame?.avatarShape === 'triangle';

  return (
    <div className={`relative ${size} flex items-center justify-center select-none shrink-0`}>
      {!frame ? (
        <div className="relative z-10 w-full h-full rounded-full overflow-hidden border-2 border-neutral-800 bg-neutral-950 shadow-inner">
          <img
            src={avatarUrl}
            alt="صورة الحساب"
            className="w-full h-full object-cover object-[center_18%]"
            referrerPolicy="no-referrer"
          />
        </div>
      ) : isPolygon ? (
        <div className={`relative z-10 w-full h-full ${frame.frameGlow || ''}`}>
          <div
            className={`w-full h-full ${shapeClass} ${frame.frameGradient || 'bg-gradient-to-br from-amber-300 via-purple-500 to-indigo-600'} relative flex items-center justify-center`}
          >
            <div
              className={`w-full h-full ${shapeClass} bg-[#06060a] flex items-center justify-center ${
                isTriangle
                  ? 'scale-[0.86] origin-[50%_66.7%]'
                  : 'scale-[0.89] origin-center'
              }`}
            >
              <div
                className={`w-full h-full ${shapeClass} overflow-hidden bg-neutral-950 ${
                  isTriangle
                    ? 'scale-[0.93] origin-[50%_66.7%]'
                    : 'scale-[0.94] origin-center'
                }`}
              >
                <img
                  src={avatarUrl}
                  alt="صورة الحساب"
                  className="w-full h-full object-cover object-[center_18%]"
                  referrerPolicy="no-referrer"
                />
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className={`relative z-10 w-full h-full ${frame.frameGlow || ''}`}>
          <div
            className={`w-full h-full ${shapeClass} ${frame.frameGradient || 'bg-gradient-to-br from-amber-300 via-purple-500 to-indigo-600'} p-[3.5px] shadow-lg`}
          >
            <div className={`w-full h-full ${shapeClass} bg-[#06060a] p-[2px]`}>
              <div className={`w-full h-full ${shapeClass} overflow-hidden bg-neutral-950`}>
                <img
                  src={avatarUrl}
                  alt="صورة الحساب"
                  className="w-full h-full object-cover object-[center_18%]"
                  referrerPolicy="no-referrer"
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default function StoreView({ onBack, onNavigate, initialTab, initialSearch }: StoreViewProps) {
  const { user, userData, userRole, signIn } = useAuth();
  const display = useDeviceDisplay();
  const { customItems } = useStoreCatalog();

  const coins = userData?.coins || 0;
  const userLevel = Math.min(MAX_ACCOUNT_LEVEL, Math.max(1, Number(userData?.level || 1)));
  const purchasedItems: string[] = userData?.purchasedItems || [];
  const isVip = isUserVipActive(userData);
  const vipRemainingLabel = getVipRemainingLabel(userData);
  const isStaffGiftPrivileged =
    isStaffEmail(user?.email) || userRole === 'owner' || userRole === 'admin';
  const canBypassLevelLock = isVip || isStaffGiftPrivileged;

  // Active equips
  const equippedBannerId = userData?.equippedBanner || null;
  const equippedAvatarId = userData?.equippedAvatar || null;
  const equippedFrameId = userData?.equippedFrame || null;
  const equippedCommentCardId = userData?.equippedCommentCard || null;
  const equippedTitleId = userData?.equippedTitle || null;
  const equippedBadgeId = userData?.equippedBadge || null;

  const [activeTab, setActiveTab] = useState<MainTab>(() => {
    const allowed: MainTab[] = ['offers', 'seasonal', 'avatar', 'banner', 'frame', 'comment_card', 'booster', 'inventory'];
    return initialTab && allowed.includes(initialTab) ? initialTab : 'seasonal';
  });
  const [inventorySubTab, setInventorySubTab] = useState<InventorySubTab>('avatar');
  const [commentCardFilter, setCommentCardFilter] = useState<CommentCardFilter>('all');
  const [accessFilter, setAccessFilter] = useState<'all' | 'vip' | 'paid'>('all');
  const [directOrderItem, setDirectOrderItem] = useState<StoreItem | null>(null);
  const [purchasing, setPurchasing] = useState<string | null>(null);
  const isPurchasingRef = useRef(false);

  // Seasonal Dynamic Store State (hydrate synchronously from clientCache to avoid loading flicker)
  const [seasonalItems, setSeasonalItems] = useState<StoreItem[]>(() => {
    const cached = clientCache.get<any>('client_store_seasonal_v2');
    return cached ? evaluateSeasonalStoreItems(cached) : [];
  });
  const [seasonLabel, setSeasonLabel] = useState<string>(() => {
    const cached = clientCache.get<any>('client_store_seasonal_v2');
    return cached?.seasonLabel || 'الموسم الحالي';
  });
  const [loadingSeasonal, setLoadingSeasonal] = useState<boolean>(() => {
    const cached = clientCache.get<any>('client_store_seasonal_v2');
    return !(cached && evaluateSeasonalStoreItems(cached).length > 0);
  });
  const [seasonalError, setSeasonalError] = useState<boolean>(false);
  const [refreshingStore, setRefreshingStore] = useState<boolean>(false);
  const [seasonalSubFilter, setSeasonalSubFilter] = useState<'all' | 'avatar' | 'banner' | 'special'>('all');

  // Search & Icon Sort Popover
  const [searchQuery, setSearchQuery] = useState(() => initialSearch || '');
  const [sortBy, setSortBy] = useState<
    'default' | 'popularity_desc' | 'price_asc' | 'price_desc' | 'level_asc'
  >('default');
  const [sortMenuOpen, setSortMenuOpen] = useState(false);
  const sortMenuRef = useRef<HTMLDivElement>(null);
  const previewSectionRef = useRef<HTMLElement>(null);
  const [displayLimit, setDisplayLimit] = useState(40);
  const {
    anchorRef: storeHeaderRef,
    isAutoHideActive: autoHideStoreHeader,
    isVisible: showStoreHeader,
  } = useAutoHideOnPhoneScroll<HTMLElement>({
    forceVisible: sortMenuOpen,
    resetKey: activeTab,
  });

  // Preview + Detail Inspection + Fullscreen Image Lightbox
  const [previewItem, setPreviewItem] = useState<StoreItem | null>(null);
  const [detailItem, setDetailItem] = useState<StoreItem | null>(null);
  const [lightboxSrc, setLightboxSrc] = useState<{ src: string; caption?: string } | null>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (sortMenuRef.current && !sortMenuRef.current.contains(e.target as Node)) {
        setSortMenuOpen(false);
      }
    };
    if (sortMenuOpen) {
      document.addEventListener('mousedown', handleOutside);
    }
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [sortMenuOpen]);

  // Toast feedback
  const [storeNotice, setStoreNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Gifting & Trading Modal State
  const [giftModalItem, setGiftModalItem] = useState<StoreItem | null>(null);
  const [giftMode, setGiftMode] = useState<'buy_gift' | 'transfer_owned' | 'admin_free'>('buy_gift');
  const [giftSearchInput, setGiftSearchInput] = useState('');
  const [giftSearchResults, setGiftSearchResults] = useState<any[]>([]);
  const [searchingRecipient, setSearchingRecipient] = useState(false);
  const [selectedRecipient, setSelectedRecipient] = useState<any | null>(null);
  const [sendingGift, setSendingGift] = useState(false);

  // 24h Rewarded-Ad Cosmetic Trial State
  const [enableAdCosmeticTrials, setEnableAdCosmeticTrials] = useState(true);
  const [monetizationConfig, setMonetizationConfig] = useState<MonetizationConfig>({
    mode: 'simulation',
    directLinkUrl: '',
    scriptCode: '',
    stayTime: 30,
    rewardCoins: 25,
    rewardXp: 120,
    dailyLimit: 10,
  });
  const [adTrialTarget, setAdTrialTarget] = useState<StoreItem | null>(null);
  const [isTrialAdOpen, setIsTrialAdOpen] = useState(false);
  const [activatingTrial, setActivatingTrial] = useState(false);

  useEffect(() => {
    getDoc(doc(db, 'globalSettings', 'monetization'))
      .then((snap) => {
        if (snap.exists()) {
          const data = snap.data() as any;
          if (typeof data.enableAdCosmeticTrials === 'boolean') {
            setEnableAdCosmeticTrials(data.enableAdCosmeticTrials);
          }
          setMonetizationConfig((prev) => ({ ...prev, ...data }));
        }
      })
      .catch(() => {});
  }, []);

  const showToast = (type: 'success' | 'error', text: string) => {
    setStoreNotice({ type, text });
    setTimeout(() => setStoreNotice(null), 3500);
  };

  const fetchSeasonalStore = useCallback(async (forceBypass = false) => {
    const cacheKey = 'client_store_seasonal_v2';
    setSeasonalError(false);

    if (!forceBypass) {
      const cachedPayload = clientCache.get<any>(cacheKey);
      if (cachedPayload) {
        const evaluated = evaluateSeasonalStoreItems(cachedPayload);
        if (evaluated.length > 0) {
          setSeasonalItems(evaluated);
          if (cachedPayload.seasonLabel) {
            setSeasonLabel(cachedPayload.seasonLabel);
          }
          setLoadingSeasonal(false);
          setRefreshingStore(false);
          return;
        }
      }
    }

    if (forceBypass) setRefreshingStore(true);
    else setLoadingSeasonal(true);
    try {
      const ts = forceBypass ? `?_t=${Date.now()}` : '';
      const res = await fetch(`/api/store/seasonal${ts}`, {
        cache: forceBypass ? 'no-store' : 'default',
      });
      const json = await res.json();
      if (json?.data) {
        const evaluated = evaluateSeasonalStoreItems(json.data);
        setSeasonalItems(evaluated);
        if (json.data.seasonLabel) {
          setSeasonLabel(json.data.seasonLabel);
        }
        if (evaluated.length > 0) {
          clientCache.set(cacheKey, json.data, 12 * 60 * 60 * 1000);
        } else {
          setSeasonalError(true);
        }
      } else {
        setSeasonalError(true);
      }
    } catch (err) {
      console.warn('Failed to fetch seasonal store feed:', err);
      setSeasonalError(true);
    } finally {
      setLoadingSeasonal(false);
      setRefreshingStore(false);
    }
  }, []);

  const handleRefreshStore = useCallback(async () => {
    await fetchSeasonalStore(true);
  }, [fetchSeasonalStore]);

  // Load current season anime & characters
  useEffect(() => {
    fetchSeasonalStore(false);
  }, [fetchSeasonalStore]);

  // Combined catalog (base + seasonal + dynamic custom catalog, excluding legacy aura)
  const allCatalogItems = useMemo(() => {
    return getAllKnownStoreItems(seasonalItems).filter((item) => item.type !== 'aura');
  }, [seasonalItems, customItems]);

  // Publicly browseable items (excludes unlisted custom items tagged 'exclusive_gift')
  const publicBrowseItems = useMemo(() => {
    return allCatalogItems.filter(
      (item) => !(item.isCustom && item.customVisibility === 'exclusive_gift')
    );
  }, [allCatalogItems]);

  // Daily Flash Deals
  const flashDeals = useMemo(() => {
    return getDailyFlashDeals(publicBrowseItems);
  }, [publicBrowseItems]);

  // Top current-season trending showcase for Seasonal overview
  const featuredSeasonal = useMemo(() => {
    const fromSeason = seasonalItems.filter(
      (i) => i.type === 'avatar' || i.type === 'banner'
    );
    const pool =
      fromSeason.length > 0
        ? fromSeason
        : publicBrowseItems.filter(
            (i) => i.valuationGrade === 'SSS+' && (i.type === 'avatar' || i.type === 'banner')
          );
    return [...pool]
      .sort((a, b) => b.popularityIndex - a.popularityIndex || b.price - a.price)
      .slice(0, 4);
  }, [seasonalItems, publicBrowseItems]);

  // Reset pagination when filters/tab change
  useEffect(() => {
    setDisplayLimit(40);
  }, [activeTab, seasonalSubFilter, commentCardFilter, inventorySubTab, searchQuery, sortBy]);

  // Check ownership, unlock, or active 24h ad-trial status
  const isItemOwnedOrUnlocked = useCallback(
    (item: StoreItem): boolean => {
      if (item.type === 'title') return isTitleUnlocked(item, userData);
      if (item.type === 'badge') return isBadgeUnlocked(item.id, userData);
      if (item.type === 'booster') return false;
      return purchasedItems.includes(item.id);
    },
    [userData, purchasedItems]
  );

  const isItemTrialActive = useCallback(
    (item: StoreItem): boolean => {
      if (item.type === 'booster' || item.type === 'title' || item.type === 'badge') return false;
      return !isItemOwnedOrUnlocked(item) && hasActiveAdTrial(userData, item.id);
    },
    [userData, isItemOwnedOrUnlocked]
  );

  const canEquipItem = useCallback(
    (item: StoreItem): boolean => {
      return isItemOwnedOrUnlocked(item) || isItemTrialActive(item);
    },
    [isItemOwnedOrUnlocked, isItemTrialActive]
  );

  const hasAnyInventoryOrTrial = useMemo(() => {
    if (purchasedItems.length > 0) return true;
    const trials = userData?.adTrialItems;
    if (!trials || typeof trials !== 'object') return false;
    const now = Date.now();
    return Object.values(trials).some((exp) => Number(exp) > now);
  }, [purchasedItems, userData]);

  const isItemEquipped = useCallback(
    (item: StoreItem): boolean => {
      return [
        equippedAvatarId,
        equippedBannerId,
        equippedFrameId,
        equippedCommentCardId,
        equippedTitleId,
        equippedBadgeId,
      ].includes(item.id);
    },
    [
      equippedAvatarId,
      equippedBannerId,
      equippedFrameId,
      equippedCommentCardId,
      equippedTitleId,
      equippedBadgeId,
    ]
  );

  // Daily discount price resolver
  const getEffectivePrice = useCallback(
    (item: StoreItem): { price: number; originalPrice?: number; discountPercent?: number } => {
      const deal = flashDeals.find((d) => d.item.id === item.id);
      if (deal) {
        return {
          price: deal.discountedPrice,
          originalPrice: deal.originalPrice,
          discountPercent: deal.discountPercent,
        };
      }
      return { price: item.price };
    },
    [flashDeals]
  );

  // Filtered and sorted items for the current tab
  const filteredItems = useMemo(() => {
    let baseList: StoreItem[] = [];

    if (activeTab === 'seasonal') {
      baseList = seasonalItems.length > 0 ? [...seasonalItems] : publicBrowseItems.slice(0, 20);
      if (seasonalSubFilter === 'avatar') baseList = baseList.filter((i) => i.type === 'avatar');
      else if (seasonalSubFilter === 'banner') baseList = baseList.filter((i) => i.type === 'banner');
      else if (seasonalSubFilter === 'special')
        baseList = baseList.filter(
          (i) => i.type === 'frame' || i.type === 'comment_card'
        );
    } else if (activeTab === 'inventory') {
      if (inventorySubTab === 'title' || inventorySubTab === 'badge') {
        baseList = allCatalogItems
          .filter((i) => i.type === inventorySubTab)
          .sort((a, b) => {
            const unlockedA = canEquipItem(a) ? 0 : 1;
            const unlockedB = canEquipItem(b) ? 0 : 1;
            if (unlockedA !== unlockedB) return unlockedA - unlockedB;
            return (a.minLevel || 1) - (b.minLevel || 1);
          });
      } else {
        // Bag ALWAYS includes gifted/owned custom exclusive items and active ad trials!
        baseList = allCatalogItems.filter(
          (i) => i.type === inventorySubTab && canEquipItem(i)
        );
      }
    } else if (activeTab === 'comment_card') {
      baseList = publicBrowseItems.filter((i) => i.type === 'comment_card');
      if (commentCardFilter !== 'all') {
        baseList = baseList.filter((i) => (i.commentCardKind || 'fx') === commentCardFilter);
      }
    } else {
      baseList = publicBrowseItems.filter((i) => i.type === activeTab);
    }

    if (activeTab !== 'inventory' && activeTab !== 'booster' && activeTab !== 'offers') {
      if (accessFilter === 'vip') {
        baseList = baseList.filter((i) => Boolean(i.vipOnly) && !i.realPriceLabel);
      } else if (accessFilter === 'paid') {
        baseList = baseList.filter((i) => Boolean(i.realPriceLabel));
      }
    }

    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      baseList = baseList.filter(
        (i) =>
          i.name.toLowerCase().includes(q) ||
          (i.animeOrigin && i.animeOrigin.toLowerCase().includes(q)) ||
          (i.desc && i.desc.toLowerCase().includes(q))
      );
    }

    if (sortBy === 'popularity_desc') {
      return [...baseList].sort(
        (a, b) => b.popularityIndex - a.popularityIndex || b.price - a.price
      );
    }
    if (sortBy === 'price_asc') {
      return [...baseList].sort((a, b) => getEffectivePrice(a).price - getEffectivePrice(b).price);
    }
    if (sortBy === 'price_desc') {
      return [...baseList].sort((a, b) => getEffectivePrice(b).price - getEffectivePrice(a).price);
    }
    if (sortBy === 'level_asc') {
      return [...baseList].sort((a, b) => {
        const levelA = a.minLevel || 1;
        const levelB = b.minLevel || 1;
        if (levelA !== levelB) return levelA - levelB;
        return a.price - b.price;
      });
    }

    return baseList;
  }, [
    activeTab,
    seasonalItems,
    allCatalogItems,
    publicBrowseItems,
    seasonalSubFilter,
    commentCardFilter,
    accessFilter,
    inventorySubTab,
    searchQuery,
    sortBy,
    canEquipItem,
    getEffectivePrice,
  ]);

  const visibleItems = useMemo(
    () => filteredItems.slice(0, displayLimit),
    [filteredItems, displayLimit]
  );

  // Live profile banner preview
  const previewData = useMemo(() => {
    const mockBanner =
      previewItem?.type === 'banner'
        ? previewItem
        : allCatalogItems.find((i) => i.id === equippedBannerId) || null;
    const mockAvatar =
      previewItem?.type === 'avatar'
        ? previewItem
        : allCatalogItems.find((i) => i.id === equippedAvatarId) || null;
    const mockFrame =
      previewItem?.type === 'frame'
        ? previewItem
        : allCatalogItems.find((i) => i.id === equippedFrameId) || null;
    const mockCommentCard =
      previewItem?.type === 'comment_card'
        ? previewItem
        : allCatalogItems.find((i) => i.id === equippedCommentCardId) || null;
    const mockTitle =
      previewItem?.type === 'title'
        ? previewItem
        : allCatalogItems.find((i) => i.id === equippedTitleId) || null;
    const mockBadge =
      previewItem?.type === 'badge'
        ? previewItem
        : allCatalogItems.find((i) => i.id === equippedBadgeId) || null;

    return {
      bannerUrl: mockBanner?.img || '',
      avatarUrl:
        mockAvatar?.img ||
        userData?.photoURL ||
        'https://api.dicebear.com/7.x/avataaars/svg?seed=Felix',
      bannerObj: mockBanner,
      frameObj: mockFrame,
      commentCardObj: mockCommentCard,
      titleObj: mockTitle,
      badgeObj: mockBadge,
    };
  }, [
    previewItem,
    allCatalogItems,
    equippedBannerId,
    equippedAvatarId,
    equippedFrameId,
    equippedCommentCardId,
    equippedTitleId,
    equippedBadgeId,
    userData,
  ]);

  const getEquipFieldKey = (type: StoreItem['type']): string | null => {
    switch (type) {
      case 'banner':
        return 'equippedBanner';
      case 'avatar':
        return 'equippedAvatar';
      case 'frame':
        return 'equippedFrame';
      case 'comment_card':
        return 'equippedCommentCard';
      case 'title':
        return 'equippedTitle';
      case 'badge':
        return 'equippedBadge';
      default:
        return null;
    }
  };

  // Purchase handler
  const handlePurchase = async (item: StoreItem) => {
    if (item.type === 'title' || item.type === 'badge') {
      showToast('error', 'الألقاب والشارات تُكتسب بالتفاعل والمستوى ولا تُشترى.');
      return;
    }
    if (item.realPriceLabel) {
      setDirectOrderItem(item);
      return;
    }
    const { price: effectivePrice } = getEffectivePrice(item);
    if (!user || coins < effectivePrice || isPurchasingRef.current) return;
    if (item.type !== 'booster' && purchasedItems.includes(item.id)) return;
    if (item.vipOnly && !isVip && !isStaffGiftPrivileged) {
      setActiveTab('offers');
      showToast('error', 'هذا العنصر مخصص لأعضاء VIP — يمكنك الترقية من هنا.');
      return;
    }
    if (item.minLevel && userLevel < item.minLevel && !canBypassLevelLock) return;

    try {
      isPurchasingRef.current = true;
      setPurchasing(item.id);

      const updates: Record<string, any> = {
        coins: increment(-effectivePrice),
      };

      if (item.type === 'booster') {
        const now = Date.now();
        if (item.boosterKey === 'doubleXpUntil') {
          const currentEnd = Math.max(now, userData?.doubleXpUntil || 0);
          updates.doubleXpUntil = currentEnd + (item.boosterDurationHours || 24) * 3600 * 1000;
        } else if (item.boosterKey === 'doubleCoinsUntil') {
          const currentEnd = Math.max(now, userData?.doubleCoinsUntil || 0);
          updates.doubleCoinsUntil = currentEnd + (item.boosterDurationHours || 24) * 3600 * 1000;
        } else if (item.boosterKey === 'streakShieldCount') {
          updates.streakShieldCount = increment(item.boosterAmount || 1);
        } else if (item.boosterKey === 'antiCheatHintCount') {
          updates.antiCheatHintCount = increment(item.boosterAmount || 2);
        } else if (item.boosterKey === 'staminaRefill') {
          updates.xp = increment(150);
          updates.aiGamesPoints = increment(50);
        }
        await updateDoc(doc(db, 'users', user.id), updates);
        showToast('success', `تم تفعيل "${item.name}" في حسابك`);
      } else {
        updates.purchasedItems = arrayUnion(item.id);
        await updateDoc(doc(db, 'users', user.id), updates);
        setPreviewItem(item);
        showToast('success', `تم شراء "${item.name}" بنجاح`);
      }
    } catch (e) {
      console.error('Failed to buy item:', e);
      showToast('error', 'حدث خطأ أثناء إتمام الشراء.');
    } finally {
      isPurchasingRef.current = false;
      setPurchasing(null);
    }
  };

  // Equip / Unequip handler (works for owned, gifted regardless of level, and active 24h ad trials)
  const handleEquipToggle = async (item: StoreItem, forceUnequip = false) => {
    if (!user) return;
    if (!canEquipItem(item) && !forceUnequip) return;

    const key = getEquipFieldKey(item.type);
    if (!key) return;

    try {
      await updateDoc(doc(db, 'users', user.id), {
        [key]: forceUnequip ? null : item.id,
      });
      if (previewItem?.id === item.id && forceUnequip) {
        setPreviewItem(null);
      }
      showToast(
        'success',
        forceUnequip ? `تم إلغاء تجهيز "${item.name}"` : `تم تجهيز "${item.name}"`
      );
    } catch (err) {
      console.error('Failed toggling item equip:', err);
      showToast('error', 'تعذر تحديث المظهر.');
    }
  };

  // Activate 24h cosmetic trial (either instant via VIP or after rewarded ad)
  const activateTrialForItem = useCallback(
    async (item: StoreItem) => {
      if (!user || !item) return;
      setActivatingTrial(true);
      try {
        const expiresAt = Date.now() + 24 * 60 * 60 * 1000;
        const equipKey = getEquipFieldKey(item.type);
        const updates: Record<string, any> = {
          [`adTrialItems.${item.id}`]: expiresAt,
        };
        if (equipKey) {
          updates[equipKey] = item.id;
        }
        await updateDoc(doc(db, 'users', user.id), updates);
        setPreviewItem(item);
        setDetailItem(null);
        showToast('success', `تم تفعيل تجربة "${item.name}" لمدة 24 ساعة وتجهيزها!`);

        // Best-effort ad stat tracking (never blocks UX)
        setDoc(
          doc(db, 'globalSettings', 'adStats'),
          { totalViews: increment(1), cosmeticTrialViews: increment(1) },
          { merge: true }
        ).catch(() => {});
      } catch (err) {
        console.error('Failed to activate 24h cosmetic trial:', err);
        showToast('error', 'تعذر تفعيل التجربة المؤقتة حالياً.');
      } finally {
        setActivatingTrial(false);
      }
    },
    [user]
  );

  // Open Gift / Transfer Modal with smart default mode
  const openGiftModal = (item: StoreItem) => {
    setGiftModalItem(item);
    setSelectedRecipient(null);
    setGiftSearchResults([]);
    setGiftSearchInput('');
    if (isStaffGiftPrivileged) {
      setGiftMode('admin_free');
    } else if (
      purchasedItems.includes(item.id) &&
      item.type !== 'title' &&
      item.type !== 'badge'
    ) {
      setGiftMode('transfer_owned');
    } else {
      setGiftMode('buy_gift');
    }
  };

  // Search users for Gifting
  const handleSearchRecipient = async () => {
    const clean = giftSearchInput.trim();
    if (!clean || clean.length < 2) return;
    setSearchingRecipient(true);
    try {
      const lower = clean.toLowerCase().replace(/^@/, '');
      const qByUsername = query(
        collection(db, 'users'),
        where('username', '>=', lower),
        where('username', '<=', lower + '\uf8ff'),
        limit(5)
      );
      const snap1 = await getDocs(qByUsername);
      const listMap = new Map<string, any>();
      snap1.docs.forEach((d) => {
        if (d.id !== user?.id) listMap.set(d.id, { id: d.id, ...d.data() });
      });

      if (listMap.size < 3) {
        const qByName = query(
          collection(db, 'users'),
          where('displayName', '>=', clean),
          where('displayName', '<=', clean + '\uf8ff'),
          limit(5)
        );
        const snap2 = await getDocs(qByName);
        snap2.docs.forEach((d) => {
          if (d.id !== user?.id) listMap.set(d.id, { id: d.id, ...d.data() });
        });
      }
      setGiftSearchResults(Array.from(listMap.values()));
    } catch (err) {
      console.error('Error searching gift recipient:', err);
    } finally {
      setSearchingRecipient(false);
    }
  };

  // Send Gift / Transfer Owned / Staff Free Grant (recipient level never blocks usage!)
  const handleSendGift = async () => {
    if (!user || !giftModalItem || !selectedRecipient || sendingGift) return;
    const { price: effectivePrice } = getEffectivePrice(giftModalItem);
    const recipientOwned: string[] = selectedRecipient.purchasedItems || [];

    if (recipientOwned.includes(giftModalItem.id)) {
      showToast('error', 'هذا العضو يمتلك هذا العنصر بالفعل.');
      return;
    }

    const activeMode =
      giftMode === 'admin_free' && isStaffGiftPrivileged
        ? 'admin_free'
        : giftMode === 'transfer_owned' &&
            purchasedItems.includes(giftModalItem.id) &&
            giftModalItem.type !== 'title' &&
            giftModalItem.type !== 'badge'
          ? 'transfer_owned'
          : 'buy_gift';

    if (activeMode === 'buy_gift') {
      if (giftModalItem.type === 'title' || giftModalItem.type === 'badge') {
        showToast('error', 'الألقاب والشارات تُكتسب بالنشاط والمستوى ولا تُشترى.');
        return;
      }
      if (!canBypassLevelLock && giftModalItem.minLevel && userLevel < giftModalItem.minLevel) {
        showToast(
          'error',
          `شراء هذا العنصر كهدية يتطلب وصول المُرسل إلى المستوى ${giftModalItem.minLevel}.`
        );
        return;
      }
      if (coins < effectivePrice) {
        showToast('error', 'رصيد الكوينز غير كافٍ لإرسال الهدية.');
        return;
      }
    }

    setSendingGift(true);
    try {
      const batch = writeBatch(db);
      const senderRef = doc(db, 'users', user.id);
      const recipientRef = doc(db, 'users', selectedRecipient.id);

      if (activeMode === 'transfer_owned') {
        const senderUpdates: Record<string, any> = {
          purchasedItems: arrayRemove(giftModalItem.id),
        };
        const equipKey = getEquipFieldKey(giftModalItem.type);
        if (equipKey && userData?.[equipKey] === giftModalItem.id) {
          senderUpdates[equipKey] = null;
        }
        batch.update(senderRef, senderUpdates);
      } else if (activeMode === 'buy_gift') {
        batch.update(senderRef, {
          coins: increment(-effectivePrice),
        });
      }

      batch.update(recipientRef, {
        purchasedItems: arrayUnion(giftModalItem.id),
      });

      const logRef = doc(collection(db, 'storeGiftLogs'));
      batch.set(logRef, {
        senderId: user.id,
        senderName: userData?.displayName || user.displayName || 'أوتاكو',
        recipientId: selectedRecipient.id,
        recipientName: selectedRecipient.displayName || 'عضو',
        itemId: giftModalItem.id,
        itemName: giftModalItem.name,
        price: activeMode === 'buy_gift' ? effectivePrice : 0,
        giftMode: activeMode,
        recipientLevelAtGift: Number(selectedRecipient.level || 1),
        createdAt: serverTimestamp(),
      });

      await batch.commit();

      if (activeMode === 'transfer_owned' && previewItem?.id === giftModalItem.id) {
        setPreviewItem(null);
      }

      await notificationsService.createUserNotification(selectedRecipient.id, {
        title:
          activeMode === 'admin_free'
            ? 'منحة خاصة من إدارة اوتاكو MOD'
            : activeMode === 'transfer_owned'
              ? 'وصلك عنصر منقول من عضو'
              : 'وصلتك هدية من المتجر',
        body:
          activeMode === 'transfer_owned'
            ? `أرسل إليك ${userData?.displayName || user.displayName || 'عضو'} عنصر "${giftModalItem.name}" إلى حقيبتك مباشرة — يمكنك تجهيزه الآن مهما كان مستواك.`
            : `أهدى إليك ${userData?.displayName || user.displayName || 'الإدارة'} عنصر "${giftModalItem.name}". افتح حقيبتك بالمتجر وجهّزه مباشرة!`,
        type: 'reward',
        linkTo: 'store',
        metadata: { isStoreGift: true, itemId: giftModalItem.id },
      });

      showToast(
        'success',
        activeMode === 'transfer_owned'
          ? `تم نقل "${giftModalItem.name}" إلى حقيبة ${selectedRecipient.displayName || selectedRecipient.username}`
          : `تم إرسال "${giftModalItem.name}" إلى ${selectedRecipient.displayName || selectedRecipient.username}`
      );
      setGiftModalItem(null);
      setSelectedRecipient(null);
      setGiftSearchResults([]);
      setGiftSearchInput('');
    } catch (err) {
      console.error('Failed to send gift:', err);
      showToast('error', 'تعذر إرسال الهدية حالياً.');
    } finally {
      setSendingGift(false);
    }
  };

  const renderItemVisual = (item: StoreItem, large = false) => {
    if (item.type === 'frame') {
      const stageAvatarUrl = previewData.avatarUrl;
      return (
        <div
          className={`w-full ${large ? 'h-56 p-6' : 'h-48 px-4 pt-5 pb-12'} bg-[#08080e] flex items-center justify-center relative overflow-hidden`}
        >
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(255,255,255,0.06)_0%,transparent_65%)] pointer-events-none" />
          <GeometricAvatar
            avatarUrl={stageAvatarUrl}
            frame={item}
            size={large ? 'w-32 h-32' : 'w-24 h-24'}
          />
        </div>
      );
    }

    if (item.type === 'comment_card') {
      return (
        <div
          className={`w-full ${large ? 'p-5 min-h-[156px]' : 'min-h-[172px] px-3 pt-9 pb-12'} bg-[#09090e] flex items-center justify-center overflow-hidden`}
        >
          <div
            className={`relative overflow-hidden w-full rounded-xl p-3.5 ${item.commentCardStyle || 'bg-neutral-900 border border-neutral-800'}`}
          >
            <CommentCardDecorLayer card={item} />
            <div className="relative z-10">
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <span className="text-xs font-bold text-white truncate">
                  {userData?.displayName || 'عضو'}
                </span>
              </div>
              <p className="text-xs text-neutral-200 leading-relaxed">
                {large ? item.desc : 'مثال لمظهر تعليقك داخل صفحات النقاشات والأنمي'}
              </p>
            </div>
          </div>
        </div>
      );
    }

    if (item.type === 'banner' && item.img) {
      return (
        <div
          onClick={
            large
              ? () => setLightboxSrc({ src: item.img!, caption: item.name })
              : undefined
          }
          className={`theme-keep-dark w-full aspect-[16/9] ${large ? 'cursor-zoom-in' : ''} bg-neutral-950 relative overflow-hidden`}
        >
          <img
            src={item.img}
            alt={item.name}
            loading="lazy"
            decoding="async"
            className={`w-full h-full object-cover object-center transition-transform duration-300 ${!large ? 'group-hover:scale-[1.04]' : ''} ${item.imageStyle || ''}`}
            referrerPolicy="no-referrer"
          />
        </div>
      );
    }

    if (item.type === 'avatar' && item.img) {
      return (
        <div
          onClick={
            large
              ? () => setLightboxSrc({ src: item.img!, caption: item.name })
              : undefined
          }
          className={`theme-keep-dark w-full ${large ? 'h-72 sm:h-80 cursor-zoom-in' : 'aspect-[4/5]'} bg-neutral-950 relative overflow-hidden`}
        >
          <img
            src={item.img}
            alt={item.name}
            loading="lazy"
            decoding="async"
            className={`w-full h-full object-cover object-[center_18%] transition-transform duration-300 ${!large ? 'group-hover:scale-[1.04]' : ''} ${item.imageStyle || ''}`}
            referrerPolicy="no-referrer"
          />
        </div>
      );
    }

    if (item.img) {
      return (
        <div
          onClick={
            large
              ? () => setLightboxSrc({ src: item.img!, caption: item.name })
              : undefined
          }
          className={`theme-keep-dark w-full ${large ? 'h-60 cursor-zoom-in' : 'aspect-[4/5]'} bg-neutral-950 relative overflow-hidden`}
        >
          <img
            src={item.img}
            alt={item.name}
            loading="lazy"
            decoding="async"
            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
            referrerPolicy="no-referrer"
          />
        </div>
      );
    }

    if (item.type === 'title' || item.type === 'badge') {
      const IconComp = item.icon || Sparkles;
      return (
        <div
          className={`w-full ${large ? 'h-40 p-5' : 'h-44 px-3.5 pt-8 pb-12'} bg-[#0a0a0f] flex items-center justify-center`}
        >
          <div className="w-full rounded-xl bg-white/[0.03] border border-white/[0.08] px-3 py-2.5 flex items-center justify-center gap-2 min-w-0">
            <IconComp size={15} className={`${item.color || 'text-amber-400'} shrink-0`} />
            <span className={`text-xs sm:text-sm font-bold truncate ${item.color || 'text-white'}`}>
              {item.type === 'title'
                ? item.name
                : `${userData?.displayName || 'أوتاكو'} · ${item.name}`}
            </span>
          </div>
        </div>
      );
    }

    // Fallback for boosters
    const IconComp = item.icon || (item.type === 'booster' ? Zap : Sparkles);
    return (
      <div
        className={`w-full ${large ? 'h-40' : 'h-44 pb-10 pt-5'} bg-[#0a0a0f] flex items-center justify-center`}
      >
        <div
          className={`w-14 h-14 rounded-2xl ${item.bg || 'bg-white/[0.04]'} border ${item.border || 'border-white/10'} flex items-center justify-center`}
        >
          <IconComp size={26} className={item.color || 'text-amber-400'} />
        </div>
      </div>
    );
  };

  const TABS: { id: MainTab; label: string }[] = [
    { id: 'seasonal', label: 'الموسم' },
    { id: 'offers', label: 'VIP والعروض' },
    { id: 'avatar', label: 'الصور' },
    { id: 'banner', label: 'الأغلفة' },
    { id: 'frame', label: 'الإطارات' },
    { id: 'comment_card', label: 'البطاقات' },
    { id: 'booster', label: 'المعززات' },
    { id: 'inventory', label: 'حقيبتي' },
  ];

  const INVENTORY_SUBS: { id: InventorySubTab; label: string }[] = [
    { id: 'avatar', label: 'الصور' },
    { id: 'banner', label: 'الأغلفة' },
    { id: 'frame', label: 'الإطارات' },
    { id: 'comment_card', label: 'البطاقات' },
    { id: 'title', label: 'الألقاب' },
    { id: 'badge', label: 'الشارات' },
  ];

  return (
    <PullToRefresh onRefresh={handleRefreshStore}>
    <div
      className="min-h-[var(--vv-height,100dvh)] w-full bg-[#060608] text-neutral-100 pb-28 font-sans text-right select-none"
      dir="rtl"
    >
      {/* Toast Notification Banner */}
      <ViewportPortal>
        {storeNotice && (
          <div
            className="fixed inset-x-4 max-w-md mx-auto z-[9999] pointer-events-none"
            style={{ top: 'calc(var(--cutout-header-top, var(--safe-top, 0px)) + 0.35rem)' }}
          >
            <div
              className={`px-4 py-3 rounded-2xl border shadow-2xl flex items-center gap-2.5 text-xs font-bold backdrop-blur-xl ${
                storeNotice.type === 'success'
                  ? 'bg-emerald-950/95 border-emerald-500/40 text-emerald-200'
                  : 'bg-rose-950/95 border-rose-500/40 text-rose-200'
              }`}
            >
              {storeNotice.type === 'success' ? (
                <CheckCircle2 size={16} className="shrink-0" />
              ) : (
                <AlertCircle size={16} className="shrink-0" />
              )}
              <span>{storeNotice.text}</span>
            </div>
          </div>
        )}
      </ViewportPortal>

      {/* Clean Single-Row Sticky Header */}
      <header
        ref={storeHeaderRef}
        className={`sticky top-0 z-40 bg-[#060608]/90 backdrop-blur-md border-b border-white/[0.06] ${
          autoHideStoreHeader
            ? `transition-[transform,opacity] duration-200 will-change-transform ${
                showStoreHeader
                  ? 'translate-y-0 opacity-100 pointer-events-auto'
                  : '-translate-y-full opacity-0 pointer-events-none'
              }`
            : ''
        }`}
        style={{ paddingTop: 'var(--cutout-header-top, var(--safe-top, 0px))' }}
      >
        <div className="max-w-6xl mx-auto px-3 sm:px-6 h-14 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              onClick={onBack}
              className="w-10 h-10 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-neutral-200 flex items-center justify-center transition cursor-pointer shrink-0"
              title="رجوع"
              aria-label="رجوع"
            >
              <ArrowRight size={18} />
            </button>
            <h1 className="text-sm sm:text-lg font-bold text-white whitespace-nowrap truncate">المتجر</h1>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {isVip && (
              <span
                title={vipRemainingLabel ? `متبقي: ${vipRemainingLabel}` : 'عضوية VIP'}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-500/15 border border-amber-400/35 text-amber-300 text-[11px] font-bold whitespace-nowrap"
              >
                <Crown size={12} />
                <span>{userData?.vipTier === 'vip_plus' ? 'VIP+' : 'VIP'}</span>
              </span>
            )}
            {!display.isCoverScreen && (
              <>
                <span className="text-xs text-neutral-400 font-mono tabular-nums whitespace-nowrap">
                  المستوى {userLevel}
                </span>
                <span className="text-neutral-700" aria-hidden="true">
                  ·
                </span>
              </>
            )}
            <div className="flex items-center gap-1.5 sm:gap-2 text-amber-400 font-mono font-bold text-xs sm:text-sm tabular-nums whitespace-nowrap">
              <Coins size={14} />
              <span>{coins.toLocaleString()}</span>
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-3 sm:px-6 pt-5 space-y-6">
        {/* Enhanced Live Profile Preview Card */}
        <section
          ref={previewSectionRef}
          className="theme-keep-dark rounded-2xl overflow-hidden border border-white/[0.08] bg-[#101015] shadow-lg"
        >
          <div className="min-h-[144px] sm:min-h-[172px] relative overflow-hidden flex flex-col justify-end">
            {previewData.bannerUrl ? (
              <img
                src={previewData.bannerUrl}
                alt="معاينة الغلاف"
                referrerPolicy="no-referrer"
                className={`absolute inset-0 w-full h-full object-cover object-center transition-all duration-300 ${previewData.bannerObj?.imageStyle || ''}`}
              />
            ) : (
              <div className="absolute inset-0 bg-gradient-to-l from-neutral-900 via-[#151520] to-neutral-950" />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/45 to-black/15" />

            <div className="relative z-10 p-4 sm:p-5 flex items-end justify-between gap-3">
              <div className="flex items-center gap-3.5 sm:gap-4 min-w-0">
                <div className="relative shrink-0">
                  <GeometricAvatar
                    avatarUrl={previewData.avatarUrl}
                    frame={previewData.frameObj}
                    size="w-16 h-16 sm:w-20 sm:h-20"
                  />
                  <span className="absolute -bottom-1 -right-1 z-30 bg-gradient-to-tr from-[#9333ea] to-[#ec4899] text-white font-black text-[10px] w-6 h-6 rounded-full flex items-center justify-center border-2 border-black font-mono tabular-nums">
                    {userLevel}
                  </span>
                </div>
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <h2
                      className={`text-sm sm:text-base font-bold truncate ${previewData.titleObj ? previewData.titleObj.color : 'text-white'}`}
                    >
                      {userData?.displayName || 'عضو اوتاكو MOD'}
                    </h2>
                    {previewData.titleObj?.icon && (
                      <previewData.titleObj.icon size={14} className="shrink-0" />
                    )}
                    {previewData.badgeObj?.icon && (
                      <span
                        title={previewData.badgeObj.name}
                        aria-label={previewData.badgeObj.name}
                        className="inline-flex items-center shrink-0"
                      >
                        {React.createElement(previewData.badgeObj.icon, {
                          size: 14,
                          className: previewData.badgeObj.color || 'text-amber-400',
                        })}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 text-xs text-neutral-300 truncate">
                    <span className="font-mono text-neutral-400">@{userData?.username || 'otaku'}</span>
                    {previewData.titleObj && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-neutral-200 truncate">{cleanTitleName(previewData.titleObj.name)}</span>
                      </>
                    )}
                  </div>
                </div>
              </div>

              {previewItem && (
                <button
                  onClick={() => setPreviewItem(null)}
                  className="w-9 h-9 rounded-full bg-black/75 hover:bg-black text-neutral-200 border border-white/15 flex items-center justify-center transition cursor-pointer shrink-0"
                  title="إلغاء المعاينة"
                  aria-label="إلغاء المعاينة"
                >
                  <X size={15} />
                </button>
              )}
            </div>
          </div>

          {previewItem && (
            <div className="px-4 py-2.5 bg-white/[0.03] border-t border-white/[0.06] flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-2 text-xs text-neutral-200 min-w-0">
                <Eye size={14} className="text-amber-400 shrink-0" />
                <span className="truncate font-semibold">{previewItem.name}</span>
                {previewItem.animeOrigin && (
                  <span className="text-neutral-500 hidden sm:inline truncate">
                    · {previewItem.animeOrigin}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {canEquipItem(previewItem) ? (
                  <button
                    onClick={() => handleEquipToggle(previewItem, isItemEquipped(previewItem))}
                    className={`min-h-[34px] px-3 rounded-lg text-xs font-bold transition cursor-pointer whitespace-nowrap ${
                      isItemEquipped(previewItem)
                        ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                        : 'bg-white text-black hover:bg-neutral-200'
                    }`}
                  >
                    {isItemEquipped(previewItem) ? 'إلغاء' : 'تجهيز'}
                  </button>
                ) : previewItem.realPriceLabel ? (
                  <button
                    onClick={() => setDirectOrderItem(previewItem)}
                    className="min-h-[34px] px-3 rounded-lg text-xs font-black font-mono flex items-center gap-1.5 transition whitespace-nowrap bg-emerald-400 text-black hover:bg-emerald-300 cursor-pointer"
                  >
                    <CreditCard size={12} />
                    <span>{previewItem.realPriceLabel}</span>
                  </button>
                ) : previewItem.vipOnly && !isVip && !isStaffGiftPrivileged ? (
                  <button
                    onClick={() => setActiveTab('offers')}
                    className="min-h-[34px] px-3 rounded-lg text-xs font-bold font-mono tabular-nums flex items-center gap-1.5 transition whitespace-nowrap bg-amber-500/15 border border-amber-400/40 text-amber-300 hover:bg-amber-500/25 cursor-pointer"
                  >
                    <Crown size={12} />
                    <span>VIP · {getEffectivePrice(previewItem).price.toLocaleString()}</span>
                  </button>
                ) : (
                  <button
                    disabled={
                      coins < getEffectivePrice(previewItem).price ||
                      Boolean(previewItem.minLevel && userLevel < previewItem.minLevel && !canBypassLevelLock) ||
                      purchasing !== null
                    }
                    onClick={() => handlePurchase(previewItem)}
                    className={`min-h-[34px] px-3 rounded-lg text-xs font-bold font-mono tabular-nums flex items-center gap-1.5 transition whitespace-nowrap ${
                      coins >= getEffectivePrice(previewItem).price &&
                      !(previewItem.minLevel && userLevel < previewItem.minLevel && !canBypassLevelLock)
                        ? 'bg-amber-400 text-black hover:bg-amber-300 cursor-pointer'
                        : 'bg-white/[0.06] text-neutral-500 cursor-not-allowed'
                    }`}
                  >
                    {previewItem.minLevel && userLevel < previewItem.minLevel && !canBypassLevelLock ? (
                      <>
                        <Lock size={12} />
                        <span>LV {previewItem.minLevel}</span>
                      </>
                    ) : (
                      <>
                        <Coins size={12} />
                        <span>{getEffectivePrice(previewItem).price.toLocaleString()}</span>
                      </>
                    )}
                  </button>
                )}
                <button
                  onClick={() => setDetailItem(previewItem)}
                  className="min-h-[34px] px-2.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-xs font-bold text-neutral-200 whitespace-nowrap cursor-pointer"
                >
                  التفاصيل
                </button>
              </div>
            </div>
          )}

          {(previewItem?.type === 'comment_card' || (!previewItem && activeTab === 'comment_card')) &&
            previewData.commentCardObj && (
              <div className="p-3 bg-black/40 border-t border-white/[0.06]">
                <div
                  className={`relative overflow-hidden p-3.5 rounded-xl ${previewData.commentCardObj.commentCardStyle || 'bg-neutral-900 border border-neutral-800'}`}
                >
                  <CommentCardDecorLayer card={previewData.commentCardObj} />
                  <div className="relative z-10">
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs font-bold text-white flex items-center gap-1.5">
                        <MessageSquare size={12} className="text-neutral-300" />
                        <span>{userData?.displayName || 'عضو'}</span>
                      </span>
                    </div>
                    <p className="text-xs text-neutral-200">
                      معاينة لشكل تعليقك عند تفعيل هذه البطاقة في النقاشات.
                    </p>
                  </div>
                </div>
              </div>
            )}
        </section>

        {/* Category Navigation + Search & Icon Sort */}
        <section className="space-y-3">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
            {TABS.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => {
                    setActiveTab(tab.id);
                    setPreviewItem(null);
                  }}
                  className={`min-h-[40px] px-4 rounded-xl text-xs font-bold transition cursor-pointer whitespace-nowrap shrink-0 border ${
                    active
                      ? 'bg-white text-black border-white'
                      : 'bg-[#101015] text-neutral-400 border-white/[0.07] hover:text-white hover:border-white/15'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search
                size={15}
                className="absolute right-3.5 top-1/2 -translate-y-1/2 text-neutral-500 pointer-events-none"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ابحث بالاسم أو الأنمي..."
                className="w-full min-h-[42px] bg-[#101015] border border-white/[0.08] focus:border-white/25 rounded-xl pr-10 pl-9 text-xs text-white placeholder:text-neutral-500 outline-none transition"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="absolute left-2.5 top-1/2 -translate-y-1/2 w-6 h-6 rounded-lg text-neutral-400 hover:text-white flex items-center justify-center cursor-pointer"
                  aria-label="مسح البحث"
                >
                  <X size={14} />
                </button>
              )}
            </div>

            <div className="relative shrink-0" ref={sortMenuRef}>
              <button
                type="button"
                onClick={() => setSortMenuOpen((v) => !v)}
                aria-label="ترتيب العناصر"
                title="ترتيب العناصر"
                className={`w-[42px] h-[42px] rounded-xl border flex items-center justify-center transition cursor-pointer ${
                  sortBy !== 'default' || sortMenuOpen
                    ? 'bg-white text-black border-white'
                    : 'bg-[#101015] text-neutral-300 border-white/[0.08] hover:border-white/25 hover:text-white'
                }`}
              >
                <ArrowUpDown size={17} />
              </button>

              {sortMenuOpen && (
                <div className="absolute left-0 top-full mt-2 w-48 rounded-2xl bg-[#12121a] border border-white/15 shadow-2xl p-1.5 z-50 space-y-0.5">
                  {[
                    { id: 'default', label: 'الترتيب الافتراضي' },
                    { id: 'popularity_desc', label: 'الأعلى شعبية وقيمة' },
                    { id: 'price_asc', label: 'السعر: من الأقل' },
                    { id: 'price_desc', label: 'السعر: من الأعلى' },
                    { id: 'level_asc', label: 'المستوى المطلوب' },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      onClick={() => {
                        setSortBy(opt.id as any);
                        setSortMenuOpen(false);
                      }}
                      className={`w-full text-right px-3 py-2 rounded-xl text-xs font-semibold flex items-center justify-between transition cursor-pointer ${
                        sortBy === opt.id
                          ? 'bg-white/15 text-white'
                          : 'text-neutral-300 hover:bg-white/[0.06] hover:text-white'
                      }`}
                    >
                      <span>{opt.label}</span>
                      {sortBy === opt.id && <Check size={13} className="text-amber-400 shrink-0" />}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Contextual Sub-filters */}
          {activeTab === 'seasonal' && (userLevel >= 5 || canBypassLevelLock) && (
            <div className="flex items-center justify-between gap-3 flex-wrap pt-0.5">
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {[
                  { id: 'all', label: 'الكل' },
                  { id: 'avatar', label: 'شخصيات الموسم' },
                  { id: 'banner', label: 'أغلفة الموسم' },
                  { id: 'special', label: 'إطارات وبطاقات' },
                ].map((sf) => (
                  <button
                    key={sf.id}
                    onClick={() => setSeasonalSubFilter(sf.id as any)}
                    className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0 ${
                      seasonalSubFilter === sf.id
                        ? 'bg-white/15 text-white'
                        : 'text-neutral-400 hover:text-neutral-200'
                    }`}
                  >
                    {sf.label}
                  </button>
                ))}
              </div>
              <span className="text-xs text-neutral-500 whitespace-nowrap tabular-nums">
                {seasonLabel} · {filteredItems.length} عنصر
              </span>
            </div>
          )}

          {activeTab === 'comment_card' && (userLevel >= 5 || canBypassLevelLock) && (
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-0.5">
              {[
                { id: 'all', label: 'الكل' },
                { id: 'emoji', label: 'إيموجي' },
                { id: 'symbol', label: 'رموز' },
                { id: 'art', label: 'رسومات' },
                { id: 'fx', label: 'تأثيرات' },
              ].map((cf) => (
                <button
                  key={cf.id}
                  onClick={() => setCommentCardFilter(cf.id as CommentCardFilter)}
                  className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0 ${
                    commentCardFilter === cf.id
                      ? 'bg-white/15 text-white'
                      : 'text-neutral-400 hover:text-neutral-200'
                  }`}
                >
                  {cf.label}
                </button>
              ))}
            </div>
          )}

          {['seasonal', 'avatar', 'banner', 'frame', 'comment_card'].includes(activeTab) &&
            (userLevel >= 5 || canBypassLevelLock) && (
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-0.5">
                {[
                  { id: 'all', label: 'كل الفئات', cls: 'bg-white/15 text-white' },
                  { id: 'vip', label: 'VIP', icon: Crown, cls: 'bg-amber-500/20 text-amber-300 border border-amber-400/35' },
                  { id: 'paid', label: 'مدفوع', icon: CreditCard, cls: 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/35' },
                ].map((af) => {
                  const Icon = af.icon;
                  const active = accessFilter === af.id;
                  return (
                    <button
                      key={af.id}
                      type="button"
                      onClick={() => setAccessFilter(af.id as 'all' | 'vip' | 'paid')}
                      className={`min-h-[32px] px-2.5 rounded-lg text-[11px] font-bold flex items-center gap-1 transition cursor-pointer whitespace-nowrap shrink-0 ${
                        active
                          ? af.cls
                          : 'bg-white/[0.03] text-neutral-400 hover:text-neutral-200 border border-transparent'
                      }`}
                    >
                      {Icon && <Icon size={11} />}
                      <span>{af.label}</span>
                    </button>
                  );
                })}
              </div>
            )}

          {activeTab === 'inventory' && (
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-1">
              {INVENTORY_SUBS.map((sub) => (
                <button
                  key={sub.id}
                  onClick={() => setInventorySubTab(sub.id)}
                  className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0 ${
                    inventorySubTab === sub.id
                      ? 'bg-white/15 text-white'
                      : 'text-neutral-400 hover:text-neutral-200'
                  }`}
                >
                  {sub.label}
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Paid Offers, VIP Plans, ModPoints Prestige Shop & User Orders (Always accessible!) */}
        {activeTab === 'offers' ? (
          <PaidOffersTab
            user={user}
            userData={userData}
            onShowToast={(t, msg) => showToast(t === 'error' ? 'error' : 'success', msg)}
            onRequireSignIn={() => void signIn()}
            onNavigate={onNavigate}
          />
        ) : userLevel < 5 && !canBypassLevelLock && activeTab !== 'inventory' ? (
          <section className="rounded-2xl border border-white/[0.08] bg-[#101015] p-8 text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-400 flex items-center justify-center mx-auto">
              <Lock size={22} />
            </div>
            <div className="space-y-1.5 max-w-sm mx-auto">
              <h2 className="text-base font-bold text-white">المتجر يُفتح عند المستوى 5</h2>
              <p className="text-xs text-neutral-400 leading-relaxed">
                مستواك الحالي {userLevel}. استمر في المشاهدة والتفاعل للوصول إلى المستوى 5، أو افتح حقيبتك لتجهيز أي هدايا وصلتك مباشرة.
              </p>
            </div>
            <div className="max-w-xs mx-auto space-y-1.5">
              <div className="w-full h-2 bg-neutral-900 rounded-full overflow-hidden">
                <div
                  className="h-full bg-amber-400 rounded-full transition-all duration-500"
                  style={{ width: `${Math.min(100, (userLevel / 5) * 100)}%` }}
                />
              </div>
              <div className="flex justify-between text-[11px] font-mono tabular-nums text-neutral-500">
                <span>المستوى {userLevel}</span>
                <span>الهدف: 5</span>
              </div>
            </div>
            {hasAnyInventoryOrTrial && (
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => setActiveTab('inventory')}
                  className="min-h-[42px] px-5 rounded-xl bg-white text-black hover:bg-neutral-200 text-xs font-bold inline-flex items-center gap-2 transition cursor-pointer"
                >
                  <Gift size={15} />
                  <span>فتح حقيبتي واستخدام الهدايا ({purchasedItems.length})</span>
                </button>
              </div>
            )}
          </section>
        ) : (
          <>
            {/* Slim Daily Discounts Row (shown cleanly in Seasonal tab only when no active search) */}
            {activeTab === 'seasonal' && flashDeals.length > 0 && !searchQuery.trim() && (
              <section className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-white">تخفيضات اليوم</h2>
                  <span className="text-xs text-neutral-500">تتجدد يومياً</span>
                </div>
                <div
                  className={`grid gap-3 ${display.isCoverScreen ? 'grid-cols-1' : 'grid-cols-2 sm:grid-cols-4'}`}
                  style={
                    display.isBookPosture
                      ? { gap: 'var(--fold-hinge-gap, 20px)' }
                      : undefined
                  }
                >
                  {flashDeals.map(({ item, originalPrice, discountedPrice, discountPercent }) => {
                    const owned = isItemOwnedOrUnlocked(item);
                    const trialActive = isItemTrialActive(item);
                    const locked =
                      !owned &&
                      !trialActive &&
                      !canBypassLevelLock &&
                      Boolean(item.minLevel && userLevel < item.minLevel);
                    return (
                      <div
                        key={`deal_${item.id}`}
                        onClick={() => {
                          setPreviewItem(item);
                          setDetailItem(item);
                        }}
                        className="rounded-2xl bg-[#101015] border border-amber-500/20 hover:border-amber-400/50 p-3 flex flex-col justify-between gap-2.5 cursor-pointer transition hover:-translate-y-0.5"
                      >
                        <div className="flex items-center justify-between text-xs font-bold">
                          <span className="text-rose-400 font-mono tabular-nums">
                            -{discountPercent}%
                          </span>
                          <span className="text-neutral-500 truncate max-w-[65%]">
                            {CATEGORY_LABELS[item.type]}
                          </span>
                        </div>
                        <div className="flex items-center gap-2.5 min-w-0">
                          {item.img ? (
                            item.type === 'banner' ? (
                              <img
                                src={item.img}
                                alt={item.name}
                                className="w-16 h-10 rounded-lg object-cover object-center shrink-0 bg-neutral-950 border border-white/10"
                                referrerPolicy="no-referrer"
                              />
                            ) : (
                              <img
                                src={item.img}
                                alt={item.name}
                                className="w-11 h-11 rounded-xl object-cover object-[center_18%] shrink-0 bg-neutral-900 border border-white/10"
                                referrerPolicy="no-referrer"
                              />
                            )
                          ) : (
                            <div className="w-11 h-11 rounded-xl bg-white/[0.04] flex items-center justify-center shrink-0">
                              <Zap size={16} className="text-amber-400" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <h3 className="text-xs font-bold text-white truncate">{item.name}</h3>
                            <p className={`text-[11px] truncate ${GRADE_META[item.valuationGrade].textClass}`}>
                              {GRADE_META[item.valuationGrade].labelAr}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center justify-between pt-2 border-t border-white/[0.06]">
                          <span className="text-neutral-500 line-through font-mono tabular-nums text-[11px]">
                            {originalPrice.toLocaleString()}
                          </span>
                          {owned ? (
                            <span className="text-xs font-bold text-emerald-400">مملوك</span>
                          ) : trialActive ? (
                            <span className="text-xs font-bold text-sky-400">تجربة نشطة</span>
                          ) : (
                            <button
                              disabled={coins < discountedPrice || locked || purchasing !== null}
                              onClick={(e) => {
                                e.stopPropagation();
                                handlePurchase(item);
                              }}
                              className={`min-h-[32px] px-3 py-1 rounded-lg text-xs font-bold font-mono tabular-nums flex items-center gap-1 transition whitespace-nowrap ${
                                coins >= discountedPrice && !locked
                                  ? 'bg-amber-400 text-black hover:bg-amber-300 cursor-pointer'
                                  : 'bg-neutral-800 text-neutral-500 cursor-not-allowed'
                              }`}
                            >
                              {locked ? (
                                <>
                                  <Lock size={11} />
                                  <span>LV {item.minLevel}</span>
                                </>
                              ) : (
                                <>
                                  <Coins size={12} />
                                  <span>{discountedPrice.toLocaleString()}</span>
                                </>
                              )}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Featured Current-Season Highlights Row */}
            {activeTab === 'seasonal' &&
              featuredSeasonal.length > 0 &&
              !searchQuery.trim() && (
                <section className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <h2 className="text-sm font-bold text-white">أبرز نجوم {seasonLabel}</h2>
                      <p className="text-xs text-neutral-500">
                        أكثر شخصيات وأعمال الموسم الحالي طلباً وتميزاً
                      </p>
                    </div>
                  </div>
                  <div
                    className={`grid gap-3 ${display.isCoverScreen ? 'grid-cols-1' : 'grid-cols-2 sm:grid-cols-4'}`}
                    style={
                      display.isBookPosture
                        ? { gap: 'var(--fold-hinge-gap, 20px)' }
                        : undefined
                    }
                  >
                    {featuredSeasonal.map((item) => {
                      const owned = isItemOwnedOrUnlocked(item);
                      const trialActive = isItemTrialActive(item);
                      const levelLock =
                        !owned &&
                        !trialActive &&
                        !canBypassLevelLock &&
                        Boolean(item.minLevel && userLevel < item.minLevel);
                      return (
                        <div
                          key={`legend_${item.id}`}
                          onClick={() => {
                            setPreviewItem(item);
                            setDetailItem(item);
                          }}
                          className="relative rounded-2xl bg-[#101015] border border-white/[0.09] hover:border-amber-400/50 overflow-hidden aspect-[4/3] cursor-pointer group transition hover:-translate-y-0.5"
                        >
                          {item.img && (
                            <img
                              src={item.img}
                              alt={item.name}
                              loading="lazy"
                              className="w-full h-full object-cover object-[center_18%] transition-transform duration-300 group-hover:scale-[1.04]"
                              referrerPolicy="no-referrer"
                            />
                          )}
                          {item.minLevel && (
                            <span
                              className={`absolute top-2 right-2 z-20 px-2 py-0.5 rounded-lg text-[10px] font-mono font-bold tabular-nums backdrop-blur-md border flex items-center gap-1 ${
                                levelLock
                                  ? 'bg-black/80 border-rose-500/35 text-rose-300'
                                  : 'bg-black/75 border-white/15 text-neutral-200'
                              }`}
                            >
                              {levelLock && <Lock size={9} />}
                              <span>LV {item.minLevel}</span>
                            </span>
                          )}
                          <div className="absolute inset-x-0 bottom-0 z-20 pt-9 pb-2 px-2.5 bg-gradient-to-t from-black/95 via-black/70 to-transparent flex items-end justify-between gap-2">
                            <h3 className="text-xs font-bold text-white truncate min-w-0 drop-shadow">
                              {item.name}
                            </h3>
                            {owned ? (
                              <span className="text-[11px] font-bold text-emerald-400 shrink-0">
                                مملوك
                              </span>
                            ) : trialActive ? (
                              <span className="text-[11px] font-bold text-sky-400 shrink-0">
                                تجربة 24س
                              </span>
                            ) : item.realPriceLabel ? (
                              <span className="text-[11px] font-mono font-bold text-emerald-300 flex items-center gap-1 shrink-0">
                                <CreditCard size={11} />
                                {item.realPriceLabel}
                              </span>
                            ) : (
                              <span className="text-[11px] font-mono tabular-nums font-bold text-amber-400 flex items-center gap-1 shrink-0">
                                <Coins size={11} />
                                {item.price.toLocaleString()}
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

            {/* Booster Active Balance Strip */}
            {activeTab === 'booster' && (
              <section className="rounded-2xl bg-[#101015] border border-white/[0.08] px-4 py-3 flex items-center justify-between flex-wrap gap-3">
                <span className="text-xs text-neutral-300 font-semibold">
                  رصيدك من العناصر النشطة
                </span>
                <div className="flex items-center gap-4 text-xs font-mono tabular-nums text-neutral-300">
                  <span className="flex items-center gap-1.5">
                    <Shield size={13} className="text-sky-400" />
                    دروع الستريك: <strong className="text-white">{userData?.streakShieldCount || 0}</strong>
                  </span>
                  <span className="text-neutral-700" aria-hidden="true">
                    ·
                  </span>
                  <span>
                    تلميحات: <strong className="text-white">{userData?.antiCheatHintCount || 0}</strong>
                  </span>
                </div>
              </section>
            )}

            {/* Main Item Grid */}
            {activeTab === 'seasonal' && loadingSeasonal && filteredItems.length === 0 ? (
              <div className="py-16 text-center rounded-2xl border border-white/[0.06] bg-[#101015] space-y-2.5">
                <RefreshCw size={20} className="animate-spin text-neutral-400 mx-auto" />
                <p className="text-xs text-neutral-400">جاري تحميل عناصر الموسم...</p>
              </div>
            ) : filteredItems.length === 0 ? (
              <div className="py-14 px-4 text-center rounded-2xl border border-white/[0.06] bg-[#101015] space-y-3">
                <p className="text-sm font-bold text-neutral-300">
                  {activeTab === 'seasonal' && seasonalError
                    ? 'تعذر جلب عروض الموسم حالياً'
                    : 'لا توجد عناصر مطابقة'}
                </p>
                <p className="text-xs text-neutral-500">
                  {activeTab === 'inventory'
                    ? 'حقيبتك فارغة في هذا القسم حالياً.'
                    : activeTab === 'seasonal' && seasonalError
                      ? 'تأكد من اتصالك بالإنترنت واضغط على إعادة المحاولة.'
                      : 'جرّب تغيير كلمة البحث أو استعراض قسم آخر.'}
                </p>
                {activeTab === 'seasonal' && seasonalError && (
                  <button
                    onClick={handleRefreshStore}
                    disabled={refreshingStore}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-black text-xs font-bold transition cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw size={14} className={refreshingStore ? 'animate-spin' : ''} />
                    <span>إعادة المحاولة</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-5">
                {activeTab !== 'inventory' && activeTab !== 'booster' && (
                  <div className="flex items-center justify-between text-xs text-neutral-500">
                    <span>
                      {activeTab === 'seasonal'
                        ? `إصدارات ${seasonLabel}`
                        : `قسم ${TABS.find((t) => t.id === activeTab)?.label || ''}`}
                    </span>
                    <span className="tabular-nums font-mono">
                      عرض {visibleItems.length} من {filteredItems.length}
                    </span>
                  </div>
                )}

                <section
                  className={`grid gap-3 sm:gap-3.5 ${
                    display.isCoverScreen
                      ? 'grid-cols-1'
                      : activeTab === 'banner' ||
                          activeTab === 'comment_card' ||
                          (activeTab === 'seasonal' && seasonalSubFilter === 'banner') ||
                          (activeTab === 'inventory' &&
                            (inventorySubTab === 'banner' || inventorySubTab === 'comment_card'))
                        ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
                        : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5'
                  }`}
                  style={
                    display.isBookPosture
                      ? { gap: 'var(--fold-hinge-gap, 20px)' }
                      : undefined
                  }
                >
                  {visibleItems.map((item) => {
                    const owned = isItemOwnedOrUnlocked(item);
                    const trialActive = isItemTrialActive(item);
                    const canEquip = owned || trialActive;
                    const equipped = isItemEquipped(item);
                    const levelLock =
                      !canEquip &&
                      !canBypassLevelLock &&
                      Boolean(item.minLevel && userLevel < item.minLevel);
                    const vipLocked = Boolean(item.vipOnly && !isVip && !isStaffGiftPrivileged && !canEquip);
                    const { price: effectivePrice } = getEffectivePrice(item);
                    const isWideItem = item.type === 'banner' || item.type === 'comment_card';
                    const spanWideInMixedGrid =
                      !display.isCoverScreen &&
                      activeTab === 'seasonal' &&
                      seasonalSubFilter !== 'banner' &&
                      isWideItem;

                    return (
                      <article
                        key={item.id}
                        onClick={() => {
                          setPreviewItem(item);
                          setDetailItem(item);
                        }}
                        className={`relative rounded-2xl bg-[#101015] border transition duration-200 overflow-hidden cursor-pointer group hover:-translate-y-0.5 ${
                          spanWideInMixedGrid ? 'col-span-2' : ''
                        } ${
                          equipped
                            ? 'border-emerald-500/55 ring-1 ring-emerald-500/20'
                            : 'border-white/[0.08] hover:border-white/25'
                        }`}
                      >
                        {renderItemVisual(item)}

                        {/* Top-right corner: Required Level / Custom / VIP badge */}
                        {item.minLevel ? (
                          <span
                            className={`absolute top-2.5 right-2.5 z-20 px-2 py-0.5 rounded-lg text-[10px] font-mono font-bold tabular-nums backdrop-blur-md border flex items-center gap-1 ${
                              levelLock
                                ? 'bg-black/80 border-rose-500/40 text-rose-300'
                                : 'bg-black/75 border-white/15 text-neutral-200'
                            }`}
                          >
                            {levelLock && <Lock size={9} />}
                            <span>LV {item.minLevel}</span>
                          </span>
                        ) : item.isCustom ? (
                          <span className="absolute top-2.5 right-2.5 z-20 px-2 py-0.5 rounded-lg text-[10px] font-bold backdrop-blur-md border bg-amber-500/20 border-amber-400/40 text-amber-300">
                            خاص
                          </span>
                        ) : null}

                        {/* Top-left corner: Quick Preview + Equipped / Trial status */}
                        <div className="absolute top-2.5 left-2.5 z-20 flex items-center gap-1.5">
                          {equipped ? (
                            <span className="px-2 py-0.5 rounded-lg bg-black/80 border border-emerald-500/35 text-emerald-400 text-[10px] font-bold flex items-center gap-1 backdrop-blur-md">
                              <Check size={10} />
                              <span>مجهّز</span>
                            </span>
                          ) : trialActive ? (
                            <span className="px-2 py-0.5 rounded-lg bg-black/80 border border-sky-400/35 text-sky-300 text-[10px] font-bold flex items-center gap-1 backdrop-blur-md">
                              <Clock size={10} />
                              <span>تجربة 24س</span>
                            </span>
                          ) : item.realPriceLabel ? (
                            <span className="px-2 py-0.5 rounded-lg bg-black/80 border border-emerald-400/45 text-emerald-300 text-[10px] font-bold flex items-center gap-1 backdrop-blur-md">
                              <CreditCard size={10} />
                              <span>مدفوع</span>
                            </span>
                          ) : vipLocked ? (
                            <span className="px-2 py-0.5 rounded-lg bg-black/80 border border-amber-400/40 text-amber-300 text-[10px] font-bold flex items-center gap-1 backdrop-blur-md">
                              <Crown size={10} />
                              <span>VIP</span>
                            </span>
                          ) : null}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setPreviewItem(item);
                              previewSectionRef.current?.scrollIntoView({
                                behavior: 'smooth',
                                block: 'nearest',
                              });
                            }}
                            aria-label={`معاينة ${item.name}`}
                            title="معاينة على حسابك"
                            className="w-8 h-8 rounded-full bg-black/70 hover:bg-black text-white/85 hover:text-amber-300 border border-white/15 flex items-center justify-center backdrop-blur-md transition cursor-pointer opacity-90 sm:opacity-0 sm:group-hover:opacity-100"
                          >
                            <Eye size={13} />
                          </button>
                        </div>

                        {/* Bottom gradient overlay: Name only on right + Unified Price/Action button on left */}
                        <div className="absolute inset-x-0 bottom-0 z-20 pt-10 pb-2.5 px-2.5 bg-gradient-to-t from-black/95 via-black/75 to-transparent flex items-end justify-between gap-2">
                          <h3
                            className={`text-xs sm:text-[13px] font-bold truncate min-w-0 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)] ${
                              item.color && !item.img ? item.color : 'text-white'
                            }`}
                          >
                            {item.name}
                          </h3>

                          {canEquip ? (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                handleEquipToggle(item, equipped);
                              }}
                              className={`min-h-[30px] px-2.5 rounded-xl text-[11px] font-bold transition cursor-pointer whitespace-nowrap shrink-0 ${
                                equipped
                                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/35 hover:bg-emerald-500/30 backdrop-blur-md'
                                  : 'bg-white text-black hover:bg-neutral-200 shadow-md'
                              }`}
                            >
                              {equipped ? 'إلغاء' : 'تجهيز'}
                            </button>
                          ) : item.type === 'title' || item.type === 'badge' ? (
                            <span className="min-h-[30px] px-2.5 rounded-xl text-[11px] font-bold bg-black/75 border border-white/10 text-neutral-300 backdrop-blur-md flex items-center gap-1 whitespace-nowrap shrink-0">
                              <Lock size={11} className="shrink-0 text-amber-400" />
                              <span>بالاكتساب</span>
                            </span>
                          ) : item.realPriceLabel ? (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setDirectOrderItem(item);
                              }}
                              className="min-h-[30px] px-2.5 rounded-xl text-[11px] font-black font-mono transition whitespace-nowrap shrink-0 flex items-center justify-center gap-1 shadow-md bg-emerald-400 text-black hover:bg-emerald-300 cursor-pointer"
                            >
                              <CreditCard size={11} className="shrink-0" />
                              <span>{item.realPriceLabel}</span>
                            </button>
                          ) : vipLocked ? (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setPreviewItem(item);
                                setDetailItem(item);
                              }}
                              className="min-h-[30px] px-2.5 rounded-xl text-[11px] font-bold font-mono tabular-nums transition whitespace-nowrap shrink-0 flex items-center justify-center gap-1 shadow-md bg-amber-500/20 border border-amber-400/45 text-amber-300 hover:bg-amber-500/30 backdrop-blur-md cursor-pointer"
                            >
                              <Crown size={11} className="shrink-0" />
                              <span>{effectivePrice.toLocaleString()}</span>
                            </button>
                          ) : (
                            <button
                              disabled={coins < effectivePrice || levelLock || purchasing !== null}
                              onClick={(e) => {
                                e.stopPropagation();
                                handlePurchase(item);
                              }}
                              className={`min-h-[30px] px-2.5 rounded-xl text-[11px] font-bold font-mono tabular-nums transition whitespace-nowrap shrink-0 flex items-center justify-center gap-1 shadow-md ${
                                coins >= effectivePrice && !levelLock
                                  ? 'bg-amber-400 text-black hover:bg-amber-300 cursor-pointer'
                                  : 'bg-black/75 border border-white/10 text-neutral-400 backdrop-blur-md cursor-not-allowed'
                              }`}
                            >
                              {purchasing === item.id ? (
                                <RefreshCw size={11} className="animate-spin" />
                              ) : (
                                <>
                                  <Coins size={11} className="shrink-0" />
                                  <span>{effectivePrice.toLocaleString()}</span>
                                </>
                              )}
                            </button>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </section>

                {filteredItems.length > displayLimit && (
                  <div className="flex justify-center pt-2">
                    <button
                      onClick={() => setDisplayLimit((prev) => prev + 40)}
                      className="min-h-[44px] px-6 rounded-xl bg-[#101015] hover:bg-white/[0.06] border border-white/10 text-xs font-bold text-neutral-200 transition cursor-pointer tabular-nums"
                    >
                      عرض المزيد (+{Math.min(40, filteredItems.length - displayLimit)})
                    </button>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </main>

      {/* Quick Item Details Sheet / Modal (Preview, Description, Buy/Equip, Gift) */}
      <ViewportPortal>
        {detailItem && (
          <div
            onClick={() => setDetailItem(null)}
            className="fixed inset-0 z-[115] bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
            style={{
              height: 'var(--vv-height, 100dvh)',
              paddingTop: 'calc(var(--safe-top, 0px) + 1rem)',
              paddingBottom: 'var(--safe-bottom, 0px)',
            }}
            dir="rtl"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-[#101015] border border-white/10 rounded-t-3xl sm:rounded-3xl max-w-md w-full overflow-hidden shadow-2xl"
              style={{
                maxHeight: 'calc(var(--vv-height, 100dvh) - var(--safe-top, 0px) - var(--safe-bottom, 0px) - 1rem)',
              }}
            >
              <div className="relative">
                {renderItemVisual(detailItem, true)}
                <button
                  onClick={() => setDetailItem(null)}
                  className="absolute top-3 left-3 w-9 h-9 rounded-full bg-black/75 text-neutral-300 hover:text-white flex items-center justify-center cursor-pointer border border-white/10"
                  aria-label="إغلاق"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="p-5 space-y-4 overflow-y-auto">
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-3">
                    <h3 className="text-base font-bold text-white">{detailItem.name}</h3>
                    {!isItemOwnedOrUnlocked(detailItem) &&
                      detailItem.type !== 'title' &&
                      detailItem.type !== 'badge' && (
                      <div className="flex items-center gap-1 text-amber-400 font-mono tabular-nums font-bold text-sm shrink-0">
                        <Coins size={14} />
                        <span>{getEffectivePrice(detailItem).price.toLocaleString()}</span>
                        {getEffectivePrice(detailItem).originalPrice && (
                          <span className="text-neutral-500 line-through text-xs">
                            {getEffectivePrice(detailItem).originalPrice?.toLocaleString()}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                  <p className="text-xs text-neutral-400">
                    <span>{CATEGORY_LABELS[detailItem.type]}</span>
                    {detailItem.animeOrigin ? (
                      <>
                        <span aria-hidden="true"> · </span>
                        <span>{detailItem.animeOrigin}</span>
                      </>
                    ) : null}
                    <span aria-hidden="true"> · </span>
                    <span className={GRADE_META[detailItem.valuationGrade].textClass}>
                      {GRADE_META[detailItem.valuationGrade].labelAr}
                    </span>
                  </p>
                </div>

                {/* Valuation Metrics Strip */}
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-xl bg-white/[0.03] border border-white/[0.06] py-2 px-2">
                    <div className="text-[11px] text-neutral-500">الشعبية</div>
                    <div className="text-xs font-mono tabular-nums font-bold text-white mt-0.5">
                      {detailItem.popularityIndex}%
                    </div>
                  </div>
                  <div className="rounded-xl bg-white/[0.03] border border-white/[0.06] py-2 px-2">
                    <div className="text-[11px] text-neutral-500">المستوى</div>
                    <div className="text-xs font-mono tabular-nums font-bold text-white mt-0.5">
                      {detailItem.minLevel || 1}
                    </div>
                  </div>
                  <div className="rounded-xl bg-white/[0.03] border border-white/[0.06] py-2 px-2">
                    <div className="text-[11px] text-neutral-500">التصنيف</div>
                    <div className={`text-xs font-bold mt-0.5 ${GRADE_META[detailItem.valuationGrade].textClass}`}>
                      {detailItem.valuationGrade}
                    </div>
                  </div>
                </div>

                {detailItem.desc && (
                  <p className="text-xs sm:text-sm text-neutral-300 leading-relaxed">
                    {detailItem.desc}
                  </p>
                )}

                <div className="space-y-2.5 pt-1">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    {canEquipItem(detailItem) ? (
                      <button
                        onClick={() => handleEquipToggle(detailItem, isItemEquipped(detailItem))}
                        className={`flex-1 min-h-[44px] rounded-xl text-sm font-bold transition cursor-pointer ${
                          isItemEquipped(detailItem)
                            ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/25'
                            : 'bg-white text-black hover:bg-neutral-200'
                        }`}
                      >
                        {isItemEquipped(detailItem) ? 'إلغاء التجهيز' : 'تجهيز الآن'}
                      </button>
                    ) : detailItem.type === 'title' || detailItem.type === 'badge' ? (
                      <div className="flex-1 min-h-[44px] px-3.5 py-2 rounded-xl bg-amber-500/10 border border-amber-500/25 text-amber-200 text-xs font-bold flex items-center gap-2 leading-snug">
                        <Lock size={14} className="shrink-0 text-amber-400" />
                        <span>
                          {detailItem.type === 'badge'
                            ? `تُكتسب: ${getBadgeRequirementDesc(detailItem.id)}`
                            : `يُكتسب بالوصول إلى المستوى ${detailItem.minLevel || 1}`}
                        </span>
                      </div>
                    ) : detailItem.realPriceLabel ? (
                      <button
                        onClick={() => {
                          const target = detailItem;
                          setDetailItem(null);
                          setDirectOrderItem(target);
                        }}
                        className="flex-1 min-h-[44px] rounded-xl text-sm font-black transition flex items-center justify-center gap-2 bg-emerald-400 text-black hover:bg-emerald-300 cursor-pointer"
                      >
                        <CreditCard size={15} />
                        <span>طلب العنصر ({detailItem.realPriceLabel})</span>
                      </button>
                    ) : detailItem.vipOnly && !isVip && !isStaffGiftPrivileged ? (
                      <button
                        onClick={() => {
                          setDetailItem(null);
                          setActiveTab('offers');
                        }}
                        className="flex-1 min-h-[44px] rounded-xl text-xs sm:text-sm font-black transition flex items-center justify-center gap-2 bg-gradient-to-l from-amber-400 to-amber-500 text-black hover:from-amber-300 hover:to-amber-400 cursor-pointer"
                      >
                        <Crown size={15} />
                        <span>VIP · {getEffectivePrice(detailItem).price.toLocaleString()} — اشترك لفتحه</span>
                      </button>
                    ) : (
                      <button
                        disabled={
                          coins < getEffectivePrice(detailItem).price ||
                          Boolean(detailItem.minLevel && userLevel < detailItem.minLevel && !canBypassLevelLock) ||
                          purchasing !== null
                        }
                        onClick={() => handlePurchase(detailItem)}
                        className={`flex-1 min-h-[44px] rounded-xl text-sm font-bold font-mono tabular-nums transition flex items-center justify-center gap-2 ${
                          coins >= getEffectivePrice(detailItem).price &&
                          !(detailItem.minLevel && userLevel < detailItem.minLevel && !canBypassLevelLock)
                            ? 'bg-amber-400 text-black hover:bg-amber-300 cursor-pointer'
                            : 'bg-white/[0.06] text-neutral-500 cursor-not-allowed'
                        }`}
                      >
                        {purchasing === detailItem.id ? (
                          <RefreshCw size={15} className="animate-spin" />
                        ) : detailItem.minLevel && userLevel < detailItem.minLevel && !canBypassLevelLock ? (
                          <>
                            <Lock size={14} />
                            <span>LV {detailItem.minLevel}</span>
                          </>
                        ) : (
                          <>
                            <Coins size={15} />
                            <span>{getEffectivePrice(detailItem).price.toLocaleString()}</span>
                          </>
                        )}
                      </button>
                    )}

                    {detailItem.type !== 'booster' && (
                      <button
                        onClick={() => {
                          setPreviewItem(detailItem);
                          setDetailItem(null);
                          previewSectionRef.current?.scrollIntoView({
                            behavior: 'smooth',
                            block: 'nearest',
                          });
                        }}
                        title="معاينة على حسابك"
                        aria-label="معاينة على حسابك"
                        className="min-h-[44px] px-3.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-neutral-200 border border-white/10 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer shrink-0"
                      >
                        <Eye size={15} />
                        <span>معاينة</span>
                      </button>
                    )}

                    {detailItem.type !== 'booster' &&
                      (!detailItem.realPriceLabel || isItemOwnedOrUnlocked(detailItem) || isStaffGiftPrivileged) &&
                      ((detailItem.type !== 'title' && detailItem.type !== 'badge') ||
                        isStaffGiftPrivileged) && (
                        <button
                          onClick={() => {
                            const target = detailItem;
                            setDetailItem(null);
                            openGiftModal(target);
                          }}
                          className="min-h-[44px] px-4 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-neutral-200 border border-white/10 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer shrink-0"
                        >
                          {isItemOwnedOrUnlocked(detailItem) && !isStaffGiftPrivileged ? (
                            <ArrowLeftRight size={15} />
                          ) : (
                            <Gift size={15} />
                          )}
                          <span>
                            {isItemOwnedOrUnlocked(detailItem) && !isStaffGiftPrivileged
                              ? 'نقل / إهداء'
                              : 'إهداء'}
                          </span>
                        </button>
                      )}
                  </div>

                  {/* Optional 24h Rewarded-Ad Cosmetic Trial */}
                  {!canEquipItem(detailItem) &&
                    enableAdCosmeticTrials &&
                    isAdTrialEligibleItem(detailItem) && (
                      <button
                        type="button"
                        disabled={activatingTrial}
                        onClick={() => {
                          if (isVip) {
                            activateTrialForItem(detailItem);
                          } else {
                            setAdTrialTarget(detailItem);
                            setIsTrialAdOpen(true);
                          }
                        }}
                        className="w-full min-h-[42px] rounded-xl bg-sky-500/10 hover:bg-sky-500/20 border border-sky-400/30 text-sky-300 text-xs font-bold flex items-center justify-center gap-2 transition cursor-pointer"
                      >
                        {isVip ? <Crown size={14} className="text-amber-300" /> : <Play size={14} />}
                        <span>
                          {isVip
                            ? 'تفعيل تجربة VIP الفورية (24 ساعة مجاناً)'
                            : 'جرّب هذا المظهر 24 ساعة مجاناً (بمشاهدة إعلان)'}
                        </span>
                      </button>
                    )}
                </div>
              </div>
            </div>
          </div>
        )}
      </ViewportPortal>

      {/* GIFTING & TRADING MODAL */}
      <ViewportPortal>
        {giftModalItem && (
          <div
            onClick={() => {
              setGiftModalItem(null);
              setSelectedRecipient(null);
              setGiftSearchResults([]);
            }}
            className="fixed inset-0 z-[120] bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
            style={{
              height: 'var(--vv-height, 100dvh)',
              paddingTop: 'calc(var(--safe-top, 0px) + 1rem)',
              paddingBottom: 'calc(var(--safe-bottom, 0px) + 1rem)',
            }}
            dir="rtl"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-[#101015] border border-white/10 rounded-3xl max-w-md w-full p-5 space-y-4 shadow-2xl overflow-y-auto"
              style={{
                maxHeight: 'calc(var(--vv-height, 100dvh) - var(--safe-top, 0px) - var(--safe-bottom, 0px) - 2rem)',
              }}
            >
              <div className="flex items-center justify-between border-b border-white/[0.06] pb-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-white/[0.06] text-amber-400 flex items-center justify-center">
                    <Gift size={18} />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-white">إهداء أو نقل عنصر</h3>
                    <p className="text-xs text-neutral-400">{giftModalItem.name}</p>
                  </div>
                </div>
                <button
                  onClick={() => {
                    setGiftModalItem(null);
                    setSelectedRecipient(null);
                    setGiftSearchResults([]);
                  }}
                  className="w-8 h-8 rounded-xl bg-white/[0.06] text-neutral-400 hover:text-white flex items-center justify-center cursor-pointer"
                  aria-label="إغلاق"
                >
                  <X size={16} />
                </button>
              </div>

              {/* Mode Selector (Staff Free Grant / Transfer Owned Bag Item / Coin Purchase Gift) */}
              {(isStaffGiftPrivileged ||
                (purchasedItems.includes(giftModalItem.id) &&
                  giftModalItem.type !== 'title' &&
                  giftModalItem.type !== 'badge')) && (
                <div className="flex flex-wrap gap-1.5">
                  {isStaffGiftPrivileged && (
                    <button
                      type="button"
                      onClick={() => setGiftMode('admin_free')}
                      className={`flex-1 min-h-[36px] px-2.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                        giftMode === 'admin_free'
                          ? 'bg-amber-400 text-black border-amber-300'
                          : 'bg-black/40 text-neutral-300 border-white/10 hover:border-white/25'
                      }`}
                    >
                      منح إداري مجاني
                    </button>
                  )}
                  {purchasedItems.includes(giftModalItem.id) &&
                    giftModalItem.type !== 'title' &&
                    giftModalItem.type !== 'badge' && (
                      <button
                        type="button"
                        onClick={() => setGiftMode('transfer_owned')}
                        className={`flex-1 min-h-[36px] px-2.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                          giftMode === 'transfer_owned'
                            ? 'bg-emerald-400 text-black border-emerald-300'
                            : 'bg-black/40 text-neutral-300 border-white/10 hover:border-white/25'
                        }`}
                      >
                        نقل من حقيبتي (مجاني)
                      </button>
                    )}
                  {giftModalItem.type !== 'title' && giftModalItem.type !== 'badge' && (
                    <button
                      type="button"
                      onClick={() => setGiftMode('buy_gift')}
                      className={`flex-1 min-h-[36px] px-2.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                        giftMode === 'buy_gift'
                          ? 'bg-white text-black border-white'
                          : 'bg-black/40 text-neutral-300 border-white/10 hover:border-white/25'
                      }`}
                    >
                      شراء وإهداء بالكوينز
                    </button>
                  )}
                </div>
              )}

              <div className="p-3 rounded-xl bg-black/40 border border-white/[0.06] flex items-center justify-between">
                <span className="text-xs font-semibold text-neutral-300">
                  {CATEGORY_LABELS[giftModalItem.type]}
                  {giftModalItem.minLevel ? ` · LV ${giftModalItem.minLevel}` : ''}
                </span>
                <span className="text-xs font-mono tabular-nums font-bold text-amber-400 flex items-center gap-1">
                  {giftMode === 'admin_free' || giftMode === 'transfer_owned' ? (
                    <span className="text-emerald-400">0 كوينز (مجاني)</span>
                  ) : (
                    <>
                      <Coins size={12} />
                      <span>{getEffectivePrice(giftModalItem).price.toLocaleString()}</span>
                    </>
                  )}
                </span>
              </div>

              {giftMode === 'buy_gift' &&
                !canBypassLevelLock &&
                giftModalItem.minLevel &&
                userLevel < giftModalItem.minLevel && (
                  <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-[11px] text-rose-200 leading-relaxed">
                    شراء هذا العنصر كهدية يتطلب وصول المُرسل إلى المستوى {giftModalItem.minLevel} (أو نقله من حقيبتك إذا كنت تملكه).
                  </div>
                )}

              <div className="space-y-2">
                <label className="text-xs font-semibold text-neutral-300 block">
                  ابحث باسم المستخدم أو الاسم:
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={giftSearchInput}
                    onChange={(e) => setGiftSearchInput(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleSearchRecipient()}
                    placeholder="@username"
                    className="flex-1 min-h-[42px] bg-black/50 border border-white/10 rounded-xl px-3 text-xs text-white outline-none focus:border-white/30"
                  />
                  <button
                    onClick={handleSearchRecipient}
                    disabled={searchingRecipient}
                    className="min-h-[42px] px-4 rounded-xl bg-white text-black hover:bg-neutral-200 text-xs font-bold cursor-pointer transition shrink-0"
                  >
                    {searchingRecipient ? (
                      <RefreshCw size={14} className="animate-spin" />
                    ) : (
                      'بحث'
                    )}
                  </button>
                </div>
              </div>

              {giftSearchResults.length > 0 && (
                <div className="max-h-40 overflow-y-auto space-y-1.5">
                  {giftSearchResults.map((u) => {
                    const isSelected = selectedRecipient?.id === u.id;
                    return (
                      <div
                        key={u.id}
                        onClick={() => setSelectedRecipient(u)}
                        className={`p-2.5 rounded-xl border flex items-center justify-between cursor-pointer transition ${
                          isSelected
                            ? 'bg-white/[0.08] border-white/30 text-white'
                            : 'bg-black/40 border-white/[0.06] text-neutral-300 hover:border-white/15'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <img
                            src={
                              u.photoURL ||
                              'https://api.dicebear.com/7.x/avataaars/svg?seed=User'
                            }
                            alt={u.displayName || 'عضو'}
                            className="w-8 h-8 rounded-full object-cover shrink-0"
                            referrerPolicy="no-referrer"
                          />
                          <div className="min-w-0">
                            <div className="text-xs font-bold truncate">
                              {u.displayName || 'عضو'}
                            </div>
                            <div className="text-[11px] text-neutral-500 font-mono truncate">
                              @{u.username || 'user'} · LV {u.level || 1}
                            </div>
                          </div>
                        </div>
                        {isSelected && <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />}
                      </div>
                    );
                  })}
                </div>
              )}

              {selectedRecipient && (
                <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-[11px] text-emerald-200 leading-relaxed">
                  مستوى المستلم: <strong>LV {selectedRecipient.level || 1}</strong> — سيعمل العنصر لديه بشكل طبيعي وفوري بغض النظر عن مستواه.
                </div>
              )}

              <button
                disabled={
                  !selectedRecipient ||
                  sendingGift ||
                  (giftMode === 'buy_gift' &&
                    (coins < getEffectivePrice(giftModalItem).price ||
                      Boolean(
                        !canBypassLevelLock &&
                          giftModalItem.minLevel &&
                          userLevel < giftModalItem.minLevel
                      )))
                }
                onClick={handleSendGift}
                className={`w-full min-h-[44px] rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition ${
                  selectedRecipient &&
                  (giftMode !== 'buy_gift' ||
                    (coins >= getEffectivePrice(giftModalItem).price &&
                      !(!canBypassLevelLock && giftModalItem.minLevel && userLevel < giftModalItem.minLevel)))
                    ? 'bg-amber-400 text-black hover:bg-amber-300 cursor-pointer'
                    : 'bg-white/[0.05] text-neutral-500 cursor-not-allowed'
                }`}
              >
                {sendingGift ? (
                  <RefreshCw size={14} className="animate-spin" />
                ) : (
                  <>
                    <Send size={13} />
                    <span>
                      {giftMode === 'admin_free'
                        ? 'منح العنصر مجاناً للعضو'
                        : giftMode === 'transfer_owned'
                          ? 'نقل العنصر من حقيبتي (مجاني)'
                          : `إرسال الهدية (${getEffectivePrice(giftModalItem).price.toLocaleString()})`}
                    </span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}
      </ViewportPortal>

      <RewardedVideoAdModal
        isOpen={isTrialAdOpen && Boolean(adTrialTarget)}
        onClose={() => {
          setIsTrialAdOpen(false);
          setAdTrialTarget(null);
        }}
        onRewardEarned={async () => {
          if (adTrialTarget) {
            await activateTrialForItem(adTrialTarget);
          }
        }}
        monetization={monetizationConfig}
        watchedToday={0}
        streakStep={5}
        streakBonusCoins={0}
        rewardHeadline="تم فتح التجربة المجانية 24 ساعة!"
        rewardBadgeLabel={adTrialTarget ? `تجربة "${adTrialTarget.name}" لمدة 24 ساعة` : 'تجربة 24 ساعة'}
        closeButtonLabel="العودة إلى المتجر"
      />

      <ImageLightboxModal
        src={lightboxSrc?.src || null}
        caption={lightboxSrc?.caption}
        onClose={() => setLightboxSrc(null)}
      />

      <DirectItemOrderModal
        item={directOrderItem}
        user={user}
        userData={userData}
        onClose={() => setDirectOrderItem(null)}
        onShowToast={(t, msg) => showToast(t, msg)}
        onRequireSignIn={() => void signIn()}
        onNavigate={onNavigate}
      />
    </div>
    </PullToRefresh>
  );
}

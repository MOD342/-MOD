import React, { useMemo, useState } from 'react';
import {
  ChevronRight,
  Paintbrush,
  Image as ImageIcon,
  ShieldCheck,
  Trophy,
  Award,
  MessageSquare,
  CheckCircle2,
  ShoppingBag,
  Flame,
  Lock,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { db } from '../firebase';
import { doc, updateDoc } from 'firebase/firestore';
import {
  cleanTitleName,
  getAvatarShapeClass,
  getAvatarSizeClass,
  getBadgeRequirementDesc,
  isBadgeUnlocked,
  isTitleUnlocked,
} from '../data/storeItems';
import {
  getAllKnownStoreItems,
  hasActiveAdTrial,
  useStoreCatalog,
} from '../services/storeCatalogService';
import { CommentCardDecorLayer } from '../components/CommentCardVisual';
import UserAvatarWithFrame from '../components/UserAvatarWithFrame';

interface ProfileAppearanceViewProps {
  onBack: () => void;
  onNavigateToStore?: () => void;
}

export default function ProfileAppearanceView({
  onBack,
  onNavigateToStore,
}: ProfileAppearanceViewProps) {
  const { user, userData } = useAuth();
  const [activeTab, setActiveTab] = useState<'appearance' | 'badges' | 'cards'>('appearance');
  const [savingKey, setSavingKey] = useState<string | null>(null);

  const { resolveItem, customItems } = useStoreCatalog();

  const allCatalog = useMemo(() => {
    return getAllKnownStoreItems();
  }, [customItems]);

  const equipped = useMemo(() => {
    return {
      banner: resolveItem(userData?.equippedBanner),
      avatar: resolveItem(userData?.equippedAvatar),
      frame: resolveItem(userData?.equippedFrame),
      aura: resolveItem(userData?.equippedAura),
      commentCard: resolveItem(userData?.equippedCommentCard),
      title: resolveItem(userData?.equippedTitle),
      badge: resolveItem(userData?.equippedBadge),
    };
  }, [userData, resolveItem]);

  const ownedItems = useMemo(() => {
    const purchasedIds: string[] = Array.isArray(userData?.purchasedItems)
      ? userData.purchasedItems
      : [];
    return allCatalog.filter(
      (i) => purchasedIds.includes(i.id) || hasActiveAdTrial(userData, i.id)
    );
  }, [userData, allCatalog]);

  const unlockedTitles = useMemo(
    () => allCatalog.filter((i) => i.type === 'title' && isTitleUnlocked(i, userData)),
    [userData, allCatalog]
  );

  const lockedTitles = useMemo(
    () =>
      allCatalog
        .filter((i) => i.type === 'title' && !isTitleUnlocked(i, userData))
        .sort((a, b) => (a.minLevel || 1) - (b.minLevel || 1)),
    [userData, allCatalog]
  );

  const unlockedBadges = useMemo(
    () => allCatalog.filter((i) => i.type === 'badge' && isBadgeUnlocked(i.id, userData)),
    [userData, allCatalog]
  );

  const lockedBadges = useMemo(
    () =>
      allCatalog
        .filter((i) => i.type === 'badge' && !isBadgeUnlocked(i.id, userData))
        .sort((a, b) => (a.minLevel || 1) - (b.minLevel || 1)),
    [userData, allCatalog]
  );

  const ownedAvatars = ownedItems.filter((i) => i.type === 'avatar');
  const ownedFrames = ownedItems.filter((i) => i.type === 'frame');
  const ownedBanners = ownedItems.filter((i) => i.type === 'banner');
  const ownedCommentCards = ownedItems.filter((i) => i.type === 'comment_card');

  const avatarAlignment = userData?.avatarAlignment || 'right';
  const avatarSizePreviewClass = getAvatarSizeClass(undefined, 'preview');
  const previewMarginTopClass = '-mt-10 sm:-mt-12 md:-mt-14';
  const resolvedTitleName = cleanTitleName(equipped.title?.name);

  const avatarImg =
    equipped.avatar?.img ||
    user?.photoURL ||
    `https://api.dicebear.com/7.x/avataaars/svg?seed=${user?.id || 'Felix'}`;

  const updateField = async (payload: Record<string, any>, tag: string) => {
    if (!user) return;
    setSavingKey(tag);
    try {
      await updateDoc(doc(db, 'users', user.id), payload);
    } catch (e) {
      console.error(e);
    } finally {
      setSavingKey(null);
    }
  };

  const tabs = [
    { id: 'appearance' as const, label: 'المظهر والصورة', icon: ImageIcon },
    { id: 'badges' as const, label: 'الألقاب والأوسمة', icon: Trophy },
    { id: 'cards' as const, label: 'بطاقات التعليق', icon: MessageSquare },
  ];

  const isCentered = avatarAlignment === 'center';
  const isLeft = avatarAlignment === 'left';

  return (
    <div
      className="min-h-[var(--vv-height,100dvh)] bg-[#07070b] text-white pb-24 font-sans text-right"
      dir="rtl"
    >
      {/* Header */}
      <header
        style={{ paddingTop: 'var(--cutout-header-top, var(--safe-top, 0px))' }}
        className="sticky top-0 z-40 bg-[#07070b]/90 backdrop-blur-xl border-b border-white/[0.06]"
      >
        <div className="max-w-5xl mx-auto px-4 py-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={onBack}
              className="w-11 h-11 rounded-xl bg-[#111118] hover:bg-[#191923] border border-white/10 flex items-center justify-center text-white transition cursor-pointer shrink-0"
              aria-label="رجوع"
            >
              <ChevronRight size={20} />
            </button>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-black text-white flex items-center gap-2 truncate">
                <Paintbrush size={17} className="text-pink-400 shrink-0" />
                <span>تخصيص الهوية والمظهر</span>
              </h1>
              <p className="text-xs text-neutral-400 truncate">شكل الصورة يتبع الإطار تلقائياً في كل مكان</p>
            </div>
          </div>

          {onNavigateToStore && (
            <button
              onClick={onNavigateToStore}
              className="min-h-[42px] px-3.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-300 text-xs font-black flex items-center gap-1.5 transition shrink-0 cursor-pointer"
            >
              <ShoppingBag size={15} />
              <span>المتجر</span>
            </button>
          )}
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 pt-5 space-y-5">
        {/* Live Interactive Cinematic Preview Card */}
        <section className="theme-keep-dark rounded-2xl overflow-hidden border border-white/10 bg-[#0d0d13] shadow-2xl">
          <div className="relative h-44 sm:h-52 w-full bg-[#060609] transition-all duration-300 overflow-hidden">
            {equipped.banner?.img ? (
              <img
                src={equipped.banner.img}
                alt="غلاف الحساب"
                className={`w-full h-full object-cover object-center ${equipped.banner.imageStyle || ''}`}
              />
            ) : (
              <div className="w-full h-full bg-gradient-to-tr from-[#090910] via-[#1c1030]/60 to-[#090910]" />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-[#0d0d13] via-black/35 to-transparent" />
            {savingKey && (
              <span className="absolute top-2.5 left-2.5 bg-black/75 border border-white/10 text-emerald-300 text-[11px] font-bold px-2.5 py-1 rounded-lg">
                تم الحفظ
              </span>
            )}
          </div>

          <div
            className={`px-4 pb-4 ${previewMarginTopClass} relative z-10 flex flex-col transition-all duration-300 ${
              isCentered
                ? 'items-center text-center'
                : isLeft
                ? 'items-end text-left'
                : 'items-start text-right'
            }`}
          >
            {isCentered ? (
              <>
                <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-2.5 w-full mb-2">
                  <div className="flex justify-end pb-1 min-w-0">
                    <span className="inline-flex items-center gap-1 bg-black/70 border border-white/10 rounded-xl px-2 py-1 text-[11px] font-bold text-amber-400 tabular-nums">
                      <Trophy size={12} />
                      <span>{userData?.coins || 0}</span>
                    </span>
                  </div>

                  <UserAvatarWithFrame
                    avatarUrl={avatarImg}
                    frame={equipped.frame}
                    aura={equipped.aura}
                    sizeClass={avatarSizePreviewClass}
                    imageStyle={equipped.avatar?.imageStyle || ''}
                    backdropClass="bg-[#0d0d13]"
                    fallbackBorderClass="border-4 border-[#0d0d13]"
                  />

                  <div className="flex justify-start pb-1 min-w-0">
                    <span className="inline-flex items-center gap-1 bg-black/70 border border-white/10 rounded-xl px-2 py-1 text-[11px] font-bold text-rose-400 tabular-nums">
                      <Flame size={12} />
                      <span>{userData?.streakDays || 0} يوم</span>
                    </span>
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-center gap-1.5 flex-wrap">
                    <span className={`text-sm sm:text-base font-black ${equipped.title ? equipped.title.color : 'text-white'}`}>
                      {userData?.displayName || user?.displayName || 'أوتاكو'}
                    </span>
                    {equipped.title?.icon && <equipped.title.icon size={13} className="shrink-0" />}
                    {equipped.badge?.icon && (
                      <span title={equipped.badge.name} aria-label={equipped.badge.name} className="inline-flex items-center">
                        {React.createElement(equipped.badge.icon, {
                          size: 14,
                          className: equipped.badge.color || 'text-amber-400',
                        })}
                      </span>
                    )}
                  </div>
                  {(userData?.username || resolvedTitleName) && (
                    <div className="flex items-center justify-center gap-1.5 text-[11px] text-neutral-400 flex-wrap">
                      {userData?.username && <span className="font-mono">@{userData.username}</span>}
                      {resolvedTitleName && (
                        <span className={`font-bold ${equipped.title?.color || 'text-neutral-300'}`}>
                          · {resolvedTitleName}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </>
            ) : (
              <div className={`flex w-full gap-3.5 items-end ${isLeft ? 'flex-row-reverse' : 'flex-row'}`}>
                <UserAvatarWithFrame
                  avatarUrl={avatarImg}
                  frame={equipped.frame}
                  aura={equipped.aura}
                  sizeClass={avatarSizePreviewClass}
                  imageStyle={equipped.avatar?.imageStyle || ''}
                  backdropClass="bg-[#0d0d13]"
                  fallbackBorderClass="border-4 border-[#0d0d13]"
                />

                <div className={`flex-1 min-w-0 pb-0.5 space-y-1 ${isLeft ? 'text-left' : 'text-right'}`}>
                  <div
                    className={`flex items-center gap-1.5 flex-wrap ${
                      isLeft ? 'justify-end' : 'justify-start'
                    }`}
                  >
                    <span className={`text-sm sm:text-base font-black ${equipped.title ? equipped.title.color : 'text-white'}`}>
                      {userData?.displayName || user?.displayName || 'أوتاكو'}
                    </span>
                    {equipped.title?.icon && <equipped.title.icon size={13} className="shrink-0" />}
                    {equipped.badge?.icon && (
                      <span title={equipped.badge.name} aria-label={equipped.badge.name} className="inline-flex items-center">
                        {React.createElement(equipped.badge.icon, {
                          size: 14,
                          className: equipped.badge.color || 'text-amber-400',
                        })}
                      </span>
                    )}
                  </div>

                  {(userData?.username || resolvedTitleName) && (
                    <div
                      className={`flex items-center gap-1.5 text-[11px] text-neutral-400 flex-wrap ${
                        isLeft ? 'justify-end' : 'justify-start'
                      }`}
                    >
                      {userData?.username && <span className="font-mono">@{userData.username}</span>}
                      {resolvedTitleName && (
                        <span className={`font-bold ${equipped.title?.color || 'text-neutral-300'}`}>
                          · {resolvedTitleName}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            {activeTab === 'cards' && (
              <div
                className={`relative overflow-hidden mt-3 p-2.5 rounded-xl border text-xs text-neutral-200 max-w-sm ${
                  equipped.commentCard?.commentCardStyle || 'bg-black/60 border-white/10'
                }`}
              >
                {equipped.commentCard && <CommentCardDecorLayer card={equipped.commentCard} />}
                <div className="relative z-10">
                  <span className="text-[11px] text-neutral-400 block mb-0.5">معاينة بطاقة التعليق:</span>
                  أفضل حلقة هذا الموسم بدون منازع!
                </div>
              </div>
            )}
          </div>
        </section>

        {/* 3 Sub-Navigation Tabs */}
        <div className="flex gap-2 overflow-x-auto hide-scrollbar pb-1">
          {tabs.map((tab) => {
            const IconComp = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[42px] px-3.5 rounded-xl text-xs font-black flex items-center gap-1.5 whitespace-nowrap shrink-0 border transition cursor-pointer ${
                  active
                    ? 'bg-purple-600 text-white border-purple-500 shadow-md'
                    : 'bg-[#101016] text-neutral-400 hover:text-white border-white/[0.08]'
                }`}
              >
                <IconComp size={14} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Tab 1: Unified Appearance, Covers, Avatars & Frames */}
        {activeTab === 'appearance' && (
          <div className="space-y-4">
            {/* Avatar Alignment */}
            <section className="bg-[#101016] border border-white/[0.08] rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-black text-white">موقع الصورة الشخصية</h2>
                <span className="text-[11px] text-neutral-400">يتكيف تلقائياً مع حجم الشاشة</span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { id: 'right', label: 'اليمين' },
                  { id: 'center', label: 'المنتصف' },
                  { id: 'left', label: 'اليسار' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => updateField({ avatarAlignment: opt.id }, 'avatarAlignment')}
                    className={`min-h-[44px] rounded-xl border text-xs font-black transition cursor-pointer ${
                      avatarAlignment === opt.id
                        ? 'bg-purple-600/20 border-purple-500 text-purple-300'
                        : 'bg-[#08080c] border-white/[0.08] text-neutral-400 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </section>

            {/* Avatars */}
            <section className="bg-[#101016] border border-white/[0.08] rounded-2xl p-4 space-y-3">
              <h2 className="text-sm font-black text-white">الصور الرمزية ({ownedAvatars.length})</h2>
              <div className="flex gap-2.5 overflow-x-auto pb-1 hide-scrollbar snap-x snap-mandatory">
                <button
                  onClick={() => updateField({ equippedAvatar: null }, 'equippedAvatar')}
                  className={`snap-start shrink-0 w-16 h-16 rounded-xl border text-[11px] font-black flex items-center justify-center text-center px-1 cursor-pointer transition ${
                    !userData?.equippedAvatar
                      ? 'border-pink-500 bg-pink-500/15 text-pink-300'
                      : 'border-white/[0.08] bg-[#08080c] text-neutral-400'
                  }`}
                >
                  الافتراضية
                </button>
                {ownedAvatars.map((item) => {
                  const active = userData?.equippedAvatar === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => updateField({ equippedAvatar: item.id }, 'equippedAvatar')}
                      className={`snap-start shrink-0 w-16 h-16 rounded-xl overflow-hidden border relative cursor-pointer transition ${
                        active ? 'border-pink-500 ring-2 ring-pink-500/30' : 'border-white/[0.08]'
                      }`}
                    >
                      <img src={item.img} alt={item.name} className={`w-full h-full object-cover ${item.imageStyle || ''}`} />
                      {active && (
                        <div className="absolute inset-0 bg-black/35 flex items-center justify-center">
                          <CheckCircle2 size={18} className="text-white" />
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Frames (with automatic frame-driven shape) */}
            <section className="bg-[#101016] border border-white/[0.08] rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-black text-white flex items-center gap-1.5">
                  <ShieldCheck size={16} className="text-amber-400" />
                  <span>الإطارات والأشكال ({ownedFrames.length})</span>
                </h2>
                <span className="text-[11px] text-neutral-400">يحدد شكل الصورة تلقائياً</span>
              </div>
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
                <button
                  onClick={() => updateField({ equippedFrame: null }, 'equippedFrame')}
                  className={`min-h-[76px] p-2 rounded-xl border text-xs font-black flex flex-col items-center justify-center gap-1.5 cursor-pointer transition ${
                    !userData?.equippedFrame
                      ? 'border-amber-500 bg-amber-500/15 text-amber-300'
                      : 'border-white/[0.08] bg-[#08080c] text-neutral-400'
                  }`}
                >
                  <div className="w-7 h-7 rounded-full border-2 border-neutral-600" />
                  <span>دائرة قياسية</span>
                </button>
                {ownedFrames.map((item) => {
                  const active = userData?.equippedFrame === item.id;
                  const frameShapeCls = getAvatarShapeClass(item.avatarShape);
                  return (
                    <button
                      key={item.id}
                      onClick={() => updateField({ equippedFrame: item.id }, 'equippedFrame')}
                      className={`min-h-[76px] p-2.5 rounded-xl border flex flex-col items-center justify-center gap-1.5 cursor-pointer transition ${
                        active
                          ? 'border-amber-500 bg-amber-500/15 text-white'
                          : 'border-white/[0.08] bg-[#08080c] text-neutral-300'
                      }`}
                    >
                      <div
                        className={`w-7 h-7 ${frameShapeCls} p-[3px] ${
                          item.frameGradient || 'bg-gradient-to-br from-amber-300 to-purple-600'
                        } ${item.frameGlow || ''}`}
                      >
                        <div className={`w-full h-full ${frameShapeCls} bg-[#08080c]`} />
                      </div>
                      <span className="text-[11px] font-bold truncate max-w-full">{item.name}</span>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Cinematic Covers */}
            <section className="bg-[#101016] border border-white/[0.08] rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-black text-white">أغلفة الخلفية السينمائية ({ownedBanners.length})</h2>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                <button
                  onClick={() => updateField({ equippedBanner: null }, 'equippedBanner')}
                  className={`h-24 rounded-xl border text-xs font-black flex items-center justify-center cursor-pointer transition ${
                    !userData?.equippedBanner
                      ? 'border-purple-500 bg-purple-600/15 text-purple-300'
                      : 'border-white/[0.08] bg-[#08080c] text-neutral-400 hover:text-white'
                  }`}
                >
                  الغلاف الأساسي
                </button>
                {ownedBanners.map((item) => {
                  const active = userData?.equippedBanner === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => updateField({ equippedBanner: item.id }, 'equippedBanner')}
                      className={`h-24 rounded-xl overflow-hidden border relative cursor-pointer transition ${
                        active ? 'border-purple-500 ring-2 ring-purple-500/30' : 'border-white/[0.08]'
                      }`}
                    >
                      <img src={item.img} alt={item.name} className={`w-full h-full object-cover object-center ${item.imageStyle || ''}`} />
                      <div className="absolute inset-x-0 bottom-0 bg-black/75 px-2 py-1 text-[11px] font-bold text-white truncate">
                        {item.name}
                      </div>
                      {active && <CheckCircle2 size={16} className="absolute top-1.5 left-1.5 text-purple-400 drop-shadow" />}
                    </button>
                  );
                })}
              </div>
            </section>
          </div>
        )}

        {/* Tab 2: Titles & Icon-Only Badges */}
        {activeTab === 'badges' && (
          <div className="space-y-4">
            <section className="bg-[#101016] border border-white/[0.08] rounded-2xl p-4 space-y-3">
              <h2 className="text-sm font-black text-white flex items-center gap-1.5">
                <Trophy size={16} className="text-purple-400" />
                <span>الألقاب المفتوحة ({unlockedTitles.length})</span>
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                <button
                  onClick={() => updateField({ equippedTitle: null }, 'equippedTitle')}
                  className={`min-h-[46px] px-3 rounded-xl border text-xs font-black cursor-pointer transition ${
                    !userData?.equippedTitle
                      ? 'border-purple-500 bg-purple-500/15 text-purple-300'
                      : 'border-white/[0.08] bg-[#08080c] text-neutral-400'
                  }`}
                >
                  بدون
                </button>
                {unlockedTitles.map((item) => {
                  const active = userData?.equippedTitle === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => updateField({ equippedTitle: item.id }, 'equippedTitle')}
                      className={`min-h-[46px] px-3 rounded-xl border flex items-center justify-center gap-1.5 text-xs font-bold cursor-pointer transition ${
                        active
                          ? 'border-purple-500 bg-purple-500/15 text-white'
                          : 'border-white/[0.08] bg-[#08080c] text-neutral-300'
                      }`}
                    >
                      {item.icon && <item.icon size={13} className="shrink-0" />}
                      <span className="truncate">{cleanTitleName(item.name)}</span>
                    </button>
                  );
                })}
                {lockedTitles.map((item) => (
                  <div
                    key={item.id}
                    title={`يُكتسب عند المستوى ${item.minLevel || 1}`}
                    className="min-h-[46px] px-2.5 rounded-xl border border-white/[0.05] bg-[#06060a]/70 text-neutral-500 flex items-center justify-between gap-1.5 text-xs font-semibold opacity-70"
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Lock size={11} className="shrink-0 text-neutral-500" />
                      <span className="truncate">{cleanTitleName(item.name)}</span>
                    </div>
                    <span className="text-[10px] font-mono tabular-nums text-neutral-500 shrink-0">
                      LV {item.minLevel || 1}
                    </span>
                  </div>
                ))}
              </div>
            </section>

            <section className="bg-[#101016] border border-white/[0.08] rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-black text-white flex items-center gap-1.5">
                  <Award size={16} className="text-amber-400" />
                  <span>الأوسمة والشارات ({unlockedBadges.length}/{unlockedBadges.length + lockedBadges.length})</span>
                </h2>
                <span className="text-[11px] text-neutral-400">تُكتسب بالتفاعل</span>
              </div>
              <div className="grid grid-cols-4 sm:grid-cols-6 gap-2.5">
                <button
                  onClick={() => updateField({ equippedBadge: null }, 'equippedBadge')}
                  aria-label="إزالة الشارة"
                  className={`min-h-[54px] rounded-xl border text-xs font-black flex items-center justify-center cursor-pointer transition ${
                    !userData?.equippedBadge
                      ? 'border-amber-500 bg-amber-500/15 text-amber-300'
                      : 'border-white/[0.08] bg-[#08080c] text-neutral-400'
                  }`}
                >
                  بدون
                </button>
                {unlockedBadges.map((item) => {
                  const active = userData?.equippedBadge === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => updateField({ equippedBadge: item.id }, 'equippedBadge')}
                      title={item.name}
                      aria-label={item.name}
                      className={`min-h-[54px] rounded-xl border flex items-center justify-center cursor-pointer transition ${
                        active
                          ? 'border-amber-500 bg-amber-500/15 text-white ring-1 ring-amber-500/40'
                          : 'border-white/[0.08] bg-[#08080c] text-neutral-300 hover:border-white/20'
                      }`}
                    >
                      {item.icon &&
                        React.createElement(item.icon, {
                          size: 20,
                          className: item.color || 'text-amber-400',
                        })}
                    </button>
                  );
                })}
                {lockedBadges.map((item) => (
                  <div
                    key={item.id}
                    title={`${item.name} — ${getBadgeRequirementDesc(item.id)}`}
                    aria-label={`${item.name} — مقفول`}
                    className="relative min-h-[54px] rounded-xl border border-white/[0.05] bg-[#06060a]/70 text-neutral-600 flex items-center justify-center opacity-55"
                  >
                    {item.icon &&
                      React.createElement(item.icon, {
                        size: 18,
                        className: 'text-neutral-500',
                      })}
                    <Lock size={9} className="absolute bottom-1.5 left-1.5 text-neutral-400" />
                  </div>
                ))}
              </div>
              {lockedBadges.length > 0 && (
                <p className="text-[11px] text-neutral-500 leading-relaxed">
                  الألقاب والشارات تُكتسب بالتفاعل والمستوى ولا تُشترى من المتجر.
                </p>
              )}
            </section>
          </div>
        )}

        {/* Tab 3: Comment Cards */}
        {activeTab === 'cards' && (
          <section className="bg-[#101016] border border-white/[0.08] rounded-2xl p-4 space-y-3">
            <h2 className="text-sm font-black text-white flex items-center gap-1.5">
              <MessageSquare size={16} className="text-sky-400" />
              <span>بطاقات التعليق ({ownedCommentCards.length})</span>
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                onClick={() => updateField({ equippedCommentCard: null }, 'equippedCommentCard')}
                className={`min-h-[56px] px-4 rounded-xl border text-xs font-black text-right flex items-center justify-between cursor-pointer transition ${
                  !userData?.equippedCommentCard
                    ? 'border-sky-500 bg-sky-500/15 text-sky-300'
                    : 'border-white/[0.08] bg-[#08080c] text-neutral-400'
                }`}
              >
                <span>البطاقة الكلاسيكية</span>
                {!userData?.equippedCommentCard && <CheckCircle2 size={16} />}
              </button>
              {ownedCommentCards.map((item) => {
                const active = userData?.equippedCommentCard === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => updateField({ equippedCommentCard: item.id }, 'equippedCommentCard')}
                    className={`relative overflow-hidden min-h-[56px] px-4 rounded-xl border text-right flex items-center justify-between gap-2 cursor-pointer transition ${
                      item.commentCardStyle || 'bg-[#08080c]'
                    } ${active ? 'ring-2 ring-sky-500 border-sky-400' : 'border-white/10'}`}
                  >
                    <CommentCardDecorLayer card={item} />
                    <div className="min-w-0 relative z-10">
                      <div className="text-xs font-black text-white truncate">{item.name}</div>
                      <div className="text-[11px] text-neutral-300 truncate">{item.desc}</div>
                    </div>
                    {active && <CheckCircle2 size={16} className="text-sky-400 shrink-0 relative z-10" />}
                  </button>
                );
              })}
            </div>

            {ownedCommentCards.length === 0 && onNavigateToStore && (
              <button
                onClick={onNavigateToStore}
                className="w-full min-h-[44px] rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-neutral-300 flex items-center justify-center gap-2 transition cursor-pointer"
              >
                <ShoppingBag size={14} className="text-amber-400" />
                <span>اقتناء بطاقات تعليق من المتجر</span>
              </button>
            )}
          </section>
        )}
      </main>
    </div>
  );
}

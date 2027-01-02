import React, { useState } from "react";
import {
  Trash2,
  AlertTriangle,
  Search,
  RefreshCw,
  Sliders,
  Coins,
  Sparkles,
  Server,
  Wrench,
  EyeOff,
  Pin,
  Zap,
  PlayCircle,
  MessageCircle,
  Tv,
  ShieldCheck,
  BookOpen,
  LayoutTemplate,
  Layers,
  Eye,
  Plus,
  Minus,
  Check,
  Globe,
  Crown,
  Gift
} from "lucide-react";
import { useAdminDashboard } from "./AdminDashboardContext";
import { useDeviceDisplay } from "../../hooks/useDeviceDisplay";
import RewardedVideoAdModal from "../../components/RewardedVideoAdModal";
import AdminOrdersAndEconomyPanel from "../../components/AdminOrdersAndEconomyPanel";
import { AdminSecretsChecklistCard } from "./AdminSecretsChecklistCard";
import { AdminAppUpdateCard } from "./AdminAppUpdateCard";
import { AdminBanksControlCard } from "./AdminBanksControlCard";
import { auth } from "../../firebase";
import { EditableNumberInput } from "../../components/EditableNumberInput";
import type { BannerStyle, DualHomeConfig } from "../../types/platformConfig";
import {
  STORE_ICON_OPTIONS,
  CUSTOM_FRAME_PRESETS,
  CUSTOM_CARD_PRESETS,
  type CustomStoreItemRecord,
} from "../../services/storeCatalogService";
import {
  DEFAULT_SOURCES_REGISTRY,
  sanitizeSourceOriginUrl,
  type MediaCategory,
  type SourceAdapterType,
  type SourceConfig,
  type SourceHealthProbeItem,
} from "../../sources/registry";
import { openDiagnosticsScreen } from "../../utils/errorTelemetry";

const BannerShapePreview: React.FC<{ styleId: BannerStyle; accent: "anime" | "manga" }> = ({ styleId, accent }) => {
  const accentBg = accent === "manga" ? "bg-amber-400" : "bg-[#FF1744]";
  const accentSoft = accent === "manga" ? "bg-amber-400/20 border-amber-400/50" : "bg-[#FF1744]/20 border-[#FF1744]/50";

  if (styleId === "classic") {
    return (
      <div className="w-full h-16 rounded-lg bg-zinc-900 relative overflow-hidden p-2 flex flex-col justify-between">
        <div className={`absolute inset-y-0 left-0 w-3/5 opacity-35 ${accent === "manga" ? "bg-gradient-to-r from-amber-500/60 to-transparent" : "bg-gradient-to-r from-rose-500/60 to-transparent"}`} />
        <div />
        <div className="relative z-10 space-y-1">
          <div className="w-8 h-1 rounded bg-white/45" />
          <div className="w-16 h-1.5 rounded bg-white/90" />
        </div>
        <div className="relative z-10 flex items-center justify-center gap-1 pt-0.5">
          <div className={`w-4 h-0.5 rounded-full ${accentBg}`} />
          <div className="w-1.5 h-0.5 rounded-full bg-white/30" />
          <div className="w-1.5 h-0.5 rounded-full bg-white/30" />
        </div>
      </div>
    );
  }
  if (styleId === "split") {
    return (
      <div className="w-full h-16 rounded-lg bg-zinc-900 relative overflow-hidden p-2 flex items-center gap-2.5">
        <div className={`absolute inset-0 opacity-25 ${accent === "manga" ? "bg-gradient-to-tr from-amber-500/50 via-transparent to-transparent" : "bg-gradient-to-tr from-rose-500/50 via-transparent to-transparent"}`} />
        <div className={`relative z-10 w-8 h-12 rounded-md shrink-0 ${accentSoft}`} />
        <div className="relative z-10 flex-1 space-y-1.5 min-w-0">
          <div className="w-9 h-1 rounded bg-white/45" />
          <div className="w-16 h-1.5 rounded bg-white/90" />
          <div className="w-12 h-1 rounded bg-white/35" />
        </div>
      </div>
    );
  }
  if (styleId === "glass") {
    return (
      <div className="w-full h-16 rounded-lg bg-zinc-950 relative overflow-hidden px-1.5 py-1 flex items-center justify-center gap-1.5">
        <div className="w-6 h-10 rounded-md bg-zinc-800/80 opacity-50 shrink-0" />
        <div className={`w-9 h-13 rounded-lg relative overflow-hidden shrink-0 ${accentSoft}`}>
          <div className="absolute bottom-0 inset-x-0 h-4 bg-black/65 border-t border-white/15 p-0.5 flex flex-col justify-center gap-0.5">
            <div className="w-6 h-1 rounded bg-white/85" />
            <div className="w-4 h-0.5 rounded bg-white/40" />
          </div>
        </div>
        <div className="w-6 h-10 rounded-md bg-zinc-800/80 opacity-50 shrink-0" />
      </div>
    );
  }
  return (
    <div className="w-full h-16 rounded-lg bg-zinc-900 relative overflow-hidden p-1.5 flex flex-col justify-between gap-1">
      <div className={`absolute inset-x-0 top-0 h-9 opacity-25 ${accent === "manga" ? "bg-gradient-to-r from-amber-500/50 to-transparent" : "bg-gradient-to-r from-rose-500/50 to-transparent"}`} />
      <div className="relative z-10 space-y-1 px-1 pt-0.5">
        <div className="w-8 h-1 rounded bg-white/45" />
        <div className="w-14 h-1.5 rounded bg-white/90" />
      </div>
      <div className="relative z-10 flex items-center justify-center gap-1">
        <div className={`relative w-4 h-5 rounded overflow-hidden ${accentSoft}`}>
          <div className={`absolute bottom-0 inset-x-0 h-0.5 ${accentBg}`} />
        </div>
        <div className="w-4 h-5 rounded bg-zinc-800 opacity-60" />
        <div className="w-4 h-5 rounded bg-zinc-800 opacity-60" />
        <div className="w-4 h-5 rounded bg-zinc-800 opacity-60" />
      </div>
    </div>
  );
};

export const AdminPlatformTab: React.FC = () => {
  const display = useDeviceDisplay();
  const [isPreviewingAd, setIsPreviewingAd] = useState(false);
  const [sourcesCategoryFilter, setSourcesCategoryFilter] = useState<"all" | MediaCategory>("all");
  const [confirmResetSources, setConfirmResetSources] = useState(false);
  const [newCustomSourceName, setNewCustomSourceName] = useState("");
  const [newCustomSourceCategory, setNewCustomSourceCategory] = useState<MediaCategory>("manga");
  const [newCustomSourceAdapter, setNewCustomSourceAdapter] = useState<SourceAdapterType>("madara_wp");
  const [newCustomSourceOrigins, setNewCustomSourceOrigins] = useState("");
  const [newCustomSourcePriority, setNewCustomSourcePriority] = useState(12);
  const [newCustomSourceApkOnly, setNewCustomSourceApkOnly] = useState(false);
  const [originTextDrafts, setOriginTextDrafts] = useState<Record<string, string>>({});

  // On-demand Custom Store Item Form State
  const [customType, setCustomType] = useState<CustomStoreItemRecord["type"]>("avatar");
  const [customName, setCustomName] = useState("");
  const [customDesc, setCustomDesc] = useState("");
  const [customOrigin, setCustomOrigin] = useState("إصدار خاص بالطلب");
  const [customImg, setCustomImg] = useState("");
  const [customPrice, setCustomPrice] = useState(5000);
  const [customMinLevel, setCustomMinLevel] = useState(80);
  const [customGrade, setCustomGrade] = useState<"SSS+" | "SS" | "S" | "A+" | "A">("SSS+");
  const [customVisibility, setCustomVisibility] = useState<"exclusive_gift" | "public">("exclusive_gift");
  const [customFramePresetId, setCustomFramePresetId] = useState(CUSTOM_FRAME_PRESETS[0].id);
  const [customCardPresetId, setCustomCardPresetId] = useState(CUSTOM_CARD_PRESETS[0].id);
  const [customCardBadge, setCustomCardBadge] = useState("★ إصدار خاص");
  const [customIconName, setCustomIconName] = useState("Crown");
  const [customColorClass, setCustomColorClass] = useState("text-amber-300");
  const [customAdTrialEligible, setCustomAdTrialEligible] = useState(false);
  const [customVipOnly, setCustomVipOnly] = useState(false);
  const [customRealPriceLabel, setCustomRealPriceLabel] = useState("");
  const [isSavingCustomItem, setIsSavingCustomItem] = useState(false);

  const {
    role,
    workspace,
    setWorkspace,
    setCommSubTab,
    platformSubTab,
    setPlatformSubTab,
    curationMediaType,
    setCurationMediaType,
    pinnedAnimeList,
    setPinnedAnimeList,
    hiddenAnimeList,
    setHiddenAnimeList,
    pinnedMangaList,
    setPinnedMangaList,
    hiddenMangaList,
    setHiddenMangaList,
    curationSearchQuery,
    setCurationSearchQuery,
    curationSearchResults,
    setCurationSearchResults,
    isSearchingCurationAnime,
    pinEpisodeInput,
    setPinEpisodeInput,
    pinChapterInput,
    setPinChapterInput,
    saveMangaCuration,
    sliderLimit,
    setSliderLimit,
    sliderSeason,
    setSliderSeason,
    sliderMode,
    setSliderMode,
    animeBannerStyle,
    setAnimeBannerStyle,
    customSliderAnime,
    setCustomSliderAnime,
    sliderSearchQuery,
    setSliderSearchQuery,
    sliderSearchResults,
    setSliderSearchResults,
    isSearchingSliderAnime,
    sliderSpeed,
    setSliderSpeed,
    globalAnnouncement,
    setGlobalAnnouncement,
    mangaBannerStyle,
    setMangaBannerStyle,
    mangaBannerLimit,
    setMangaBannerLimit,
    mangaSliderMode,
    setMangaSliderMode,
    customMangaBanner,
    setCustomMangaBanner,
    mangaBannerSearchQuery,
    setMangaBannerSearchQuery,
    mangaBannerSearchResults,
    setMangaBannerSearchResults,
    isSearchingMangaBanner,
    mangaBannerSpeed,
    setMangaBannerSpeed,
    mangaAnnouncement,
    setMangaAnnouncement,
    dualHomeConfig,
    setDualHomeConfig,
    bannerStyleOptions,
    helpTelegramUrl,
    setHelpTelegramUrl,
    groupTelegramUrl,
    setGroupTelegramUrl,
    donateTelegramUrl,
    setDonateTelegramUrl,
    monetizationMode,
    setMonetizationMode,
    directLinkUrl,
    setDirectLinkUrl,
    backupDirectLinkUrl,
    setBackupDirectLinkUrl,
    videoAdUrl,
    setVideoAdUrl,
    vastTagUrl,
    setVastTagUrl,
    admobRewardedId,
    setAdmobRewardedId,
    startIoEnabled,
    setStartIoEnabled,
    startIoAppId,
    setStartIoAppId,
    startIoAppOpenEnabled,
    setStartIoAppOpenEnabled,
    startIoRewardedEnabled,
    setStartIoRewardedEnabled,
    startIoInterstitialEnabled,
    setStartIoInterstitialEnabled,
    startIoBannerEnabled,
    setStartIoBannerEnabled,
    startIoPlacements,
    setStartIoPlacements,
    remoteAdsConfig,
    setRemoteAdsConfig,
    scriptCode,
    setScriptCode,
    requireClickVerification,
    setRequireClickVerification,
    adCooldownSeconds,
    setAdCooldownSeconds,
    stayTime,
    setStayTime,
    adRewardCoins,
    setAdRewardCoins,
    adRewardXp,
    setAdRewardXp,
    adDailyLimit,
    setAdDailyLimit,
    enableAdCosmeticTrials,
    setEnableAdCosmeticTrials,
    enableVipShowcase,
    setEnableVipShowcase,
    customAdsList,
    setCustomAdsList,
    newAdSponsor,
    setNewAdSponsor,
    newAdTitle,
    setNewAdTitle,
    newAdBannerUrl,
    setNewAdBannerUrl,
    newAdTargetUrl,
    setNewAdTargetUrl,
    newAdButtonText,
    setNewAdButtonText,
    adStatsData,
    isSavingSettings,
    customStoreItems,
    saveCustomStoreCatalog,
    queueStatus,
    queueTaskName,
    setQueueTaskName,
    queueTaskData,
    setQueueTaskData,
    isSubmittingQueueTask,
    expandedJobId,
    setExpandedJobId,
    confirmResetModal,
    setConfirmResetModal,
    isResettingAll,
    confirmFactoryWipeModal,
    setConfirmFactoryWipeModal,
    isFactoryWiping,
    notify,
    saveAnimeCuration,
    saveSliderSettings,
    cacheStats,
    isUpdatingCacheMode,
    handleToggleServerCacheMode,
    handlePurgeRamCacheNow,
    handleAddQueueJob,
    handleClearQueueLogs,
    isPurgingAllCaches,
    handlePurgeAllSystemCaches,
    handleResetAllAccounts,
    handleFactoryWipeForLaunch,
    activeGlobalApiUrl,
    permanentApiUrlInput,
    setPermanentApiUrlInput,
    apiUrlUpdatedAtIso,
    apiUrlUpdatedBy,
    isTestingApiUrl,
    isSavingApiUrl,
    apiUrlTestResult,
    setApiUrlTestResult,
    handleTestPermanentApiUrl,
    handleSavePermanentApiUrl,
    defaultProductionApiUrl,
    sourcesRegistryDraft,
    setSourcesRegistryDraft,
    sourcesHealthMap,
    sourcesCircuits,
    sourcesProbeRuntime,
    isTestingSources,
    isSavingSources,
    isResettingCircuits,
    handleTestAllSourcesHealth,
    handleSaveSourcesRegistry,
    handleResetSourceCircuit,
    canAccessPlatform
  } = useAdminDashboard();

  const builtInSourceIds = React.useMemo(
    () => new Set(DEFAULT_SOURCES_REGISTRY.sources.map((s) => s.id)),
    [],
  );

  const [adsSubTab, setAdsSubTab] = useState<"startio" | "rewards" | "fallback" | "links">("startio");
  const todayKey = new Date().toISOString().split("T")[0];
  const canSeeAdminTabs = role === "owner" || role === "admin";

  const platformGroups: Array<{
    id: "appearance" | "monetization" | "system";
    label: string;
    tabs: Array<{ id: string; label: string }>;
  }> = [
    {
      id: "appearance",
      label: "المظهر والمحتوى",
      tabs: [
        { id: "slider", label: "البانرات" },
        { id: "homes", label: "الشاشتان الرئيسيتان" },
        { id: "curation", label: "التثبيت والإخفاء" },
      ],
    },
    {
      id: "monetization",
      label: "الإعلانات والمتجر",
      tabs: [
        { id: "links_ads", label: "الإعلانات والروابط" },
        ...(canSeeAdminTabs
          ? [
              { id: "custom_store", label: "عناصر المتجر" },
              { id: "orders_economy", label: "الطلبات والاقتصاد" },
            ]
          : []),
      ],
    },
    ...(canSeeAdminTabs
      ? [
          {
            id: "system" as const,
            label: "النظام",
            tabs: [
              { id: "sources", label: "المصادر والمرايا" },
              { id: "queue", label: "مهام السحب" },
              { id: "maintenance", label: "الصيانة" },
            ],
          },
        ]
      : []),
  ];

  const activeGroup =
    platformGroups.find((g) => g.tabs.some((t) => t.id === platformSubTab)) ||
    platformGroups[0];

  return (
    <>
      {workspace === "platform" && canAccessPlatform && (
        <div className="space-y-5">
          {/* Clean 2-level navigation: 3 concise groups + focused sub-tabs */}
          <div className="space-y-2.5 border-b border-white/10 pb-2">
            <div className="flex items-center gap-1.5 overflow-x-auto hide-scrollbar">
              {platformGroups.map((group) => {
                const active = group.id === activeGroup.id;
                return (
                  <button
                    key={group.id}
                    type="button"
                    onClick={() => setPlatformSubTab(group.tabs[0].id as any)}
                    className={`min-h-[42px] px-4 rounded-xl text-xs font-black whitespace-nowrap shrink-0 transition cursor-pointer ${
                      active
                        ? "bg-white/10 text-white"
                        : "text-zinc-400 hover:text-zinc-200 hover:bg-white/5"
                    }`}
                  >
                    {group.label}
                  </button>
                );
              })}
            </div>

            {activeGroup.tabs.length > 1 && (
              <div className="flex items-center gap-5 overflow-x-auto hide-scrollbar px-1">
                {activeGroup.tabs.map((tab) => {
                  const active = platformSubTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setPlatformSubTab(tab.id as any)}
                      className={`pb-2.5 pt-1 text-xs font-bold whitespace-nowrap shrink-0 border-b-2 transition cursor-pointer ${
                        active
                          ? "border-[#FF1744] text-white"
                          : "border-transparent text-zinc-400 hover:text-zinc-200"
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* ============================================================
              SUB-TAB 1: DUAL BANNERS & SLIDERS (ANIME + MANGA)
             ============================================================ */}
          {platformSubTab === "slider" && (
            <div className="space-y-5">
              {/* SECTION A: ANIME HOME BANNER */}
              <div className="bg-app-surface rounded-2xl p-4 sm:p-5 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800/80 pb-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-[#FF1744]/15 text-[#FF1744] flex items-center justify-center shrink-0">
                      <Tv size={18} />
                    </div>
                    <div>
                      <h2 className="text-sm font-black text-white">١. البانر السينمائي — رئيسية الأنمي</h2>
                      <p className="text-xs text-zinc-400 mt-0.5">
                        تحكم كامل في شكل البانر، مصدر الشرائح، العدد (1 إلى 10)، والرسالة الإعلانية
                      </p>
                    </div>
                  </div>
                  <span className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-[#FF1744]/15 text-[#FF1744] tabular-nums">
                    {sliderLimit} شرائح · {sliderSpeed}ث
                  </span>
                </div>

                {/* Anime Banner Style Visual Picker */}
                <div className="space-y-2">
                  <label className="block text-xs text-zinc-300 font-black">شكل البانر السينمائي للأنمي</label>
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
                    {(bannerStyleOptions || []).map((opt: any) => {
                      const active = animeBannerStyle === opt.id;
                      return (
                        <button
                          key={`anime-style-${opt.id}`}
                          type="button"
                          onClick={() => setAnimeBannerStyle(opt.id)}
                          className={`p-2.5 rounded-xl text-right transition cursor-pointer flex flex-col gap-2 ${
                            active
                              ? "bg-[#FF1744]/10 border-[#FF1744] shadow-[0_0_0_1px_rgba(255,23,68,0.4)]"
                              : "bg-zinc-950/70 border-zinc-800 hover:border-zinc-700"
                          }`}
                        >
                          <BannerShapePreview styleId={opt.id} accent="anime" />
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-xs font-black text-white">{opt.label}</span>
                            {active && <Check size={14} className="text-[#FF1744] shrink-0" />}
                          </div>
                          <span className="text-[10px] text-zinc-400 leading-snug">{opt.description}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                  <div>
                    <label className="block text-xs text-zinc-400 font-bold mb-1.5">محتوى بانر الأنمي</label>
                    <select
                      value={sliderMode}
                      onChange={e => setSliderMode(e.target.value as any)}
                      className="w-full min-h-[44px] bg-zinc-950 border border-zinc-800 rounded-xl px-3 text-xs text-white font-bold focus:outline-none focus:border-[#FF1744]"
                    >
                      <option value="best_season">الأفضل هذا الموسم</option>
                      <option value="trending_season">الرائج هذا الموسم</option>
                      <option value="all_time_best">الأفضل على الإطلاق</option>
                      <option value="classic_historical">الأنميات التاريخية</option>
                      <option value="custom">مخصص (اختيار يدوي)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs text-zinc-400 font-bold mb-1.5">عدد الشرائح (1 - 10)</label>
                    <div className="flex items-center gap-1.5 bg-zinc-950 rounded-xl p-1 min-h-[44px]">
                      <button
                        type="button"
                        onClick={() => setSliderLimit(Math.max(1, Number(sliderLimit) - 1))}
                        className="w-9 h-9 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-300 flex items-center justify-center cursor-pointer shrink-0"
                        aria-label="تقليل"
                      >
                        <Minus size={14} />
                      </button>
                      <select
                        value={sliderLimit}
                        onChange={e => setSliderLimit(Math.min(10, Math.max(1, Number(e.target.value))))}
                        className="flex-1 bg-transparent text-center text-xs text-white font-black tabular-nums focus:outline-none cursor-pointer"
                      >
                        {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => (
                          <option key={n} value={n} className="bg-zinc-900">
                            {n} {n === 1 ? "شريحة" : n === 2 ? "شريحتان" : "شرائح"}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => setSliderLimit(Math.min(10, Number(sliderLimit) + 1))}
                        className="w-9 h-9 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-300 flex items-center justify-center cursor-pointer shrink-0"
                        aria-label="زيادة"
                      >
                        <Plus size={14} />
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs text-zinc-400 font-bold mb-1.5">فلتر أنميات الموسم</label>
                    <select
                      value={sliderSeason}
                      onChange={e => setSliderSeason(e.target.value)}
                      className="w-full min-h-[44px] bg-zinc-950 border border-zinc-800 rounded-xl px-3 text-xs text-white font-bold focus:outline-none focus:border-[#FF1744]"
                    >
                      <option value="auto">تلقائي (الموسم الحالي)</option>
                      <option value="winter">شتاء (Winter)</option>
                      <option value="spring">ربيع (Spring)</option>
                      <option value="summer">صيف (Summer)</option>
                      <option value="fall">خريف (Fall)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs text-zinc-400 font-bold mb-1.5">سرعة التبديل (ثواني)</label>
                    <EditableNumberInput
                      min={2}
                      max={15}
                      value={sliderSpeed}
                      onValueChange={setSliderSpeed}
                      className="w-full min-h-[44px] bg-zinc-950 rounded-xl px-3 text-xs text-white font-bold tabular-nums focus:outline-none focus:border-[#FF1744]"
                    />
                  </div>
                </div>

                {/* Custom Anime Slider Picker */}
                {sliderMode === "custom" && (
                  <div className="bg-zinc-950 rounded-2xl p-4 space-y-3.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-white tabular-nums">
                        الأنميات المختارة لبانر الأنمي ({customSliderAnime.length} / {sliderLimit})
                      </span>
                      {customSliderAnime.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setCustomSliderAnime([])}
                          className="text-xs text-rose-400 font-bold cursor-pointer"
                        >
                          مسح القائمة
                        </button>
                      )}
                    </div>

                    <div className="relative">
                      <Search size={15} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-zinc-500" />
                      <input
                        type="text"
                        value={sliderSearchQuery}
                        onChange={e => setSliderSearchQuery(e.target.value)}
                        placeholder="ابحث عن أنمي بالعربية أو الإنجليزية لإضافته للبانر..."
                        className="w-full min-h-[44px] bg-zinc-900 border border-zinc-800 rounded-xl pr-10 pl-3 text-xs text-white focus:outline-none focus:border-[#FF1744]"
                      />
                    </div>

                    {sliderSearchQuery.trim().length >= 2 && (
                      <div className="bg-zinc-900 rounded-xl max-h-56 overflow-y-auto divide-y divide-zinc-800/60">
                        {isSearchingSliderAnime ? (
                          <div className="py-4 text-center text-xs text-zinc-400">جاري البحث...</div>
                        ) : sliderSearchResults.length > 0 ? (
                          sliderSearchResults.map((animeItem: any, sIdx: number) => {
                            const animeIdStr = String(animeItem._id || animeItem.mal_id || animeItem.id || sIdx);
                            const alreadyAdded = customSliderAnime.some((a: any) => String(a._id) === animeIdStr);
                            const poster =
                              animeItem.posterUrl ||
                              animeItem.images?.jpg?.large_image_url ||
                              animeItem.images?.jpg?.image_url ||
                              "";
                            const titleStr = animeItem.title || animeItem.title_english || "Anime";
                            return (
                              <button
                                type="button"
                                key={`slider-res-${animeIdStr}-${sIdx}`}
                                onClick={() => {
                                  if (alreadyAdded) return;
                                  if (customSliderAnime.length >= 10) {
                                    notify("الحد الأقصى هو 10 شرائح", "error");
                                    return;
                                  }
                                  setCustomSliderAnime((prev: any[]) => [
                                    ...prev,
                                    {
                                      _id: animeIdStr,
                                      title: titleStr,
                                      posterUrl: poster,
                                      rating: animeItem.rating || animeItem.score || 8.5,
                                      genres: Array.isArray(animeItem.genres)
                                        ? animeItem.genres.map((g: any) => (typeof g === "string" ? g : g.name)).filter(Boolean)
                                        : ["أنمي"]
                                    }
                                  ]);
                                  setSliderSearchQuery("");
                                  setSliderSearchResults([]);
                                }}
                                className="w-full min-h-[52px] p-2.5 hover:bg-zinc-800 flex items-center justify-between gap-2 text-xs cursor-pointer transition text-right"
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <img
                                    src={poster}
                                    alt=""
                                    referrerPolicy="no-referrer"
                                    className="w-8 h-11 rounded object-cover shrink-0 bg-zinc-950"
                                  />
                                  <span className="font-bold text-white truncate">{titleStr}</span>
                                </div>
                                <span
                                  className={`text-[11px] px-3 py-1 rounded-lg font-bold shrink-0 ${
                                    alreadyAdded ? "bg-zinc-800 text-zinc-500" : "bg-[#FF1744] text-white"
                                  }`}
                                >
                                  {alreadyAdded ? "مضاف" : "+ إضافة"}
                                </span>
                              </button>
                            );
                          })
                        ) : (
                          <div className="py-4 text-center text-xs text-zinc-500">لا توجد نتائج مطابقة</div>
                        )}
                      </div>
                    )}

                    {customSliderAnime.length > 0 && (
                      <div className={`grid ${display.isCoverScreen ? "grid-cols-2" : "grid-cols-2 sm:grid-cols-3 md:grid-cols-5"} gap-2.5 pt-1`}>
                        {customSliderAnime.map((item: any, idx: number) => (
                          <div
                            key={`${item._id}-${idx}`}
                            className="theme-keep-dark relative rounded-xl overflow-hidden bg-zinc-900 aspect-[3/4]"
                          >
                            <img
                              src={item.posterUrl}
                              alt={item.title}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                            <div className="absolute inset-0 bg-gradient-to-t from-black via-black/30 to-transparent flex flex-col justify-end p-2">
                              <span className="absolute top-1.5 right-1.5 bg-yellow-500 text-black text-[10px] font-black px-1.5 py-0.5 rounded tabular-nums">
                                #{idx + 1}
                              </span>
                              <button
                                type="button"
                                onClick={() => setCustomSliderAnime((prev: any[]) => prev.filter((_, i) => i !== idx))}
                                className="absolute top-1.5 left-1.5 w-7 h-7 rounded-full bg-rose-600 text-white flex items-center justify-center text-sm cursor-pointer"
                              >
                                ×
                              </button>
                              <span className="text-[11px] font-bold text-white truncate">{item.title}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                <div>
                  <label className="block text-xs text-zinc-400 font-bold mb-1.5">
                    شريط الإعلان العلوي في رئيسية الأنمي (اتركه فارغاً لإخفائه)
                  </label>
                  <textarea
                    rows={2}
                    value={globalAnnouncement}
                    onChange={e => setGlobalAnnouncement(e.target.value)}
                    placeholder="اكتب إعلاناً عاماً ليظهر أعلى رئيسية الأنمي لجميع الزوار..."
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl p-3 text-xs text-white focus:outline-none focus:border-[#FF1744] resize-none"
                  />
                </div>
              </div>

              {/* SECTION B: MANGA & MANHWA HOME BANNER */}
              <div className="bg-app-surface rounded-2xl p-4 sm:p-5 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800/80 pb-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-purple-500/15 text-purple-400 flex items-center justify-center shrink-0">
                      <BookOpen size={18} />
                    </div>
                    <div>
                      <h2 className="text-sm font-black text-white">٢. البانر السينمائي — رئيسية المانجا والمانهوا</h2>
                      <p className="text-xs text-zinc-400 mt-0.5">
                        تحكم مستقل في شكل بانر القراءة، محتواه (رائج / مانهوا كورية / مانجا / مانها / مخصص)، وعدد الشرائح
                      </p>
                    </div>
                  </div>
                  <span className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-purple-500/15 text-purple-300 tabular-nums">
                    {mangaBannerLimit} شرائح · {mangaBannerSpeed}ث
                  </span>
                </div>

                {/* Manga Banner Style Visual Picker */}
                <div className="space-y-2">
                  <label className="block text-xs text-zinc-300 font-black">شكل البانر السينمائي للمانجا والمانهوا</label>
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
                    {(bannerStyleOptions || []).map((opt: any) => {
                      const active = mangaBannerStyle === opt.id;
                      return (
                        <button
                          key={`manga-style-${opt.id}`}
                          type="button"
                          onClick={() => setMangaBannerStyle(opt.id)}
                          className={`p-2.5 rounded-xl text-right transition cursor-pointer flex flex-col gap-2 ${
                            active
                              ? "bg-purple-500/10 border-purple-500 shadow-[0_0_0_1px_rgba(168,85,247,0.4)]"
                              : "bg-zinc-950/70 border-zinc-800 hover:border-zinc-700"
                          }`}
                        >
                          <BannerShapePreview styleId={opt.id} accent="manga" />
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-xs font-black text-white">{opt.label}</span>
                            {active && <Check size={14} className="text-purple-400 shrink-0" />}
                          </div>
                          <span className="text-[10px] text-zinc-400 leading-snug">{opt.description}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                  <div>
                    <label className="block text-xs text-zinc-400 font-bold mb-1.5">مصدر محتوى بانر المانجا</label>
                    <select
                      value={mangaSliderMode}
                      onChange={e => setMangaSliderMode(e.target.value as any)}
                      className="w-full min-h-[44px] bg-zinc-950 border border-zinc-800 rounded-xl px-3 text-xs text-white font-bold focus:outline-none focus:border-purple-500"
                    >
                      <option value="trending">الرائج الآن (جميع الأصول)</option>
                      <option value="latest">أحدث الفصول المضافة</option>
                      <option value="manhwa_kr">مانهوا كورية مميزة (KR)</option>
                      <option value="manga_jp">مانجا يابانية مميزة (JP)</option>
                      <option value="manhua_cn">مانها صينية مميزة (CN)</option>
                      <option value="custom">مخصص (اختيار يدوي)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs text-zinc-400 font-bold mb-1.5">عدد شرائح بانر المانجا (1 - 10)</label>
                    <div className="flex items-center gap-1.5 bg-zinc-950 rounded-xl p-1 min-h-[44px]">
                      <button
                        type="button"
                        onClick={() => setMangaBannerLimit(Math.max(1, Number(mangaBannerLimit) - 1))}
                        className="w-9 h-9 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-300 flex items-center justify-center cursor-pointer shrink-0"
                        aria-label="تقليل"
                      >
                        <Minus size={14} />
                      </button>
                      <select
                        value={mangaBannerLimit}
                        onChange={e => setMangaBannerLimit(Math.min(10, Math.max(1, Number(e.target.value))))}
                        className="flex-1 bg-transparent text-center text-xs text-white font-black tabular-nums focus:outline-none cursor-pointer"
                      >
                        {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => (
                          <option key={n} value={n} className="bg-zinc-900">
                            {n} {n === 1 ? "شريحة" : n === 2 ? "شريحتان" : "شرائح"}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => setMangaBannerLimit(Math.min(10, Number(mangaBannerLimit) + 1))}
                        className="w-9 h-9 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-300 flex items-center justify-center cursor-pointer shrink-0"
                        aria-label="زيادة"
                      >
                        <Plus size={14} />
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs text-zinc-400 font-bold mb-1.5">سرعة تبديل بانر المانجا (ث)</label>
                    <EditableNumberInput
                      min={2}
                      max={15}
                      value={mangaBannerSpeed}
                      onValueChange={setMangaBannerSpeed}
                      className="w-full min-h-[44px] bg-zinc-950 rounded-xl px-3 text-xs text-white font-bold tabular-nums focus:outline-none focus:border-purple-500"
                    />
                  </div>
                </div>

                {/* Custom Manga/Manhwa Picker */}
                {mangaSliderMode === "custom" && (
                  <div className="bg-zinc-950 rounded-2xl p-4 space-y-3.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-white tabular-nums">
                        الأعمال المختارة لبانر المانجا ({customMangaBanner.length} / {mangaBannerLimit})
                      </span>
                      {customMangaBanner.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setCustomMangaBanner([])}
                          className="text-xs text-rose-400 font-bold cursor-pointer"
                        >
                          مسح القائمة
                        </button>
                      )}
                    </div>

                    <div className="relative">
                      <Search size={15} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-zinc-500" />
                      <input
                        type="text"
                        value={mangaBannerSearchQuery}
                        onChange={e => setMangaBannerSearchQuery(e.target.value)}
                        placeholder="ابحث عن مانجا أو مانهوا لإضافتها إلى البانر..."
                        className="w-full min-h-[44px] bg-zinc-900 border border-zinc-800 rounded-xl pr-10 pl-3 text-xs text-white focus:outline-none focus:border-purple-500"
                      />
                    </div>

                    {mangaBannerSearchQuery.trim().length >= 2 && (
                      <div className="bg-zinc-900 rounded-xl max-h-56 overflow-y-auto divide-y divide-zinc-800/60">
                        {isSearchingMangaBanner ? (
                          <div className="py-4 text-center text-xs text-zinc-400">جاري البحث في مكتبة المانجا...</div>
                        ) : mangaBannerSearchResults.length > 0 ? (
                          mangaBannerSearchResults.map((mItem: any, mIdx: number) => {
                            const idStr = String(mItem._id || mItem.mangadexId || mIdx);
                            const alreadyAdded = customMangaBanner.some((a: any) => String(a._id) === idStr);
                            const poster = mItem.posterUrl || "";
                            const titleStr = mItem.title || "Manga";
                            return (
                              <button
                                type="button"
                                key={`manga-res-${idStr}-${mIdx}`}
                                onClick={() => {
                                  if (alreadyAdded) return;
                                  if (customMangaBanner.length >= 10) {
                                    notify("الحد الأقصى هو 10 شرائح", "error");
                                    return;
                                  }
                                  setCustomMangaBanner((prev: any[]) => [
                                    ...prev,
                                    {
                                      _id: idStr,
                                      title: titleStr,
                                      posterUrl: poster,
                                      rating: mItem.rating || undefined,
                                      originLabel: mItem.originLabel || "مانجا",
                                      chaptersCount: mItem.chaptersCount || null,
                                      status: mItem.status || "",
                                      genres: Array.isArray(mItem.genres) ? mItem.genres.slice(0, 3) : ["مانجا"],
                                    }
                                  ]);
                                  setMangaBannerSearchQuery("");
                                  setMangaBannerSearchResults([]);
                                }}
                                className="w-full min-h-[52px] p-2.5 hover:bg-zinc-800 flex items-center justify-between gap-2 text-xs cursor-pointer transition text-right"
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <img
                                    src={poster}
                                    alt=""
                                    referrerPolicy="no-referrer"
                                    className="w-8 h-11 rounded object-cover shrink-0 bg-zinc-950"
                                  />
                                  <div className="min-w-0">
                                    <span className="font-bold text-white truncate block">{titleStr}</span>
                                    <span className="text-[10px] text-purple-300 font-bold">
                                      {mItem.originLabel || "مانجا"}
                                    </span>
                                  </div>
                                </div>
                                <span
                                  className={`text-[11px] px-3 py-1 rounded-lg font-bold shrink-0 ${
                                    alreadyAdded ? "bg-zinc-800 text-zinc-500" : "bg-purple-600 text-white"
                                  }`}
                                >
                                  {alreadyAdded ? "مضاف" : "+ إضافة"}
                                </span>
                              </button>
                            );
                          })
                        ) : (
                          <div className="py-4 text-center text-xs text-zinc-500">لا توجد نتائج مطابقة</div>
                        )}
                      </div>
                    )}

                    {customMangaBanner.length > 0 && (
                      <div className={`grid ${display.isCoverScreen ? "grid-cols-2" : "grid-cols-2 sm:grid-cols-3 md:grid-cols-5"} gap-2.5 pt-1`}>
                        {customMangaBanner.map((item: any, idx: number) => (
                          <div
                            key={`${item._id}-${idx}`}
                            className="theme-keep-dark relative rounded-xl overflow-hidden bg-zinc-900 aspect-[3/4]"
                          >
                            <img
                              src={item.posterUrl}
                              alt={item.title}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                            <div className="absolute inset-0 bg-gradient-to-t from-black via-black/30 to-transparent flex flex-col justify-end p-2">
                              <span className="absolute top-1.5 right-1.5 bg-purple-500 text-white text-[10px] font-black px-1.5 py-0.5 rounded tabular-nums">
                                #{idx + 1}
                              </span>
                              <button
                                type="button"
                                onClick={() => setCustomMangaBanner((prev: any[]) => prev.filter((_, i) => i !== idx))}
                                className="absolute top-1.5 left-1.5 w-7 h-7 rounded-full bg-rose-600 text-white flex items-center justify-center text-sm cursor-pointer"
                              >
                                ×
                              </button>
                              <span className="text-[11px] font-bold text-white truncate">{item.title}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                <div>
                  <label className="block text-xs text-zinc-400 font-bold mb-1.5">
                    شريط الإعلان العلوي في رئيسية المانجا والمانهوا (اتركه فارغاً لإخفائه)
                  </label>
                  <textarea
                    rows={2}
                    value={mangaAnnouncement}
                    onChange={e => setMangaAnnouncement(e.target.value)}
                    placeholder="اكتب إعلاناً أو تنبيهاً ليظهر أعلى شاشة المانجا والمانهوا..."
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl p-3 text-xs text-white focus:outline-none focus:border-purple-500 resize-none"
                  />
                </div>
              </div>

              <button
                type="button"
                onClick={saveSliderSettings}
                disabled={isSavingSettings}
                className="w-full min-h-[48px] bg-[#FF1744] hover:bg-rose-600 text-white font-black rounded-xl text-sm transition cursor-pointer shadow-lg shadow-[#FF1744]/20"
              >
                {isSavingSettings ? "جاري الحفظ والمزامنة..." : "حفظ ونشر إعدادات البانرات للشاشتين"}
              </button>
            </div>
          )}

          {/* ============================================================
              SUB-TAB 1B: DUAL HOME SCREENS CONTROL
             ============================================================ */}
          {platformSubTab === "homes" && (
            <div className="space-y-5">
              {/* Main Dual-Home Toggles & Default Landing */}
              <div className="bg-app-surface rounded-2xl p-4 sm:p-5 space-y-5">
                <div className="border-b border-zinc-800/80 pb-3">
                  <h2 className="text-sm font-black text-white">إدارة الشاشتين الرئيسيتين (الأنمي والمانجا)</h2>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    تحديد الشاشة الافتراضية للزوار الجدد، وتفعيل أو إيقاف أي من الشاشتين وأقسامهما الداخلية لحظياً
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                  {/* Default Visitor Home */}
                  <div className="bg-zinc-950 rounded-2xl p-4 space-y-2.5">
                    <span className="text-xs font-black text-white block">الشاشة الافتراضية للزوار الجدد</span>
                    <p className="text-[11px] text-zinc-400">تُطبق لمن لم يحدد شاشة مفضلة من جهازه بعد</p>
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <button
                        type="button"
                        disabled={!dualHomeConfig.enableAnimeHome}
                        onClick={() =>
                          setDualHomeConfig((prev: DualHomeConfig) => ({ ...prev, defaultVisitorHome: "anime" }))
                        }
                        className={`min-h-[42px] rounded-xl text-xs font-black transition cursor-pointer disabled:opacity-40 ${
                          dualHomeConfig.defaultVisitorHome === "anime"
                            ? "bg-[#FF1744]/15 border-[#FF1744] text-white"
                            : "bg-zinc-900 border-zinc-800 text-zinc-400"
                        }`}
                      >
                        رئيسية الأنمي
                      </button>
                      <button
                        type="button"
                        disabled={!dualHomeConfig.enableMangaHome}
                        onClick={() =>
                          setDualHomeConfig((prev: DualHomeConfig) => ({ ...prev, defaultVisitorHome: "manga" }))
                        }
                        className={`min-h-[42px] rounded-xl text-xs font-black transition cursor-pointer disabled:opacity-40 ${
                          dualHomeConfig.defaultVisitorHome === "manga"
                            ? "bg-purple-500/15 border-purple-500 text-white"
                            : "bg-zinc-900 border-zinc-800 text-zinc-400"
                        }`}
                      >
                        رئيسية المانجا
                      </button>
                    </div>
                  </div>

                  {/* Enable Anime Home Switch */}
                  <label className="bg-zinc-950 rounded-2xl p-4 flex items-center justify-between gap-3 cursor-pointer">
                    <div>
                      <span className="text-xs font-black text-white flex items-center gap-1.5">
                        <Tv size={15} className="text-[#FF1744]" />
                        <span>تفعيل شاشة الأنمي</span>
                      </span>
                      <span className="text-[11px] text-zinc-400 block mt-1">
                        إظهار رئيسية الأنمي والحلقات والجدول
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={dualHomeConfig.enableAnimeHome}
                      onChange={e => {
                        const checked = e.target.checked;
                        if (!checked && !dualHomeConfig.enableMangaHome) {
                          notify("يجب أن تبقى شاشة رئيسية واحدة على الأقل مفعلة", "error");
                          return;
                        }
                        setDualHomeConfig((prev: DualHomeConfig) => ({
                          ...prev,
                          enableAnimeHome: checked,
                          defaultVisitorHome: !checked ? "manga" : prev.defaultVisitorHome,
                        }));
                      }}
                      className="w-5 h-5 accent-[#FF1744] rounded cursor-pointer shrink-0"
                    />
                  </label>

                  {/* Enable Manga Home Switch */}
                  <label className="bg-zinc-950 rounded-2xl p-4 flex items-center justify-between gap-3 cursor-pointer">
                    <div>
                      <span className="text-xs font-black text-white flex items-center gap-1.5">
                        <BookOpen size={15} className="text-purple-400" />
                        <span>تفعيل شاشة المانجا والمانهوا</span>
                      </span>
                      <span className="text-[11px] text-zinc-400 block mt-1">
                        إتاحة التبديل عبر شعار اوتاكو MOD لرئيسية المانجا
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={dualHomeConfig.enableMangaHome}
                      onChange={e => {
                        const checked = e.target.checked;
                        if (!checked && !dualHomeConfig.enableAnimeHome) {
                          notify("يجب أن تبقى شاشة رئيسية واحدة على الأقل مفعلة", "error");
                          return;
                        }
                        setDualHomeConfig((prev: DualHomeConfig) => ({
                          ...prev,
                          enableMangaHome: checked,
                          defaultVisitorHome: !checked ? "anime" : prev.defaultVisitorHome,
                        }));
                      }}
                      className="w-5 h-5 accent-purple-500 rounded cursor-pointer shrink-0"
                    />
                  </label>
                </div>

                {/* Section Visibility Controls Side-by-Side */}
                <div
                  className="grid grid-cols-1 lg:grid-cols-2 gap-4"
                  style={display.isBookPosture ? { gap: "var(--fold-hinge-gap, 24px)" } : undefined}
                >
                  {/* Anime Home Sections */}
                  <div className="bg-zinc-950 rounded-2xl p-4 space-y-3">
                    <div className="flex items-center gap-2 border-b border-zinc-800 pb-2.5">
                      <Eye size={15} className="text-[#FF1744]" />
                      <h3 className="text-xs font-black text-white">أقسام شاشة الأنمي الرئيسية</h3>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {(
                        [
                          { key: "pinnedWorks", label: "الأعمال المثبّتة" },
                          { key: "continueWatching", label: "استكمال المشاهدة" },
                          { key: "latestEpisodes", label: "أحدث الحلقات" },
                          { key: "trending", label: "الأكثر رواجاً" },
                          { key: "currentSeason", label: "أنميات الموسم الحالي" },
                          { key: "topAnime", label: "الأعلى تقييماً" },
                          { key: "movies", label: "أفلام الأنمي" },
                          { key: "dubbedAnime", label: "الأنميات المدبلجة" },
                          { key: "schedule", label: "جدول البث الأسبوعي" },
                          { key: "quotes", label: "اقتباسات الأنمي اليومية" },
                        ] as const
                      ).map(sec => (
                        <label
                          key={sec.key}
                          className="min-h-[44px] px-3 py-2 rounded-xl bg-zinc-900/70 flex items-center justify-between gap-2 cursor-pointer hover:border-zinc-700"
                        >
                          <span className="text-xs font-bold text-zinc-200">{sec.label}</span>
                          <input
                            type="checkbox"
                            checked={dualHomeConfig.animeSections[sec.key] !== false}
                            onChange={e =>
                              setDualHomeConfig((prev: DualHomeConfig) => ({
                                ...prev,
                                animeSections: {
                                  ...prev.animeSections,
                                  [sec.key]: e.target.checked,
                                },
                              }))
                            }
                            className="w-4 h-4 accent-[#FF1744] rounded cursor-pointer shrink-0"
                          />
                        </label>
                      ))}
                    </div>
                  </div>

                  {/* Manga Home Sections */}
                  <div className="bg-zinc-950 rounded-2xl p-4 space-y-3">
                    <div className="flex items-center gap-2 border-b border-zinc-800 pb-2.5">
                      <Eye size={15} className="text-purple-400" />
                      <h3 className="text-xs font-black text-white">أقسام شاشة المانجا والمانهوا</h3>
                    </div>
                    <div className="space-y-2">
                      {(
                        [
                          { key: "pinnedWorks", label: "الأعمال المثبّتة" },
                          { key: "continueReading", label: "استكمال القراءة" },
                          { key: "latestChapters", label: "أحدث الفصول" },
                          { key: "trending", label: "الأكثر قراءة ورواجاً" },
                          { key: "latestCatalog", label: "كتالوج المانجا والمانهوا" },
                        ] as const
                      ).map(sec => (
                        <label
                          key={sec.key}
                          className="min-h-[46px] px-3.5 py-2.5 rounded-xl bg-zinc-900/70 flex items-center justify-between gap-2 cursor-pointer hover:border-purple-500/40"
                        >
                          <span className="text-xs font-bold text-zinc-200">{sec.label}</span>
                          <input
                            type="checkbox"
                            checked={dualHomeConfig.mangaSections[sec.key] !== false}
                            onChange={e =>
                              setDualHomeConfig((prev: DualHomeConfig) => ({
                                ...prev,
                                mangaSections: {
                                  ...prev.mangaSections,
                                  [sec.key]: e.target.checked,
                                },
                              }))
                            }
                            className="w-4 h-4 accent-purple-500 rounded cursor-pointer shrink-0"
                          />
                        </label>
                      ))}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={saveSliderSettings}
                  disabled={isSavingSettings}
                  className="w-full min-h-[48px] bg-[#FF1744] hover:bg-rose-600 text-white font-black rounded-xl text-sm transition cursor-pointer shadow-lg shadow-[#FF1744]/20"
                >
                  {isSavingSettings ? "جاري الحفظ والمزامنة..." : "حفظ ونشر إعدادات الشاشتين الرئيسيتين"}
                </button>
              </div>
            </div>
          )}

          {/* ============================================================
              SUB-TAB 2: ANIME CURATION
             ============================================================ */}
          {platformSubTab === "curation" && (() => {
            const isMangaMode = curationMediaType === "manga";
            const activePinnedList: any[] = isMangaMode ? (pinnedMangaList || []) : (pinnedAnimeList || []);
            const activeHiddenList: any[] = isMangaMode ? (hiddenMangaList || []) : (hiddenAnimeList || []);
            const activeTagValue = isMangaMode ? (pinChapterInput ?? "") : (pinEpisodeInput ?? "");
            const setActiveTagValue = isMangaMode ? setPinChapterInput : setPinEpisodeInput;
            const persistActive = (nextPinned: any[], nextHidden: any[]) => {
              if (isMangaMode) {
                setPinnedMangaList(nextPinned);
                setHiddenMangaList(nextHidden);
                saveMangaCuration(nextPinned, nextHidden);
              } else {
                setPinnedAnimeList(nextPinned);
                setHiddenAnimeList(nextHidden);
                saveAnimeCuration(nextPinned, nextHidden);
              }
            };

            return (
              <div className="bg-app-surface rounded-2xl p-4 sm:p-5 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-zinc-800/80 pb-3">
                  <div>
                    <h2 className="text-sm font-black text-white">تثبيت وإخفاء الأعمال (الأنمي والمانجا والمانهوا)</h2>
                    <p className="text-xs text-zinc-400 mt-0.5">
                      تظهر الأعمال المثبّتة في قسم مستقل باسم «أعمال مثبّتة» على الشاشة الرئيسية الخاصة بها، وتُزال الأعمال المخفية من جميع قوائم العرض.
                    </p>
                  </div>
                  <div className="inline-flex rounded-xl bg-zinc-950 p-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setCurationMediaType("anime");
                        setCurationSearchQuery("");
                        setCurationSearchResults([]);
                      }}
                      className={`min-h-[38px] px-4 rounded-lg text-xs font-black transition cursor-pointer ${
                        !isMangaMode
                          ? "bg-[#FF1744] text-white shadow"
                          : "text-zinc-400 hover:text-white"
                      }`}
                    >
                      أنمي ({(pinnedAnimeList || []).length})
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCurationMediaType("manga");
                        setCurationSearchQuery("");
                        setCurationSearchResults([]);
                      }}
                      className={`min-h-[38px] px-4 rounded-lg text-xs font-black transition cursor-pointer ${
                        isMangaMode
                          ? "bg-purple-600 text-white shadow"
                          : "text-zinc-400 hover:text-white"
                      }`}
                    >
                      مانجا ومانهوا ({(pinnedMangaList || []).length})
                    </button>
                  </div>
                </div>

                {/* Search & Action Bar */}
                <div className="bg-zinc-950 rounded-2xl p-4 space-y-3">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                    <div className="md:col-span-2 relative">
                      <Search size={15} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-zinc-500" />
                      <input
                        type="text"
                        value={curationSearchQuery}
                        onChange={e => setCurationSearchQuery(e.target.value)}
                        placeholder={
                          isMangaMode
                            ? "ابحث عن مانجا أو مانهوا بالعربية أو الإنجليزية..."
                            : "ابحث عن الأنمي بالعربية أو الإنجليزية..."
                        }
                        className="w-full min-h-[44px] bg-zinc-900 border border-zinc-800 rounded-xl pr-10 pl-3 text-xs text-white focus:outline-none focus:border-[#FF1744]"
                      />
                    </div>
                    <div>
                      <input
                        type="text"
                        value={activeTagValue}
                        onChange={e => setActiveTagValue(e.target.value)}
                        placeholder={
                          isMangaMode
                            ? "وسم الفصل أو الشارة (مثال: مميز أو فصل 120)"
                            : "وسم الحلقة أو الشارة (مثال: 12 أو جديد)"
                        }
                        className="w-full min-h-[44px] bg-zinc-900 border border-zinc-800 rounded-xl px-3 text-xs text-white focus:outline-none focus:border-[#FF1744]"
                      />
                    </div>
                  </div>

                  {curationSearchQuery.trim().length >= 2 && (
                    <div className="bg-zinc-900 rounded-xl max-h-60 overflow-y-auto divide-y divide-zinc-800/60">
                      {isSearchingCurationAnime ? (
                        <div className="py-4 text-center text-xs text-zinc-400">جاري البحث...</div>
                      ) : curationSearchResults.length > 0 ? (
                        curationSearchResults.map((workItem: any, cIdx: number) => {
                          const workIdStr = String(workItem._id || workItem.mal_id || workItem.id || cIdx);
                          const poster =
                            workItem.posterUrl ||
                            workItem.coverUrl ||
                            workItem.images?.jpg?.large_image_url ||
                            workItem.images?.jpg?.image_url ||
                            "";
                          const titleStr = workItem.title || workItem.titleAr || workItem.title_english || "Work";
                          const isPinned = activePinnedList.some(p => String(p._id) === workIdStr);
                          const isHidden = activeHiddenList.some(h => String(h._id) === workIdStr);

                          return (
                            <div
                              key={`curation-res-${curationMediaType}-${workIdStr}-${cIdx}`}
                              className="p-2.5 hover:bg-zinc-800/60 flex items-center justify-between gap-2 text-xs transition"
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <img
                                  src={poster}
                                  alt=""
                                  referrerPolicy="no-referrer"
                                  className="w-8 h-11 rounded object-cover shrink-0 bg-zinc-950"
                                />
                                <div className="min-w-0">
                                  <span className="font-bold text-white truncate block">{titleStr}</span>
                                  {isMangaMode && workItem.originLabel && (
                                    <span className="text-[10px] text-purple-300 font-bold">{workItem.originLabel}</span>
                                  )}
                                </div>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  disabled={isPinned}
                                  onClick={() => {
                                    const tag = activeTagValue.trim() || undefined;
                                    const newEntry = isMangaMode
                                      ? {
                                          _id: workIdStr,
                                          title: titleStr,
                                          posterUrl: poster,
                                          originLabel: workItem.originLabel || undefined,
                                          pinnedBadge: tag,
                                        }
                                      : {
                                          _id: workIdStr,
                                          title: titleStr,
                                          posterUrl: poster,
                                          pinnedEpisode: tag,
                                        };
                                    const nextPinned = [...activePinnedList, newEntry];
                                    setActiveTagValue("مُثبت");
                                    setCurationSearchQuery("");
                                    persistActive(nextPinned, activeHiddenList);
                                  }}
                                  className="min-h-[38px] px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-[11px] font-bold cursor-pointer transition"
                                >
                                  {isPinned ? "مُثبت" : "تثبيت"}
                                </button>
                                <button
                                  type="button"
                                  disabled={isHidden}
                                  onClick={() => {
                                    const nextHidden = [
                                      ...activeHiddenList,
                                      {
                                        _id: workIdStr,
                                        title: titleStr,
                                        posterUrl: poster,
                                      },
                                    ];
                                    setCurationSearchQuery("");
                                    persistActive(activePinnedList, nextHidden);
                                  }}
                                  className="min-h-[38px] px-3 rounded-lg bg-rose-600/20 hover:bg-rose-600/35 disabled:opacity-40 text-rose-300 text-[11px] font-bold cursor-pointer transition"
                                >
                                  {isHidden ? "مخفي" : "إخفاء"}
                                </button>
                              </div>
                            </div>
                          );
                        })
                      ) : (
                        <div className="py-4 text-center text-xs text-zinc-500">لا توجد نتائج مطابقة</div>
                      )}
                    </div>
                  )}
                </div>

                {/* Pinned & Hidden Lists Side-by-Side (Book-posture safe) */}
                <div
                  className="grid grid-cols-1 lg:grid-cols-2 gap-4"
                  style={display.isBookPosture ? { gap: "var(--fold-hinge-gap, 24px)" } : undefined}
                >
                  {/* Pinned List */}
                  <div className="bg-zinc-950/70 rounded-2xl p-4 space-y-3">
                    <div className="flex items-center justify-between border-b border-zinc-800 pb-2.5">
                      <span className="text-xs font-black text-emerald-400 flex items-center gap-1.5 tabular-nums">
                        <Pin size={14} />
                        <span>{isMangaMode ? "مانجا ومانهوا مثبتة" : "أنميات مثبتة"} ({activePinnedList.length})</span>
                      </span>
                    </div>
                    {activePinnedList.length === 0 ? (
                      <div className="py-8 text-center text-zinc-500 text-xs">
                        {isMangaMode ? "لا توجد أعمال مانجا أو مانهوا مثبتة حالياً" : "لا توجد أنميات مثبتة حالياً"}
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {activePinnedList.map((item, idx) => (
                          <div
                            key={`${curationMediaType}-pin-${item._id}-${idx}`}
                            className="bg-zinc-900/80 rounded-xl p-2.5 flex items-center justify-between gap-2"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <img
                                src={item.posterUrl}
                                alt=""
                                referrerPolicy="no-referrer"
                                className="w-8 h-11 rounded object-cover shrink-0 bg-zinc-950"
                              />
                              <div className="min-w-0">
                                <span className="text-xs font-bold text-white truncate block">{item.title}</span>
                                <span className="text-[11px] text-emerald-400 font-bold">
                                  {isMangaMode
                                    ? `وسم: ${item.pinnedBadge || "مُثبت"}`
                                    : `حلقة: ${item.pinnedEpisode || "مُثبت"}`}
                                </span>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                const next = activePinnedList.filter((_, i) => i !== idx);
                                persistActive(next, activeHiddenList);
                              }}
                              className="min-h-[38px] px-3 rounded-lg bg-zinc-800 hover:bg-rose-500/20 text-zinc-300 hover:text-rose-400 text-[11px] font-bold cursor-pointer shrink-0"
                            >
                              إلغاء التثبيت
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Hidden List */}
                  <div className="bg-zinc-950/70 rounded-2xl p-4 space-y-3">
                    <div className="flex items-center justify-between border-b border-zinc-800 pb-2.5">
                      <span className="text-xs font-black text-rose-400 flex items-center gap-1.5 tabular-nums">
                        <EyeOff size={14} />
                        <span>{isMangaMode ? "مانجا ومانهوا مخفية" : "أنميات مخفية"} ({activeHiddenList.length})</span>
                      </span>
                    </div>
                    {activeHiddenList.length === 0 ? (
                      <div className="py-8 text-center text-zinc-500 text-xs">
                        {isMangaMode ? "لا توجد أعمال مانجا أو مانهوا مخفية حالياً" : "لا توجد أنميات مخفية حالياً"}
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {activeHiddenList.map((item, idx) => (
                          <div
                            key={`${curationMediaType}-hide-${item._id}-${idx}`}
                            className="bg-zinc-900/80 rounded-xl p-2.5 flex items-center justify-between gap-2"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <img
                                src={item.posterUrl}
                                alt=""
                                referrerPolicy="no-referrer"
                                className="w-8 h-11 rounded object-cover shrink-0 bg-zinc-950 opacity-60"
                              />
                              <span className="text-xs font-bold text-zinc-300 truncate">{item.title}</span>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                const next = activeHiddenList.filter((_, i) => i !== idx);
                                persistActive(activePinnedList, next);
                              }}
                              className="min-h-[38px] px-3 rounded-lg bg-zinc-800 hover:bg-emerald-500/20 text-zinc-300 hover:text-emerald-400 text-[11px] font-bold cursor-pointer shrink-0"
                            >
                              إظهار مجدداً
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })()}

          {/* ============================================================
              SUB-TAB 3: ADS, REWARDS ("ادعم التطبيق") & TELEGRAM LINKS
             ============================================================ */}
          {platformSubTab === "links_ads" && (
            <div className="space-y-6">
              {/* Quiet unboxed summary strip */}
              <div className={`grid ${display.isCoverScreen ? "grid-cols-2" : "grid-cols-2 lg:grid-cols-4"} gap-4 py-3 border-b border-white/10`}>
                <div>
                  <span className="text-[11px] text-zinc-400 block">مشاهدات اليوم</span>
                  <span className="text-xl font-black text-amber-400 font-mono tabular-nums">
                    {adStatsData.dailyViews?.[todayKey] || 0}
                  </span>
                </div>
                <div>
                  <span className="text-[11px] text-zinc-400 block">إجمالي المشاهدات</span>
                  <span className="text-xl font-black text-white font-mono tabular-nums">
                    {(adStatsData.totalViews || 0).toLocaleString()}
                  </span>
                </div>
                <div>
                  <span className="text-[11px] text-zinc-400 block">كوينز موزعة</span>
                  <span className="text-xl font-black text-emerald-400 font-mono tabular-nums">
                    {(adStatsData.totalCoinsDistributed || 0).toLocaleString()}
                  </span>
                </div>
                <div>
                  <span className="text-[11px] text-zinc-400 block">خبرة (XP) موزعة</span>
                  <span className="text-xl font-black text-sky-400 font-mono tabular-nums">
                    {(adStatsData.totalXpDistributed || 0).toLocaleString()}
                  </span>
                </div>
              </div>

              {/* Clean inner navigation for Ads & Links */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-1 p-1 bg-app-surface rounded-xl overflow-x-auto hide-scrollbar">
                  {[
                    { id: "startio" as const, label: "Start.io والمواقع" },
                    { id: "rewards" as const, label: "المكافآت" },
                    { id: "fallback" as const, label: "البدائل والفيديو" },
                    { id: "links" as const, label: "روابط الدعم" },
                  ].map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setAdsSubTab(item.id)}
                      className={`min-h-[38px] px-3.5 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 transition cursor-pointer ${
                        adsSubTab === item.id
                          ? "bg-white/12 text-white"
                          : "text-zinc-400 hover:text-zinc-200"
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => setIsPreviewingAd(true)}
                  className="min-h-[40px] px-4 rounded-xl bg-white/8 hover:bg-white/12 text-amber-300 text-xs font-bold flex items-center gap-2 cursor-pointer transition shrink-0"
                >
                  <PlayCircle size={15} />
                  <span>معاينة الإعلان</span>
                </button>
              </div>

              {/* PANEL 1: Start.io Master & Per-Location Controls */}
              {adsSubTab === "startio" && (
                <div className="bg-app-surface rounded-2xl p-5 sm:p-6 space-y-6">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-white/10">
                    <div className="space-y-1">
                      <h2 className="text-sm font-black text-white">إعلانات Start.io الافتراضية</h2>
                      <p className="text-xs text-zinc-400">
                        تحكم بمعرّف التطبيق ومكان ظهور كل إعلان — دون نافذة موافقة تلقائية عند التشغيل
                      </p>
                    </div>
                    <label className="inline-flex items-center gap-2.5 cursor-pointer text-xs font-black text-white shrink-0">
                      <input
                        type="checkbox"
                        checked={startIoEnabled !== false}
                        onChange={e => setStartIoEnabled?.(e.target.checked)}
                        className="w-5 h-5 accent-sky-500 rounded cursor-pointer"
                      />
                      <span>{startIoEnabled !== false ? "Start.io مفعّل" : "Start.io متوقف"}</span>
                    </label>
                  </div>

                  <div className="max-w-sm">
                    <label className="block text-xs text-zinc-300 font-bold mb-1.5">
                      معرّف تطبيق Start.io (App ID)
                    </label>
                    <input
                      type="text"
                      dir="ltr"
                      value={startIoAppId ?? "211900287"}
                      onChange={e => setStartIoAppId?.(e.target.value.replace(/[^0-9a-zA-Z_-]/g, ""))}
                      placeholder="211900287"
                      className="w-full min-h-[44px] bg-zinc-950 rounded-xl px-3.5 text-xs text-white font-mono focus:outline-none focus:ring-1 focus:ring-sky-400"
                    />
                  </div>

                  {/* Grouped clean placement rows with hairline dividers */}
                  <div className={`space-y-1 divide-y divide-white/8 ${startIoEnabled === false ? "opacity-55" : ""}`}>
                    {[
                      {
                        groupTitle: "إعلان فتح التطبيق",
                        groupHint: "مرة واحدة يومياً بعد تجاوز الترحيب والأذونات",
                        enabled: startIoAppOpenEnabled !== false,
                        onToggleGroup: (v: boolean) => setStartIoAppOpenEnabled?.(v),
                        locations: [
                          { key: "appOpenLaunch", label: "عند فتح التطبيق" },
                        ],
                      },
                      {
                        groupTitle: "البانر الأصلي (Native)",
                        groupHint: "شريحة مدمجة داخل البانر الرئيسي بوسم «إعلان»",
                        enabled: startIoBannerEnabled !== false,
                        onToggleGroup: (v: boolean) => setStartIoBannerEnabled?.(v),
                        locations: [
                          { key: "bannerHomeAnime", label: "الرئيسية (الأنمي)" },
                          { key: "bannerMangaHub", label: "واجهة المانجا" },
                        ],
                      },
                      {
                        groupTitle: "الإعلان البيني (Interstitial)",
                        groupHint: "يظهر عند الرجوع فقط بمهلة 3 دقائق ولا يقطع المشاهدة",
                        enabled: startIoInterstitialEnabled !== false,
                        onToggleGroup: (v: boolean) => setStartIoInterstitialEnabled?.(v),
                        locations: [
                          { key: "interstitialExitEpisode", label: "بعد مشغل الحلقات" },
                          { key: "interstitialExitManga", label: "بعد قارئ المانجا" },
                        ],
                      },
                      {
                        groupTitle: "الفيديو بمكافأة (Rewarded)",
                        groupHint: "اختياري للمستخدم مقابل كوينز وخبرة أو تجربة 24 ساعة",
                        enabled: startIoRewardedEnabled !== false,
                        onToggleGroup: (v: boolean) => setStartIoRewardedEnabled?.(v),
                        locations: [
                          { key: "rewardedSupportPortal", label: "بوابة الدعم" },
                          { key: "rewardedStoreTrial", label: "المتجر (تجربة 24 ساعة)" },
                        ],
                      },
                    ].map((group) => (
                      <div key={group.groupTitle} className="py-4 first:pt-1 last:pb-0 space-y-3">
                        <div className="flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <h3 className="text-xs font-black text-white">{group.groupTitle}</h3>
                            <p className="text-[11px] text-zinc-400 mt-0.5">{group.groupHint}</p>
                          </div>
                          <label className="inline-flex items-center gap-2 cursor-pointer text-[11px] font-bold text-zinc-300 shrink-0">
                            <input
                              type="checkbox"
                              checked={group.enabled}
                              onChange={e => group.onToggleGroup(e.target.checked)}
                              className="w-4 h-4 accent-sky-500 rounded cursor-pointer"
                            />
                            <span>{group.enabled ? "مفعّل" : "موقوف"}</span>
                          </label>
                        </div>

                        <div className={`flex flex-wrap gap-x-8 gap-y-2.5 pr-1 ${!group.enabled ? "opacity-50" : ""}`}>
                          {group.locations.map((loc) => {
                            const checked = startIoPlacements?.[loc.key] !== false;
                            return (
                              <label
                                key={loc.key}
                                className="inline-flex items-center gap-2.5 cursor-pointer text-xs font-semibold text-zinc-200 min-h-[36px]"
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={(e) => {
                                    const val = e.target.checked;
                                    setStartIoPlacements?.((prev: any) => ({
                                      appOpenLaunch: prev?.appOpenLaunch !== false,
                                      bannerHomeAnime: prev?.bannerHomeAnime !== false,
                                      bannerMangaHub: prev?.bannerMangaHub !== false,
                                      interstitialExitEpisode: prev?.interstitialExitEpisode !== false,
                                      interstitialExitManga: prev?.interstitialExitManga !== false,
                                      rewardedSupportPortal: prev?.rewardedSupportPortal !== false,
                                      rewardedStoreTrial: prev?.rewardedStoreTrial !== false,
                                      [loc.key]: val,
                                    }));
                                  }}
                                  className="w-4 h-4 accent-emerald-500 rounded cursor-pointer"
                                />
                                <span>{loc.label}</span>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* PANEL 2: Rewards & Ad Behavior */}
              {adsSubTab === "rewards" && (
                <div className="bg-app-surface rounded-2xl p-5 sm:p-6 space-y-6">
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
                    <div>
                      <label className="block text-xs text-zinc-400 font-bold mb-1.5">المدة (ث)</label>
                      <EditableNumberInput
                        min={30}
                        max={90}
                        value={stayTime}
                        onValueChange={setStayTime}
                        className="w-full min-h-[44px] bg-zinc-950 rounded-xl px-3 text-xs text-white font-bold text-center tabular-nums focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-amber-400 font-bold mb-1.5">الكوينز</label>
                      <EditableNumberInput
                        min={5}
                        max={500}
                        value={adRewardCoins}
                        onValueChange={setAdRewardCoins}
                        className="w-full min-h-[44px] bg-zinc-950 rounded-xl px-3 text-xs text-amber-400 font-bold text-center tabular-nums focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-sky-400 font-bold mb-1.5">الخبرة (XP)</label>
                      <EditableNumberInput
                        min={10}
                        max={1000}
                        value={adRewardXp}
                        onValueChange={setAdRewardXp}
                        className="w-full min-h-[44px] bg-zinc-950 rounded-xl px-3 text-xs text-sky-400 font-bold text-center tabular-nums focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-emerald-400 font-bold mb-1.5">الحد اليومي</label>
                      <EditableNumberInput
                        min={1}
                        max={100}
                        value={adDailyLimit}
                        onValueChange={setAdDailyLimit}
                        className="w-full min-h-[44px] bg-zinc-950 rounded-xl px-3 text-xs text-emerald-400 font-bold text-center tabular-nums focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-zinc-400 font-bold mb-1.5">فاصل الأمان (ث)</label>
                      <EditableNumberInput
                        min={5}
                        max={120}
                        value={adCooldownSeconds}
                        onValueChange={setAdCooldownSeconds}
                        className="w-full min-h-[44px] bg-zinc-950 rounded-xl px-3 text-xs text-zinc-200 font-bold text-center tabular-nums focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="divide-y divide-white/8 border-t border-white/10">
                    <label className="flex items-center justify-between gap-4 py-3.5 cursor-pointer">
                      <div>
                        <span className="text-xs font-bold text-white block">زر زيارة اختيارية للراعي مع الفيديو</span>
                        <span className="text-[11px] text-zinc-400 block mt-0.5">يُبقي العدّاد داخل التطبيق دون خروج إجباري</span>
                      </div>
                      <input
                        type="checkbox"
                        checked={requireClickVerification}
                        onChange={e => setRequireClickVerification(e.target.checked)}
                        className="w-4.5 h-4.5 accent-[#FF1744] rounded cursor-pointer shrink-0"
                      />
                    </label>

                    <label className="flex items-center justify-between gap-4 py-3.5 cursor-pointer">
                      <div>
                        <span className="text-xs font-bold text-white block">تجربة مظاهر المتجر 24 ساعة بإعلان</span>
                        <span className="text-[11px] text-zinc-400 block mt-0.5">تتيح تجربة العناصر مجاناً ليوم واحد بعد إعلان اختياري</span>
                      </div>
                      <input
                        type="checkbox"
                        checked={Boolean(enableAdCosmeticTrials)}
                        onChange={e => setEnableAdCosmeticTrials(e.target.checked)}
                        className="w-4.5 h-4.5 accent-amber-400 rounded cursor-pointer shrink-0"
                      />
                    </label>

                    <label className="flex items-center justify-between gap-4 py-3.5 pb-0 cursor-pointer">
                      <div>
                        <span className="text-xs font-bold text-white block">عرض بطاقة VIP وطلبات المتجر في الدعم</span>
                        <span className="text-[11px] text-zinc-400 block mt-0.5">تعريف الأعضاء بمزايا VIP الداعمة وطلب عناصر مخصصة</span>
                      </div>
                      <input
                        type="checkbox"
                        checked={Boolean(enableVipShowcase)}
                        onChange={e => setEnableVipShowcase(e.target.checked)}
                        className="w-4.5 h-4.5 accent-amber-400 rounded cursor-pointer shrink-0"
                      />
                    </label>
                  </div>
                </div>
              )}

              {/* PANEL 3: Web / Fallback & Remote Adsterra Sources */}
              {adsSubTab === "fallback" && (
                <div className="bg-app-surface rounded-2xl p-5 sm:p-6 space-y-5">
                  {remoteAdsConfig && setRemoteAdsConfig && (
                    <div className="rounded-2xl bg-zinc-950/85 p-4 sm:p-5 space-y-4 border border-amber-500/20">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h3 className="text-sm font-black text-white">
                            إدارة الإعلانات عن بُعد (Adsterra / أي مزوّد)
                          </h3>
                          <p className="text-[11px] text-zinc-400 mt-0.5">
                            أي تعديل أو تبديل مزوّد هنا يُطبّق فوراً على التطبيق بدون إعادة بناء الـ APK
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setRemoteAdsConfig((prev: any) => ({
                              ...prev,
                              enabled: !prev.enabled,
                            }))
                          }
                          className={`px-3.5 py-2 rounded-xl text-xs font-black transition cursor-pointer ${
                            remoteAdsConfig.enabled
                              ? "bg-emerald-500/20 text-emerald-300"
                              : "bg-zinc-800 text-zinc-400"
                          }`}
                        >
                          {remoteAdsConfig.enabled ? "مفعّل" : "متوقف"}
                        </button>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                        <div>
                          <label className="block text-xs text-zinc-300 font-bold mb-1.5">
                            مزوّد الإعلانات النشط
                          </label>
                          <select
                            value={remoteAdsConfig.provider}
                            onChange={e =>
                              setRemoteAdsConfig((prev: any) => ({
                                ...prev,
                                provider: e.target.value,
                                enabled: e.target.value !== "off",
                              }))
                            }
                            className="w-full min-h-[42px] bg-zinc-900 rounded-xl px-3 text-xs text-white font-bold focus:outline-none focus:ring-1 focus:ring-amber-500"
                          >
                            <option value="adsterra">Adsterra / أكواد الويب عن بُعد (الحالي)</option>
                            <option value="hybrid">هجين: Start.io أولاً ثم Adsterra</option>
                            <option value="startio">Start.io فقط</option>
                            <option value="custom">أكواد مزوّد مخصّص</option>
                            <option value="off">إيقاف كل الإعلانات مؤقتاً</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs text-zinc-300 font-bold mb-1.5">
                            نطاق إطار الإعلان (الدومين المسجّل بالشبكة)
                          </label>
                          <input
                            type="text"
                            dir="ltr"
                            value={remoteAdsConfig.frameOrigin || ""}
                            onChange={e =>
                              setRemoteAdsConfig((prev: any) => ({
                                ...prev,
                                frameOrigin: e.target.value,
                              }))
                            }
                            placeholder="https://mod.z-mod342.workers.dev"
                            className="w-full min-h-[42px] bg-zinc-900 rounded-xl px-3 text-xs text-white font-mono focus:outline-none"
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        {[
                          { key: "homeBanner", label: "بانر الرئيسية 320×50" },
                          { key: "mangaBanner", label: "بانر المانجا 320×50" },
                          { key: "homeNative", label: "إعلان Native وسط الرئيسية" },
                          { key: "communityFeed", label: "إعلان داخل المنشورات" },
                          { key: "rewardedModal", label: "إعلان المكافأة 300×250" },
                          { key: "dailyAppOpenVideo", label: "فيديو الدخول اليومي (VAST)" },
                        ].map(p => {
                          const on = remoteAdsConfig.placements?.[p.key] !== false;
                          return (
                            <button
                              key={p.key}
                              type="button"
                              onClick={() =>
                                setRemoteAdsConfig((prev: any) => ({
                                  ...prev,
                                  placements: {
                                    ...prev.placements,
                                    [p.key]: !on,
                                  },
                                }))
                              }
                              className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                                on
                                  ? "bg-amber-500/20 text-amber-300"
                                  : "bg-zinc-900 text-zinc-500"
                              }`}
                            >
                              {on ? "✓ " : "✕ "}
                              {p.label}
                            </button>
                          );
                        })}
                        <button
                          type="button"
                          onClick={() =>
                            setRemoteAdsConfig((prev: any) => ({
                              ...prev,
                              useWorkerFrame: !prev.useWorkerFrame,
                            }))
                          }
                          className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                            remoteAdsConfig.useWorkerFrame
                              ? "bg-sky-500/20 text-sky-300"
                              : "bg-zinc-900 text-zinc-400"
                          }`}
                        >
                          {remoteAdsConfig.useWorkerFrame ? "عرض عبر Worker Frame" : "عرض مباشر srcDoc"}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setRemoteAdsConfig((prev: any) => ({
                              ...prev,
                              videoPriority: prev.videoPriority === false,
                            }))
                          }
                          className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                            remoteAdsConfig.videoPriority !== false
                              ? "bg-emerald-500/20 text-emerald-300"
                              : "bg-zinc-900 text-zinc-400"
                          }`}
                        >
                          {remoteAdsConfig.videoPriority !== false ? "✓ أولوية الفيديو مفعّلة" : "أولوية الفيديو متوقفة"}
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                        <div className="space-y-1">
                          <label className="block text-[11px] text-zinc-300 font-bold">
                            إعلان داخل المنشورات كل كم منشور؟ (2 - 20)
                          </label>
                          <input
                            type="number"
                            min={2}
                            max={20}
                            dir="ltr"
                            value={remoteAdsConfig.communityEveryNPosts ?? 5}
                            onChange={e =>
                              setRemoteAdsConfig((prev: any) => ({
                                ...prev,
                                communityEveryNPosts: Math.max(2, Math.min(20, Number(e.target.value) || 5)),
                              }))
                            }
                            className="w-full min-h-[40px] bg-zinc-900 rounded-xl px-3 text-xs text-white font-mono focus:outline-none"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="block text-[11px] text-zinc-300 font-bold">
                            مدة فتح التنزيل المتعدد بعد إعلان واحد (دقائق، 0 = كل مرة)
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={60}
                            dir="ltr"
                            value={remoteAdsConfig.batchUnlockMinutes ?? 5}
                            onChange={e =>
                              setRemoteAdsConfig((prev: any) => ({
                                ...prev,
                                batchUnlockMinutes: Math.max(0, Math.min(60, Number(e.target.value) || 0)),
                              }))
                            }
                            className="w-full min-h-[40px] bg-zinc-900 rounded-xl px-3 text-xs text-white font-mono focus:outline-none"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 pt-2 border-t border-white/8">
                        <div className="space-y-1.5">
                          <label className="block text-[11px] text-zinc-300 font-bold">
                            1) كود Native Banner (وسط الرئيسية)
                          </label>
                          <textarea
                            rows={3}
                            dir="ltr"
                            value={remoteAdsConfig.nativeBannerCode || ""}
                            onChange={e =>
                              setRemoteAdsConfig((prev: any) => ({
                                ...prev,
                                nativeBannerCode: e.target.value,
                              }))
                            }
                            className="w-full bg-zinc-900 rounded-xl p-2.5 text-[11px] text-white font-mono focus:outline-none resize-y"
                          />
                        </div>
                        <div className="space-y-1.5">
                          <label className="block text-[11px] text-zinc-300 font-bold">
                            2) كود Banner 320×50 (الرئيسية والمانجا)
                          </label>
                          <textarea
                            rows={3}
                            dir="ltr"
                            value={remoteAdsConfig.banner320Code || ""}
                            onChange={e =>
                              setRemoteAdsConfig((prev: any) => ({
                                ...prev,
                                banner320Code: e.target.value,
                              }))
                            }
                            className="w-full bg-zinc-900 rounded-xl p-2.5 text-[11px] text-white font-mono focus:outline-none resize-y"
                          />
                        </div>
                        <div className="space-y-1.5">
                          <label className="block text-[11px] text-zinc-300 font-bold">
                            3) كود Banner 300×250 (شاشة المكافأة)
                          </label>
                          <textarea
                            rows={3}
                            dir="ltr"
                            value={remoteAdsConfig.banner300Code || ""}
                            onChange={e =>
                              setRemoteAdsConfig((prev: any) => ({
                                ...prev,
                                banner300Code: e.target.value,
                              }))
                            }
                            className="w-full bg-zinc-900 rounded-xl p-2.5 text-[11px] text-white font-mono focus:outline-none resize-y"
                          />
                        </div>
                        <div className="space-y-1.5">
                          <label className="block text-[11px] text-zinc-300 font-bold">
                            4) رابط Direct Link / Smartlink (اختياري بزر داخل المكافأة)
                          </label>
                          <input
                            type="text"
                            dir="ltr"
                            value={remoteAdsConfig.directLinkUrl || ""}
                            onChange={e =>
                              setRemoteAdsConfig((prev: any) => ({
                                ...prev,
                                directLinkUrl: e.target.value,
                              }))
                            }
                            placeholder="https://..."
                            className="w-full min-h-[42px] bg-zinc-900 rounded-xl px-3 text-xs text-white font-mono focus:outline-none"
                          />
                          <p className="text-[10px] text-zinc-500">
                            اضغط «حفظ الإعدادات» بالأعلى لتطبيق أي تغيير على كل الأجهزة فوراً.
                          </p>
                        </div>
                        <div className="space-y-1.5 lg:col-span-2">
                          <label className="block text-[11px] text-zinc-300 font-bold">
                            5) رابط فيديو VAST 3.0 (HilltopAds — الدخول اليومي / التنزيل المتعدد / دعم التطبيق)
                          </label>
                          <input
                            type="text"
                            dir="ltr"
                            value={remoteAdsConfig.vastTagUrl || ""}
                            onChange={e =>
                              setRemoteAdsConfig((prev: any) => ({
                                ...prev,
                                vastTagUrl: e.target.value,
                              }))
                            }
                            placeholder="https://.../vast.xml"
                            className="w-full min-h-[42px] bg-zinc-900 rounded-xl px-3 text-xs text-white font-mono focus:outline-none"
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="max-w-md pt-2 border-t border-white/8">
                    <label className="block text-xs text-zinc-300 font-bold mb-1.5">مصدر العرض الافتراضي / الاحتياطي (لشاشة المكافأة)</label>
                    <select
                      value={monetizationMode}
                      onChange={e => setMonetizationMode(e.target.value as any)}
                      className="w-full min-h-[44px] bg-zinc-950 rounded-xl px-3.5 text-xs text-white font-bold focus:outline-none focus:ring-1 focus:ring-[#FF1744]"
                    >
                      <option value="startio">Start.io (الافتراضي لجميع الإعلانات)</option>
                      <option value="script">كود إعلان مدمج داخل التطبيق (Native / 300x250)</option>
                      <option value="hybrid">مدمج (كود داخل التطبيق + رابط بديل)</option>
                      <option value="direct_link">رابط راعي مباشر داخل إطار معزول</option>
                      <option value="simulation">بطاقات الرعاة المخصصة</option>
                    </select>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 pt-2 border-t border-white/8">
                    <div>
                      <label className="block text-xs text-zinc-400 font-bold mb-1.5">رابط VAST XML</label>
                      <input
                        type="text"
                        dir="ltr"
                        value={vastTagUrl || ""}
                        onChange={e => setVastTagUrl?.(e.target.value)}
                        placeholder="https://.../vast.xml"
                        className="w-full min-h-[44px] bg-zinc-950 rounded-xl px-3 text-xs text-white font-mono focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-zinc-400 font-bold mb-1.5">فيديو MP4 مباشر</label>
                      <input
                        type="text"
                        dir="ltr"
                        value={videoAdUrl || ""}
                        onChange={e => setVideoAdUrl?.(e.target.value)}
                        placeholder="https://.../ad.mp4"
                        className="w-full min-h-[44px] bg-zinc-950 rounded-xl px-3 text-xs text-white font-mono focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-zinc-400 font-bold mb-1.5">معرّف AdMob Rewarded</label>
                      <input
                        type="text"
                        dir="ltr"
                        value={admobRewardedId || ""}
                        onChange={e => setAdmobRewardedId?.(e.target.value)}
                        placeholder="ca-app-pub-xxxx/xxxx"
                        className="w-full min-h-[44px] bg-zinc-950 rounded-xl px-3 text-xs text-white font-mono focus:outline-none"
                      />
                    </div>
                  </div>

                  {(monetizationMode === "script" || monetizationMode === "hybrid") && (
                    <div className="space-y-2 pt-2 border-t border-white/8">
                      <label className="text-xs text-zinc-300 font-bold block">كود الإعلان المدمج (HTML / Script)</label>
                      <textarea
                        rows={4}
                        dir="ltr"
                        value={scriptCode}
                        onChange={e => setScriptCode(e.target.value)}
                        placeholder="<script ...></script><div id='container-...'></div>"
                        className="w-full bg-zinc-950 rounded-xl p-3 text-xs text-white font-mono focus:outline-none resize-y"
                      />
                    </div>
                  )}

                  {(monetizationMode === "direct_link" || monetizationMode === "hybrid") && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 pt-2 border-t border-white/8">
                      <div>
                        <label className="block text-xs text-zinc-400 font-bold mb-1.5">رابط Smartlink الأساسي</label>
                        <input
                          type="text"
                          dir="ltr"
                          value={directLinkUrl}
                          onChange={e => setDirectLinkUrl(e.target.value)}
                          placeholder="https://..."
                          className="w-full min-h-[44px] bg-zinc-950 rounded-xl px-3 text-xs text-white font-mono focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-zinc-400 font-bold mb-1.5">رابط Smartlink الاحتياطي</label>
                        <input
                          type="text"
                          dir="ltr"
                          value={backupDirectLinkUrl}
                          onChange={e => setBackupDirectLinkUrl(e.target.value)}
                          placeholder="https://..."
                          className="w-full min-h-[44px] bg-zinc-950 rounded-xl px-3 text-xs text-white font-mono focus:outline-none"
                        />
                      </div>
                    </div>
                  )}

                  {monetizationMode === "simulation" && (
                    <div className="pt-2 border-t border-white/8 space-y-4">
                      <div>
                        <h3 className="text-xs font-black text-white tabular-nums">
                          بطاقات الرعاة والمجتمع المخصصة ({customAdsList.length})
                        </h3>
                        <p className="text-[11px] text-zinc-400 mt-0.5">
                          أضف بطاقات لقناتك أو فعالياتك داخل التطبيق مع رابط اختياري
                        </p>
                      </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                      <input
                        type="text"
                        value={newAdSponsor}
                        onChange={e => setNewAdSponsor(e.target.value)}
                        placeholder="اسم الراعي أو القسم"
                        className="min-h-[42px] bg-zinc-900 border border-zinc-800 rounded-xl px-3 text-xs text-white focus:outline-none"
                      />
                      <input
                        type="text"
                        value={newAdTitle}
                        onChange={e => setNewAdTitle(e.target.value)}
                        placeholder="نص البطاقة..."
                        className="lg:col-span-2 min-h-[42px] bg-zinc-900 border border-zinc-800 rounded-xl px-3 text-xs text-white focus:outline-none"
                      />
                      <input
                        type="text"
                        dir="ltr"
                        value={newAdBannerUrl}
                        onChange={e => setNewAdBannerUrl(e.target.value)}
                        placeholder="رابط الصورة (اختياري)"
                        className="min-h-[42px] bg-zinc-900 border border-zinc-800 rounded-xl px-3 text-xs text-white focus:outline-none"
                      />
                      <input
                        type="text"
                        dir="ltr"
                        value={newAdTargetUrl}
                        onChange={e => setNewAdTargetUrl(e.target.value)}
                        placeholder="رابط الوجهة (https://...)"
                        className="min-h-[42px] bg-zinc-900 border border-zinc-800 rounded-xl px-3 text-xs text-white focus:outline-none"
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-zinc-400 font-bold">نص الزر:</span>
                        <input
                          type="text"
                          value={newAdButtonText}
                          onChange={e => setNewAdButtonText(e.target.value)}
                          placeholder="زيارة الرابط"
                          className="min-h-[38px] bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 text-xs text-white w-36 focus:outline-none"
                        />
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          if (!newAdSponsor.trim() || !newAdTitle.trim()) {
                            notify("يرجى كتابة اسم الراعي ونص البطاقة", "error");
                            return;
                          }
                          const nextAds = [
                            ...customAdsList,
                            {
                              id: `ad_${Date.now()}`,
                              sponsor: newAdSponsor.trim(),
                              title: newAdTitle.trim(),
                              bannerUrl: newAdBannerUrl.trim(),
                              targetUrl: newAdTargetUrl.trim(),
                              buttonText: newAdButtonText.trim() || "زيارة الرابط"
                            }
                          ];
                          setCustomAdsList(nextAds);
                          setNewAdSponsor("");
                          setNewAdTitle("");
                          setNewAdBannerUrl("");
                          setNewAdTargetUrl("");
                          notify("تمت إضافة البطاقة — اضغط حفظ بالأسفل لاعتمادها");
                        }}
                        className="min-h-[42px] px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-black text-xs cursor-pointer transition"
                      >
                        + إضافة بطاقة
                      </button>
                    </div>

                    {customAdsList.length > 0 && (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 pt-1">
                        {customAdsList.map((ad, idx) => (
                          <div
                            key={ad.id || idx}
                            className="bg-zinc-900/90 rounded-xl p-3 flex items-center justify-between gap-3"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              {ad.bannerUrl && (
                                <img
                                  src={ad.bannerUrl}
                                  alt=""
                                  referrerPolicy="no-referrer"
                                  className="w-11 h-11 rounded-lg object-cover shrink-0 bg-zinc-950"
                                />
                              )}
                              <div className="min-w-0">
                                <span className="text-[11px] font-bold text-amber-400 block truncate">
                                  {ad.sponsor}
                                </span>
                                <p className="text-xs font-bold text-white truncate">{ad.title}</p>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => setCustomAdsList(prev => prev.filter((_, i) => i !== idx))}
                              className="w-9 h-9 rounded-lg bg-zinc-950 hover:bg-rose-500/20 text-zinc-400 hover:text-rose-400 flex items-center justify-center cursor-pointer shrink-0"
                              title="حذف"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
                </div>
              )}

              {/* PANEL 4: Support Links */}
              {adsSubTab === "links" && (
                <div className="bg-app-surface rounded-2xl p-5 sm:p-6 space-y-5">
                  <div>
                    <h2 className="text-sm font-black text-white">روابط التواصل والدعم الرسمية</h2>
                    <p className="text-xs text-zinc-400 mt-0.5">
                      الروابط المستخدمة داخل شاشة مركز الدعم للتواصل عبر تليجرام
                    </p>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs text-zinc-400 font-bold mb-1.5">رابط المساعدة والشكاوى</label>
                      <input
                        type="text"
                        dir="ltr"
                        value={helpTelegramUrl}
                        onChange={e => setHelpTelegramUrl(e.target.value)}
                        className="w-full min-h-[44px] bg-zinc-950 rounded-xl px-3 text-xs text-white font-mono focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-zinc-400 font-bold mb-1.5">رابط مجموعة الدردشة</label>
                      <input
                        type="text"
                        dir="ltr"
                        value={groupTelegramUrl}
                        onChange={e => setGroupTelegramUrl(e.target.value)}
                        className="w-full min-h-[44px] bg-zinc-950 rounded-xl px-3 text-xs text-white font-mono focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-zinc-400 font-bold mb-1.5">رابط تواصل المالك / الرعاية</label>
                      <input
                        type="text"
                        dir="ltr"
                        value={donateTelegramUrl}
                        onChange={e => setDonateTelegramUrl(e.target.value)}
                        className="w-full min-h-[44px] bg-zinc-950 rounded-xl px-3 text-xs text-white font-mono focus:outline-none"
                      />
                    </div>
                  </div>

                  {(role === "owner" || role === "admin") && (
                    <div className="pt-4 border-t border-white/8 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="min-w-0">
                        <span className="text-xs font-bold text-cyan-400 block">الرابط الدائم لخادم البيانات (API)</span>
                        <p className="text-[11px] text-zinc-400 font-mono truncate mt-0.5" dir="ltr">
                          {activeGlobalApiUrl}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setPlatformSubTab("maintenance")}
                        className="min-h-[40px] px-4 rounded-xl bg-white/8 hover:bg-white/12 text-cyan-300 text-xs font-bold cursor-pointer transition shrink-0"
                      >
                        تعديل من الصيانة
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Single shared Save action across all Ads & Links sub-tabs */}
              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  onClick={saveSliderSettings}
                  disabled={isSavingSettings}
                  className="w-full sm:w-auto sm:min-w-[220px] min-h-[46px] px-6 bg-[#FF1744] hover:bg-rose-600 text-white font-black rounded-xl text-sm transition cursor-pointer"
                >
                  {isSavingSettings ? "جاري الحفظ..." : "حفظ إعدادات الإعلانات والروابط"}
                </button>
              </div>
            </div>
          )}

          {/* ============================================================
              SUB-TAB 3.5: ON-DEMAND CUSTOM STORE ITEMS BUILDER
             ============================================================ */}
          {platformSubTab === "custom_store" && (role === "owner" || role === "admin") && (() => {
            const list: any[] = Array.isArray(customStoreItems) ? customStoreItems : [];

            const toRecordList = (itemsToKeep: any[]): CustomStoreItemRecord[] =>
              itemsToKeep.map((it) => ({
                id: it.id,
                name: it.name,
                desc: it.desc || "",
                type: it.type,
                price: Number(it.price) || 0,
                minLevel: Number(it.minLevel) || 1,
                valuationGrade: it.valuationGrade || "SSS+",
                animeOrigin: it.animeOrigin || "إصدار خاص",
                ...(it.img ? { img: it.img } : {}),
                ...(it.color ? { color: it.color } : {}),
                ...(it.iconName ? { iconName: it.iconName } : {}),
                ...(it.frameGradient ? { frameGradient: it.frameGradient } : {}),
                ...(it.frameGlow ? { frameGlow: it.frameGlow } : {}),
                ...(it.avatarShape ? { avatarShape: it.avatarShape } : {}),
                ...(it.commentCardStyle ? { commentCardStyle: it.commentCardStyle } : {}),
                ...(it.commentCardBadge ? { commentCardBadge: it.commentCardBadge } : {}),
                ...(it.commentCardDecor ? { commentCardDecor: it.commentCardDecor } : {}),
                ...(it.commentCardAccent ? { commentCardAccent: it.commentCardAccent } : {}),
                ...(it.commentCardKind ? { commentCardKind: it.commentCardKind } : {}),
                visibility: it.customVisibility === "public" ? "public" : "exclusive_gift",
                adTrialEligible: Boolean(it.adTrialEligible),
                vipOnly: Boolean(it.vipOnly),
                ...(it.realPriceLabel ? { realPriceLabel: String(it.realPriceLabel).trim() } : {}),
              }));

            const handleCreateCustomItem = async () => {
              if (!customName.trim()) {
                notify("يرجى إدخال اسم العنصر المخصص أولاً.", "error");
                return;
              }
              if ((customType === "avatar" || customType === "banner") && !/^https?:\/\//i.test(customImg.trim())) {
                notify("يرجى إدخال رابط صورة مباشر وصحيح للصور والأغلفة.", "error");
                return;
              }

              const framePreset = CUSTOM_FRAME_PRESETS.find((p) => p.id === customFramePresetId) || CUSTOM_FRAME_PRESETS[0];
              const cardPreset = CUSTOM_CARD_PRESETS.find((p) => p.id === customCardPresetId) || CUSTOM_CARD_PRESETS[0];

              const newRecord: CustomStoreItemRecord = {
                id: `custom_${customType}_${Date.now()}`,
                name: customName.trim(),
                desc: customDesc.trim() || "عنصر خاص مضاف بالطلب من إدارة اوتاكو MOD",
                type: customType,
                price: Math.max(0, Number(customPrice) || 0),
                minLevel: Math.max(1, Math.min(100, Number(customMinLevel) || 1)),
                valuationGrade: customGrade,
                animeOrigin: customOrigin.trim() || "إصدار بالطلب",
                visibility: customVisibility,
                adTrialEligible: customAdTrialEligible,
                vipOnly: customVipOnly,
                ...(customRealPriceLabel.trim()
                  ? { realPriceLabel: customRealPriceLabel.trim().slice(0, 40) }
                  : {}),
                createdAt: new Date().toISOString(),
                ...(customImg.trim() ? { img: customImg.trim() } : {}),
                ...(customType === "frame"
                  ? {
                      frameGradient: framePreset.frameGradient,
                      frameGlow: framePreset.frameGlow,
                      avatarShape: framePreset.avatarShape,
                    }
                  : {}),
                ...(customType === "comment_card"
                  ? {
                      commentCardStyle: cardPreset.commentCardStyle,
                      commentCardDecor: cardPreset.commentCardDecor,
                      commentCardAccent: cardPreset.commentCardAccent,
                      commentCardKind: cardPreset.commentCardKind,
                      commentCardBadge: customCardBadge.trim() || undefined,
                    }
                  : {}),
                ...(customType === "title" || customType === "badge"
                  ? {
                      iconName: customIconName,
                      color: customColorClass,
                    }
                  : {}),
              };

              try {
                setIsSavingCustomItem(true);
                await saveCustomStoreCatalog([newRecord, ...toRecordList(list)]);
                setCustomName("");
                setCustomDesc("");
                setCustomImg("");
                setCustomRealPriceLabel("");
                notify(`تمت إضافة "${newRecord.name}" ومزامنته لجميع المستخدمين فوراً دون تحديث التطبيق!`);
              } catch (err: any) {
                notify(err?.message || "تعذر حفظ العنصر الخاص", "error");
              } finally {
                setIsSavingCustomItem(false);
              }
            };

            return (
              <div className="space-y-5">
                <div className="bg-app-surface rounded-2xl p-4 sm:p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800/80 pb-3">
                    <div className="flex items-center gap-2.5">
                      <div className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-400 flex items-center justify-center shrink-0">
                        <Sparkles size={18} />
                      </div>
                      <div>
                        <h2 className="text-sm font-black text-white">إضافة عناصر المتجر بالطلب (تحديث فوري عبر السحابة)</h2>
                        <p className="text-xs text-zinc-400 mt-0.5">
                          أضف صوراً أو أغلفة أو إطارات أو بطاقات أو ألقاباً جديدة في أي وقت — يمكن جعلها حصرية للإهداء/التجارة أو عرضها بالمتجر
                        </p>
                      </div>
                    </div>
                    <span className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-amber-500/15 text-amber-300 tabular-nums">
                      {list.length} عنصر مخصص
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div>
                      <label className="block text-xs text-zinc-400 font-bold mb-1.5">النوع</label>
                      <select
                        value={customType}
                        onChange={(e) => setCustomType(e.target.value as any)}
                        className="w-full min-h-[42px] bg-zinc-950 border border-zinc-800 rounded-xl px-3 text-xs text-white font-bold focus:outline-none focus:border-amber-400"
                      >
                        <option value="avatar">صورة حساب (Avatar)</option>
                        <option value="banner">غلاف ملف (Banner)</option>
                        <option value="frame">إطار هندسي (Frame)</option>
                        <option value="comment_card">بطاقة نقاش (Comment Card)</option>
                        <option value="title">لقب (Title)</option>
                        <option value="badge">شارة (Badge)</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs text-zinc-400 font-bold mb-1.5">الظهور في المتجر</label>
                      <select
                        value={customVisibility}
                        onChange={(e) => setCustomVisibility(e.target.value as any)}
                        className="w-full min-h-[42px] bg-zinc-950 border border-zinc-800 rounded-xl px-3 text-xs text-white font-bold focus:outline-none focus:border-amber-400"
                      >
                        <option value="exclusive_gift">حصري للإهداء والطلبات الخاصة (مخفي)</option>
                        <option value="public">ظاهر للجميع في المتجر العام</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs text-zinc-400 font-bold mb-1.5">السعر بالكوينز</label>
                      <EditableNumberInput
                        min={0}
                        value={customPrice}
                        onValueChange={setCustomPrice}
                        className="w-full min-h-[42px] bg-zinc-950 rounded-xl px-3 text-xs text-amber-400 font-bold text-center tabular-nums focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-xs text-zinc-400 font-bold mb-1.5">المستوى المطلوب (1 - 100)</label>
                      <EditableNumberInput
                        min={1}
                        max={100}
                        value={customMinLevel}
                        onValueChange={setCustomMinLevel}
                        className="w-full min-h-[42px] bg-zinc-950 rounded-xl px-3 text-xs text-white font-bold text-center tabular-nums focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs text-emerald-400 font-bold mb-1.5">
                        سعر بعملة مادية (اختياري — مثل $2.5 أو 10 ر.س)
                      </label>
                      <input
                        type="text"
                        value={customRealPriceLabel}
                        onChange={(e) => setCustomRealPriceLabel(e.target.value)}
                        placeholder="اتركه فارغاً للبيع بالكوينز فقط"
                        className="w-full min-h-[42px] bg-zinc-950 border border-emerald-500/30 rounded-xl px-3 text-xs text-emerald-300 font-bold focus:outline-none focus:border-emerald-400"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs text-zinc-400 font-bold mb-1.5">اسم العنصر</label>
                      <input
                        type="text"
                        value={customName}
                        onChange={(e) => setCustomName(e.target.value)}
                        placeholder="مثال: غلاف غوجو الملكي الخاص"
                        className="w-full min-h-[42px] bg-zinc-950 border border-zinc-800 rounded-xl px-3 text-xs text-white focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-zinc-400 font-bold mb-1.5">الأنمي / المصدر</label>
                      <input
                        type="text"
                        value={customOrigin}
                        onChange={(e) => setCustomOrigin(e.target.value)}
                        placeholder="إصدار بالطلب"
                        className="w-full min-h-[42px] bg-zinc-950 border border-zinc-800 rounded-xl px-3 text-xs text-white focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-zinc-400 font-bold mb-1.5">درجة الندرة</label>
                      <select
                        value={customGrade}
                        onChange={(e) => setCustomGrade(e.target.value as any)}
                        className="w-full min-h-[42px] bg-zinc-950 border border-zinc-800 rounded-xl px-3 text-xs text-amber-300 font-bold focus:outline-none"
                      >
                        <option value="SSS+">SSS+ (أسطوري مطلق)</option>
                        <option value="SS">SS (نادر جداً)</option>
                        <option value="S">S (مميز)</option>
                        <option value="A+">A+ (متقدم)</option>
                        <option value="A">A (قياسي)</option>
                      </select>
                    </div>
                  </div>

                  {(customType === "avatar" || customType === "banner") && (
                    <div>
                      <label className="block text-xs text-zinc-400 font-bold mb-1.5">رابط الصورة المباشر (HTTPS URL)</label>
                      <input
                        type="text"
                        dir="ltr"
                        value={customImg}
                        onChange={(e) => setCustomImg(e.target.value)}
                        placeholder="https://..."
                        className="w-full min-h-[42px] bg-zinc-950 border border-zinc-800 rounded-xl px-3 text-xs text-white font-mono focus:outline-none focus:border-amber-400"
                      />
                    </div>
                  )}

                  {customType === "frame" && (
                    <div>
                      <label className="block text-xs text-zinc-400 font-bold mb-1.5">قالب الإطار الهندسي والألوان</label>
                      <select
                        value={customFramePresetId}
                        onChange={(e) => setCustomFramePresetId(e.target.value)}
                        className="w-full min-h-[42px] bg-zinc-950 border border-zinc-800 rounded-xl px-3 text-xs text-white font-bold focus:outline-none"
                      >
                        {CUSTOM_FRAME_PRESETS.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {customType === "comment_card" && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs text-zinc-400 font-bold mb-1.5">تصميم وتأثير البطاقة</label>
                        <select
                          value={customCardPresetId}
                          onChange={(e) => setCustomCardPresetId(e.target.value)}
                          className="w-full min-h-[42px] bg-zinc-950 border border-zinc-800 rounded-xl px-3 text-xs text-white font-bold focus:outline-none"
                        >
                          {CUSTOM_CARD_PRESETS.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs text-zinc-400 font-bold mb-1.5">شارة البطاقة الجانبية (اختياري)</label>
                        <input
                          type="text"
                          value={customCardBadge}
                          onChange={(e) => setCustomCardBadge(e.target.value)}
                          placeholder="★ إصدار خاص"
                          className="w-full min-h-[42px] bg-zinc-950 border border-zinc-800 rounded-xl px-3 text-xs text-amber-300 focus:outline-none"
                        />
                      </div>
                    </div>
                  )}

                  {(customType === "title" || customType === "badge") && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs text-zinc-400 font-bold mb-1.5">الأيقونة</label>
                        <select
                          value={customIconName}
                          onChange={(e) => setCustomIconName(e.target.value)}
                          className="w-full min-h-[42px] bg-zinc-950 border border-zinc-800 rounded-xl px-3 text-xs text-white font-bold focus:outline-none"
                        >
                          {STORE_ICON_OPTIONS.map((ic) => (
                            <option key={ic} value={ic}>
                              {ic}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs text-zinc-400 font-bold mb-1.5">لون النص والرمز</label>
                        <select
                          value={customColorClass}
                          onChange={(e) => setCustomColorClass(e.target.value)}
                          className="w-full min-h-[42px] bg-zinc-950 border border-zinc-800 rounded-xl px-3 text-xs text-white font-bold focus:outline-none"
                        >
                          <option value="text-amber-300">ذهبي ملكي</option>
                          <option value="text-rose-400">قرمزي نيون</option>
                          <option value="text-cyan-300">سماوي نيون</option>
                          <option value="text-purple-400">بنفسجي إمبراطوري</option>
                          <option value="text-emerald-400">زمردي</option>
                        </select>
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="block text-xs text-zinc-400 font-bold mb-1.5">وصف مختصر</label>
                    <input
                      type="text"
                      value={customDesc}
                      onChange={(e) => setCustomDesc(e.target.value)}
                      placeholder="تصميم حصري تم إنشاؤه حسب الطلب..."
                      className="w-full min-h-[42px] bg-zinc-950 border border-zinc-800 rounded-xl px-3 text-xs text-white focus:outline-none"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-5 pt-1">
                    <label className="flex items-center gap-2 text-xs text-zinc-300 font-bold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={customAdTrialEligible}
                        onChange={(e) => setCustomAdTrialEligible(e.target.checked)}
                        className="w-4 h-4 accent-amber-400 cursor-pointer"
                      />
                      <span>سماح بالتجربة 24 ساعة بإعلان (إذا كان معروضاً بالمتجر)</span>
                    </label>
                    <label className="flex items-center gap-2 text-xs text-zinc-300 font-bold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={customVipOnly}
                        onChange={(e) => setCustomVipOnly(e.target.checked)}
                        className="w-4 h-4 accent-amber-400 cursor-pointer"
                      />
                      <span className="flex items-center gap-1">
                        <Crown size={12} className="text-amber-400" />
                        شراء بالكوينز حصري لـ VIP فقط
                      </span>
                    </label>
                  </div>

                  <button
                    type="button"
                    disabled={isSavingCustomItem}
                    onClick={handleCreateCustomItem}
                    className="w-full min-h-[46px] rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-black font-black text-xs flex items-center justify-center gap-2 transition cursor-pointer"
                  >
                    <Plus size={16} />
                    <span>{isSavingCustomItem ? "جاري الحفظ والمزامنة..." : "إضافة العنصر ونشره في السحابة فوراً"}</span>
                  </button>
                </div>

                {/* Existing Custom Items List */}
                <div className="bg-app-surface rounded-2xl p-4 sm:p-5 space-y-3">
                  <h3 className="text-xs font-black text-white">العناصر المخصصة الحالية ({list.length})</h3>
                  {list.length === 0 ? (
                    <div className="py-10 text-center text-xs text-zinc-500">
                      لم تُضف أي عناصر مخصصة بالطلب بعد.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {list.map((item) => (
                        <div
                          key={item.id}
                          className="bg-zinc-950/80 rounded-xl p-3 flex items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            {item.img ? (
                              <img
                                src={item.img}
                                alt={item.name}
                                className="w-11 h-11 rounded-lg object-cover shrink-0 bg-zinc-900"
                                referrerPolicy="no-referrer"
                              />
                            ) : (
                              <div className="w-11 h-11 rounded-lg bg-amber-500/10 flex items-center justify-center shrink-0">
                                <Sparkles size={16} className="text-amber-400" />
                              </div>
                            )}
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-white truncate">{item.name}</div>
                              <div className="text-[10px] text-zinc-400 flex flex-wrap items-center gap-1.5 mt-0.5">
                                <span>{item.type}</span>
                                <span>·</span>
                                <span className="font-mono">LV {item.minLevel}</span>
                                <span>·</span>
                                <span
                                  className={
                                    item.customVisibility === "public"
                                      ? "text-emerald-400 font-bold"
                                      : "text-amber-400 font-bold"
                                  }
                                >
                                  {item.customVisibility === "public" ? "معروض بالمتجر" : "حصري للإهداء/الطلبات"}
                                </span>
                                {item.vipOnly && (
                                  <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 font-bold">
                                    VIP
                                  </span>
                                )}
                                {item.realPriceLabel && (
                                  <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-mono font-bold">
                                    {item.realPriceLabel}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setWorkspace("community");
                                setCommSubTab("members");
                              }}
                              title="الانتقال للأعضاء لمنح العنصر"
                              className="px-2.5 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                            >
                              <Gift size={12} />
                              <span>منح</span>
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                const toggled = list.map((it) =>
                                  it.id === item.id
                                    ? {
                                        ...it,
                                        customVisibility:
                                          it.customVisibility === "public" ? "exclusive_gift" : "public",
                                      }
                                    : it
                                );
                                await saveCustomStoreCatalog(toRecordList(toggled));
                                notify("تم تحديث ظهور العنصر بالمتجر");
                              }}
                              className="px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-300 text-[10px] font-bold cursor-pointer"
                            >
                              {item.customVisibility === "public" ? "إخفاء" : "نشر"}
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                const remaining = list.filter((it) => it.id !== item.id);
                                await saveCustomStoreCatalog(toRecordList(remaining));
                                notify("تم حذف العنصر المخصص");
                              }}
                              className="w-8 h-8 rounded-lg bg-zinc-900 hover:bg-rose-500/20 text-zinc-400 hover:text-rose-400 flex items-center justify-center cursor-pointer"
                              title="حذف"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })()}

          {/* ============================================================
              SUB-TAB 4.5: DYNAMIC SOURCES REGISTRY & CIRCUIT BREAKER
             ============================================================ */}
          {/* ============================================================
              SUB-TAB 3.6: PAID ORDERS, OFFERS & ECONOMY CONFIG
             ============================================================ */}
          {platformSubTab === "orders_economy" && (role === "owner" || role === "admin") && (
            <div className="bg-zinc-950/60 rounded-2xl p-4 sm:p-5">
              <AdminOrdersAndEconomyPanel
                adminUid={auth.currentUser?.uid || ""}
                notify={(msg, type) => notify(msg, type === "error" ? "error" : "success")}
              />
            </div>
          )}

          {platformSubTab === "sources" && (role === "owner" || role === "admin") && (() => {
            const allSources: SourceConfig[] = Array.isArray(sourcesRegistryDraft?.sources)
              ? [...sourcesRegistryDraft.sources].sort((a, b) => a.priority - b.priority)
              : [];
            const visibleSources = allSources.filter((s) =>
              sourcesCategoryFilter === "all" ? true : s.category === sourcesCategoryFilter,
            );
            const activeAnimeCount = allSources.filter((s) => s.category === "anime" && s.enabled).length;
            const activeMangaCount = allSources.filter((s) => s.category === "manga" && s.enabled).length;
            const openCircuitsCount = Object.values(sourcesCircuits || {}).filter(
              (c: any) => Number(c?.openUntilMs || 0) > Date.now(),
            ).length;

            const updateSourceField = (sourceId: string, patch: Partial<SourceConfig>) => {
              setSourcesRegistryDraft((prev: any) => ({
                ...prev,
                sources: (prev?.sources || []).map((s: SourceConfig) =>
                  s.id === sourceId ? { ...s, ...patch } : s,
                ),
              }));
            };

            const handleAddCustomSource = () => {
              const cleanName = newCustomSourceName.trim();
              const parsedOrigins = newCustomSourceOrigins
                .split(/[\n,]+/)
                .map((line) => sanitizeSourceOriginUrl(line))
                .filter(Boolean);

              if (!cleanName || parsedOrigins.length === 0) {
                notify("يرجى إدخال اسم المصدر ورابط صحيح واحد على الأقل (يبدأ بـ https://).", "error");
                return;
              }

              const slugBase = cleanName
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, "_")
                .replace(/^_+|_+$/g, "") || `custom_${Date.now()}`;
              const uniqueId = allSources.some((s) => s.id === slugBase)
                ? `${slugBase}_${Date.now().toString().slice(-4)}`
                : slugBase;

              const newEntry: SourceConfig = {
                id: uniqueId,
                name: cleanName.slice(0, 60),
                category: newCustomSourceCategory,
                adapter: newCustomSourceAdapter,
                enabled: true,
                priority: Math.max(1, Math.min(999, Number(newCustomSourcePriority) || 12)),
                origins: Array.from(new Set(parsedOrigins)),
                referer: `${parsedOrigins[0]}/`,
                ...(newCustomSourceApkOnly ? { preferClientInApk: true } : {}),
                notes: "مصدر مخصص مضاف عبر لوحة الإدارة",
              };

              setSourcesRegistryDraft((prev: any) => ({
                ...prev,
                sources: [...(prev?.sources || []), newEntry],
              }));
              setNewCustomSourceName("");
              setNewCustomSourceOrigins("");
              notify(`تمت إضافة "${newEntry.name}" للقائمة. اضغط "حفظ وتعميم السجل" لتفعيله للجميع.`);
            };

            const handleRemoveSource = (sourceId: string) => {
              setSourcesRegistryDraft((prev: any) => {
                const prevDeleted: string[] = Array.isArray(prev?.deletedIds) ? prev.deletedIds : [];
                const nextDeleted = builtInSourceIds.has(sourceId)
                  ? Array.from(new Set([...prevDeleted, sourceId]))
                  : prevDeleted;
                return {
                  ...prev,
                  deletedIds: nextDeleted,
                  sources: (prev?.sources || []).filter((s: SourceConfig) => s.id !== sourceId),
                };
              });
              notify('تم حذف المصدر من المسودة. اضغط "حفظ وتعميم السجل" لتأكيد الحذف للجميع.');
            };

            return (
              <div className="space-y-5">
                {/* Summary & Global Actions Card */}
                <div className="bg-app-surface rounded-2xl p-4 sm:p-5 space-y-4">
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="space-y-1">
                      <h2 className="text-sm sm:text-base font-black text-white flex items-center gap-2">
                        <Globe size={17} className="text-cyan-400" />
                        <span>إدارة المصادر، المرايا، وقواطع الدائرة السحابية</span>
                      </h2>
                      <p className="text-xs text-zinc-400 leading-relaxed">
                        أضف أو احذف أي مصدر (مدمج أو مخصص) وحدّث روابط المواقع فوراً؛ التعديلات تُحفظ في <span className="text-zinc-200 font-bold">Firestore</span> وتُطبَّق لحظياً على الويب والـ APK وخوادم السحابة <span className="text-amber-300 font-bold">ولا تعدّل ملفات الكود المصدري</span>.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleTestAllSourcesHealth(sourcesCategoryFilter, false)}
                        disabled={isTestingSources}
                        className="min-h-[44px] px-4 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-cyan-300 text-xs font-black cursor-pointer transition flex items-center gap-2 disabled:opacity-50"
                      >
                        <RefreshCw size={14} className={isTestingSources ? "animate-spin" : ""} />
                        <span>{isTestingSources ? "جاري فحص النطاقات..." : "فحص المصادر الآن"}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => openDiagnosticsScreen("sources")}
                        className="min-h-[44px] px-4 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 text-xs font-black cursor-pointer transition flex items-center gap-2"
                      >
                        <Server size={14} />
                        <span>فحص عميق + APK</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleResetSourceCircuit()}
                        disabled={isResettingCircuits}
                        className="min-h-[44px] px-4 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 text-xs font-bold cursor-pointer transition disabled:opacity-50"
                      >
                        تصفير قواطع الدائرة
                      </button>

                      <button
                        type="button"
                        onClick={() => handleSaveSourcesRegistry(false)}
                        disabled={isSavingSources}
                        className="min-h-[44px] px-5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-black text-xs font-black cursor-pointer transition flex items-center gap-2 disabled:opacity-50 shadow-lg shadow-cyan-500/15"
                      >
                        <Check size={14} />
                        <span>{isSavingSources ? "جاري التعميم..." : "حفظ وتعميم السجل"}</span>
                      </button>
                    </div>
                  </div>

                  {/* Stats Row */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
                    <div className="bg-zinc-950 rounded-xl p-3">
                      <div className="text-[11px] text-zinc-400">مصادر الأنمي النشطة</div>
                      <div className="text-base font-black text-emerald-400 mt-0.5 tabular-nums">
                        {activeAnimeCount} <span className="text-[11px] text-zinc-500 font-normal">مصدر</span>
                      </div>
                    </div>
                    <div className="bg-zinc-950 rounded-xl p-3">
                      <div className="text-[11px] text-zinc-400">مصادر المانجا النشطة</div>
                      <div className="text-base font-black text-cyan-400 mt-0.5 tabular-nums">
                        {activeMangaCount} <span className="text-[11px] text-zinc-500 font-normal">مصدر</span>
                      </div>
                    </div>
                    <div className="bg-zinc-950 rounded-xl p-3">
                      <div className="text-[11px] text-zinc-400">دوائر معزولة مؤقتاً</div>
                      <div className={`text-base font-black mt-0.5 tabular-nums ${openCircuitsCount > 0 ? "text-amber-400" : "text-zinc-200"}`}>
                        {openCircuitsCount}
                      </div>
                    </div>
                    <div className="bg-zinc-950 rounded-xl p-3">
                      <div className="text-[11px] text-zinc-400">آخر تحديث للسجل</div>
                      <div className="text-xs font-bold text-zinc-300 mt-1 truncate">
                        {sourcesRegistryDraft?.updatedByEmail
                          ? `${sourcesRegistryDraft.updatedByEmail}`
                          : sourcesProbeRuntime
                            ? `بيئة الفحص: ${sourcesProbeRuntime}`
                            : "الافتراضي المدمج"}
                      </div>
                    </div>
                  </div>

                  {/* Category filter + safe Reset Default */}
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-800/80 pt-3">
                    <div className="flex items-center gap-1.5 bg-zinc-950 p-1 rounded-xl">
                      {[
                        { id: "all", label: `الكل (${allSources.length})` },
                        { id: "anime", label: `الأنمي (${allSources.filter((s) => s.category === "anime").length})` },
                        { id: "manga", label: `المانجا والمانهوا (${allSources.filter((s) => s.category === "manga").length})` },
                      ].map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setSourcesCategoryFilter(tab.id as any)}
                          className={`min-h-[38px] px-3.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                            sourcesCategoryFilter === tab.id
                              ? "bg-zinc-800 text-white"
                              : "text-zinc-400 hover:text-white"
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>

                    {!confirmResetSources ? (
                      <button
                        type="button"
                        onClick={() => setConfirmResetSources(true)}
                        className="min-h-[40px] px-3.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-300 text-xs font-bold cursor-pointer transition"
                      >
                        استعادة النطاقات الافتراضية...
                      </button>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2 bg-zinc-950 rounded-xl px-3 py-1.5">
                        <span className="text-xs font-bold text-amber-300">استعادة الإعدادات الافتراضية وتعميمها؟</span>
                        <button
                          type="button"
                          onClick={() => setConfirmResetSources(false)}
                          className="min-h-[34px] px-3 rounded-lg bg-zinc-800 text-zinc-300 text-xs font-bold cursor-pointer"
                        >
                          إلغاء
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            setConfirmResetSources(false);
                            setOriginTextDrafts({});
                            await handleSaveSourcesRegistry(true);
                          }}
                          disabled={isSavingSources}
                          className="min-h-[34px] px-3 rounded-lg bg-amber-500 text-black text-xs font-black cursor-pointer"
                        >
                          تأكيد الاستعادة
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* Source Cards Grid */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {visibleSources.map((src) => {
                    const probes: SourceHealthProbeItem[] = sourcesHealthMap?.[src.id] || [];
                    const primaryProbe = probes[0];
                    const hasOpenCircuit = src.origins.some((o) => {
                      const entry = sourcesCircuits?.[o.toLowerCase()] || sourcesCircuits?.[o];
                      return Number(entry?.openUntilMs || 0) > Date.now();
                    });
                    const isCustom = !builtInSourceIds.has(src.id);
                    const draftText = originTextDrafts[src.id] ?? src.origins.join("\n");

                    return (
                      <div
                        key={src.id}
                        className={`bg-app-surface rounded-2xl p-4 space-y-3.5 transition ${
                          !src.enabled
                            ? "border-zinc-800/60 opacity-65"
                            : hasOpenCircuit
                              ? "border-amber-500/40"
                              : "border-zinc-800/90"
                        }`}
                      >
                        {/* Top Header */}
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-black text-white">{src.name}</span>
                              <span
                                className={`text-[10px] font-black px-2 py-0.5 rounded-md ${
                                  src.category === "anime"
                                    ? "bg-[#FF1744]/15 text-[#FF1744]"
                                    : "bg-amber-500/15 text-amber-300"
                                }`}
                              >
                                {src.category === "anime" ? "أنمي" : "مانجا"}
                              </span>
                              <span className="text-[10px] font-mono text-zinc-400 bg-zinc-900 px-2 py-0.5 rounded-md">
                                {src.adapter}
                              </span>
                            </div>
                            {src.notes && (
                              <p className="text-[11px] text-zinc-400 mt-1 leading-snug">{src.notes}</p>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => updateSourceField(src.id, { enabled: !src.enabled })}
                              className={`min-h-[38px] px-3 rounded-xl text-xs font-black cursor-pointer transition ${
                                src.enabled
                                  ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/35"
                                  : "bg-zinc-900 text-zinc-400 border-zinc-800"
                              }`}
                            >
                              {src.enabled ? "مفعّل" : "معطّل"}
                            </button>

                            <button
                              type="button"
                              onClick={() => handleRemoveSource(src.id)}
                              title={isCustom ? "حذف المصدر المخصص" : "حذف المصدر (يمكن استعادته لاحقاً)"}
                              className="min-h-[38px] w-[38px] rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 flex items-center justify-center cursor-pointer"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </div>

                        {/* Health & Circuit Status Bar */}
                        {(primaryProbe || hasOpenCircuit) && (
                          <div className="flex flex-wrap items-center justify-between gap-2 bg-zinc-950/90 rounded-xl px-3 py-2 text-[11px]">
                            <div className="flex flex-wrap items-center gap-2">
                              {probes.map((p) => (
                                <span
                                  key={p.origin}
                                  className={`font-bold px-2 py-0.5 rounded-md tabular-nums ${
                                    p.ok
                                      ? "bg-emerald-500/15 text-emerald-300"
                                      : p.status === 403
                                        ? "bg-amber-500/15 text-amber-300"
                                        : "bg-rose-500/15 text-rose-300"
                                  }`}
                                >
                                  {p.origin.replace(/^https?:\/\//, "")}: {p.ok ? `OK (${p.status}) · ${p.latencyMs}ms` : `${p.error || `HTTP ${p.status}`}`}
                                </span>
                              ))}
                              {hasOpenCircuit && (
                                <span className="font-bold text-amber-300">قاطع الدائرة مفتوح (تجاوز تلقائي)</span>
                              )}
                            </div>

                            {hasOpenCircuit && (
                              <button
                                type="button"
                                onClick={() => handleResetSourceCircuit(src.id)}
                                className="text-[11px] font-black text-cyan-300 hover:text-cyan-200 underline cursor-pointer"
                              >
                                إعادة التفعيل الآن
                              </button>
                            )}
                          </div>
                        )}

                        {/* Priority, APK bypass & Origins Editor */}
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                          <div>
                            <label className="block text-[11px] font-bold text-zinc-400 mb-1">الأولوية (1 = الأعلى)</label>
                            <input
                              type="number"
                              min={1}
                              max={999}
                              value={src.priority}
                              onChange={(e) =>
                                updateSourceField(src.id, {
                                  priority: Math.max(1, Math.min(999, Number(e.target.value) || 1)),
                                })
                              }
                              className="w-full min-h-[42px] px-3 rounded-xl bg-zinc-950 border border-zinc-800 text-xs font-bold text-white tabular-nums focus:outline-none focus:border-cyan-500/60"
                            />
                          </div>

                          <div className="sm:col-span-2 flex items-end">
                            <button
                              type="button"
                              onClick={() =>
                                updateSourceField(src.id, { preferClientInApk: !src.preferClientInApk })
                              }
                              className={`w-full min-h-[42px] px-3 rounded-xl text-xs font-bold transition cursor-pointer flex items-center justify-between gap-2 ${
                                src.preferClientInApk
                                  ? "bg-sky-500/15 border-sky-500/40 text-sky-300"
                                  : "bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-zinc-200"
                              }`}
                            >
                              <span>جلب مباشر من APK (لتجاوز حجب Cloudflare)</span>
                              <span className="font-black">{src.preferClientInApk ? "مفعّل" : "تلقائي"}</span>
                            </button>
                          </div>
                        </div>

                        <div>
                          <label className="block text-[11px] font-bold text-zinc-400 mb-1">
                            الدومين الأساسي والمرايا الاحتياطية (رابط في كل سطر)
                          </label>
                          <textarea
                            rows={Math.max(2, Math.min(4, src.origins.length + 1))}
                            dir="ltr"
                            value={draftText}
                            onChange={(e) => {
                              const raw = e.target.value;
                              setOriginTextDrafts((prev) => ({ ...prev, [src.id]: raw }));
                              const parsed = raw
                                .split(/[\n,]+/)
                                .map((u) => sanitizeSourceOriginUrl(u))
                                .filter(Boolean);
                              if (parsed.length > 0) {
                                const unique = Array.from(new Set<string>(parsed));
                                updateSourceField(src.id, {
                                  origins: unique,
                                  referer: `${unique[0]}/`,
                                });
                              }
                            }}
                            onBlur={() => {
                              setOriginTextDrafts((prev) => {
                                const next = { ...prev };
                                delete next[src.id];
                                return next;
                              });
                            }}
                            placeholder="https://example.com"
                            className="w-full px-3 py-2 rounded-xl bg-zinc-950 text-xs font-mono text-zinc-200 focus:outline-none focus:border-cyan-500/60"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Add Custom Source / Mirror Card */}
                <div className="bg-app-surface rounded-2xl p-4 sm:p-5 space-y-4">
                  <div className="flex items-center gap-2">
                    <Plus size={16} className="text-emerald-400" />
                    <h3 className="text-sm font-black text-white">إضافة مصدر مخصص أو موقع مرآة جديد</h3>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-zinc-400 mb-1">اسم المصدر</label>
                      <input
                        type="text"
                        value={newCustomSourceName}
                        onChange={(e) => setNewCustomSourceName(e.target.value)}
                        placeholder="مثال: MangaAraby"
                        className="w-full min-h-[44px] px-3 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white focus:outline-none focus:border-emerald-500/60"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-zinc-400 mb-1">القسم</label>
                      <select
                        value={newCustomSourceCategory}
                        onChange={(e) => setNewCustomSourceCategory(e.target.value as MediaCategory)}
                        className="w-full min-h-[44px] px-3 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white focus:outline-none focus:border-emerald-500/60"
                      >
                        <option value="manga">مانجا / مانهوا</option>
                        <option value="anime">أنمي</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-zinc-400 mb-1">محرك التحليل (Adapter)</label>
                      <select
                        value={newCustomSourceAdapter}
                        onChange={(e) => setNewCustomSourceAdapter(e.target.value as SourceAdapterType)}
                        className="w-full min-h-[44px] px-3 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white focus:outline-none focus:border-emerald-500/60"
                      >
                        <option value="madara_wp">Madara WP (مانجا عربي/عالمي)</option>
                        <option value="mangathemesia_wp">MangaThemesia WP (سوات/آريس)</option>
                        <option value="arabic_html">محرك الأنمي العربي العام</option>
                        <option value="okanime_html">قالب OkAnime</option>
                        <option value="azora_api">واجهة Azora API</option>
                        <option value="olympus_html">قالب Olympus / FareeqX</option>
                        <option value="mangatime_trpc">واجهة MangaTime (tRPC)</option>
                        <option value="mangatuk_api">واجهة MangaTuk (REST)</option>
                        <option value="global_html">مصدر عالمي (Global HTML)</option>
                        <option value="custom_wp">مخصص (Custom WP)</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-zinc-400 mb-1">الأولوية</label>
                      <input
                        type="number"
                        min={1}
                        max={999}
                        value={newCustomSourcePriority}
                        onChange={(e) => setNewCustomSourcePriority(Math.max(1, Number(e.target.value) || 12))}
                        className="w-full min-h-[44px] px-3 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white tabular-nums"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 items-end">
                    <div className="lg:col-span-2">
                      <label className="block text-[11px] font-bold text-zinc-400 mb-1">
                        الروابط (الرابط الأساسي ثم المرايا — مفصولة بفاصلة أو سطر جديد)
                      </label>
                      <input
                        type="text"
                        dir="ltr"
                        value={newCustomSourceOrigins}
                        onChange={(e) => setNewCustomSourceOrigins(e.target.value)}
                        placeholder="https://example.com, https://mirror.example.com"
                        className="w-full min-h-[44px] px-3 rounded-xl bg-zinc-950 border border-zinc-800 text-xs font-mono text-white focus:outline-none focus:border-emerald-500/60"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setNewCustomSourceApkOnly((v) => !v)}
                        className={`min-h-[44px] px-3 rounded-xl text-xs font-bold cursor-pointer ${
                          newCustomSourceApkOnly
                            ? "bg-sky-500/15 border-sky-500/40 text-sky-300"
                            : "bg-zinc-950 border-zinc-800 text-zinc-400"
                        }`}
                      >
                        {newCustomSourceApkOnly ? "APK: نعم" : "APK: تلقائي"}
                      </button>

                      <button
                        type="button"
                        onClick={handleAddCustomSource}
                        className="flex-1 min-h-[44px] px-5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-black cursor-pointer transition flex items-center justify-center gap-1.5"
                      >
                        <Plus size={14} />
                        <span>إضافة للقائمة</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* ============================================================
              SUB-TAB 4: SCRAPER QUEUE
             ============================================================ */}
          {platformSubTab === "queue" && (
            <div className="bg-app-surface rounded-2xl p-4 sm:p-5 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800/80 pb-3">
                <div>
                  <h2 className="text-sm font-black text-white">محرك مهام السحب والـ Caching</h2>
                  <p className="text-xs text-zinc-400 mt-0.5">جدولة وتحديث بيانات الأنمي والحلقات في الخلفية</p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handlePurgeAllSystemCaches}
                    disabled={isPurgingAllCaches}
                    className="min-h-[42px] px-3.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 text-xs font-bold cursor-pointer transition"
                  >
                    {isPurgingAllCaches ? "جاري التفريغ الشامل..." : "تفريغ كل الكاشات (محلي + سحابي)"}
                  </button>
                  <button
                    type="button"
                    onClick={handleClearQueueLogs}
                    className="min-h-[42px] px-3.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-300 text-xs font-bold cursor-pointer transition"
                  >
                    مسح السجل
                  </button>
                </div>
              </div>

              <div className={`grid ${display.isCoverScreen ? "grid-cols-2" : "grid-cols-2 sm:grid-cols-4"} gap-3`}>
                <div className="bg-zinc-950 rounded-xl p-3 text-center">
                  <span className="text-[11px] text-zinc-500 font-bold block">بالانتظار</span>
                  <span className="text-lg font-black text-zinc-300 tabular-nums">{queueStatus?.stats?.pending || 0}</span>
                </div>
                <div className="bg-zinc-950 rounded-xl p-3 text-center">
                  <span className="text-[11px] text-amber-400 font-bold block">قيد التنفيذ</span>
                  <span className="text-lg font-black text-amber-400 tabular-nums">{queueStatus?.stats?.active || 0}</span>
                </div>
                <div className="bg-zinc-950 rounded-xl p-3 text-center">
                  <span className="text-[11px] text-emerald-400 font-bold block">مكتملة</span>
                  <span className="text-lg font-black text-emerald-400 tabular-nums">{queueStatus?.stats?.completed || 0}</span>
                </div>
                <div className="bg-zinc-950 rounded-xl p-3 text-center">
                  <span className="text-[11px] text-rose-400 font-bold block">فاشلة</span>
                  <span className="text-lg font-black text-rose-400 tabular-nums">{queueStatus?.stats?.failed || 0}</span>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 bg-zinc-950 p-3.5 rounded-xl">
                <select
                  value={queueTaskName}
                  onChange={e => setQueueTaskName(e.target.value)}
                  className="min-h-[44px] bg-zinc-900 border border-zinc-800 rounded-xl px-3 text-xs text-white font-bold focus:outline-none"
                >
                  <option value="preWarmDashboard">تحديث الصفحة الرئيسية (preWarmDashboard)</option>
                  <option value="fetchAnimeDetails">سحب تفاصيل أنمي (fetchAnimeDetails)</option>
                  <option value="fetchEpisodeServers">سحب سيرفرات حلقة (fetchEpisodeServers)</option>
                </select>
                <input
                  type="text"
                  disabled={queueTaskName === "preWarmDashboard"}
                  value={queueTaskData}
                  onChange={e => setQueueTaskData(e.target.value)}
                  placeholder={
                    queueTaskName === "preWarmDashboard" ? "لا يتطلب مدخلات" : "أدخل معرّف الأنمي أو الحلقة..."
                  }
                  className="min-h-[44px] bg-zinc-900 border border-zinc-800 rounded-xl px-3 text-xs text-white focus:outline-none disabled:opacity-40"
                />
                <button
                  type="button"
                  onClick={handleAddQueueJob}
                  disabled={isSubmittingQueueTask || (queueTaskName !== "preWarmDashboard" && !queueTaskData.trim())}
                  className="min-h-[44px] bg-[#FF1744] hover:bg-rose-600 disabled:opacity-40 text-white font-bold px-4 rounded-xl text-xs cursor-pointer transition"
                >
                  {isSubmittingQueueTask ? "جاري الإرسال..." : "تشغيل المهمة"}
                </button>
              </div>

              {queueStatus?.jobs?.length > 0 && (
                <div className="space-y-2 max-h-72 overflow-y-auto">
                  {queueStatus.jobs.map((job: any) => (
                    <div key={job.id} className="bg-zinc-950 rounded-xl p-3 text-xs space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-white">
                          {job.name} <span className="text-zinc-500 font-mono">({job.id})</span>
                        </span>
                        <div className="flex items-center gap-2">
                          <span
                            className={`text-[11px] font-bold tabular-nums ${
                              job.status === "completed"
                                ? "text-emerald-400"
                                : job.status === "failed"
                                  ? "text-rose-400"
                                  : "text-amber-400"
                            }`}
                          >
                            {job.status} ({job.progress}%)
                          </span>
                          <button
                            type="button"
                            onClick={() => setExpandedJobId(expandedJobId === job.id ? null : job.id)}
                            className="text-[11px] text-zinc-400 hover:text-white cursor-pointer"
                          >
                            {expandedJobId === job.id ? "إخفاء السجل" : "عرض السجل"}
                          </button>
                        </div>
                      </div>
                      {expandedJobId === job.id && (
                        <pre className="bg-zinc-900 p-2.5 rounded-lg text-[11px] text-zinc-300 font-mono overflow-x-auto text-left">
                          {(job.logs || []).join("\n") || "لا توجد سجلات"}
                        </pre>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ============================================================
              SUB-TAB 5: DATABASE MAINTENANCE & PERFORMANCE
             ============================================================ */}
          {platformSubTab === "maintenance" && (
            <div className="space-y-4">
              {/* Global Permanent API URL Control Card */}
              <div className="bg-app-surface rounded-2xl p-4 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-zinc-800/80 pb-3">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-cyan-500/15 text-cyan-400 flex items-center justify-center shrink-0">
                      <Globe size={18} />
                    </div>
                    <div className="min-w-0">
                      <h2 className="text-sm font-black text-white">
                        الرابط الدائم العام للخادم (تحديث فوري لجميع المستخدمين)
                      </h2>
                      <p className="text-xs text-zinc-400 mt-0.5 leading-relaxed">
                        أي رابط يتم حفظه هنا يُعمَّم لحظياً على جميع أجهزة المستخدمين والزوار (APK، الويب، PWA) حتى لو تعطل الخادم القديم تماماً.
                      </p>
                    </div>
                  </div>
                  <div className="bg-zinc-950 rounded-xl px-3 py-2 text-left max-w-full">
                    <span className="block text-[10px] text-zinc-500 font-bold text-right mb-0.5">
                      الرابط الفعّال حالياً لدى الجميع
                    </span>
                    <span className="text-xs font-mono text-cyan-300 font-bold break-all" dir="ltr">
                      {activeGlobalApiUrl}
                    </span>
                  </div>
                </div>

                <div className="space-y-2.5">
                  <label className="block text-xs text-zinc-300 font-black">
                    الرابط الدائم الجديد (Worker / Domain)
                  </label>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      inputMode="url"
                      data-admin-api-url="true"
                      autoComplete="off"
                      spellCheck={false}
                      dir="ltr"
                      value={permanentApiUrlInput}
                      onChange={e => {
                        setPermanentApiUrlInput(e.target.value);
                        if (apiUrlTestResult) setApiUrlTestResult(null);
                      }}
                      placeholder={defaultProductionApiUrl}
                      className="flex-1 min-h-[46px] bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 text-xs sm:text-sm text-white font-mono focus:outline-none focus:border-cyan-400"
                    />
                    <button
                      type="button"
                      onClick={() => handleTestPermanentApiUrl()}
                      disabled={isTestingApiUrl || isSavingApiUrl || !permanentApiUrlInput.trim()}
                      className="min-h-[46px] px-4 rounded-xl bg-zinc-900 hover:bg-zinc-800 disabled:opacity-50 text-zinc-100 text-xs font-black cursor-pointer transition flex items-center justify-center gap-1.5 shrink-0"
                    >
                      <RefreshCw size={14} className={isTestingApiUrl ? "animate-spin text-cyan-400" : "text-cyan-400"} />
                      <span>{isTestingApiUrl ? "جاري الفحص..." : "فحص الرابط"}</span>
                    </button>
                  </div>

                  {apiUrlTestResult && (
                    <div
                      className={`px-3.5 py-2.5 rounded-xl text-xs font-bold flex items-center justify-between gap-2 ${
                        apiUrlTestResult.ok
                          ? "bg-emerald-500/10 border-emerald-500/35 text-emerald-300"
                          : "bg-rose-500/10 border-rose-500/35 text-rose-300"
                      }`}
                    >
                      <span>{apiUrlTestResult.message}</span>
                      {apiUrlTestResult.status > 0 && (
                        <span className="font-mono text-[11px] tabular-nums shrink-0" dir="ltr">
                          HTTP {apiUrlTestResult.status}
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center justify-between gap-2.5 pt-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleSavePermanentApiUrl(false)}
                      disabled={isSavingApiUrl || !permanentApiUrlInput.trim()}
                      className="min-h-[46px] px-5 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-black text-xs font-black cursor-pointer transition flex items-center justify-center gap-2 shadow-lg shadow-cyan-500/15"
                    >
                      <ShieldCheck size={16} />
                      <span>{isSavingApiUrl ? "جاري التعميم..." : "حفظ وتعميم لجميع المستخدمين"}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSavePermanentApiUrl(true)}
                      disabled={isSavingApiUrl || activeGlobalApiUrl === defaultProductionApiUrl}
                      className="min-h-[46px] px-4 rounded-xl bg-zinc-900 hover:bg-zinc-800 disabled:opacity-45 text-zinc-300 text-xs font-bold cursor-pointer transition"
                    >
                      استعادة الرابط الافتراضي
                    </button>
                  </div>

                  {(apiUrlUpdatedAtIso || apiUrlUpdatedBy) && (
                    <span className="text-[11px] text-zinc-500 font-semibold">
                      آخر تحديث:{' '}
                      {apiUrlUpdatedAtIso ? new Date(apiUrlUpdatedAtIso).toLocaleString('ar-EG') : 'الآن'}
                      {apiUrlUpdatedBy ? ` · ${apiUrlUpdatedBy}` : ''}
                    </span>
                  )}
                </div>
              </div>

              {(role === "owner" || role === "admin") && <AdminAppUpdateCard />}

              {(role === "owner" || role === "admin") && <AdminBanksControlCard />}

              {(role === "owner" || role === "admin") && <AdminSecretsChecklistCard />}

              {/* High-Concurrency Smart RAM Micro-Cache Engine */}
              <div className="bg-app-surface rounded-2xl p-4 sm:p-5 space-y-4">
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-sm font-black text-emerald-400 flex items-center gap-2">
                        <Zap size={16} />
                        <span>محرك الأداء العالي (Request Coalescing + RAM Cache)</span>
                      </h2>
                      <span className="text-xs font-bold text-zinc-300">
                        · {cacheStats?.mode !== "zero_live" ? "وضع RAM الذكي نشط" : "وضع المباشر الصافي"}
                      </span>
                    </div>
                    <p className="text-xs text-zinc-400 mt-1.5 leading-relaxed">
                      يدمج الطلبات المتزامنة في طلب واحد مع ذاكرة RAM مؤقتة على الخادم بدون ملفات تخزين قديمة.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleToggleServerCacheMode("10k_smart_ram")}
                      disabled={isUpdatingCacheMode || cacheStats?.mode !== "zero_live"}
                      className={`min-h-[42px] px-3.5 rounded-xl text-xs font-black transition cursor-pointer ${
                        cacheStats?.mode !== "zero_live"
                          ? "bg-emerald-500 text-black"
                          : "bg-zinc-900 text-zinc-300 hover:text-white border-zinc-800"
                      }`}
                    >
                      وضع RAM الذكي
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleServerCacheMode("zero_live")}
                      disabled={isUpdatingCacheMode || cacheStats?.mode === "zero_live"}
                      className={`min-h-[42px] px-3.5 rounded-xl text-xs font-black transition cursor-pointer ${
                        cacheStats?.mode === "zero_live"
                          ? "bg-cyan-500 text-black"
                          : "bg-zinc-900 text-zinc-300 hover:text-white border-zinc-800"
                      }`}
                    >
                      مباشر 100%
                    </button>
                    <button
                      type="button"
                      onClick={handlePurgeRamCacheNow}
                      disabled={isUpdatingCacheMode}
                      className="min-h-[42px] px-3.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 text-xs font-bold cursor-pointer transition"
                    >
                      تفريغ RAM الآن
                    </button>
                  </div>
                </div>

                <div className={`grid ${display.isCoverScreen ? "grid-cols-2" : "grid-cols-2 sm:grid-cols-5"} gap-2.5 pt-1`}>
                  <div className="bg-zinc-950 rounded-xl p-3">
                    <div className="text-[11px] text-zinc-400">مفاتيح RAM</div>
                    <div className="text-base font-black text-white mt-0.5 tabular-nums">
                      {cacheStats?.keys ?? 0} <span className="text-[11px] text-zinc-500 font-normal">/ {cacheStats?.maxKeys ?? 300}</span>
                    </div>
                  </div>
                  <div className="bg-zinc-950 rounded-xl p-3">
                    <div className="text-[11px] text-zinc-400">طلبات مدمجة</div>
                    <div className="text-base font-black text-emerald-400 mt-0.5 tabular-nums">
                      {cacheStats?.coalescedSaves ?? 0}
                    </div>
                  </div>
                  <div className="bg-zinc-950 rounded-xl p-3">
                    <div className="text-[11px] text-zinc-400">استجابات RAM</div>
                    <div className="text-base font-black text-cyan-400 mt-0.5 tabular-nums">
                      {cacheStats?.hits ?? 0}
                    </div>
                  </div>
                  <div className="bg-zinc-950 rounded-xl p-3">
                    <div className="text-[11px] text-zinc-400">طلبات جارية</div>
                    <div className="text-base font-black text-amber-400 mt-0.5 tabular-nums">
                      {cacheStats?.inFlightRequests ?? 0}
                    </div>
                  </div>
                  <div className="bg-zinc-950 rounded-xl p-3 col-span-2 sm:col-span-1">
                    <div className="text-[11px] text-zinc-400">تخزين القرص</div>
                    <div className="text-base font-black text-emerald-400 mt-0.5 tabular-nums">0</div>
                  </div>
                </div>
              </div>

              {/* Full Local + Server + Cloud Cache Flush Card */}
              <div className="bg-app-surface rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <h2 className="text-sm font-black text-cyan-400 flex items-center gap-2">
                    <Trash2 size={16} />
                    <span>تفريغ جميع الكاشات والتخزين المؤقت بالكامل (محلي + خادم + سحابي)</span>
                  </h2>
                  <p className="text-xs text-zinc-400 leading-relaxed">
                    يمسح جميع الكاشات المخزنة في الجهاز (RAM و IndexedDB و LocalStorage و CacheStorage) وكاش الخادم وجميع كاشات الأنمي والمانجا والسيرفرات السحابية في Firestore فوراً، مع الإبقاء على الحسابات والقوائم والتعليقات والإعدادات سليمة.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handlePurgeAllSystemCaches}
                  disabled={isPurgingAllCaches}
                  className="min-h-[46px] px-5 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-black text-xs font-black cursor-pointer transition shrink-0 flex items-center justify-center gap-2 shadow-lg shadow-cyan-500/15"
                >
                  <RefreshCw size={15} className={isPurgingAllCaches ? "animate-spin" : ""} />
                  <span>{isPurgingAllCaches ? "جاري التفريغ الشامل..." : "تفريغ الكاشات والتخزين الآن"}</span>
                </button>
              </div>

              {/* Season Reset & Factory Launch Wipe Side-by-Side on wide/book posture */}
              <div
                className="grid grid-cols-1 lg:grid-cols-2 gap-4"
                style={display.isBookPosture ? { gap: "var(--fold-hinge-gap, 24px)" } : undefined}
              >
                {/* Reset Season XP & Coins */}
                <div className="bg-app-surface rounded-2xl p-4 sm:p-5 space-y-4 flex flex-col justify-between">
                  <div>
                    <h2 className="text-sm font-black text-amber-400 flex items-center gap-2">
                      <RefreshCw size={16} />
                      <span>تصفير نقاط الخبرة والكوينز لموسم جديد</span>
                    </h2>
                    <p className="text-xs text-zinc-400 mt-1.5 leading-relaxed">
                      يعيد تعيين نقاط الخبرة والمستويات والكوينز وقوائم الأنمي لجميع الحسابات إلى الصفر مع الإبقاء على الحسابات المسجلة.
                    </p>
                  </div>

                  {!confirmResetModal ? (
                    <button
                      type="button"
                      onClick={() => setConfirmResetModal(true)}
                      className="min-h-[44px] px-5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 text-xs font-bold cursor-pointer transition w-fit"
                    >
                      بدء تصفير إحصائيات الموسم...
                    </button>
                  ) : (
                    <div className="bg-zinc-950 rounded-xl p-4 space-y-3">
                      <p className="text-xs font-bold text-amber-300">
                        هل أنت متأكد؟ سيتم تصفير الكوينز والمستويات لجميع الأعضاء الحاليين.
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => setConfirmResetModal(false)}
                          className="min-h-[40px] px-4 rounded-xl bg-zinc-800 text-zinc-300 text-xs font-bold cursor-pointer"
                        >
                          إلغاء
                        </button>
                        <button
                          type="button"
                          onClick={handleResetAllAccounts}
                          disabled={isResettingAll}
                          className="min-h-[40px] px-5 rounded-xl bg-amber-500 hover:bg-amber-400 text-black text-xs font-black cursor-pointer"
                        >
                          {isResettingAll ? "جاري التصفير..." : "تأكيد التصفير"}
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Full Factory Wipe for Official Launch */}
                <div className="bg-app-surface rounded-2xl p-4 sm:p-5 space-y-4 flex flex-col justify-between">
                  <div>
                    <h2 className="text-sm font-black text-rose-400 flex items-center gap-2">
                      <AlertTriangle size={16} />
                      <span>التنظيف الشامل للإطلاق الرسمي</span>
                    </h2>
                    <p className="text-xs text-zinc-400 mt-1.5 leading-relaxed">
                      يحذف كافة حسابات الأعضاء، التعليقات، التذاكر، التوصيات، والكاشات لتهيئة المنصة من جديد عند الإطلاق.
                    </p>
                  </div>

                  {!confirmFactoryWipeModal ? (
                    <button
                      type="button"
                      onClick={() => setConfirmFactoryWipeModal(true)}
                      className="min-h-[44px] px-5 rounded-xl bg-rose-600/20 hover:bg-rose-600/30 text-rose-300 text-xs font-black cursor-pointer transition flex items-center gap-2 w-fit"
                    >
                      <Trash2 size={14} />
                      <span>تنظيف شامل للمنصة والخوادم...</span>
                    </button>
                  ) : (
                    <div className="bg-zinc-950 rounded-xl p-4 space-y-3">
                      <p className="text-xs font-black text-rose-400">
                        تحذير نهائي: لا يمكن التراجع عن هذا الإجراء!
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => setConfirmFactoryWipeModal(false)}
                          disabled={isFactoryWiping}
                          className="min-h-[40px] px-4 rounded-xl bg-zinc-800 text-zinc-300 text-xs font-bold cursor-pointer"
                        >
                          إلغاء
                        </button>
                        <button
                          type="button"
                          onClick={handleFactoryWipeForLaunch}
                          disabled={isFactoryWiping}
                          className="min-h-[40px] px-5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black cursor-pointer flex items-center gap-1.5"
                        >
                          <Trash2 size={14} />
                          <span>{isFactoryWiping ? "جاري التنظيف..." : "تأكيد الحذف الشامل"}</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Live Admin Ad Preview Modal */}
          <RewardedVideoAdModal
            isOpen={isPreviewingAd}
            onClose={() => setIsPreviewingAd(false)}
            onRewardEarned={() => notify("اكتملت معاينة الإعلان بنجاح داخل التطبيق!")}
            monetization={{
              mode: monetizationMode,
              directLinkUrl,
              backupDirectLinkUrl,
              videoAdUrl,
              vastTagUrl,
              admobRewardedId,
              startIoEnabled,
              startIoAppId,
              startIoRewardedEnabled,
              scriptCode,
              requireClickVerification,
              cooldownSeconds: adCooldownSeconds,
              stayTime: Math.max(30, Number(stayTime) || 30),
              rewardCoins: adRewardCoins,
              rewardXp: adRewardXp,
              dailyLimit: adDailyLimit,
              customAds: customAdsList
            }}
            watchedToday={0}
            streakStep={5}
            streakBonusCoins={100}
          />
        </div>
      )}
    </>
  );
};

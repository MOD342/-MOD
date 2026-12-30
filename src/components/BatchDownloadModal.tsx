import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Download,
  X,
  CheckSquare,
  Square,
  ExternalLink,
  Smartphone,
  PlayCircle,
} from 'lucide-react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../firebase';
import ViewportPortal from './ViewportPortal';
import RewardedVideoAdModal, { type MonetizationConfig } from './RewardedVideoAdModal';
import {
  downloadManagerService,
  type BatchAnimeInput,
  type BatchEpisodeInput,
  type DownloadQualityPref,
  type DownloadTargetMode,
  formatQualityLabel,
} from '../services/downloadManagerService';
import { getUnifiedWorkTitle } from '../utils/animeTitleCleaner';
import { requestSystemStoragePermission } from '../utils/systemPermissions';
import { useAuth } from '../contexts/AuthContext';
import { isUserVipActive } from '../services/storeCatalogService';
import {
  isBatchDownloadAdUnlocked,
  markBatchDownloadUnlocked,
  useRemoteAdsConfig,
} from '../services/remoteAdsService';

interface BatchDownloadModalProps {
  isOpen: boolean;
  onClose: () => void;
  anime: BatchAnimeInput & { seasonsList?: any[] };
  episodes: BatchEpisodeInput[];
  seasonNumber?: number;
  isEpisodeWatched?: (epNum: number) => boolean;
  onStartDownloads: () => void;
}

const QUALITY_OPTIONS: { id: DownloadQualityPref; label: string; sub: string }[] = [
  { id: 'auto', label: 'تلقائي', sub: 'أفضل جودة متاحة' },
  { id: 'FHD', label: '1080p', sub: 'جودة عالية جداً' },
  { id: 'HD', label: '720p', sub: 'جودة متوازنة' },
  { id: 'SD', label: '480p', sub: 'حجم موفر' },
];

export default function BatchDownloadModal({
  isOpen,
  onClose,
  anime,
  episodes,
  seasonNumber = 1,
  isEpisodeWatched,
  onStartDownloads,
}: BatchDownloadModalProps) {
  const normalizedEpisodes = useMemo(() => {
    return (episodes || []).map((ep, idx) => {
      const rawNum = ep.num ?? idx + 1;
      const numVal = parseInt(String(rawNum).replace(/[^\d]/g, ''), 10);
      const epNum = !isNaN(numVal) && numVal > 0 ? numVal : idx + 1;
      return {
        ...ep,
        epNum,
        seasonNumber: Number(ep.seasonNumber || seasonNumber || 1),
        key: `${ep.id || ''}-${epNum}-${idx}`,
      };
    });
  }, [episodes, seasonNumber]);

  const contextKey = `${anime?._id || anime?.malId || 'anime'}__s${seasonNumber}`;
  const lastContextRef = useRef<string>('');

  const [selectedNums, setSelectedNums] = useState<number[]>(() =>
    normalizedEpisodes.slice(0, Math.min(5, normalizedEpisodes.length)).map((e) => e.epNum),
  );
  const [qualityPref, setQualityPref] = useState<DownloadQualityPref>(() => {
    try {
      const saved = localStorage.getItem('otakuhub_preferred_download_quality_v1');
      if (saved === 'auto' || saved === 'FHD' || saved === 'HD' || saved === 'SD') {
        return saved;
      }
    } catch {}
    return 'auto';
  });
  const [targetMode, setTargetMode] = useState<DownloadTargetMode>('internal');
  const [rangeStart, setRangeStart] = useState<string>(() =>
    normalizedEpisodes[0] ? String(normalizedEpisodes[0].epNum) : '1',
  );
  const [rangeEnd, setRangeEnd] = useState<string>(() =>
    normalizedEpisodes[normalizedEpisodes.length - 1]
      ? String(normalizedEpisodes[normalizedEpisodes.length - 1].epNum)
      : '1',
  );

  useEffect(() => {
    if (!isOpen && lastContextRef.current === contextKey) return;
    const validSet = new Set(normalizedEpisodes.map((e) => e.epNum));
    const isNewContext = lastContextRef.current !== contextKey;
    if (isNewContext) {
      lastContextRef.current = contextKey;
      setRangeStart(normalizedEpisodes[0] ? String(normalizedEpisodes[0].epNum) : '1');
      setRangeEnd(
        normalizedEpisodes[normalizedEpisodes.length - 1]
          ? String(normalizedEpisodes[normalizedEpisodes.length - 1].epNum)
          : '1',
      );
      setSelectedNums(
        normalizedEpisodes.slice(0, Math.min(5, normalizedEpisodes.length)).map((e) => e.epNum),
      );
      return;
    }
    setSelectedNums((prev) => {
      const filtered = prev.filter((n) => validSet.has(n));
      if (filtered.length === 0 && normalizedEpisodes.length > 0 && isOpen) {
        return normalizedEpisodes.slice(0, Math.min(5, normalizedEpisodes.length)).map((e) => e.epNum);
      }
      return filtered;
    });
  }, [isOpen, contextKey, normalizedEpisodes]);

  const selectedSet = useMemo(() => new Set(selectedNums), [selectedNums]);

  const toggleEpisode = (epNum: number) => {
    setSelectedNums((prev) =>
      prev.includes(epNum) ? prev.filter((n) => n !== epNum) : [...prev, epNum],
    );
  };

  const handleSelectAll = () => {
    setSelectedNums(normalizedEpisodes.map((e) => e.epNum));
  };

  const handleClearAll = () => {
    setSelectedNums([]);
  };

  const handleSelectUnwatched = () => {
    if (!isEpisodeWatched) {
      handleSelectAll();
      return;
    }
    const unwatched = normalizedEpisodes
      .filter((e) => !isEpisodeWatched(e.epNum))
      .map((e) => e.epNum);
    setSelectedNums(unwatched);
  };

  const handleApplyRange = () => {
    const min = parseInt(rangeStart, 10);
    const max = parseInt(rangeEnd, 10);
    if (isNaN(min) || isNaN(max)) return;
    const low = Math.min(min, max);
    const high = Math.max(min, max);
    const inRange = normalizedEpisodes
      .filter((e) => e.epNum >= low && e.epNum <= high)
      .map((e) => e.epNum);
    setSelectedNums(inRange);
  };

  const [monetizationConfig, setMonetizationConfig] = useState<MonetizationConfig>({
    mode: 'startio',
    directLinkUrl: '',
    scriptCode: '',
    startIoEnabled: true,
    startIoAppId: '211900287',
    startIoRewardedEnabled: true,
    stayTime: 30,
    rewardCoins: 0,
    rewardXp: 0,
    dailyLimit: 99,
  });
  const { userData } = useAuth();
  const remoteAds = useRemoteAdsConfig();
  const isVip = useMemo(() => isUserVipActive(userData), [userData]);
  const [showAdGate, setShowAdGate] = useState(false);
  const [adUnlockedBatch, setAdUnlockedBatch] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    getDoc(doc(db, 'globalSettings', 'monetization'))
      .then((snap) => {
        if (snap.exists()) {
          const data = snap.data() as any;
          setMonetizationConfig((prev) => ({
            ...prev,
            ...data,
            mode: data.mode || 'startio',
            startIoEnabled: data.startIoEnabled !== false,
            startIoAppId: String(data.startIoAppId || '').trim() || '211900287',
            startIoRewardedEnabled: data.startIoRewardedEnabled !== false,
          }));
        }
      })
      .catch(() => {});
  }, [isOpen]);

  const startBatchEnqueue = async () => {
    const chosen = normalizedEpisodes.filter((e) => selectedSet.has(e.epNum));
    if (chosen.length === 0) return;

    await requestSystemStoragePermission();
    try {
      localStorage.setItem('otakuhub_preferred_download_quality_v1', qualityPref);
    } catch {}
    downloadManagerService.enqueueBatch(
      anime,
      chosen.map((e) => ({
        id: e.id,
        link: e.link,
        num: e.epNum,
        title: e.title || `الحلقة ${e.epNum}`,
        seasonNumber: e.seasonNumber,
      })),
      qualityPref,
      targetMode,
    );

    setAdUnlockedBatch(false);
    setShowAdGate(false);
    onClose();
    onStartDownloads();
  };

  const requiresRewardedAd =
    !isVip &&
    selectedNums.length > 1 &&
    !adUnlockedBatch &&
    !isBatchDownloadAdUnlocked() &&
    monetizationConfig.startIoEnabled !== false &&
    monetizationConfig.startIoRewardedEnabled !== false;

  const handleConfirmDownload = async () => {
    const chosen = normalizedEpisodes.filter((e) => selectedSet.has(e.epNum));
    if (chosen.length === 0) return;

    if (requiresRewardedAd) {
      setShowAdGate(true);
      return;
    }

    await startBatchEnqueue();
  };

  return (
    <ViewportPortal>
      <AnimatePresence>
        {isOpen && (
          <div
            className="fixed inset-0 z-[130] flex items-end sm:items-center justify-center sm:p-4 font-sans"
            style={{
              height: 'var(--vv-height, 100dvh)',
            }}
            dir="rtl"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={onClose}
              className="absolute inset-0 bg-black/80 backdrop-blur-sm"
            />

            <motion.div
              initial={{ opacity: 0, y: 28 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 24 }}
              transition={{ duration: 0.2 }}
              className="relative w-full sm:max-w-2xl max-h-[88dvh] bg-[#0f0f13] rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden z-10"
            >
              {/* Drag handle for mobile bottom sheet feel */}
              <div className="sm:hidden w-10 h-1.5 bg-neutral-700 rounded-full mx-auto mt-3 shrink-0" />

              {/* Header */}
              <div className="px-5 py-4 border-b border-neutral-800/80 flex items-center justify-between gap-3 shrink-0">
                <div className="min-w-0">
                  <h2 className="text-base sm:text-lg font-black text-white truncate">
                    تنزيل عدة حلقات
                  </h2>
                  <p className="text-xs text-neutral-400 truncate mt-0.5">
                    {getUnifiedWorkTitle(anime, 'الأنمي')}
                    {anime?.seasonsList && anime.seasonsList.length > 1
                      ? ` · الموسم ${seasonNumber}`
                      : ''}
                    {` · ${normalizedEpisodes.length} حلقة متاحة`}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="إغلاق"
                  className="min-w-[44px] min-h-[44px] rounded-xl bg-neutral-900 hover:bg-neutral-800 text-neutral-300 flex items-center justify-center transition cursor-pointer shrink-0"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Scrollable Body */}
              <div className="flex-1 overflow-y-auto p-5 space-y-5 customize-scroll">
                {/* Quality Selection */}
                <section className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs sm:text-sm font-black text-white">اختر الجودة المطلوبة</h3>
                    <span className="text-[11px] text-neutral-400">
                      بديل تلقائي عند عدم التوفر
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {QUALITY_OPTIONS.map((q) => {
                      const active = qualityPref === q.id;
                      return (
                        <button
                          key={q.id}
                          type="button"
                          onClick={() => setQualityPref(q.id)}
                          className={`min-h-[52px] px-3 py-2 rounded-xl text-right transition flex flex-col justify-center cursor-pointer ${
                            active
                              ? 'bg-[#FF1744]/15 border-[#FF1744] text-white' : 'bg-neutral-900/70 border-neutral-800 text-neutral-300 hover:bg-neutral-800/80'}`}
                        >
                          <span className="text-xs sm:text-sm font-black tabular-nums">
                            {q.label}
                          </span>
                          <span className="text-[10px] text-neutral-400">{q.sub}</span>
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-[11px] text-neutral-400 leading-relaxed">
                    في حال عدم توفر الجودة المطلوبة لإحدى الحلقات، يقوم النظام تلقائياً باختيار أفضل جودة متاحة وإكمال التنزيل دون توقف.
                  </p>
                </section>

                {/* Download Manager Target */}
                <section className="space-y-2">
                  <h3 className="text-xs sm:text-sm font-black text-white">طريقة التنزيل</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setTargetMode('internal')}
                      className={`min-h-[48px] px-3.5 py-2.5 rounded-xl flex items-center gap-2.5 text-right transition cursor-pointer ${
                        targetMode ==='internal' ? 'bg-purple-600/15 border-purple-500 text-white' : 'bg-neutral-900/70 border-neutral-800 text-neutral-300 hover:bg-neutral-800'}`}
                    >
                      <Smartphone size={18} className="text-purple-400 shrink-0" />
                      <div className="min-w-0">
                        <div className="text-xs font-black">مدير التنزيلات الداخلي</div>
                        <div className="text-[10px] text-neutral-400">
                          إدارة الطابور، الإيقاف المؤقت، والتشغيل بدون إنترنت
                        </div>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setTargetMode('external')}
                      className={`min-h-[48px] px-3.5 py-2.5 rounded-xl flex items-center gap-2.5 text-right transition cursor-pointer ${
                        targetMode ==='external' ? 'bg-indigo-600/15 border-indigo-500 text-white' : 'bg-neutral-900/70 border-neutral-800 text-neutral-300 hover:bg-neutral-800'}`}
                    >
                      <ExternalLink size={18} className="text-indigo-400 shrink-0" />
                      <div className="min-w-0">
                        <div className="text-xs font-black">إرسال لمدير تنزيل خارجي</div>
                        <div className="text-[10px] text-neutral-400">
                          تجهيز الروابط المباشرة وتمريرها للتطبيق الخارجي
                        </div>
                      </div>
                    </button>
                  </div>
                </section>

                {/* Quick Selection Tools */}
                <section className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs sm:text-sm font-black text-white">
                      اختر الحلقات ({selectedNums.length})
                    </h3>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={handleSelectAll}
                        className="min-h-[36px] px-3 py-1.5 rounded-lg bg-neutral-900 hover:bg-neutral-800 text-xs font-bold text-neutral-200 transition cursor-pointer whitespace-nowrap"
                      >
                        تحديد الكل
                      </button>
                      {isEpisodeWatched && (
                        <button
                          type="button"
                          onClick={handleSelectUnwatched}
                          className="min-h-[36px] px-3 py-1.5 rounded-lg bg-neutral-900 hover:bg-neutral-800 text-xs font-bold text-neutral-200 transition cursor-pointer whitespace-nowrap"
                        >
                          غير المشاهدة
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={handleClearAll}
                        className="min-h-[36px] px-3 py-1.5 rounded-lg bg-neutral-900 hover:bg-neutral-800 text-xs font-bold text-neutral-400 transition cursor-pointer whitespace-nowrap"
                      >
                        إلغاء الكل
                      </button>
                    </div>
                  </div>

                  {/* Range Picker */}
                  {normalizedEpisodes.length > 6 && (
                    <div className="flex flex-wrap items-center gap-2 bg-neutral-900/50 rounded-xl p-2.5">
                      <span className="text-xs font-bold text-neutral-400">نطاق سريع:</span>
                      <input
                        type="text"
                        inputMode="numeric"
                        dir="ltr"
                        autoComplete="off"
                        value={rangeStart}
                        onChange={(e) => setRangeStart(e.target.value.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[^0-9]/g, ''))}
                        aria-label="من الحلقة"
                        className="w-20 min-h-[38px] bg-black/50 border border-neutral-800 rounded-lg px-2.5 text-xs font-bold text-white text-center tabular-nums focus:outline-none focus:border-[#FF1744]"
                      />
                      <span className="text-xs text-neutral-500">إلى</span>
                      <input
                        type="text"
                        inputMode="numeric"
                        dir="ltr"
                        autoComplete="off"
                        value={rangeEnd}
                        onChange={(e) => setRangeEnd(e.target.value.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[^0-9]/g, ''))}
                        aria-label="إلى الحلقة"
                        className="w-20 min-h-[38px] bg-black/50 border border-neutral-800 rounded-lg px-2.5 text-xs font-bold text-white text-center tabular-nums focus:outline-none focus:border-[#FF1744]"
                      />
                      <button
                        type="button"
                        onClick={handleApplyRange}
                        className="min-h-[38px] px-3.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-white text-xs font-black transition cursor-pointer whitespace-nowrap"
                      >
                        تطبيق النطاق
                      </button>
                    </div>
                  )}

                  {/* Episodes Grid */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                    {normalizedEpisodes.map((ep) => {
                      const isSelected = selectedSet.has(ep.epNum);
                      const watched = isEpisodeWatched ? isEpisodeWatched(ep.epNum) : false;
                      return (
                        <button
                          key={ep.key}
                          type="button"
                          onClick={() => toggleEpisode(ep.epNum)}
                          className={`min-h-[48px] px-3 py-2 rounded-xl flex items-center justify-between gap-2 text-right transition cursor-pointer ${
                            isSelected
                              ? 'bg-[#FF1744]/15 border-[#FF1744]/70 text-white' : 'bg-neutral-900/60 border-neutral-800/90 text-neutral-300 hover:bg-neutral-800/80'}`}
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-black tabular-nums truncate">
                              الحلقة {ep.epNum}
                            </div>
                            {watched && (
                              <div className="text-[10px] text-emerald-400 font-semibold">
                                تمت المشاهدة
                              </div>
                            )}
                          </div>
                          {isSelected ? (
                            <CheckSquare size={17} className="text-[#FF1744] shrink-0" />
                          ) : (
                            <Square size={17} className="text-neutral-500 shrink-0" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </section>
              </div>

              {/* Sticky Bottom CTA */}
              <div
                className="px-5 py-4 border-t border-neutral-800 bg-[#0c0c10] flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 shrink-0"
                style={{ paddingBottom: 'calc(var(--safe-bottom, 0px) + 1rem)' }}
              >
                <div className="text-xs text-neutral-300 font-bold tabular-nums">
                  <span>{selectedNums.length} حلقات محددة</span>
                  <span className="mx-1.5 text-neutral-600">·</span>
                  <span className="text-neutral-400">{formatQualityLabel(qualityPref)}</span>
                </div>
                <button
                  type="button"
                  disabled={selectedNums.length === 0}
                  onClick={() => void handleConfirmDownload()}
                  className="min-h-[48px] px-6 py-2.5 rounded-xl bg-[#FF1744] hover:bg-red-600 disabled:opacity-40 disabled:pointer-events-none text-white font-black text-xs sm:text-sm flex items-center justify-center gap-2 shadow-lg shadow-red-600/20 transition cursor-pointer whitespace-nowrap"
                >
                  {requiresRewardedAd ? <PlayCircle size={17} /> : <Download size={17} />}
                  <span>
                    {requiresRewardedAd
                      ? `إعلان قصير وتنزيل (${selectedNums.length})`
                      : isVip && selectedNums.length > 1
                        ? `تنزيل مباشر · VIP (${selectedNums.length})`
                        : `بدء التنزيل (${selectedNums.length})`}
                  </span>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <RewardedVideoAdModal
        isOpen={showAdGate}
        autoCloseOnComplete
        onClose={() => setShowAdGate(false)}
        onRewardEarned={async () => {
          markBatchDownloadUnlocked(remoteAds.batchUnlockMinutes);
          setAdUnlockedBatch(true);
          await startBatchEnqueue();
        }}
        monetization={monetizationConfig}
        watchedToday={0}
        streakStep={99}
        streakBonusCoins={0}
        rewardHeadline="تم فتح التنزيل المتعدد للحلقات!"
        rewardBadgeLabel={`بدء تنزيل ${selectedNums.length} حلقة`}
        closeButtonLabel="متابعة إلى مدير التنزيلات"
      />
    </ViewportPortal>
  );
}

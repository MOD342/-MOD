import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Download,
  X,
  CheckSquare,
  Square,
  BookOpen,
  HardDrive,
  PlayCircle,
} from 'lucide-react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../firebase';
import ViewportPortal from './ViewportPortal';
import RewardedVideoAdModal, { type MonetizationConfig } from './RewardedVideoAdModal';
import {
  downloadManagerService,
  formatBytes,
  type BatchMangaInput,
  type BatchChapterInput,
  type MangaChapterQuality,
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

interface BatchChapterDownloadModalProps {
  isOpen: boolean;
  onClose: () => void;
  manga: BatchMangaInput;
  chapters: BatchChapterInput[];
  isChapterRead?: (chapterNum: string | number) => boolean;
  onStartDownloads: () => void;
}

const AVG_BYTES_PER_PAGE: Record<MangaChapterQuality, number> = {
  high: 385 * 1024,  // ~385 KB/page (full quality)
  saver: 145 * 1024, // ~145 KB/page (data-saver compressed)
};
const FALLBACK_PAGES_PER_CHAPTER = 24;

export default function BatchChapterDownloadModal({
  isOpen,
  onClose,
  manga,
  chapters,
  isChapterRead,
  onStartDownloads,
}: BatchChapterDownloadModalProps) {
  const orderedChapters = useMemo(() => {
    return [...(chapters || [])].sort(
      (a, b) => parseFloat(String(a.num || 0)) - parseFloat(String(b.num || 0)),
    );
  }, [chapters]);

  const contextKey = `${manga?._id || 'manga'}__${orderedChapters.length}`;
  const lastContextRef = useRef<string>('');

  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    orderedChapters.slice(0, Math.min(5, orderedChapters.length)).map((c) => c.id),
  );
  const [chapterQuality, setChapterQuality] = useState<MangaChapterQuality>('high');
  const [rangeStart, setRangeStart] = useState<string>(() =>
    orderedChapters[0] ? String(orderedChapters[0].num) : '1',
  );
  const [rangeEnd, setRangeEnd] = useState<string>(() =>
    orderedChapters[orderedChapters.length - 1]
      ? String(orderedChapters[orderedChapters.length - 1].num)
      : '10',
  );

  useEffect(() => {
    if (orderedChapters.length === 0) {
      setSelectedIds([]);
      return;
    }
    const validIds = new Set(orderedChapters.map((c) => c.id));
    if (lastContextRef.current !== contextKey) {
      lastContextRef.current = contextKey;
      setRangeStart(String(orderedChapters[0].num || '1'));
      setRangeEnd(String(orderedChapters[orderedChapters.length - 1].num || '10'));
      setSelectedIds((prev) => {
        const preserved = prev.filter((id) => validIds.has(id));
        if (preserved.length > 0) return preserved;
        return orderedChapters.slice(0, Math.min(5, orderedChapters.length)).map((c) => c.id);
      });
    } else if (isOpen) {
      setSelectedIds((prev) => {
        const preserved = prev.filter((id) => validIds.has(id));
        if (preserved.length > 0) return preserved;
        return orderedChapters.slice(0, Math.min(5, orderedChapters.length)).map((c) => c.id);
      });
    }
  }, [isOpen, contextKey, orderedChapters]);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  const estimation = useMemo(() => {
    const selected = orderedChapters.filter((c) => selectedSet.has(c.id));
    let knownPages = 0;
    let unknownChapters = 0;
    for (const ch of selected) {
      const p = Number(ch.pagesCount || 0);
      if (p > 0) knownPages += p;
      else unknownChapters += 1;
    }
    const avgPerKnown =
      selected.length - unknownChapters > 0
        ? Math.max(12, Math.round(knownPages / (selected.length - unknownChapters)))
        : FALLBACK_PAGES_PER_CHAPTER;
    const totalEstimatedPages = knownPages + unknownChapters * avgPerKnown;
    const highBytes = totalEstimatedPages * AVG_BYTES_PER_PAGE.high;
    const saverBytes = totalEstimatedPages * AVG_BYTES_PER_PAGE.saver;
    return {
      totalEstimatedPages,
      highBytes,
      saverBytes,
      activeBytes: chapterQuality === 'saver' ? saverBytes : highBytes,
      hasFallbackEstimate: unknownChapters > 0,
    };
  }, [orderedChapters, selectedSet, chapterQuality]);

  const toggleChapter = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const handleSelectAll = () => {
    setSelectedIds(orderedChapters.map((c) => c.id));
  };

  const handleClearAll = () => {
    setSelectedIds([]);
  };

  const handleSelectUnread = () => {
    if (!isChapterRead) {
      handleSelectAll();
      return;
    }
    setSelectedIds(
      orderedChapters.filter((c) => !isChapterRead(c.num)).map((c) => c.id),
    );
  };

  const handleApplyRange = () => {
    const min = parseFloat(rangeStart);
    const max = parseFloat(rangeEnd);
    if (isNaN(min) || isNaN(max)) return;
    const low = Math.min(min, max);
    const high = Math.max(min, max);
    setSelectedIds(
      orderedChapters
        .filter((c) => {
          const val = parseFloat(String(c.num || 0));
          return !isNaN(val) && val >= low && val <= high;
        })
        .map((c) => c.id),
    );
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
    const chosen = orderedChapters.filter((c) => selectedSet.has(c.id));
    if (chosen.length === 0) return;

    await requestSystemStoragePermission();
    downloadManagerService.enqueueMangaBatch(manga, chosen, chapterQuality);
    setAdUnlockedBatch(false);
    setShowAdGate(false);
    onClose();
    onStartDownloads();
  };

  const requiresRewardedAd =
    !isVip &&
    selectedIds.length > 1 &&
    !adUnlockedBatch &&
    !isBatchDownloadAdUnlocked() &&
    monetizationConfig.startIoEnabled !== false &&
    monetizationConfig.startIoRewardedEnabled !== false;

  const handleConfirm = async () => {
    const chosen = orderedChapters.filter((c) => selectedSet.has(c.id));
    if (chosen.length === 0) return;

    if (requiresRewardedAd) {
      setShowAdGate(true);
      return;
    }

    await startBatchEnqueue();
  };

  const normalizeNumText = (val: string) =>
    val
      .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
      .replace(/[^0-9.]/g, '')
      .replace(/(\..*)\./g, '$1');

  return (
    <ViewportPortal>
      <AnimatePresence>
        {isOpen && (
          <div
            className="fixed inset-0 z-[130] flex items-end sm:items-center justify-center sm:p-4 font-sans"
            style={{ height: 'var(--vv-height, 100dvh)' }}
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
              <div className="sm:hidden w-10 h-1.5 bg-neutral-700 rounded-full mx-auto mt-3 shrink-0" />

              {/* Header */}
              <div className="px-5 py-4 border-b border-neutral-800/80 flex items-center justify-between gap-3 shrink-0">
                <div className="min-w-0">
                  <h2 className="text-base sm:text-lg font-black text-white truncate">
                    تنزيل عدة فصول للقراءة أوفلاين
                  </h2>
                  <p className="text-xs text-neutral-400 truncate mt-0.5 tabular-nums">
                    {getUnifiedWorkTitle(manga, 'مانجا')} · {orderedChapters.length} فصل متاح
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

              {/* Body */}
              <div className="flex-1 overflow-y-auto p-5 space-y-4 customize-scroll">
                <div className="bg-neutral-900/60 rounded-2xl p-3.5 flex items-center gap-3">
                  <BookOpen size={18} className="text-[#FF1744] shrink-0" />
                  <p className="text-xs text-neutral-300 leading-relaxed">
                    يتم حفظ صفحات الفصول المحددة داخل الجهاز لتتمكن من قراءتها لاحقاً في أي وقت بدون إنترنت.
                  </p>
                </div>

                {/* Quality Selector & Live Size Estimation */}
                <section className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs sm:text-sm font-black text-white">
                      اختر جودة الصفحات
                    </h3>
                    {selectedIds.length > 0 && (
                      <span className="text-[11px] font-bold text-amber-300 flex items-center gap-1 tabular-nums">
                        <HardDrive size={12} />
                        <span>
                          الحجم المتوقع: ~{formatBytes(estimation.activeBytes)}
                        </span>
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setChapterQuality('high')}
                      className={`min-h-[60px] px-3.5 py-2.5 rounded-xl text-right transition flex flex-col justify-center cursor-pointer ${
                        chapterQuality ==='high' ? 'bg-[#FF1744]/15 border-[#FF1744] text-white' : 'bg-neutral-900/70 border-neutral-800 text-neutral-300 hover:bg-neutral-800/80'}`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs sm:text-sm font-black">جودة أصلية (عالية)</span>
                        {selectedIds.length > 0 && (
                          <span className="text-[11px] font-black text-neutral-200 tabular-nums" dir="ltr">
                            ~{formatBytes(estimation.highBytes)}
                          </span>
                        )}
                      </div>
                      <span className="text-[10px] text-neutral-400 mt-0.5">
                        أعلى دقة ووضوح للنصوص والرسوم
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setChapterQuality('saver')}
                      className={`min-h-[60px] px-3.5 py-2.5 rounded-xl text-right transition flex flex-col justify-center cursor-pointer ${
                        chapterQuality ==='saver' ? 'bg-[#FF1744]/15 border-[#FF1744] text-white' : 'bg-neutral-900/70 border-neutral-800 text-neutral-300 hover:bg-neutral-800/80'}`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs sm:text-sm font-black">جودة موفرة (مضغوطة)</span>
                        {selectedIds.length > 0 && (
                          <span className="text-[11px] font-black text-emerald-300 tabular-nums" dir="ltr">
                            ~{formatBytes(estimation.saverBytes)}
                          </span>
                        )}
                      </div>
                      <span className="text-[10px] text-neutral-400 mt-0.5">
                        توفر نحو 60% من المساحة والبيانات
                      </span>
                    </button>
                  </div>
                </section>

                {/* Quick Controls */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs sm:text-sm font-black text-white tabular-nums">
                    اختر الفصول ({selectedIds.length})
                  </h3>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleSelectAll}
                      className="min-h-[38px] px-3 rounded-lg bg-neutral-900 hover:bg-neutral-800 text-xs font-bold text-neutral-200 transition cursor-pointer whitespace-nowrap"
                    >
                      تحديد الكل
                    </button>
                    {isChapterRead && (
                      <button
                        type="button"
                        onClick={handleSelectUnread}
                        className="min-h-[38px] px-3 rounded-lg bg-neutral-900 hover:bg-neutral-800 text-xs font-bold text-neutral-200 transition cursor-pointer whitespace-nowrap"
                      >
                        غير المقروءة فقط
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleClearAll}
                      className="min-h-[38px] px-3 rounded-lg bg-neutral-900 hover:bg-neutral-800 text-xs font-bold text-neutral-400 transition cursor-pointer whitespace-nowrap"
                    >
                      إلغاء التحديد
                    </button>
                  </div>
                </div>

                {/* Range Selector */}
                {orderedChapters.length > 6 && (
                  <div className="flex flex-wrap items-center gap-2 bg-neutral-900/50 rounded-xl p-2.5">
                    <span className="text-xs font-bold text-neutral-400">نطاق سريع:</span>
                    <input
                      type="text"
                      inputMode="decimal"
                      dir="ltr"
                      autoComplete="off"
                      value={rangeStart}
                      onChange={(e) => setRangeStart(normalizeNumText(e.target.value))}
                      aria-label="من فصل"
                      className="w-20 min-h-[38px] bg-black/50 border border-neutral-800 rounded-lg px-2.5 text-xs font-bold text-white text-center tabular-nums focus:outline-none focus:border-[#FF1744]"
                    />
                    <span className="text-xs text-neutral-500">إلى</span>
                    <input
                      type="text"
                      inputMode="decimal"
                      dir="ltr"
                      autoComplete="off"
                      value={rangeEnd}
                      onChange={(e) => setRangeEnd(normalizeNumText(e.target.value))}
                      aria-label="إلى فصل"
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

                {/* Chapter Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                  {orderedChapters.map((ch) => {
                    const isSelected = selectedSet.has(ch.id);
                    const read = isChapterRead ? isChapterRead(ch.num) : false;
                    const estPages = Number(ch.pagesCount || 0) || FALLBACK_PAGES_PER_CHAPTER;
                    const estChBytes = estPages * AVG_BYTES_PER_PAGE[chapterQuality];
                    return (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => toggleChapter(ch.id)}
                        className={`min-h-[52px] px-3 py-2 rounded-xl flex items-center justify-between gap-2 text-right transition cursor-pointer ${
                          isSelected
                            ? 'bg-[#FF1744]/15 border-[#FF1744]/70 text-white' : 'bg-neutral-900/60 border-neutral-800/90 text-neutral-300 hover:bg-neutral-800/80'}`}
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-black tabular-nums truncate">
                            الفصل {ch.num}
                            {(() => {
                              const raw = ch.title ? String(ch.title).trim() : '';
                              const cleaned = raw
                                .replace(/^(?:chapter|ch\.?|الفصل)\s*\d+(?:\.\d+)?\s*(?:[:\-–—|·]\s*)?/i, '')
                                .replace(/^[:\-–—|·]\s*/, '')
                                .trim();
                              return cleaned && !/^\d+(?:\.\d+)?$/.test(cleaned) && cleaned !== String(ch.num || '').trim()
                                ? ` : ${cleaned}`
                                : '';
                            })()}
                          </div>
                          <div className="text-[10px] text-neutral-400 tabular-nums truncate">
                            {ch.language === 'en' ? 'إنجليزي' : 'عربي'}
                            {ch.pagesCount ? ` · ${ch.pagesCount} ص` : ''}
                            {` · ~${formatBytes(estChBytes)}`}
                            {read ? ' · مقروء' : ''}
                          </div>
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
              </div>

              {/* Sticky Footer */}
              <div
                className="px-5 py-4 border-t border-neutral-800 bg-[#0c0c10] flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 shrink-0"
                style={{ paddingBottom: 'calc(var(--safe-bottom, 0px) + 1rem)' }}
              >
                <div className="space-y-0.5 text-xs text-neutral-300 font-bold tabular-nums">
                  <div>
                    {selectedIds.length} فصول محددة ·{' '}
                    <span className="text-amber-300">
                      {chapterQuality === 'saver' ? 'جودة موفرة' : 'جودة أصلية'}
                    </span>
                  </div>
                  {selectedIds.length > 0 && (
                    <div className="text-[11px] text-neutral-400">
                      الحجم التقديري: ~{formatBytes(estimation.activeBytes)} ({estimation.totalEstimatedPages} صفحة تقريباً)
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  disabled={selectedIds.length === 0}
                  onClick={() => void handleConfirm()}
                  className="min-h-[48px] px-6 py-2.5 rounded-xl bg-[#FF1744] hover:bg-red-600 disabled:opacity-40 disabled:pointer-events-none text-white font-black text-xs sm:text-sm flex items-center justify-center gap-2 shadow-lg shadow-red-600/20 transition cursor-pointer whitespace-nowrap"
                >
                  {requiresRewardedAd ? <PlayCircle size={17} /> : <Download size={17} />}
                  <span>
                    {requiresRewardedAd
                      ? `إعلان قصير وتنزيل ${selectedIds.length} فصل`
                      : isVip && selectedIds.length > 1
                        ? `تنزيل مباشر · VIP (${selectedIds.length} فصل)`
                        : `بدء تنزيل ${selectedIds.length} فصل`}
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
        rewardHeadline="تم فتح التنزيل المتعدد للفصول!"
        rewardBadgeLabel={`بدء تنزيل ${selectedIds.length} فصل`}
        closeButtonLabel="متابعة إلى مدير التنزيلات"
      />
    </ViewportPortal>
  );
}

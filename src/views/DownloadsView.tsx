import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronRight,
  ChevronDown,
  Download,
  Pause,
  Play,
  RotateCcw,
  Trash2,
  ExternalLink,
  FolderDown,
  FolderOpen,
  PauseCircle,
  PlayCircle,
  X,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  Tv,
  BookOpen,
  Search,
  Settings,
} from 'lucide-react';
import {
  downloadManagerService,
  useDownloadQueue,
  useDownloadSettings,
  formatBytes,
  formatSpeed,
  formatQualityLabel,
  type DownloadQueueItem,
  type SegmentConcurrencyPref,
} from '../services/downloadManagerService';
import { Capacitor } from '@capacitor/core';
import {
  checkSystemPermissionsStatus,
  requestSystemStoragePermission,
  requestNativeSafDownloadFolder,
  getNativeSafDownloadFolderLabel,
  getBatteryOptimizationStatus,
  requestBatteryOptimizationExemption,
  type SystemPermissionsSummary,
} from '../utils/systemPermissions';
import {
  resolveDownloadFolderLocation,
  isBrowserDirectoryPickerSupported,
  getSavedBrowserDownloadsFolderName,
  pickBrowserDownloadsDirectory,
  openWorkDownloadFolder,
} from '../utils/deviceDownloadStorage';
import { openExternalPlayer } from '../utils/externalNavigation';
import { resolveAbsoluteApiUrlForExternalIntent } from '../utils/apiUrl';
import { getUnifiedWorkTitle } from '../utils/animeTitleCleaner';
import ViewportPortal from '../components/ViewportPortal';
import CutoutHeaderBar from '../components/CutoutHeaderBar';
import ContainedArtwork from '../components/ContainedArtwork';
import { TriMediaFilterSwitch } from '../components/MediaKindSwitch';

interface DownloadsViewProps {
  onBack: () => void;
  onExplore?: () => void;
  onOpenAnime?: (animeId: string) => void;
  onOpenManga?: (mangaId: string) => void;
  onOpenOfflineChapter?: (item: DownloadQueueItem) => void;
}

type FilterKey = 'all' | 'active' | 'completed' | 'paused';
type MediaScope = 'all' | 'anime' | 'manga';

interface WorkGroup {
  groupKey: string;
  itemType: 'episode' | 'chapter';
  workId: string;
  title: string;
  posterUrl?: string;
  items: DownloadQueueItem[];
  activeCount: number;
  completedCount: number;
  pausedCount: number;
  failedCount: number;
  totalBytes: number;
  downloadedBytes: number;
  avgProgress: number;
  latestUpdatedAt: number;
}

function parseNumericOrder(val?: string | number): number {
  const match = String(val || '').match(/(\d+(?:\.\d+)?)/);
  return match ? parseFloat(match[1]) : Number.MAX_SAFE_INTEGER;
}

export default function DownloadsView({
  onBack,
  onExplore,
  onOpenAnime,
  onOpenManga,
  onOpenOfflineChapter,
}: DownloadsViewProps) {
  const items = useDownloadQueue();
  const [dlSettings, updateDlSettings] = useDownloadSettings();
  const [filter, setFilter] = useState<FilterKey>('all');
  const [mediaScope, setMediaScope] = useState<MediaScope>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showSearchBar, setShowSearchBar] = useState(false);
  const [showSettingsSheet, setShowSettingsSheet] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});
  const [feedback, setFeedback] = useState<string | null>(null);
  const [isNativePlatform] = useState(() => Capacitor.isNativePlatform());
  const [permSnap, setPermSnap] = useState<SystemPermissionsSummary | null>(null);
  const [nativeSafLabel, setNativeSafLabel] = useState<string>(() =>
    getNativeSafDownloadFolderLabel(),
  );
  const [browserDirSupported] = useState(() => isBrowserDirectoryPickerSupported());
  const [linkedFolderName, setLinkedFolderName] = useState<string | null>(null);
  const [batteryOpt, setBatteryOpt] = useState<{ supported: boolean; ignoring: boolean }>(() =>
    getBatteryOptimizationStatus(),
  );

  useEffect(() => {
    if (showSearchBar) {
      const raf = requestAnimationFrame(() => searchInputRef.current?.focus());
      return () => cancelAnimationFrame(raf);
    }
  }, [showSearchBar]);

  useEffect(() => {
    const refreshSystemStatus = () => {
      void checkSystemPermissionsStatus().then(setPermSnap);
      setBatteryOpt(getBatteryOptimizationStatus());
    };
    refreshSystemStatus();
    if (browserDirSupported) {
      void getSavedBrowserDownloadsFolderName().then((name) => {
        setLinkedFolderName(name);
      });
    }
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        refreshSystemStatus();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', refreshSystemStatus);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', refreshSystemStatus);
    };
  }, [browserDirSupported]);

  const counts = useMemo(() => {
    let active = 0;
    let completed = 0;
    let paused = 0;
    let failed = 0;
    let animeCount = 0;
    let mangaCount = 0;
    for (const item of items) {
      if (item.itemType === 'chapter') mangaCount++;
      else animeCount++;
      if (item.status === 'queued' || item.status === 'resolving' || item.status === 'downloading') {
        active++;
      } else if (item.status === 'completed') {
        completed++;
      } else {
        paused++;
        if (item.status === 'failed') failed++;
      }
    }
    return { all: items.length, active, completed, paused, failed, animeCount, mangaCount };
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (mediaScope === 'anime' && item.itemType === 'chapter') return false;
      if (mediaScope === 'manga' && item.itemType !== 'chapter') return false;
      if (q) {
        const hay = `${item.animeTitle || ''} ${item.episodeTitle || ''} ${item.chapterTitle || ''} ${item.episodeNum || ''} ${item.chapterNum || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (filter === 'all') return true;
      if (filter === 'active') {
        return item.status === 'queued' || item.status === 'resolving' || item.status === 'downloading';
      }
      if (filter === 'completed') return item.status === 'completed';
      return item.status === 'paused' || item.status === 'failed';
    });
  }, [items, filter, mediaScope, searchQuery]);

  const groupedWorks = useMemo<WorkGroup[]>(() => {
    const map = new Map<string, WorkGroup>();

    for (const item of filteredItems) {
      const isChapter = item.itemType === 'chapter';
      const workId = String(isChapter ? item.mangaId || item.animeId : item.animeId || item.animeTitle);
      const groupKey = `${isChapter ? 'manga' : 'anime'}:${workId || item.animeTitle}`;

      let group = map.get(groupKey);
      if (!group) {
        const normalizedTitle = getUnifiedWorkTitle(
          {
            title: item.animeTitle,
            englishTitle: item.englishTitle,
            romajiTitle: item.romajiTitle,
          },
          isChapter ? 'مانجا' : 'أنمي',
        );
        group = {
          groupKey,
          itemType: isChapter ? 'chapter' : 'episode',
          workId,
          title: normalizedTitle,
          posterUrl: item.posterUrl,
          items: [],
          activeCount: 0,
          completedCount: 0,
          pausedCount: 0,
          failedCount: 0,
          totalBytes: 0,
          downloadedBytes: 0,
          avgProgress: 0,
          latestUpdatedAt: item.updatedAt || item.createdAt || 0,
        };
        map.set(groupKey, group);
      }

      if (!group.posterUrl && item.posterUrl) group.posterUrl = item.posterUrl;
      group.items.push(item);
      group.latestUpdatedAt = Math.max(group.latestUpdatedAt, item.updatedAt || item.createdAt || 0);

      if (item.status === 'queued' || item.status === 'resolving' || item.status === 'downloading') {
        group.activeCount++;
      } else if (item.status === 'completed') {
        group.completedCount++;
      } else if (item.status === 'failed') {
        group.failedCount++;
        group.pausedCount++;
      } else {
        group.pausedCount++;
      }

      const itemSize =
        item.totalBytes > 0
          ? item.totalBytes
          : item.status === 'completed'
            ? item.downloadedBytes || 0
            : 0;
      group.totalBytes += itemSize;
      group.downloadedBytes += item.downloadedBytes || 0;
    }

    const groups = Array.from(map.values());
    for (const g of groups) {
      g.items.sort((a, b) => {
        if ((a.seasonNumber || 1) !== (b.seasonNumber || 1)) {
          return (a.seasonNumber || 1) - (b.seasonNumber || 1);
        }
        return (
          parseNumericOrder(a.chapterNum || a.episodeNum) -
          parseNumericOrder(b.chapterNum || b.episodeNum)
        );
      });
      const sumPct = g.items.reduce(
        (acc, it) => acc + (it.status === 'completed' ? 100 : Math.max(0, it.progress || 0)),
        0,
      );
      g.avgProgress = g.items.length > 0 ? Math.round(sumPct / g.items.length) : 0;
    }

    groups.sort((a, b) => {
      if (a.activeCount > 0 && b.activeCount === 0) return -1;
      if (b.activeCount > 0 && a.activeCount === 0) return 1;
      return b.latestUpdatedAt - a.latestUpdatedAt;
    });

    return groups;
  }, [filteredItems]);

  const isGroupExpanded = (group: WorkGroup, index: number): boolean => {
    if (searchQuery.trim().length > 0) return true;
    if (Object.prototype.hasOwnProperty.call(expandedGroups, group.groupKey)) {
      return expandedGroups[group.groupKey];
    }
    return group.activeCount > 0 || index === 0 || groupedWorks.length <= 2;
  };

  const toggleGroup = (group: WorkGroup, index: number) => {
    const current = isGroupExpanded(group, index);
    setExpandedGroups((prev) => ({ ...prev, [group.groupKey]: !current }));
  };

  const handleRemoveGroup = (group: WorkGroup) => {
    for (const item of group.items) {
      downloadManagerService.removeItem(item.id);
    }
  };

  const handleOpenWorkFolder = async (group: WorkGroup) => {
    const res = await openWorkDownloadFolder({
      itemType: group.itemType,
      workTitle: group.title,
    });
    if (!res.opened) {
      setFeedback(`مسار مجلد العمل: ${res.displayDir}`);
      setTimeout(() => setFeedback(null), 4500);
    }
  };

  const handleOpenCompletedItem = async (item: DownloadQueueItem) => {
    if (item.status !== 'completed') return;
    if (item.itemType === 'chapter') {
      if (item.hasOfflineFile) {
        onOpenOfflineChapter?.(item);
      } else {
        setFeedback('ملف الفصل غير متاح أوفلاين حالياً.');
        setTimeout(() => setFeedback(null), 3000);
      }
      return;
    }

    const epTitle = `${getUnifiedWorkTitle({ title: item.animeTitle, englishTitle: item.englishTitle, romajiTitle: item.romajiTitle }, 'أنمي')} · الحلقة ${item.episodeNum}`;
    const candidateTarget =
      item.savedNativeUri ||
      item.externalDirectUrl ||
      (item.downloadUrl ? resolveAbsoluteApiUrlForExternalIntent(item.downloadUrl) : '');

    if (candidateTarget) {
      const opened = await openExternalPlayer(
        candidateTarget,
        epTitle,
        item.externalDirectMime || 'video/*',
      );
      if (opened) return;
    }

    const folderRes = await openWorkDownloadFolder({
      itemType: 'episode',
      workTitle: item.animeTitle,
      englishTitle: item.englishTitle,
      romajiTitle: item.romajiTitle,
    });
    setFeedback(`شغّل الحلقة عبر مشغل الفيديو الخارجي من مجلد: ${folderRes.displayDir}`);
    setTimeout(() => setFeedback(null), 4500);
  };

  const handleSaveDevice = async (item: DownloadQueueItem) => {
    const res = await downloadManagerService.saveItemToDeviceDetailed(item.id);
    if (!res.ok) {
      setFeedback('تعذر العثور على الملف المحفوظ، يرجى إعادة المحاولة.');
      setTimeout(() => setFeedback(null), 3500);
      return;
    }
    if (res.displayPath) {
      setFeedback(`تم الحفظ في: ${res.displayPath}`);
      setTimeout(() => setFeedback(null), 4500);
    }
  };

  const handleLinkBrowserFolder = async () => {
    const res = await pickBrowserDownloadsDirectory();
    if (res.ok && res.name) {
      setLinkedFolderName(res.name);
      setFeedback(`تم ربط مجلد "${res.name}" — سيتم حفظ التنزيلات داخل: اوتاكو MOD / القسم / العمل.`);
      setTimeout(() => setFeedback(null), 5000);
    } else if (res.error) {
      setFeedback(res.error);
      setTimeout(() => setFeedback(null), 4000);
    }
  };

  const handleExternalHandoff = async (item: DownloadQueueItem) => {
    const ok = await downloadManagerService.sendItemToExternalManager(item.id);
    if (!ok) {
      setFeedback('الرابط غير متاح للتمرير الخارجي حالياً.');
      setTimeout(() => setFeedback(null), 3500);
    }
  };

  const handleRequestNativeStorage = async () => {
    await requestSystemStoragePermission();
    const updated = await checkSystemPermissionsStatus();
    setPermSnap(updated);
    if (updated.storage === 'granted') {
      setFeedback('تم تفعيل إذن التخزين بنجاح.');
      setTimeout(() => setFeedback(null), 3500);
    }
  };

  const handleSelectNativeSafFolder = async () => {
    const res = await requestNativeSafDownloadFolder();
    const updated = await checkSystemPermissionsStatus();
    setPermSnap(updated);
    if (res.ok) {
      setNativeSafLabel(res.label || 'مجلد مخصص');
      setFeedback(`تم اختيار مجلد الحفظ: ${res.label || 'مجلد مخصص'}`);
      setTimeout(() => setFeedback(null), 4000);
    }
  };

  const renderRowSubtitle = (item: DownloadQueueItem): string => {
    const isChapter = item.itemType === 'chapter';
    const baseQualityLabel = isChapter
      ? item.chapterQuality === 'saver'
        ? 'جودة موفرة'
        : item.resolvedQuality || 'عالية'
      : formatQualityLabel(item.resolvedQuality || item.requestedQuality);
    const qualityOrLang =
      !isChapter && item.usedFallbackQuality
        ? `${baseQualityLabel} (جودة بديلة)`
        : baseQualityLabel;
    const hasExactOrEstTotal = item.totalBytes > 0;
    const totalLabel = hasExactOrEstTotal
      ? `${item.isEstimatedSize && item.status !== 'completed' ? '~' : ''}${formatBytes(item.totalBytes)}`
      : '';
    const completedSizeLabel =
      item.status === 'completed'
        ? formatBytes(item.totalBytes > 0 ? item.totalBytes : item.downloadedBytes || 0)
        : '';

    switch (item.status) {
      case 'queued':
        return [qualityOrLang, totalLabel, 'في الانتظار'].filter(Boolean).join(' · ');
      case 'resolving':
        return isChapter ? 'جاري تجهيز الصفحات...' : 'جاري تجهيز الرابط...';
      case 'downloading': {
        const parts: string[] = [
          !isChapter && (!hasExactOrEstTotal || item.isEstimatedSize) && item.progress > 0
            ? `~${item.progress}%`
            : `${item.progress}%`,
        ];
        if (isChapter) {
          parts.push(`${item.downloadedPages || 0}/${item.totalPages || '?'} صفحة`);
          if (item.downloadedBytes > 0) {
            parts.push(
              totalLabel
                ? `${formatBytes(item.downloadedBytes)} / ${totalLabel}`
                : formatBytes(item.downloadedBytes),
            );
          }
        } else if (item.downloadedBytes > 0) {
          parts.push(
            totalLabel
              ? `${formatBytes(item.downloadedBytes)} / ${totalLabel}`
              : `تم تحميل ${formatBytes(item.downloadedBytes)}`,
          );
        }
        const spd = formatSpeed(item.speedBps);
        if (spd && !isChapter) parts.push(spd);
        return parts.join(' · ');
      }
      case 'paused': {
        const resumeParts: string[] = [qualityOrLang];
        if (item.progress > 0) resumeParts.push(`${item.progress}%`);
        if (item.downloadedBytes > 0) {
          resumeParts.push(
            totalLabel
              ? `${formatBytes(item.downloadedBytes)} / ${totalLabel}`
              : formatBytes(item.downloadedBytes),
          );
        } else if (totalLabel) {
          resumeParts.push(totalLabel);
        }
        resumeParts.push('متوقف مؤقتاً');
        return resumeParts.filter(Boolean).join(' · ');
      }
      case 'completed':
        if (isChapter) {
          return [
            qualityOrLang,
            item.totalPages ? `${item.totalPages} صفحة` : 'مكتمل',
            completedSizeLabel,
            item.hasOfflineFile ? 'اضغط للقراءة' : '',
          ]
            .filter(Boolean)
            .join(' · ');
        }
        if (item.targetMode === 'external') {
          return [qualityOrLang, completedSizeLabel, 'عبر تنزيل خارجي'].filter(Boolean).join(' · ');
        }
        return [
          qualityOrLang,
          completedSizeLabel || 'مكتمل',
          item.hasOfflineFile ? 'اضغط للمشاهدة' : '',
        ]
          .filter(Boolean)
          .join(' · ');
      case 'failed': {
        const failParts: string[] = [];
        if (item.progress > 0) failParts.push(`${item.progress}%`);
        if (item.downloadedBytes > 0) {
          failParts.push(
            totalLabel
              ? `${formatBytes(item.downloadedBytes)} / ${totalLabel}`
              : formatBytes(item.downloadedBytes),
          );
        }
        failParts.push(item.errorMessage || 'تعذر التنزيل');
        return failParts.filter(Boolean).join(' · ');
      }
    }
  };

  return (
    <div
      className="min-h-[var(--vv-height,100dvh)] bg-black text-neutral-100 pb-24 font-sans"
      dir="rtl"
    >
      {/* Top App Bar */}
      <CutoutHeaderBar
        className="sticky top-0 z-30 bg-black/90 backdrop-blur-md border-b border-white/10"
        innerMaxWidthClass="max-w-5xl mx-auto"
        cutoutOptions={{ minLeftZonePx: 96, minRightZonePx: 112, compactMinLeftPx: 88, compactMinRightPx: 96 }}
        leftContent={
          <div className="flex items-center gap-1.5 shrink-0">
            {counts.active > 0 && (
              <button
                type="button"
                onClick={() => downloadManagerService.pauseAll()}
                title="إيقاف الكل"
                aria-label="إيقاف جميع التنزيلات"
                className="min-w-[44px] min-h-[44px] rounded-full bg-transparent hover:bg-white/10 text-neutral-200 flex items-center justify-center transition cursor-pointer"
              >
                <PauseCircle size={19} />
              </button>
            )}
            {counts.paused > 0 && counts.active === 0 && (
              <button
                type="button"
                onClick={() => downloadManagerService.resumeAll()}
                title="استئناف الكل"
                aria-label="استئناف جميع التنزيلات"
                className="min-w-[44px] min-h-[44px] rounded-full bg-transparent hover:bg-white/10 text-[#FF1744] flex items-center justify-center transition cursor-pointer"
              >
                <PlayCircle size={19} />
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (showSearchBar) {
                  setSearchQuery('');
                  setShowSearchBar(false);
                } else {
                  setShowSearchBar(true);
                }
              }}
              title="بحث في التنزيلات"
              aria-label="بحث في التنزيلات"
              aria-expanded={showSearchBar}
              className={`min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center transition cursor-pointer ${
                showSearchBar || searchQuery.trim().length > 0
                  ? 'bg-[#FF1744]/20 text-[#FF1744]'
                  : 'bg-transparent hover:bg-white/10 text-neutral-200 hover:text-white'
              }`}
            >
              {showSearchBar ? <X size={19} /> : <Search size={19} />}
            </button>
            <button
              type="button"
              onClick={() => setShowSettingsSheet(true)}
              title="إعدادات التنزيل"
              aria-label="إعدادات التنزيل"
              className="min-w-[44px] min-h-[44px] rounded-full bg-transparent hover:bg-white/10 text-neutral-200 hover:text-white flex items-center justify-center transition cursor-pointer"
            >
              <Settings size={19} />
            </button>
          </div>
        }
        rightContent={
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={onBack}
              aria-label="رجوع"
              className="min-w-[44px] min-h-[44px] rounded-full bg-transparent hover:bg-white/5 flex items-center justify-center text-neutral-200 transition cursor-pointer shrink-0"
            >
              <ChevronRight size={22} strokeWidth={2.3} />
            </button>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-lg font-black text-white truncate">
                مدير التنزيلات
              </h1>
              <p className="hidden sm:block text-xs text-neutral-400 tabular-nums truncate">
                {groupedWorks.length} عمل · {counts.active} نشط · {counts.completed} مكتمل
              </p>
            </div>
          </div>
        }
      />

      <main className="max-w-5xl mx-auto px-4 sm:px-6 pt-3.5 space-y-3.5">
        {isNativePlatform && permSnap && permSnap.storage !== 'granted' && (
          <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-3">
            <p className="text-[11px] sm:text-xs font-bold text-amber-200 leading-snug">
              يلزم السماح بإذن التخزين لحفظ الحلقات والفصول في مجلد التنزيلات بالجهاز.
            </p>
            <button
              type="button"
              onClick={() => void handleRequestNativeStorage()}
              className="min-h-[38px] px-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-black text-[11px] font-black shrink-0 transition cursor-pointer"
            >
              منح الإذن
            </button>
          </div>
        )}

        {isNativePlatform && batteryOpt.supported && !batteryOpt.ignoring && (
          <div className="bg-emerald-500/10 border border-emerald-500/25 rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-3">
            <p className="text-[11px] sm:text-xs font-bold text-emerald-200 leading-snug">
              لاستمرار التنزيلات في الخلفية وعند إطفاء الشاشة دون أن يوقفها النظام، فعّل استثناء البطارية.
            </p>
            <button
              type="button"
              onClick={() => {
                requestBatteryOptimizationExemption();
                setTimeout(() => setBatteryOpt(getBatteryOptimizationStatus()), 800);
              }}
              className="min-h-[38px] px-3 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-black text-[11px] font-black shrink-0 transition cursor-pointer"
            >
              تفعيل الخلفية
            </button>
          </div>
        )}

        {feedback && (
          <div className="bg-neutral-900 border border-neutral-800 rounded-xl px-4 py-3 text-xs font-bold text-neutral-200 flex items-center justify-between gap-3">
            <span>{feedback}</span>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              aria-label="إغلاق الإشعار"
              className="min-w-[36px] min-h-[36px] flex items-center justify-center text-neutral-400 hover:text-white cursor-pointer"
            >
              <X size={15} />
            </button>
          </div>
        )}

        {/* Collapsible Search Input (toggled via icon in top bar) */}
        {(showSearchBar || searchQuery.trim().length > 0) && (
          <div className="relative">
            <Search
              size={16}
              className="absolute right-3.5 top-1/2 -translate-y-1/2 text-neutral-400 pointer-events-none"
            />
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ابحث داخل التنزيلات (اسم الأنمي، المانجا، رقم الحلقة أو الفصل)..."
              autoComplete="off"
              spellCheck={false}
              className="w-full min-h-[44px] bg-neutral-900/95 border border-neutral-800 rounded-xl pr-10 pl-10 text-xs sm:text-sm text-white placeholder-neutral-500 focus:outline-none focus:border-[#FF1744] transition"
            />
            <button
              type="button"
              onClick={() => {
                if (searchQuery) setSearchQuery('');
                else setShowSearchBar(false);
              }}
              aria-label={searchQuery ? 'مسح البحث' : 'إغلاق البحث'}
              className="absolute left-1.5 top-1/2 -translate-y-1/2 min-w-[38px] min-h-[38px] rounded-lg text-neutral-400 hover:text-white flex items-center justify-center cursor-pointer"
            >
              <X size={15} />
            </button>
          </div>
        )}

        {/* Filter Controls */}
        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="flex-1 grid grid-cols-4 bg-neutral-900/90 border border-neutral-800/80 rounded-xl p-1 gap-1">
            {(
              [
                { id: 'all', label: `الكل (${counts.all})` },
                { id: 'active', label: `النشطة (${counts.active})` },
                { id: 'completed', label: `المكتملة (${counts.completed})` },
                { id: 'paused', label: `المتوقفة (${counts.paused})` },
              ] as { id: FilterKey; label: string }[]
            ).map((tab) => {
              const active = filter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`min-h-[38px] px-2 rounded-lg text-[11px] sm:text-xs font-black transition cursor-pointer whitespace-nowrap truncate tabular-nums ${
                    active
                      ? 'bg-[#1f1f29] text-white shadow-sm'
                      : 'text-neutral-400 hover:text-neutral-200'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {counts.animeCount > 0 && counts.mangaCount > 0 && (
            <div className="flex justify-center sm:justify-end">
              <TriMediaFilterSwitch
                value={mediaScope}
                onChange={setMediaScope}
                counts={{
                  all: counts.animeCount + counts.mangaCount,
                  anime: counts.animeCount,
                  manga: counts.mangaCount,
                }}
              />
            </div>
          )}
        </div>

        {/* Grouped Works List */}
        {groupedWorks.length === 0 ? (
          <div className="bg-[#0f0f13] border border-neutral-800/80 rounded-2xl p-10 text-center flex flex-col items-center gap-3">
            <div className="w-14 h-14 rounded-2xl bg-neutral-900 border border-neutral-800 flex items-center justify-center text-neutral-400">
              <Download size={26} />
            </div>
            <h2 className="text-base font-black text-white">
              {searchQuery.trim() ? 'لا توجد تنزيلات مطابقة للبحث' : 'لا توجد تنزيلات في هذه القائمة'}
            </h2>
            <p className="text-xs text-neutral-400 max-w-md leading-relaxed">
              عند تنزيل حلقات أنمي أو فصول مانجا ومانهوا ستتجمع هنا مرتبة تحت عنوان كل عمل لسهولة الوصول والتشغيل أوفلاين.
            </p>
            {onExplore && !searchQuery.trim() && (
              <button
                type="button"
                onClick={onExplore}
                className="min-h-[44px] mt-1 px-5 py-2 rounded-xl bg-[#FF1744] hover:bg-red-600 text-white text-xs font-black transition cursor-pointer"
              >
                تصفح الأنميات
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            {groupedWorks.map((group, groupIdx) => {
              const expanded = isGroupExpanded(group, groupIdx);
              const isChapterGroup = group.itemType === 'chapter';
              const unitSingular = isChapterGroup ? 'فصل' : 'حلقة';
              const unitPlural = isChapterGroup ? 'فصول' : 'حلقات';
              const countLabel =
                group.items.length === 1
                  ? `${unitSingular} واحد`
                  : group.items.length === 2
                    ? isChapterGroup
                      ? 'فصلان'
                      : 'حلقتان'
                    : group.items.length <= 10
                      ? `${group.items.length} ${unitPlural}`
                      : `${group.items.length} ${unitSingular}`;

              const metaParts = [
                isChapterGroup ? 'مانجا ومانهوا' : 'أنمي',
                countLabel,
              ];
              if (group.completedCount > 0 && group.completedCount < group.items.length) {
                metaParts.push(`${group.completedCount} مكتمل`);
              } else if (group.completedCount === group.items.length) {
                metaParts.push('مكتمل');
              }
              if (group.activeCount > 0) {
                metaParts.push(`جاري التنزيل ${group.avgProgress}%`);
              }

              const totalGroupBytes =
                group.totalBytes > 0 ? group.totalBytes : 0;
              const groupHasEstimated = group.items.some(
                (it) => it.isEstimatedSize && it.status !== 'completed' && it.totalBytes > 0,
              );
              const groupFolderLoc = resolveDownloadFolderLocation({
                itemType: isChapterGroup ? 'chapter' : 'episode',
                workTitle: group.title,
              });

              return (
                <section
                  key={group.groupKey}
                  className="bg-[#0f0f13] border border-neutral-800/90 rounded-2xl overflow-hidden"
                >
                  {/* Series / Work Group Header */}
                  <div className="p-3.5 sm:p-4 space-y-2.5">
                    <div className="flex items-start gap-3.5">
                      <button
                        type="button"
                        onClick={() => {
                          if (isChapterGroup) {
                            onOpenManga?.(group.workId);
                          } else {
                            onOpenAnime?.(group.workId);
                          }
                        }}
                        aria-label={`فتح صفحة ${group.title}`}
                        className="relative w-20 h-28 sm:w-24 sm:h-32 md:w-28 md:h-36 rounded-xl bg-neutral-900 border border-white/10 overflow-hidden shrink-0 cursor-pointer flex items-center justify-center mt-0.5 shadow-lg shadow-black/40"
                      >
                        {group.posterUrl ? (
                          <ContainedArtwork
                            src={group.posterUrl}
                            alt={group.title}
                            className="w-full h-full"
                          />
                        ) : isChapterGroup ? (
                          <BookOpen size={24} className="text-neutral-500" />
                        ) : (
                          <Tv size={24} className="text-neutral-500" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => toggleGroup(group, groupIdx)}
                        aria-expanded={expanded}
                        className="flex-1 min-w-0 text-right cursor-pointer py-0.5"
                      >
                        <h2 className="text-sm sm:text-base font-black text-white line-clamp-2 leading-snug">
                          {group.title}
                        </h2>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1">
                          <p className="text-xs text-neutral-400 tabular-nums">
                            {metaParts.join(' · ')}
                          </p>
                          {totalGroupBytes > 0 && (
                            <span className="text-[10px] sm:text-[11px] font-black text-emerald-300 bg-emerald-500/15 border border-emerald-500/25 px-2 py-0.5 rounded-lg tabular-nums shrink-0">
                              الإجمالي: {groupHasEstimated ? '~' : ''}{formatBytes(totalGroupBytes)}
                            </span>
                          )}
                        </div>
                        {group.activeCount > 0 && (
                          <div className="w-full h-1 bg-neutral-800 rounded-full overflow-hidden mt-2">
                            <div
                              className="h-full bg-[#FF1744] rounded-full transition-all duration-300"
                              style={{ width: `${Math.max(4, group.avgProgress)}%` }}
                            />
                          </div>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => toggleGroup(group, groupIdx)}
                        aria-label={expanded ? 'طي القائمة' : 'عرض القائمة'}
                        className="w-10 h-10 min-w-[40px] min-h-[40px] rounded-full hover:bg-white/5 text-neutral-300 hover:text-white flex items-center justify-center transition cursor-pointer shrink-0"
                      >
                        <ChevronDown
                          size={20}
                          className={`transition-transform duration-200 ${
                            expanded ? 'rotate-180' : ''
                          }`}
                        />
                      </button>
                    </div>

                    {/* Compact Footer Action Row (No squeezing of work title) */}
                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/[0.06]">
                      <p className="text-[10px] sm:text-[11px] text-neutral-500 truncate flex items-center gap-1 min-w-0">
                        <FolderOpen size={12} className="shrink-0 text-neutral-500" />
                        <span className="truncate">{groupFolderLoc.displayDir}</span>
                      </p>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleOpenWorkFolder(group)}
                          title={`فتح مجلد ${group.title}`}
                          aria-label={`فتح مجلد ${group.title}`}
                          className="h-9 min-h-[36px] px-2.5 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/25 text-emerald-400 hover:text-emerald-300 flex items-center justify-center gap-1.5 text-[11px] font-bold transition cursor-pointer"
                        >
                          <FolderOpen size={15} />
                          <span className="hidden xs:inline">المجلد</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveGroup(group)}
                          title="حذف تنزيلات هذا العمل"
                          aria-label={`حذف تنزيلات ${group.title}`}
                          className="w-9 h-9 min-w-[36px] min-h-[36px] rounded-xl bg-white/[0.03] hover:bg-red-950/50 border border-white/[0.07] text-neutral-400 hover:text-red-400 flex items-center justify-center transition cursor-pointer"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Clean Expandable Direct-Tap List of Episodes / Chapters */}
                  {expanded && (
                    <div className="border-t border-white/[0.06] bg-black/35 divide-y divide-white/[0.06]">
                      {group.items.map((item) => {
                        const isBusy =
                          item.status === 'queued' ||
                          item.status === 'resolving' ||
                          item.status === 'downloading';
                        const isCompleted = item.status === 'completed';
                        const isFailed = item.status === 'failed';
                        const isChapter = item.itemType === 'chapter';
                        const canOpenDirectly =
                          isCompleted &&
                          (isChapter
                            ? Boolean(item.hasOfflineFile)
                            : Boolean(
                                item.savedNativeUri ||
                                  item.externalDirectUrl ||
                                  item.downloadUrl ||
                                  item.savedToSystemDownloads ||
                                  item.hasOfflineFile,
                              ));

                        const itemBytes =
                          item.totalBytes > 0
                            ? item.totalBytes
                            : isCompleted
                              ? item.downloadedBytes || 0
                              : 0;
                        const itemIsEst =
                          Boolean(item.isEstimatedSize) && !isCompleted && item.totalBytes > 0;

                        const rowTitle = isChapter
                          ? item.chapterTitle || `الفصل ${item.chapterNum || item.episodeNum}`
                          : `${item.episodeTitle || `الحلقة ${item.episodeNum}`}${
                              item.seasonNumber > 1 ? ` · الموسم ${item.seasonNumber}` : ''
                            }`;

                        return (
                          <div
                            key={item.id}
                            role={canOpenDirectly ? 'button' : undefined}
                            tabIndex={canOpenDirectly ? 0 : undefined}
                            onClick={
                              canOpenDirectly
                                ? () => handleOpenCompletedItem(item)
                                : undefined
                            }
                            onKeyDown={
                              canOpenDirectly
                                ? (e) => {
                                    if (e.key === 'Enter' || e.key === ' ') {
                                      e.preventDefault();
                                      handleOpenCompletedItem(item);
                                    }
                                  }
                                : undefined
                            }
                            className={`px-3.5 sm:px-4 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 transition ${
                              canOpenDirectly
                                ? 'cursor-pointer hover:bg-white/[0.04] active:bg-white/[0.08]'
                                : ''
                            }`}
                          >
                            {/* Row Label & Status */}
                            <div className="flex items-start gap-2.5 min-w-0 flex-1">
                              <span className="shrink-0 mt-0.5">
                                {isCompleted ? (
                                  <CheckCircle2 size={16} className="text-emerald-400" />
                                ) : isFailed ? (
                                  <AlertTriangle size={16} className="text-amber-400" />
                                ) : isBusy ? (
                                  <Loader2 size={16} className="text-[#FF1744] animate-spin" />
                                ) : (
                                  <Pause size={16} className="text-neutral-400" />
                                )}
                              </span>

                              <div className="min-w-0 flex-1">
                                <div className="flex items-start justify-between gap-2 min-w-0">
                                  <span className="text-xs sm:text-sm font-bold text-neutral-100 line-clamp-2 leading-snug tabular-nums flex-1">
                                    {rowTitle}
                                  </span>
                                  {itemBytes > 0 && (
                                    <span className="text-[10px] font-bold text-neutral-300 bg-neutral-900 border border-neutral-800 px-1.5 py-0.5 rounded-md tabular-nums shrink-0 mt-0.5">
                                      {itemIsEst ? '~' : ''}{formatBytes(itemBytes)}
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] text-neutral-400 truncate tabular-nums mt-0.5">
                                  {renderRowSubtitle(item)}
                                </div>
                                {!isCompleted && (
                                  <div className="w-full h-1 bg-neutral-900 rounded-full overflow-hidden mt-1.5">
                                    <div
                                      className={`h-full rounded-full transition-all duration-300 ${
                                        isFailed
                                          ? 'bg-amber-500'
                                          : item.status === 'paused'
                                            ? 'bg-neutral-500'
                                            : 'bg-[#FF1744]'
                                      }`}
                                      style={{
                                        width: `${
                                          item.status === 'resolving'
                                            ? 12
                                            : Math.max(0, Math.min(100, item.progress || 0))
                                        }%`,
                                      }}
                                    />
                                  </div>
                                )}
                              </div>
                            </div>

                            {/* Actions placed below row info on phones to leave full width for titles */}
                            <div
                              className="flex items-center justify-end gap-1.5 shrink-0 sm:pr-1"
                              onClick={(e) => e.stopPropagation()}
                            >
                              {isBusy && (
                                <button
                                  type="button"
                                  onClick={() => downloadManagerService.pauseItem(item.id)}
                                  title="إيقاف مؤقت"
                                  aria-label="إيقاف مؤقت"
                                  className="min-w-[38px] min-h-[38px] rounded-xl bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 text-neutral-200 flex items-center justify-center transition cursor-pointer"
                                >
                                  <Pause size={15} />
                                </button>
                              )}

                              {item.status === 'paused' && (
                                <button
                                  type="button"
                                  onClick={() => downloadManagerService.resumeItem(item.id)}
                                  title="استئناف"
                                  aria-label="استئناف"
                                  className="min-w-[38px] min-h-[38px] rounded-xl bg-[#FF1744] hover:bg-red-600 text-white flex items-center justify-center transition cursor-pointer"
                                >
                                  <Play size={15} fill="currentColor" />
                                </button>
                              )}

                              {isFailed && ((item.downloadedBytes || 0) > 0 || (item.progress || 0) > 0) ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => downloadManagerService.retryItem(item.id, false)}
                                    title="استكمال من نقطة التوقف"
                                    aria-label="استكمال من نقطة التوقف"
                                    className="min-h-[38px] px-2.5 rounded-xl bg-[#FF1744] hover:bg-red-600 text-xs font-black text-white flex items-center gap-1 transition cursor-pointer"
                                  >
                                    <Play size={14} fill="currentColor" />
                                    <span className="hidden sm:inline">استكمال</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => downloadManagerService.retryItem(item.id, true)}
                                    title="إعادة من البداية"
                                    aria-label="إعادة من البداية"
                                    className="min-w-[38px] min-h-[38px] rounded-xl bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 text-neutral-300 flex items-center justify-center transition cursor-pointer"
                                  >
                                    <RotateCcw size={14} />
                                  </button>
                                </>
                              ) : isFailed ? (
                                <button
                                  type="button"
                                  onClick={() => downloadManagerService.retryItem(item.id)}
                                  title="إعادة المحاولة"
                                  aria-label="إعادة المحاولة"
                                  className="min-h-[38px] px-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-xs font-black text-white flex items-center gap-1 transition cursor-pointer"
                                >
                                  <RotateCcw size={14} />
                                  <span className="hidden sm:inline">إعادة</span>
                                </button>
                              ) : null}

                              {isCompleted && item.targetMode === 'internal' && item.hasOfflineFile && (
                                <button
                                  type="button"
                                  onClick={() => void handleSaveDevice(item)}
                                  title="حفظ في مجلد التنزيلات"
                                  aria-label="حفظ في مجلد التنزيلات"
                                  className="min-w-[38px] min-h-[38px] rounded-xl bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 text-neutral-200 flex items-center justify-center transition cursor-pointer"
                                >
                                  <FolderDown size={15} />
                                </button>
                              )}

                              {!isChapter && (item.externalDirectUrl || item.downloadUrl) && (
                                <button
                                  type="button"
                                  onClick={() => void handleExternalHandoff(item)}
                                  title="تنزيل خارجي"
                                  aria-label="تنزيل خارجي"
                                  className="min-w-[38px] min-h-[38px] rounded-xl bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 text-neutral-300 flex items-center justify-center transition cursor-pointer"
                                >
                                  <ExternalLink size={15} />
                                </button>
                              )}

                              <button
                                type="button"
                                onClick={() => downloadManagerService.removeItem(item.id)}
                                title="حذف"
                                aria-label="حذف"
                                className="min-w-[38px] min-h-[38px] rounded-full hover:bg-red-950/50 text-neutral-400 hover:text-red-400 flex items-center justify-center transition cursor-pointer"
                              >
                                <Trash2 size={15} />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        )}
      </main>

      {/* Download Settings Modal / Bottom Sheet */}
      <ViewportPortal>
        {showSettingsSheet && (
          <div
            className="fixed inset-0 z-[150] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
            onClick={() => setShowSettingsSheet(false)}
            dir="rtl"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full sm:max-w-md bg-[#111116] border-t sm:border border-white/10 rounded-t-3xl sm:rounded-3xl p-5 space-y-4 shadow-2xl max-h-[86dvh] overflow-y-auto"
              style={{ paddingBottom: 'calc(var(--safe-bottom, 0px) + 1.25rem)' }}
            >
              <div className="w-10 h-1 bg-white/15 rounded-full mx-auto sm:hidden" />

              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center text-neutral-200">
                    <Settings size={18} />
                  </div>
                  <div>
                    <h3 className="text-sm sm:text-base font-black text-white">إعدادات التنزيل</h3>
                    <p className="text-[11px] text-neutral-400">التسريع المجزأ، الطابور الذكي، ومسار الحفظ</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowSettingsSheet(false)}
                  aria-label="إغلاق إعدادات التنزيل"
                  className="min-w-[44px] min-h-[44px] rounded-full bg-white/5 hover:bg-white/10 text-neutral-300 hover:text-white flex items-center justify-center cursor-pointer transition"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Smart Queue & Multi-Segment Speed Controls */}
              <div className="bg-black/40 border border-white/10 rounded-2xl p-3.5 space-y-3.5">
                <div className="space-y-1.5">
                  <span className="text-xs font-black text-white block">نظام طابور التنزيل</span>
                  <div className="grid grid-cols-2 gap-1.5 bg-neutral-950 p-1 rounded-xl border border-white/5">
                    <button
                      type="button"
                      onClick={() => updateDlSettings({ queueMode: 'sequential' })}
                      className={`min-h-[38px] rounded-lg text-[11px] font-black transition cursor-pointer ${
                        dlSettings.queueMode === 'sequential'
                          ? 'bg-[#FF1744] text-white'
                          : 'text-neutral-400 hover:text-white'
                      }`}
                    >
                      تتابعي ذكي (الأسرع)
                    </button>
                    <button
                      type="button"
                      onClick={() => updateDlSettings({ queueMode: 'parallel' })}
                      className={`min-h-[38px] rounded-lg text-[11px] font-black transition cursor-pointer ${
                        dlSettings.queueMode === 'parallel'
                          ? 'bg-[#FF1744] text-white'
                          : 'text-neutral-400 hover:text-white'
                      }`}
                    >
                      متوازي (ملفان معاً)
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black text-white">تسريع التجزئة المتعدد</span>
                    <span className="text-[10px] text-neutral-400">اتصالات متزامنة</span>
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {(
                      [
                        { id: 'auto', label: 'تلقائي' },
                        { id: 2, label: '2×' },
                        { id: 4, label: '4×' },
                        { id: 6, label: '6×' },
                      ] as { id: SegmentConcurrencyPref; label: string }[]
                    ).map((opt) => (
                      <button
                        key={String(opt.id)}
                        type="button"
                        onClick={() => updateDlSettings({ segmentConcurrency: opt.id })}
                        className={`min-h-[36px] rounded-xl text-[11px] font-black border transition cursor-pointer ${
                          dlSettings.segmentConcurrency === opt.id
                            ? 'bg-white text-black border-white'
                            : 'bg-neutral-900 border-white/10 text-neutral-300 hover:border-white/25'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 pt-1 border-t border-white/5">
                  <div className="min-w-0">
                    <span className="text-xs font-black text-white block">تجهيز الحلقة التالية مسبقاً</span>
                    <span className="text-[10px] text-neutral-400 block">
                      يحضّر رابط الحلقة القادمة أثناء تنزيل الحالية
                    </span>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={dlSettings.autoPreResolveNext}
                    onClick={() =>
                      updateDlSettings({ autoPreResolveNext: !dlSettings.autoPreResolveNext })
                    }
                    className={`w-11 h-6 rounded-full transition-colors relative shrink-0 cursor-pointer ${
                      dlSettings.autoPreResolveNext ? 'bg-emerald-500' : 'bg-neutral-700'
                    }`}
                  >
                    <span
                      className={`block w-5 h-5 rounded-full bg-white transition-transform absolute top-0.5 ${
                        dlSettings.autoPreResolveNext ? 'right-0.5' : 'right-[22px]'
                      }`}
                    />
                  </button>
                </div>
              </div>

              <div className="bg-black/40 border border-white/10 rounded-2xl p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-black text-white">
                    <FolderOpen size={15} className="text-emerald-400 shrink-0" />
                    <span>مسار الحفظ وصلاحية التخزين</span>
                  </div>
                  {isNativePlatform && permSnap && (
                    <span
                      className={`text-[10px] font-black px-2 py-0.5 rounded-md ${
                        permSnap.storage === 'granted'
                          ? 'bg-emerald-500/15 text-emerald-300'
                          : 'bg-amber-500/15 text-amber-300'
                      }`}
                    >
                      {permSnap.storage === 'granted' ? 'الإذن مفعّل' : 'بحاجة لإذن'}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-neutral-300 leading-relaxed">
                  تُحفظ الملفات تلقائياً داخل مجلد التنزيلات في جهازك وفق الترتيب:
                  <span className="block mt-1 text-emerald-300 font-bold" dir="rtl">
                    {nativeSafLabel || 'التنزيلات'} / اوتاكو MOD / القسم / اسم العمل
                  </span>
                </p>

                {isNativePlatform && (
                  <div className="pt-1 flex items-center justify-between gap-2 border-t border-white/5 flex-wrap">
                    {permSnap?.storage !== 'granted' && (
                      <button
                        type="button"
                        onClick={() => void handleRequestNativeStorage()}
                        className="min-h-[38px] px-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-black text-xs font-black transition cursor-pointer"
                      >
                        منح إذن التخزين
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleSelectNativeSafFolder()}
                      className="min-h-[38px] px-3.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 text-xs font-black text-white transition cursor-pointer mr-auto"
                    >
                      {nativeSafLabel ? 'تغيير مجلد الحفظ' : 'اختيار مجلد حفظ مخصص'}
                    </button>
                  </div>
                )}

                {browserDirSupported && (
                  <div className="pt-1 flex items-center justify-between gap-2 border-t border-white/5">
                    <span className="text-[11px] text-neutral-400 truncate">
                      {linkedFolderName ? `المجلد المربوط: ${linkedFolderName}` : 'لم يتم ربط مجلد مخصص بعد'}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleLinkBrowserFolder()}
                      className="min-h-[40px] px-3.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 text-xs font-black text-white shrink-0 transition cursor-pointer"
                    >
                      {linkedFolderName ? 'تغيير المجلد' : 'ربط مجلد الجهاز'}
                    </button>
                  </div>
                )}
              </div>

              {(counts.active > 0 || counts.paused > 0 || counts.failed > 0 || counts.completed > 0) && (
                <div className="space-y-2">
                  <p className="text-[11px] font-bold text-neutral-400">إدارة القائمة السريعة</p>
                  <div className="grid grid-cols-2 gap-2">
                    {counts.active > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          downloadManagerService.pauseAll();
                          setShowSettingsSheet(false);
                        }}
                        className="min-h-[44px] px-3 rounded-xl bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 text-xs font-bold text-neutral-200 flex items-center justify-center gap-2 transition cursor-pointer"
                      >
                        <PauseCircle size={15} />
                        <span>إيقاف الكل</span>
                      </button>
                    )}
                    {counts.paused > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          downloadManagerService.resumeAll();
                          setShowSettingsSheet(false);
                        }}
                        className="min-h-[44px] px-3 rounded-xl bg-[#FF1744] hover:bg-red-600 text-xs font-black text-white flex items-center justify-center gap-2 transition cursor-pointer"
                      >
                        <PlayCircle size={15} />
                        <span>استئناف الكل</span>
                      </button>
                    )}
                    {counts.failed > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          downloadManagerService.retryAllFailed();
                          setShowSettingsSheet(false);
                        }}
                        className="min-h-[44px] px-3 rounded-xl bg-amber-600 hover:bg-amber-500 text-xs font-black text-white flex items-center justify-center gap-2 transition cursor-pointer"
                      >
                        <PlayCircle size={15} />
                        <span>استكمال الفاشلة ({counts.failed})</span>
                      </button>
                    )}
                    {counts.completed > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          downloadManagerService.clearCompleted();
                          setShowSettingsSheet(false);
                        }}
                        className="min-h-[44px] px-3 rounded-xl bg-neutral-900 hover:bg-red-950/50 border border-neutral-800 text-xs font-bold text-neutral-300 hover:text-red-300 flex items-center justify-center gap-2 transition cursor-pointer"
                      >
                        <Trash2 size={15} />
                        <span>مسح المكتملة</span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </ViewportPortal>

    </div>
  );
}

import React, { useEffect, useMemo, useState } from 'react';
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
} from 'lucide-react';
import {
  downloadManagerService,
  useDownloadQueue,
  formatBytes,
  formatSpeed,
  formatQualityLabel,
  type DownloadQueueItem,
} from '../services/downloadManagerService';
import {
  resolveDownloadFolderLocation,
  isBrowserDirectoryPickerSupported,
  getSavedBrowserDownloadsFolderName,
  pickBrowserDownloadsDirectory,
} from '../utils/deviceDownloadStorage';
import ViewportPortal from '../components/ViewportPortal';
import CutoutHeaderBar from '../components/CutoutHeaderBar';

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
  const [filter, setFilter] = useState<FilterKey>('all');
  const [mediaScope, setMediaScope] = useState<MediaScope>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});
  const [playingOffline, setPlayingOffline] = useState<{
    title: string;
    url: string;
  } | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [browserDirSupported] = useState(() => isBrowserDirectoryPickerSupported());
  const [linkedFolderName, setLinkedFolderName] = useState<string | null>(null);

  useEffect(() => {
    if (!browserDirSupported) return;
    void getSavedBrowserDownloadsFolderName().then((name) => {
      setLinkedFolderName(name);
    });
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
        group = {
          groupKey,
          itemType: isChapter ? 'chapter' : 'episode',
          workId,
          title: item.animeTitle || (isChapter ? 'مانجا' : 'أنمي'),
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

      const itemSize = item.totalBytes > 0 ? item.totalBytes : item.downloadedBytes || 0;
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

  const handlePlayOffline = async (item: DownloadQueueItem) => {
    const objUrl = await downloadManagerService.getOfflineVideoUrl(item.id);
    if (!objUrl) {
      setFeedback('تم حفظ الحلقة على جهازك؛ يمكنك تشغيلها مباشرة من مجلد التنزيلات في الجهاز.');
      setTimeout(() => setFeedback(null), 4000);
      return;
    }
    setPlayingOffline({
      title: `${item.animeTitle} · الحلقة ${item.episodeNum}`,
      url: objUrl,
    });
  };

  const handleOpenCompletedItem = (item: DownloadQueueItem) => {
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
    if (item.hasOfflineFile) {
      void handlePlayOffline(item);
    } else if (item.externalDirectUrl || item.downloadUrl) {
      void handleExternalHandoff(item);
    }
  };

  const closeOfflinePlayer = () => {
    if (playingOffline?.url) {
      try {
        URL.revokeObjectURL(playingOffline.url);
      } catch {}
    }
    setPlayingOffline(null);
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

  const renderRowSubtitle = (item: DownloadQueueItem): string => {
    const isChapter = item.itemType === 'chapter';
    const qualityOrLang = isChapter
      ? item.chapterQuality === 'saver'
        ? 'جودة موفرة'
        : item.resolvedQuality || 'عالية'
      : formatQualityLabel(item.resolvedQuality || item.requestedQuality);
    const knownBytes = item.totalBytes > 0 ? item.totalBytes : item.downloadedBytes || 0;
    const sizeText = knownBytes > 0 ? formatBytes(knownBytes) : '';

    switch (item.status) {
      case 'queued':
        return [qualityOrLang, sizeText, 'في الانتظار'].filter(Boolean).join(' · ');
      case 'resolving':
        return isChapter ? 'جاري تجهيز الصفحات...' : 'جاري تجهيز الرابط...';
      case 'downloading': {
        const parts: string[] = [
          !isChapter && item.totalBytes <= 0 && item.progress > 0
            ? `~${item.progress}%`
            : `${item.progress}%`,
        ];
        if (isChapter) {
          parts.push(`${item.downloadedPages || 0}/${item.totalPages || '?'} صفحة`);
          if (item.downloadedBytes > 0) parts.push(formatBytes(item.downloadedBytes));
        } else if (item.downloadedBytes > 0) {
          parts.push(
            item.totalBytes > 0
              ? `${formatBytes(item.downloadedBytes)} / ${formatBytes(item.totalBytes)}`
              : formatBytes(item.downloadedBytes),
          );
        }
        const spd = formatSpeed(item.speedBps);
        if (spd && !isChapter) parts.push(spd);
        return parts.join(' · ');
      }
      case 'paused':
        return [qualityOrLang, sizeText, 'متوقف مؤقتاً'].filter(Boolean).join(' · ');
      case 'completed':
        if (isChapter) {
          return [
            qualityOrLang,
            item.totalPages ? `${item.totalPages} صفحة` : 'مكتمل',
            sizeText,
            item.hasOfflineFile ? 'اضغط للقراءة' : '',
          ]
            .filter(Boolean)
            .join(' · ');
        }
        if (item.targetMode === 'external') {
          return [qualityOrLang, sizeText, 'عبر تنزيل خارجي'].filter(Boolean).join(' · ');
        }
        return [
          qualityOrLang,
          sizeText || 'مكتمل',
          item.hasOfflineFile ? 'اضغط للمشاهدة' : '',
        ]
          .filter(Boolean)
          .join(' · ');
      case 'failed':
        return item.errorMessage || 'تعذر التنزيل';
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
        cutoutOptions={{ minLeftZonePx: 92, minRightZonePx: 112, compactMinLeftPx: 74, compactMinRightPx: 92 }}
        leftContent={
          <div className="flex items-center gap-1.5 shrink-0">
            {counts.active > 0 && (
              <button
                type="button"
                onClick={() => downloadManagerService.pauseAll()}
                title="إيقاف الكل"
                className="min-h-[38px] px-2.5 sm:px-3 py-1.5 rounded-xl bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 text-xs font-bold text-neutral-200 flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
              >
                <PauseCircle size={15} />
                <span className="hidden sm:inline">إيقاف الكل</span>
              </button>
            )}
            {counts.failed > 0 && (
              <button
                type="button"
                onClick={() => downloadManagerService.retryAllFailed()}
                title="إعادة الفاشلة"
                className="min-h-[38px] px-2.5 sm:px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-xs font-black text-white flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
              >
                <RotateCcw size={15} />
                <span className="hidden sm:inline">إعادة الفاشلة ({counts.failed})</span>
              </button>
            )}
            {counts.paused > 0 && (
              <button
                type="button"
                onClick={() => downloadManagerService.resumeAll()}
                title="استئناف الكل"
                className="min-h-[38px] px-2.5 sm:px-3 py-1.5 rounded-xl bg-[#FF1744] hover:bg-red-600 text-xs font-black text-white flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
              >
                <PlayCircle size={15} />
                <span className="hidden sm:inline">استئناف الكل</span>
              </button>
            )}
            {counts.completed > 0 && (
              <button
                type="button"
                onClick={() => downloadManagerService.clearCompleted()}
                title="مسح المكتملة"
                className="min-h-[38px] px-2.5 sm:px-3 py-1.5 rounded-xl bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 text-[11px] sm:text-xs font-bold text-neutral-400 hover:text-white transition cursor-pointer whitespace-nowrap"
              >
                <Trash2 size={14} className="sm:hidden" />
                <span className="hidden sm:inline">مسح المكتملة</span>
              </button>
            )}
          </div>
        }
        rightContent={
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={onBack}
              aria-label="رجوع"
              className="min-w-[40px] min-h-[40px] rounded-full bg-transparent hover:bg-white/5 flex items-center justify-center text-neutral-200 transition cursor-pointer shrink-0"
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

      <main className="max-w-5xl mx-auto px-4 sm:px-6 pt-4 space-y-4">
        {feedback && (
          <div className="bg-neutral-900 border border-neutral-800 rounded-xl px-4 py-3 text-xs font-bold text-neutral-200 flex items-center justify-between gap-3">
            <span>{feedback}</span>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="text-neutral-400 hover:text-white cursor-pointer"
            >
              <X size={15} />
            </button>
          </div>
        )}

        {/* Search Input Inside Downloads Manager */}
        <div className="relative">
          <Search
            size={16}
            className="absolute right-3.5 top-1/2 -translate-y-1/2 text-neutral-400 pointer-events-none"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="ابحث داخل التنزيلات (اسم الأنمي، المانجا، رقم الحلقة أو الفصل)..."
            autoComplete="off"
            spellCheck={false}
            className="w-full min-h-[44px] bg-neutral-900/90 border border-neutral-800/90 rounded-xl pr-10 pl-10 text-xs sm:text-sm text-white placeholder-neutral-500 focus:outline-none focus:border-[#FF1744] transition"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="مسح البحث"
              className="absolute left-2 top-1/2 -translate-y-1/2 min-w-[34px] min-h-[34px] rounded-lg text-neutral-400 hover:text-white flex items-center justify-center cursor-pointer"
            >
              <X size={15} />
            </button>
          )}
        </div>

        {/* Optional Web Folder Link Bar (Native Android saves directly to MediaStore.Downloads) */}
        {browserDirSupported && (
          <div className="bg-neutral-900/75 border border-neutral-800/80 rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <FolderOpen size={16} className="text-neutral-300 shrink-0" />
              <span className="text-[11px] sm:text-xs text-neutral-300 truncate">
                {linkedFolderName
                  ? `الحفظ المنظّم مفعّل داخل: ${linkedFolderName} / اوتاكو MOD`
                  : 'اربط مجلد التنزيلات لحفظ الملفات داخل مجلد التطبيق والقسم والعمل'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => void handleLinkBrowserFolder()}
              className="min-h-[34px] px-3 rounded-lg bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 text-[11px] font-black text-white shrink-0 transition cursor-pointer"
            >
              {linkedFolderName ? 'تغيير المجلد' : 'ربط المجلد'}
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
            <div className="grid grid-cols-3 bg-neutral-900/90 border border-neutral-800/80 rounded-xl p-1 gap-1 sm:w-56">
              {(
                [
                  { id: 'all', label: 'الكل' },
                  { id: 'anime', label: 'أنمي' },
                  { id: 'manga', label: 'مانجا' },
                ] as { id: MediaScope; label: string }[]
              ).map((scope) => (
                <button
                  key={scope.id}
                  type="button"
                  onClick={() => setMediaScope(scope.id)}
                  className={`min-h-[38px] px-2 rounded-lg text-[11px] font-black transition cursor-pointer whitespace-nowrap ${
                    mediaScope === scope.id
                      ? 'bg-[#FF1744] text-white'
                      : 'text-neutral-400 hover:text-white'
                  }`}
                >
                  {scope.label}
                </button>
              ))}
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
                group.totalBytes > 0 ? group.totalBytes : group.downloadedBytes;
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
                  <div className="flex items-center gap-3 p-3.5 sm:p-4">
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
                      className="w-12 h-16 rounded-xl bg-neutral-900 border border-white/10 overflow-hidden shrink-0 cursor-pointer flex items-center justify-center"
                    >
                      {group.posterUrl ? (
                        <img
                          src={group.posterUrl}
                          alt={group.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : isChapterGroup ? (
                        <BookOpen size={18} className="text-neutral-500" />
                      ) : (
                        <Tv size={18} className="text-neutral-500" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => toggleGroup(group, groupIdx)}
                      aria-expanded={expanded}
                      className="flex-1 min-w-0 text-right cursor-pointer py-1"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <h2 className="text-sm sm:text-base font-black text-white truncate">
                          {group.title}
                        </h2>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 mt-1">
                        <p className="text-xs text-neutral-400 tabular-nums truncate">
                          {metaParts.join(' · ')}
                        </p>
                        {totalGroupBytes > 0 && (
                          <span className="text-[10px] sm:text-[11px] font-black text-emerald-300 bg-emerald-500/15 border border-emerald-500/25 px-2 py-0.5 rounded-lg tabular-nums shrink-0">
                            الإجمالي: {formatBytes(totalGroupBytes)}
                          </span>
                        )}
                      </div>
                      <p className="text-[10px] sm:text-[11px] text-neutral-500 truncate mt-1 flex items-center gap-1">
                        <FolderOpen size={11} className="shrink-0 text-neutral-500" />
                        <span className="truncate">{groupFolderLoc.displayDir}</span>
                      </p>
                      {group.activeCount > 0 && (
                        <div className="w-full h-1 bg-neutral-800 rounded-full overflow-hidden mt-2">
                          <div
                            className="h-full bg-[#FF1744] rounded-full transition-all duration-300"
                            style={{ width: `${Math.max(4, group.avgProgress)}%` }}
                          />
                        </div>
                      )}
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleRemoveGroup(group)}
                        title="حذف تنزيلات هذا العمل"
                        aria-label={`حذف تنزيلات ${group.title}`}
                        className="min-w-[40px] min-h-[40px] rounded-full hover:bg-red-950/50 text-neutral-400 hover:text-red-400 flex items-center justify-center transition cursor-pointer"
                      >
                        <Trash2 size={17} />
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleGroup(group, groupIdx)}
                        aria-label={expanded ? 'طي القائمة' : 'عرض القائمة'}
                        className="min-w-[40px] min-h-[40px] rounded-full hover:bg-white/5 text-neutral-300 hover:text-white flex items-center justify-center transition cursor-pointer"
                      >
                        <ChevronDown
                          size={20}
                          className={`transition-transform duration-200 ${
                            expanded ? 'rotate-180' : ''
                          }`}
                        />
                      </button>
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
                          (item.hasOfflineFile || (!isChapter && Boolean(item.externalDirectUrl || item.downloadUrl)));

                        const itemBytes =
                          item.totalBytes > 0 ? item.totalBytes : item.downloadedBytes || 0;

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
                            className={`px-3.5 sm:px-4 py-2.5 flex items-center justify-between gap-3 transition ${
                              canOpenDirectly
                                ? 'cursor-pointer hover:bg-white/[0.04] active:bg-white/[0.08]'
                                : ''
                            }`}
                          >
                            {/* Row Label & Status */}
                            <div className="flex items-center gap-2.5 min-w-0 flex-1">
                              <span className="shrink-0">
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
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className="text-xs sm:text-sm font-bold text-neutral-100 truncate tabular-nums">
                                    {rowTitle}
                                  </span>
                                  {itemBytes > 0 && (
                                    <span className="text-[10px] font-bold text-neutral-300 bg-neutral-900 border border-neutral-800 px-1.5 py-0.5 rounded-md tabular-nums shrink-0">
                                      {formatBytes(itemBytes)}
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

                            {/* Inline Actions (Read & Watch buttons removed; tapping row opens item) */}
                            <div
                              className="flex items-center gap-1.5 shrink-0"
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

                              {isFailed && (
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
                              )}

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

      {/* Offline Video Player Overlay */}
      <ViewportPortal>
        {playingOffline && (
          <div
            className="theme-keep-dark fixed inset-0 z-[150] bg-black/95 flex flex-col items-center justify-center p-4"
            dir="rtl"
          >
            <div className="w-full max-w-4xl flex items-center justify-between gap-3 mb-3">
              <h3 className="text-sm sm:text-base font-black text-white truncate">
                {playingOffline.title}
              </h3>
              <button
                type="button"
                onClick={closeOfflinePlayer}
                aria-label="إغلاق المشغل"
                className="min-w-[44px] min-h-[44px] rounded-xl bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 text-white flex items-center justify-center cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>
            <video
              key={playingOffline.url}
              src={playingOffline.url}
              controls
              autoPlay
              playsInline
              className="w-full max-w-4xl aspect-video bg-black rounded-2xl border border-white/10"
            />
          </div>
        )}
      </ViewportPortal>
    </div>
  );
}

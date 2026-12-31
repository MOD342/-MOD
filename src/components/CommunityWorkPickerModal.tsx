import React, { useEffect, useState } from 'react';
import { X, Search, Loader2, Tv, BookOpen, Star } from 'lucide-react';
import { getUnifiedWorkTitle } from '../utils/animeTitleCleaner';
import {
  getLinkedWorkKindLabel,
  type LinkedWork,
  type LinkedWorkKind,
} from '../services/communityService';

interface CommunityWorkPickerModalProps {
  open: boolean;
  onClose: () => void;
  onSelect: (work: LinkedWork) => void;
}

function mapMangaKind(item: any): LinkedWorkKind {
  const origin = String(item?.countryOfOrigin || '').toUpperCase();
  const format = String(item?.mediaFormat || item?.type || '').toUpperCase();
  if (origin === 'KR' || format.includes('MANHWA')) return 'manhwa';
  if (origin === 'CN' || origin === 'TW' || format.includes('MANHUA')) return 'manhua';
  return 'manga';
}

export default function CommunityWorkPickerModal({
  open,
  onClose,
  onSelect,
}: CommunityWorkPickerModalProps) {
  const [tab, setTab] = useState<'anime' | 'manga'>('anime');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<LinkedWork[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    const timer = setTimeout(async () => {
      setLoading(true);
      setError('');
      try {
        const url =
          tab === 'anime'
            ? trimmed
              ? `/api/anime/search?q=${encodeURIComponent(trimmed)}&page=1`
              : `/api/anime/search?order_by=popularity&sort=asc&page=1`
            : trimmed
              ? `/api/manga/search?q=${encodeURIComponent(trimmed)}&page=1`
              : `/api/manga/search?order_by=POPULARITY_DESC&page=1`;

        const res = await fetch(url).then((r) => r.json());
        const list: any[] = Array.isArray(res?.data) ? res.data : [];
        const mapped: LinkedWork[] = list
          .map((item: any): LinkedWork | null => {
            const id = String(item?._id || item?.id || '').trim();
            if (!id) return null;
            const kind: LinkedWorkKind = tab === 'anime' ? 'anime' : mapMangaKind(item);
            const title =
              tab === 'anime'
                ? getUnifiedWorkTitle(item, 'Anime')
                : getUnifiedWorkTitle(item, 'Manga');
            const posterUrl = String(
              item?.posterUrl || item?.coverImage?.large || item?.coverImage || item?.image || '',
            );
            const rawRating = Number(item?.rating ?? item?.averageScore ?? 0);
            const rating =
              Number.isFinite(rawRating) && rawRating > 0
                ? rawRating > 10
                  ? Number((rawRating / 10).toFixed(1))
                  : Number(rawRating.toFixed(1))
                : undefined;
            const yearRaw = item?.releaseYear || item?.year || item?.startDate?.year;
            return {
              kind,
              id,
              title: String(title || item?.title || 'عمل غير معنون'),
              posterUrl,
              rating,
              year: yearRaw ? String(yearRaw) : undefined,
            };
          })
          .filter((x): x is LinkedWork => x !== null)
          .slice(0, 20);
        setResults(mapped);
      } catch {
        setError('تعذر البحث حالياً، حاول مرة أخرى.');
        setResults([]);
      } finally {
        setLoading(false);
      }
    }, trimmed ? 320 : 80);

    return () => clearTimeout(timer);
  }, [open, tab, query]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-0 sm:p-4"
      dir="rtl"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg max-h-[85vh] bg-app-surface text-white rounded-t-3xl sm:rounded-3xl border border-white/10 shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-3.5 border-b border-white/10 shrink-0">
          <h3 className="text-sm sm:text-base font-black text-white">إرفاق أنمي أو مانجا / مانهوا</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="w-9 h-9 rounded-xl bg-app-surface-2 hover:bg-rose-600/20 text-neutral-300 hover:text-rose-500 flex items-center justify-center transition cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-3.5 space-y-2.5 border-b border-white/10 shrink-0">
          <div className="grid grid-cols-2 gap-1.5 bg-app-surface-2 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setTab('anime')}
              className={`min-h-[38px] rounded-lg text-xs font-black flex items-center justify-center gap-1.5 transition cursor-pointer ${
                tab === 'anime'
                  ? 'bg-purple-600 text-white shadow-sm'
                  : 'text-neutral-300 hover:text-white'
              }`}
            >
              <Tv size={14} />
              <span>أنمي</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('manga')}
              className={`min-h-[38px] rounded-lg text-xs font-black flex items-center justify-center gap-1.5 transition cursor-pointer ${
                tab === 'manga'
                  ? 'bg-purple-600 text-white shadow-sm'
                  : 'text-neutral-300 hover:text-white'
              }`}
            >
              <BookOpen size={14} />
              <span>مانجا / مانهوا</span>
            </button>
          </div>

          <div className="relative">
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                tab === 'anime'
                  ? 'ابحث عن أنمي (مثال: Black Clover)...'
                  : 'ابحث عن مانجا أو مانهوا (مثال: Solo Leveling)...'
              }
              autoFocus
              className="w-full bg-app-surface-2 border border-white/10 focus:border-purple-500 rounded-xl py-2.5 pr-10 pl-9 text-xs sm:text-sm text-white placeholder:text-neutral-400 focus:outline-none transition"
            />
            <Search
              size={15}
              className="absolute right-3.5 top-1/2 -translate-y-1/2 text-neutral-400 pointer-events-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-white cursor-pointer"
              >
                <X size={14} />
              </button>
            )}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-2">
          {loading ? (
            <div className="py-12 flex flex-col items-center justify-center gap-2 text-neutral-400">
              <Loader2 size={22} className="animate-spin text-purple-500" />
              <span className="text-xs font-bold">جاري البحث...</span>
            </div>
          ) : error ? (
            <p className="py-10 text-center text-xs font-bold text-rose-500">{error}</p>
          ) : results.length === 0 ? (
            <p className="py-10 text-center text-xs font-bold text-neutral-400">
              لا توجد نتائج مطابقة لبحثك
            </p>
          ) : (
            results.map((work) => (
              <button
                key={`${work.kind}-${work.id}`}
                type="button"
                onClick={() => {
                  onSelect(work);
                  onClose();
                }}
                className="w-full flex items-center gap-3 p-2 rounded-2xl bg-app-surface-2 hover:bg-purple-600/15 border border-transparent hover:border-purple-500/40 text-right transition cursor-pointer"
              >
                <div className="w-12 h-16 rounded-xl overflow-hidden bg-neutral-900 shrink-0">
                  {work.posterUrl ? (
                    <img
                      src={work.posterUrl}
                      alt={work.title}
                      className="w-full h-full object-cover"
                      referrerPolicy="no-referrer"
                    />
                  ) : null}
                </div>
                <div className="flex-1 min-w-0 space-y-1">
                  <p className="text-xs sm:text-sm font-black text-white line-clamp-2 leading-snug" dir="auto">
                    {work.title}
                  </p>
                  <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold">
                    <span className="px-2 py-0.5 rounded-md bg-purple-600/15 text-purple-500">
                      {getLinkedWorkKindLabel(work.kind)}
                    </span>
                    {work.rating && (
                      <span className="px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center gap-0.5">
                        <Star size={10} className="fill-current" />
                        {work.rating.toFixed(1)}
                      </span>
                    )}
                    {work.year && (
                      <span className="text-neutral-400">{work.year}</span>
                    )}
                  </div>
                </div>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

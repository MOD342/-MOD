import React from 'react';
import { Sparkles, Star, ChevronLeft, BookOpen, Play } from 'lucide-react';
import ContainedArtwork from './ContainedArtwork';
import { LongPressCopy } from './LongPressCopy';
import { getUnifiedWorkTitle } from '../utils/animeTitleCleaner';
import { getLocalDateKey, hashDateString } from '../utils/dailyQuoteNotifier';
import { FALLBACK_POSTER_DATA_URL } from '../utils/posterFallback';

export function pickDailyItem<T extends Record<string, any>>(
  items: T[],
  scope: 'anime' | 'manga',
  date: Date = new Date(),
): T | null {
  if (!Array.isArray(items) || items.length === 0) return null;
  const seen = new Set<string>();
  const candidates: T[] = [];
  for (const item of items) {
    if (!item || typeof item !== 'object') continue;
    const id = String(item._id || item.id || item.mal_id || item.slug || '').trim();
    const poster = String(item.posterUrl || item.imageUrl || item.coverUrl || '').trim();
    if (!id || seen.has(id) || !poster) continue;
    seen.add(id);
    candidates.push(item);
  }
  if (candidates.length === 0) return null;
  const idx = hashDateString(`daily_pick:${scope}:${getLocalDateKey(date)}`) % candidates.length;
  return candidates[idx];
}

interface DailyPickCardProps {
  item: any;
  kind: 'anime' | 'manga';
  onOpen: () => void;
  className?: string;
}

export default function DailyPickCard({ item, kind, onOpen, className = '' }: DailyPickCardProps) {
  if (!item) return null;

  const isManga = kind === 'manga';
  const title = getUnifiedWorkTitle(item, isManga ? 'Manga' : 'Anime');
  const posterUrl = String(item.posterUrl || item.imageUrl || item.coverUrl || '').trim() || FALLBACK_POSTER_DATA_URL;
  const ratingValue = Number(item.rating || item.score || 0);
  const rawSynopsis = String(item.synopsisAr || item.synopsis || item.descriptionAr || item.description || '').trim();
  const cleanSynopsis = rawSynopsis.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
  const metaParts: string[] = [];
  if (isManga && item.originLabel) metaParts.push(String(item.originLabel));
  if (!isManga && item.type) metaParts.push(String(item.type));
  const yearVal = item.releaseYear || item.year;
  if (yearVal) metaParts.push(String(yearVal));
  if (item.status) metaParts.push(String(item.status));

  const accentBadge = isManga
    ? 'bg-amber-400/20 text-amber-300 border-amber-400/40'
    : 'bg-rose-500/20 text-rose-300 border-rose-500/40';
  const accentBtn = isManga
    ? 'bg-amber-400 hover:bg-amber-300 text-black'
    : 'bg-red-600 hover:bg-red-500 text-white';
  const accentBorder = isManga ? 'hover:border-amber-400/60' : 'hover:border-red-500/60';
  const accentBar = isManga ? 'bg-amber-400' : 'bg-red-500';
  const glowTint = isManga ? 'from-amber-500/15 via-black/75 to-black/95' : 'from-red-600/15 via-black/75 to-black/95';

  return (
    <section className={`px-3.5 md:px-6 max-w-7xl mx-auto ${className}`} dir="rtl">
      <div className="flex items-center justify-between mb-2.5">
        <h3 className="text-white font-black text-base sm:text-lg flex items-center gap-2">
          <span className={`w-1 h-5 rounded-full ${accentBar} shrink-0`} aria-hidden="true" />
          <Sparkles size={17} className={isManga ? 'text-amber-400' : 'text-red-400'} />
          <span>اختيار اليوم</span>
        </h3>
        <span className="text-[11px] font-bold text-neutral-400">
          يتجدد يومياً
        </span>
      </div>

      <div
        role="button"
        tabIndex={0}
        data-tv-focusable="true"
        onClick={onOpen}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onOpen();
          }
        }}
        className={`theme-keep-dark relative overflow-hidden rounded-2xl border border-white/10 ${accentBorder} bg-neutral-950 shadow-xl cursor-pointer transition-all duration-200 hover:-translate-y-0.5 active:scale-[0.99] group`}
      >
        {/* Ambient blurred background */}
        <img
          src={posterUrl}
          alt=""
          aria-hidden="true"
          loading="lazy"
          className="absolute inset-0 w-full h-full object-cover scale-110 blur-2xl opacity-35 pointer-events-none select-none"
        />
        <div className={`absolute inset-0 bg-gradient-to-l ${glowTint} pointer-events-none`} />

        <div className="relative z-10 flex items-center gap-3.5 sm:gap-5 p-3.5 sm:p-4">
          {/* Poster Thumbnail on right (RTL start) */}
          <div className="w-[86px] sm:w-[104px] md:w-[116px] shrink-0 aspect-[2/3] rounded-xl overflow-hidden border border-white/15 bg-neutral-900 shadow-lg">
            <ContainedArtwork
              src={posterUrl}
              alt={title}
              className="w-full h-full"
              imgClassName="group-hover:scale-105 transition-transform duration-300"
            />
          </div>

          {/* Info Column */}
          <div className="flex-1 min-w-0 flex flex-col justify-center gap-2 text-right">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-[10px] sm:text-xs font-black border ${accentBadge}`}>
                <Sparkles size={11} />
                <span>{isManga ? 'مانجا اليوم المختارة' : 'أنمي اليوم المختار'}</span>
              </span>
              {ratingValue > 0 && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] sm:text-xs font-black bg-black/65 border border-white/15 text-yellow-400 tabular-nums">
                  <Star size={11} fill="currentColor" />
                  <span>{ratingValue.toFixed(1)}</span>
                </span>
              )}
            </div>

            <h4 className="font-black text-base sm:text-lg md:text-xl text-white leading-snug line-clamp-2 group-hover:text-amber-300 transition-colors">
              <LongPressCopy text={title}>{title}</LongPressCopy>
            </h4>

            {metaParts.length > 0 && (
              <p className="text-[11px] sm:text-xs font-bold text-neutral-300 truncate">
                {metaParts.join(' · ')}
              </p>
            )}

            {cleanSynopsis && (
              <p className="hidden sm:block text-xs text-neutral-300/90 leading-relaxed line-clamp-2">
                {cleanSynopsis}
              </p>
            )}

            <div className="pt-1 flex items-center gap-2">
              <span className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-black shadow-md transition ${accentBtn}`}>
                {isManga ? <BookOpen size={13} /> : <Play size={13} fill="currentColor" />}
                <span>{isManga ? 'استعراض العمل' : 'مشاهدة التفاصيل'}</span>
                <ChevronLeft size={14} className="transition-transform group-hover:-translate-x-0.5" />
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

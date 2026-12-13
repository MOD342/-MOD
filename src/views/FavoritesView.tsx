import React, { useEffect, useState, useCallback } from 'react';
import { ChevronRight, Heart, AlertCircle } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { AnimeEntry, listService } from '../services/listService';
import { clientCache } from '../utils/clientCache';
import PullToRefresh from '../components/PullToRefresh';
import { LongPressCopy } from '../components/LongPressCopy';
import { FALLBACK_POSTER_DATA_URL } from '../utils/posterFallback';
import CutoutHeaderBar from '../components/CutoutHeaderBar';
import ContainedArtwork from '../components/ContainedArtwork';
import { getUnifiedWorkTitle } from '../utils/animeTitleCleaner';

export default function FavoritesView({ onBack, onAnimeClick }: { onBack: () => void; onAnimeClick: (id: string) => void }) {
  const { user } = useAuth();
  const [favorites, setFavorites] = useState<AnimeEntry[]>(() => {
    const cached = listService.peekAnimeEntries(user?.id);
    return Array.isArray(cached) ? cached.filter((e) => e.isFavorite === true) : [];
  });
  const [loading, setLoading] = useState<boolean>(() => {
    if (!user) return false;
    return !Array.isArray(listService.peekAnimeEntries(user.id));
  });
  const [fetchError, setFetchError] = useState(false);

  const fetchFavs = useCallback(async (forceRefresh = false) => {
    if (!user) {
      setFavorites([]);
      setLoading(false);
      return;
    }
    setFetchError(false);
    try {
      if (forceRefresh) {
        listService.invalidateUserCache(user.id);
      }
      const allEntries = await listService.getAnimeEntries(user.id);
      setFavorites(allEntries.filter((e) => e.isFavorite === true));
    } catch (e) {
      console.error(e);
      setFetchError(true);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void fetchFavs(false);
  }, [fetchFavs]);

  useEffect(() => {
    if (!user) return;
    const onLibraryUpdated = (ev: Event) => {
      const detail = (ev as CustomEvent)?.detail;
      if (!detail?.userId || detail.userId === user.id) {
        void fetchFavs(false);
      }
    };
    window.addEventListener('otaku:library-updated', onLibraryUpdated);
    return () => window.removeEventListener('otaku:library-updated', onLibraryUpdated);
  }, [user, fetchFavs]);

  return (
    <PullToRefresh onRefresh={() => fetchFavs(true)}>
      <div className="bg-black min-h-screen pb-24 text-white" dir="rtl">
        <CutoutHeaderBar
          className="sticky top-0 bg-black/90 backdrop-blur-md z-40 border-b border-neutral-800"
          innerMaxWidthClass="max-w-6xl mx-auto"
          cutoutOptions={{ minLeftZonePx: 54, minRightZonePx: 112, compactMinLeftPx: 42, compactMinRightPx: 88 }}
          leftContent={
            !loading && favorites.length > 0 ? (
              <span className="text-xs font-bold text-neutral-400 tabular-nums whitespace-nowrap">{favorites.length} أنمي</span>
            ) : null
          }
          rightContent={
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                onClick={onBack}
                className="p-2 bg-neutral-900 rounded-xl text-white hover:bg-neutral-800 transition cursor-pointer shrink-0"
                aria-label="رجوع"
              >
                <ChevronRight size={20} />
              </button>
              <h1 className="text-base sm:text-lg font-black text-white flex items-center gap-2 truncate">
                <Heart size={18} className="text-[#FF1744] drop-shadow-[0_0_8px_rgba(255,23,68,0.6)] shrink-0" fill="#FF1744" />
                <span className="truncate">المفضلة</span>
              </h1>
            </div>
          }
        />

        <div className="p-4 max-w-6xl mx-auto">
          {loading ? (
            <div className="flex justify-center p-10">
              <div className="w-8 h-8 rounded-full border-2 border-[#FF1744] border-t-transparent animate-spin" />
            </div>
          ) : favorites.length > 0 ? (
            <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-3">
              {favorites.map((anime, idx) => {
                const targetId = anime.animeId || anime.id;
                return (
                  <div
                    key={`${anime.id || idx}-${idx}`}
                    onClick={() => onAnimeClick(targetId)}
                    onMouseEnter={() => clientCache.prefetchDetails(targetId)}
                    className="cursor-pointer group relative"
                  >
                    <div className="theme-keep-dark aspect-[3/4] rounded-xl overflow-hidden bg-[#121212] border border-neutral-800 group-hover:border-[#FF1744] transition-colors relative">
                      <ContainedArtwork
                        src={anime.posterUrl || FALLBACK_POSTER_DATA_URL}
                        alt={getUnifiedWorkTitle(anime, 'Anime')}
                        loading="lazy"
                        className="w-full h-full"
                        imgClassName="group-hover:scale-110 transition-transform duration-300"
                      />
                      <div
                        className="absolute inset-x-0 bottom-0 z-10 pt-5 pb-2 px-2 bg-gradient-to-t from-black/85 via-black/45 to-transparent text-center text-[10px] sm:text-xs font-bold text-white line-clamp-2"
                        style={{ textShadow: '0 2px 6px rgba(0,0,0,0.98), 0 0 3px rgba(0,0,0,0.95)' }}
                      >
                        {(() => {
                          const displayTitle = getUnifiedWorkTitle(anime, 'Anime');
                          return <LongPressCopy text={displayTitle}>{displayTitle}</LongPressCopy>;
                        })()}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center py-16 px-4 text-center text-neutral-400 bg-neutral-900/30 border border-white/5 rounded-2xl space-y-3">
              {fetchError ? (
                <AlertCircle size={40} className="text-rose-500" />
              ) : (
                <Heart size={42} className="text-neutral-700" />
              )}
              <p className="font-bold text-sm text-neutral-300">
                {fetchError ? 'تعذر تحميل قائمة المفضلة' : 'ليس لديك أنميات في المفضلة بعد.'}
              </p>
              {fetchError && (
                <button
                  onClick={() => void fetchFavs(true)}
                  className="px-4 py-2 rounded-xl bg-[#FF1744] hover:bg-red-600 text-white text-xs font-black transition cursor-pointer"
                >
                  إعادة المحاولة
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </PullToRefresh>
  );
}

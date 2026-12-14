import React, { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Award,
  BookOpen,
  ChevronDown,
  Heart,
  Image as ImageIcon,
  Loader2,
  Mic,
  Play,
  ShoppingBag,
  Sparkles,
  Star,
  User,
  X,
} from 'lucide-react';
import ViewportPortal from './ViewportPortal';
import { cleanAnimeTitle } from '../utils/animeTitleCleaner';
import { clientCache } from '../utils/clientCache';
import { FALLBACK_POSTER_DATA_URL } from '../utils/posterFallback';
import { getAllKnownStoreItems, useStoreCatalog } from '../services/storeCatalogService';
import { RARITY_META, type StoreItem } from '../data/storeItems';

export interface CharacterPreviewInput {
  id?: string | number;
  name?: string;
  nativeName?: string;
  imageUrl?: string;
  favorites?: number;
  rank?: number | null;
  globalRank?: number | null;
  role?: string;
  gender?: string;
  age?: string;
  bloodType?: string;
  about?: string;
  voiceActor?: {
    id?: string | number;
    name?: string;
    nativeName?: string;
    imageUrl?: string;
  } | null;
  voiceActors?: Array<{
    id?: string | number;
    name?: string;
    nativeName?: string;
    imageUrl?: string;
  }>;
  anime?: {
    id?: string | number;
    title?: string;
    posterUrl?: string;
    rating?: number;
    type?: string;
    year?: number | null;
  } | null;
  appearances?: Array<{
    id?: string;
    anilistId?: string | null;
    malId?: string | null;
    mediaType?: 'ANIME' | 'MANGA';
    title?: string;
    posterUrl?: string;
    rating?: number;
    format?: string;
    year?: number | null;
    role?: string;
  }>;
}

interface CharacterDetailsModalProps {
  character: CharacterPreviewInput | null;
  onClose: () => void;
  onAnimeClick?: (id: string) => void;
  onMangaClick?: (id: string) => void;
  onOpenStoreItem?: (searchQuery: string, itemType?: StoreItem['type']) => void;
}

const STOP_WORDS = new Set([
  'the',
  'and',
  'of',
  'in',
  'on',
  'for',
  'to',
  'from',
  'with',
  'kun',
  'chan',
  'san',
  'sama',
  'season',
  'part',
  'movie',
  'anime',
  'manga',
  'king',
  'lord',
  'captain',
  'great',
]);

function extractSearchTokens(raw?: string | null): string[] {
  if (!raw) return [];
  return String(raw)
    .toLowerCase()
    .replace(/[^a-z0-9\u0600-\u06ff\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !STOP_WORDS.has(w));
}

function needsBioArabicTranslation(text?: string | null): boolean {
  if (!text || typeof text !== 'string') return false;
  const trimmed = text.trim();
  if (trimmed.length < 18) return false;
  const arabicChars = (trimmed.match(/[\u0600-\u06FF]/g) || []).length;
  const latinWords = trimmed.match(/[A-Za-z]{3,}/g) || [];
  if (latinWords.length < 4) return false;
  const latinChars = (trimmed.match(/[A-Za-z]/g) || []).length;
  return (arabicChars < 20 || latinWords.length >= 12) && arabicChars < latinChars * 0.45;
}

function localizeRoleAr(role?: string | null): string {
  const r = String(role || '').trim();
  if (!r) return '';
  const low = r.toLowerCase();
  if (low === 'main' || low.includes('main')) return 'بطل رئيسي';
  if (low === 'supporting' || low.includes('supporting')) return 'شخصية محورية';
  if (low === 'background' || low.includes('background')) return 'شخصية ثانوية';
  return r;
}

function localizeGenderAr(gender?: string | null): string {
  const g = String(gender || '').trim();
  if (!g) return '';
  const low = g.toLowerCase();
  if (low === 'male') return 'ذكر';
  if (low === 'female') return 'أنثى';
  if (low === 'non-binary') return 'غير ثنائي';
  return g;
}

function localizeFormatAr(format?: string | null, isManga = false): string {
  if (isManga) {
    const f = String(format || '').toUpperCase();
    if (f === 'ONE_SHOT') return 'ون شوت';
    if (f === 'NOVEL') return 'رواية';
    return 'مانجا';
  }
  const f = String(format || '').toUpperCase();
  if (f === 'MOVIE') return 'فيلم';
  if (f === 'OVA') return 'أوفا';
  if (f === 'ONA') return 'أونا';
  if (f === 'SPECIAL') return 'حلقة خاصة';
  return 'أنمي';
}

export function matchCharacterStoreItems(
  character: CharacterPreviewInput | null | undefined,
  catalog: StoreItem[],
): StoreItem[] {
  if (!character || catalog.length === 0) return [];
  const charId = character.id ? String(character.id).trim() : '';
  const exactAvatarId = charId ? `av_ani_${charId}` : '';

  const nameTokens = extractSearchTokens(character.name);
  const fullCharNameLower = String(character.name || '').trim().toLowerCase();
  const animeTitles = [
    character.anime?.title,
    ...(character.appearances || []).slice(0, 3).map((a) => a.title),
  ]
    .filter(Boolean)
    .map((t) => cleanAnimeTitle(String(t || '')).toLowerCase())
    .filter((t) => t.length >= 3);

  const scored: Array<{ item: StoreItem; score: number }> = [];

  for (const item of catalog) {
    if (item.isCustom && item.customVisibility === 'exclusive_gift') continue;
    if (item.type === 'title' || item.type === 'badge' || item.type === 'booster' || item.type === 'aura') {
      continue;
    }

    let score = 0;
    if (exactAvatarId && item.id === exactAvatarId) {
      score += 120;
    }

    const haystack = `${item.name || ''} ${item.desc || ''} ${item.animeOrigin || ''}`.toLowerCase();
    if (fullCharNameLower.length >= 4 && haystack.includes(fullCharNameLower)) {
      score += 80;
    } else if (nameTokens.length > 0) {
      const tokenHits = nameTokens.filter((tok) => {
        const re = new RegExp(`\\b${tok.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
        return re.test(haystack);
      });
      if (tokenHits.length >= 2) {
        score += 65;
      } else if (tokenHits.length === 1 && tokenHits[0].length >= 5) {
        score += 38;
      }
    }

    if (score === 0 && animeTitles.length > 0) {
      for (const title of animeTitles) {
        if (title.length >= 4 && (item.animeOrigin || '').toLowerCase().includes(title)) {
          score += 22;
          break;
        }
      }
    }

    if (score >= 22) {
      scored.push({ item, score });
    }
  }

  return scored
    .sort((a, b) => b.score - a.score || b.item.popularityIndex - a.item.popularityIndex)
    .slice(0, 4)
    .map((s) => s.item);
}

export default function CharacterDetailsModal({
  character,
  onClose,
  onAnimeClick,
  onMangaClick,
  onOpenStoreItem,
}: CharacterDetailsModalProps) {
  const { customItems } = useStoreCatalog();
  const [enriched, setEnriched] = useState<CharacterPreviewInput | null>(character);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [translatedAbout, setTranslatedAbout] = useState<string>('');
  const [translatingBio, setTranslatingBio] = useState(false);
  const [galleryPictures, setGalleryPictures] = useState<string[]>([]);
  const [zoomPhoto, setZoomPhoto] = useState<string | null>(null);
  const [showAllAppearances, setShowAllAppearances] = useState(false);

  useEffect(() => {
    if (!character) {
      setEnriched(null);
      setLoadingDetails(false);
      setTranslatedAbout('');
      setTranslatingBio(false);
      setGalleryPictures([]);
      setZoomPhoto(null);
      setShowAllAppearances(false);
      return;
    }

    setEnriched(character);
    setTranslatedAbout('');
    setGalleryPictures([]);
    setZoomPhoto(null);
    setShowAllAppearances(false);

    const charId = character.id ? String(character.id).trim() : '';
    const charName = character.name ? String(character.name).trim() : '';
    if (!charId && !charName) return;

    const cacheKey = `char_detail_v3_${charId || charName.toLowerCase()}`;
    const cached = clientCache.get<CharacterPreviewInput>(cacheKey);
    if (cached) {
      setEnriched({ ...character, ...cached });
      setLoadingDetails(false);
    } else {
      let cancelled = false;
      setLoadingDetails(true);
      const qs = new URLSearchParams();
      if (charId) qs.set('id', charId);
      if (charName) qs.set('name', charName);

      fetch(`/api/anime/character?${qs.toString()}`)
        .then((r) => r.json())
        .then((json) => {
          if (cancelled) return;
          if (json?.success && json.data) {
            clientCache.set(cacheKey, json.data, 6 * 60 * 60 * 1000);
            setEnriched((prev) => ({ ...(prev || {}), ...json.data }));
          }
        })
        .catch(() => {})
        .finally(() => {
          if (!cancelled) setLoadingDetails(false);
        });

      return () => {
        cancelled = true;
      };
    }
  }, [character]);

  const activeChar = enriched || character;

  // Lazy load character gallery pictures when numeric ID exists
  useEffect(() => {
    const rawId = activeChar?.id ? String(activeChar.id).trim() : '';
    if (!/^\d+$/.test(rawId)) return;
    const picCacheKey = `char_pics_v1_${rawId}`;
    const cachedPics = clientCache.get<string[]>(picCacheKey);
    if (Array.isArray(cachedPics) && cachedPics.length > 0) {
      setGalleryPictures(cachedPics);
      return;
    }
    let cancelled = false;
    fetch(`/api/anime/character-pictures/${rawId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (cancelled) return;
        const pics = Array.isArray(json?.pictures) ? json.pictures.filter(Boolean) : [];
        if (pics.length > 0) {
          clientCache.set(picCacheKey, pics, 12 * 60 * 60 * 1000);
          setGalleryPictures(pics);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [activeChar?.id]);

  // Automatic Arabic translation fallback if character bio arrives in English
  useEffect(() => {
    const rawBio = String(activeChar?.about || '').trim();
    if (!rawBio || !needsBioArabicTranslation(rawBio)) {
      setTranslatedAbout('');
      setTranslatingBio(false);
      return;
    }
    const key = `char_bio_ar_v1_${activeChar?.id || activeChar?.name || rawBio.slice(0, 32)}`;
    const cachedBio = clientCache.get<string>(key);
    if (cachedBio) {
      setTranslatedAbout(cachedBio);
      setTranslatingBio(false);
      return;
    }
    let cancelled = false;
    setTranslatingBio(true);
    fetch('/api/anime/translate-synopsis', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: rawBio.slice(0, 1500) }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (cancelled) return;
        const ar = String(json?.translated || '').trim();
        if (ar && ar !== rawBio && /[\u0600-\u06FF]/.test(ar)) {
          clientCache.set(key, ar, 24 * 60 * 60 * 1000);
          setTranslatedAbout(ar);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setTranslatingBio(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeChar?.id, activeChar?.name, activeChar?.about]);

  const storeMatches = useMemo(() => {
    const allItems = getAllKnownStoreItems();
    return matchCharacterStoreItems(activeChar, allItems);
  }, [activeChar, customItems]);

  const voiceActorsList = useMemo(() => {
    if (!activeChar) return [];
    if (Array.isArray(activeChar.voiceActors) && activeChar.voiceActors.length > 0) {
      return activeChar.voiceActors;
    }
    return activeChar.voiceActor ? [activeChar.voiceActor] : [];
  }, [activeChar]);

  const appearancesList = useMemo(() => {
    if (!activeChar) return [];
    if (Array.isArray(activeChar.appearances) && activeChar.appearances.length > 0) {
      return activeChar.appearances;
    }
    if (activeChar.anime?.id) {
      return [
        {
          id: String(activeChar.anime.id),
          mediaType: 'ANIME' as const,
          title: activeChar.anime.title || '',
          posterUrl: activeChar.anime.posterUrl || '',
          rating: activeChar.anime.rating || 0,
          format: activeChar.anime.type || 'TV',
          year: activeChar.anime.year || null,
          role: activeChar.role || '',
        },
      ];
    }
    return [];
  }, [activeChar]);

  const trueGlobalRank =
    typeof activeChar?.globalRank === 'number' && activeChar.globalRank > 0
      ? activeChar.globalRank
      : typeof activeChar?.rank === 'number' && activeChar.rank > 0
      ? activeChar.rank
      : null;

  const localizedRole = localizeRoleAr(activeChar?.role);
  const localizedGender = localizeGenderAr(activeChar?.gender);
  const displayedBio = translatedAbout || activeChar?.about || '';
  const visibleAppearances = showAllAppearances ? appearancesList : appearancesList.slice(0, 6);

  return (
    <ViewportPortal>
      <AnimatePresence>
        {activeChar && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            style={{
              height: 'var(--vv-height, 100dvh)',
              paddingTop: 'calc(var(--safe-top, 0px) + 0.75rem)',
              paddingBottom: 'calc(var(--safe-bottom, 0px) + 0.75rem)',
            }}
            className="fixed inset-0 z-[130] bg-black/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-4"
          >
            <motion.div
              initial={{ scale: 0.94, y: 18 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.94, y: 18 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg max-h-[88dvh] bg-[#11131c] border border-white/10 rounded-3xl overflow-hidden shadow-2xl relative flex flex-col"
              dir="rtl"
            >
              <button
                type="button"
                onClick={onClose}
                aria-label="إغلاق"
                className="absolute top-3 left-3 z-20 w-9 h-9 rounded-full bg-black/75 text-white flex items-center justify-center border border-white/15 hover:bg-black cursor-pointer transition"
              >
                <X size={17} />
              </button>

              {/* Header Card */}
              <div className="flex items-stretch gap-3.5 p-4 bg-gradient-to-b from-purple-950/35 via-[#141624] to-transparent border-b border-white/5 shrink-0">
                <button
                  type="button"
                  onClick={() => activeChar.imageUrl && setZoomPhoto(activeChar.imageUrl)}
                  aria-label="تكبير صورة الشخصية"
                  className="w-26 sm:w-30 aspect-[2/3] rounded-2xl overflow-hidden shrink-0 border border-white/15 shadow-xl bg-neutral-900 cursor-zoom-in"
                >
                  <img
                    src={activeChar.imageUrl || FALLBACK_POSTER_DATA_URL}
                    alt={activeChar.name || 'شخصية'}
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                    onError={(e) => {
                      if (e.currentTarget.src !== FALLBACK_POSTER_DATA_URL) {
                        e.currentTarget.src = FALLBACK_POSTER_DATA_URL;
                      }
                    }}
                  />
                </button>

                <div className="flex-1 min-w-0 flex flex-col justify-between text-right py-0.5 pl-8">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5 mb-1.5">
                      {trueGlobalRank ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-black px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-400 border border-amber-500/30">
                          <Award size={11} />
                          الترتيب العالمي #{trueGlobalRank}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[10px] font-black px-2 py-0.5 rounded-md bg-white/5 text-neutral-300 border border-white/10">
                          <User size={11} />
                          ملف الشخصية
                        </span>
                      )}
                      {loadingDetails && (
                        <Loader2 size={12} className="animate-spin text-purple-400" />
                      )}
                    </div>

                    <h2 className="text-base sm:text-lg font-black text-white leading-snug" dir="auto">
                      {activeChar.name}
                    </h2>
                    {activeChar.nativeName && (
                      <p className="text-xs text-neutral-400 font-bold mt-0.5 truncate">
                        {activeChar.nativeName}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-1.5 mt-2.5">
                    {typeof activeChar.favorites === 'number' && activeChar.favorites > 0 && (
                      <span className="bg-rose-500/15 text-rose-400 border border-rose-500/30 text-[10px] font-black px-2 py-0.5 rounded-lg flex items-center gap-1">
                        <Heart size={10} className="fill-rose-400" />
                        {activeChar.favorites.toLocaleString()} معجب
                      </span>
                    )}
                    {localizedRole && (
                      <span className="bg-purple-500/15 text-purple-300 border border-purple-500/30 text-[10px] font-bold px-2 py-0.5 rounded-lg">
                        {localizedRole}
                      </span>
                    )}
                    {activeChar.age && (
                      <span className="bg-white/5 text-neutral-300 border border-white/10 text-[10px] font-bold px-2 py-0.5 rounded-lg">
                        العمر: {activeChar.age}
                      </span>
                    )}
                    {localizedGender && (
                      <span className="bg-white/5 text-neutral-300 border border-white/10 text-[10px] font-bold px-2 py-0.5 rounded-lg">
                        {localizedGender}
                      </span>
                    )}
                    {activeChar.bloodType && (
                      <span className="bg-white/5 text-neutral-300 border border-white/10 text-[10px] font-bold px-2 py-0.5 rounded-lg">
                        فصيلة الدم: {activeChar.bloodType}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Scrollable Body */}
              <div className="flex-1 overflow-y-auto px-4 py-3.5 space-y-3.5">
                {/* Bio */}
                {displayedBio && (
                  <div className="bg-black/35 border border-white/5 rounded-2xl p-3 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-[11px] font-black text-purple-300">نبذة عن الشخصية</h3>
                      {translatingBio && (
                        <span className="text-[10px] text-purple-300/90 font-bold inline-flex items-center gap-1">
                          <Loader2 size={10} className="animate-spin" />
                          جاري الترجمة للعربية...
                        </span>
                      )}
                    </div>
                    <p
                      className="text-xs text-neutral-300 leading-relaxed font-medium whitespace-pre-line max-h-40 overflow-y-auto pr-1"
                      dir="auto"
                    >
                      {displayedBio}
                    </p>
                  </div>
                )}

                {/* Character Gallery Pictures */}
                {galleryPictures.length > 1 && (
                  <div className="space-y-1.5">
                    <h3 className="text-[11px] font-black text-pink-300 flex items-center gap-1.5">
                      <ImageIcon size={12} />
                      <span>صور إضافية ({galleryPictures.length})</span>
                    </h3>
                    <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
                      {galleryPictures.map((pic, i) => (
                        <button
                          key={`${pic}-${i}`}
                          type="button"
                          onClick={() => setZoomPhoto(pic)}
                          className="w-16 h-22 rounded-xl overflow-hidden border border-white/10 hover:border-purple-400/60 shrink-0 bg-neutral-900 cursor-zoom-in transition"
                        >
                          <img
                            src={pic}
                            alt={`${activeChar.name || 'شخصية'} ${i + 1}`}
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Voice Actors */}
                {voiceActorsList.length > 0 && (
                  <div className="space-y-1.5">
                    <h3 className="text-[11px] font-black text-cyan-400 flex items-center gap-1.5">
                      <Mic size={12} />
                      <span>مؤدو الصوت (Seiyuu)</span>
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {voiceActorsList.slice(0, 6).map((va, idx) => (
                        <div
                          key={`${va.id || va.name}-${idx}`}
                          className="flex items-center gap-2.5 bg-black/40 border border-white/5 rounded-2xl p-2"
                        >
                          <img
                            src={va.imageUrl || FALLBACK_POSTER_DATA_URL}
                            alt={va.name || 'مؤدي صوت'}
                            className="w-10 h-10 rounded-xl object-cover border border-white/10 shrink-0"
                            referrerPolicy="no-referrer"
                          />
                          <div className="min-w-0 text-right">
                            <p className="text-xs font-black text-white truncate" dir="auto">
                              {va.name}
                            </p>
                            {va.nativeName && (
                              <p className="text-[10px] text-neutral-400 font-bold truncate">
                                {va.nativeName}
                              </p>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Anime & Manga Appearances */}
                {appearancesList.length > 0 && (
                  <div className="space-y-1.5">
                    <h3 className="text-[11px] font-black text-purple-300 flex items-center gap-1.5">
                      <Play size={12} />
                      <span>الأعمال التي ظهرت بها ({appearancesList.length})</span>
                    </h3>
                    <div className="space-y-2">
                      {visibleAppearances.map((work, idx) => {
                        const isManga = work.mediaType === 'MANGA';
                        const clickable = isManga ? Boolean(onMangaClick) : Boolean(onAnimeClick);
                        const formatAr = localizeFormatAr(work.format, isManga);
                        return (
                          <button
                            key={`${work.mediaType}-${work.id}-${idx}`}
                            type="button"
                            disabled={!clickable}
                            onClick={() => {
                              if (!work.id) return;
                              onClose();
                              if (isManga) {
                                onMangaClick?.(String(work.id));
                              } else {
                                onAnimeClick?.(String(work.id));
                              }
                            }}
                            className={`w-full flex items-center justify-between gap-3 rounded-2xl p-2 border transition text-right ${
                              isManga
                                ? 'bg-indigo-950/20 hover:bg-indigo-950/35 border-indigo-500/25'
                                : 'bg-purple-950/20 hover:bg-purple-950/35 border-purple-500/25'
                            } ${clickable ? 'cursor-pointer' : 'cursor-default opacity-80'}`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <img
                                src={work.posterUrl || FALLBACK_POSTER_DATA_URL}
                                alt={work.title || 'عمل'}
                                className="w-10 h-14 rounded-xl object-cover shrink-0 border border-white/10"
                                referrerPolicy="no-referrer"
                              />
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 text-[10px] font-black">
                                  <span
                                    className={
                                      isManga ? 'text-cyan-300' : 'text-purple-300'
                                    }
                                  >
                                    {formatAr}
                                  </span>
                                  {work.year && (
                                    <span className="text-neutral-500">· {work.year}</span>
                                  )}
                                  {work.rating && work.rating > 0 ? (
                                    <span className="text-amber-400 inline-flex items-center gap-0.5">
                                      · <Star size={9} className="fill-amber-400" /> {work.rating}
                                    </span>
                                  ) : null}
                                </div>
                                <h4 className="text-xs font-black text-white truncate mt-0.5" dir="auto">
                                  {cleanAnimeTitle(work.title || '')}
                                </h4>
                              </div>
                            </div>
                            {clickable && (
                              <span
                                className={`px-2.5 py-1.5 rounded-xl text-white text-[11px] font-black flex items-center gap-1 shrink-0 ${
                                  isManga ? 'bg-cyan-600' : 'bg-purple-600'
                                }`}
                              >
                                {isManga ? <BookOpen size={11} /> : <Play size={11} className="fill-current" />}
                                <span>{isManga ? 'اقرأ' : 'شاهد'}</span>
                              </span>
                            )}
                          </button>
                        );
                      })}
                      {appearancesList.length > 6 && (
                        <button
                          type="button"
                          onClick={() => setShowAllAppearances((prev) => !prev)}
                          className="w-full min-h-[38px] rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 text-[11px] font-black text-purple-300 flex items-center justify-center gap-1 transition cursor-pointer"
                        >
                          <ChevronDown
                            size={14}
                            className={`transition-transform ${showAllAppearances ? 'rotate-180' : ''}`}
                          />
                          <span>
                            {showAllAppearances
                              ? 'عرض أعمال أقل'
                              : `عرض جميع الأعمال (${appearancesList.length})`}
                          </span>
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {/* Matching Store Items */}
                {storeMatches.length > 0 && (
                  <div className="space-y-1.5">
                    <h3 className="text-[11px] font-black text-amber-300 flex items-center gap-1.5">
                      <ShoppingBag size={12} />
                      <span>عناصرها المتوفرة في المتجر ({storeMatches.length})</span>
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {storeMatches.map((item) => {
                        const rarityMeta = RARITY_META[item.rarity || 'common'];
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              onClose();
                              onOpenStoreItem?.(item.name, item.type);
                            }}
                            className="flex items-center gap-2.5 bg-amber-500/8 hover:bg-amber-500/15 border border-amber-500/25 rounded-2xl p-2 text-right transition cursor-pointer group"
                          >
                            <div className="w-11 h-11 rounded-xl overflow-hidden bg-neutral-900 border border-white/10 shrink-0 flex items-center justify-center">
                              {item.img ? (
                                <img
                                  src={item.img}
                                  alt={item.name}
                                  className="w-full h-full object-cover"
                                  referrerPolicy="no-referrer"
                                />
                              ) : (
                                <Sparkles size={16} className="text-amber-300" />
                              )}
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className="text-xs font-black text-white truncate group-hover:text-amber-300 transition">
                                {item.name}
                              </p>
                              <div className="flex items-center gap-1.5 mt-0.5 text-[10px] font-bold">
                                <span className="text-amber-400">{item.price.toLocaleString()} عملة</span>
                                <span className="text-neutral-500">·</span>
                                <span className={rarityMeta?.color || 'text-neutral-400'}>
                                  {rarityMeta?.label || 'عادي'}
                                </span>
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* Lightbox inside modal */}
              {zoomPhoto && (
                <div
                  onClick={() => setZoomPhoto(null)}
                  className="fixed inset-0 z-[140] bg-black/92 backdrop-blur-md flex items-center justify-center p-4"
                >
                  <button
                    type="button"
                    onClick={() => setZoomPhoto(null)}
                    aria-label="إغلاق الصورة"
                    className="absolute top-4 left-4 w-10 h-10 rounded-full bg-neutral-900 border border-white/15 text-white flex items-center justify-center cursor-pointer"
                  >
                    <X size={18} />
                  </button>
                  <img
                    src={zoomPhoto}
                    alt={activeChar.name || 'صورة الشخصية'}
                    referrerPolicy="no-referrer"
                    className="max-h-[82dvh] max-w-full rounded-2xl object-contain shadow-2xl"
                  />
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </ViewportPortal>
  );
}

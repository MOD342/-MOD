import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Award,
  BookOpen,
  Check,
  ChevronDown,
  Download,
  Heart,
  Image as ImageIcon,
  Loader2,
  Mic,
  Play,
  ShoppingBag,
  Sparkles,
  Star,
  User,
} from 'lucide-react';
import { cleanAnimeTitle } from '../utils/animeTitleCleaner';
import { clientCache } from '../utils/clientCache';
import { FALLBACK_POSTER_DATA_URL } from '../utils/posterFallback';
import { downloadImageInApp } from '../utils/imageDownloadHelper';
import { getAllKnownStoreItems, useStoreCatalog } from '../services/storeCatalogService';
import { RARITY_META, type StoreItem } from '../data/storeItems';
import {
  matchCharacterStoreItems,
  type CharacterPreviewInput,
} from '../components/CharacterDetailsModal';
import ImageLightboxModal from '../components/ImageLightboxModal';

interface CharacterDetailsViewProps {
  character: CharacterPreviewInput | null;
  onBack: () => void;
  onAnimeClick?: (id: string) => void;
  onMangaClick?: (id: string) => void;
  onOpenStoreItem?: (searchQuery: string, itemType?: StoreItem['type']) => void;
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

export default function CharacterDetailsView({
  character,
  onBack,
  onAnimeClick,
  onMangaClick,
  onOpenStoreItem,
}: CharacterDetailsViewProps) {
  const { customItems } = useStoreCatalog();
  const [enriched, setEnriched] = useState<CharacterPreviewInput | null>(character);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [translatedAbout, setTranslatedAbout] = useState<string>('');
  const [translatingBio, setTranslatingBio] = useState(false);
  const [galleryPictures, setGalleryPictures] = useState<string[]>([]);
  const [zoomPhoto, setZoomPhoto] = useState<string | null>(null);
  const [showAllAppearances, setShowAllAppearances] = useState(false);
  const [downloadingPortrait, setDownloadingPortrait] = useState(false);
  const [downloadStatus, setDownloadStatus] = useState<string | null>(null);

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
    setDownloadStatus(null);

    const charId = character.id ? String(character.id).trim() : '';
    const charName = character.name ? String(character.name).trim() : '';
    if (!charId && !charName) return;

    const cacheKey = `char_detail_v3_${charId || charName.toLowerCase()}`;
    const cached = clientCache.get<CharacterPreviewInput>(cacheKey);
    if (cached) {
      setEnriched({ ...character, ...cached });
      setLoadingDetails(false);
      return;
    }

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

  const handleDownloadPortrait = async (url?: string) => {
    if (!url || downloadingPortrait) return;
    setDownloadingPortrait(true);
    setDownloadStatus(null);
    const result = await downloadImageInApp(url, activeChar?.name || 'character');
    setDownloadingPortrait(false);
    setDownloadStatus(result.ok ? result.locationLabel || 'تم الحفظ' : result.error || 'تعذر التنزيل');
    window.setTimeout(() => setDownloadStatus(null), 3200);
  };

  if (!activeChar) {
    return (
      <div
        className="min-h-screen bg-[#060608] text-white flex flex-col items-center justify-center p-6 gap-4"
        dir="rtl"
      >
        <User size={40} className="text-neutral-500" />
        <p className="text-sm font-bold text-neutral-300">لا توجد بيانات متاحة لهذه الشخصية</p>
        <button
          type="button"
          onClick={onBack}
          className="px-5 py-2.5 rounded-xl bg-purple-600 text-white text-xs font-black cursor-pointer"
        >
          رجوع
        </button>
      </div>
    );
  }

  const trueGlobalRank =
    typeof activeChar.globalRank === 'number' && activeChar.globalRank > 0
      ? activeChar.globalRank
      : typeof activeChar.rank === 'number' && activeChar.rank > 0
      ? activeChar.rank
      : null;

  const localizedRole = localizeRoleAr(activeChar.role);
  const localizedGender = localizeGenderAr(activeChar.gender);
  const displayedBio = translatedAbout || activeChar.about || '';
  const visibleAppearances = showAllAppearances ? appearancesList : appearancesList.slice(0, 8);

  return (
    <div className="min-h-screen bg-[#060608] text-white pb-28 font-sans" dir="rtl">
      {/* Sticky Top Header */}
      <header
        style={{ paddingTop: 'var(--cutout-header-top, var(--safe-top, 0px))' }}
        className="sticky top-0 z-30 bg-[#060608]/92 backdrop-blur-md border-b border-white/10"
      >
        <div className="max-w-4xl mx-auto px-3 sm:px-5 h-14 flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onBack}
              aria-label="رجوع"
              className="w-10 h-10 rounded-xl bg-[#1a1a24] hover:bg-purple-600/15 flex items-center justify-center text-white transition cursor-pointer shrink-0"
            >
              <ArrowRight size={18} />
            </button>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-black text-white truncate" dir="auto">
                {activeChar.name || 'ملف الشخصية'}
              </h1>
            </div>
          </div>

          {activeChar.imageUrl && (
            <button
              type="button"
              onClick={() => void handleDownloadPortrait(activeChar.imageUrl)}
              disabled={downloadingPortrait}
              className="h-9 px-3 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-black flex items-center gap-1.5 transition cursor-pointer shrink-0 disabled:opacity-60"
            >
              {downloadingPortrait ? (
                <Loader2 size={14} className="animate-spin" />
              ) : downloadStatus && !downloadStatus.includes('تعذر') ? (
                <Check size={14} />
              ) : (
                <Download size={14} />
              )}
              <span>تنزيل الصورة</span>
            </button>
          )}
        </div>
      </header>

      {downloadStatus && (
        <div className="max-w-4xl mx-auto px-4 pt-3">
          <div
            className={`px-3.5 py-2 rounded-xl text-xs font-bold ${
              downloadStatus.includes('تعذر')
                ? 'bg-rose-500/15 text-rose-400'
                : 'bg-emerald-500/15 text-emerald-400'
            }`}
          >
            {downloadStatus}
          </div>
        </div>
      )}

      <main className="max-w-4xl mx-auto px-4 sm:px-5 pt-5 space-y-6">
        {/* Hero Section */}
        <section className="flex flex-col sm:flex-row items-center sm:items-start gap-5 pb-5 border-b border-white/10">
          <button
            type="button"
            onClick={() => activeChar.imageUrl && setZoomPhoto(activeChar.imageUrl)}
            aria-label="تكبير صورة الشخصية"
            className="theme-keep-dark w-40 sm:w-44 aspect-[2/3] rounded-2xl overflow-hidden shrink-0 shadow-2xl bg-neutral-900 cursor-zoom-in relative group"
          >
            <img
              src={activeChar.imageUrl || FALLBACK_POSTER_DATA_URL}
              alt={activeChar.name || 'شخصية'}
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
              referrerPolicy="no-referrer"
              onError={(e) => {
                if (e.currentTarget.src !== FALLBACK_POSTER_DATA_URL) {
                  e.currentTarget.src = FALLBACK_POSTER_DATA_URL;
                }
              }}
            />
          </button>

          <div className="flex-1 min-w-0 space-y-3 text-center sm:text-right w-full">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 text-xs font-bold text-neutral-400">
                {trueGlobalRank ? (
                  <span className="inline-flex items-center gap-1 text-amber-400 font-black">
                    <Award size={13} />
                    الترتيب العالمي #{trueGlobalRank}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1">
                    <User size={13} />
                    ملف الشخصية
                  </span>
                )}
                {loadingDetails && (
                  <Loader2 size={13} className="animate-spin text-purple-400" />
                )}
              </div>

              <h2 className="text-xl sm:text-2xl font-black text-white leading-snug" dir="auto">
                {activeChar.name}
              </h2>
              {activeChar.nativeName && (
                <p className="text-xs sm:text-sm text-neutral-400 font-bold">
                  {activeChar.nativeName}
                </p>
              )}
            </div>

            {/* Unboxed Metadata Row */}
            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-x-4 gap-y-1.5 text-xs font-bold text-neutral-300 pt-1">
              {typeof activeChar.favorites === 'number' && activeChar.favorites > 0 && (
                <span className="text-rose-400 inline-flex items-center gap-1 font-black">
                  <Heart size={13} className="fill-rose-400" />
                  {activeChar.favorites.toLocaleString()} معجب
                </span>
              )}
              {localizedRole && <span className="text-purple-400">{localizedRole}</span>}
              {activeChar.age && <span>العمر: {activeChar.age}</span>}
              {localizedGender && <span>{localizedGender}</span>}
              {activeChar.bloodType && <span>فصيلة الدم: {activeChar.bloodType}</span>}
            </div>
          </div>
        </section>

        {/* Borderless Character Bio */}
        {displayedBio && (
          <section className="space-y-2 pb-5 border-b border-white/10">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm sm:text-base font-black text-white">نبذة عن الشخصية</h3>
              {translatingBio && (
                <span className="text-[11px] text-purple-400 font-bold inline-flex items-center gap-1">
                  <Loader2 size={12} className="animate-spin" />
                  جاري الترجمة للعربية...
                </span>
              )}
            </div>
            <p
              className="text-xs sm:text-sm text-neutral-200 leading-7 whitespace-pre-line max-w-[85ch]"
              dir="auto"
            >
              {displayedBio}
            </p>
          </section>
        )}

        {/* Character Gallery Pictures */}
        {galleryPictures.length > 0 && (
          <section className="space-y-3 pb-5 border-b border-white/10">
            <h3 className="text-sm sm:text-base font-black text-white flex items-center gap-2">
              <ImageIcon size={16} className="text-pink-400" />
              <span>الصور ({galleryPictures.length})</span>
            </h3>
            <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-2.5">
              {galleryPictures.map((pic, i) => (
                <button
                  key={`${pic}-${i}`}
                  type="button"
                  onClick={() => setZoomPhoto(pic)}
                  className="theme-keep-dark aspect-[2/3] rounded-xl overflow-hidden bg-neutral-900 cursor-zoom-in group relative"
                >
                  <img
                    src={pic}
                    alt={`${activeChar.name || 'شخصية'} ${i + 1}`}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                </button>
              ))}
            </div>
          </section>
        )}

        {/* Voice Actors */}
        {voiceActorsList.length > 0 && (
          <section className="space-y-3 pb-5 border-b border-white/10">
            <h3 className="text-sm sm:text-base font-black text-white flex items-center gap-2">
              <Mic size={16} className="text-cyan-400" />
              <span>مؤدو الصوت (Seiyuu)</span>
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-0">
              {voiceActorsList.slice(0, 8).map((va, idx) => (
                <div
                  key={`${va.id || va.name}-${idx}`}
                  className="flex items-center gap-3 py-2.5 border-b border-white/10"
                >
                  <img
                    src={va.imageUrl || FALLBACK_POSTER_DATA_URL}
                    alt={va.name || 'مؤدي صوت'}
                    className="w-12 h-12 rounded-xl object-cover shrink-0"
                    referrerPolicy="no-referrer"
                  />
                  <div className="min-w-0 text-right">
                    <p className="text-xs sm:text-sm font-black text-white truncate" dir="auto">
                      {va.name}
                    </p>
                    {va.nativeName && (
                      <p className="text-[11px] text-neutral-400 font-bold truncate">
                        {va.nativeName}
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Anime & Manga Appearances */}
        {appearancesList.length > 0 && (
          <section className="space-y-3 pb-5 border-b border-white/10">
            <h3 className="text-sm sm:text-base font-black text-white flex items-center gap-2">
              <Play size={16} className="text-purple-400" />
              <span>الأعمال التي ظهرت بها ({appearancesList.length})</span>
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-0">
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
                      if (isManga) onMangaClick?.(String(work.id));
                      else onAnimeClick?.(String(work.id));
                    }}
                    className={`w-full flex items-center justify-between gap-3 py-2.5 border-b border-white/10 transition text-right hover:bg-white/[0.03] ${
                      clickable ? 'cursor-pointer' : 'cursor-default opacity-80'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <img
                        src={work.posterUrl || FALLBACK_POSTER_DATA_URL}
                        alt={work.title || 'عمل'}
                        className="w-11 h-16 rounded-lg object-cover shrink-0"
                        referrerPolicy="no-referrer"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-[10px] font-black">
                          <span className={isManga ? 'text-cyan-400' : 'text-purple-400'}>
                            {formatAr}
                          </span>
                          {work.year && <span className="text-neutral-500">· {work.year}</span>}
                          {work.rating && work.rating > 0 ? (
                            <span className="text-amber-400 inline-flex items-center gap-0.5">
                              · <Star size={9} className="fill-amber-400" /> {work.rating}
                            </span>
                          ) : null}
                        </div>
                        <h4 className="text-xs sm:text-sm font-black text-white truncate mt-0.5" dir="auto">
                          {cleanAnimeTitle(work.title || '')}
                        </h4>
                      </div>
                    </div>
                    {clickable && (
                      <span
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-black flex items-center gap-1 shrink-0 ${
                          isManga ? 'text-cyan-400 hover:bg-cyan-500/10' : 'text-purple-400 hover:bg-purple-500/10'
                        }`}
                      >
                        {isManga ? <BookOpen size={12} /> : <Play size={12} className="fill-current" />}
                        <span>{isManga ? 'اقرأ' : 'شاهد'}</span>
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
            {appearancesList.length > 8 && (
              <button
                type="button"
                onClick={() => setShowAllAppearances((prev) => !prev)}
                className="w-full min-h-[40px] rounded-xl bg-white/[0.04] hover:bg-white/[0.08] text-xs font-black text-purple-400 flex items-center justify-center gap-1 transition cursor-pointer"
              >
                <ChevronDown
                  size={15}
                  className={`transition-transform ${showAllAppearances ? 'rotate-180' : ''}`}
                />
                <span>
                  {showAllAppearances
                    ? 'عرض أعمال أقل'
                    : `عرض جميع الأعمال (${appearancesList.length})`}
                </span>
              </button>
            )}
          </section>
        )}

        {/* Matching Store Items */}
        {storeMatches.length > 0 && (
          <section className="space-y-3">
            <h3 className="text-sm sm:text-base font-black text-white flex items-center gap-2">
              <ShoppingBag size={16} className="text-amber-400" />
              <span>عناصرها المتوفرة في المتجر ({storeMatches.length})</span>
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-0">
              {storeMatches.map((item) => {
                const rarityMeta = RARITY_META[item.rarity || 'common'];
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onOpenStoreItem?.(item.name, item.type)}
                    className="flex items-center gap-3 py-2.5 border-b border-white/10 hover:bg-white/[0.03] text-right transition cursor-pointer group"
                  >
                    <div className="w-12 h-12 rounded-xl overflow-hidden bg-neutral-900 shrink-0 flex items-center justify-center">
                      {item.img ? (
                        <img
                          src={item.img}
                          alt={item.name}
                          className="w-full h-full object-cover"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <Sparkles size={16} className="text-amber-400" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs sm:text-sm font-black text-white truncate group-hover:text-amber-400 transition">
                        {item.name}
                      </p>
                      <div className="flex items-center gap-1.5 mt-0.5 text-[11px] font-bold">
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
          </section>
        )}
      </main>

      <ImageLightboxModal
        src={zoomPhoto}
        alt={activeChar.name || 'صورة الشخصية'}
        caption={activeChar.name}
        downloadable
        downloadFileName={activeChar.name || 'character'}
        onClose={() => setZoomPhoto(null)}
      />
    </div>
  );
}

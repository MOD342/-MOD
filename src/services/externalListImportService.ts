import { listService, type MainListStatus } from './listService';
import { mangaListService } from './mangaListService';

export interface ExternalImportResult {
  source: 'anilist' | 'mal_xml';
  username?: string;
  animeImported: number;
  mangaImported: number;
  skipped: number;
  totalFound: number;
}

export interface ExternalImportProgress {
  phase: 'fetching' | 'importing';
  done: number;
  total: number;
  label: string;
}

function mapAniListStatus(raw?: string | null): MainListStatus {
  const s = String(raw || '').toUpperCase();
  if (s === 'CURRENT' || s === 'REPEATING') return 'watching';
  if (s === 'COMPLETED') return 'completed';
  if (s === 'PLANNING') return 'plan_to_watch';
  if (s === 'PAUSED') return 'on_hold';
  if (s === 'DROPPED') return 'dropped';
  return 'plan_to_watch';
}

function mapMalStatus(raw?: string | null): MainListStatus {
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'watching' || s === 'reading') return 'watching';
  if (s === 'completed') return 'completed';
  if (s === 'on-hold' || s === 'on hold') return 'on_hold';
  if (s === 'dropped') return 'dropped';
  if (s === 'plan to watch' || s === 'plan to read') return 'plan_to_watch';
  return 'plan_to_watch';
}

function normalizeScore10(rawScore: number, scoreFormat?: string): number | undefined {
  const val = Number(rawScore || 0);
  if (!Number.isFinite(val) || val <= 0) return undefined;
  const fmt = String(scoreFormat || '').toUpperCase();
  let scaled = val;
  if (fmt === 'POINT_100' || val > 10) scaled = val / 10;
  else if (fmt === 'POINT_5') scaled = val * 2;
  else if (fmt === 'POINT_3') scaled = val === 1 ? 3 : val === 2 ? 6 : 9;
  const rounded = Math.round(scaled);
  return Math.min(10, Math.max(1, rounded));
}

interface ParsedEntry {
  kind: 'anime' | 'manga';
  id: string;
  title: string;
  posterUrl: string;
  releaseYear: string;
  status: MainListStatus;
  score?: number;
  progress: number;
  totalCount: number;
  watchedEpisodes?: number[];
  readChapters?: number[];
  mediaFormat?: string;
}

async function fetchAniListCollection(
  username: string,
  mediaType: 'ANIME' | 'MANGA',
): Promise<{ entries: ParsedEntry[]; foundUser: boolean }> {
  const query = `
    query ($userName: String, $type: MediaType) {
      MediaListCollection(userName: $userName, type: $type) {
        user {
          mediaListOptions {
            scoreFormat
          }
        }
        lists {
          entries {
            status
            score
            progress
            media {
              id
              idMal
              format
              episodes
              chapters
              seasonYear
              startDate { year }
              title { romaji english native }
              coverImage { large medium }
            }
          }
        }
      }
    }
  `;

  const res = await fetch('https://graphql.anilist.co', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      query,
      variables: { userName: username.trim(), type: mediaType },
    }),
  });

  if (res.status === 404) {
    return { entries: [], foundUser: false };
  }
  if (!res.ok) {
    throw new Error(`تعذر الاتصال بـ AniList (HTTP ${res.status}).`);
  }

  const json: any = await res.json();
  if (Array.isArray(json?.errors) && json.errors.length > 0) {
    const firstMsg = String(json.errors[0]?.message || '');
    if (firstMsg.toLowerCase().includes('not found') || firstMsg.toLowerCase().includes('private')) {
      throw new Error(
        firstMsg.toLowerCase().includes('private')
          ? 'هذا الحساب خاص (Private) على AniList. غيّر خصوصيته إلى عام ثم أعد المحاولة.'
          : 'لم يتم العثور على اسم المستخدم هذا في AniList.',
      );
    }
    throw new Error(firstMsg || 'حدث خطأ أثناء قراءة بيانات AniList.');
  }

  const collection = json?.data?.MediaListCollection;
  if (!collection) return { entries: [], foundUser: false };
  const scoreFormat = collection?.user?.mediaListOptions?.scoreFormat;
  const lists = Array.isArray(collection?.lists) ? collection.lists : [];

  const dedup = new Map<string, ParsedEntry>();
  for (const list of lists) {
    const items = Array.isArray(list?.entries) ? list.entries : [];
    for (const item of items) {
      const media = item?.media;
      if (!media) continue;
      const malId = Number(media.idMal || 0);
      const alId = Number(media.id || 0);
      const id = malId > 0 ? String(malId) : alId > 0 ? `al-${alId}` : '';
      if (!id) continue;
      const title = String(
        media?.title?.romaji || media?.title?.english || media?.title?.native || `عمل #${id}`,
      )
        .trim()
        .slice(0, 220);
      const year = String(media?.seasonYear || media?.startDate?.year || '').slice(0, 8);
      const status = mapAniListStatus(item?.status);
      const totalCount =
        mediaType === 'ANIME'
          ? Math.max(0, Number(media?.episodes || 0))
          : Math.max(0, Number(media?.chapters || 0));
      const rawProgress = Math.max(0, Math.floor(Number(item?.progress || 0)));
      const progress = status === 'completed' && totalCount > 0 ? Math.max(rawProgress, totalCount) : rawProgress;
      const score = normalizeScore10(Number(item?.score || 0), scoreFormat);
      const posterUrl = String(media?.coverImage?.large || media?.coverImage?.medium || '').slice(0, 1000);

      const cap = Math.min(progress, 2000);
      const rangeNums = cap > 0 ? Array.from({ length: cap }, (_, i) => i + 1) : undefined;

      dedup.set(id, {
        kind: mediaType === 'ANIME' ? 'anime' : 'manga',
        id,
        title,
        posterUrl,
        releaseYear: year,
        status,
        score,
        progress,
        totalCount,
        ...(mediaType === 'ANIME' ? { watchedEpisodes: rangeNums } : { readChapters: rangeNums }),
        mediaFormat: String(media?.format || (mediaType === 'ANIME' ? 'TV' : 'MANGA')).toLowerCase(),
      });
    }
  }

  return { entries: Array.from(dedup.values()), foundUser: true };
}

async function saveParsedEntries(
  userId: string,
  entries: ParsedEntry[],
  onProgress?: (p: ExternalImportProgress) => void,
): Promise<{ animeImported: number; mangaImported: number; skipped: number }> {
  let animeImported = 0;
  let mangaImported = 0;
  let skipped = 0;
  const total = entries.length;

  for (let i = 0; i < total; i++) {
    const e = entries[i];
    try {
      if (e.kind === 'anime') {
        await listService.saveAnimeEntry(userId, e.id, {
          title: e.title,
          posterUrl: e.posterUrl,
          releaseYear: e.releaseYear,
          status: e.status,
          customLists: {},
          ...(typeof e.score === 'number' ? { score: e.score } : {}),
          ...(e.totalCount > 0 ? { episodesCount: e.totalCount } : {}),
          ...(e.progress > 0 ? { progress: e.progress } : {}),
          ...(e.watchedEpisodes ? { watchedEpisodes: e.watchedEpisodes } : {}),
        });
        animeImported += 1;
      } else {
        await mangaListService.saveMangaEntry(userId, e.id, {
          title: e.title,
          posterUrl: e.posterUrl,
          mediaFormat: e.mediaFormat || 'manga',
          countryOfOrigin: 'JP',
          releaseYear: e.releaseYear,
          status: e.status,
          customLists: {},
          ...(typeof e.score === 'number' ? { score: e.score } : {}),
          ...(e.totalCount > 0 ? { chaptersCount: e.totalCount } : {}),
          ...(e.progress > 0 ? { progress: e.progress } : {}),
          ...(e.readChapters ? { readChapters: e.readChapters } : {}),
        });
        mangaImported += 1;
      }
    } catch {
      skipped += 1;
    }

    if ((i + 1) % 5 === 0 || i + 1 === total) {
      onProgress?.({
        phase: 'importing',
        done: i + 1,
        total,
        label: `جاري حفظ الأعمال (${i + 1} / ${total})...`,
      });
    }
  }

  return { animeImported, mangaImported, skipped };
}

export async function importFromAniListUsername(
  rawUsername: string,
  userId?: string | null,
  options?: { includeAnime?: boolean; includeManga?: boolean },
  onProgress?: (p: ExternalImportProgress) => void,
): Promise<ExternalImportResult> {
  const username = rawUsername.trim().replace(/^@/, '');
  if (!username || username.length < 2 || username.length > 50) {
    throw new Error('يرجى إدخال اسم مستخدم AniList صحيح.');
  }

  const includeAnime = options?.includeAnime !== false;
  const includeManga = options?.includeManga !== false;
  if (!includeAnime && !includeManga) {
    throw new Error('اختر الأنمي أو المانجا للاستيراد.');
  }

  onProgress?.({ phase: 'fetching', done: 0, total: 1, label: 'جاري قراءة قائمتك من AniList...' });

  const combined: ParsedEntry[] = [];
  if (includeAnime) {
    const res = await fetchAniListCollection(username, 'ANIME');
    combined.push(...res.entries);
  }
  if (includeManga) {
    const res = await fetchAniListCollection(username, 'MANGA');
    combined.push(...res.entries);
  }

  if (combined.length === 0) {
    throw new Error('لم يُعثر على أعمال عامة في حساب AniList هذا.');
  }

  const uid = userId?.trim() || 'guest';
  const saved = await saveParsedEntries(uid, combined.slice(0, 1500), onProgress);

  return {
    source: 'anilist',
    username,
    totalFound: combined.length,
    ...saved,
  };
}

function getXmlTagText(parent: Element, tagName: string): string {
  const el = parent.getElementsByTagName(tagName)[0];
  return (el?.textContent || '').trim();
}

export async function importFromMalXml(
  xmlText: string,
  userId?: string | null,
  onProgress?: (p: ExternalImportProgress) => void,
): Promise<ExternalImportResult> {
  if (!xmlText || xmlText.length > 20 * 1024 * 1024) {
    throw new Error('حجم ملف XML غير صالح أو كبير جداً.');
  }
  if (typeof DOMParser === 'undefined') {
    throw new Error('المتصفح الحالي لا يدعم قراءة ملفات XML.');
  }

  const doc = new DOMParser().parseFromString(xmlText, 'text/xml');
  if (doc.getElementsByTagName('parsererror').length > 0) {
    throw new Error('ملف MyAnimeList XML غير صالح أو تالف.');
  }

  const entries: ParsedEntry[] = [];

  const animeNodes = Array.from(doc.getElementsByTagName('anime'));
  for (const node of animeNodes) {
    const malId = getXmlTagText(node, 'series_animedb_id');
    if (!/^\d+$/.test(malId)) continue;
    const title = getXmlTagText(node, 'series_title') || `أنمي #${malId}`;
    const totalCount = Math.max(0, parseInt(getXmlTagText(node, 'series_episodes') || '0', 10) || 0);
    const rawProgress = Math.max(0, parseInt(getXmlTagText(node, 'my_watched_episodes') || '0', 10) || 0);
    const status = mapMalStatus(getXmlTagText(node, 'my_status'));
    const progress = status === 'completed' && totalCount > 0 ? Math.max(rawProgress, totalCount) : rawProgress;
    const scoreRaw = parseInt(getXmlTagText(node, 'my_score') || '0', 10) || 0;
    const cap = Math.min(progress, 2000);
    entries.push({
      kind: 'anime',
      id: malId,
      title: title.slice(0, 220),
      posterUrl: '',
      releaseYear: '',
      status,
      score: scoreRaw >= 1 && scoreRaw <= 10 ? scoreRaw : undefined,
      progress,
      totalCount,
      watchedEpisodes: cap > 0 ? Array.from({ length: cap }, (_, i) => i + 1) : undefined,
    });
  }

  const mangaNodes = Array.from(doc.getElementsByTagName('manga'));
  for (const node of mangaNodes) {
    const malId = getXmlTagText(node, 'manga_mangadb_id');
    if (!/^\d+$/.test(malId)) continue;
    const title = getXmlTagText(node, 'manga_title') || `مانجا #${malId}`;
    const totalCount = Math.max(0, parseInt(getXmlTagText(node, 'manga_chapters') || '0', 10) || 0);
    const rawProgress = Math.max(0, parseInt(getXmlTagText(node, 'my_read_chapters') || '0', 10) || 0);
    const status = mapMalStatus(getXmlTagText(node, 'my_status'));
    const progress = status === 'completed' && totalCount > 0 ? Math.max(rawProgress, totalCount) : rawProgress;
    const scoreRaw = parseInt(getXmlTagText(node, 'my_score') || '0', 10) || 0;
    const cap = Math.min(progress, 2000);
    entries.push({
      kind: 'manga',
      id: malId,
      title: title.slice(0, 220),
      posterUrl: '',
      releaseYear: '',
      status,
      score: scoreRaw >= 1 && scoreRaw <= 10 ? scoreRaw : undefined,
      progress,
      totalCount,
      readChapters: cap > 0 ? Array.from({ length: cap }, (_, i) => i + 1) : undefined,
    });
  }

  if (entries.length === 0) {
    throw new Error('لم يتم العثور على أنمي أو مانجا داخل ملف MyAnimeList XML.');
  }

  const uid = userId?.trim() || 'guest';
  const saved = await saveParsedEntries(uid, entries.slice(0, 1500), onProgress);

  return {
    source: 'mal_xml',
    totalFound: entries.length,
    ...saved,
  };
}

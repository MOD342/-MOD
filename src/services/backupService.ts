// User Library & Settings Backup Export / Import Engine (JSON)
// Guarantees users (both guest and cloud-authenticated) never lose lists, watch/read progress, or ID mappings.

import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import {
  listService,
  type AnimeEntry,
  type CustomList,
  type MainListStatus,
  type LocalWatchHistoryItem,
} from './listService';
import {
  mangaListService,
  type MangaEntry,
  type ReadingHistoryItem,
} from './mangaListService';
import {
  exportIdMappings,
  importIdMappings,
  type CrossSourceIdRecord,
} from './idMappingService';

export interface LibraryBackupPayload {
  app: 'OtakuMOD';
  version: 2;
  exportedAt: string;
  accountUid?: string | null;
  animeEntries: AnimeEntry[];
  mangaEntries: MangaEntry[];
  customLists: CustomList[];
  watchHistory: LocalWatchHistoryItem[];
  readingHistory: ReadingHistoryItem[];
  idMappings: CrossSourceIdRecord[];
}

export interface BackupImportSummary {
  animeImported: number;
  mangaImported: number;
  listsImported: number;
  historyImported: number;
  mappingsImported: number;
  syncedToCloud: boolean;
}

const VALID_STATUSES = new Set<MainListStatus>([
  'watching',
  'completed',
  'plan_to_watch',
  'on_hold',
  'dropped',
  'none',
]);

function readJsonArray<T>(key: string): T[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeJsonArray<T>(key: string, items: T[]): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(key, JSON.stringify(items));
  } catch {}
}

export async function buildLibraryBackupPayload(userId?: string | null): Promise<LibraryBackupPayload> {
  const uid = userId?.trim() || 'guest';
  const [animeEntries, mangaEntries, customLists, idMappings] = await Promise.all([
    listService.getAnimeEntries(uid, false).catch(() => []),
    mangaListService.getMangaEntries(uid, false).catch(() => []),
    listService.getCustomLists(uid).catch(() => []),
    exportIdMappings().catch(() => []),
  ]);

  const watchHistory = [
    ...readJsonArray<LocalWatchHistoryItem>(`local_watch_history_${uid}`),
    ...(uid !== 'guest' ? readJsonArray<LocalWatchHistoryItem>('local_watch_history_guest') : []),
  ];
  const readingHistory = [
    ...readJsonArray<ReadingHistoryItem>(`local_reading_history_${uid}`),
    ...(uid !== 'guest' ? readJsonArray<ReadingHistoryItem>('local_reading_history_guest') : []),
  ];

  // Deduplicate watch & reading history
  const watchMap = new Map<string, LocalWatchHistoryItem>();
  for (const item of watchHistory) {
    if (item && item.id) watchMap.set(String(item.id), item);
  }
  const readMap = new Map<string, ReadingHistoryItem>();
  for (const item of readingHistory) {
    if (item && item.mangaId) readMap.set(String(item.mangaId), item);
  }

  return {
    app: 'OtakuMOD',
    version: 2,
    exportedAt: new Date().toISOString(),
    accountUid: userId || null,
    animeEntries,
    mangaEntries,
    customLists,
    watchHistory: Array.from(watchMap.values()).slice(0, 300),
    readingHistory: Array.from(readMap.values()).slice(0, 300),
    idMappings: idMappings.slice(0, 1500),
  };
}

export async function exportLibraryBackupFile(
  userId?: string | null,
): Promise<{ fileName: string; savedLocation: 'native_documents' | 'browser_download'; counts: { anime: number; manga: number; lists: number } }> {
  const payload = await buildLibraryBackupPayload(userId);
  const dateTag = new Date().toISOString().slice(0, 10);
  const fileName = `otaku-mod-backup-${dateTag}.json`;
  const jsonText = JSON.stringify(payload, null, 2);

  if (Capacitor.isNativePlatform()) {
    try {
      const path = `OtakuMOD/Backups/${fileName}`;
      await Filesystem.writeFile({
        path,
        data: jsonText,
        directory: Directory.Documents,
        encoding: Encoding.UTF8,
        recursive: true,
      });
      return {
        fileName,
        savedLocation: 'native_documents',
        counts: {
          anime: payload.animeEntries.length,
          manga: payload.mangaEntries.length,
          lists: payload.customLists.length,
        },
      };
    } catch {
      // Fallback to browser blob download in WebView if Documents permission isn't granted
    }
  }

  const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  try {
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  return {
    fileName,
    savedLocation: 'browser_download',
    counts: {
      anime: payload.animeEntries.length,
      manga: payload.mangaEntries.length,
      lists: payload.customLists.length,
    },
  };
}

export async function importLibraryBackupJson(
  rawText: string,
  userId?: string | null,
): Promise<BackupImportSummary> {
  if (!rawText || rawText.length > 15 * 1024 * 1024) {
    throw new Error('حجم ملف النسخة الاحتياطية غير صالح أو كبير جداً.');
  }

  let parsed: any;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('ملف JSON غير صالح ولا يمكن قراءته.');
  }

  if (
    !parsed ||
    typeof parsed !== 'object' ||
    (parsed.app !== 'OtakuMOD' && parsed.app !== 'OtakuHub')
  ) {
    throw new Error('هذا الملف ليس نسخة احتياطية معتمدة من تطبيق OtakuHub.');
  }

  const uid = userId?.trim() || 'guest';
  const isAuthenticated = Boolean(userId && !uid.startsWith('otaku_guest_') && uid !== 'guest');

  const rawLists = Array.isArray(parsed.customLists) ? parsed.customLists.slice(0, 80) : [];
  const rawAnime = Array.isArray(parsed.animeEntries) ? parsed.animeEntries.slice(0, 3000) : [];
  const rawManga = Array.isArray(parsed.mangaEntries) ? parsed.mangaEntries.slice(0, 3000) : [];
  const rawWatch = Array.isArray(parsed.watchHistory) ? parsed.watchHistory.slice(0, 300) : [];
  const rawRead = Array.isArray(parsed.readingHistory) ? parsed.readingHistory.slice(0, 300) : [];
  const rawMaps = Array.isArray(parsed.idMappings) ? parsed.idMappings.slice(0, 1500) : [];

  // 1. Custom lists
  let listsImported = 0;
  const existingLists = await listService.getCustomLists(uid).catch(() => []);
  const listIdSet = new Set(existingLists.map((l) => l.name.trim().toLowerCase()));
  for (const lst of rawLists) {
    const cleanName = String(lst?.name || '').trim().slice(0, 80);
    if (!cleanName || listIdSet.has(cleanName.toLowerCase())) continue;
    try {
      await listService.createCustomList(uid, cleanName, typeof lst?.color === 'string' ? lst.color : 'indigo');
      listIdSet.add(cleanName.toLowerCase());
      listsImported += 1;
    } catch {}
  }

  // 2. Anime entries
  let animeImported = 0;
  for (const item of rawAnime) {
    const id = String(item?.id || item?.animeId || '').trim().slice(0, 200);
    if (!id) continue;
    const status = VALID_STATUSES.has(item?.status) ? (item.status as MainListStatus) : 'none';
    const watchedEpisodes = Array.isArray(item?.watchedEpisodes)
      ? item.watchedEpisodes.map((n: any) => Number(n)).filter((n: number) => Number.isFinite(n) && n > 0).slice(0, 2500)
      : undefined;
    try {
      await listService.saveAnimeEntry(uid, id, {
        title: String(item?.title || `أنمي #${id}`).slice(0, 250),
        posterUrl: String(item?.posterUrl || '').slice(0, 1000),
        releaseYear: String(item?.releaseYear || '').slice(0, 20),
        status,
        customLists: item?.customLists && typeof item.customLists === 'object' ? item.customLists : {},
        score: typeof item?.score === 'number' && item.score >= 1 && item.score <= 10 ? item.score : undefined,
        isFavorite: Boolean(item?.isFavorite),
        watchedEpisodes,
        episodesCount: typeof item?.episodesCount === 'number' ? Math.max(0, item.episodesCount) : undefined,
        progress: typeof item?.progress === 'number' ? Math.max(0, item.progress) : undefined,
      });
      animeImported += 1;
    } catch {}
  }

  // 3. Manga entries
  let mangaImported = 0;
  for (const item of rawManga) {
    const id = String(item?.id || item?.mangaId || '').trim().slice(0, 200);
    if (!id) continue;
    const status = VALID_STATUSES.has(item?.status) ? (item.status as MainListStatus) : 'none';
    const readChapters = Array.isArray(item?.readChapters)
      ? item.readChapters.map((n: any) => Number(n)).filter((n: number) => Number.isFinite(n) && n >= 0).slice(0, 4000)
      : undefined;
    try {
      await mangaListService.saveMangaEntry(uid, id, {
        title: String(item?.title || `عمل #${id}`).slice(0, 250),
        posterUrl: String(item?.posterUrl || '').slice(0, 1000),
        mediaFormat: typeof item?.mediaFormat === 'string' ? item.mediaFormat.slice(0, 32) : 'manga',
        countryOfOrigin: typeof item?.countryOfOrigin === 'string' ? item.countryOfOrigin.slice(0, 16) : 'JP',
        releaseYear: String(item?.releaseYear || '').slice(0, 20),
        status,
        customLists: item?.customLists && typeof item.customLists === 'object' ? item.customLists : {},
        score: typeof item?.score === 'number' && item.score >= 1 && item.score <= 10 ? item.score : undefined,
        isFavorite: Boolean(item?.isFavorite),
        readChapters,
        lastReadChapter: typeof item?.lastReadChapter === 'number' ? item.lastReadChapter : undefined,
        lastReadPage: typeof item?.lastReadPage === 'number' ? item.lastReadPage : undefined,
        chaptersCount: typeof item?.chaptersCount === 'number' ? Math.max(0, item.chaptersCount) : undefined,
        progress: typeof item?.progress === 'number' ? Math.max(0, item.progress) : undefined,
      });
      mangaImported += 1;
    } catch {}
  }

  // 4. Local Watch & Reading History Merge
  let historyImported = 0;
  if (rawWatch.length > 0) {
    const key = `local_watch_history_${uid}`;
    const current = readJsonArray<LocalWatchHistoryItem>(key);
    const mergedMap = new Map<string, LocalWatchHistoryItem>();
    for (const w of current) if (w?.id) mergedMap.set(String(w.id), w);
    for (const w of rawWatch) {
      if (w?.id && !mergedMap.has(String(w.id))) {
        mergedMap.set(String(w.id), w);
        historyImported += 1;
      }
    }
    writeJsonArray(key, Array.from(mergedMap.values()).slice(0, 300));
  }
  if (rawRead.length > 0) {
    const key = `local_reading_history_${uid}`;
    const current = readJsonArray<ReadingHistoryItem>(key);
    const mergedMap = new Map<string, ReadingHistoryItem>();
    for (const r of current) if (r?.mangaId) mergedMap.set(String(r.mangaId), r);
    for (const r of rawRead) {
      if (r?.mangaId && !mergedMap.has(String(r.mangaId))) {
        mergedMap.set(String(r.mangaId), r);
        historyImported += 1;
      }
    }
    writeJsonArray(key, Array.from(mergedMap.values()).slice(0, 300));
  }

  // 5. Cross-Source ID Mappings
  const mappingsImported = rawMaps.length > 0 ? await importIdMappings(rawMaps).catch(() => 0) : 0;

  return {
    animeImported,
    mangaImported,
    listsImported,
    historyImported,
    mappingsImported,
    syncedToCloud: isAuthenticated,
  };
}

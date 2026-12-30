import React, { useRef, useState } from 'react';
import { X, Loader2, CheckCircle2, AlertCircle, Upload, RefreshCw } from 'lucide-react';
import {
  importFromAniListUsername,
  importFromMalXml,
  type ExternalImportProgress,
  type ExternalImportResult,
} from '../services/externalListImportService';

interface ExternalListImportModalProps {
  open: boolean;
  userId?: string | null;
  onClose: () => void;
  onImported: () => void;
}

export default function ExternalListImportModal({
  open,
  userId,
  onClose,
  onImported,
}: ExternalListImportModalProps) {
  const [tab, setTab] = useState<'anilist' | 'mal'>('anilist');
  const [username, setUsername] = useState('');
  const [includeAnime, setIncludeAnime] = useState(true);
  const [includeManga, setIncludeManga] = useState(true);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<ExternalImportProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ExternalImportResult | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  const handleAniListImport = async () => {
    if (busy) return;
    setError(null);
    setResult(null);
    setBusy(true);
    try {
      const res = await importFromAniListUsername(
        username,
        userId,
        { includeAnime, includeManga },
        setProgress,
      );
      setResult(res);
      onImported();
    } catch (err: any) {
      setError(err?.message || 'تعذر الاستيراد من AniList.');
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  const handleMalXmlFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || busy) return;
    setError(null);
    setResult(null);
    setBusy(true);
    try {
      const text = await file.text();
      const res = await importFromMalXml(text, userId, setProgress);
      setResult(res);
      onImported();
    } catch (err: any) {
      setError(err?.message || 'تعذر قراءة ملف MyAnimeList XML.');
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  const pct =
    progress && progress.total > 0 ? Math.min(100, Math.round((progress.done / progress.total) * 100)) : 0;

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={() => !busy && onClose()}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-neutral-800 bg-neutral-950 p-5 text-white shadow-2xl space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-black text-white">استيراد قوائمك الخارجية</h3>
            <p className="text-[11px] text-neutral-400">
              انقل أعمالك وتقدمك وتقييماتك من AniList أو MyAnimeList بضغطة واحدة
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="rounded-xl bg-neutral-900 p-2 text-neutral-400 hover:text-white disabled:opacity-50 cursor-pointer"
            aria-label="إغلاق"
          >
            <X size={16} />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2 rounded-xl bg-neutral-900 p-1">
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setTab('anilist');
              setError(null);
              setResult(null);
            }}
            className={`rounded-lg py-2 text-xs font-black transition cursor-pointer ${
              tab === 'anilist' ? 'bg-sky-600 text-white' : 'text-neutral-400 hover:text-white'
            }`}
          >
            AniList (باسم المستخدم)
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setTab('mal');
              setError(null);
              setResult(null);
            }}
            className={`rounded-lg py-2 text-xs font-black transition cursor-pointer ${
              tab === 'mal' ? 'bg-indigo-600 text-white' : 'text-neutral-400 hover:text-white'
            }`}
          >
            MyAnimeList (ملف XML)
          </button>
        </div>

        {tab === 'anilist' ? (
          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-bold text-neutral-300">
                اسم المستخدم في AniList (يجب أن يكون الحساب عاماً)
              </label>
              <input
                type="text"
                dir="ltr"
                value={username}
                disabled={busy}
                onChange={(e) => setUsername(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void handleAniListImport();
                }}
                placeholder="example_user"
                className="w-full rounded-xl border border-neutral-800 bg-neutral-900 px-3.5 py-2.5 text-sm font-bold text-white placeholder-neutral-500 focus:border-sky-500 focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-4 text-xs font-bold text-neutral-300">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeAnime}
                  disabled={busy}
                  onChange={(e) => setIncludeAnime(e.target.checked)}
                  className="accent-sky-500"
                />
                <span>استيراد الأنمي</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeManga}
                  disabled={busy}
                  onChange={(e) => setIncludeManga(e.target.checked)}
                  className="accent-amber-500"
                />
                <span>استيراد المانجا</span>
              </label>
            </div>

            <button
              type="button"
              disabled={busy || !username.trim()}
              onClick={handleAniListImport}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-50 py-2.5 text-xs font-black text-white transition cursor-pointer"
            >
              {busy ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />}
              <span>{busy ? 'جاري المزامنة...' : 'بدء الاستيراد من AniList'}</span>
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="rounded-xl bg-neutral-900/80 p-3 text-[11px] leading-relaxed text-neutral-300">
              من حسابك في MyAnimeList افتح{' '}
              <span dir="ltr" className="font-bold text-indigo-300">
                Export (Anime / Manga List)
              </span>{' '}
              ثم نزّل ملف <span dir="ltr">.xml</span> وارفعه هنا (يدعم فك الضغط إذا كان بصيغة .xml).
            </p>
            <input
              ref={fileRef}
              type="file"
              accept=".xml,text/xml,application/xml"
              onChange={handleMalXmlFile}
              className="hidden"
            />
            <button
              type="button"
              disabled={busy}
              onClick={() => fileRef.current?.click()}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 py-3 text-xs font-black text-white transition cursor-pointer"
            >
              {busy ? <Loader2 size={15} className="animate-spin" /> : <Upload size={15} />}
              <span>{busy ? 'جاري قراءة الملف...' : 'اختيار ملف MyAnimeList (.xml)'}</span>
            </button>
          </div>
        )}

        {progress && (
          <div className="space-y-1.5 rounded-xl bg-neutral-900 p-3">
            <div className="flex items-center justify-between text-[11px] font-bold text-neutral-300">
              <span>{progress.label}</span>
              <span dir="ltr">{pct}%</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-neutral-800">
              <div
                className="h-full rounded-full bg-sky-500 transition-all duration-150"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        )}

        {error && (
          <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs font-bold text-rose-300">
            <AlertCircle size={16} className="shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {result && (
          <div className="flex items-start gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs font-bold text-emerald-300">
            <CheckCircle2 size={16} className="mt-0.5 shrink-0" />
            <div className="space-y-0.5">
              <p>اكتمل الاستيراد بنجاح!</p>
              <p className="text-[11px] text-emerald-200/90">
                تم حفظ {result.animeImported} أنمي و{result.mangaImported} مانجا
                {result.skipped > 0 ? ` (تم تخطي ${result.skipped})` : ''}.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

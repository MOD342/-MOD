import React, { useCallback, useEffect, useState } from 'react';
import {
  ShieldCheck,
  Quote,
  Sparkles,
  RefreshCw,
  Trash2,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  Database,
  CalendarClock,
} from 'lucide-react';
import { auth, db } from '../../firebase';
import { doc, setDoc, serverTimestamp } from 'firebase/firestore';
import {
  DYNAMIC_QUOTES_FIRESTORE_COLLECTION,
  DYNAMIC_QUOTES_FIRESTORE_DOC,
  type DynamicQuotesBank,
} from '../../utils/quotesBankHelper';
import { writeCachedDynamicQuotes } from '../../utils/dailyQuoteNotifier';
import type { AntiCheatBankIndexItem } from '../../utils/antiCheatEngine';

interface QuotesStatus {
  baseCount: number;
  dynamicCount: number;
  totalCount: number;
  version: number;
  lastGeneratedAt: number;
  nextGenerationAt: number;
  totalAddedLastRun: number;
  kvConfigured: boolean;
  aiConfigured: boolean;
}

export const AdminBanksControlCard: React.FC = () => {
  const [quotesStatus, setQuotesStatus] = useState<QuotesStatus | null>(null);
  const [banks, setBanks] = useState<AntiCheatBankIndexItem[]>([]);
  const [totalBanks, setTotalBanks] = useState(0);
  const [kvConfigured, setKvConfigured] = useState(false);
  const [loading, setLoading] = useState(true);
  const [generatingQuotes, setGeneratingQuotes] = useState(false);
  const [deletingKey, setDeletingKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const getAuthHeaders = useCallback(async () => {
    const token = await auth.currentUser?.getIdToken().catch(() => null);
    return {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const headers = await getAuthHeaders();
      const [qRes, bRes] = await Promise.all([
        fetch('/api/admin/quotes/status', { headers }).catch(() => null),
        fetch('/api/admin/anti-cheat/banks', { headers }).catch(() => null),
      ]);
      if (qRes && qRes.ok) {
        const qJson = await qRes.json();
        if (qJson?.success) setQuotesStatus(qJson);
      }
      if (bRes && bRes.ok) {
        const bJson = await bRes.json();
        if (bJson?.success) {
          setBanks(Array.isArray(bJson.banks) ? bJson.banks : []);
          setTotalBanks(Number(bJson.totalBanks || 0));
          setKvConfigured(Boolean(bJson.kvConfigured));
        }
      }
    } catch {
      setFeedback({ type: 'err', text: 'تعذّر تحميل إحصاءات البنوك السحابية حالياً.' });
    } finally {
      setLoading(false);
    }
  }, [getAuthHeaders]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleGenerateQuotesNow = async () => {
    setFeedback(null);
    setGeneratingQuotes(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/admin/quotes/generate', {
        method: 'POST',
        headers,
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        setFeedback({
          type: 'err',
          text: json?.message || 'فشل توليد دفعة الاقتباسات الجديدة.',
        });
        return;
      }

      const bank = json.bank as DynamicQuotesBank | undefined;
      if (bank && Array.isArray(bank.quotes)) {
        writeCachedDynamicQuotes(bank.quotes, {
          version: bank.version,
          lastGeneratedAt: bank.lastGeneratedAt,
          nextGenerationAt: bank.nextGenerationAt,
          totalAddedLastRun: bank.totalAddedLastRun,
        });
        // Mirror the single compact bundle doc to Firestore for cross-device / APK fallback
        try {
          await setDoc(doc(db, DYNAMIC_QUOTES_FIRESTORE_COLLECTION, DYNAMIC_QUOTES_FIRESTORE_DOC), {
            bundleId: DYNAMIC_QUOTES_FIRESTORE_DOC,
            version: Number(bank.version || 1),
            lastGeneratedAt: Number(bank.lastGeneratedAt || Date.now()),
            nextGenerationAt: Number(bank.nextGenerationAt || 0),
            totalAddedLastRun: Number(bank.totalAddedLastRun || 0),
            quotes: bank.quotes,
            quotesCount: bank.quotes.length,
            updatedAt: serverTimestamp(),
            updatedBy: auth.currentUser?.uid || 'admin',
          });
        } catch {}
      }

      setFeedback({
        type: 'ok',
        text: json.message || `تم توليد وإضافة ${json.addedCount || 0} اقتباساً جديداً بنجاح!`,
      });
      await loadAll();
    } catch {
      setFeedback({ type: 'err', text: 'حدث خطأ أثناء الاتصال بخادم التوليد.' });
    } finally {
      setGeneratingQuotes(false);
    }
  };

  const handleResetBank = async (bankKey: string) => {
    setFeedback(null);
    setDeletingKey(bankKey);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/admin/anti-cheat/reset', {
        method: 'POST',
        headers,
        body: JSON.stringify({ bankKey }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        setFeedback({ type: 'err', text: json?.message || 'تعذّر حذف بنك الأسئلة.' });
        return;
      }
      setBanks((prev) => prev.filter((b) => b.bankKey !== bankKey));
      setTotalBanks((c) => Math.max(0, c - 1));
      setFeedback({ type: 'ok', text: json.message || 'تم حذف البنك وسيُعاد توليده تلقائياً.' });
    } catch {
      setFeedback({ type: 'err', text: 'خطأ في الاتصال أثناء حذف البنك.' });
    } finally {
      setDeletingKey(null);
    }
  };

  const formatDate = (ms?: number) => {
    if (!ms || ms <= 0) return 'لم يُنشأ بعد';
    return new Date(ms).toLocaleDateString('ar-EG', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  };

  return (
    <div className="bg-app-surface rounded-2xl p-4 sm:p-5 space-y-5 border border-app-border" dir="rtl">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-black text-amber-400 flex items-center gap-2">
            <Database size={16} />
            <span>البنوك الدائمة (منع الغش + الاقتباسات المتجددة)</span>
          </h2>
          <p className="text-[11px] text-zinc-400 mt-1">
            تحفظ أسئلة الغش لمرة واحدة لكل عمل/موسم لتوفير الذكاء الاصطناعي، وتولّد 50 اقتباساً جديداً كل 3 أشهر تلقائياً.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadAll()}
          disabled={loading}
          className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-zinc-200 text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
        >
          <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
          <span>تحديث</span>
        </button>
      </div>

      {feedback && (
        <div
          className={`flex items-center gap-2 px-3 py-2.5 rounded-xl text-xs font-bold ${
            feedback.type === 'ok'
              ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
              : 'bg-red-500/10 text-red-400 border border-red-500/20'
          }`}
        >
          {feedback.type === 'ok' ? <CheckCircle2 size={15} /> : <AlertTriangle size={15} />}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Quarterly Quotes Bank Section */}
      <div className="rounded-2xl bg-app-canvas/70 border border-app-border p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Quote size={16} className="text-amber-400" />
            <h3 className="text-xs font-black text-white">بنك اقتباسات اليوم (يتجدد كل 90 يوماً)</h3>
          </div>
          <span className="text-[10px] font-bold text-zinc-400">
            إصدار #{quotesStatus?.version || 1}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="rounded-xl bg-app-surface p-2.5 text-center">
            <div className="text-base font-black text-white">{quotesStatus?.baseCount ?? 157}</div>
            <div className="text-[10px] text-zinc-400 font-bold">اقتباس أساسي</div>
          </div>
          <div className="rounded-xl bg-app-surface p-2.5 text-center">
            <div className="text-base font-black text-amber-400">{quotesStatus?.dynamicCount ?? 0}</div>
            <div className="text-[10px] text-zinc-400 font-bold">مضاف تلقائياً</div>
          </div>
          <div className="rounded-xl bg-app-surface p-2.5 text-center">
            <div className="text-[11px] font-black text-zinc-200 flex items-center justify-center gap-1">
              <CalendarClock size={12} className="text-sky-400" />
              <span>{formatDate(quotesStatus?.lastGeneratedAt)}</span>
            </div>
            <div className="text-[10px] text-zinc-400 font-bold mt-0.5">آخر توليد</div>
          </div>
          <div className="rounded-xl bg-app-surface p-2.5 text-center">
            <div className="text-[11px] font-black text-emerald-400">
              {formatDate(quotesStatus?.nextGenerationAt)}
            </div>
            <div className="text-[10px] text-zinc-400 font-bold mt-0.5">التوليد القادم</div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void handleGenerateQuotesNow()}
          disabled={generatingQuotes}
          className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-l from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-black text-xs font-black inline-flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-60"
        >
          {generatingQuotes ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />}
          <span>
            {generatingQuotes ? 'جاري توليد 50 اقتباساً جديداً...' : 'توليد 50 اقتباساً جديداً الآن ومزامنتها'}
          </span>
        </button>
      </div>

      {/* Persistent Anti-Cheat Banks Section */}
      <div className="rounded-2xl bg-app-canvas/70 border border-app-border p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck size={16} className="text-rose-400" />
            <h3 className="text-xs font-black text-white">بنك أسئلة منع الغش المحفوظ</h3>
          </div>
          <span className="text-[11px] font-black text-zinc-300">
            {totalBanks} عمل/موسم محفوظ {kvConfigured ? '• KV متصل' : ''}
          </span>
        </div>

        {banks.length === 0 ? (
          <p className="text-[11px] font-bold text-zinc-500 text-center py-4">
            لم تُحفظ أي بنوك أسئلة بعد؛ سيتم توليد وحفظ أسئلة كل عمل تلقائياً عند أول اختبار له.
          </p>
        ) : (
          <div className="max-h-56 overflow-y-auto space-y-1.5 pr-1">
            {banks.slice(0, 30).map((b) => (
              <div
                key={b.bankKey}
                className="flex items-center justify-between gap-2 rounded-xl bg-app-surface px-3 py-2 border border-app-border/60"
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white truncate">
                    {b.title}
                    {b.mediaType === 'anime' && b.season > 1 ? ` (موسم ${b.season})` : ''}
                  </div>
                  <div className="text-[10px] text-zinc-400 font-semibold">
                    {b.mediaType === 'manga' ? 'مانجا' : 'أنمي'} • {b.questionCount} أسئلة •{' '}
                    {b.source === 'gemini' ? 'ذكاء اصطناعي' : 'مختارة'} • {formatDate(b.updatedAt)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleResetBank(b.bankKey)}
                  disabled={deletingKey === b.bankKey}
                  title="حذف البنك لإعادة التوليد"
                  className="w-8 h-8 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 flex items-center justify-center shrink-0 transition cursor-pointer disabled:opacity-50"
                >
                  {deletingKey === b.bankKey ? (
                    <Loader2 size={13} className="animate-spin" />
                  ) : (
                    <Trash2 size={13} />
                  )}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

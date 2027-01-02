import React, { useEffect, useState } from 'react';
import { Download, RefreshCw, Save, Sparkles, AlertTriangle, CheckCircle2 } from 'lucide-react';
import {
  DEFAULT_APP_UPDATE_CONFIG,
  fetchAppUpdateConfigFromFirestore,
  isValidUpdateDownloadUrl,
  normalizeSemver,
  saveAppUpdateConfig,
  type AppUpdateConfig,
} from '../../services/appUpdateService';
import { APP_VERSION } from '../../utils/appInfo';

export const AdminAppUpdateCard: React.FC = () => {
  const [config, setConfig] = useState<AppUpdateConfig>(DEFAULT_APP_UPDATE_CONFIG);
  const [changelogText, setChangelogText] = useState(
    DEFAULT_APP_UPDATE_CONFIG.changelog.join('\n'),
  );
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadConfig = async () => {
    setLoading(true);
    setFeedback(null);
    try {
      const existing = await fetchAppUpdateConfigFromFirestore();
      if (existing) {
        setConfig(existing);
        setChangelogText(existing.changelog.join('\n'));
      } else {
        setConfig(DEFAULT_APP_UPDATE_CONFIG);
        setChangelogText(DEFAULT_APP_UPDATE_CONFIG.changelog.join('\n'));
      }
    } catch {
      setFeedback({ type: 'err', text: 'تعذر قراءة إعدادات التحديث من Firestore.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadConfig();
  }, []);

  const handleSave = async () => {
    setFeedback(null);
    const normLatest = normalizeSemver(config.latestVersion);
    if (!normLatest) {
      setFeedback({ type: 'err', text: 'أدخل رقم إصدار صحيح مثل 2.7.1 أو 2.8.0.' });
      return;
    }
    const rawMin = config.minSupportedVersion.trim();
    const normMin = rawMin ? normalizeSemver(rawMin) : '';
    if (rawMin && !normMin) {
      setFeedback({ type: 'err', text: 'صيغة الحد الأدنى للإصدار غير صحيحة (مثال: 2.6.0).' });
      return;
    }
    const rawUrl = config.downloadUrl.trim();
    if (rawUrl && !isValidUpdateDownloadUrl(rawUrl)) {
      setFeedback({ type: 'err', text: 'رابط التنزيل يجب أن يبدأ بـ https:// أو http://.' });
      return;
    }

    const lines = changelogText
      .split('\n')
      .map((l) => l.replace(/^[-•*]\s*/, '').trim())
      .filter((l) => l.length > 0)
      .slice(0, 20);

    setSaving(true);
    try {
      const saved = await saveAppUpdateConfig({
        enabled: config.enabled,
        latestVersion: normLatest,
        minSupportedVersion: normMin,
        downloadUrl: rawUrl,
        releaseDate: config.releaseDate.trim(),
        title: config.title.trim(),
        changelog: lines,
        forceUpdate: config.forceUpdate,
      });
      setConfig(saved);
      setChangelogText(saved.changelog.join('\n'));
      setFeedback({
        type: 'ok',
        text: `تم حفظ وتعميم إعدادات التحديث (v${saved.latestVersion}) لجميع الأجهزة بنجاح.`,
      });
    } catch {
      setFeedback({ type: 'err', text: 'تعذر الحفظ. تأكد من صلاحية المشرف/المالك والمحاولة مجدداً.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-app-surface rounded-2xl p-4 sm:p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[#FF1744]/15 text-[#FF1744] flex items-center justify-center shrink-0">
            <Download size={18} />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-black text-white flex flex-wrap items-center gap-2">
              <span>إدارة تحديث التطبيق (APK / الإصدار)</span>
              <span
                dir="ltr"
                className="px-2 py-0.5 rounded-md bg-white/10 text-neutral-300 text-[10px] font-mono font-bold"
              >
                Build v{APP_VERSION}
              </span>
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5 leading-relaxed">
              تُحفظ الإعدادات في{' '}
              <span className="font-mono text-zinc-300">globalSettings/appUpdate</span> وتصل
              تلقائياً لكل أجهزة المستخدمين عند فتح التطبيق أو التحقق اليدوي.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void loadConfig()}
          disabled={loading || saving}
          className="min-h-[38px] px-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 disabled:opacity-50 text-zinc-200 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
        >
          <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
          <span>إعادة قراءة</span>
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        <label className="space-y-1">
          <span className="block text-[11px] font-bold text-zinc-300">أحدث إصدار منشور</span>
          <input
            type="text"
            dir="ltr"
            value={config.latestVersion}
            onChange={(e) => setConfig((prev) => ({ ...prev, latestVersion: e.target.value }))}
            placeholder="2.7.1"
            className="w-full min-h-[42px] rounded-xl bg-zinc-950 border border-zinc-800 px-3 text-xs font-mono text-white focus:outline-none focus:border-[#FF1744]"
          />
        </label>

        <label className="space-y-1">
          <span className="block text-[11px] font-bold text-zinc-300">الحد الأدنى المدعوم (اختياري)</span>
          <input
            type="text"
            dir="ltr"
            value={config.minSupportedVersion}
            onChange={(e) => setConfig((prev) => ({ ...prev, minSupportedVersion: e.target.value }))}
            placeholder="2.6.0"
            className="w-full min-h-[42px] rounded-xl bg-zinc-950 border border-zinc-800 px-3 text-xs font-mono text-white focus:outline-none focus:border-[#FF1744]"
          />
        </label>

        <label className="space-y-1">
          <span className="block text-[11px] font-bold text-zinc-300">تاريخ الإصدار</span>
          <input
            type="text"
            dir="ltr"
            value={config.releaseDate}
            onChange={(e) => setConfig((prev) => ({ ...prev, releaseDate: e.target.value }))}
            placeholder="2027-01-02"
            className="w-full min-h-[42px] rounded-xl bg-zinc-950 border border-zinc-800 px-3 text-xs font-mono text-white focus:outline-none focus:border-[#FF1744]"
          />
        </label>
      </div>

      <label className="block space-y-1">
        <span className="block text-[11px] font-bold text-zinc-300">
          رابط تنزيل APK أو صفحة الإصدار (HTTPS)
        </span>
        <input
          type="url"
          dir="ltr"
          value={config.downloadUrl}
          onChange={(e) => setConfig((prev) => ({ ...prev, downloadUrl: e.target.value }))}
          placeholder="https://github.com/.../releases/download/v2.7.1/otakumod.apk"
          className="w-full min-h-[42px] rounded-xl bg-zinc-950 border border-zinc-800 px-3 text-xs font-mono text-white focus:outline-none focus:border-[#FF1744]"
        />
      </label>

      <label className="block space-y-1">
        <span className="block text-[11px] font-bold text-zinc-300">عنوان التحديث</span>
        <input
          type="text"
          value={config.title}
          onChange={(e) => setConfig((prev) => ({ ...prev, title: e.target.value }))}
          placeholder="مثال: إصلاحات مهمة وتحسين الأداء"
          className="w-full min-h-[42px] rounded-xl bg-zinc-950 border border-zinc-800 px-3 text-xs text-white focus:outline-none focus:border-[#FF1744]"
        />
      </label>

      <label className="block space-y-1">
        <span className="block text-[11px] font-bold text-zinc-300">
          سجل التغييرات (سطر لكل نقطة)
        </span>
        <textarea
          rows={4}
          value={changelogText}
          onChange={(e) => setChangelogText(e.target.value)}
          placeholder="إصلاح مشكلة..."
          className="w-full rounded-xl bg-zinc-950 border border-zinc-800 p-3 text-xs text-white leading-relaxed focus:outline-none focus:border-[#FF1744]"
        />
      </label>

      <div className="flex flex-wrap items-center gap-4 pt-1">
        <label className="inline-flex items-center gap-2 text-xs font-bold text-zinc-200 cursor-pointer">
          <input
            type="checkbox"
            checked={config.enabled}
            onChange={(e) => setConfig((prev) => ({ ...prev, enabled: e.target.checked }))}
            className="w-4 h-4 accent-[#FF1744]"
          />
          <Sparkles size={14} className="text-emerald-400" />
          <span>تفعيل إشعار التحديث التلقائي</span>
        </label>

        <label className="inline-flex items-center gap-2 text-xs font-bold text-zinc-200 cursor-pointer">
          <input
            type="checkbox"
            checked={config.forceUpdate}
            onChange={(e) => setConfig((prev) => ({ ...prev, forceUpdate: e.target.checked }))}
            className="w-4 h-4 accent-amber-500"
          />
          <AlertTriangle size={14} className="text-amber-400" />
          <span>تحديث إلزامي (يمنع الإغلاق)</span>
        </label>
      </div>

      {feedback && (
        <div
          className={`rounded-xl px-3.5 py-2.5 text-xs font-bold flex items-center gap-2 ${
            feedback.type === 'ok'
              ? 'bg-emerald-500/10 border border-emerald-500/25 text-emerald-300'
              : 'bg-rose-500/10 border border-rose-500/25 text-rose-300'
          }`}
        >
          {feedback.type === 'ok' ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />}
          <span>{feedback.text}</span>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <button
          type="button"
          onClick={() => void handleSave()}
          disabled={saving || loading}
          className="min-h-[44px] px-5 rounded-xl bg-[#FF1744] hover:bg-rose-500 disabled:opacity-50 text-white text-xs font-black inline-flex items-center justify-center gap-2 cursor-pointer transition"
        >
          <Save size={15} />
          <span>{saving ? 'جاري الحفظ...' : 'حفظ وتعميم التحديث'}</span>
        </button>

        {config.updatedAt && (
          <span className="text-[11px] text-zinc-500 font-semibold">
            آخر تعديل: {new Date(config.updatedAt).toLocaleString('ar-EG')}
            {config.updatedBy ? ` · ${config.updatedBy}` : ''}
          </span>
        )}
      </div>
    </div>
  );
};

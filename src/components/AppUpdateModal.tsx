import React, { useState } from 'react';
import { Download, RefreshCw, Sparkles, CheckCircle2, AlertTriangle, X } from 'lucide-react';
import {
  dismissUpdateVersion,
  triggerAppUpdateAction,
  type AppUpdateStatus,
} from '../services/appUpdateService';
import { ViewportPortal } from './ViewportPortal';

interface AppUpdateModalProps {
  status: AppUpdateStatus | null;
  onClose: () => void;
}

export const AppUpdateModal: React.FC<AppUpdateModalProps> = ({ status, onClose }) => {
  const [busy, setBusy] = useState(false);

  if (!status || !status.hasUpdate) return null;

  const handleUpdate = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await triggerAppUpdateAction(status);
    } finally {
      setBusy(false);
    }
  };

  const handleDismiss = () => {
    if (status.isForced) return;
    dismissUpdateVersion(status.latestVersion);
    onClose();
  };

  return (
    <ViewportPortal>
      <div
        className="fixed inset-0 z-[9998] flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
        dir="rtl"
        role="dialog"
        aria-modal="true"
        aria-label="تحديث جديد متاح"
      >
        <div className="w-full max-w-md rounded-2xl bg-app-surface border border-white/10 shadow-2xl overflow-hidden text-right">
          <div className="p-5 pb-4 border-b border-white/[0.08] flex items-start justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <div
                className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                  status.isForced ? 'bg-amber-500/15 text-amber-400' : 'bg-[#FF1744]/15 text-[#FF1744]'
                }`}
              >
                {status.isForced ? <AlertTriangle size={22} /> : <Sparkles size={22} />}
              </div>
              <div className="min-w-0 space-y-1">
                <div className="flex items-center flex-wrap gap-2">
                  <h2 className="text-base font-black text-white">
                    {status.isForced ? 'تحديث إلزامي متاح' : 'يتوفر إصدار جديد'}
                  </h2>
                  <span
                    dir="ltr"
                    className="px-2 py-0.5 rounded-md bg-[#FF1744]/15 text-[#FF6B86] text-[11px] font-mono font-bold"
                  >
                    v{status.latestVersion}
                  </span>
                </div>
                <p className="text-xs text-neutral-400">
                  الإصدار الحالي <span dir="ltr" className="font-mono text-neutral-300">v{status.currentVersion}</span>
                  {status.releaseDate ? ` · ${status.releaseDate}` : ''}
                </p>
              </div>
            </div>
            {!status.isForced && (
              <button
                type="button"
                onClick={handleDismiss}
                className="w-9 h-9 rounded-xl bg-app-surface-2 hover:bg-white/10 text-neutral-300 flex items-center justify-center transition cursor-pointer shrink-0"
                aria-label="إغلاق"
              >
                <X size={16} />
              </button>
            )}
          </div>

          <div className="p-5 space-y-4">
            {status.title && (
              <p className="text-sm font-bold text-white leading-relaxed">{status.title}</p>
            )}

            {status.isForced && (
              <div className="rounded-xl bg-amber-500/10 border border-amber-500/25 px-3.5 py-2.5 text-xs font-bold text-amber-200 leading-relaxed">
                لضمان استقرار التطبيق وعمل جميع المصادر والمزايا، يرجى التحديث إلى الإصدار الجديد للمتابعة.
              </div>
            )}

            {status.changelog.length > 0 && (
              <div className="space-y-2 max-h-48 overflow-y-auto pr-0.5">
                <div className="text-[11px] font-black text-neutral-400">أبرز ما في التحديث:</div>
                <ul className="space-y-1.5 text-xs text-neutral-200 leading-relaxed">
                  {status.changelog.map((item, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <CheckCircle2 size={14} className="text-emerald-400 shrink-0 mt-0.5" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-2 pt-1">
              <button
                type="button"
                onClick={() => void handleUpdate()}
                disabled={busy}
                className="flex-1 min-h-[46px] px-4 rounded-xl bg-[#FF1744] hover:bg-rose-500 disabled:opacity-60 text-white text-xs sm:text-sm font-black inline-flex items-center justify-center gap-2 transition cursor-pointer"
              >
                {status.hasApkLink ? (
                  <>
                    <Download size={16} />
                    <span>{busy ? 'جاري فتح التحميل...' : 'تحميل التحديث الآن'}</span>
                  </>
                ) : (
                  <>
                    <RefreshCw size={16} className={busy ? 'animate-spin' : ''} />
                    <span>{busy ? 'جاري التحديث...' : 'تحديث الملفات الآن'}</span>
                  </>
                )}
              </button>

              {!status.isForced && (
                <button
                  type="button"
                  onClick={handleDismiss}
                  className="min-h-[46px] px-4 rounded-xl bg-app-surface-2 hover:bg-white/10 text-neutral-200 text-xs font-bold transition cursor-pointer"
                >
                  لاحقاً
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </ViewportPortal>
  );
};

import React from 'react';
import { ExternalLink, Download, X } from 'lucide-react';

export interface WatchDownloadChoiceServer {
  url: string;
  keyId: string;
  label: string;
  quality: string;
}

export interface WatchDownloadModalsProps {
  qualityPickerMode: 'play' | 'download' | null;
  setQualityPickerMode: (mode: 'play' | 'download' | null) => void;
  episode: any;
  detectedQualityInfo: { available: Set<'FHD' | 'HD' | 'SD'>; hasMulti: boolean };
  handleLaunchExternalPlayer: (quality: 'auto' | 'FHD' | 'HD' | 'SD') => Promise<void> | void;
  handleLaunchExternalDownload: (quality: 'auto' | 'FHD' | 'HD' | 'SD') => Promise<void> | void;
  downloadChoiceServer: WatchDownloadChoiceServer | null;
  setDownloadChoiceServer: (srv: WatchDownloadChoiceServer | null) => void;
  handleDirectDownload: (url: string, keyId: string) => Promise<void> | void;
  handleDownloadSpecificServerExternally: (srv: WatchDownloadChoiceServer) => Promise<void> | void;
}

export default function WatchDownloadModals({
  qualityPickerMode,
  setQualityPickerMode,
  episode,
  detectedQualityInfo,
  handleLaunchExternalPlayer,
  handleLaunchExternalDownload,
  downloadChoiceServer,
  setDownloadChoiceServer,
  handleDirectDownload,
  handleDownloadSpecificServerExternally,
}: WatchDownloadModalsProps) {
  return (
    <>
      {/* Pre-redirect Quality Selection Modal */}
      {qualityPickerMode && (
        <div
          className="fixed inset-0 z-[100] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          dir="rtl"
          onClick={() => setQualityPickerMode(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="w-full sm:max-w-md bg-[#101014] border-t border-neutral-800 rounded-t-2xl sm:rounded-2xl p-4 sm:p-5 shadow-2xl space-y-4"
            style={{ paddingBottom: 'calc(1rem + var(--safe-bottom, 0px))' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                    qualityPickerMode === 'play'
                      ? 'bg-purple-500/15 border-purple-500/35 text-purple-300'
                      : 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                  }`}
                >
                  {qualityPickerMode === 'play' ? <ExternalLink size={18} /> : <Download size={18} />}
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-black text-white">
                    {qualityPickerMode === 'play'
                      ? 'اختر جودة التشغيل الخارجي'
                      : 'اختر جودة التنزيل الخارجي'}
                  </h3>
                  <p className="text-[11px] text-neutral-400 font-bold mt-0.5">
                    {episode?.title || `الحلقة ${episode?.num || 1}`}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setQualityPickerMode(null)}
                aria-label="إغلاق"
                className="w-9 h-9 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-neutral-400 hover:text-white flex items-center justify-center transition cursor-pointer shrink-0"
              >
                <X size={16} />
              </button>
            </div>

            <div className="space-y-2">
              {(
                [
                  {
                    id: 'auto' as const,
                    title: 'تلقائي (أعلى جودة متاحة)',
                    subtitle: 'يختار أفضل وأسرع رابط متوفر للحلقة تلقائياً',
                    badge: 'تلقائي',
                    badgeClass: 'bg-purple-500/15 text-purple-300 border-purple-500/35',
                  },
                  {
                    id: 'FHD' as const,
                    title: 'جودة فائقة الوضوح • 1080p',
                    subtitle: 'أفضل تفاصيل للصورة (حجم أكبر)',
                    badge: 'FHD',
                    badgeClass: 'bg-red-500/15 text-red-300 border-red-500/35',
                  },
                  {
                    id: 'HD' as const,
                    title: 'جودة عالية متوازنة • 720p',
                    subtitle: 'وضوح ممتاز مع سرعة تحميل وتشغيل عالية',
                    badge: 'HD',
                    badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
                  },
                  {
                    id: 'SD' as const,
                    title: 'جودة اقتصادية خفيفة • 480p',
                    subtitle: 'مناسبة لتوفير البيانات والإنترنت البطيء',
                    badge: 'SD',
                    badgeClass: 'bg-blue-500/15 text-blue-300 border-blue-500/35',
                  },
                ] as const
              ).map((opt) => {
                const isDetected =
                  opt.id !== 'auto' &&
                  (detectedQualityInfo.available.has(opt.id) || detectedQualityInfo.hasMulti);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      qualityPickerMode === 'play'
                        ? void handleLaunchExternalPlayer(opt.id)
                        : void handleLaunchExternalDownload(opt.id)
                    }
                    className={`w-full min-h-[54px] px-3.5 py-2.5 rounded-xl bg-neutral-900/90 hover:bg-neutral-800/90 ${
                      qualityPickerMode === 'play'
                        ? 'hover:border-purple-500/50'
                        : 'hover:border-emerald-500/50'
                    } flex items-center justify-between gap-3 text-right transition cursor-pointer`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs sm:text-sm font-black text-white">
                          {opt.title}
                        </span>
                        {isDetected && (
                          <span className="text-[10px] font-bold text-emerald-400">
                            • متوفرة
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-neutral-400 font-medium mt-0.5">
                        {opt.subtitle}
                      </p>
                    </div>
                    <span
                      className={`px-2.5 py-1 rounded-lg text-[10px] font-black shrink-0 ${opt.badgeClass}`}
                    >
                      {opt.badge}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Download Server Choice Modal: In-App vs External */}
      {downloadChoiceServer && (
        <div
          className="fixed inset-0 z-[105] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          dir="rtl"
          onClick={() => setDownloadChoiceServer(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="w-full sm:max-w-md bg-[#101014] border-t border-neutral-800 rounded-t-2xl sm:rounded-2xl p-4 sm:p-5 shadow-2xl space-y-4"
            style={{ paddingBottom: 'calc(1rem + var(--safe-bottom, 0px))' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-indigo-500/15 border border-indigo-500/35 text-indigo-300 flex items-center justify-center shrink-0">
                  <Download size={18} />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-black text-white truncate">
                    طريقة تنزيل الحلقة
                  </h3>
                  <p className="text-[11px] text-neutral-400 font-bold mt-0.5 truncate">
                    {downloadChoiceServer.label} • {downloadChoiceServer.quality}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDownloadChoiceServer(null)}
                aria-label="إغلاق"
                className="w-9 h-9 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-neutral-400 hover:text-white flex items-center justify-center transition cursor-pointer shrink-0"
              >
                <X size={16} />
              </button>
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => {
                  const chosen = downloadChoiceServer;
                  setDownloadChoiceServer(null);
                  void handleDirectDownload(chosen.url, chosen.keyId);
                }}
                className="w-full min-h-[58px] px-4 py-3 rounded-xl bg-indigo-600/20 hover:bg-indigo-600/30 border border-indigo-500/45 flex items-center gap-3 text-right transition cursor-pointer"
              >
                <div className="w-9 h-9 rounded-lg bg-indigo-500/20 text-indigo-300 flex items-center justify-center shrink-0">
                  <Download size={18} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs sm:text-sm font-black text-white">تنزيل داخل التطبيق</p>
                  <p className="text-[11px] text-neutral-400 font-medium mt-0.5">
                    يُحفظ عبر مدير التنزيلات المدمج مع دعم الخلفية
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => void handleDownloadSpecificServerExternally(downloadChoiceServer)}
                className="w-full min-h-[58px] px-4 py-3 rounded-xl bg-emerald-600/15 hover:bg-emerald-600/25 border border-emerald-500/40 flex items-center gap-3 text-right transition cursor-pointer"
              >
                <div className="w-9 h-9 rounded-lg bg-emerald-500/20 text-emerald-300 flex items-center justify-center shrink-0">
                  <ExternalLink size={18} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs sm:text-sm font-black text-white">تنزيل خارجي</p>
                  <p className="text-[11px] text-neutral-400 font-medium mt-0.5">
                    إرسال الرابط مباشرة إلى مدير تنزيلات خارجي أو المتصفح
                  </p>
                </div>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

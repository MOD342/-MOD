import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Check, Download, Loader2, X } from 'lucide-react';
import ViewportPortal from './ViewportPortal';
import { downloadImageInApp, resolveMediaAssetUrl } from '../utils/imageDownloadHelper';

interface ImageLightboxModalProps {
  src: string | null;
  alt?: string;
  caption?: string;
  downloadable?: boolean;
  downloadFileName?: string;
  onClose: () => void;
  footer?: React.ReactNode;
}

export default function ImageLightboxModal({
  src,
  alt = 'صورة مكبرة',
  caption,
  downloadable = true,
  downloadFileName,
  onClose,
  footer,
}: ImageLightboxModalProps) {
  const [downloading, setDownloading] = useState(false);
  const [downloadStatus, setDownloadStatus] = useState<'idle' | 'saved' | 'error'>('idle');
  const [downloadMsg, setDownloadMsg] = useState('');

  useEffect(() => {
    setDownloading(false);
    setDownloadStatus('idle');
    setDownloadMsg('');
  }, [src]);

  useEffect(() => {
    if (!src) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [src, onClose]);

  const handleDownload = async () => {
    if (!src || downloading) return;
    setDownloading(true);
    setDownloadStatus('idle');
    setDownloadMsg('');
    const result = await downloadImageInApp(src, downloadFileName || caption || alt);
    setDownloading(false);
    if (result.ok) {
      setDownloadStatus('saved');
      setDownloadMsg(result.locationLabel || 'تم التنزيل');
      setTimeout(() => {
        setDownloadStatus('idle');
        setDownloadMsg('');
      }, 2800);
    } else {
      setDownloadStatus('error');
      setDownloadMsg(result.error || 'تعذر التنزيل');
      setTimeout(() => {
        setDownloadStatus('idle');
        setDownloadMsg('');
      }, 3200);
    }
  };

  const resolvedSrc = src ? resolveMediaAssetUrl(src) : null;

  return (
    <ViewportPortal>
      <AnimatePresence>
        {resolvedSrc && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={onClose}
            style={{
              height: 'var(--vv-height, 100dvh)',
              paddingTop: 'calc(var(--safe-top, 0px) + 0.75rem)',
              paddingBottom: 'calc(var(--safe-bottom, 0px) + 0.75rem)',
              paddingLeft: 'calc(var(--safe-left, 0px) + 0.75rem)',
              paddingRight: 'calc(var(--safe-right, 0px) + 0.75rem)',
            }}
            className="theme-keep-dark fixed inset-0 z-[140] bg-black/95 backdrop-blur-md flex flex-col items-center justify-center"
            dir="rtl"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="relative max-w-4xl w-full flex flex-col items-center gap-3"
            >
              {/* Safe top bar inside viewport */}
              <div className="w-full flex items-center justify-between gap-3 px-1">
                {caption ? (
                  <p className="text-xs sm:text-sm font-bold text-neutral-200 truncate">
                    {caption}
                  </p>
                ) : (
                  <span />
                )}
                <div className="flex items-center gap-2 shrink-0">
                  {downloadable && (
                    <button
                      type="button"
                      onClick={() => void handleDownload()}
                      disabled={downloading}
                      aria-label="تنزيل الصورة"
                      className="min-h-[44px] px-3.5 rounded-xl bg-white/15 hover:bg-white/25 text-white flex items-center gap-1.5 text-xs font-black transition cursor-pointer disabled:opacity-60"
                    >
                      {downloading ? (
                        <Loader2 size={16} className="animate-spin" />
                      ) : downloadStatus === 'saved' ? (
                        <Check size={16} className="text-emerald-400" />
                      ) : (
                        <Download size={16} />
                      )}
                      <span>
                        {downloading
                          ? 'جاري...'
                          : downloadStatus === 'saved'
                            ? 'تم الحفظ'
                            : 'تنزيل'}
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="إغلاق"
                    className="min-w-[44px] min-h-[44px] rounded-xl bg-neutral-900/90 hover:bg-neutral-800 text-neutral-200 hover:text-white flex items-center justify-center transition cursor-pointer shrink-0 shadow-lg"
                  >
                    <X size={20} />
                  </button>
                </div>
              </div>

              {downloadMsg && (
                <p
                  className={`text-xs font-bold px-3 py-1 rounded-lg ${
                    downloadStatus === 'error'
                      ? 'bg-rose-500/20 text-rose-300'
                      : 'bg-emerald-500/20 text-emerald-300'
                  }`}
                >
                  {downloadMsg}
                </p>
              )}

              {/* Full Uncropped Image */}
              <motion.div
                initial={{ scale: 0.94, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.95, opacity: 0 }}
                transition={{ duration: 0.2 }}
                className="w-full max-h-[78vh] flex items-center justify-center select-none"
              >
                <img
                  src={resolvedSrc}
                  alt={alt}
                  referrerPolicy="no-referrer"
                  className="max-h-[76vh] max-w-full w-auto h-auto rounded-2xl object-contain shadow-[0_24px_60px_rgba(0,0,0,0.85)] bg-neutral-950"
                />
              </motion.div>

              {footer && <div className="w-full flex justify-center pt-1">{footer}</div>}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </ViewportPortal>
  );
}

import React, { useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { ViewportPortal } from '../components/ViewportPortal';

interface LongPressCopyProps {
  text?: string;
  className?: string;
  children: React.ReactNode;
}

function writeToClipboardSyncFallback(value: string): boolean {
  try {
    const ta = document.createElement('textarea');
    ta.value = value;
    ta.setAttribute('readonly', 'true');
    ta.style.position = 'fixed';
    ta.style.top = '0';
    ta.style.left = '0';
    ta.style.width = '1px';
    ta.style.height = '1px';
    ta.style.opacity = '0';
    ta.style.pointerEvents = 'none';
    document.body.appendChild(ta);
    ta.focus({ preventScroll: true });
    ta.select();
    ta.setSelectionRange(0, value.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

async function writeToClipboardSafe(value: string): Promise<boolean> {
  // Run synchronous fallback first while any gesture context is still active, then upgrade via Clipboard API if allowed
  const syncOk = writeToClipboardSyncFallback(value);
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {}
  return syncOk;
}

export function LongPressCopy({ text, className = '', children }: LongPressCopyProps) {
  const timerRef = useRef<number | null>(null);
  const startPointRef = useRef<{ x: number; y: number } | null>(null);
  const copiedLockRef = useRef(false);
  const [copiedBanner, setCopiedBanner] = useState<string | null>(null);

  const resolvedText =
    typeof text === 'string' && text.trim().length > 0
      ? text.trim()
      : typeof children === 'string'
      ? children.trim()
      : '';

  const clearTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  const triggerCopy = async () => {
    if (!resolvedText) return;
    copiedLockRef.current = true;
    const ok = await writeToClipboardSafe(resolvedText);
    if (ok) {
      try {
        (navigator as any)?.vibrate?.(14);
      } catch {}
      setCopiedBanner(resolvedText);
      window.setTimeout(() => setCopiedBanner(null), 1900);
    }
    window.setTimeout(() => {
      copiedLockRef.current = false;
    }, 750);
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
    clearTimer();
    copiedLockRef.current = false;
    startPointRef.current = { x: e.clientX, y: e.clientY };
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      void triggerCopy();
    }, 440);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!startPointRef.current || timerRef.current === null) return;
    const dx = Math.abs(e.clientX - startPointRef.current.x);
    const dy = Math.abs(e.clientY - startPointRef.current.y);
    if (dx > 14 || dy > 14) {
      clearTimer();
    }
  };

  const handlePointerEnd = () => {
    clearTimer();
    startPointRef.current = null;
  };

  const handleClickCapture = (e: React.MouseEvent) => {
    if (copiedLockRef.current) {
      e.preventDefault();
      e.stopPropagation();
    }
  };

  return (
    <>
      <span
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        onPointerLeave={(e) => {
          if (e.pointerType === 'mouse') handlePointerEnd();
        }}
        onClickCapture={handleClickCapture}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          void triggerCopy();
        }}
        title="اضغط مطولاً لنسخ الاسم"
        className={`inline-block touch-manipulation select-none [-webkit-touch-callout:none] ${className}`}
      >
        {children}
      </span>
      {copiedBanner && (
        <ViewportPortal>
          <div
            role="status"
            aria-live="polite"
            className="fixed bottom-20 left-1/2 -translate-x-1/2 z-[1200] px-3.5 py-2 rounded-2xl bg-emerald-950/95 border border-emerald-400/40 text-emerald-100 text-xs font-black shadow-2xl flex items-center gap-2 pointer-events-none max-w-[90vw]"
            dir="rtl"
          >
            <Check size={14} className="text-emerald-400 shrink-0" />
            <span className="truncate">تم نسخ الاسم: {copiedBanner}</span>
          </div>
        </ViewportPortal>
      )}
    </>
  );
}

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  FastForward,
  Rewind,
  SlidersHorizontal,
  Sun,
  Volume2,
  VolumeX,
  Check,
  Play,
  Pause,
  SkipForward,
} from 'lucide-react';

export interface HlsQualityLevel {
  index: number;
  height: number;
  bitrate: number;
}

interface NativeVideoGestureLayerProps {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  hlsLevels?: HlsQualityLevel[];
  selectedHlsLevel?: number; // -1 = auto
  onSelectHlsLevel?: (levelIndex: number) => void;
  onToggleFullscreen?: () => void;
  sourceLabel?: string;
  skipIntroSeconds?: number;
  hideControls?: boolean;
}

type GestureMode = 'none' | 'brightness' | 'volume' | 'seek';

function formatClock(sec: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(sec) ? sec : 0));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export default function NativeVideoGestureLayer({
  videoRef,
  hlsLevels = [],
  selectedHlsLevel = -1,
  onSelectHlsLevel,
  onToggleFullscreen,
  sourceLabel,
  skipIntroSeconds = 85,
  hideControls = false,
}: NativeVideoGestureLayerProps) {
  const layerRef = useRef<HTMLDivElement | null>(null);
  const [brightness, setBrightness] = useState(1); // 0.3..1.0
  const [hud, setHud] = useState<{
    kind: 'brightness' | 'volume' | 'seek' | 'skip' | 'playpause';
    label: string;
    value?: number; // 0..100
    subLabel?: string;
    direction?: 'back' | 'forward';
  } | null>(null);
  const [qualityMenuOpen, setQualityMenuOpen] = useState(false);
  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [durationSec, setDurationSec] = useState(0);
  const [isMuted, setIsMuted] = useState(false);
  const [introSkipped, setIntroSkipped] = useState(false);
  const [overlayVisible, setOverlayVisible] = useState(true);

  const hudTimerRef = useRef<number | null>(null);
  const clickTimerRef = useRef<number | null>(null);
  const overlayHideTimerRef = useRef<number | null>(null);
  const lastTouchMsRef = useRef<number>(0);
  const lastTapRef = useRef<{ time: number; side: 'left' | 'right' } | null>(null);
  const gestureRef = useRef<{
    active: boolean;
    mode: GestureMode;
    startX: number;
    startY: number;
    startBrightness: number;
    startVolume: number;
    startTime: number;
    pendingSeekTime: number;
    moved: boolean;
    width: number;
    height: number;
    side: 'left' | 'right';
  }>({
    active: false,
    mode: 'none',
    startX: 0,
    startY: 0,
    startBrightness: 1,
    startVolume: 1,
    startTime: 0,
    pendingSeekTime: 0,
    moved: false,
    width: 1,
    height: 1,
    side: 'left',
  });

  const flashHud = useCallback(
    (
      next: {
        kind: 'brightness' | 'volume' | 'seek' | 'skip' | 'playpause';
        label: string;
        value?: number;
        subLabel?: string;
        direction?: 'back' | 'forward';
      },
      durationMs = 950,
    ) => {
      setHud(next);
      if (hudTimerRef.current) {
        window.clearTimeout(hudTimerRef.current);
      }
      if (durationMs > 0) {
        hudTimerRef.current = window.setTimeout(() => {
          setHud(null);
          hudTimerRef.current = null;
        }, durationMs);
      }
    },
    [],
  );

  const revealOverlayBriefly = useCallback(() => {
    setOverlayVisible(true);
    if (overlayHideTimerRef.current) {
      window.clearTimeout(overlayHideTimerRef.current);
    }
    overlayHideTimerRef.current = window.setTimeout(() => {
      setOverlayVisible(false);
      overlayHideTimerRef.current = null;
    }, 3500);
  }, []);

  useEffect(() => {
    revealOverlayBriefly();
    return () => {
      if (hudTimerRef.current) {
        window.clearTimeout(hudTimerRef.current);
      }
      if (clickTimerRef.current) {
        window.clearTimeout(clickTimerRef.current);
      }
      if (overlayHideTimerRef.current) {
        window.clearTimeout(overlayHideTimerRef.current);
      }
    };
  }, [revealOverlayBriefly]);

  // Track video playback progress so the Skip Intro button knows when the intro window is active
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    setIntroSkipped(false);
    const sync = () => {
      const t = Number.isFinite(video.currentTime) ? video.currentTime : 0;
      setCurrentTimeSec(t);
      if (t < 8) setIntroSkipped(false);
      setDurationSec(Number.isFinite(video.duration) ? video.duration : 0);
      setIsMuted(Boolean(video.muted || video.volume <= 0.001));
    };
    sync();
    video.addEventListener('timeupdate', sync);
    video.addEventListener('durationchange', sync);
    video.addEventListener('volumechange', sync);
    video.addEventListener('loadedmetadata', sync);
    return () => {
      video.removeEventListener('timeupdate', sync);
      video.removeEventListener('durationchange', sync);
      video.removeEventListener('volumechange', sync);
      video.removeEventListener('loadedmetadata', sync);
    };
  }, [videoRef]);

  const seekBy = useCallback(
    (delta: number, customLabel?: string) => {
      const video = videoRef.current;
      if (!video) return;
      const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : Infinity;
      const nextTime = Math.min(dur, Math.max(0, (video.currentTime || 0) + delta));
      try {
        video.currentTime = nextTime;
      } catch {}
      setCurrentTimeSec(nextTime);
      flashHud({
        kind: 'skip',
        direction: delta < 0 ? 'back' : 'forward',
        label: customLabel || (delta > 0 ? `+${Math.round(delta)} ث` : `${Math.round(delta)} ث`),
        subLabel: formatClock(nextTime),
      });
    },
    [videoRef, flashHud],
  );

  const handleSkipIntro = useCallback(
    (e?: React.MouseEvent | React.TouchEvent) => {
      if (e) {
        e.stopPropagation();
        e.preventDefault();
      }
      setIntroSkipped(true);
      seekBy(skipIntroSeconds, `+${skipIntroSeconds} ث`);
    },
    [seekBy, skipIntroSeconds],
  );

  const adjustVolume = useCallback(
    (delta: number) => {
      const video = videoRef.current;
      if (!video) return;
      const nextVol = Math.min(1, Math.max(0, (video.muted ? 0 : video.volume) + delta));
      video.volume = nextVol;
      if (nextVol > 0 && video.muted) video.muted = false;
      setIsMuted(nextVol <= 0.001);
      flashHud({
        kind: 'volume',
        label: `${Math.round(nextVol * 100)}%`,
        value: Math.round(nextVol * 100),
      });
    },
    [videoRef, flashHud],
  );

  const togglePlayPause = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      void video.play().catch(() => {});
      flashHud({ kind: 'playpause', label: 'تشغيل' }, 650);
    } else {
      video.pause();
      flashHud({ kind: 'playpause', label: 'إيقاف مؤقت' }, 650);
    }
  }, [videoRef, flashHud]);

  // Desktop keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      const target = ev.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      const key = ev.key;
      if (key === ' ' || key === 'k' || key === 'K') {
        ev.preventDefault();
        togglePlayPause();
      } else if (key === 'ArrowRight') {
        ev.preventDefault();
        seekBy(10);
      } else if (key === 'ArrowLeft') {
        ev.preventDefault();
        seekBy(-10);
      } else if (key === 'ArrowUp') {
        ev.preventDefault();
        adjustVolume(0.1);
      } else if (key === 'ArrowDown') {
        ev.preventDefault();
        adjustVolume(-0.1);
      } else if (key === 'm' || key === 'M') {
        const video = videoRef.current;
        if (!video) return;
        video.muted = !video.muted;
        setIsMuted(video.muted);
        flashHud({
          kind: 'volume',
          label: video.muted ? 'كتم الصوت' : `${Math.round(video.volume * 100)}%`,
          value: video.muted ? 0 : Math.round(video.volume * 100),
        });
      } else if ((key === 'f' || key === 'F') && onToggleFullscreen) {
        ev.preventDefault();
        onToggleFullscreen();
      } else if (key === 's' || key === 'S') {
        ev.preventDefault();
        seekBy(skipIntroSeconds, `تخطي المقدمة +${skipIntroSeconds} ث`);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [adjustVolume, flashHud, onToggleFullscreen, seekBy, skipIntroSeconds, togglePlayPause, videoRef]);

  // Touch gesture handlers (above the bottom 56px native controls bar)
  const handleTouchStart = (ev: React.TouchEvent<HTMLDivElement>) => {
    if (ev.touches.length !== 1) return;
    const t = ev.touches[0];
    const rect = layerRef.current?.getBoundingClientRect();
    const width = rect?.width || 320;
    const height = rect?.height || 200;
    const relX = t.clientX - (rect?.left || 0);
    const side: 'left' | 'right' = relX < width / 2 ? 'left' : 'right';
    const video = videoRef.current;
    gestureRef.current = {
      active: true,
      mode: 'none',
      startX: t.clientX,
      startY: t.clientY,
      startBrightness: brightness,
      startVolume: video ? (video.muted ? 0 : video.volume) : 1,
      startTime: video?.currentTime || 0,
      pendingSeekTime: video?.currentTime || 0,
      moved: false,
      width,
      height,
      side,
    };
  };

  const handleTouchMove = (ev: React.TouchEvent<HTMLDivElement>) => {
    const g = gestureRef.current;
    if (!g.active || ev.touches.length !== 1) return;
    const t = ev.touches[0];
    const dx = t.clientX - g.startX;
    const dy = t.clientY - g.startY;

    if (g.mode === 'none') {
      if (Math.abs(dx) < 12 && Math.abs(dy) < 12) return;
      g.moved = true;
      if (Math.abs(dx) > Math.abs(dy) * 1.15) {
        g.mode = 'seek';
      } else {
        g.mode = g.side === 'left' ? 'brightness' : 'volume';
      }
    }

    if (g.mode === 'brightness') {
      const delta = (-dy / Math.max(120, g.height * 0.7)) * 0.75;
      const next = Math.min(1, Math.max(0.3, g.startBrightness + delta));
      setBrightness(next);
      const pct = Math.round(((next - 0.3) / 0.7) * 100);
      flashHud({ kind: 'brightness', label: `${Math.max(10, pct)}%`, value: Math.max(10, pct) }, 0);
    } else if (g.mode === 'volume') {
      const video = videoRef.current;
      if (!video) return;
      const delta = -dy / Math.max(120, g.height * 0.7);
      const next = Math.min(1, Math.max(0, g.startVolume + delta));
      video.volume = next;
      if (next > 0 && video.muted) video.muted = false;
      setIsMuted(next <= 0.001);
      const pct = Math.round(next * 100);
      flashHud({ kind: 'volume', label: `${pct}%`, value: pct }, 0);
    } else if (g.mode === 'seek') {
      const video = videoRef.current;
      if (!video) return;
      const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
      const span = dur > 0 ? Math.min(180, Math.max(60, dur * 0.35)) : 90;
      const secDelta = (dx / Math.max(180, g.width)) * span;
      const target = Math.max(0, dur > 0 ? Math.min(dur, g.startTime + secDelta) : g.startTime + secDelta);
      g.pendingSeekTime = target;
      const sign = secDelta >= 0 ? '+' : '-';
      flashHud(
        {
          kind: 'seek',
          direction: secDelta >= 0 ? 'forward' : 'back',
          label: `${sign}${formatClock(Math.abs(secDelta))}`,
          subLabel: dur > 0 ? `${formatClock(target)} / ${formatClock(dur)}` : formatClock(target),
        },
        0,
      );
    }
  };

  const handleTouchEnd = () => {
    const g = gestureRef.current;
    if (!g.active) return;
    gestureRef.current.active = false;

    if (g.mode === 'seek') {
      const video = videoRef.current;
      if (video && Number.isFinite(g.pendingSeekTime)) {
        try {
          video.currentTime = g.pendingSeekTime;
        } catch {}
        setCurrentTimeSec(g.pendingSeekTime);
      }
      flashHud(
        {
          kind: 'seek',
          direction: g.pendingSeekTime >= g.startTime ? 'forward' : 'back',
          label: formatClock(g.pendingSeekTime),
        },
        550,
      );
      return;
    }

    if (g.mode === 'brightness' || g.mode === 'volume') {
      if (hudTimerRef.current) window.clearTimeout(hudTimerRef.current);
      hudTimerRef.current = window.setTimeout(() => {
        setHud(null);
        hudTimerRef.current = null;
      }, 650);
      return;
    }

    // Handle double-tap on left (-10s) / right (+10s)
    const now = Date.now();
    const prev = lastTapRef.current;
    if (prev && prev.side === g.side && now - prev.time < 320) {
      lastTapRef.current = null;
      seekBy(g.side === 'right' ? 10 : -10);
    } else {
      lastTapRef.current = { time: now, side: g.side };
      revealOverlayBriefly();
    }
  };

  const activeQualityLabel =
    selectedHlsLevel === -1
      ? 'تلقائي'
      : (() => {
          const found = hlsLevels.find((l) => l.index === selectedHlsLevel);
          return found ? `${found.height}p` : 'تلقائي';
        })();

  const inIntroWindow = !introSkipped && (currentTimeSec <= 360 || durationSec <= 0);
  const showSkipBtn = inIntroWindow && overlayVisible;

  if (hideControls) return null;

  return (
    <>
      {/* Visual brightness dimming scrim (never blocks clicks or controls) */}
      {brightness < 0.99 && (
        <div
          className="pointer-events-none absolute inset-0 z-10 bg-black transition-opacity duration-75"
          style={{ opacity: Math.min(0.7, Math.max(0, 1 - brightness)) }}
        />
      )}

      {/* Gesture & double-tap surface leaving bottom 56px free for native <video controls> */}
      <div
        ref={layerRef}
        dir="ltr"
        onMouseMove={revealOverlayBriefly}
        onTouchStart={(e) => {
          lastTouchMsRef.current = Date.now();
          handleTouchStart(e);
        }}
        onTouchMove={handleTouchMove}
        onTouchEnd={() => {
          lastTouchMsRef.current = Date.now();
          handleTouchEnd();
        }}
        onTouchCancel={() => {
          lastTouchMsRef.current = Date.now();
          handleTouchEnd();
        }}
        onClick={(e) => {
          if (Date.now() - lastTouchMsRef.current < 700) return;
          if ((e.nativeEvent as PointerEvent).pointerType === 'touch') return;
          revealOverlayBriefly();
          if (clickTimerRef.current) window.clearTimeout(clickTimerRef.current);
          clickTimerRef.current = window.setTimeout(() => {
            clickTimerRef.current = null;
            togglePlayPause();
          }, 220);
        }}
        onDoubleClick={(e) => {
          // Guard against synthetic dblclick firing after touch double-tap (which caused +20s/-20s jumps)
          if (Date.now() - lastTouchMsRef.current < 700) return;
          if (clickTimerRef.current) {
            window.clearTimeout(clickTimerRef.current);
            clickTimerRef.current = null;
          }
          const rect = layerRef.current?.getBoundingClientRect();
          if (!rect) return;
          const isRight = e.clientX - rect.left >= rect.width / 2;
          seekBy(isRight ? 10 : -10);
        }}
        className="absolute inset-x-0 top-0 bottom-[56px] z-20 select-none touch-none"
      >
        {/* Centered floating HUD feedback */}
        {hud && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-4">
            <div className="min-w-[132px] max-w-[230px] rounded-2xl bg-black/80 px-4 py-3 text-center text-white backdrop-blur-md shadow-2xl border border-white/10">
              <div className="flex items-center justify-center gap-2 text-base font-black">
                {hud.kind === 'brightness' && <Sun size={18} className="text-amber-300" />}
                {hud.kind === 'volume' &&
                  (hud.value === 0 || isMuted ? (
                    <VolumeX size={18} className="text-red-400" />
                  ) : (
                    <Volume2 size={18} className="text-emerald-400" />
                  ))}
                {(hud.kind === 'seek' || hud.kind === 'skip') &&
                  (hud.direction === 'back' ? (
                    <Rewind size={18} className="text-purple-300" />
                  ) : (
                    <FastForward size={18} className="text-purple-300" />
                  ))}
                {hud.kind === 'playpause' &&
                  (hud.label === 'تشغيل' ? (
                    <Play size={18} className="text-emerald-400" />
                  ) : (
                    <Pause size={18} className="text-amber-300" />
                  ))}
                <span dir="rtl">{hud.label}</span>
              </div>
              {typeof hud.value === 'number' && (
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/20">
                  <div
                    className={`h-full rounded-full transition-all duration-75 ${
                      hud.kind === 'brightness' ? 'bg-amber-400' : 'bg-emerald-400'
                    }`}
                    style={{ width: `${Math.min(100, Math.max(0, hud.value))}%` }}
                  />
                </div>
              )}
              {hud.subLabel && (
                <div dir="ltr" className="mt-1 text-[11px] font-bold text-neutral-300">
                  {hud.subLabel}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Top-left HLS Quality Picker + Stream indicator */}
        <div
          dir="rtl"
          className="absolute top-2.5 left-2.5 flex items-center gap-1.5"
          onTouchStart={(e) => e.stopPropagation()}
          onTouchEnd={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
        >
          {hlsLevels.length > 1 && onSelectHlsLevel && (
            <div className="relative">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setQualityMenuOpen((v) => !v);
                }}
                className="flex items-center gap-1.5 rounded-xl bg-black/70 hover:bg-black/90 px-2.5 py-1.5 text-[11px] font-black text-white backdrop-blur-md border border-white/15 cursor-pointer transition"
                title="تغيير جودة البث مباشرة"
              >
                <SlidersHorizontal size={12} className="text-purple-300" />
                <span>{activeQualityLabel}</span>
              </button>
              {qualityMenuOpen && (
                <div className="absolute left-0 mt-1.5 min-w-[116px] overflow-hidden rounded-xl bg-neutral-950/95 border border-white/15 shadow-2xl backdrop-blur-md z-30">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectHlsLevel(-1);
                      setQualityMenuOpen(false);
                      flashHud({ kind: 'playpause', label: 'جودة تلقائية' }, 700);
                    }}
                    className={`flex w-full items-center justify-between px-3 py-2 text-[11px] font-black cursor-pointer transition ${
                      selectedHlsLevel === -1
                        ? 'bg-purple-600/30 text-purple-200'
                        : 'text-neutral-200 hover:bg-white/10'
                    }`}
                  >
                    <span>تلقائي</span>
                    {selectedHlsLevel === -1 && <Check size={12} />}
                  </button>
                  {hlsLevels.map((lvl) => (
                    <button
                      key={`hls_q_${lvl.index}`}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectHlsLevel(lvl.index);
                        setQualityMenuOpen(false);
                        flashHud({ kind: 'playpause', label: `جودة ${lvl.height}p` }, 700);
                      }}
                      className={`flex w-full items-center justify-between px-3 py-2 text-[11px] font-black cursor-pointer transition ${
                        selectedHlsLevel === lvl.index
                          ? 'bg-purple-600/30 text-purple-200'
                          : 'text-neutral-200 hover:bg-white/10'
                      }`}
                    >
                      <span dir="ltr">{lvl.height}p</span>
                      {selectedHlsLevel === lvl.index && <Check size={12} />}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {sourceLabel && (
            <span className="hidden sm:inline-flex items-center rounded-xl bg-black/55 px-2.5 py-1 text-[10px] font-bold text-neutral-200 backdrop-blur-sm border border-white/10">
              {sourceLabel}
            </span>
          )}
        </div>

        {/* Bottom-left compact Skip Intro icon + number only (auto-hides & hides after use) */}
        {showSkipBtn && (
          <div
            dir="ltr"
            className="absolute bottom-2.5 left-2.5"
            onTouchStart={(e) => e.stopPropagation()}
            onTouchEnd={(e) => e.stopPropagation()}
            onDoubleClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={handleSkipIntro}
              title={`تخطي المقدمة +${skipIntroSeconds} ث`}
              aria-label={`تخطي المقدمة +${skipIntroSeconds} ث`}
              className="flex items-center gap-1 rounded-xl bg-purple-600/90 hover:bg-purple-500 px-2.5 py-1.5 text-xs font-black text-white backdrop-blur-md transition cursor-pointer active:scale-95 border border-purple-300/40 shadow-lg shadow-purple-900/40"
            >
              <SkipForward size={13} />
              <span>+{skipIntroSeconds}</span>
            </button>
          </div>
        )}
      </div>
    </>
  );
}

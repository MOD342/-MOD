import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Flame,
  Lock,
  Pause,
  Play,
  RotateCcw,
  Share2,
  Shield,
  Smartphone,
  Sparkles,
  Swords,
  Trophy,
  Volume2,
  VolumeX,
  Wind,
  Zap,
} from 'lucide-react';
import {
  ASCENSIONS,
  BOSS_META,
  BOSS_ORDER,
  PERMANENT_UPGRADES,
  STATIONS,
} from '../game/kageBlade/data';
import { KageBladeEngine } from '../game/kageBlade/engine';
import { createDefaultSave } from '../game/kageBlade/storage';
import type {
  BossId,
  HudSnapshot,
  MasterySaveData,
  SchoolId,
} from '../game/kageBlade/types';
import { shareContent } from '../utils/shareHelper';

interface KageBladeViewProps {
  onBack: () => void;
}

const SCHOOL_META: Record<SchoolId, { label: string; color: string; bg: string; icon: React.ReactNode }> = {
  lightning: {
    label: 'البرق',
    color: 'text-sky-300',
    bg: 'border-sky-400/35 bg-sky-500/10',
    icon: <Zap size={16} className="text-sky-300" />,
  },
  flame: {
    label: 'اللهب',
    color: 'text-orange-300',
    bg: 'border-orange-400/35 bg-orange-500/10',
    icon: <Flame size={16} className="text-orange-300" />,
  },
  shadow: {
    label: 'الظل',
    color: 'text-violet-300',
    bg: 'border-violet-400/35 bg-violet-500/10',
    icon: <Sparkles size={16} className="text-violet-300" />,
  },
};

function formatTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

export default function KageBladeView({ onBack }: KageBladeViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<KageBladeEngine | null>(null);

  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [save, setSave] = useState<MasterySaveData>(() => createDefaultSave());
  const [selectedAscension, setSelectedAscension] = useState<1 | 2 | 3 | 4 | 5>(1);
  const [dojoAscension, setDojoAscension] = useState<1 | 2 | 3 | 4 | 5>(1);
  const [selectedSealId, setSelectedSealId] = useState<string | null>(null);
  const [chooseElite, setChooseElite] = useState(false);
  const [isPortraitMobile, setIsPortraitMobile] = useState(false);
  const [dismissRotateHint, setDismissRotateHint] = useState(false);
  const [isTouchDevice, setIsTouchDevice] = useState(false);

  // Floating joystick visual state
  const joyOriginRef = useRef<{ x: number; y: number; id: number } | null>(null);
  const [joyVisual, setJoyVisual] = useState<{ active: boolean; ox: number; oy: number; dx: number; dy: number }>({
    active: false,
    ox: 0,
    oy: 0,
    dx: 0,
    dy: 0,
  });

  const triggerHaptic = useCallback((kind: 'light' | 'medium' | 'heavy') => {
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(kind === 'heavy' ? 35 : kind === 'medium' ? 18 : 8);
      }
    } catch {
      // Ignore vibration failures
    }
  }, []);

  // Detect touch & orientation
  useEffect(() => {
    const check = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      setIsPortraitMobile(w < 680 && h > w);
      setIsTouchDevice('ontouchstart' in window || navigator.maxTouchPoints > 0 || w < 1024);
    };
    check();
    window.addEventListener('resize', check);
    window.addEventListener('orientationchange', check);
    return () => {
      window.removeEventListener('resize', check);
      window.removeEventListener('orientationchange', check);
    };
  }, []);

  // Best-effort landscape orientation lock on supported Android WebView / mobile browsers
  useEffect(() => {
    try {
      const scr = window.screen as any;
      if (scr?.orientation?.lock) {
        scr.orientation.lock('landscape').catch(() => {});
      }
    } catch {
      // Gracefully unsupported
    }
    return () => {
      try {
        const scr = window.screen as any;
        if (scr?.orientation?.unlock) scr.orientation.unlock();
      } catch {
        // Ignore
      }
    };
  }, []);

  // Mount decoupled 60Hz game engine
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const engine = new KageBladeEngine(canvas, {
      onHudUpdate: (snap) => setHud(snap),
      onSaveUpdate: (nextSave) => {
        setSave(nextSave);
      },
      onHaptic: triggerHaptic,
    });
    engineRef.current = engine;

    const applySize = () => {
      const rect = container.getBoundingClientRect();
      engine.resize(rect.width, rect.height);
    };
    applySize();

    const ro = new ResizeObserver(applySize);
    ro.observe(container);
    engine.startLoop();

    return () => {
      ro.disconnect();
      engine.destroy();
      engineRef.current = null;
    };
  }, [triggerHaptic]);

  // Reset seal selection when Shrine opens
  useEffect(() => {
    if (hud?.phase === 'shrine' && hud.shrineChoice?.seals.length) {
      setSelectedSealId(hud.shrineChoice.seals[0].id);
      setChooseElite(false);
    }
  }, [hud?.phase, hud?.stationIndex]);

  // Keyboard bindings
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const engine = engineRef.current;
      if (!engine) return;
      const code = e.code;

      if (code === 'Escape' || code === 'KeyP') {
        engine.togglePause();
        return;
      }

      if (hud?.phase !== 'playing') return;

      if (code === 'ArrowLeft' || code === 'KeyA') {
        e.preventDefault();
        engine.setKey('left', true);
      } else if (code === 'ArrowRight' || code === 'KeyD') {
        e.preventDefault();
        engine.setKey('right', true);
      } else if (code === 'ArrowUp' || code === 'KeyW' || code === 'Space') {
        e.preventDefault();
        if (!e.repeat) engine.pressJump();
      } else if (code === 'KeyJ' || code === 'KeyZ') {
        e.preventDefault();
        if (!e.repeat) engine.pressAttack();
      } else if (code === 'KeyK' || code === 'KeyX') {
        e.preventDefault();
        if (!e.repeat) engine.pressParry();
      } else if (code === 'KeyL' || code === 'ShiftLeft' || code === 'ShiftRight' || code === 'KeyC') {
        e.preventDefault();
        if (!e.repeat) engine.pressDash();
      } else if (code === 'KeyI' || code === 'KeyE') {
        e.preventDefault();
        if (!e.repeat) engine.pressOugi();
      } else if (code === 'KeyQ' || code === 'KeyR') {
        e.preventDefault();
        if (!e.repeat) engine.pressHeal();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const engine = engineRef.current;
      if (!engine) return;
      const code = e.code;
      if (code === 'ArrowLeft' || code === 'KeyA') engine.setKey('left', false);
      else if (code === 'ArrowRight' || code === 'KeyD') engine.setKey('right', false);
      else if (code === 'ArrowUp' || code === 'KeyW' || code === 'Space') engine.releaseJump();
      else if (code === 'KeyJ' || code === 'KeyZ') engine.releaseAttack();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [hud?.phase]);

  // Floating joystick pointer handlers
  const handleJoyStart = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const rect = e.currentTarget.getBoundingClientRect();
    const ox = e.clientX - rect.left;
    const oy = e.clientY - rect.top;
    joyOriginRef.current = { x: ox, y: oy, id: e.pointerId };
    setJoyVisual({ active: true, ox, oy, dx: 0, dy: 0 });
  };

  const handleJoyMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const origin = joyOriginRef.current;
    if (!origin || origin.id !== e.pointerId) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const rx = e.clientX - rect.left - origin.x;
    const ry = e.clientY - rect.top - origin.y;
    const maxR = 46;
    const dist = Math.hypot(rx, ry);
    const clampedR = Math.min(dist, maxR);
    const angle = Math.atan2(ry, rx);
    const dx = Math.cos(angle) * clampedR;
    const dy = Math.sin(angle) * clampedR;

    setJoyVisual({ active: true, ox: origin.x, oy: origin.y, dx, dy });
    engineRef.current?.setMoveX(dx / maxR);

    // Quick swipe upward triggers jump naturally!
    if (ry < -34) {
      engineRef.current?.pressJump();
    }
  };

  const handleJoyEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyOriginRef.current?.id === e.pointerId) {
      joyOriginRef.current = null;
      setJoyVisual({ active: false, ox: 0, oy: 0, dx: 0, dy: 0 });
      engineRef.current?.setMoveX(0);
      engineRef.current?.releaseJump();
    }
  };

  const handleShareAchievement = () => {
    if (!hud) return;
    const asc = ASCENSIONS[hud.ascension - 1];
    const modeLabel = hud.mode === 'dojo' ? `قاعة التدريب (${hud.bossNameAr})` : `المستوى ${asc.numeral} — ${asc.nameAr}`;
    const text = hud.noHitRun
      ? `حطّمت نصل السراب في OtakuHub بتصنيف ${hud.victoryRank} وبدون أي ضربة! (${modeLabel} · ${formatTime(hud.runTimeSec)})`
      : `أنهيت «نصل السراب» في OtakuHub بتصنيف ${hud.victoryRank}! (${modeLabel} · صدّ مثالي: ${hud.parriesSuccess} · ${formatTime(hud.runTimeSec)})`;
    void shareContent({
      title: 'نصل السراب — OtakuHub',
      text,
      url: typeof window !== 'undefined' ? window.location.origin : 'https://otakuhub.app',
    });
  };

  const activeAscDef = ASCENSIONS[selectedAscension - 1];
  const parryRate = hud && hud.parriesAttempted > 0
    ? Math.round((hud.parriesSuccess / hud.parriesAttempted) * 100)
    : 0;

  return (
    <div
      ref={containerRef}
      className="fixed inset-0 z-[120] overflow-hidden select-none bg-[#07080a] text-[#f5f0e6] font-sans touch-none"
      dir="rtl"
      id="kage_blade_root"
    >
      {/* Live Fullscreen Game Canvas */}
      <canvas ref={canvasRef} className="block w-full h-full" />

      {/* Top Left Minimal Utility Strip (Always reachable) */}
      <div className="absolute top-3 left-3 z-40 flex items-center gap-2">
        <button
          type="button"
          onClick={() => engineRef.current?.setMuted(!(hud?.isMuted ?? save.muted))}
          aria-label="كتم أو تشغيل الصوت"
          className="w-10 h-10 flex items-center justify-center rounded-full bg-black/55 hover:bg-black/80 border border-white/15 text-neutral-100 transition cursor-pointer backdrop-blur-sm"
        >
          {(hud?.isMuted ?? save.muted) ? <VolumeX size={18} /> : <Volume2 size={18} />}
        </button>

        {hud?.phase === 'playing' && (
          <button
            type="button"
            onClick={() => engineRef.current?.togglePause()}
            aria-label="إيقاف مؤقت"
            className="w-10 h-10 flex items-center justify-center rounded-full bg-black/55 hover:bg-black/80 border border-white/15 text-neutral-100 transition cursor-pointer backdrop-blur-sm"
          >
            <Pause size={18} />
          </button>
        )}

        {(hud?.phase === 'menu' || hud?.phase === 'dojo_select' || hud?.phase === 'mastery') && (
          <button
            type="button"
            onClick={() => {
              if (hud?.phase !== 'menu') engineRef.current?.setPhase('menu');
              else onBack();
            }}
            aria-label="رجوع"
            className="h-10 px-3.5 flex items-center gap-1.5 rounded-full bg-black/55 hover:bg-black/80 border border-white/15 text-sm font-bold text-neutral-100 transition cursor-pointer backdrop-blur-sm whitespace-nowrap"
          >
            <ArrowRight size={16} />
            <span>{hud?.phase === 'menu' ? 'خروج' : 'رجوع'}</span>
          </button>
        )}
      </div>

      {/* Landscape recommendation banner for portrait mobile (dismissible so never locked out) */}
      {isPortraitMobile && !dismissRotateHint && hud?.phase === 'playing' && (
        <div className="absolute inset-x-4 top-16 z-50 bg-black/90 border border-amber-400/40 rounded-2xl p-3 flex items-center justify-between gap-3 backdrop-blur-md">
          <div className="flex items-center gap-2.5 text-xs text-amber-100">
            <Smartphone size={18} className="text-amber-400 rotate-90 shrink-0" />
            <span>أدِر الهاتف أفقياً لتحكم أوسع وإحساس لعب أفضل.</span>
          </div>
          <button
            type="button"
            onClick={() => setDismissRotateHint(true)}
            className="px-3 py-1.5 rounded-lg bg-amber-400/20 text-amber-200 text-xs font-bold shrink-0 cursor-pointer"
          >
            موافق
          </button>
        </div>
      )}

      {/* ACTIVE PLAYING HUD */}
      {hud?.phase === 'playing' && (
        <>
          {/* Player Vitality, Focus & Flasks (Top Right) */}
          <div className="absolute top-3 right-3 z-30 flex flex-col gap-1.5 min-w-[190px] sm:min-w-[235px] pointer-events-none">
            <div className="flex items-center justify-between text-[11px] font-bold text-neutral-200 drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]">
              <span className="tabular-nums">
                {hud.hp} / {hud.maxHp}
              </span>
              <span className="text-amber-300">
                {hud.stationNameAr} · {ASCENSIONS[hud.ascension - 1].numeral}
              </span>
            </div>

            {/* HP Bar */}
            <div className="h-2.5 w-full bg-black/75 border border-white/20 overflow-hidden">
              <div
                className="h-full bg-gradient-to-l from-[#e23b49] to-[#ff6b78] transition-all duration-150"
                style={{ width: `${Math.max(0, Math.min(100, (hud.hp / hud.maxHp) * 100))}%` }}
              />
            </div>

            {/* Focus / Ougi Bar */}
            <div className="h-1.5 w-[86%] bg-black/75 border border-white/15 overflow-hidden">
              <div
                className={`h-full transition-all duration-150 ${
                  hud.focus >= 100
                    ? 'bg-gradient-to-l from-amber-300 to-yellow-100'
                    : hud.primarySchool === 'lightning'
                      ? 'bg-sky-400'
                      : hud.primarySchool === 'flame'
                        ? 'bg-orange-400'
                        : 'bg-violet-400'
                }`}
                style={{ width: `${Math.min(100, hud.focus)}%` }}
              />
            </div>

            {/* Flask dots & Timer */}
            <div className="flex items-center justify-between gap-2 text-[11px] text-neutral-200 pt-0.5">
              <div className="flex items-center gap-1">
                {Array.from({ length: hud.maxFlasks }).map((_, i) => (
                  <span
                    key={i}
                    className={`w-3.5 h-3.5 border ${
                      i < hud.flasks
                        ? 'bg-emerald-400 border-emerald-200'
                        : 'bg-black/50 border-white/20'
                    }`}
                  />
                ))}
                <span className="mr-1 text-[10px] text-emerald-200/90 font-bold">جرعات</span>
              </div>
              <span className="font-mono tabular-nums text-[11px] text-neutral-300">
                {formatTime(hud.runTimeSec)}
              </span>
            </div>

            {/* Active combo counter */}
            {hud.comboCount >= 2 && (
              <div className="mt-1 text-right">
                <span className="text-xl font-black tabular-nums text-amber-300 drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)]">
                  {hud.comboCount}×
                </span>
                <span className="mr-1.5 text-xs font-bold text-neutral-100 drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]">
                  سلسلة
                </span>
              </div>
            )}
          </div>

          {/* Center Station / Boss Entry Banner */}
          {hud.bannerText && (
            <div className="absolute inset-x-0 top-[20%] z-30 flex flex-col items-center pointer-events-none px-4 text-center">
              <div
                className="text-2xl sm:text-4xl font-black tracking-wide drop-shadow-[0_3px_14px_rgba(0,0,0,0.95)]"
                style={{ color: '#f9f4e8' }}
              >
                {hud.bannerText}
              </div>
              <div
                className="mt-1.5 h-0.5 w-44"
                style={{ backgroundColor: hud.bannerAccent }}
              />
              {hud.bannerSubText && (
                <div className="mt-1.5 text-xs sm:text-sm font-bold text-neutral-200 drop-shadow-[0_2px_8px_rgba(0,0,0,0.95)]">
                  {hud.bannerSubText}
                </div>
              )}
            </div>
          )}

          {/* Boss Health & Posture Bar */}
          {hud.isBossActive && (
            <div
              className={`absolute inset-x-0 z-30 flex flex-col items-center px-6 sm:px-16 pointer-events-none ${
                isTouchDevice ? 'top-3 sm:top-4' : 'bottom-6'
              }`}
            >
              <div className="w-full max-w-xl">
                <div className="flex items-baseline justify-between mb-1 drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]">
                  <div className="flex items-baseline gap-2">
                    <span className="text-sm sm:text-base font-black text-white">
                      {hud.bossNameAr}
                    </span>
                    <span className="text-[11px] text-neutral-300 hidden sm:inline">
                      {hud.bossTitleAr}
                    </span>
                  </div>
                  <span className="text-[11px] font-bold text-amber-300">
                    {hud.bossEnraged
                      ? 'غضب أخير'
                      : `المرحلة ${hud.bossPhase}`}
                  </span>
                </div>
                <div className="h-2.5 w-full bg-black/80 border border-white/25 overflow-hidden">
                  <div
                    className={`h-full transition-all duration-150 ${
                      hud.bossEnraged
                        ? 'bg-gradient-to-l from-amber-400 to-red-600'
                        : 'bg-gradient-to-l from-[#c81e30] to-[#ff4d5c]'
                    }`}
                    style={{ width: `${Math.max(0, (hud.bossHp / hud.bossMaxHp) * 100)}%` }}
                  />
                </div>
                {/* Posture meter */}
                <div className="mt-1 h-1.5 w-4/5 mx-auto bg-black/75 overflow-hidden">
                  <div
                    className={`h-full transition-all duration-100 ${
                      hud.bossPostureBroken ? 'bg-red-500' : 'bg-amber-300'
                    }`}
                    style={{ width: `${Math.min(100, (hud.bossPosture / hud.bossMaxPosture) * 100)}%` }}
                  />
                </div>
              </div>
            </div>
          )}

          {/* Keyboard tiny legend on desktop only */}
          {!isTouchDevice && (
            <div className="absolute bottom-2 right-3 z-20 flex items-center gap-3 text-[11px] text-neutral-300/75 pointer-events-none">
              <span>A/D حركة</span>
              <span>·</span>
              <span>W قفز</span>
              <span>·</span>
              <span>J هجوم (مطوّل للشحن)</span>
              <span>·</span>
              <span>K ردّ</span>
              <span>·</span>
              <span>L اندفاع</span>
              <span>·</span>
              <span>I قاضية</span>
              <span>·</span>
              <span>Q شفاء</span>
            </div>
          )}

          {/* TOUCH CONTROLS (Mobile / Tablet ergonomic layout) */}
          {isTouchDevice && (
            <>
              {/* Left side: Floating Joystick Zone */}
              <div
                onPointerDown={handleJoyStart}
                onPointerMove={handleJoyMove}
                onPointerUp={handleJoyEnd}
                onPointerCancel={handleJoyEnd}
                className="absolute bottom-0 left-0 w-[44%] h-[62%] z-30 touch-none"
              >
                {joyVisual.active && (
                  <>
                    <div
                      className="absolute w-24 h-24 -ml-12 -mt-12 rounded-full border-2 border-white/30 bg-black/25 pointer-events-none"
                      style={{ left: joyVisual.ox, top: joyVisual.oy }}
                    />
                    <div
                      className="absolute w-11 h-11 -ml-[22px] -mt-[22px] rounded-full bg-white/75 shadow-lg pointer-events-none"
                      style={{ left: joyVisual.ox + joyVisual.dx, top: joyVisual.oy + joyVisual.dy }}
                    />
                  </>
                )}
                {!joyVisual.active && (
                  <div className="absolute bottom-7 left-7 w-20 h-20 rounded-full border border-dashed border-white/25 flex items-center justify-center text-[10px] font-bold text-white/40 pointer-events-none">
                    حركة
                  </div>
                )}
              </div>

              {/* Right side: Ergonomic Combat Arc */}
              <div className="absolute bottom-4 right-4 z-30 w-[230px] h-[190px] pointer-events-none">
                {/* Ougi (Ultimate) - Lights up gold at 100% */}
                <button
                  type="button"
                  onPointerDown={() => engineRef.current?.pressOugi()}
                  className={`pointer-events-auto absolute top-0 left-8 w-14 h-14 rounded-full flex flex-col items-center justify-center border-2 transition active:scale-90 ${
                    hud.focus >= 100
                      ? 'bg-amber-400/90 border-yellow-100 text-black shadow-[0_0_22px_rgba(255,216,94,0.8)]'
                      : 'bg-black/45 border-white/15 text-white/35'
                  }`}
                >
                  <Sparkles size={18} />
                  <span className="text-[9px] font-black">قاضية</span>
                </button>

                {/* Heal flask */}
                <button
                  type="button"
                  onPointerDown={() => engineRef.current?.pressHeal()}
                  className={`pointer-events-auto absolute top-14 left-0 w-12 h-12 rounded-full flex flex-col items-center justify-center border transition active:scale-90 ${
                    hud.flasks > 0
                      ? 'bg-emerald-600/75 border-emerald-200/70 text-white'
                      : 'bg-black/40 border-white/15 text-white/30'
                  }`}
                >
                  <span className="text-xs font-black tabular-nums">{hud.flasks}</span>
                  <span className="text-[8px] font-bold">شفاء</span>
                </button>

                {/* Jump */}
                <button
                  type="button"
                  onPointerDown={() => engineRef.current?.pressJump()}
                  onPointerUp={() => engineRef.current?.releaseJump()}
                  className="pointer-events-auto absolute top-2 right-2 w-14 h-14 rounded-full bg-black/55 border border-white/30 text-white flex flex-col items-center justify-center active:scale-90"
                >
                  <span className="text-sm font-black">↑</span>
                  <span className="text-[9px] font-bold">قفز</span>
                </button>

                {/* Dash */}
                <button
                  type="button"
                  onPointerDown={() => engineRef.current?.pressDash()}
                  className="pointer-events-auto absolute bottom-0 left-12 w-14 h-14 rounded-full bg-sky-500/35 border border-sky-200/55 text-white flex flex-col items-center justify-center active:scale-90"
                >
                  <Wind size={18} />
                  <span className="text-[9px] font-bold">اندفاع</span>
                </button>

                {/* Parry */}
                <button
                  type="button"
                  onPointerDown={() => engineRef.current?.pressParry()}
                  className="pointer-events-auto absolute bottom-14 right-16 w-16 h-16 rounded-full bg-amber-500/35 border-2 border-amber-200/75 text-amber-50 flex flex-col items-center justify-center active:scale-90"
                >
                  <Shield size={20} />
                  <span className="text-[10px] font-black">ردّ</span>
                </button>

                {/* Primary Attack / Hold to Charge */}
                <button
                  type="button"
                  onPointerDown={() => engineRef.current?.pressAttack()}
                  onPointerUp={() => engineRef.current?.releaseAttack()}
                  onPointerCancel={() => engineRef.current?.releaseAttack()}
                  className="pointer-events-auto absolute bottom-1 right-0 w-20 h-20 rounded-full bg-[#d62839]/85 border-2 border-rose-200/80 text-white flex flex-col items-center justify-center active:scale-90 shadow-lg"
                >
                  <Swords size={24} />
                  <span className="text-[10px] font-black">هجوم</span>
                </button>
              </div>
            </>
          )}
        </>
      )}

      {/* TITLE MENU (Floating over Live Sumi-e Canvas) */}
      {hud?.phase === 'menu' && (
        <div className="absolute inset-0 z-20 flex flex-col justify-between p-5 sm:p-8 bg-gradient-to-t from-black/80 via-black/35 to-black/45 overflow-y-auto">
          {/* Top-right compact shards & best rank */}
          <div className="flex justify-end items-center gap-4 text-xs font-bold text-neutral-200">
            <span className="tabular-nums text-amber-300">شظايا الحبر: {save.inkShards}</span>
            {save.bestRank && (
              <>
                <span aria-hidden="true" className="text-white/30">·</span>
                <span>أفضل تصنيف: {save.bestRank}</span>
              </>
            )}
          </div>

          {/* Center Title + Ascension Selector + Action */}
          <div className="my-auto max-w-2xl mx-auto w-full flex flex-col items-center text-center">
            <p className="text-xs font-bold tracking-[0.2em] text-amber-300/90 mb-2">
              5 محطات · 5 مستويات صعود
            </p>
            <h1 className="text-4xl sm:text-6xl font-black text-[#f8f3e8] drop-shadow-[0_4px_20px_rgba(0,0,0,0.9)]">
              نصل السراب
            </h1>
            <p className="mt-2 text-sm text-neutral-200/90 max-w-md leading-relaxed">
              اقرأ الومضة البيضاء للردّ والقرمزية للتفادي. اكسر توازن الزعماء، تعلّم الأنماط، وافتح العرش الخامس.
            </p>

            {/* Ascension Tier Selector (I..V) */}
            <div className="mt-6 flex items-center gap-2 flex-wrap justify-center">
              {ASCENSIONS.map((asc) => {
                const locked = asc.level > save.unlockedAscension;
                const active = selectedAscension === asc.level;
                return (
                  <button
                    key={asc.level}
                    type="button"
                    disabled={locked}
                    onClick={() => setSelectedAscension(asc.level)}
                    className={`min-w-[54px] h-11 px-3 flex items-center justify-center gap-1.5 border font-black text-sm transition whitespace-nowrap ${
                      locked
                        ? 'bg-black/40 border-white/10 text-neutral-500 cursor-not-allowed'
                        : active
                          ? 'bg-[#e23b49] border-rose-200 text-white cursor-pointer'
                          : 'bg-black/55 border-white/20 text-neutral-200 hover:border-white/50 cursor-pointer'
                    }`}
                  >
                    {locked ? <Lock size={13} /> : null}
                    <span>{asc.numeral}</span>
                  </button>
                );
              })}
            </div>

            {/* Selected Ascension brief details */}
            <div className="mt-3 max-w-lg text-xs text-neutral-200/90 space-y-1">
              <div className="font-black text-amber-200">
                المستوى {activeAscDef.numeral}: {activeAscDef.nameAr} — {activeAscDef.visualShiftAr}
              </div>
              <div className="text-neutral-300">
                {activeAscDef.changesAr.join(' · ')}
              </div>
            </div>

            {/* Primary CTA */}
            <button
              type="button"
              onClick={() => engineRef.current?.startCampaign(selectedAscension)}
              className="mt-6 min-h-[48px] px-10 py-3 bg-[#f6f1e6] hover:bg-white text-[#0d0d10] font-black text-base flex items-center gap-2.5 transition cursor-pointer shadow-2xl"
            >
              <Play size={18} className="fill-current" />
              <span>ابدأ الرحلة</span>
            </button>

            {/* Secondary Mode Buttons */}
            <div className="mt-4 flex items-center gap-5 text-sm font-bold text-neutral-200">
              <button
                type="button"
                onClick={() => {
                  setDojoAscension(selectedAscension);
                  engineRef.current?.setPhase('dojo_select');
                }}
                className="hover:text-amber-300 transition underline underline-offset-4 cursor-pointer"
              >
                قاعة التدريب
              </button>
              <span aria-hidden="true" className="text-white/25">·</span>
              <button
                type="button"
                onClick={() => engineRef.current?.setPhase('mastery')}
                className="hover:text-amber-300 transition underline underline-offset-4 cursor-pointer"
              >
                سجل الإتقان والأختام
              </button>
            </div>
          </div>

          {/* Bottom Station Progress Strip */}
          <div className="flex items-center justify-center gap-3 flex-wrap text-[11px] text-neutral-400">
            {STATIONS.map((st, idx) => (
              <span key={st.id} className="flex items-center gap-3">
                <span>{st.nameAr}</span>
                {idx < STATIONS.length - 1 && <span aria-hidden="true">→</span>}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* PAUSE OVERLAY */}
      {hud?.phase === 'paused' && (
        <div className="absolute inset-0 z-40 bg-black/80 backdrop-blur-sm flex items-center justify-center p-6">
          <div className="w-full max-w-sm border border-white/15 bg-[#0e0f13] p-6 text-center space-y-5">
            <h2 className="text-2xl font-black text-[#f8f3e8]">إيقاف مؤقت</h2>
            <p className="text-xs text-neutral-400">
              {hud.stationNameAr} · المستوى {ASCENSIONS[hud.ascension - 1].numeral} · {formatTime(hud.runTimeSec)}
            </p>
            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => engineRef.current?.togglePause()}
                className="min-h-[44px] bg-[#f6f1e6] text-black font-black text-sm cursor-pointer"
              >
                استئناف القتال
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.startCampaign(hud.ascension)}
                className="min-h-[44px] border border-white/20 text-neutral-100 font-bold text-sm cursor-pointer"
              >
                إعادة المحاولة
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.setPhase('menu')}
                className="min-h-[44px] text-neutral-400 hover:text-white font-bold text-sm cursor-pointer"
              >
                العودة للقائمة
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SHRINE BETWEEN STATIONS */}
      {hud?.phase === 'shrine' && hud.shrineChoice && (
        <div className="absolute inset-0 z-40 bg-black/85 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-3xl border border-amber-300/25 bg-[#0d0e12] p-5 sm:p-7 space-y-5">
            <div className="text-center">
              <p className="text-xs font-bold text-amber-300">ضريح ما بين المحطات</p>
              <h2 className="text-2xl font-black text-[#f8f3e8] mt-1">اختر ختمك للمحطة التالية</h2>
              <p className="text-xs text-neutral-400 mt-1">
                {hud.shrineChoice.canHeal
                  ? `سيُستعاد +${hud.shrineChoice.healAmount} صحة عند المتابعة`
                  : 'المستوى الخامس: لا استشفاء تلقائي عند الأضرحة'}
              </p>
            </div>

            {/* 3 Seals */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {hud.shrineChoice.seals.map((seal) => {
                const sm = SCHOOL_META[seal.school];
                const selected = selectedSealId === seal.id;
                return (
                  <button
                    key={seal.id}
                    type="button"
                    onClick={() => setSelectedSealId(seal.id)}
                    className={`p-4 text-right border transition cursor-pointer flex flex-col gap-2 ${
                      selected
                        ? 'border-amber-300 bg-amber-400/12'
                        : 'border-white/15 bg-white/[0.03] hover:border-white/35'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className={`text-xs font-bold flex items-center gap-1.5 ${sm.color}`}>
                        {sm.icon}
                        {sm.label}
                      </span>
                      <span className="text-[11px] text-neutral-400">
                        {seal.rarity === 'mythic' ? 'أسطوري' : seal.rarity === 'rare' ? 'نادر' : 'أساسي'}
                      </span>
                    </div>
                    <h3 className="text-base font-black text-white">{seal.nameAr}</h3>
                    <p className="text-xs text-neutral-300 leading-relaxed">{seal.descAr}</p>
                  </button>
                );
              })}
            </div>

            {/* Active synergies */}
            {hud.activeSynergies.length > 0 && (
              <div className="text-xs text-amber-200 border-t border-white/10 pt-3">
                التآزرات المفعّلة: {hud.activeSynergies.map((s) => `${s.nameAr} (${s.descAr})`).join(' · ')}
              </div>
            )}

            {/* Route Selection + Confirm */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-2 border-t border-white/10">
              {hud.shrineChoice.eliteRouteUnlocked && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setChooseElite(false)}
                    className={`px-3.5 py-2 text-xs font-bold border cursor-pointer ${
                      !chooseElite ? 'bg-white text-black border-white' : 'border-white/20 text-neutral-300'
                    }`}
                  >
                    المسار القياسي
                  </button>
                  <button
                    type="button"
                    onClick={() => setChooseElite(true)}
                    className={`px-3.5 py-2 text-xs font-bold border cursor-pointer ${
                      chooseElite ? 'bg-[#e23b49] text-white border-rose-300' : 'border-white/20 text-neutral-300'
                    }`}
                  >
                    مسار النخبة (أصعب)
                  </button>
                </div>
              )}

              <button
                type="button"
                disabled={!selectedSealId}
                onClick={() => selectedSealId && engineRef.current?.selectShrineSeal(selectedSealId, chooseElite)}
                className="min-h-[44px] px-7 bg-amber-300 hover:bg-amber-200 disabled:opacity-40 text-black font-black text-sm cursor-pointer"
              >
                متابعة إلى {STATIONS[hud.shrineChoice.nextStationIndex]?.nameAr}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DOJO BOSS PRACTICE */}
      {hud?.phase === 'dojo_select' && (
        <div className="absolute inset-0 z-30 bg-black/82 backdrop-blur-md p-6 pt-16 overflow-y-auto">
          <div className="max-w-4xl mx-auto space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b border-white/15 pb-4">
              <div>
                <h2 className="text-2xl font-black text-[#f8f3e8]">قاعة التدريب</h2>
                <p className="text-xs text-neutral-400 mt-1">
                  تدرّب على أنماط أي زعيم واجهته سابقاً دون إعادة المحطات الخمس.
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                {ASCENSIONS.map((asc) => {
                  const locked = asc.level > save.unlockedAscension;
                  return (
                    <button
                      key={asc.level}
                      type="button"
                      disabled={locked}
                      onClick={() => setDojoAscension(asc.level)}
                      className={`px-3 py-1.5 text-xs font-black border ${
                        locked
                          ? 'border-white/10 text-neutral-600 cursor-not-allowed'
                          : dojoAscension === asc.level
                            ? 'bg-amber-300 text-black border-amber-200 cursor-pointer'
                            : 'border-white/20 text-neutral-200 cursor-pointer'
                      }`}
                    >
                      {asc.numeral}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {BOSS_ORDER.map((bId) => {
                const meta = BOSS_META[bId];
                const rec = save.bosses[bId];
                const locked = !rec?.unlockedDojo;
                return (
                  <button
                    key={bId}
                    type="button"
                    disabled={locked}
                    onClick={() => engineRef.current?.startDojoBoss(bId, dojoAscension)}
                    className={`p-4 text-right border transition flex flex-col gap-2 ${
                      locked
                        ? 'border-white/10 bg-black/40 text-neutral-500 cursor-not-allowed'
                        : 'border-white/20 bg-white/[0.04] hover:border-amber-300 cursor-pointer'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-neutral-400">
                        {meta.secret ? 'مواجهة سرية' : `المحطة ${meta.stationIndex + 1}`}
                      </span>
                      {locked ? <Lock size={14} /> : rec.noHitAscensions.length > 0 ? <Trophy size={14} className="text-amber-300" /> : null}
                    </div>
                    <div className="text-lg font-black text-white">{locked ? 'غير مكتشف بعد' : meta.nameAr}</div>
                    <div className="text-xs text-neutral-400">
                      {locked
                        ? 'صِل إلى هذا الزعيم في الحملة لفتحه للتدريب'
                        : `${meta.titleAr} · انتصارات: ${rec.wins}`}
                    </div>
                    {!locked && rec.bestTimeSec !== null && (
                      <div className="text-[11px] font-mono tabular-nums text-amber-300">
                        أسرع وقت: {formatTime(rec.bestTimeSec)}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* MASTERY LOG & PERMANENT INK-SHARD UPGRADES */}
      {hud?.phase === 'mastery' && (
        <div className="absolute inset-0 z-30 bg-black/85 backdrop-blur-md p-6 pt-16 overflow-y-auto">
          <div className="max-w-4xl mx-auto space-y-7 pb-10">
            <div className="flex items-end justify-between border-b border-white/15 pb-4">
              <div>
                <h2 className="text-2xl font-black text-[#f8f3e8]">سجل الإتقان والأختام الدائمة</h2>
                <p className="text-xs text-neutral-400 mt-1">
                  المحاولات: {save.totalRuns} · الانتصارات: {save.totalWins} · أفضل مستوى مختوم: {save.bestAscensionCleared}/5
                </p>
              </div>
              <div className="text-right">
                <div className="text-[11px] text-neutral-400">شظايا الحبر المتاحة</div>
                <div className="text-2xl font-black tabular-nums text-amber-300">{save.inkShards}</div>
              </div>
            </div>

            {/* Permanent Upgrades */}
            <div className="space-y-3">
              <h3 className="text-sm font-black text-neutral-200">تطويرات دائمة (تُحفظ لكل المحاولات)</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {PERMANENT_UPGRADES.map((u) => {
                  const lvl = save.upgrades[u.id] || 0;
                  const maxed = lvl >= u.maxLevel;
                  const cost = u.baseCost + lvl * u.costStep;
                  const canAfford = save.inkShards >= cost && !maxed;
                  return (
                    <div key={u.id} className="p-4 border border-white/15 bg-white/[0.03] flex flex-col gap-2">
                      <div className="flex items-center justify-between">
                        <span className="font-black text-white text-sm">{u.nameAr}</span>
                        <span className="text-xs font-mono tabular-nums text-amber-300">
                          {lvl}/{u.maxLevel}
                        </span>
                      </div>
                      <p className="text-xs text-neutral-400">{u.descAr} ({u.perLevelLabel})</p>
                      <button
                        type="button"
                        disabled={!canAfford}
                        onClick={() => engineRef.current?.purchaseUpgrade(u.id)}
                        className={`mt-2 min-h-[38px] text-xs font-black transition ${
                          maxed
                            ? 'bg-emerald-500/15 text-emerald-300 cursor-default'
                            : canAfford
                              ? 'bg-amber-300 hover:bg-amber-200 text-black cursor-pointer'
                              : 'bg-white/5 text-neutral-500 cursor-not-allowed'
                        }`}
                      >
                        {maxed ? 'مكتمل' : `تطوير (${cost} شظية)`}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Ascension Clears */}
            <div className="space-y-3">
              <h3 className="text-sm font-black text-neutral-200">المستويات الخمسة</h3>
              <div className="divide-y divide-white/10 border border-white/15">
                {ASCENSIONS.map((asc) => {
                  const c = save.ascensionClears[asc.level];
                  return (
                    <div key={asc.level} className="p-3.5 flex items-center justify-between gap-4 text-sm">
                      <div>
                        <span className="font-black text-white">المستوى {asc.numeral} — {asc.nameAr}</span>
                        <p className="text-xs text-neutral-400">{asc.shortDescAr}</p>
                      </div>
                      <div className="text-xs font-bold tabular-nums text-left shrink-0">
                        {c?.wins ? (
                          <span className="text-emerald-300">
                            {c.noHit ? 'بدون ضربة · ' : ''}
                            مختوم ({c.wins}) · {c.bestTimeSec !== null ? formatTime(c.bestTimeSec) : ''}
                          </span>
                        ) : (
                          <span className="text-neutral-500">لم يُختم بعد</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* DEATH LESSON SCREEN */}
      {hud?.phase === 'dead' && (
        <div className="absolute inset-0 z-40 bg-black/88 backdrop-blur-sm flex items-center justify-center p-5">
          <div className="w-full max-w-lg border border-rose-500/35 bg-[#100a0c] p-6 sm:p-8 text-center space-y-5">
            <div>
              <p className="text-xs font-bold text-rose-400">سقط النصل — لكن المعرفة باقية</p>
              <h2 className="text-3xl font-black text-[#f8f3e8] mt-1">انتهت المحاولة</h2>
            </div>

            <div className="grid grid-cols-3 gap-3 border-y border-white/10 py-4 text-center">
              <div>
                <div className="text-[11px] text-neutral-400">المحطة</div>
                <div className="text-base font-black text-white">{hud.stationIndex + 1}/5</div>
              </div>
              <div>
                <div className="text-[11px] text-neutral-400">دقة الردّ</div>
                <div className="text-base font-black tabular-nums text-amber-300">{parryRate}%</div>
              </div>
              <div>
                <div className="text-[11px] text-neutral-400">شظايا مكتسبة</div>
                <div className="text-base font-black tabular-nums text-emerald-300">+{hud.shardsEarnedThisRun}</div>
              </div>
            </div>

            <div className="text-right bg-white/[0.04] border border-white/10 p-4 space-y-1.5">
              <div className="text-xs font-black text-rose-300">
                السبب: {hud.deathKillerAr} ({hud.deathAttackAr})
              </div>
              <p className="text-xs text-neutral-200 leading-relaxed">
                {hud.deathHintAr}
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                onClick={() => engineRef.current?.startCampaign(hud.ascension)}
                className="flex-1 min-h-[46px] bg-[#f6f1e6] hover:bg-white text-black font-black text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                <RotateCcw size={16} />
                <span>حاول مجدداً</span>
              </button>
              {hud.isBossActive && hud.activeBossId && (
                <button
                  type="button"
                  onClick={() => {
                    const bId = (hud.activeBossId || STATIONS[hud.stationIndex].bossId) as BossId;
                    engineRef.current?.startDojoBoss(bId, hud.ascension);
                  }}
                  className="flex-1 min-h-[46px] border border-amber-300/50 text-amber-200 hover:bg-amber-300/10 font-bold text-sm cursor-pointer"
                >
                  تدرّب على الزعيم
                </button>
              )}
              <button
                type="button"
                onClick={() => engineRef.current?.setPhase('menu')}
                className="min-h-[46px] px-4 text-neutral-400 hover:text-white font-bold text-sm cursor-pointer"
              >
                القائمة
              </button>
            </div>
          </div>
        </div>
      )}

      {/* VICTORY SCREEN */}
      {hud?.phase === 'victory' && (
        <div className="absolute inset-0 z-40 bg-black/88 backdrop-blur-sm flex items-center justify-center p-5">
          <div className="w-full max-w-lg border border-amber-300/45 bg-[#0e0c0a] p-6 sm:p-8 text-center space-y-5">
            <div>
              <p className="text-xs font-bold text-amber-300">
                {hud.secretDefeated
                  ? 'انحنى العرش الخامس أمام نصلك!'
                  : hud.mode === 'dojo'
                    ? 'إتقان قاعة التدريب'
                    : `اكتمل المستوى ${ASCENSIONS[hud.ascension - 1].numeral}`}
              </p>
              <h2 className="text-4xl font-black text-[#f8f3e8] mt-1">
                {hud.victoryRank}
              </h2>
              {hud.noHitRun && (
                <p className="text-xs font-black text-amber-300 mt-1">وسام بدون أي ضربة (No-Hit)</p>
              )}
            </div>

            <div className="grid grid-cols-3 gap-3 border-y border-white/10 py-4">
              <div>
                <div className="text-[11px] text-neutral-400">الوقت</div>
                <div className="text-base font-black font-mono tabular-nums text-white">{formatTime(hud.runTimeSec)}</div>
              </div>
              <div>
                <div className="text-[11px] text-neutral-400">الردّ المثالي</div>
                <div className="text-base font-black tabular-nums text-amber-300">{hud.parriesSuccess}</div>
              </div>
              <div>
                <div className="text-[11px] text-neutral-400">شظايا الحبر</div>
                <div className="text-base font-black tabular-nums text-emerald-300">+{hud.shardsEarnedThisRun}</div>
              </div>
            </div>

            {hud.unlockedNewAscension && (
              <div className="p-3 border border-amber-300/40 bg-amber-400/10 text-sm font-black text-amber-200">
                فُتح المستوى {ASCENSIONS[hud.unlockedNewAscension - 1].numeral}: {ASCENSIONS[hud.unlockedNewAscension - 1].nameAr}
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-2.5">
              {hud.unlockedNewAscension ? (
                <button
                  type="button"
                  onClick={() => engineRef.current?.startCampaign(hud.unlockedNewAscension as 1 | 2 | 3 | 4 | 5)}
                  className="flex-1 min-h-[46px] bg-amber-300 hover:bg-amber-200 text-black font-black text-sm cursor-pointer"
                >
                  ادخل المستوى {ASCENSIONS[hud.unlockedNewAscension - 1].numeral}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => engineRef.current?.startCampaign(hud.ascension)}
                  className="flex-1 min-h-[46px] bg-[#f6f1e6] text-black font-black text-sm cursor-pointer"
                >
                  جولة جديدة
                </button>
              )}
              <button
                type="button"
                onClick={handleShareAchievement}
                className="min-h-[46px] px-4 border border-white/25 text-white hover:bg-white/10 font-bold text-sm flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Share2 size={15} />
                <span>مشاركة</span>
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.setPhase('menu')}
                className="min-h-[46px] px-4 text-neutral-400 hover:text-white font-bold text-sm cursor-pointer"
              >
                القائمة
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

import { useState, useEffect } from 'react';
import {
  Tv,
  Monitor,
  Tablet,
  Smartphone,
  Laptop,
  RotateCw,
  PanelBottom,
  Gamepad2,
  Maximize2,
  Sparkles,
  Check,
} from 'lucide-react';
import { useDeviceDisplay } from '../hooks/useDeviceDisplay';
import {
  DeviceDisplayOverride,
  DISPLAY_PREFS_CHANGED_EVENT,
  DisplayPreferences,
  getDisplayPreferences,
  NavBarBehaviorMode,
  setDisplayPreferences,
  TvFocusMode,
  TvOverscanMode,
} from '../utils/appPreferences';
import type { DeviceFormFactor, TvOsPlatform } from '../utils/viewportMetrics';

function formatDeviceLabel(formFactor: DeviceFormFactor): string {
  switch (formFactor) {
    case 'foldable-cover':
      return 'شاشة غلاف قابلة للطي';
    case 'phone':
      return 'هاتف ذكي';
    case 'foldable-unfolded':
      return 'جهاز قابل للطي مفتوح';
    case 'tablet-compact':
      return 'تابلت مدمج (7–8 بوصة)';
    case 'tablet':
      return 'تابلت قياسي (9–11 بوصة)';
    case 'tablet-large':
      return 'تابلت كبير / برو (12+ بوصة)';
    case 'laptop':
      return 'لابتوب';
    case 'desktop':
      return 'شاشة كمبيوتر مكتبي';
    case 'large-display':
      return 'شاشة عرض كبيرة (2K / 4K)';
    case 'tv':
      return 'تلفاز ذكي / شاشة عرض';
    default:
      return 'تلقائي';
  }
}

function formatTvPlatform(platform: TvOsPlatform): string {
  switch (platform) {
    case 'android-tv':
      return 'Android TV';
    case 'google-tv':
      return 'Google TV';
    case 'fire-tv':
      return 'Amazon Fire TV';
    case 'tizen':
      return 'Samsung Tizen TV';
    case 'webos':
      return 'LG webOS TV';
    case 'vidaa':
      return 'VIDAA / Hisense TV';
    case 'nettv':
      return 'Smart TV / HbbTV';
    case 'console':
      return 'منصة ألعاب على التلفاز';
    case 'generic-tv':
      return 'شاشة تلفاز / تحكم عن بُعد';
    default:
      return '';
  }
}

export default function DisplayDeviceControls() {
  const display = useDeviceDisplay();
  const [prefs, setPrefs] = useState<DisplayPreferences>(() => getDisplayPreferences());

  useEffect(() => {
    const syncPrefs = () => setPrefs(getDisplayPreferences());
    window.addEventListener(DISPLAY_PREFS_CHANGED_EVENT, syncPrefs);
    return () => window.removeEventListener(DISPLAY_PREFS_CHANGED_EVENT, syncPrefs);
  }, []);

  const updatePrefs = (patch: Partial<DisplayPreferences>) => {
    const next = setDisplayPreferences(patch);
    setPrefs(next);
  };

  const deviceOptions: {
    id: DeviceDisplayOverride;
    label: string;
    icon: typeof Smartphone;
  }[] = [
    { id: 'auto', label: 'تلقائي', icon: Sparkles },
    { id: 'phone', label: 'هاتف', icon: Smartphone },
    { id: 'tablet', label: 'تابلت', icon: Tablet },
    { id: 'desktop', label: 'حاسوب', icon: Laptop },
    { id: 'tv', label: 'تلفاز TV', icon: Tv },
  ];

  const barOptions: {
    id: NavBarBehaviorMode;
    label: string;
    desc: string;
  }[] = [
    {
      id: 'always-visible',
      label: 'ثابت لا يختفي',
      desc: 'يبقي البار العلوي والسفلي وجميع الأزرار ظاهرة باستمرار أثناء التمرير على الهاتف وكافة الأجهزة',
    },
    {
      id: 'adaptive',
      label: 'ذكي ومستقر',
      desc: 'يتحول لشريط علوي بالتلفاز وجانبي بالتابلت والهاتف الأفقي مع إبقاء جميع الأشرطة ظاهرة دون اختفاء',
    },
    {
      id: 'auto-hide',
      label: 'إخفاء عند التمرير',
      desc: 'اختياري للهاتف العمودي فقط: يخفي الأشرطة والأزرار عند التمرير لأسفل ويظهرها عند التمرير لأعلى',
    },
  ];

  const overscanOptions: { id: TvOverscanMode; label: string }[] = [
    { id: 'auto', label: 'تلقائي' },
    { id: 'none', label: 'بدون هامش' },
    { id: 'compact', label: 'هامش خفيف' },
    { id: 'standard', label: 'هامش واسع' },
  ];

  const focusOptions: { id: TvFocusMode; label: string }[] = [
    { id: 'auto', label: 'تلقائي مع الريموت' },
    { id: 'always', label: 'إطار تحديد دائم' },
    { id: 'off', label: 'إيقاف' },
  ];

  const tvOsLabel = formatTvPlatform(display.tvOsPlatform);
  const DetectedIcon = display.isTv
    ? Tv
    : display.isLargeDisplay || display.formFactor === 'desktop'
    ? Monitor
    : display.isLaptop
    ? Laptop
    : display.isTablet || display.isUnfoldedFoldable
    ? Tablet
    : Smartphone;

  return (
    <section className="bg-[#101016] border border-white/[0.08] rounded-2xl p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] pb-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-sky-500/12 border border-sky-500/25 flex items-center justify-center text-sky-400 shrink-0">
            <DetectedIcon size={18} />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-black text-white">الشاشة، التدوير، وشريط التنقل والريموت</h2>
            <p className="text-[11px] text-neutral-400 mt-0.5">
              تكييف الواجهة للهاتف، التابلت، اللابتوب، شاشات الكمبيوتر، والتلفاز الذكي
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 text-[11px] font-black text-neutral-300 bg-[#08080c] border border-white/[0.08] rounded-xl px-3 py-1.5 tabular-nums">
          <RotateCw size={13} className="text-sky-400 shrink-0" />
          <span>{display.orientation === 'landscape' ? 'أفقي' : 'عمودي'}</span>
          <span className="text-neutral-600">•</span>
          <span dir="ltr">
            {display.viewportWidth}×{display.viewportHeight}
          </span>
          <span className="text-neutral-600">•</span>
          <span dir="ltr">{display.rotationAngle}°</span>
        </div>
      </div>

      {/* Live Hardware Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <div className="bg-[#08080c] border border-white/[0.06] rounded-xl px-3.5 py-2.5">
          <div className="text-[10px] font-bold text-neutral-500">الشاشة المكتشفة حالياً</div>
          <div className="text-xs font-black text-white mt-0.5 truncate">
            {formatDeviceLabel(display.detectedFormFactor)}
          </div>
        </div>
        <div className="bg-[#08080c] border border-white/[0.06] rounded-xl px-3.5 py-2.5">
          <div className="text-[10px] font-bold text-neutral-500">تخطيط الواجهة النشط</div>
          <div className="text-xs font-black text-sky-300 mt-0.5 truncate">
            {formatDeviceLabel(display.formFactor)}
            {display.isLandscapePhone ? ' (وضع أفقي مدمج)' : ''}
          </div>
        </div>
        <div className="bg-[#08080c] border border-white/[0.06] rounded-xl px-3.5 py-2.5">
          <div className="text-[10px] font-bold text-neutral-500">طريقة الإدخال والمنصة</div>
          <div className="text-xs font-black text-amber-300 mt-0.5 truncate">
            {tvOsLabel ||
              (display.isRemoteMode
                ? 'ريموت / لوحة مفاتيح'
                : display.isTouchDevice
                ? 'لمس + تدوير تلقائي'
                : 'ماوس ولوحة مفاتيح')}
          </div>
        </div>
      </div>

      {/* Device Display Mode Override */}
      <div className="space-y-2">
        <div className="flex items-center gap-1.5 text-xs font-black text-white">
          <Monitor size={14} className="text-purple-400" />
          <span>نمط عرض الجهاز</span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          {deviceOptions.map((opt) => {
            const Icon = opt.icon;
            const active = prefs.deviceOverride === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => updatePrefs({ deviceOverride: opt.id })}
                className={`min-h-[44px] px-2.5 py-2 rounded-xl border text-xs font-black flex items-center justify-center gap-1.5 transition cursor-pointer ${
                  active
                    ? 'bg-[#FF1744] border-[#FF1744] text-white shadow-md'
                    : 'bg-[#08080c] border-white/[0.07] text-neutral-300 hover:text-white hover:bg-white/[0.04]'
                }`}
              >
                <Icon size={15} className="shrink-0" />
                <span className="whitespace-nowrap">{opt.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Navigation Bar Visibility Behavior */}
      <div className="space-y-2">
        <div className="flex items-center gap-1.5 text-xs font-black text-white">
          <PanelBottom size={14} className="text-emerald-400" />
          <span>سلوك شريط التنقل والأزرار العلوية</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {barOptions.map((opt) => {
            const active = prefs.navBarBehavior === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => updatePrefs({ navBarBehavior: opt.id })}
                className={`p-3 rounded-xl border text-right transition cursor-pointer flex flex-col justify-between gap-1 ${
                  active
                    ? 'bg-emerald-500/12 border-emerald-500/45 text-white'
                    : 'bg-[#08080c] border-white/[0.07] text-neutral-300 hover:bg-white/[0.04]'
                }`}
              >
                <span className="text-xs font-black flex items-center justify-between gap-2">
                  <span>{opt.label}</span>
                  {active && (
                    <Check size={14} className="text-emerald-400 shrink-0" />
                  )}
                </span>
                <span className="text-[11px] text-neutral-400 leading-snug">{opt.desc}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* TV Remote Focus & Overscan Safe Area */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
        <div className="bg-[#08080c] border border-white/[0.06] rounded-xl p-3.5 space-y-2.5">
          <div className="flex items-center gap-1.5 text-xs font-black text-white">
            <Gamepad2 size={14} className="text-rose-400" />
            <span>تحديد التركيز للريموت ولوحة المفاتيح</span>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {focusOptions.map((opt) => {
              const active = prefs.tvFocusMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => updatePrefs({ tvFocusMode: opt.id })}
                  className={`min-h-[38px] px-2 rounded-lg text-[11px] font-black transition cursor-pointer ${
                    active
                      ? 'bg-[#FF1744] text-white'
                      : 'bg-white/[0.04] text-neutral-400 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="bg-[#08080c] border border-white/[0.06] rounded-xl p-3.5 space-y-2.5">
          <div className="flex items-center gap-1.5 text-xs font-black text-white">
            <Maximize2 size={14} className="text-amber-400" />
            <span>هوامش أمان حواف التلفاز (Overscan)</span>
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {overscanOptions.map((opt) => {
              const active = prefs.tvOverscan === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => updatePrefs({ tvOverscan: opt.id })}
                  className={`min-h-[38px] px-1.5 rounded-lg text-[11px] font-black transition cursor-pointer ${
                    active
                      ? 'bg-amber-500 text-black'
                      : 'bg-white/[0.04] text-neutral-400 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Concise Remote & Keyboard Control Guide */}
      <div className="bg-[#08080c] border border-white/[0.06] rounded-xl p-3.5 space-y-2">
        <div className="text-xs font-black text-white">اختصارات الريموت ولوحة المفاتيح المدعومة</div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-[11px] text-neutral-300">
          <div className="bg-white/[0.03] border border-white/[0.05] rounded-lg px-2.5 py-2">
            <span className="font-black text-white block">الأسهم (D-Pad)</span>
            <span className="text-neutral-400">التنقل بين القوائم والبطاقات</span>
          </div>
          <div className="bg-white/[0.03] border border-white/[0.05] rounded-lg px-2.5 py-2">
            <span className="font-black text-white block">OK / Enter / Play</span>
            <span className="text-neutral-400">فتح الأنمي أو تشغيل/إيقاف الفيديو</span>
          </div>
          <div className="bg-white/[0.03] border border-white/[0.05] rounded-lg px-2.5 py-2">
            <span className="font-black text-white block">يمين / يسار بالمشغل والقارئ</span>
            <span className="text-neutral-400">تقديم/تأخير 10ث أو تقليب صفحات المانجا</span>
          </div>
          <div className="bg-white/[0.03] border border-white/[0.05] rounded-lg px-2.5 py-2">
            <span className="font-black text-white block">Back / Esc / Return</span>
            <span className="text-neutral-400">رجوع سريع في جميع إصدارات TV</span>
          </div>
        </div>
      </div>
    </section>
  );
}

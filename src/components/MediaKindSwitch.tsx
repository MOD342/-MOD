import React from 'react';
import { Tv, BookOpen, Layers } from 'lucide-react';

interface BinaryMediaKindSwitchProps {
  value: 'anime' | 'manga';
  onChange: (next: 'anime' | 'manga') => void;
  iconOnly?: boolean;
  className?: string;
}

/**
 * Compact dual-icon switcher for shared Anime/Manga views:
 * displays crisp Tv & BookOpen icons and only expands the short label for the active kind
 * (or pure icons when iconOnly is set on narrow cutout viewports).
 */
export function MediaKindSwitch({
  value,
  onChange,
  iconOnly = false,
  className = '',
}: BinaryMediaKindSwitchProps) {
  return (
    <div
      role="group"
      aria-label="تبديل القسم بين الأنمي والمانجا"
      className={`inline-flex items-center bg-neutral-900 border border-neutral-800 rounded-xl p-0.5 shrink-0 ${className}`}
    >
      <button
        type="button"
        onClick={() => onChange('anime')}
        title="الأنمي"
        aria-label="الأنمي"
        aria-pressed={value === 'anime'}
        className={`min-h-[36px] min-w-[36px] ${
          value === 'anime' && !iconOnly ? 'px-2.5' : 'px-2'
        } rounded-lg text-[11px] font-black transition-all duration-200 cursor-pointer flex items-center justify-center gap-1 whitespace-nowrap ${
          value === 'anime'
            ? 'bg-purple-600 text-white shadow-sm'
            : 'text-neutral-400 hover:text-white'
        }`}
      >
        <Tv size={14} className="shrink-0" />
        {value === 'anime' && !iconOnly && <span>الأنمي</span>}
      </button>

      <button
        type="button"
        onClick={() => onChange('manga')}
        title="المانجا والمانهوا"
        aria-label="المانجا والمانهوا"
        aria-pressed={value === 'manga'}
        className={`min-h-[36px] min-w-[36px] ${
          value === 'manga' && !iconOnly ? 'px-2.5' : 'px-2'
        } rounded-lg text-[11px] font-black transition-all duration-200 cursor-pointer flex items-center justify-center gap-1 whitespace-nowrap ${
          value === 'manga'
            ? 'bg-amber-400 text-black shadow-sm'
            : 'text-neutral-400 hover:text-white'
        }`}
      >
        <BookOpen size={14} className="shrink-0" />
        {value === 'manga' && !iconOnly && <span>المانجا</span>}
      </button>
    </div>
  );
}

interface TriMediaFilterSwitchProps {
  value: 'all' | 'anime' | 'manga';
  onChange: (next: 'all' | 'anime' | 'manga') => void;
  counts?: { all?: number; anime?: number; manga?: number };
  className?: string;
}

/**
 * Compact 3-state icon-first filter switch (All / Anime / Manga) for History & Downloads.
 */
export function TriMediaFilterSwitch({
  value,
  onChange,
  counts,
  className = '',
}: TriMediaFilterSwitchProps) {
  const options: {
    id: 'all' | 'anime' | 'manga';
    label: string;
    Icon: typeof Layers;
    activeClass: string;
    count?: number;
  }[] = [
    {
      id: 'all',
      label: 'الكل',
      Icon: Layers,
      activeClass: 'bg-[#FF1744] text-white shadow-sm',
      count: counts?.all,
    },
    {
      id: 'anime',
      label: 'الأنمي',
      Icon: Tv,
      activeClass: 'bg-purple-600 text-white shadow-sm',
      count: counts?.anime,
    },
    {
      id: 'manga',
      label: 'المانجا',
      Icon: BookOpen,
      activeClass: 'bg-amber-400 text-black shadow-sm',
      count: counts?.manga,
    },
  ];

  return (
    <div
      role="group"
      aria-label="تصفية حسب النوع"
      className={`inline-flex items-center bg-[#111115] border border-white/10 rounded-xl p-1 gap-1 shrink-0 ${className}`}
    >
      {options.map(({ id, label, Icon, activeClass, count }) => {
        const active = value === id;
        return (
          <button
            key={id}
            type="button"
            onClick={() => onChange(id)}
            title={label}
            aria-label={label}
            aria-pressed={active}
            className={`min-h-[38px] min-w-[38px] px-2.5 rounded-lg text-[11px] font-black transition-all cursor-pointer flex items-center justify-center gap-1 whitespace-nowrap tabular-nums ${
              active ? activeClass : 'text-neutral-400 hover:text-white hover:bg-white/5'
            }`}
          >
            <Icon size={14} className="shrink-0" />
            {(active || id === 'all') && <span>{label}</span>}
            {typeof count === 'number' && (
              <span className={`text-[10px] font-mono ${active ? 'opacity-90' : 'opacity-65'}`}>
                {count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

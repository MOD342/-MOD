import React, { useEffect, useState } from 'react';

interface EditableNumberInputProps {
  value: number | string;
  onValueChange: (nextVal: number) => void;
  min?: number;
  max?: number;
  allowDecimal?: boolean;
  fallbackValue?: number;
  className?: string;
  placeholder?: string;
  ariaLabel?: string;
}

function normalizeDigits(raw: string): string {
  const arabicIndic = '٠١٢٣٤٥٦٧٨٩';
  const extArabicIndic = '۰۱۲۳۴۵۶۷۸۹';
  let out = '';
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    const idx1 = arabicIndic.indexOf(ch);
    if (idx1 !== -1) {
      out += String(idx1);
      continue;
    }
    const idx2 = extArabicIndic.indexOf(ch);
    if (idx2 !== -1) {
      out += String(idx2);
      continue;
    }
    if (ch === '٫' || ch === ',') {
      out += '.';
      continue;
    }
    out += ch;
  }
  return out;
}

export function EditableNumberInput({
  value,
  onValueChange,
  min,
  max,
  allowDecimal = false,
  fallbackValue,
  className = '',
  placeholder,
  ariaLabel,
}: EditableNumberInputProps) {
  const [draft, setDraft] = useState<string>(String(value ?? ''));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setDraft(String(value ?? ''));
    }
  }, [value, focused]);

  const clampNum = (num: number): number => {
    let n = num;
    if (typeof min === 'number' && n < min) n = min;
    if (typeof max === 'number' && n > max) n = max;
    return n;
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const normalized = normalizeDigits(e.target.value);
    const cleaned = allowDecimal
      ? normalized.replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1')
      : normalized.replace(/[^0-9]/g, '');
    setDraft(cleaned);

    if (cleaned === '' || cleaned === '.') return;
    const parsed = allowDecimal ? parseFloat(cleaned) : parseInt(cleaned, 10);
    if (!Number.isNaN(parsed)) {
      onValueChange(parsed);
    }
  };

  const handleBlur = () => {
    setFocused(false);
    const parsed = allowDecimal ? parseFloat(draft) : parseInt(draft, 10);
    if (Number.isNaN(parsed)) {
      const fb =
        typeof fallbackValue === 'number'
          ? fallbackValue
          : typeof min === 'number'
            ? min
            : 0;
      setDraft(String(fb));
      onValueChange(fb);
      return;
    }
    const clamped = clampNum(parsed);
    setDraft(String(clamped));
    onValueChange(clamped);
  };

  return (
    <input
      type="text"
      inputMode={allowDecimal ? 'decimal' : 'numeric'}
      dir="ltr"
      autoComplete="off"
      spellCheck={false}
      value={draft}
      onFocus={() => setFocused(true)}
      onChange={handleChange}
      onBlur={handleBlur}
      placeholder={placeholder}
      aria-label={ariaLabel}
      className={className}
    />
  );
}

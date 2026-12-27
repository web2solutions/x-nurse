'use client';

import { useUiSay } from '../../ui-locale';

import { useState } from 'react';
import { cn } from '../../cn';

/** A bounded number: the slider and the typed value stay the same. */
export function RangeField({
  id, name, value, defaultValue, min, max, step = 1, onChange, required, disabled, className,
  'data-testid': testId,
}: {
  id?: string;
  name?: string;
  value?: number;
  defaultValue?: number;
  min: number;
  max: number;
  step?: number;
  onChange?: (value: number) => void;
  required?: boolean;
  disabled?: boolean;
  className?: string;
  'data-testid'?: string;
}) {
  const say = useUiSay();
  const clamp = (next: number) => Math.min(max, Math.max(min, next));
  const [inner, setInner] = useState(defaultValue ?? min);
  const current = value ?? inner;
  const set = (next: number) => {
    const clamped = clamp(next);
    if (value === undefined) {
      setInner(clamped);
    }
    onChange?.(clamped);
  };
  return (
    <div className={cn('flex items-center gap-3', className)}>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={current}
        disabled={disabled}
        data-testid={testId}
        className="h-10 w-full accent-primary"
        onChange={(event) => set(Number(event.target.value))}
      />
      <input
        name={name}
        type="number"
        min={min}
        max={max}
        step={step}
        value={current}
        required={required}
        disabled={disabled}
        aria-label={say("Valor")}
        className="h-10 w-20 rounded-lg border border-input bg-surface px-2 text-sm"
        onChange={(event) => {
          const next = Number(event.target.value);
          if (Number.isFinite(next)) {
            set(next);
          }
        }}
      />
    </div>
  );
}

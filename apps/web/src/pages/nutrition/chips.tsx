import type { ReactNode } from 'react';
import { cn } from '@x-nurse/ui';

const chipFace = 'block rounded-full border border-border bg-card px-3.5 py-2 text-sm transition-colors hover:border-primary-text peer-checked:border-primary peer-checked:bg-primary peer-checked:font-medium peer-checked:text-primary-foreground peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus motion-reduce:transition-none';

/** One choice among a few, all visible, that works by mouse, touch, and arrow keys. */
export function Chips<Value extends string>({
  legend, name, options, value, onChange, quiet = false,
}: {
  legend: string;
  name: string;
  options: readonly { value: Value; label: ReactNode }[];
  value: Value;
  onChange: (value: Value) => void;
  /** The choice explains itself, so the legend is only for a screen reader. */
  quiet?: boolean;
}) {
  return (
    <fieldset>
      <legend className={quiet ? 'sr-only' : 'mb-2 text-sm text-muted'}>{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => (
          <label key={option.value} className="relative cursor-pointer" data-testid={`${name}-${option.value}`}>
            <input
              type="radio"
              className="peer sr-only"
              name={name}
              value={option.value}
              checked={option.value === value}
              onChange={() => onChange(option.value)}
            />
            <span className={chipFace}>{option.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** One of several answers that can be on at the same time. */
export function ToggleChip({ label, checked, onChange }: {
  label: string; checked: boolean; onChange: () => void;
}) {
  return (
    <label className="relative cursor-pointer">
      <input type="checkbox" className="peer absolute inset-0 z-10 m-0 size-full cursor-pointer opacity-0" checked={checked} onChange={onChange} />
      <span className={cn(chipFace, 'px-3 py-1.5')}>{label}</span>
    </label>
  );
}

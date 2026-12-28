import type { ReactNode } from 'react';
import type { EvolutionView } from '@x-nurse/contracts';
import { Card, cn } from '@x-nurse/ui';
import { FormatLocale } from '../../format';
import { dayText } from './amounts';

/** What every part of Evolução receives: the range, and the one chosen day (014/FR-021). */
export type PartProps = {
  view: EvolutionView;
  chosen: string;
  onChoose: (day: string) => void;
};

export function Section({
  title, note, actions, children, testId,
}: {
  title: string; note?: ReactNode; actions?: ReactNode; children: ReactNode; testId?: string;
}) {
  return (
    <Card className="p-4 sm:p-5">
      <section aria-label={title} data-testid={testId} className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <div className="min-w-0">
            <h2 className="text-base font-semibold">{title}</h2>
            {note === undefined ? null : <p className="mt-0.5 text-xs text-muted">{note}</p>}
          </div>
          {actions}
        </div>
        {children}
      </section>
    </Card>
  );
}

/** One choice of a few. Radios keep the arrow keys and the checked state of the browser. */
export function Choice<T extends string>({
  label, name, options, value, onChange,
}: {
  label: string;
  name: string;
  options: readonly { id: T; label: string }[];
  value: T;
  onChange: (id: T) => void;
}) {
  return (
    <fieldset className="flex w-fit max-w-full flex-wrap gap-0.5 rounded-lg border border-border bg-surface p-0.5">
      <legend className="sr-only">{label}</legend>
      {options.map((option) => (
        <label
          key={option.id}
          className={cn(
            'cursor-pointer whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-medium transition-colors has-focus-visible:outline-2 has-focus-visible:outline-focus',
            option.id === value ? 'bg-primary text-primary-foreground' : 'text-muted hover:text-foreground',
          )}
        >
          <input
            type="radio"
            className="sr-only"
            name={name}
            value={option.id}
            checked={option.id === value}
            data-testid={`${name}-${option.id}`}
            onChange={() => onChange(option.id)}
          />
          {option.label}
        </label>
      ))}
    </fieldset>
  );
}

export function Nothing({ children }: { children: ReactNode }) {
  return <p className="rounded-lg border border-dashed border-input p-4 text-sm text-muted">{children}</p>;
}

/** The chosen day, named the same way in every part. */
export function DayTag({ day }: { day: string }) {
  return (
    <span className="whitespace-nowrap rounded-md bg-elevated px-2 py-0.5 text-xs font-medium" data-testid="part-day">
      {dayText(day, { weekday: 'short', day: 'numeric', month: 'short' })}
    </span>
  );
}

/** "+1,2" or "−0,4"; a change that rounds to zero has no sign. */
export function signed(value: number, places = 1): string {
  return new Intl.NumberFormat(FormatLocale.tag(), {
    minimumFractionDigits: places, maximumFractionDigits: places, signDisplay: 'exceptZero',
  }).format(value).replace('-', '−');
}

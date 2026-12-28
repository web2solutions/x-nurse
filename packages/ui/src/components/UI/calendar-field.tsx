'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { cn } from '../../cn';
import { dayAsMask, dayFromTyped } from '../../calendar-mask';
import { useUiDate, useUiLocale, useUiSay } from '../../ui-locale';

const field = 'w-full min-w-0 rounded-lg border border-input bg-surface px-3 text-sm placeholder:text-subtle focus-visible:outline-2 focus-visible:outline-primary aria-invalid:border-danger';

const iso = /^\d{4}-\d{2}-\d{2}$/u;

export { dayAsMask, dayFromTyped };

const weekdays = {
  pt: ['seg', 'ter', 'qua', 'qui', 'sex', "sáb", 'dom'],
  en: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
} as const;

/**
 * A day field with a typed mask and a calendar. The stored value stays YYYY-MM-DD.
 */
export function CalendarField({
  id, name, value, defaultValue = '', onChange, required, min, max, disabled, className,
  'data-testid': testId, 'aria-label': ariaLabel,
}: {
  id?: string;
  name?: string;
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  required?: boolean;
  min?: string;
  max?: string;
  disabled?: boolean;
  className?: string;
  'data-testid'?: string;
  'aria-label'?: string;
}) {
  const say = useUiSay();
  const locale = useUiLocale();
  const date = useUiDate();
  const root = useRef<HTMLDivElement>(null);
  const [inner, setInner] = useState(defaultValue);
  const day = value ?? inner;
  const [text, setText] = useState(dayAsMask(day));
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const close = (event: MouseEvent) => {
      if (!root.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);
  useEffect(() => {
    setText(day === '' ? '' : dayAsMask(day));
  }, [day]);
  const start = iso.test(day) ? day : (max ?? min ?? '2026-12-01');
  const [cursor, setCursor] = useState({ year: Number(start.slice(0, 4)), month: Number(start.slice(5, 7)) - 1 });

  const cells = useMemo(() => {
    const first = new Date(Date.UTC(cursor.year, cursor.month, 1));
    const lead = (first.getUTCDay() + 6) % 7;
    const count = new Date(Date.UTC(cursor.year, cursor.month + 1, 0)).getUTCDate();
    return [
      ...Array.from({ length: lead }, () => ''),
      ...Array.from({ length: count }, (_, index) => {
        const date = String(index + 1).padStart(2, '0');
        const month = String(cursor.month + 1).padStart(2, '0');
        return `${cursor.year}-${month}-${date}`;
      }),
    ];
  }, [cursor]);

  const commit = (next: string) => {
    if (value === undefined) {
      setInner(next);
    }
    onChange?.(next);
    setText(next === '' ? '' : dayAsMask(next));
    if (next !== '') {
      setOpen(false);
    }
  };

  const allowed = (candidate: string) => (
    (min === undefined || candidate >= min) && (max === undefined || candidate <= max)
  );

  return (
    <div ref={root} className={cn('relative', className)}>
      {name ? <input type="hidden" name={name} value={day} required={required} /> : null}
      <input
        id={id}
        data-testid={testId}
        aria-label={ariaLabel}
        required={required}
        disabled={disabled}
        min={min}
        max={max}
        inputMode="numeric"
        autoComplete="off"
        placeholder={say("DD/MM/AAAA")}
        className={cn(field, 'h-10')}
        value={text}
        onFocus={() => setOpen(true)}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            setOpen(false);
          }
        }}
        onChange={(event) => {
          const next = event.target.value;
          setText(next);
          const parsed = dayFromTyped(next);
          if (parsed !== '' && allowed(parsed)) {
            commit(parsed);
            setText(next.includes('/') || next.includes('-') ? (iso.test(next) ? next : dayAsMask(parsed)) : next);
          } else if (next.trim() === '') {
            commit('');
          }
        }}
        onBlur={() => {
          const parsed = dayFromTyped(text);
          if (text.trim() === '') {
            commit('');
          } else if (parsed !== '' && allowed(parsed)) {
            commit(parsed);
          }
        }}
      />
      {open ? (
        <div className="absolute z-20 mt-1 w-72 rounded-lg border border-border bg-surface p-3 shadow-md">
          <div className="mb-2 flex items-center justify-between gap-2">
            <button
              type="button"
              className="rounded-md px-2 py-1 text-sm hover:bg-elevated"
              onClick={() => setCursor((current) => (
                current.month === 0
                  ? { year: current.year - 1, month: 11 }
                  : { year: current.year, month: current.month - 1 }
              ))}
            >
              {say('Mês anterior')}
            </button>
            <p className="text-sm font-medium first-letter:uppercase">{date(new Date(Date.UTC(cursor.year, cursor.month, 1)), { month: 'long', year: 'numeric', timeZone: 'UTC' })}</p>
            <button
              type="button"
              className="rounded-md px-2 py-1 text-sm hover:bg-elevated"
              onClick={() => setCursor((current) => (
                current.month === 11
                  ? { year: current.year + 1, month: 0 }
                  : { year: current.year, month: current.month + 1 }
              ))}
            >
              {say('Próximo mês')}
            </button>
          </div>
          <div className="grid grid-cols-7 gap-1 text-center text-xs text-muted">
            {weekdays[locale].map((label) => <span key={label}>{label}</span>)}
            {cells.map((candidate, index) => (
              candidate === '' ? <span key={`empty-${index}`} /> : (
                <button
                  key={candidate}
                  type="button"
                  disabled={!allowed(candidate)}
                  aria-pressed={candidate === day}
                  className={cn(
                    'h-8 rounded-md text-sm disabled:opacity-40',
                    candidate === day ? 'bg-primary text-primary-foreground' : 'hover:bg-elevated',
                  )}
                  onClick={() => {
                    commit(candidate);
                    setOpen(false);
                  }}
                >
                  {Number(candidate.slice(8))}
                </button>
              )
            ))}
          </div>
          <button type="button" className="mt-2 text-sm text-muted" onClick={() => setOpen(false)}>{say('Fechar calendário')}</button>
        </div>
      ) : null}
    </div>
  );
}

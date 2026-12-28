'use client';

import { useUiSay } from '../../ui-locale';

import { useEffect, useRef, useState } from 'react';
import { cn } from '../../cn';

const field = 'w-full min-w-0 rounded-lg border border-input bg-surface px-3 text-sm placeholder:text-subtle focus-visible:outline-2 focus-visible:outline-primary aria-invalid:border-danger';
const clock = /^([01]\d|2[0-3]):[0-5]\d$/u;
const endOfDay = /^(([01]\d|2[0-3]):[0-5]\d|24:00)$/u;

const hours = Array.from({ length: 24 }, (_, hour) => String(hour).padStart(2, '0'));
const minutes = ['00', '05', '10', '15', '20', '25', '30', '35', '40', '45', '50', '55'];

/** A time field with a typed HH:MM mask and a clock of hours and minutes. */
export function ClockField({
  id, name, value, defaultValue = '', onChange, required, disabled, className, allowMidnight,
  'data-testid': testId, 'aria-label': ariaLabel,
}: {
  id?: string;
  name?: string;
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  required?: boolean;
  disabled?: boolean;
  className?: string;
  allowMidnight?: boolean;
  'data-testid'?: string;
  'aria-label'?: string;
}) {
  const say = useUiSay();
  const valid = allowMidnight ? endOfDay : clock;
  const root = useRef<HTMLDivElement>(null);
  const [inner, setInner] = useState(defaultValue);
  const time = value ?? inner;
  const [text, setText] = useState(time);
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
    setText(time);
  }, [time]);
  const hour = valid.test(time) && time !== '24:00' ? time.slice(0, 2) : '08';
  const minute = valid.test(time) && time !== '24:00' ? time.slice(3, 5) : '00';

  const commit = (next: string) => {
    if (value === undefined) {
      setInner(next);
    }
    onChange?.(next);
    setText(next);
  };

  return (
    <div ref={root} className={cn('relative', className)}>
      <input
        id={id}
        name={name}
        data-testid={testId}
        aria-label={ariaLabel}
        required={required}
        disabled={disabled}
        inputMode="numeric"
        autoComplete="off"
        placeholder={'HH:MM'}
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
          if (next.trim() === '') {
            if (value === undefined) {
              setInner('');
            }
            onChange?.('');
            setText('');
            setOpen(false);
          } else if (valid.test(next)) {
            commit(next);
            setOpen(false);
          }
        }}
        onBlur={() => {
          if (text.trim() === '') {
            commit('');
          } else if (valid.test(text)) {
            commit(text);
          }
        }}
      />
      {open ? (
        <div className="absolute z-20 mt-1 flex gap-2 rounded-lg border border-border bg-surface p-2 shadow-md">
          <ul className="max-h-40 overflow-auto" aria-label={say("Hora")}>
            {hours.map((item) => (
              <li key={item}>
                <button
                  type="button"
                  aria-pressed={item === hour}
                  className={cn('block w-12 rounded-md px-2 py-1 text-sm', item === hour ? 'bg-primary text-primary-foreground' : 'hover:bg-elevated')}
                  onClick={() => commit(`${item}:${minute}`)}
                >
                  {item}
                </button>
              </li>
            ))}
          </ul>
          <ul className="max-h-40 overflow-auto" aria-label={say("Minuto")}>
            {minutes.map((item) => (
              <li key={item}>
                <button
                  type="button"
                  aria-pressed={item === minute}
                  className={cn('block w-12 rounded-md px-2 py-1 text-sm', item === minute ? 'bg-primary text-primary-foreground' : 'hover:bg-elevated')}
                  onClick={() => {
                    commit(`${hour}:${item}`);
                    setOpen(false);
                  }}
                >
                  {item}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

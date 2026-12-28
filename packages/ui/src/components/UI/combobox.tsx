'use client';

import { useUiSay } from '../../ui-locale';

import {
  useEffect, useId, useMemo, useRef, useState, type KeyboardEvent,
} from 'react';
import { cn } from '../../cn';

export type ComboboxOption = { value: string; label: string };

const field = 'w-full min-w-0 rounded-lg border border-input bg-surface px-3 text-sm placeholder:text-subtle focus-visible:outline-2 focus-visible:outline-primary aria-invalid:border-danger';

/**
 * A searchable list. The person types, the list filters, and the saved value is one option.
 * A hidden input carries the value when the field belongs to a form.
 */
export function Combobox({
  id, name, options, value, defaultValue = '', onChange, required, disabled, placeholder = 'Buscar',
  className, 'data-testid': testId, 'aria-label': ariaLabel, 'aria-describedby': describedBy,
  'aria-invalid': invalid,
}: {
  id?: string;
  name?: string;
  options: readonly ComboboxOption[];
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  required?: boolean;
  disabled?: boolean;
  placeholder?: string;
  className?: string;
  'data-testid'?: string;
  'aria-label'?: string;
  'aria-describedby'?: string;
  'aria-invalid'?: boolean;
}) {
  const say = useUiSay();
  const listId = useId();
  const root = useRef<HTMLDivElement>(null);
  const [inner, setInner] = useState(defaultValue);
  const chosen = value ?? inner;
  const selected = options.find((option) => option.value === chosen);
  const blankChoice = chosen === ''
    && (selected === undefined || selected.label === '' || selected.label === say("Escolha"));
  const shownLabel = blankChoice ? '' : (selected?.label ?? '');
  const [query, setQuery] = useState(shownLabel);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  useEffect(() => {
    setQuery(shownLabel);
  }, [shownLabel]);

  useEffect(() => {
    const close = (event: MouseEvent) => {
      if (!root.current?.contains(event.target as Node)) {
        setOpen(false);
        setQuery(shownLabel);
      }
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [shownLabel]);

  const shown = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase('pt-BR');
    if (needle === '' || needle === (selected?.label ?? '').toLocaleLowerCase('pt-BR')) {
      return options;
    }
    return options.filter((option) => option.label.toLocaleLowerCase('pt-BR').includes(needle));
  }, [options, query, selected?.label]);

  const pick = (next: string) => {
    if (value === undefined) {
      setInner(next);
    }
    onChange?.(next);
    const label = next === '' ? '' : (options.find((option) => option.value === next)?.label ?? '');
    setQuery(label);
    setOpen(false);
  };

  const onKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setOpen(true);
      setActive((current) => Math.min(current + 1, Math.max(shown.length - 1, 0)));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((current) => Math.max(current - 1, 0));
    } else if (event.key === "Enter" && open) {
      event.preventDefault();
      const option = shown[active];
      if (option) {
        pick(option.value);
      }
    } else if (event.key === "Escape") {
      setOpen(false);
      setQuery(shownLabel);
    }
  };

  return (
    <div ref={root} className={cn('relative', className)}>
      {name ? <input type="hidden" name={name} value={chosen} required={required} /> : null}
      <input
        id={id}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-required={required}
        aria-label={ariaLabel}
        aria-describedby={describedBy}
        aria-invalid={invalid}
        autoComplete="off"
        disabled={disabled}
        data-testid={testId}
        className={cn(field, 'h-10')}
        placeholder={placeholder}
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setOpen(true);
          setActive(0);
          if (event.target.value === '') {
            pick('');
            setOpen(true);
          }
        }}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onKeyDown={onKey}
      />
      {open ? (
        <ul
          id={listId}
          role="listbox"
          className="absolute z-20 mt-1 max-h-56 w-full overflow-auto rounded-lg border border-border bg-surface py-1 shadow-md"
        >
          {shown.length === 0 ? (
            <li className="px-3 py-2 text-sm text-muted">{say("Nenhuma opção")}</li>
          ) : shown.map((option, index) => (
            <li key={option.value || option.label} role="presentation">
              <button
                type="button"
                role="option"
                data-value={option.value}
                aria-selected={option.value === chosen}
                className={cn(
                  'flex w-full px-3 py-2 text-left text-sm hover:bg-elevated',
                  index === active ? 'bg-elevated' : '',
                )}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => pick(option.value)}
              >
                {option.label}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

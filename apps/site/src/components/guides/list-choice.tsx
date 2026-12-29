'use client';

import {
  useEffect, useId, useRef, useState, useTransition, type KeyboardEvent,
} from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { Select, cn } from '@x-nurse/ui';
import { openPage } from '../../lib/address';
import { fold } from '../../lib/search';
import type { FoodOption } from '../../lib/food-list';
import SiteLocale from '../../lib/site-locale';
import { useSiteLocale } from '../site-locale-provider';

export type Choice = {
  name: string;
  label: string;
  options: FoodOption[];
};

/**
 * A labelled choice of the list. Each option leads to the address the server already counted. It
 * is the select-only combobox of the ARIA practices: the focus stays on the button, and the
 * arrows, Home, End, a letter, Enter, and Escape work as in a native select.
 */
export function ListChoice({
  name, label, options, compact = false,
}: Choice & { compact?: boolean }) {
  const locale = useSiteLocale();
  const id = useId();
  const chosen = Math.max(0, options.findIndex((option) => option.chosen));
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(chosen);
  const [waiting, startTransition] = useTransition();
  const root = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const current = options[chosen];
  // A long list takes two columns, so every option is in view.
  const wide = options.length > 9;
  const free = (index: number) => options[index]!.count !== 0 || index === chosen;

  useEffect(() => {
    if (!open) return undefined;
    const leave = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', leave);
    return () => document.removeEventListener('pointerdown', leave);
  }, [open]);
  useEffect(() => {
    if (open) list.current?.children[active]?.scrollIntoView({ block: 'nearest' });
  }, [open, active]);

  const show = () => { setActive(chosen); setOpen(true); };
  const choose = (index: number) => {
    if (!free(index)) return;
    setOpen(false);
    if (index === chosen) return;
    startTransition(() => {
      openPage(SiteLocale.publicHref(locale, options[index]!.href));
    });
  };
  const usable = options.flatMap((_, index) => (free(index) ? [index] : []));
  const keys: Record<string, () => void> = {
    ArrowDown: () => setActive(usable.find((index) => index > active) ?? active),
    ArrowUp: () => setActive(usable.filter((index) => index < active).at(-1) ?? active),
    Home: () => setActive(usable[0]!),
    End: () => setActive(usable.at(-1)!),
    Enter: () => choose(active),
    ' ': () => choose(active),
    Escape: () => setOpen(false),
  };
  const press = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === 'Tab') { setOpen(false); return; }
    const act = keys[event.key];
    if (act && (open || event.key.startsWith('Arrow'))) {
      event.preventDefault();
      if (open) act(); else show();
    } else if (/^\p{L}$/u.test(event.key)) {
      const from = open ? active : chosen;
      const next = [...usable.filter((index) => index > from), ...usable]
        .find((index) => fold(options[index]!.label).startsWith(fold(event.key)));
      setOpen(true);
      setActive(next ?? from);
    }
  };

  return (
    <div ref={root} className={cn('relative grid min-w-0', compact ? 'gap-1 md:gap-0' : 'gap-1')}>
      <span id={`${id}label`} className={cn('text-xs font-medium text-muted', compact && 'md:sr-only')}>{label}</span>
      <button
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={`${id}list`}
        aria-labelledby={`${id}label ${id}value`}
        aria-activedescendant={open ? `${id}${active}` : undefined}
        aria-busy={waiting || undefined}
        data-choice={name}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={press}
        onBlur={() => setOpen(false)}
        className={cn(
          'flex w-full min-w-0 items-center gap-2 rounded-full border bg-background/60 pl-4 pr-3 text-left text-sm font-semibold transition hover:border-[var(--domain,var(--color-primary))] aria-busy:opacity-60 [@media(scripting:none)]:hidden',
          compact ? 'h-11 md:h-9 md:w-auto' : 'h-11',
          open || (current && current.value !== '' && name !== 'ordem')
            ? 'border-[var(--domain,var(--color-primary))]' : 'border-border',
        )}
      >
        {compact ? <span className="hidden shrink-0 font-medium text-muted md:inline">{label}</span> : null}
        <span id={`${id}value`} className={cn('min-w-0 flex-1 truncate', compact && 'md:overflow-visible md:whitespace-nowrap')}>{current?.label}</span>
        {current?.count == null ? null : <span className="text-xs font-normal text-muted">{current.count}</span>}
        <ChevronDown className={cn('size-4 shrink-0 text-muted transition-transform motion-reduce:transition-none', open && 'rotate-180')} aria-hidden />
      </button>
      <ul
        ref={list}
        id={`${id}list`}
        role="listbox"
        aria-labelledby={`${id}label`}
        hidden={!open}
        // The button keeps the focus while the pointer chooses.
        onPointerDown={(event) => event.preventDefault()}
        onMouseDown={(event) => event.preventDefault()}
        style={wide ? { gridTemplateRows: `repeat(${Math.ceil(options.length / 2)}, auto)` } : undefined}
        className={cn(
          'absolute top-full z-30 mt-2 max-h-64 w-max min-w-full overflow-auto rounded-2xl border border-border bg-elevated p-1.5 shadow-2xl',
          wide && 'grid grid-flow-col grid-cols-[auto_auto] gap-x-1 [&[hidden]]:hidden',
          // The second field of a phone opens to the left, inside the screen.
          name === 'dieta' || name === 'status' ? 'right-0 md:left-0 md:right-auto' : 'left-0',
        )}
      >
        {options.map((option, index) => (
          // The button above has the focus and the keys of the whole list.
          <li
            key={option.value}
            id={`${id}${index}`}
            role="option"
            aria-selected={index === chosen}
            aria-disabled={!free(index) || undefined}
            onPointerMove={() => { if (free(index)) setActive(index); }}
            onClick={() => choose(index)}
            className={cn(
              'flex min-h-11 cursor-pointer items-center gap-2 whitespace-nowrap rounded-xl px-2 text-sm md:px-2.5 aria-disabled:cursor-default aria-disabled:opacity-50',
              index === chosen && 'font-semibold',
              index === active && 'bg-[color-mix(in_srgb,var(--domain,var(--color-primary))_18%,transparent)]',
            )}
          >
            <Check className={cn('size-4 shrink-0 text-foreground', index !== chosen && 'invisible', wide && 'max-md:hidden')} aria-hidden />
            <span className="flex-1">{option.label}</span>
            {option.count === null ? null : <span className="text-xs text-muted">{option.count}</span>}
          </li>
        ))}
      </ul>
      <noscript>
        <Select name={name} defaultValue={current?.value} aria-label={label} className="h-11">
          {options.map((option) => (
            <option
              key={option.value}
              value={option.value}
              disabled={option.count === 0 && !option.chosen}
            >
              {option.label}
            </option>
          ))}
        </Select>
      </noscript>
    </div>
  );
}

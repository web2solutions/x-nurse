'use client';

import {
  useEffect, useId, useMemo, useRef, useState,
} from 'react';
import { Search, X } from 'lucide-react';
import { buttonVariants, cn } from '@x-nurse/ui';
import type { Locale } from '@x-nurse/i18n';
import Link from './page-link';
import { openPage } from '../lib/address';
import { useSiteSay } from './site-locale-provider';
import {
  matchSearch, searchHref, searchKindLabel,
} from '../lib/search';
import { useSearchIndex } from './use-search-index';

const limit = 8;

const emptyText = {
  waiting: 'Buscando…',
  ready: 'Nada publicado com esse texto. Enter abre a busca.',
  failed: 'A busca não respondeu. Digite de novo para tentar.',
};

/**
 * Header and hero field. Suggestions follow the keys immediately; Enter opens the
 * highlighted row or the full search page.
 */
export function SiteSearch({
  variant = 'header',
  initial = '',
  focusOnOpen = false,
  onNavigate,
  locale,
}: {
  variant?: 'header' | 'hero';
  initial?: string;
  /** The field takes the focus when it mounts: it was just opened by a control. */
  focusOnOpen?: boolean;
  onNavigate?: () => void;
  locale?: Locale;
}) {
  const say = useSiteSay();
  const { records, status, load } = useSearchIndex();
  const listId = useId();
  const [query, setQuery] = useState(initial);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const shown = useMemo(() => matchSearch(records, query, '', limit), [records, query]);
  const visible = open && query.trim().length > 0;
  const chosen = shown[active];

  useEffect(() => {
    const onPointer = (event: MouseEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onPointer);
    return () => document.removeEventListener('mousedown', onPointer);
  }, []);

  useEffect(() => {
    if (focusOnOpen) field.current?.focus();
  }, [focusOnOpen]);

  const leave = () => {
    setOpen(false);
    onNavigate?.();
  };

  const go = (href: string) => {
    leave();
    openPage(href);
  };

  return (
    <div ref={box} className={cn('relative', variant === 'hero' && 'w-full')}>
      <form
        role="search"
        className={cn(variant === 'hero' && 'flex gap-2')}
        onSubmit={(event) => {
          event.preventDefault();
          go(chosen && visible ? chosen.href : searchHref(query, '', locale));
        }}
      >
        <label className="sr-only" htmlFor={`${listId}-q`}>{say('Buscar no catálogo')}</label>
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
          <input
            ref={field}
            id={`${listId}-q`}
            type="search"
            role="combobox"
            autoComplete="off"
            aria-autocomplete="list"
            aria-expanded={visible}
            aria-controls={listId}
            aria-activedescendant={visible && chosen ? `${listId}-${active}` : undefined}
            placeholder={variant === 'hero' ? say('Buscar BPC-157, semaglutida, creatina…') : say('Buscar no catálogo')}
            className={cn(
              'w-full min-w-0 rounded-lg border border-input bg-surface pl-10 text-sm placeholder:text-muted',
              '[&::-webkit-search-cancel-button]:hidden',
              query ? 'pr-9' : 'pr-3',
              variant === 'hero' ? 'h-12' : 'h-11',
            )}
            value={query}
            onChange={(event) => {
              load();
              setQuery(event.target.value);
              setActive(0);
              setOpen(true);
            }}
            onFocus={() => {
              load();
              setOpen(true);
            }}
            onKeyDown={(event) => {
              if (event.key === 'ArrowDown') {
                event.preventDefault();
                setOpen(true);
                setActive((current) => (shown.length ? (current + 1) % shown.length : 0));
              } else if (event.key === 'ArrowUp') {
                event.preventDefault();
                setActive((current) => {
                  if (!shown.length) return 0;
                  return (current - 1 + shown.length) % shown.length;
                });
              } else if (event.key === 'Escape') {
                setOpen(false);
              }
            }}
          />
          {query ? (
            <button
              type="button"
              className="absolute right-2 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded text-muted hover:text-foreground"
              aria-label={say('Limpar busca')}
              onClick={() => {
                setQuery('');
                setOpen(false);
              }}
            >
              <X className="size-3.5" />
            </button>
          ) : null}
        </div>
        {variant === 'hero' ? <button type="submit" className={buttonVariants({ size: 'lg' })}>{say('Buscar')}</button> : null}
      </form>
      {visible ? (
        <ul
          id={listId}
          role="listbox"
          aria-label={say('Sugestões')}
          className="absolute z-50 mt-2 max-h-80 w-full overflow-auto rounded-xl border border-border bg-background p-1 shadow-xl"
        >
          {shown.length ? shown.map((hit, index) => (
            <li key={hit.id} id={`${listId}-${index}`} role="option" aria-selected={index === active}>
              <Link
                href={hit.href}
                className={cn(
                  'block rounded-lg px-3 py-2',
                  index === active ? 'bg-primary/10' : 'hover:bg-elevated/70',
                )}
                onMouseEnter={() => setActive(index)}
                onMouseDown={(event) => event.preventDefault()}
                onClick={leave}
              >
                <span className="text-[11px] font-semibold uppercase tracking-wide text-primary">{say(searchKindLabel[hit.kind])}</span>
                <span className="block truncate text-sm font-semibold">{hit.title}</span>
                <span className="block truncate text-xs text-muted">{hit.hint}</span>
              </Link>
            </li>
          )) : (
            <li className="px-3 py-3 text-sm text-muted">{say(emptyText[status])}</li>
          )}
          {shown.length ? (
            <li className="border-t border-border px-3 py-2 text-xs">
              <Link href={searchHref(query, '', locale)} className="text-primary hover:underline" onMouseDown={(event) => event.preventDefault()} onClick={leave}>
                {say('Ver todos os resultados')}
              </Link>
            </li>
          ) : null}
        </ul>
      ) : null}
    </div>
  );
}

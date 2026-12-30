'use client';

import { useEffect, useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { cn } from '@x-nurse/ui';
import type { Locale } from '@x-nurse/i18n';
import { useAddress } from '../lib/address';
import Link from './page-link';
import { useSiteSay } from './site-locale-provider';
import {
  matchSearch, searchHref, searchKind, searchKindGroup, searchKindLabel, searchKinds,
  type SearchKind,
} from '../lib/search';
import { useSearchIndex } from './use-search-index';
import SiteLocale from '../lib/site-locale';

function KindChip({
  label, count, pressed, onClick,
}: {
  label: string;
  count: number;
  pressed: boolean;
  onClick: () => void;
}) {
  const tone = pressed
    ? 'border-primary bg-primary text-primary-foreground'
    : 'border-border text-muted hover:text-foreground';
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={cn('rounded-full border px-3 py-1.5 text-sm', tone)}
    >
      {label}
      <span className="ml-1.5 font-mono text-xs opacity-80">{count}</span>
    </button>
  );
}

const catalogHref: Partial<Record<SearchKind, string>> = {
  peptide: '/peptideos',
  steroid: '/esteroides',
  SARM: '/sarms',
  supplement: '/suplementos',
  supply: '/controle-de-danos',
  food: '/alimentos',
  exercise: '/exercicios',
  program: '/programas',
  stack: '/stacks',
  glossario: '/glossario',
};

/** The search page: the field filters the list on each key, and the address keeps the query. */
export function SearchScreen({ locale }: { locale?: Locale }) {
  const say = useSiteSay();
  const address = useAddress();
  const { records, status } = useSearchIndex(true);
  // What the visitor typed; until then, the address answers (039/AC-005.1).
  const [typed, setTyped] = useState<{ query: string; kind: SearchKind | '' } | null>(null);
  const { query, kind } = typed ?? {
    query: (address.q ?? '').slice(0, 120), kind: searchKind(address.tipo),
  };
  const setQuery = (next: string) => setTyped({ query: next, kind });
  const setKind = (next: SearchKind | '') => setTyped({ query, kind: next });
  const present = searchKinds.filter((item) => records.some((record) => record.kind === item));
  const found = useMemo(() => matchSearch(records, query, kind), [records, query, kind]);
  const shown = found.slice(0, 40);
  const counts = useMemo(() => {
    const all = matchSearch(records, query);
    const tally = new Map<SearchKind, number>();
    all.forEach((record) => tally.set(record.kind, (tally.get(record.kind) ?? 0) + 1));
    return tally;
  }, [records, query]);
  const allCount = query.trim()
    ? [...counts.values()].reduce((sum, value) => sum + value, 0)
    : records.length;

  useEffect(() => {
    if (!typed) return undefined;
    const handle = window.setTimeout(() => {
      const next = searchHref(query, kind, locale);
      if (`${window.location.pathname}${window.location.search}` !== next) {
        window.history.replaceState(null, '', next);
      }
    }, 180);
    return () => window.clearTimeout(handle);
  }, [typed, query, kind, locale]);

  return (
    <div>
      <p className="public-kicker">{say('Busca')}</p>
      <h1 className="public-display mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">
        {say('Buscar no catálogo')}
      </h1>
      <p className="mt-3 max-w-2xl text-muted">
        {say('Nome, sinônimo, número CAS, categoria, via ou um trecho da ficha.\n        O resultado muda a cada letra.')}
      </p>
      <form role="search" className="relative mt-6" onSubmit={(event) => event.preventDefault()}>
        <label htmlFor="busca-q" className="sr-only">{say('Buscar no catálogo')}</label>
        <Search className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-muted" aria-hidden />
        <input
          id="busca-q"
          type="search"
          autoComplete="off"
          value={query}
          placeholder={say('Buscar BPC-157, semaglutida, creatina…')}
          className="h-14 w-full rounded-2xl border border-input bg-surface pl-12 pr-4 text-base placeholder:text-muted"
          onChange={(event) => setQuery(event.target.value)}
        />
      </form>
      <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label={say('Tipo de resultado')}>
        <KindChip
          label={say('Tudo')}
          count={allCount}
          pressed={kind === ''}
          onClick={() => setKind('')}
        />
        {present.map((item) => {
          const inKind = records.filter((record) => record.kind === item).length;
          const count = query.trim() ? (counts.get(item) ?? 0) : inKind;
          return (
            <KindChip
              key={item}
              label={say(searchKindGroup[item])}
              count={count}
              pressed={kind === item}
              onClick={() => setKind(item)}
            />
          );
        })}
      </div>
      {status === 'failed' ? (
        <p role="alert" className="mt-5 text-sm text-danger">
          {say('A busca não respondeu. Recarregue a página para tentar de novo.')}
        </p>
      ) : null}
      <p className="mt-5 text-sm text-muted" aria-live="polite">
        {query.trim() && status === 'ready'
          ? `${found.length} ${found.length === 1 ? say('resultado') : say('resultados')}`
          : say('Digite para ver fichas, stacks, termos e páginas.')}
      </p>
      {status === 'ready' && query.trim() && found.length === 0 ? (
        <p className="mt-6 rounded-2xl border border-border bg-background/40 p-6 text-sm text-muted">
          {say('Nada publicado contém esse texto. Tente o nome comercial, o CAS ou uma palavra do resumo.')}
        </p>
      ) : null}
      {shown.length ? (
        <ul className="mt-4 divide-y divide-border overflow-hidden rounded-2xl border border-border">
          {shown.map((hit) => (
            <li key={hit.id}>
              <Link href={hit.href} className="block px-4 py-3 hover:bg-elevated/50">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-primary">{say(searchKindLabel[hit.kind])}</span>
                <span className="mt-0.5 block font-semibold">{hit.title}</span>
                <span className="mt-0.5 block text-xs text-muted">{hit.hint}</span>
                {hit.snippet ? <span className="mt-1 block text-sm leading-6 text-muted">{hit.snippet}</span> : null}
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
      {found.length > shown.length ? (
        <p className="mt-3 text-sm text-muted">
          {`${say('Mostrando')} ${shown.length} ${say('de')} ${found.length}. ${say('Acrescente uma palavra para afunilar.')}`}
        </p>
      ) : null}
      {!query.trim() && kind && catalogHref[kind] ? (
        <p className="mt-4 text-sm">
          <Link href={locale ? SiteLocale.publicPath(locale, catalogHref[kind]!) : catalogHref[kind]} className="text-primary hover:underline">{say('Abrir a lista completa')}</Link>
        </p>
      ) : null}
    </div>
  );
}

'use client';

import { useState } from 'react';
import { Link2, Search } from 'lucide-react';
import { useSiteSay } from './site-locale-provider';
import { searchTerms, type SiteTerm } from '../lib/editorial';

/**
 * The published glossary (005/FR-010, XNU-154): the terms come from the editorial API as a
 * prop, alphabetical; the search runs in the browser over both languages. Every term keeps
 * its own address (#slug), so a search result or a guide link lands on the term itself.
 */
export function GlossaryBrowser({ terms }: { terms: SiteTerm[] }) {
  const say = useSiteSay();

  const [query, setQuery] = useState('');
  const found = searchTerms(terms, query);
  return (
    <div className="mt-8">
      <div className="relative max-w-md">
        <label htmlFor="busca-glossario" className="sr-only">{say('Buscar termo')}</label>
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
        <input id="busca-glossario" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={say('Buscar termo')} className="h-10 w-full rounded-lg border border-input bg-surface pl-9 pr-3 text-sm placeholder:text-muted" />
      </div>
      <p className="mt-4 text-sm text-muted" aria-live="polite">{found.length} {found.length === 1 ? say('termo') : say('termos')}</p>
      {found.length ? (
        <dl className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {found.map((t) => (
            <div key={t.id} id={t.id} className="public-surface scroll-mt-28 p-4 target:ring-2 target:ring-primary">
              <dt className="flex items-start justify-between gap-2">
                <span className="public-display min-w-0 break-words font-semibold">{t.term}</span>
                <a href={`#${t.id}`} className="text-muted hover:text-primary" aria-label={`${say('Link para')} ${t.term}`}><Link2 className="size-4" aria-hidden /></a>
              </dt>
              <dd className="mt-2 text-sm leading-relaxed text-muted">{t.text}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="public-surface mt-4 p-6 text-sm text-muted">
          {terms.length
            ? say('Nenhum termo encontrado. Tente outra palavra.')
            : say('Nenhum termo publicado ainda. Quando a equipe publicar o primeiro termo, ele aparece aqui.')}
        </p>
      )}
    </div>
  );
}

'use client';

import { useState } from 'react';
import { Link2, Search } from 'lucide-react';
import { cn } from '@x-nurse/ui';
import {
  glossary, glossaryGroups, searchGlossary, type GlossaryGroup,
} from '../lib/glossary';

const byId = new Map(glossary.map((t) => [t.id, t]));

/** P4: searchable glossary; every term has its own address (#id) and links to related terms. */
export function GlossaryBrowser() {
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState<GlossaryGroup | ''>('');
  const found = searchGlossary(glossary, query).filter((t) => !group || t.group === group);
  return (
    <div className="mt-8 grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[240px_minmax(0,1fr)]">
      <aside aria-label="Filtros do glossário" className="public-surface h-fit space-y-4 p-4 lg:sticky lg:top-24">
        <div className="relative">
          <label htmlFor="busca-glossario" className="sr-only">Buscar termo</label>
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
          <input id="busca-glossario" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar termo" className="h-10 w-full rounded-lg border border-input bg-surface pl-9 pr-3 text-sm placeholder:text-muted" />
        </div>
        <div role="radiogroup" aria-label="Grupo" className="flex flex-wrap gap-1.5 lg:flex-col">
          {(['', ...glossaryGroups] as const).map((g) => (
            <button key={g || 'todos'} type="button" role="radio" aria-checked={group === g} onClick={() => setGroup(g)} className={cn('rounded-lg px-3 py-1.5 text-left text-sm', group === g ? 'bg-primary/10 text-primary' : 'text-muted hover:bg-elevated')}>
              {g || 'Todos'}
              <span className="ml-2 font-mono text-xs opacity-70">{g ? glossary.filter((t) => t.group === g).length : glossary.length}</span>
            </button>
          ))}
        </div>
      </aside>
      <div>
        <p className="mb-4 text-sm text-muted" aria-live="polite">{found.length} {found.length === 1 ? 'termo' : 'termos'}</p>
        {found.length ? (
          <dl className="grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-2">
            {found.map((t) => (
              <div key={t.id} id={t.id} className="public-surface scroll-mt-28 p-4 target:ring-2 target:ring-primary">
                <dt className="flex items-start justify-between gap-2">
                  <span className="public-display min-w-0 break-words font-semibold">{t.term}</span>
                  <a href={`#${t.id}`} className="text-muted hover:text-primary" aria-label={`Link para ${t.term}`}><Link2 className="size-4" aria-hidden /></a>
                </dt>
                <dd className="mt-1">
                  <p className="text-xs uppercase tracking-wider text-primary">{t.group}</p>
                  <p className="mt-2 text-sm leading-relaxed text-muted">{t.text}</p>
                  {t.see?.length ? (
                    <p className="mt-3 flex flex-wrap gap-1.5 text-xs">
                      <span className="text-muted">Veja também:</span>
                      {t.see.map((id) => <a key={id} href={`#${id}`} onClick={() => { setQuery(''); setGroup(''); }} className="text-primary hover:underline">{byId.get(id)?.term}</a>)}
                    </p>
                  ) : null}
                </dd>
              </div>
            ))}
          </dl>
        ) : <p className="public-surface p-6 text-sm text-muted">Nenhum termo encontrado. Tente outra palavra.</p>}
      </div>
    </div>
  );
}

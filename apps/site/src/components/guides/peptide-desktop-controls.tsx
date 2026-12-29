'use client';

import { useEffect, useRef } from 'react';
import { Button } from '@x-nurse/ui';
import { applyNativeSelection } from '../../lib/native-list-selection';
import type { CatalogQuery } from '../../lib/catalog-query';
import type { FoodOption } from '../../lib/food-list';
import { peptideParams, type PeptideSuggestion } from '../../lib/peptide-list';
import { useSiteSay } from '../site-locale-provider';
import { ListChoice } from './list-choice';
import { PeptidePurpose } from './peptide-purpose';
import { PeptideSearch } from './peptide-search';

const chip = [
  'inline-flex !min-h-9 shrink-0 items-center gap-2 !whitespace-nowrap',
  'rounded-full border px-3 text-sm',
].join(' ');

type ChoiceRow = { name: string; label: string; options: FoodOption[] };

/** Wide-screen choices: purposes in one band, and the search beside the filters. */
export function PeptideDesktopControls({
  query, asked = '', peptides, goals, rows,
}: {
  query: CatalogQuery;
  asked?: string;
  peptides: PeptideSuggestion[];
  goals: FoodOption[];
  rows: ChoiceRow[];
}) {
  const say = useSiteSay();
  const own = new Set(rows.map(({ name }) => name));
  const band = useRef<HTMLElement>(null);
  useEffect(() => {
    band.current?.querySelector('[aria-current="page"]')
      ?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
  }, [query.categoria]);
  return (
    <div data-controls="desktop" className="hidden shrink-0 gap-2 px-8 pb-2 md:grid">
      <nav
        ref={band}
        aria-label={say('Objetivo')}
        className="flex gap-1.5 overflow-x-auto overscroll-x-contain pb-1"
      >
        {goals.map((goal) => (
          <PeptidePurpose key={goal.value || 'todos'} option={goal} chip={chip} />
        ))}
      </nav>
      <div className="grid grid-cols-[minmax(0,16rem)_auto] items-end gap-2">
        <PeptideSearch query={query} asked={asked} peptides={peptides} />
        {rows.length ? (
          <form
            action={applyNativeSelection}
            aria-label={say('Via e situação')}
            className="flex w-max items-center gap-2"
          >
            <input type="hidden" name="native_fields" value={rows.map(({ name }) => name).join(',')} />
            {peptideParams(query, asked).filter(([name]) => !own.has(name)).map(([name, value]) => (
              <input key={name} type="hidden" name={name} value={value} />
            ))}
            {rows.map((row) => (
              <div key={row.name} className="min-w-0">
                <ListChoice {...row} compact />
              </div>
            ))}
            <noscript><Button type="submit" variant="outline" className="h-11">{say('Aplicar')}</Button></noscript>
          </form>
        ) : null}
      </div>
    </div>
  );
}

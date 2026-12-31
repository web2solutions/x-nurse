'use client';

import { LayoutGrid, Table2 } from 'lucide-react';
import { cn } from '@x-nurse/ui';
import Link from '../page-link';
import {
  foodHref, type ActiveFoodFilter, type FoodQuery,
} from '../../lib/food-list';
import SiteLocale from '../../lib/site-locale';
import { useSiteLocale, useSiteSay } from '../site-locale-provider';
import { FilterTags } from './filter-tags';
import { ListChoice, type Choice } from './list-choice';

const views = [['grade', 'Grade', LayoutGrid], ['tabela', 'Tabela', Table2]] as const;

/** Glycemic index and view of the food list, in one place (023/FR-002). */
export function FoodListBar({ query, choices }: { query: FoodQuery; choices: Choice[] }) {
  const locale = useSiteLocale();
  const say = useSiteSay();
  return (
    <form
      onSubmit={(event) => event.preventDefault()}
      className="grid grid-cols-2 items-end gap-3 sm:flex sm:flex-wrap"
      aria-label={say('Opções da lista')}
    >
      {choices.map((choice) => (
        <ListChoice key={choice.name} {...choice} label={say(choice.label)} />
      ))}
      <nav aria-label={say('Modo de exibição')} className="flex gap-1 sm:ml-auto">
        {views.map(([vista, label, Icon]) => (
          <Link
            key={vista}
            href={SiteLocale.publicHref(locale, foodHref(query, { vista }))}

            aria-current={query.vista === vista ? 'true' : undefined}
            className={cn(
              'inline-flex h-11 flex-1 items-center justify-center gap-1.5 rounded-lg border px-2 text-sm sm:flex-none sm:px-3',
              query.vista === vista ? 'border-primary bg-primary/15 font-semibold' : 'border-border text-muted hover:bg-elevated',
            )}
          >
            <Icon className="size-4 max-sm:hidden" aria-hidden />{say(label)}
          </Link>
        ))}
      </nav>
    </form>
  );
}

/** The filters in force: each label removes its own, and one action removes all (AC-002.3). */
export function ActiveFoodFilters({ filters, clear }: {
  filters: ActiveFoodFilter[]; clear: string;
}) {
  // The bar already shows and removes one group or one diet.
  const [only, second] = filters;
  if (!only || (!second && (only.key === 'categoria' || only.key === 'dieta'))) return null;
  return <FilterTags filters={filters} clear={clear} />;
}

'use client';

import Link from 'next/link';
import { LayoutGrid, Table2, X } from 'lucide-react';
import { Button, cn } from '@x-nurse/ui';
import {
  foodHref, foodParams, type ActiveFoodFilter, type FoodQuery,
} from '../../lib/food-list';
import { ListChoice, type Choice } from './list-choice';

const views = [['grade', 'Grade', LayoutGrid], ['tabela', 'Tabela', Table2]] as const;

/** Glycemic index and view of the food list, in one place (023/FR-002). */
export function FoodListBar({ query, choices }: { query: FoodQuery; choices: Choice[] }) {
  const own = new Set<string>(choices.map(({ name }) => name));
  return (
    <form action="/alimentos" className="grid grid-cols-2 items-end gap-3 sm:flex sm:flex-wrap" aria-label="Opções da lista">
      {foodParams(query).filter(([name]) => !own.has(name)).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      {choices.map((choice) => <ListChoice key={choice.name} {...choice} />)}
      <noscript><Button type="submit" variant="outline" className="h-11">Aplicar</Button></noscript>
      <nav aria-label="Modo de exibição" className="flex gap-1 sm:ml-auto">
        {views.map(([vista, label, Icon]) => (
          <Link
            key={vista}
            href={foodHref(query, { vista })}
            scroll={false}
            aria-current={query.vista === vista ? 'true' : undefined}
            className={cn(
              'inline-flex h-11 flex-1 items-center justify-center gap-1.5 rounded-lg border px-2 text-sm sm:flex-none sm:px-3',
              query.vista === vista ? 'border-primary bg-primary/15 font-semibold' : 'border-border text-muted hover:bg-elevated',
            )}
          >
            <Icon className="size-4 max-sm:hidden" aria-hidden />{label}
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
  return (
    <ul aria-label="Filtros ativos" className="flex flex-wrap items-center gap-2 px-4 pb-3 md:px-8">
      {filters.map(({ key, label, href }) => (
        <li key={key}>
          <Link href={href} scroll={false} aria-label={`Remover filtro: ${label}`} className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-border bg-card px-4 text-sm hover:border-primary">
            {label}<X className="size-4 text-muted" aria-hidden />
          </Link>
        </li>
      ))}
      <li>
        <Link href={clear} scroll={false} className="inline-flex min-h-11 items-center px-2 text-sm font-semibold underline underline-offset-4">Limpar tudo</Link>
      </li>
    </ul>
  );
}

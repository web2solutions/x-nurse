import { Button, cn } from '@x-nurse/ui';
import {
  foodHref, foodOrders, foodParams, type FoodOption, type FoodQuery,
} from '../../lib/food-list';
import type { FoodSuggestion } from '../../lib/food-suggestions';
import { requestLocale } from '../../lib/site-request-locale';
import SiteLocale from '../../lib/site-locale';
import { DietInfo, type DietNote } from './diet-info';
import { FoodSearch } from './food-search';
import { ListChoice } from './list-choice';

/**
 * The one place that says which foods the page lists: a name, a group, a diet, and the order. They
 * share a row on a wide screen, so the room goes to the food. Every option carries the number of
 * foods behind it.
 */
export async function FoodControls({
  query, foods, groups, diets, notes, notesFailed = false,
}: {
  foods: FoodSuggestion[];
  query: FoodQuery; groups: FoodOption[]; diets: FoodOption[]; notes: DietNote[];
  notesFailed?: boolean;
}) {
  const locale = await requestLocale();
  const shown = (href: string) => SiteLocale.publicHref(locale, href);
  const noteOf = new Map(notes.map((note) => [note.slug, note]));
  const listed = diets.flatMap(({ value }) => noteOf.get(value) ?? []);
  const rows = [
    {
      name: 'categoria' as const,
      label: 'Grupo',
      options: [{
        value: '',
        label: 'Todos',
        count: null,
        href: shown(foodHref(query, { categoria: '' })),
        chosen: query.categoria === '',
      }, ...groups.map((group) => ({ ...group, href: shown(group.href) }))],
    },
    {
      name: 'dieta' as const,
      label: 'Dieta',
      options: diets.map((diet) => ({ ...diet, href: shown(diet.href) })),
    },
    {
      name: 'ordem' as const,
      label: 'Ordenar por',
      options: foodOrders(query).map((order) => ({ ...order, href: shown(order.href) })),
    },
  ].filter(({ options }) => options.length > 1);
  const own = new Set<string>(rows.map(({ name }) => name));
  return (
    <div className="grid gap-3 px-4 pb-4 md:flex md:items-end md:px-8 md:pb-3">
      <FoodSearch query={query} foods={foods} />
      <form
        action={SiteLocale.publicPath(locale, '/alimentos')}
        aria-label="Grupo, dieta e ordem"
        className="grid grid-cols-2 items-end gap-3 md:w-[34rem] md:grid-cols-3"
      >
        {foodParams(query).filter(([name]) => !own.has(name)).map(([name, value]) => (
          <input key={name} type="hidden" name={name} value={value} />
        ))}
        {rows.map((row) => (
          <div key={row.name} className={cn('relative min-w-0', row.name === 'ordem' && 'max-md:col-span-2')}>
            <ListChoice {...row} />
            {row.name === 'dieta' && listed.length > 0 ? (
              <DietInfo label="O que é cada dieta" notes={listed} className="absolute -top-3.5 right-0" />
            ) : null}
            {row.name === 'dieta' && notesFailed ? (
              <p className="mt-1 text-xs text-muted">As dietas não puderam ser lidas.</p>
            ) : null}
          </div>
        ))}
        <noscript><Button type="submit" variant="outline" className="h-11">Aplicar</Button></noscript>
      </form>
    </div>
  );
}

import { useDeferredValue, useState } from 'react';
import { Check, Search } from 'lucide-react';
import type { FoodShelfView, HomeFoodsView, ShelfFood } from '@x-nurse/contracts';
import { Button, Input, cn } from '@x-nurse/ui';
import { keyOf } from './amounts';
import { noFood } from './copy';
import { FoodThumb } from './food-thumb';
import { pantryOf, type PantryFood } from './kitchen-data';
import { useFoodSearch } from './use-nutrition';
import { say } from '../../say';

const firstFoods = 18;

/**
 * What is at home, standing on the boards of a pantry. A free place shows the outline of a food
 * that opens many dishes. The buttons below say the same in text.
 */
function Boards({ foods, waiting }: {
  foods: readonly ShelfFood[]; waiting: readonly ShelfFood[];
}) {
  const width = 6;
  const rows = Math.max(1, Math.ceil(foods.length / width));
  return (
    <div className="grid grid-cols-6 rounded-xl border-x-4 border-t-4 border-border bg-surface pt-2" aria-hidden data-testid="pantry-boards">
      {Array.from({ length: rows * width }, (_, index) => {
        const food = foods[index];
        const outline = food === undefined ? waiting[index - foods.length] : undefined;
        return (
          <span key={food === undefined ? `free-${index}` : keyOf(food)} className="flex h-14 items-end justify-center border-b-4 border-border">
            {food === undefined ? null : (
              <FoodThumb name={food.name} category={food.category} className="size-12 bg-transparent" />
            )}
            {outline === undefined ? null : (
              <FoodThumb name={outline.name} category={outline.category} className="size-10 bg-transparent opacity-25 grayscale" />
            )}
          </span>
        );
      })}
    </div>
  );
}

function PantryTile({ item: { food, dishes }, atHome, onMark }: {
  item: PantryFood; atHome: boolean; onMark: () => void;
}) {
  return (
    <li className="snap-start">
      <button
        type="button"
        aria-pressed={atHome}
        data-testid={`pantry-${keyOf(food)}`}
        onClick={onMark}
        className={cn(
          'relative flex h-full w-full flex-col items-center gap-1 rounded-xl border p-2 text-center text-xs transition-colors motion-reduce:transition-none',
          atHome ? 'border-primary-text bg-elevated' : 'border-border bg-card hover:border-primary-text',
        )}
      >
        {atHome ? (
          <span className="absolute right-1 top-1 grid size-5 place-items-center rounded-full bg-primary text-primary-foreground" aria-hidden>
            <Check className="size-3.5" />
          </span>
        ) : null}
        <FoodThumb name={food.name} category={food.category} className="size-12 bg-transparent" />
        <span className="line-clamp-2 font-medium leading-tight">{food.name}</span>
        {dishes === null ? null : (
          <span className="mt-auto text-muted tabular-nums">{dishes === 1 ? say('1 prato') : `${dishes} ${say('pratos')}`}</span>
        )}
      </button>
    </li>
  );
}

/** The pantry: one touch for each food, the ones that open more dishes first (029/FR-030). */
export function KitchenPantry({
  home, foods, shelf, onMark,
}: {
  home: HomeFoodsView;
  foods: readonly ShelfFood[];
  shelf: FoodShelfView | undefined;
  onMark: (food: ShelfFood, atHome: boolean) => void;
}) {
  const [text, setText] = useState('');
  const [all, setAll] = useState(false);
  const query = useDeferredValue(text.trim());
  const { search, results } = useFoodSearch(shelf, query, null);
  const marked = new Set(foods.map(keyOf));
  const pantry = pantryOf(home.usual, foods);
  const uses = new Map(home.usual.map(({ food, dishes }) => [keyOf(food), dishes]));
  const found: PantryFood[] = results
    .map((food) => ({ food, dishes: uses.get(keyOf(food)) ?? null }))
    .sort((a, b) => (b.dishes ?? 0) - (a.dishes ?? 0));
  const shown = query === ''
    ? pantry.filter(({ food }, index) => all || index < firstFoods || marked.has(keyOf(food)))
    : found;
  return (
    <section aria-labelledby="pantry-title" className="min-w-0 space-y-3">
      <div className="flex items-baseline justify-between gap-3">
        <h3 id="pantry-title" className="font-semibold">{say('Sua despensa')}</h3>
        <p className="text-sm text-muted tabular-nums" data-testid="pantry-count">
          {foods.length === 1 ? say('1 alimento') : `${foods.length} ${say('alimentos')}`}
        </p>
      </div>
      <Boards
        foods={foods}
        waiting={home.usual.map(({ food }) => food).filter((food) => !marked.has(keyOf(food)))}
      />
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-3 size-4 text-muted" aria-hidden />
        <Input
          type="search"
          className="pl-9"
          aria-label={say('Buscar o que tenho em casa')}
          placeholder={say('Tenho em casa…')}
          autoComplete="off"
          data-testid="pantry-search"
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
      </div>
      {query !== '' && search.isPending ? <p role="status" className="text-sm text-muted">{say('Buscando alimentos…')}</p> : null}
      {query !== '' && search.isError ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-danger">
          <p>{say('Não foi possível buscar alimentos.')}</p>
          <Button size="sm" variant="outline" onClick={() => { search.refetch().catch(() => undefined); }}>{say('Tentar de novo')}</Button>
        </div>
      ) : null}
      {query !== '' && search.isSuccess && found.length === 0
        ? <p className="text-sm text-muted">{noFood(query, null)}</p> : null}
      {/* On a phone the foods slide in two rows, so the dishes stay near the answer. */}
      <ul className={cn(
        'grid gap-2 lg:grid-cols-3',
        all && query === ''
          ? 'grid-cols-3 min-[420px]:grid-cols-4'
          : 'max-lg:snap-x max-lg:auto-cols-[6.5rem] max-lg:grid-flow-col max-lg:grid-rows-2 max-lg:overflow-x-auto max-lg:pb-2',
      )}
      >
        {shown.map((item) => {
          const atHome = marked.has(keyOf(item.food));
          return (
            <PantryTile
              key={keyOf(item.food)}
              item={item}
              atHome={atHome}
              onMark={() => onMark(item.food, !atHome)}
            />
          );
        })}
      </ul>
      {query !== '' || pantry.length <= firstFoods ? null : (
        <Button variant="outline" size="sm" aria-expanded={all} data-testid="pantry-all" onClick={() => setAll(!all)}>
          {all ? say('Ver menos') : `${say('Ver os')} ${pantry.length} ${say('alimentos')}`}
        </Button>
      )}
    </section>
  );
}

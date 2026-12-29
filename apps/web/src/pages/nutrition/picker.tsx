import {
  useDeferredValue, useState, type KeyboardEvent, type ReactNode,
} from 'react';
import {
  Ban, Camera, ChevronLeft, Pencil, Plus, ScanBarcode, Search, Star, Trash2,
} from 'lucide-react';
import type { FoodShelfView, ShelfFood } from '@x-nurse/contracts';
import {
  Button, Input, Tabs, cn,
} from '@x-nurse/ui';
import { formatNumber } from '../../format';
import {
  finePointer, keyOf, nutrientIn, portionOf,
} from './amounts';
import { noFood } from './copy';
import { FoodThumb } from './food-thumb';
import { useFoodSearch, useFoodShelf, type Run } from './use-nutrition';
import { dropMeal, markFavorite } from './saved-meals';
import { say, spokenTree } from '../../say';

const categories = spokenTree([
  'Carnes', 'Frutos do Mar', 'Ovos', 'Laticínios', 'Grãos', 'Leguminosas', 'Vegetais',
  'Frutas', 'Oleaginosas', 'Óleos e Gorduras', 'Bebidas', 'Doces', 'Suplementos', 'Outros',
]);

type Shelf = 'recent' | 'favorites' | 'meals' | 'own' | 'catalog';

const shelfTabs: { id: Shelf; label: string }[] = spokenTree([
  { id: 'recent', label: 'Recentes' },
  { id: 'favorites', label: 'Favoritos' },
  { id: 'meals', label: 'Refeições' },
  { id: 'own', label: 'Meus' },
  { id: 'catalog', label: 'Catálogo' },
]);

export function AvoidedFlag() {
  return (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-border bg-elevated px-2 py-0.5 text-xs text-foreground">
      <Ban className="size-3" aria-hidden />
      {say('Evitar')}
    </span>
  );
}

/** Names the foods of a dish that the member avoids. It can still be eaten (014/AC-046.2). */
export function AvoidedNotice({ foods }: {
  foods: readonly { name: string; foodId: string | null; ownFoodId: string | null }[];
}) {
  const avoided = new Set(useFoodShelf().data?.avoided.map(keyOf));
  const names = foods.filter((food) => avoided.has(keyOf(food))).map(({ name }) => name);
  return names.length === 0 ? null : (
    <p role="status" className="flex items-start gap-2 rounded-xl border border-warning/50 p-3 text-sm" data-testid="avoided-notice">
      <Ban className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
      {`${say('Tem alimento que você evita: ')}${[...new Set(names)].join(', ')}.`}
    </p>
  );
}

/** Arrow keys walk the results without leaving the list. */
function walk(event: KeyboardEvent<HTMLElement>): void {
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') {
    return;
  }
  const buttons = [...event.currentTarget.querySelectorAll<HTMLElement>('[data-food-pick]')];
  const at = buttons.indexOf(document.activeElement as HTMLElement);
  const next = buttons[at + (event.key === 'ArrowDown' ? 1 : -1)];
  event.preventDefault();
  (next ?? event.currentTarget.querySelector<HTMLElement>('[data-food-search]'))?.focus();
}

/** One food of a list: choosing it, marking it as favorite, and what the member said about it. */
export function FoodRow({
  food, hint, favorite, avoided, onAdd, onFavorite, onEdit, icon, children,
}: {
  food: ShelfFood;
  hint?: string;
  favorite: boolean;
  /** Marked by the member; the food can still be logged (014/FR-046). */
  avoided: boolean;
  onAdd: () => void;
  onFavorite: () => void;
  onEdit?: (() => void) | undefined;
  icon?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <li className="flex items-center gap-1 rounded-lg hover:bg-elevated">
      <button
        type="button"
        data-food-pick
        data-testid={`nutrition-food-${keyOf(food)}`}
        onClick={onAdd}
        className="flex min-w-0 flex-1 items-center gap-3 rounded-lg p-2 text-left"
      >
        <FoodThumb name={food.name} category={food.category} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">
            {food.name}
            {food.brand === null ? null : <span className="text-muted">{` · ${food.brand}`}</span>}
          </span>
          <span className="block text-xs text-muted">
            {hint ?? `${say('100 g: ')}${formatNumber(food.per100.calories ?? 0, 0)}${say(' kcal · P ')}${formatNumber(food.per100.protein ?? 0, 0)}${say(' · C ')}${formatNumber(food.per100.carbohydrate ?? 0, 0)}${say(' · G ')}${formatNumber(food.per100.fat ?? 0, 0)}`}
          </span>
        </span>
        {avoided ? <AvoidedFlag /> : null}
        {icon ?? <Plus className="size-4 shrink-0 text-primary" aria-hidden />}
      </button>
      {onEdit === undefined ? null : (
        <Button variant="ghost" size="icon" aria-label={`${say('Editar ')}${food.name}`} onClick={onEdit}><Pencil /></Button>
      )}
      {children}
      <Button
        variant="ghost"
        size="icon"
        aria-pressed={favorite}
        aria-label={`${say('Favorito: ')}${food.name}`}
        data-testid={`nutrition-favorite-${keyOf(food)}`}
        onClick={onFavorite}
      >
        <Star className={favorite ? 'fill-primary-text text-primary' : 'text-muted'} />
      </Button>
    </li>
  );
}

/** The food groups of the catalog, each with a food of its own. */
export function CategoryGrid({ onChoose, wide = false }: {
  onChoose: (category: string) => void; wide?: boolean;
}) {
  return (
    <ul className={cn('grid grid-cols-3 gap-2', wide && 'sm:grid-cols-4 sm:gap-3 xl:grid-cols-5')}>
      {categories.map((name) => (
        <li key={name}>
          <button
            type="button"
            data-food-pick
            onClick={() => onChoose(name)}
            className="flex h-full w-full flex-col items-center gap-1 rounded-xl border border-border bg-card p-2 pb-3 text-center text-sm font-medium transition-colors hover:border-primary-text hover:bg-elevated motion-reduce:transition-none"
          >
            <FoodThumb name="" category={name} className="size-16 bg-transparent sm:size-20" />
            <span className="leading-tight text-balance">{name}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

export type PickerProps = {
  shelf: FoodShelfView | undefined;
  onAdd: (items: readonly { food: ShelfFood; grams?: number }[]) => void;
  /** A search already written when the picker opens. */
  startText?: string;
  /** Opens the barcode reader (021/FR-002). */
  onScan?: () => void;
  /** Opens the meal photo (021/FR-010). */
  onPhoto?: () => void;
  /** Opens the form of an own food; without it the picker only chooses. */
  onOwnFood?: (food: ShelfFood | null) => void;
  run: Run;
  onFailure: (text: string | null) => void;
};

function SavedMeals({
  shelf, onAdd, run, onFailure,
}: Pick<PickerProps, 'shelf' | 'onAdd' | 'run' | 'onFailure'>) {
  const [leaving, setLeaving] = useState<string | null>(null);
  const [portions, setPortions] = useState<Record<string, string>>({});
  if (!shelf?.savedMeals.length) {
    return <p className="p-4 text-center text-sm text-muted">{say('Salve uma refeição do dia e use de novo com um toque.')}</p>;
  }
  return (
    <ul className="space-y-2">
      {shelf.savedMeals.map((meal) => {
        const eaten = Number(portions[meal.id] ?? '1');
        const part = meal.yieldPortions === null ? 1 : eaten / meal.yieldPortions;
        const ready = portionOf(meal.items, part);
        const gone = meal.items.filter(({ food }) => food === null).map(({ foodName }) => foodName);
        const calories = ready.reduce((sum, { food, grams }) => (
          sum + nutrientIn(food, 'calories', grams)
        ), 0);
        return (
          <li key={meal.id} className="rounded-lg border border-border p-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="min-w-40 flex-1">
                <p className="text-sm font-medium">{meal.name}</p>
                <p className="text-xs text-muted">
                  {`${formatNumber(calories, 0)}${say(' kcal · ')}${ready.map(({ food }) => food.name).join(', ')}`}
                </p>
                {gone.length === 0 ? null : (
                  <p className="mt-1 text-xs text-muted">{`${say('Fora do catálogo, não entra: ')}${gone.join(', ')}`}</p>
                )}
              </div>
              {meal.yieldPortions === null ? null : (
                <label className="flex items-center gap-2 text-xs text-muted">
                  <span>{`${say('Porções, de ')}${formatNumber(meal.yieldPortions, meal.yieldPortions % 1 === 0 ? 0 : 1)}`}</span>
                  <Input
                    type="number"
                    inputMode="decimal"
                    min="0.25"
                    step="any"
                    className="w-16 text-center tabular-nums"
                    aria-label={`${say('Porções de ')}${meal.name}`}
                    value={portions[meal.id] ?? '1'}
                    onChange={(event) => setPortions({
                      ...portions, [meal.id]: event.target.value,
                    })}
                  />
                </label>
              )}
              <Button size="sm" variant="secondary" data-food-pick disabled={ready.length === 0 || !(part > 0)} onClick={() => onAdd(ready)}>{say('Usar')}</Button>
              <Button
                size={leaving === meal.id ? 'sm' : 'icon'}
                variant={leaving === meal.id ? 'destructive' : 'ghost'}
                aria-label={leaving === meal.id ? `${say('Confirmar exclusão de ')}${meal.name}` : `${say('Excluir ')}${meal.name}`}
                onClick={() => {
                  if (leaving !== meal.id) {
                    setLeaving(meal.id);
                    return;
                  }
                  run((token) => dropMeal(token, meal, say('Refeição salva excluída')))
                    .then(onFailure).catch(() => undefined);
                }}
              >
                {leaving === meal.id ? say('Excluir?') : <Trash2 />}
              </Button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** Where a food is chosen: search, recent, favorites, meals and recipes, own foods, catalog. */
export function Picker({
  shelf, startText = '', onAdd, onOwnFood, onScan, onPhoto, run, onFailure,
}: PickerProps) {
  const [tab, setTab] = useState<Shelf | null>(null);
  const [text, setText] = useState(startText);
  const [category, setCategory] = useState<string | null>(null);
  const query = useDeferredValue(text.trim());
  const searching = query !== '' || category !== null;
  const { search, results } = useFoodSearch(shelf, query, category);
  const recent = shelf?.recent ?? [];
  const favorites = new Set(shelf?.favorites.map(keyOf));
  const avoided = new Set(shelf?.avoided.map(keyOf));
  const open = tab ?? (shelf !== undefined && shelf.recent.length === 0 ? 'catalog' : 'recent');
  const row = (food: ShelfFood, grams?: number) => (
    <FoodRow
      key={keyOf(food)}
      food={food}
      {...(grams === undefined ? {} : {
        hint: `${say('Última vez: ')}${formatNumber(grams, 0)}${say(' g · ')}${formatNumber(nutrientIn(food, 'calories', grams), 0)} kcal`,
      })}
      favorite={favorites.has(keyOf(food))}
      avoided={avoided.has(keyOf(food))}
      onAdd={() => onAdd([grams === undefined ? { food } : { food, grams }])}
      onFavorite={() => {
        run((key) => markFavorite(key, food, !favorites.has(keyOf(food))))
          .then(onFailure).catch(() => undefined);
      }}
      onEdit={food.ownFoodId === null || !onOwnFood ? undefined : () => onOwnFood(food)}
    />
  );
  const empty = (message: string) => <p className="p-4 text-center text-sm text-muted">{message}</p>;
  const list = (foods: readonly ShelfFood[], message: string) => (
    foods.length === 0 ? empty(message) : <ul>{foods.map((food) => row(food))}</ul>
  );
  return (
    // The arrow keys only move focus between the buttons and the field inside.
    <div className="space-y-3" onKeyDown={walk}>
      <div className="flex gap-2">
      <div className="relative flex-1">
        <Search className="pointer-events-none absolute left-3 top-3 size-4 text-muted" aria-hidden />
        <Input
          type="search"
          className="pl-9"
          aria-label={say('Buscar alimento')}
          placeholder={say('Buscar alimento')}
          autoComplete="off"
          data-testid="nutrition-food-search"
          data-food-search
          {...(finePointer() ? { 'data-autofocus': true } : {})}
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            const first = results[0];
            if (event.key === 'Enter' && !event.metaKey && !event.ctrlKey && first && searching) {
              event.preventDefault();
              onAdd([{ food: first }]);
              setText('');
            }
          }}
        />
      </div>
      {onScan ? (
        <Button variant="outline" size="icon" className="shrink-0" aria-label={say('Ler código de barras')} data-testid="barcode-open" onClick={onScan}><ScanBarcode /></Button>
      ) : null}
      {onPhoto ? (
        <Button variant="outline" size="icon" className="shrink-0" aria-label={say('Registrar por foto')} data-testid="photo-open" onClick={onPhoto}><Camera /></Button>
      ) : null}
      </div>
      {category === null ? null : (
        <Button variant="secondary" size="sm" onClick={() => setCategory(null)}>
          <ChevronLeft />
          {category}
        </Button>
      )}
      {searching ? (
        <div>
          {search.isPending ? (
            <p role="status" data-testid="nutrition-food-search-loading" className="p-4 text-center text-sm text-muted">{say('Buscando alimentos…')}</p>
          ) : null}
          {search.isError ? (
            <div role="alert" data-testid="nutrition-food-search-error" className="flex flex-wrap items-center gap-2 rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">
              <p>{say('Não foi possível buscar alimentos. Verifique a conexão e tente de novo.')}</p>
              <Button size="sm" variant="outline" onClick={() => { search.refetch().catch(() => undefined); }}>{say('Tentar de novo')}</Button>
            </div>
          ) : null}
          {search.isSuccess && results.length === 0 ? (
            <div data-testid="nutrition-food-search-empty" className="space-y-3 p-4 text-center text-sm text-muted">
              <p>{noFood(query, category)}</p>
              {onOwnFood ? <Button variant="outline" size="sm" onClick={() => onOwnFood(null)}>{say('Criar meu alimento')}</Button> : null}
            </div>
          ) : null}
          <ul data-testid="nutrition-results">{results.map((food) => row(food))}</ul>
        </div>
      ) : (
        <>
          <Tabs tabs={shelfTabs} value={open} onChange={setTab} label={say('Onde escolher')} />
          {open === 'recent' && recent.length === 0 ? empty(say('O que você registrar aparece aqui.')) : null}
          {open === 'recent' ? <ul>{recent.map((one) => row(one.food, one.grams))}</ul> : null}
          {open === 'favorites' ? list(shelf?.favorites ?? [], say('Toque na estrela de um alimento para guardá-lo aqui.')) : null}
          {open === 'meals' ? (
            <SavedMeals shelf={shelf} onAdd={onAdd} run={run} onFailure={onFailure} />
          ) : null}
          {open === 'own' ? (
            <>
              {onOwnFood ? (
                <Button variant="outline" size="sm" data-testid="nutrition-own-food-new" onClick={() => onOwnFood(null)}>
                  <Plus />
                  {say('Criar meu alimento')}
                </Button>
              ) : null}
              {list(shelf?.ownFoods ?? [], say('Cadastre pelo rótulo o que você usa sempre.'))}
            </>
          ) : null}
          {open === 'catalog' ? (
            <CategoryGrid onChoose={setCategory} />
          ) : null}
        </>
      )}
    </div>
  );
}

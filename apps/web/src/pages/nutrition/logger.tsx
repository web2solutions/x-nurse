import {
  useDeferredValue, useEffect, useRef, useState, type KeyboardEvent,
} from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ChevronLeft, Minus, Pencil, Plus, Search, Star, Trash2,
} from 'lucide-react';
import type {
  FoodShelfView, MealSlot, NutritionDayView, ShelfFood,
} from '@x-nurse/contracts';
import { mealSlots } from '@x-nurse/contracts';
import {
  Button, Dialog, Field, Input, Select, Tabs, cn,
} from '@x-nurse/ui';
import { api } from '../../api';
import { formatNumber } from '../../format';
import { useToken } from '../training-hooks';
import {
  dayText, gramsOf, keyOf, macros, nutrientIn, photoOf, pickOf, refOf, type BasketItem,
} from './amounts';
import { macroNames, mealNames, unitNames } from './copy';
import { FoodThumb } from './food-thumb';
import { OwnFoodForm } from './own-food-form';
import { useFoodShelf, type Run } from './use-nutrition';

const categories = [
  'Carnes', 'Frutos do Mar', 'Laticínios', 'Grãos', 'Leguminosas', 'Vegetais', 'Frutas',
  'Oleaginosas', 'Óleos e Gorduras', 'Bebidas', 'Doces', 'Suplementos', 'Outros',
];

type Shelf = 'recent' | 'favorites' | 'meals' | 'own' | 'catalog';

const shelfTabs: { id: Shelf; label: string }[] = [
  { id: 'recent', label: 'Recentes' },
  { id: 'favorites', label: 'Favoritos' },
  { id: 'meals', label: 'Refeições' },
  { id: 'own', label: 'Meus' },
  { id: 'catalog', label: 'Catálogo' },
];

const finePointer = () => window.matchMedia('(pointer: fine)').matches;

function newItem(food: ShelfFood, grams?: number): BasketItem {
  return {
    key: crypto.randomUUID(),
    food,
    quantity: grams === undefined && food.serving !== null ? '1' : String(grams ?? 100),
    unit: grams === undefined && food.serving !== null ? food.serving.unit : 'g',
  };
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

function FoodRow({
  food, hint, favorite, onAdd, onFavorite, onEdit,
}: {
  food: ShelfFood;
  hint?: string;
  favorite: boolean;
  onAdd: () => void;
  onFavorite: () => void;
  onEdit?: (() => void) | undefined;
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
        <FoodThumb category={food.category} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">
            {food.name}
            {food.brand === null ? null : <span className="text-muted">{` · ${food.brand}`}</span>}
          </span>
          <span className="block text-xs text-muted">
            {hint ?? `100 g: ${formatNumber(food.per100.calories ?? 0, 0)} kcal · P ${
              formatNumber(food.per100.protein ?? 0, 0)} · C ${
              formatNumber(food.per100.carbohydrate ?? 0, 0)} · G ${
              formatNumber(food.per100.fat ?? 0, 0)}`}
          </span>
        </span>
        <Plus className="size-4 shrink-0 text-primary" aria-hidden />
      </button>
      {onEdit === undefined ? null : (
        <Button variant="ghost" size="icon" aria-label={`Editar ${food.name}`} onClick={onEdit}><Pencil /></Button>
      )}
      <Button
        variant="ghost"
        size="icon"
        aria-pressed={favorite}
        aria-label={`Favorito: ${food.name}`}
        data-testid={`nutrition-favorite-${keyOf(food)}`}
        onClick={onFavorite}
      >
        <Star className={favorite ? 'fill-primary-text text-primary' : 'text-muted'} />
      </Button>
    </li>
  );
}

function BasketRow({
  item, onChange, onRemove, onDone,
}: {
  item: BasketItem;
  onChange: (change: Partial<BasketItem>) => void;
  onRemove: () => void;
  onDone: () => void;
}) {
  const { food } = item;
  const units = [...(food.serving === null ? [] : [food.serving.unit]), 'g', 'oz', 'lb'];
  const step = item.unit === 'g' ? 10 : 0.5;
  const move = (by: number) => onChange({
    quantity: String(Math.max(step, Number((Number(item.quantity) + by).toFixed(2)))),
  });
  const grams = gramsOf(item);
  return (
    <li className="space-y-2 rounded-lg border border-border bg-surface p-3" data-testid={`nutrition-item-${keyOf(food)}`}>
      <div className="flex items-start gap-3">
        <FoodThumb category={food.category} className="size-8" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">{food.name}</p>
          <p className="text-xs text-muted">
            {`${item.unit === 'g' ? '' : `${formatNumber(grams, 0)} g · `}${
              formatNumber(nutrientIn(food, 'calories', grams), 0)} kcal · P ${
              formatNumber(nutrientIn(food, 'protein', grams))} g`}
          </p>
        </div>
        <Button variant="ghost" size="icon" aria-label={`Tirar ${food.name}`} onClick={onRemove}><Trash2 /></Button>
      </div>
      <div className="flex items-center gap-2">
        <Button variant="outline" size="icon" className="shrink-0" aria-label={`Menos ${food.name}`} onClick={() => move(-step)}><Minus /></Button>
        <Input
          type="number"
          inputMode="decimal"
          min="0"
          step="any"
          className="w-20 shrink-0 text-center font-mono tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
          aria-label={`Quantidade de ${food.name}`}
          aria-invalid={grams > 0 ? undefined : true}
          data-testid="nutrition-quantity"
          data-quantity={item.key}
          value={item.quantity}
          onChange={(event) => onChange({ quantity: event.target.value })}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.metaKey && !event.ctrlKey) {
              event.preventDefault();
              onDone();
            }
          }}
        />
        <Button variant="outline" size="icon" className="shrink-0" aria-label={`Mais ${food.name}`} onClick={() => move(step)}><Plus /></Button>
        <Select
          aria-label={`Unidade de ${food.name}`}
          data-testid="nutrition-unit"
          value={item.unit}
          onChange={(event) => {
            const unit = event.target.value as BasketItem['unit'];
            onChange({ unit, quantity: unit === 'g' ? String(Math.round(grams) || 100) : '1' });
          }}
        >
          {units.map((unit) => <option key={unit} value={unit}>{unitNames[unit]}</option>)}
        </Select>
      </div>
    </li>
  );
}

/** How the day stays after saving, before saving (014/FR-005). */
function Preview({ day, items }: { day: NutritionDayView; items: readonly BasketItem[] }) {
  const added = (key: string) => (
    items.reduce((sum, item) => sum + nutrientIn(item.food, key, gramsOf(item)), 0)
  );
  const after = day.consumed.calories + added('calories');
  return (
    <div className="space-y-1 text-sm" data-testid="nutrition-preview" aria-live="polite">
      <p>
        <span className="text-muted">Depois de salvar: </span>
        <span className="font-mono font-semibold tabular-nums">{formatNumber(after, 0)}</span>
        {day.target === null ? ' kcal' : ` de ${formatNumber(day.target.calories, 0)} kcal`}
      </p>
      <p className="text-xs text-muted">
        {macros.map((macro) => (
          `${macroNames[macro]} ${formatNumber(day.consumed[macro] + added(macro), 0)}${
            day.target === null ? '' : `/${formatNumber(day.target[macro], 0)}`} g`
        )).join(' · ')}
      </p>
    </div>
  );
}

type PickerProps = {
  shelf: FoodShelfView | undefined;
  onAdd: (items: readonly { food: ShelfFood; grams?: number }[]) => void;
  onOwnFood: (food: ShelfFood | null) => void;
  run: Run;
  onFailure: (text: string | null) => void;
};

function SavedMeals({
  shelf, onAdd, run, onFailure,
}: Omit<PickerProps, 'onOwnFood'>) {
  const [leaving, setLeaving] = useState<string | null>(null);
  if (!shelf?.savedMeals.length) {
    return <p className="p-4 text-center text-sm text-muted">Salve uma refeição do dia e use de novo com um toque.</p>;
  }
  return (
    <ul className="space-y-2">
      {shelf.savedMeals.map((meal) => {
        const ready = meal.items.flatMap(({ food, grams }) => (
          food === null ? [] : [{ food, grams }]
        ));
        const gone = meal.items.filter(({ food }) => food === null).map(({ foodName }) => foodName);
        const calories = ready.reduce((sum, { food, grams }) => (
          sum + nutrientIn(food, 'calories', grams)
        ), 0);
        return (
          <li key={meal.id} className="rounded-lg border border-border p-3">
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">{meal.name}</p>
                <p className="text-xs text-muted">
                  {`${formatNumber(calories, 0)} kcal · ${ready.map(({ food }) => food.name).join(', ')}`}
                </p>
                {gone.length === 0 ? null : (
                  <p className="mt-1 text-xs text-muted">{`Fora do catálogo, não entra: ${gone.join(', ')}`}</p>
                )}
              </div>
              <Button size="sm" variant="secondary" data-food-pick disabled={ready.length === 0} onClick={() => onAdd(ready)}>Usar</Button>
              <Button
                size={leaving === meal.id ? 'sm' : 'icon'}
                variant={leaving === meal.id ? 'destructive' : 'ghost'}
                aria-label={leaving === meal.id ? `Confirmar exclusão de ${meal.name}` : `Excluir ${meal.name}`}
                onClick={() => {
                  if (leaving !== meal.id) {
                    setLeaving(meal.id);
                    return;
                  }
                  run((token) => api.deleteSavedMeal(token, meal.id).then(() => 'Refeição salva excluída'))
                    .then(onFailure).catch(() => undefined);
                }}
              >
                {leaving === meal.id ? 'Excluir?' : <Trash2 />}
              </Button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function Picker({
  shelf, onAdd, onOwnFood, run, onFailure,
}: PickerProps) {
  const token = useToken();
  const [tab, setTab] = useState<Shelf | null>(null);
  const [text, setText] = useState('');
  const [category, setCategory] = useState<string | null>(null);
  const query = useDeferredValue(text.trim());
  const searching = query !== '' || category !== null;
  const search = useQuery({
    queryKey: ['nutrition-foods', token, query, category],
    queryFn: () => api.nutritionFoods(token, query, category ?? undefined),
    enabled: searching,
    retry: 1,
  });
  const recent = shelf?.recent ?? [];
  const favorites = new Set(shelf?.favorites.map(keyOf));
  const open = tab ?? (shelf !== undefined && shelf.recent.length === 0 ? 'catalog' : 'recent');
  const needle = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const own = query === '' || category !== null ? [] : (shelf?.ownFoods ?? [])
    .filter((food) => needle(`${food.name} ${food.brand ?? ''}`).includes(needle(query)));
  const results = [...own, ...(search.data ?? []).map(pickOf)];
  const row = (food: ShelfFood, grams?: number) => (
    <FoodRow
      key={keyOf(food)}
      food={food}
      {...(grams === undefined ? {} : {
        hint: `Última vez: ${formatNumber(grams, 0)} g · ${
          formatNumber(nutrientIn(food, 'calories', grams), 0)} kcal`,
      })}
      favorite={favorites.has(keyOf(food))}
      onAdd={() => onAdd([grams === undefined ? { food } : { food, grams }])}
      onFavorite={() => {
        run((key) => api.setFavoriteFood(key, {
          ...refOf(food), favorite: !favorites.has(keyOf(food)),
        }).then(() => undefined)).then(onFailure).catch(() => undefined);
      }}
      onEdit={food.ownFoodId === null ? undefined : () => onOwnFood(food)}
    />
  );
  const empty = (message: string) => <p className="p-4 text-center text-sm text-muted">{message}</p>;
  const list = (foods: readonly ShelfFood[], message: string) => (
    foods.length === 0 ? empty(message) : <ul>{foods.map((food) => row(food))}</ul>
  );
  return (
    // The arrow keys only move focus between the buttons and the field inside.
    <div className="space-y-3" onKeyDown={walk}>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-3 size-4 text-muted" aria-hidden />
        <Input
          type="search"
          className="pl-9"
          aria-label="Buscar alimento"
          placeholder="Buscar alimento"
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
      {category === null ? null : (
        <Button variant="secondary" size="sm" onClick={() => setCategory(null)}>
          <ChevronLeft />
          {category}
        </Button>
      )}
      {searching ? (
        <div>
          {search.isPending ? (
            <p role="status" data-testid="nutrition-food-search-loading" className="p-4 text-center text-sm text-muted">Buscando alimentos…</p>
          ) : null}
          {search.isError ? (
            <div role="alert" data-testid="nutrition-food-search-error" className="flex flex-wrap items-center gap-2 rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">
              <p>Não foi possível buscar alimentos. Verifique a conexão e tente de novo.</p>
              <Button size="sm" variant="outline" onClick={() => { search.refetch().catch(() => undefined); }}>Tentar de novo</Button>
            </div>
          ) : null}
          {search.isSuccess && results.length === 0 ? (
            <div data-testid="nutrition-food-search-empty" className="space-y-3 p-4 text-center text-sm text-muted">
              <p>{`Nenhum alimento encontrado para “${query}”. Cadastre pelo rótulo e use quando quiser.`}</p>
              <Button variant="outline" size="sm" onClick={() => onOwnFood(null)}>Criar meu alimento</Button>
            </div>
          ) : null}
          <ul data-testid="nutrition-results">{results.map((food) => row(food))}</ul>
        </div>
      ) : (
        <>
          <Tabs tabs={shelfTabs} value={open} onChange={setTab} label="Onde escolher" />
          {open === 'recent' && recent.length === 0 ? empty('O que você registrar aparece aqui.') : null}
          {open === 'recent' ? <ul>{recent.map((one) => row(one.food, one.grams))}</ul> : null}
          {open === 'favorites' ? list(shelf?.favorites ?? [], 'Toque na estrela de um alimento para guardá-lo aqui.') : null}
          {open === 'meals' ? (
            <SavedMeals shelf={shelf} onAdd={onAdd} run={run} onFailure={onFailure} />
          ) : null}
          {open === 'own' ? (
            <>
              <Button variant="outline" size="sm" data-testid="nutrition-own-food-new" onClick={() => onOwnFood(null)}>
                <Plus />
                Criar meu alimento
              </Button>
              {list(shelf?.ownFoods ?? [], 'Cadastre pelo rótulo o que você usa sempre.')}
            </>
          ) : null}
          {open === 'catalog' ? (
            <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {categories.map((name) => {
                const photo = photoOf(name);
                return (
                  <li key={name}>
                    <button
                      type="button"
                      data-food-pick
                      onClick={() => setCategory(name)}
                      className="relative flex h-20 w-full items-end overflow-hidden rounded-lg border border-border bg-elevated p-2 text-left text-sm font-medium hover:border-primary"
                    >
                      {photo === null ? null : (
                        <>
                          <img src={photo} alt="" loading="lazy" className="absolute inset-0 size-full object-cover" />
                          <span className="absolute inset-0 bg-linear-to-t from-background to-background/20" aria-hidden />
                        </>
                      )}
                      <span className="relative">{name}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : null}
        </>
      )}
    </div>
  );
}

/**
 * Logs several foods into one meal in one step (014/FR-002). On a wide screen the foods to pick
 * and the meal stay side by side; on a phone the member switches between them.
 */
export function Logger({
  day, slot: initialSlot, time, run, busy, onClose,
}: {
  day: NutritionDayView; slot: MealSlot; time: string; run: Run; busy: boolean; onClose: () => void;
}) {
  const shelf = useFoodShelf();
  const body = useRef<HTMLDivElement>(null);
  const [slot, setSlot] = useState(initialSlot);
  const [eatenAt, setEatenAt] = useState(time);
  const [items, setItems] = useState<readonly BasketItem[]>([]);
  const [reviewing, setReviewing] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [ownFood, setOwnFood] = useState<{ food: ShelfFood | null } | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [added, setAdded] = useState<string | null>(null);

  useEffect(() => {
    if (added !== null && finePointer()) {
      const field = body.current?.querySelector<HTMLInputElement>(`[data-quantity="${added}"]`);
      field?.focus();
      field?.select();
    }
  }, [added]);

  const add = (foods: readonly { food: ShelfFood; grams?: number }[]) => {
    const fresh = foods.map(({ food, grams }) => newItem(food, grams));
    setItems((now) => [...now, ...fresh].slice(0, 30));
    setFailure(null);
    setAdded(fresh.length === 1 ? fresh[0]!.key : null);
  };
  const calories = items.reduce((sum, item) => sum + nutrientIn(item.food, 'calories', gramsOf(item)), 0);
  const ready = items.length > 0 && items.every((item) => gramsOf(item) > 0) && !busy;
  const count = items.length === 1 ? '1 alimento' : `${items.length} alimentos`;
  const save = () => {
    if (!ready) {
      return;
    }
    run(async (token) => {
      await api.logMeal(token, {
        localDay: day.localDay,
        mealSlot: slot,
        eatenAt: eatenAt === '' ? null : eatenAt,
        items: items.map((item) => ({
          ...refOf(item.food), quantity: Number(item.quantity), unit: item.unit,
        })),
      });
      return `${count} em ${mealNames[slot]}`;
    }, items).then((reason) => {
      setFailure(reason);
      if (reason === null) {
        onClose();
      }
    }).catch(() => undefined);
  };
  const leave = () => {
    if (items.length === 0 || leaving) {
      onClose();
    } else {
      setLeaving(true);
    }
  };
  const when = day.localDay === day.today ? 'Hoje' : dayText(day.localDay, { weekday: 'long', day: 'numeric', month: 'long' });

  if (ownFood !== null) {
    return (
      <Dialog
        key="own-food"
        side
        open
        onClose={() => setOwnFood(null)}
        title={ownFood.food === null ? 'Criar meu alimento' : 'Editar meu alimento'}
        description="Copie os valores do rótulo. Só você vê este alimento."
      >
        <OwnFoodForm
          food={ownFood.food}
          run={run}
          busy={busy}
          onDone={(saved) => {
            setOwnFood(null);
            if (saved !== null && ownFood.food === null) {
              add([{ food: saved }]);
            }
          }}
        />
      </Dialog>
    );
  }
  return (
    <Dialog
      key="logger"
      side
      open
      onClose={leave}
      title={`Registrar em ${mealNames[slot]}`}
      description={when}
      footer={items.length === 0 ? null : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Preview day={day} items={items} />
          <div className="flex w-full gap-2 sm:w-auto">
            <Button variant="outline" className="flex-1 lg:hidden" data-testid="nutrition-review" onClick={() => setReviewing(!reviewing)}>
              {reviewing ? 'Escolher mais' : `Ver ${count}`}
            </Button>
            <Button className="flex-1" data-testid="nutrition-log" disabled={!ready} onClick={save}>
              {`Salvar ${formatNumber(calories, 0)} kcal`}
            </Button>
          </div>
        </div>
      )}
    >
      {/* Ctrl or Cmd with Enter saves from any control inside. */}
      <div
        ref={body}
        className="space-y-4"
        onKeyDown={(event) => {
          if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
            event.preventDefault();
            save();
          }
        }}
      >
        <div className="grid grid-cols-[1fr_8rem] gap-3 lg:max-w-md">
          <Field label="Refeição">
            {(id) => (
              <Select id={id} data-testid="nutrition-slot" value={slot} onChange={(event) => setSlot(event.target.value as MealSlot)}>
                {mealSlots.map((one) => <option key={one} value={one}>{mealNames[one]}</option>)}
              </Select>
            )}
          </Field>
          <Field label="Horário">
            {(id) => (
              <Input id={id} type="time" data-testid="nutrition-time" value={eatenAt} onChange={(event) => setEatenAt(event.target.value)} />
            )}
          </Field>
        </div>
        {failure === null ? null : (
          <p role="alert" data-testid="nutrition-log-error" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{failure}</p>
        )}
        {leaving ? (
          <div role="alert" className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-elevated p-3 text-sm">
            <p className="flex-1">{`${count} sem salvar.`}</p>
            <Button size="sm" variant="outline" onClick={() => setLeaving(false)}>Continuar</Button>
            <Button size="sm" variant="destructive" onClick={onClose}>Descartar</Button>
          </div>
        ) : null}
        <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
          <div className={cn(reviewing && items.length > 0 && 'hidden lg:block')}>
            <Picker
              shelf={shelf.data}
              onAdd={add}
              onOwnFood={(food) => setOwnFood({ food })}
              run={run}
              onFailure={setFailure}
            />
          </div>
          <section
            aria-label="Nesta refeição"
            className={cn('space-y-3', !reviewing && 'hidden lg:block')}
          >
            <h3 className="text-sm font-semibold">Nesta refeição</h3>
            {items.length === 0 ? (
              <p className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted">
                Escolha os alimentos. Você ajusta as porções aqui.
              </p>
            ) : (
              <ul className="space-y-2">
                {items.map((item) => (
                  <BasketRow
                    key={item.key}
                    item={item}
                    onChange={(change) => setItems(items.map((one) => (
                      one.key === item.key ? { ...one, ...change } : one
                    )))}
                    onRemove={() => setItems(items.filter((one) => one.key !== item.key))}
                    onDone={() => body.current?.querySelector<HTMLElement>('[data-food-search]')?.focus()}
                  />
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </Dialog>
  );
}

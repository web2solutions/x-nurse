import { useState } from 'react';
import { ChefHat, Pencil, Trash2 } from 'lucide-react';
import type { FoodShelfView } from '@x-nurse/contracts';
import {
  Button, Card, Field, Input,
} from '@x-nurse/ui';
import { formatNumber } from '../../format';
import {
  gramsOf, macros, measuresOf, newItem, nutrientIn, portionOf, refOf, type BasketItem,
} from './amounts';
import { BasketRow } from './basket';
import { macroNames } from './copy';
import { Picker } from './picker';
import type { Run } from './use-nutrition';
import { dropMeal, keepMeal } from './saved-meals';
import { say } from '../../say';

export type SavedMeal = FoodShelfView['savedMeals'][number];

export const portions = (count: number) => (
  `${formatNumber(count, count % 1 === 0 ? 0 : 1)} ${count <= 1 ? say('porção') : say('porções')}`
);

/** Saved meals and recipes, with what one portion supplies (014/FR-045). */
export function RecipeList({
  meals, run, busy, onEdit, onFailure,
}: {
  meals: readonly SavedMeal[];
  run: Run;
  busy: boolean;
  onEdit: (meal: SavedMeal) => void;
  onFailure: (text: string | null) => void;
}) {
  const [leaving, setLeaving] = useState<string | null>(null);
  return (
    <ul className="grid gap-3 md:grid-cols-2">
      {meals.map((meal) => {
        const part = portionOf(meal.items, 1 / (meal.yieldPortions ?? 1));
        const one = (key: string) => (
          part.reduce((sum, { food, grams }) => sum + nutrientIn(food, key, grams), 0)
        );
        return (
          <li key={meal.id}>
            <Card className="flex h-full flex-col gap-3 p-4" data-testid={`recipe-${meal.id}`}>
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <h3 className="font-semibold">{meal.name}</h3>
                  <p className="text-sm text-muted">{meal.yieldPortions === null ? say('Refeição inteira') : `${say('Rende ')}${portions(meal.yieldPortions)}`}</p>
                </div>
                <Button variant="ghost" size="icon" aria-label={`${say('Editar ')}${meal.name}`} onClick={() => onEdit(meal)}><Pencil /></Button>
                <Button
                  size={leaving === meal.id ? 'sm' : 'icon'}
                  variant={leaving === meal.id ? 'destructive' : 'ghost'}
                  aria-label={leaving === meal.id ? `${say('Confirmar exclusão de ')}${meal.name}` : `${say('Excluir ')}${meal.name}`}
                  disabled={busy}
                  onClick={() => {
                    if (leaving !== meal.id) {
                      setLeaving(meal.id);
                      return;
                    }
                    run((token) => dropMeal(token, meal, `${meal.name}${say(' excluída')}`))
                      .then(onFailure).catch(() => undefined);
                  }}
                >
                  {leaving === meal.id ? say('Excluir?') : <Trash2 />}
                </Button>
              </div>
              <p className="text-sm">
                <span className="font-semibold tabular-nums">{`${formatNumber(one('calories'), 0)} kcal`}</span>
                <span className="text-muted">
                  {`${meal.yieldPortions === null ? '' : say(' por porção')} · ${macros.map((macro) => `${macroNames[macro]} ${formatNumber(one(macro), 0)} g`).join(' · ')}`}
                </span>
              </p>
              <p className="text-xs text-muted">
                {meal.items.map(({ foodName, grams }) => `${foodName} ${formatNumber(grams)} g`).join(', ')}
              </p>
            </Card>
          </li>
        );
      })}
    </ul>
  );
}

export function NoRecipes({ onNew }: { onNew: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-dashed border-border p-4">
      <ChefHat className="size-6 shrink-0 text-primary-text" aria-hidden />
      <p className="min-w-48 flex-1 text-sm text-muted">{say('Monte a panela inteira, diga quantas porções ela rende e registre só a que você comeu.')}</p>
      <Button variant="outline" onClick={onNew}>{say('Criar receita')}</Button>
    </div>
  );
}

/** Writes a recipe, or a meal eaten whole when it has no yield (014/FR-045). */
export function RecipeEditor({
  meal, shelf, run, busy, onDone,
}: {
  meal: SavedMeal | null;
  shelf: FoodShelfView | undefined;
  run: Run;
  busy: boolean;
  onDone: () => void;
}) {
  const [name, setName] = useState(meal?.name ?? '');
  const [yields, setYields] = useState(
    meal === null ? '4' : String(meal.yieldPortions ?? ''),
  );
  const [items, setItems] = useState<readonly BasketItem[]>(() => (
    portionOf(meal?.items ?? [], 1).map(({ food, grams }) => (
      newItem(food, measuresOf(shelf, food), grams)
    ))
  ));
  const [failure, setFailure] = useState<string | null>(null);
  const gone = (meal?.items ?? []).filter(({ food }) => food === null);
  const count = yields.trim() === '' ? null : Number(yields);
  const ready = name.trim() !== '' && items.length > 0 && !busy
    && items.every((item) => gramsOf(item) > 0) && (count === null || count > 0);
  const total = (key: string) => items.reduce((sum, item) => (
    sum + nutrientIn(item.food, key, gramsOf(item))
  ), 0) / (count !== null && count > 0 ? count : 1);
  return (
    <form
      className="space-y-5"
      data-testid="recipe-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (!ready) {
          return;
        }
        run((token) => keepMeal(token, {
          name: name.trim(),
          yieldPortions: count,
          items: items.map((item) => ({ ...refOf(item.food), grams: gramsOf(item) })),
        }, `${name.trim()} salva`, meal), items).then((reason) => {
          setFailure(reason);
          if (reason === null) {
            onDone();
          }
        }).catch(() => undefined);
      }}
    >
      <div className="grid gap-3 sm:grid-cols-[1fr_12rem]">
        <Field label={say('Nome da receita')}>
          {(id) => (
            <Input
              id={id}
              data-autofocus
              required
              maxLength={80}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          )}
        </Field>
        <Field label={say('Rende quantas porções')} hint={say('Vazio: comida inteira, de uma vez.')}>
          {(id) => (
            <Input id={id} type="number" inputMode="decimal" min="0.25" max="100" step="any" value={yields} onChange={(event) => setYields(event.target.value)} />
          )}
        </Field>
      </div>
      {gone.length === 0 ? null : (
        <p role="status" className="text-sm text-muted">{`${say('Fora do catálogo, sai ao salvar: ')}${gone.map(({ foodName }) => foodName).join(', ')}`}</p>
      )}
      <div className="flex flex-col-reverse gap-6 lg:grid lg:grid-cols-[1.2fr_1fr]">
        <Picker
          shelf={shelf}
          run={run}
          onFailure={setFailure}
          onAdd={(foods) => setItems([...items, ...foods.map(({ food, grams }) => (
            newItem(food, measuresOf(shelf, food), grams)
          ))].slice(0, 30))}
        />
        <section aria-label={say('Ingredientes')} className="space-y-3">
          <h3 className="text-sm font-semibold">{say('Ingredientes da receita inteira')}</h3>
          {items.length === 0 ? <p className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted">{say('Escolha os ingredientes e diga quanto vai na panela.')}</p> : (
            <ul className="space-y-2">
              {items.map((item) => (
                <BasketRow
                  key={item.key}
                  item={item}
                  onChange={(change) => setItems(items.map((one) => (
                    one.key === item.key ? { ...one, ...change } : one
                  )))}
                  onRemove={() => setItems(items.filter((one) => one.key !== item.key))}
                  onDone={() => undefined}
                />
              ))}
            </ul>
          )}
        </section>
      </div>
      {failure === null ? null : <p role="alert" className="text-sm text-danger">{failure}</p>}
      <div className="sticky -bottom-5 -mx-5 -mb-5 flex flex-wrap items-center justify-between gap-3 border-t border-border bg-card px-5 py-3">
        <p className="text-sm" data-testid="recipe-portion" aria-live="polite">
          <span className="font-semibold tabular-nums">{`${formatNumber(total('calories'), 0)} kcal`}</span>
          <span className="text-muted">{count === null ? say(' no total') : say(' por porção')}</span>
        </p>
        <Button type="submit" disabled={!ready} data-testid="recipe-save">{say('Salvar receita')}</Button>
      </div>
    </form>
  );
}

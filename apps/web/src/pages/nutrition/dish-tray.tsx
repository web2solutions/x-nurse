import { useDeferredValue, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { X } from 'lucide-react';
import type { DietRecipeView, PlateFood } from '@x-nurse/contracts';
import {
  Button, Card, Input, cn,
} from '@x-nurse/ui';
import { DishPlate } from '@x-nurse/ui/dish';
import { api } from '../../api';
import { formatNumber } from '../../format';
import { useToken } from '../nutrition-hooks';
import {
  gramsAt, nutrientIn, portionOf, refOf,
} from './amounts';
import { Chips } from './chips';
import { occasionNames } from './diet-text';
import { dishName, plateOf } from './dish-data';
import { useFoodShelf } from './use-nutrition';
import { say } from '../../say';

/** A dish in the hand of the member, on its way to a space of the week (029/FR-021). */
export type TrayDish = {
  readonly key: string;
  readonly name: string;
  readonly calories: number | null;
  readonly plate: readonly PlateFood[];
  readonly recipeId: string | null;
  readonly savedMealId: string | null;
  /** The foods of one portion; null for a recipe, whose foods are read when it is placed. */
  readonly items: readonly {
    name: string; foodId: string | null; ownFoodId: string | null; grams: number;
  }[] | null;
};

const own = 'meus';

/** One portion of the dish, as the plan takes it. A recipe with a food that left is refused. */
export async function foodsOf(token: string, dish: TrayDish) {
  if (dish.items !== null) {
    return dish.items;
  }
  const recipe: DietRecipeView = await api.nutritionDietRecipe(token, dish.recipeId!);
  return recipe.items.some(({ retired }) => retired) ? null : recipe.items.map((item) => (
    {
      name: item.foodName,
      foodId: item.foodId,
      ownFoodId: null,
      grams: gramsAt(recipe, item.grams, 1),
    }
  ));
}

/** The dishes to place in the week: drag one, or choose it and then the space. */
export function DishTray({
  held, onHold,
}: {
  held: TrayDish | null;
  onHold: (dish: TrayDish | null) => void;
}) {
  const token = useToken();
  const shelf = useFoodShelf();
  const [kind, setKind] = useState('');
  const [text, setText] = useState('');
  const q = useDeferredValue(text.trim());
  const list = useQuery({
    queryKey: ['nutrition-diet-recipes', token, 'tray', kind, q],
    queryFn: () => api.nutritionDietRecipes(token, { occasion: kind, q, limit: 24 }),
    enabled: kind !== own,
    placeholderData: keepPreviousData,
  });
  const saved = (shelf.data?.savedMeals ?? []).flatMap((meal): TrayDish[] => {
    const foods = portionOf(meal.items, 1 / (meal.yieldPortions ?? 1));
    return foods.length < meal.items.length || foods.length === 0
      || !meal.name.toLowerCase().includes(q.toLowerCase()) ? [] : [{
        key: meal.id,
        name: meal.name,
        calories: foods.reduce((sum, { food, grams }) => sum + nutrientIn(food, 'calories', grams), 0),
        plate: plateOf(foods.map(({ food, grams }) => (
          { foodName: food.name, category: food.category, grams }
        ))),
        recipeId: null,
        savedMealId: meal.id,
        items: foods.map(({ food, grams }) => (
          { ...refOf(food), name: food.name, grams: Number(grams.toFixed(3)) }
        )),
      }];
  });
  const catalog = (list.data?.recipes ?? []).map((recipe): TrayDish => ({
    key: recipe.id,
    name: recipe.name,
    calories: recipe.calories,
    plate: recipe.plate,
    recipeId: recipe.id,
    savedMealId: null,
    items: null,
  }));
  const dishes = [...(kind === '' || kind === own ? saved : []), ...(kind === own ? [] : catalog)];
  return (
    <Card className="p-4 sm:p-5" data-testid="dish-tray">
      <section aria-label={say('Pratos para pôr na semana')} className="space-y-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          <h2 className="mr-auto text-lg font-semibold">{say('Ponha um prato na semana')}</h2>
          <Input
            type="search"
            className="w-full sm:w-56"
            aria-label={say('Buscar prato')}
            placeholder={say('Buscar prato')}
            data-testid="tray-search"
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
        </div>
        <Chips
          quiet
          legend={say('Tipo de prato')}
          name="tray-kind"
          value={kind}
          onChange={setKind}
          options={[
            { value: '', label: say('Tudo') },
            ...(shelf.data?.savedMeals.length ? [{ value: own, label: say('Meus') }] : []),
            ...Object.entries(occasionNames).map(([value, label]) => ({ value, label })),
          ]}
        />
        {/* Both lines have one height: the week must not move under a dish on its way. */}
        {held === null ? (
          <p className="flex min-h-16 items-center text-sm text-muted">{say('Arraste um prato até o espaço, ou toque no prato e depois no espaço.')}</p>
        ) : (
          <p role="status" className="sticky top-2 flex min-h-16 items-center gap-2 rounded-lg border border-primary-text bg-elevated p-2 pl-3 text-sm" data-testid="tray-held">
            <span className="flex-1">
              <span className="font-semibold">{dishName(held.name).dish}</span>
              {say(' na mão. Escolha o espaço da semana.')}
            </span>
            <Button variant="ghost" size="icon" aria-label={say('Soltar o prato')} onClick={() => onHold(null)}><X /></Button>
          </p>
        )}
        {list.isError && kind !== own ? (
          <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-danger">
            <p>{say('Não foi possível abrir os pratos.')}</p>
            <Button size="sm" variant="outline" onClick={() => { list.refetch().catch(() => undefined); }}>{say('Tentar de novo')}</Button>
          </div>
        ) : null}
        {dishes.length === 0 && (kind === own || list.data !== undefined)
          ? <p className="text-sm text-muted">{say('Nenhum prato com essa busca.')}</p> : null}
        <ul className="-mx-1 flex snap-x gap-2 overflow-x-auto px-1 pb-2" aria-busy={list.isPlaceholderData}>
          {dishes.map((dish) => {
            const up = held?.key === dish.key;
            return (
              <li key={dish.key} className="w-32 shrink-0 snap-start">
                {/* A browser does not start a drag from a button element. */}
                <div
                  role="button"
                  tabIndex={0}
                  draggable
                  aria-pressed={up}
                  data-testid={`tray-dish-${dish.key}`}
                  onDragStart={(event) => {
                    event.dataTransfer.setData('text/plain', dish.name);
                    // eslint-disable-next-line no-param-reassign
                    event.dataTransfer.effectAllowed = 'copy';
                    // Chrome drops a drag when the page changes while it starts.
                    setTimeout(() => onHold(dish), 0);
                  }}
                  onDragEnd={() => onHold(null)}
                  onClick={() => onHold(up ? null : dish)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      onHold(up ? null : dish);
                    }
                  }}
                  className={cn(
                    'flex h-full w-full cursor-grab flex-col items-center gap-1 rounded-xl border p-2 text-center text-xs transition-colors hover:border-primary-text active:cursor-grabbing motion-reduce:transition-none',
                    up ? 'border-primary-text bg-elevated' : 'border-border bg-surface',
                  )}
                >
                  <DishPlate foods={dish.plate} className="pointer-events-none max-w-20" />
                  <span className="line-clamp-2 font-medium leading-tight">{dishName(dish.name).dish}</span>
                  <span className="mt-auto tabular-nums text-muted">
                    {dish.calories === null ? say('energia não publicada') : `${formatNumber(dish.calories, 0)} kcal`}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      </section>
    </Card>
  );
}

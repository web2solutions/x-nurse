import { Link } from 'react-router';
import { Check, Clock, Plus } from 'lucide-react';
import type { KitchenDish, ShelfFood } from '@x-nurse/contracts';
import { DishPlate } from '@x-nurse/ui/dish';
import { formatNumber } from '../../format';
import { keyOf } from './amounts';
import { occasionNames } from './diet-text';
import { dishName, plateOf } from './dish-data';
import { FoodThumb } from './food-thumb';
import { lacksText, missingOf } from './kitchen-data';
import { say } from '../../say';

const opener = 'text-left font-semibold leading-snug text-balance after:absolute after:inset-0 after:rounded-2xl hover:text-primary-text focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-focus';

/** A dish, what it lacks, and a touch to say that the food is at home (029/AC-030.1). */
export function KitchenDishCard({ dish, onMark, onOpenMeal }: {
  dish: KitchenDish;
  onMark: (food: ShelfFood) => void;
  onOpenMeal: (id: string) => void;
}) {
  const missing = missingOf(dish);
  const total = new Set(dish.foods.map(({ food }) => keyOf(food))).size;
  const { dish: name } = dishName(dish.name);
  const plate = plateOf(dish.foods.map(({ food, grams }) => (
    { foodName: food.name, category: food.category, grams }
  )));
  return (
    <li
      data-testid={`kitchen-dish-${dish.key}`}
      className="relative flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 transition-colors hover:border-primary-text motion-reduce:transition-none"
    >
      <div className="flex items-center gap-4">
        <DishPlate foods={plate} className="w-24 shrink-0 sm:w-28" />
        <div className="min-w-0 flex-1">
          <h4>
            {dish.recipeId === null
              ? <button type="button" className={opener} onClick={() => onOpenMeal(dish.key)}>{name}</button>
              : <Link className={opener} to={`/nutricao/receitas/${dish.recipeId}`}>{name}</Link>}
          </h4>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted tabular-nums">
            <span>{`${formatNumber(dish.calories, 0)} kcal`}</span>
            {dish.minutes === null ? null : (
              <span className="flex items-center gap-1">
                <Clock className="size-3.5" aria-hidden />
                {`${formatNumber(dish.minutes, 0)} min`}
              </span>
            )}
            <span>{dish.occasion === null ? say('Sua receita') : occasionNames[dish.occasion]}</span>
          </p>
        </div>
      </div>
      <p className="mt-auto flex items-center gap-2 text-sm font-medium" data-testid="kitchen-lacks">
        {missing.length === 0 ? <Check className="size-4 shrink-0 text-success" aria-hidden /> : null}
        {missing.length === 0
          ? say('Não falta nada')
          : lacksText(missing)}
        <span className="ml-auto shrink-0 font-normal text-muted tabular-nums">{`${total - missing.length} ${say('de')} ${total}`}</span>
      </p>
      {missing.length === 0 ? null : (
        <ul className="relative z-10 flex flex-wrap gap-2">
          {missing.map((food) => (
            <li key={keyOf(food)}>
              <button
                type="button"
                aria-label={`${say('Tenho')} ${food.name}`}
                onClick={(event) => {
                  // The button leaves the screen with the food, so the focus stays on its dish.
                  event.currentTarget.closest('[data-testid^="kitchen-dish-"]')
                    ?.querySelector<HTMLElement>('h4 > *')?.focus({ preventScroll: true });
                  onMark(food);
                }}
                className="flex min-h-9 items-center gap-1.5 rounded-full border border-dashed border-input bg-surface py-1 pl-1 pr-3 text-sm transition-colors hover:border-primary-text hover:bg-elevated motion-reduce:transition-none"
              >
                <FoodThumb name={food.name} category={food.category} className="size-7 rounded-full" />
                {say('Tenho')}
                <Plus className="size-3.5" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

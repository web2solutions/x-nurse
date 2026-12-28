import { useState } from 'react';
import { formatNumber } from '../../format';
import { gramsOf, nutrientIn, type BasketItem } from './amounts';
import { plateOf } from './dish-data';
import { DishStage } from './dish-stage';
import { mealOf } from './meal-data';
import { DishFacts } from './meal-profile';
import { say } from '../../say';

/** The chosen foods with their grams, for the sums of the whole meal. */
export const portionsOf = (items: readonly BasketItem[]) => (
  items.map((item) => ({ food: item.food, grams: gramsOf(item) }))
);

/** The meal on its plate: each chosen food falls on it, and a touch says what it brings. */
export function MealPanel({ items }: { items: readonly BasketItem[] }) {
  const [chosen, setChosen] = useState<string | null>(null);
  const portions = portionsOf(items).filter(({ grams }) => grams > 0);
  const up = portions.filter(({ food }) => food.name === chosen);
  const sum = (key: string, places: number) => formatNumber(
    up.reduce((total, { food, grams }) => total + nutrientIn(food, key, grams), 0),
    places,
  );
  return (
    <div className="z-10 flex items-center gap-4 bg-card py-1 lg:sticky lg:top-0" data-testid="meal-plate">
      <DishStage
        className="w-40 shrink-0 sm:w-48"
        foods={plateOf(portions.map(({ food, grams }) => ({
          foodName: food.name, category: food.category, grams,
        })))}
        portions={1}
        chosen={chosen}
        onChoose={setChosen}
      />
      <div className="min-w-0 flex-1 space-y-2">
        {portions.length === 0 ? null : <DishFacts meal={mealOf(portions)} />}
        <p className="text-xs text-muted" aria-live="polite">
          {portions.length === 0 ? say('O prato mostra o que você escolher.') : null}
          {portions.length > 0 && up.length === 0 ? say('Toque em um alimento do prato.') : null}
          {up.length === 0 ? null : (
            <>
              <span className="block text-sm font-semibold text-foreground">{chosen}</span>
              {`${sum('calories', 0)}${say(' kcal · P ')}${sum('protein', 1)}${say(' g · C ')}${sum('carbohydrate', 1)}${say(' g · G ')}${sum('fat', 1)} g`}
            </>
          )}
        </p>
      </div>
    </div>
  );
}

import type { OfferedDish } from '@x-nurse/contracts';
import { DishPlate } from '@x-nurse/ui/dish';
import { formatNumber } from '../../format';
import { dishName, plateOf } from './dish-data';
import { offeredEnergy, offeredKey } from './table-data';
import { say } from '../../say';

/** The dish of the plan, when there is one, and the others that fit in its place (029/FR-013). */
export function NextDishes({
  dishes, planned, value, onChange,
}: {
  dishes: readonly OfferedDish[];
  /** The name of the planned dish; null when the meal is free. */
  planned: string | null;
  value: string;
  onChange: (key: string) => void;
}) {
  const options = [
    ...(planned === null ? [] : [{
      key: 'plan', name: planned, detail: say('no plano'), foods: null,
    }]),
    ...dishes.map((dish) => ({
      key: offeredKey(dish),
      name: dishName(dish.name).dish,
      detail: `${formatNumber(offeredEnergy(dish), 0)} kcal${dish.minutes === null ? '' : ` · ${formatNumber(dish.minutes, 0)} min`}`,
      foods: plateOf(dish.foods.map(({ food, grams }) => ({
        foodName: food.name, category: food.category, grams: grams * dish.scale,
      }))),
    })),
  ];
  return options.length < 2 ? null : (
    <fieldset className="min-w-0" data-testid="next-dishes">
      <legend className="mb-2 text-sm font-medium">{say('Troque o prato')}</legend>
      <div className="-mx-1 flex snap-x gap-2 overflow-x-auto px-1 pb-2">
        {options.map(({
          key, name, detail, foods,
        }) => (
          <label key={key} className="relative w-32 shrink-0 cursor-pointer snap-start" data-testid={`next-dish-${key}`}>
            <input
              type="radio"
              className="peer sr-only"
              name="next-dish"
              value={key}
              checked={key === value}
              onChange={() => onChange(key)}
            />
            <span className="flex h-full flex-col items-center gap-1 rounded-xl border border-border bg-surface p-2 text-center text-xs transition-colors hover:border-primary-text peer-checked:border-primary-text peer-checked:bg-elevated peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus motion-reduce:transition-none">
              {foods === null ? null : <DishPlate foods={foods} className="max-w-16" />}
              <span className="line-clamp-2 font-medium leading-tight text-foreground">{name}</span>
              <span className="mt-auto tabular-nums text-muted">{detail}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

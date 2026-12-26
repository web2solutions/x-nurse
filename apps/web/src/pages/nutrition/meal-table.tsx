import { useState, type ReactNode } from 'react';
import type { MealSlot } from '@x-nurse/contracts';
import { Card } from '@x-nurse/ui';
import { formatNumber } from '../../format';
import { nutrientIn } from './amounts';
import { Chips } from './chips';
import { mealNames, noMeal } from './copy';
import { plateOf } from './dish-data';
import { DishStage } from './dish-stage';
import { mealOf } from './meal-data';
import { DishFacts, ProfileToggle } from './meal-profile';
import { AvoidedNotice } from './picker';
import { firstMeal, type TableMeal } from './table-data';

const keyFor = ({ slot }: TableMeal) => slot ?? 'none';
const nameFor = ({ slot }: TableMeal) => (slot === null ? noMeal : mealNames[slot]);

/**
 * The meals of a day, one at a time on the plate (029/FR-016). The ring is the energy of the
 * day: the other meals, and what this one adds.
 */
export function MealTable({
  meals, now, energy, target, stateNames, empty, actions,
}: {
  meals: readonly TableMeal[];
  /** The meal of this hour, on the current day only. */
  now: MealSlot | null;
  /** The energy already counted in the day, and if the meals shown are part of it. */
  energy: number;
  target: number | null;
  stateNames: Record<TableMeal['state'], string>;
  empty?: ReactNode;
  actions: (meal: TableMeal) => ReactNode;
}) {
  const [picked, setPicked] = useState<string | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const shown = meals.find((meal) => keyFor(meal) === picked) ?? firstMeal(meals, now);
  if (shown === undefined) {
    return empty === undefined ? null : (
      <Card className="grid items-center gap-x-8 gap-y-4 p-4 sm:grid-cols-[14rem_1fr] sm:p-6" data-testid="meal-table-empty">
        <DishStage className="mx-auto w-full max-w-56" foods={[]} />
        <div className="space-y-4 text-center sm:text-left">{empty}</div>
      </Card>
    );
  }
  const meal = mealOf(shown.portions);
  const up = shown.portions.filter(({ food }) => food.name === chosen);
  const of = (key: string) => formatNumber(
    up.reduce((total, { food, grams }) => total + nutrientIn(food, key, grams), 0),
    0,
  );
  const others = Math.max(0, energy - shown.calories);
  return (
    <Card className="space-y-4 p-4 sm:p-6" data-testid="meal-table" data-slot={keyFor(shown)}>
      {meals.length < 2 ? null : (
        <Chips
          quiet
          legend="Refeição no prato"
          name="table-slot"
          value={keyFor(shown)}
          onChange={(next) => { setPicked(next); setChosen(null); }}
          options={meals.map((one) => ({ value: keyFor(one), label: nameFor(one) }))}
        />
      )}
      <div className="grid items-center gap-x-8 gap-y-5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <DishStage
          className="mx-auto w-full max-w-72 sm:max-w-sm"
          foods={plateOf(shown.portions.map(({ food, grams }) => ({
            foodName: food.name, category: food.category, grams,
          })))}
          portions={1}
          chosen={up.length === 0 ? null : chosen}
          onChoose={setChosen}
          ring={target === null ? undefined : {
            eaten: others / target, adds: shown.calories / target,
          }}
        />
        <div className="min-w-0 space-y-4">
          <div>
            <p className="text-sm text-muted" data-testid="meal-table-state">{stateNames[shown.state]}</p>
            <h2 className="text-2xl font-bold tracking-tight">{nameFor(shown)}</h2>
            <p className="mt-1 text-lg tabular-nums">
              <span className="font-semibold">{`${formatNumber(shown.calories, 0)} kcal`}</span>
              {target === null ? null : <span className="text-sm text-muted">{` · ${formatNumber((shown.calories / target) * 100, 0)}% da meta do dia`}</span>}
            </p>
          </div>
          <DishFacts meal={meal} />
          <p className="min-h-10 text-sm text-muted" aria-live="polite" data-testid="meal-table-food">
            {up.length === 0
              ? shown.portions.map(({ food }) => food.name).join(', ')
              : `${chosen}: ${formatNumber(up.reduce((total, { grams }) => total + grams, 0), 0)} g, ${of('calories')} kcal · P ${of('protein')} g · C ${of('carbohydrate')} g · G ${of('fat')} g`}
          </p>
          <AvoidedNotice foods={shown.portions.map(({ food }) => food)} />
          {shown.gone.length === 0 ? null : <p className="text-sm text-warning">{`Fora do catálogo: ${shown.gone.join(', ')}.`}</p>}
          <div className="flex flex-wrap gap-2">{actions(shown)}</div>
        </div>
      </div>
      <ProfileToggle key={keyFor(shown)} meal={meal} />
    </Card>
  );
}

import { useState, type ReactNode } from 'react';
import type { MealSlot } from '@x-nurse/contracts';
import { Card } from '@x-nurse/ui';
import { formatNumber } from '../../format';
import { nutrientIn, type Macro } from './amounts';
import { Chips } from './chips';
import { mealNames, noMeal } from './copy';
import { dishName, plateOf } from './dish-data';
import { DayMacros } from './dish-numbers';
import { DishStage } from './dish-stage';
import { mealOf } from './meal-data';
import { DishFacts, ProfileToggle } from './meal-profile';
import { AvoidedNotice } from './picker';
import { SizeSlider } from './size-slider';
import { firstMeal, type TableMeal } from './table-data';
import { say } from '../../say';

const keyFor = ({ slot }: TableMeal) => slot ?? 'none';
const nameFor = ({ slot }: TableMeal) => (slot === null ? say(noMeal) : mealNames[slot]);

/** The energy and the macronutrients of the diary of a day, and its target. */
type DayTotals = {
  readonly consumed: Record<Macro, number>;
  readonly target: Record<Macro, number> | null;
};

const sizeText = (size: number) => `${formatNumber(size * 100, 0)}${say('% da porção')}`;

/**
 * The meals of a day, one at a time on the plate (029/FR-016). The ring is the energy of the
 * day: the other meals, and what this one adds.
 */
export function MealTable({
  meals, now, energy, target, stateNames, empty, actions, below, day, next, picked,
  onPick,
}: {
  meals: readonly TableMeal[];
  /** The meal of this hour, on the current day only. */
  now: MealSlot | null;
  /** The energy already counted in the day. A meal that is not eaten yet is not part of it. */
  energy: number;
  target: number | null;
  stateNames: Record<TableMeal['state'], string>;
  empty?: ReactNode;
  /** The foods come at the size on the screen. */
  actions: (meal: TableMeal, size: number) => ReactNode;
  /** What goes under the plate and its numbers, on the whole width. */
  below?: (meal: TableMeal) => ReactNode;
  /** With the diary of the day, a meal still to be eaten changes size and shows its effect. */
  day?: DayTotals;
  /** The meal that comes next, which opens on the plate. */
  next?: MealSlot | null;
  /** The meal on the plate; null shows the first one. */
  picked: string | null;
  onPick: (key: string) => void;
}) {
  const [sized, setSized] = useState<{ of: string; size: number } | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const found = meals.find((meal) => keyFor(meal) === picked)
    ?? meals.find(({ slot, state }) => slot !== null && slot === next && state !== 'logged')
    ?? firstMeal(meals, now);
  if (found === undefined) {
    return empty === undefined ? null : (
      <Card className="grid items-center gap-x-8 gap-y-4 p-4 sm:grid-cols-[14rem_1fr] sm:p-6" data-testid="meal-table-empty">
        <DishStage className="mx-auto w-full max-w-56" foods={[]} />
        <div className="space-y-4 text-center sm:text-left">{empty}</div>
      </Card>
    );
  }
  const ahead = day !== undefined && found.state !== 'logged';
  const plate = `${keyFor(found)}|${found.state}|${found.dish ?? ''}`;
  const size = ahead && sized?.of === plate ? sized.size : found.size;
  const shown = size === 1 ? found : {
    ...found,
    calories: found.calories * size,
    portions: found.portions.map(({ food, grams }) => (
      { food, grams: Number((grams * size).toFixed(3)) }
    )),
  };
  const name = shown.dish === null ? null : dishName(shown.dish);
  const meal = mealOf(shown.portions);
  // The strip of the day leads to each meal; only a food without a meal needs the choice here.
  const stripped = day !== undefined && meals.every(({ slot }) => slot !== null);
  const up = shown.portions.filter(({ food }) => food.name === chosen);
  const of = (key: string) => formatNumber(
    up.reduce((total, { food, grams }) => total + nutrientIn(food, key, grams), 0),
    0,
  );
  const others = ahead ? energy : Math.max(0, energy - shown.calories);
  return (
    <Card className="space-y-4 p-4 sm:p-6" data-testid="meal-table" data-slot={keyFor(shown)}>
      {meals.length < 2 || stripped ? null : (
        <Chips
          quiet
          legend={say('Refeição no prato')}
          name="table-slot"
          value={keyFor(shown)}
          onChange={(key) => { onPick(key); setChosen(null); }}
          options={meals.map((one) => ({ value: keyFor(one), label: nameFor(one) }))}
        />
      )}
      <div className="grid items-start gap-x-8 gap-y-5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <div className="space-y-4">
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
        {ahead ? (
          <SizeSlider
            size={size}
            least={0.5}
            most={2}
            step={0.1}
            text={sizeText(size)}
            stepName={say('um décimo')}
            testId="meal-table-size"
            onSize={(value) => setSized({ of: plate, size: value })}
          />
        ) : null}
        </div>
        <div className="min-w-0 space-y-4">
          <div>
            <p className="text-sm text-muted" data-testid="meal-table-state">{stateNames[shown.state]}</p>
            <h2 className="text-2xl font-bold tracking-tight text-balance">
              {name === null ? nameFor(shown) : name.dish}
              {name?.variant ? <span className="text-base font-normal text-muted">{`, ${name.variant}`}</span> : null}
            </h2>
            {name === null ? null : <p className="text-sm font-medium">{nameFor(shown)}</p>}
            <p className="mt-1 text-lg tabular-nums">
              <span className="font-semibold">{`${formatNumber(shown.calories, 0)} kcal`}</span>
              {target === null ? null : <span className="text-sm text-muted">{` · ${formatNumber((shown.calories / target) * 100, 0)}${say('% da meta do dia')}`}</span>}
            </p>
            {ahead ? (
              <p className="text-sm text-muted" data-testid="meal-table-after" aria-live="polite">
                {`${sizeText(size)}${say('. O dia vai a ')}${formatNumber(energy + shown.calories, 0)}${target === null ? '' : ` de ${formatNumber(target, 0)}`} kcal${
                  target === null || Math.round(energy + shown.calories - target) <= 0 ? '' : `${say(', passa ')}${formatNumber(energy + shown.calories - target, 0)} kcal`}`}
              </p>
            ) : null}
          </div>
          <div className="flex flex-wrap gap-2">{actions(shown, size)}</div>
          <DishFacts meal={meal} />
          {ahead ? <DayMacros dish={meal} portions={1} {...day} /> : null}
          <p className="min-h-10 text-sm text-muted" aria-live="polite" data-testid="meal-table-food">
            {up.length === 0
              ? shown.portions.map(({ food }) => food.name).join(', ')
              : `${chosen}: ${formatNumber(up.reduce((total, { grams }) => total + grams, 0), 0)} g, ${of('calories')}${say(' kcal · P ')}${of('protein')}${say(' g · C ')}${of('carbohydrate')}${say(' g · G ')}${of('fat')} g`}
          </p>
          <AvoidedNotice foods={shown.portions.map(({ food }) => food)} />
          {shown.gone.length === 0 ? null : <p className="text-sm text-warning">{`${say('Fora do catálogo: ')}${shown.gone.join(', ')}.`}</p>}
        </div>
      </div>
      {below?.(shown)}
      <ProfileToggle key={plate} meal={meal} />
    </Card>
  );
}

import { useState } from 'react';
import { Pencil, Plus } from 'lucide-react';
import { Link } from 'react-router';
import { mealSlots, type MealSlot } from '@x-nurse/contracts';
import { Button, Card, cn } from '@x-nurse/ui';
import { formatNumber } from '../../format';
import { dayText, leftText, macros } from './amounts';
import {
  macroNames, mealNames, planCopy,
} from './copy';
import type { TrayDish } from './dish-tray';
import { FoodThumb } from './food-thumb';
import { MealTable } from './meal-table';
import {
  amountsOf, canPlace, energyOf, isOpenDay, loggedIn, type Amounts, type LoggedMeal, type PlanDay,
  type PlanMeal,
} from './plan-data';
import { OutcomeIcon } from './plan-week';
import { tableOfPlan } from './table-data';
import { say } from '../../say';

const macroBar = { protein: 'bg-primary', carbohydrate: 'bg-accent', fat: 'bg-success' } as const;

/** Planned amounts beside the target of the day (014/AC-041.1). */
export function Against({
  planned, target, testId, without = say('kcal planejadas'),
}: {
  planned: Amounts; target: Amounts | null; testId: string;
  /** What the energy is, on a day without a target. */
  without?: string;
}) {
  const bar = (key: keyof Amounts) => (target === null || target[key] === 0
    ? 0
    : Math.min(100, (planned[key] / target[key]) * 100));
  return (
    <div className="space-y-3" data-testid={testId}>
      <p className="flex flex-wrap items-baseline gap-x-2">
        <span className="text-3xl font-semibold tabular-nums">{formatNumber(planned.calories, 0)}</span>
        <span className="text-sm text-muted">{target === null ? without : `de ${formatNumber(target.calories, 0)} kcal`}</span>
        {target === null ? null : (
          <span className="text-sm font-medium">{leftText(target.calories - planned.calories, 'kcal', 0)}</span>
        )}
      </p>
      <ul className="grid gap-3 sm:grid-cols-3">
        {macros.map((macro) => (
          <li key={macro} className="text-sm">
            <span className="flex justify-between gap-2 sm:flex-col sm:gap-0 lg:flex-row">
              <span className="text-muted">{macroNames[macro]}</span>
              <span className="tabular-nums">
                {`${formatNumber(planned[macro], 0)}${target === null ? '' : `/${formatNumber(target[macro], 0)}`} g`}
              </span>
            </span>
            {target === null ? null : (
              <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-input" aria-hidden>
                <span className={cn('block h-full rounded-full', macroBar[macro])} style={{ width: `${bar(macro)}%` }} />
              </span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Meal({
  slot, meal, logged, editable, held, onPlace, onEdit,
}: {
  slot: MealSlot;
  meal: PlanMeal | undefined;
  /** What the diary has, on the current day. */
  logged: LoggedMeal | undefined;
  editable: boolean;
  held: TrayDish | null;
  onPlace: (slot: MealSlot) => void;
  onEdit: (slot: MealSlot) => void;
}) {
  const name = mealNames[slot];
  if (logged !== undefined) {
    return (
      <li className="min-w-0 rounded-lg border border-success/50 bg-success/10 p-3" data-testid={`plan-meal-${slot}`} data-state="logged">
        <div className="flex min-h-9 items-center gap-3">
          <h3 className="flex-1 text-sm font-semibold">{name}</h3>
          <span className="text-sm tabular-nums">{`${formatNumber(logged.calories, 0)} kcal`}</span>
        </div>
        <p className="text-xs text-muted">
          {`${say('No diário')}${meal?.outcome ? `, ${planCopy.outcomes[meal.outcome]}` : ''}`}
        </p>
        <ul className="mt-2 space-y-2">
          {logged.foods.map(({ foodName, category, grams }, index) => (
            // The same food can be logged twice in a meal.
            <li key={`${foodName}-${index}`} className="flex items-center gap-3 text-sm">
              <FoodThumb name={foodName} category={category} className="size-8" />
              <span className="min-w-0 flex-1 truncate">{foodName}</span>
              <span className="tabular-nums text-muted">{`${formatNumber(grams, 0)} g`}</span>
            </li>
          ))}
        </ul>
      </li>
    );
  }
  return (
    <li className="min-w-0 rounded-lg border border-border bg-surface p-3" data-testid={`plan-meal-${slot}`}>
      <div className="flex min-h-9 items-center gap-3">
        <h3 className={cn('flex-1 text-sm font-semibold', meal === undefined && 'font-medium text-muted')}>{name}</h3>
        {meal === undefined ? null : (
          <span className="text-sm tabular-nums">{`${formatNumber(meal.calories, 0)} kcal`}</span>
        )}
        {meal?.outcome ? (
          <span className="flex items-center gap-1.5 text-xs text-muted">
            <OutcomeIcon outcome={meal.outcome} />
            <span className="sr-only">{planCopy.outcomes[meal.outcome]}</span>
          </span>
        ) : null}
        {editable ? (
          <Button variant="ghost" size="icon" aria-label={`${meal === undefined ? say('Planejar') : say('Editar')} ${name}`} data-testid={`plan-edit-${slot}`} onClick={() => onEdit(slot)}>
            {meal === undefined ? <Plus /> : <Pencil />}
          </Button>
        ) : null}
      </div>
      {editable && held !== null ? (
        <Button size="sm" className="mt-2 w-full lg:hidden" data-testid={`plan-place-${slot}`} onClick={() => onPlace(slot)}>
          {meal === undefined ? say('Pôr o prato aqui') : say('Trocar por este prato')}
        </Button>
      ) : null}
      {meal?.dish ? <p className="mt-1 text-sm font-medium" data-testid={`plan-dish-${slot}`}>{meal.dish.name}</p> : null}
      {meal === undefined ? null : (
        <ul className="mt-2 space-y-2">
          {meal.items.map((item) => (
            <li key={item.id} className="flex items-center gap-3 text-sm">
              <FoodThumb name={item.foodName} category={item.food?.category ?? null} className="size-8" />
              <span className="min-w-0 flex-1">
                <span className="block truncate">{item.foodName}</span>
                {item.food === null ? <span className="block text-xs text-warning">{planCopy.gone}</span> : null}
              </span>
              <span className="tabular-nums text-muted">{`${formatNumber(item.grams, item.grams % 1 === 0 ? 0 : 1)} g`}</span>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

/** The chosen day of the plan, with everything that can be done to it. */
export function PlanDayPanel({
  day, today, still, held, onPlace, onEdit,
}: {
  day: PlanDay;
  today: string;
  /** Another week is on its way, so nothing on this one can change. */
  still: boolean;
  held: TrayDish | null;
  onPlace: (slot: MealSlot) => void;
  onEdit: (slot: MealSlot) => void;
}) {
  const [picked, setPicked] = useState<string | null>(null);
  const open = isOpenDay(day.localDay, today);
  const placeable = (slot: MealSlot) => !still && canPlace(day, slot, today);
  const editable = day.meals.map(({ mealSlot }) => mealSlot)
    .filter(placeable);
  const { logged } = day;
  return (
    <Card className="space-y-5 p-4 sm:p-5" data-testid="plan-day" data-day={day.localDay}>
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="mr-auto text-lg font-semibold first-letter:uppercase">
          {dayText(day.localDay, { weekday: 'long', day: 'numeric', month: 'long' })}
        </h2>
      </div>
      <Against
        planned={amountsOf(day)}
        target={day.target}
        testId="plan-against"
        without={logged === null ? say('kcal planejadas') : say('kcal no diário')}
      />
      {logged === null || logged.ahead <= 0 ? null : (
        <p className="text-sm text-muted" data-testid="plan-ahead">{`${say('E mais ')}${formatNumber(logged.ahead, 0)}${say(' kcal no plano, ainda não comidas.')}`}</p>
      )}
      {day.target === null && open ? (
        <p className="rounded-lg border border-border bg-surface p-3 text-sm text-muted">
          {`${planCopy.noTarget} `}
          <Link to="/nutricao/avaliacao" className="font-medium text-primary underline underline-offset-2">{say('Completar dados')}</Link>
        </p>
      ) : null}
      {open ? null : <p className="text-sm text-muted">{planCopy.past}</p>}
      <MealTable
        key={day.localDay}
        meals={tableOfPlan(day)}
        now={null}
        picked={picked}
        onPick={setPicked}
        energy={energyOf(day)}
        target={day.target?.calories ?? null}
        stateNames={{ logged: say('Comido'), planned: say('No plano'), suggested: say('Sugestão') }}
        actions={({ slot }) => (
          slot !== null && editable.includes(slot) ? (
            <Button variant="outline" data-testid="meal-table-edit" onClick={() => onEdit(slot)}>
              <Pencil />
              {say('Mudar este prato')}
            </Button>
          ) : null
        )}
      />
      <ul className="grid items-start gap-3 md:grid-cols-2 xl:grid-cols-3">
        {mealSlots.map((slot) => (
          <Meal
            key={slot}
            slot={slot}
            meal={day.meals.find(({ mealSlot }) => mealSlot === slot)}
            logged={loggedIn(day, slot)}
            editable={placeable(slot)}
            held={held}
            onPlace={onPlace}
            onEdit={onEdit}
          />
        ))}
      </ul>
    </Card>
  );
}

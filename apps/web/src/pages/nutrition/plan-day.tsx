import { Pencil, Plus } from 'lucide-react';
import { Link } from 'react-router';
import { mealSlots, type MealSlot } from '@x-nurse/contracts';
import { Button, Card, cn } from '@x-nurse/ui';
import { formatNumber } from '../../format';
import { dayText, leftText, macros } from './amounts';
import {
  macroNames, mealNames, planCopy,
} from './copy';
import { FoodThumb } from './food-thumb';
import { MealTable } from './meal-table';
import {
  isOpenDay, type Amounts, type PlanDay, type PlanMeal,
} from './plan-data';
import { OutcomeIcon } from './plan-week';
import { tableOfPlan } from './table-data';

const macroBar = { protein: 'bg-primary', carbohydrate: 'bg-accent', fat: 'bg-success' } as const;

/** Planned amounts beside the target of the day (014/AC-041.1). */
export function Against({ planned, target, testId }: {
  planned: Amounts; target: Amounts | null; testId: string;
}) {
  const bar = (key: keyof Amounts) => (target === null || target[key] === 0
    ? 0
    : Math.min(100, (planned[key] / target[key]) * 100));
  return (
    <div className="space-y-3" data-testid={testId}>
      <p className="flex flex-wrap items-baseline gap-x-2">
        <span className="text-3xl font-semibold tabular-nums">{formatNumber(planned.calories, 0)}</span>
        <span className="text-sm text-muted">{target === null ? 'kcal planejadas' : `de ${formatNumber(target.calories, 0)} kcal`}</span>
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
  slot, meal, open, onEdit,
}: {
  slot: MealSlot; meal: PlanMeal | undefined; open: boolean; onEdit: (slot: MealSlot) => void;
}) {
  const name = mealNames[slot];
  const editable = open && (meal?.outcome ?? null) === null;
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
          <Button variant="ghost" size="icon" aria-label={`${meal === undefined ? 'Planejar' : 'Editar'} ${name}`} data-testid={`plan-edit-${slot}`} onClick={() => onEdit(slot)}>
            {meal === undefined ? <Plus /> : <Pencil />}
          </Button>
        ) : null}
      </div>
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
  day, today, onEdit,
}: {
  day: PlanDay;
  today: string;
  onEdit: (slot: MealSlot) => void;
}) {
  const open = isOpenDay(day.localDay, today);
  const editable = open
    ? day.meals.filter(({ outcome }) => outcome === null).map(({ mealSlot }) => mealSlot)
    : [];
  return (
    <Card className="space-y-5 p-4 sm:p-5" data-testid="plan-day" data-day={day.localDay}>
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="mr-auto text-lg font-semibold first-letter:uppercase">
          {dayText(day.localDay, { weekday: 'long', day: 'numeric', month: 'long' })}
        </h2>
      </div>
      <Against planned={day.planned} target={day.target} testId="plan-against" />
      {day.target === null && open ? (
        <p className="rounded-lg border border-border bg-surface p-3 text-sm text-muted">
          {`${planCopy.noTarget} `}
          <Link to="/nutricao/avaliacao" className="font-medium text-primary underline underline-offset-2">Completar dados</Link>
        </p>
      ) : null}
      {open ? null : <p className="text-sm text-muted">{planCopy.past}</p>}
      <MealTable
        key={day.localDay}
        meals={tableOfPlan(day)}
        now={null}
        energy={day.planned.calories}
        target={day.target?.calories ?? null}
        stateNames={{ logged: 'Comido', planned: 'No plano' }}
        actions={({ slot }) => (
          slot !== null && editable.includes(slot) ? (
            <Button variant="outline" data-testid="meal-table-edit" onClick={() => onEdit(slot)}>
              <Pencil />
              Mudar este prato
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
            open={open}
            onEdit={onEdit}
          />
        ))}
      </ul>
    </Card>
  );
}

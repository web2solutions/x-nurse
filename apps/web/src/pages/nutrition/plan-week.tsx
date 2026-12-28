import { useState, type CSSProperties } from 'react';
import {
  Check, History, Plus, RefreshCw,
} from 'lucide-react';
import { mealSlots, type MealSlot } from '@x-nurse/contracts';
import { Button, Card, cn } from '@x-nurse/ui';
import { DishPlate } from '@x-nurse/ui/dish';
import { formatNumber } from '../../format';
import { dayText } from './amounts';
import { mealNames, planCopy, weekdayNames } from './copy';
import { plateOf } from './dish-data';
import type { TrayDish } from './dish-tray';
import {
  amountsOf, canPlace, isOpenDay, loggedIn, mealCount, type PlanDay, type PlanMeal,
} from './plan-data';
import { say } from '../../say';

type WeekProps = {
  days: readonly PlanDay[];
  today: string;
  chosen: string;
  onChoose: (day: string) => void;
  onOpenDay: (day: string) => void;
  onClosed: (reason: string) => void;
};

/** How much of the target the planned foods reach; past the target the bar changes color. */
function Reach({ day }: { day: PlanDay }) {
  const share = day.target === null ? 0 : (amountsOf(day).calories / day.target.calories) * 100;
  return (
    <span className="mt-1.5 block h-1.5 w-full overflow-hidden rounded-full bg-input" aria-hidden>
      <span className={cn('block h-full rounded-full', share > 110 ? 'bg-warning' : 'bg-primary')} style={{ width: `${Math.min(100, share)}%` }} />
    </span>
  );
}

const dayLabel = (day: PlanDay, today: string): string => [
  dayText(day.localDay, { weekday: 'long', day: 'numeric', month: 'long' }),
  ...(day.logged === null || day.logged.meals.length === 0
    ? [day.meals.length === 0 ? say('sem plano') : `${mealCount(day.meals.length)}, ${formatNumber(day.planned.calories, 0)} kcal`]
    : [`${formatNumber(day.logged.consumed.calories, 0)}${say(' kcal no diário')}`, `${formatNumber(day.logged.ahead, 0)}${say(' kcal ainda no plano')}`]),
  ...(day.target === null ? [] : [`${say('meta')} ${formatNumber(day.target.calories, 0)} kcal`]),
  ...(isOpenDay(day.localDay, today) ? [] : [planCopy.passed]),
].join(', ');

function DayButton({
  day, index, today, chosen, onOpenDay,
}: Omit<WeekProps, 'days'> & { day: PlanDay; index: number }) {
  const open = day.localDay === chosen;
  const empty = day.meals.length === 0 && (day.logged?.meals.length ?? 0) === 0;
  return (
    <button
      type="button"
      aria-pressed={open}
      aria-label={dayLabel(day, today)}
      data-testid={`plan-day-${day.localDay}`}
      onClick={() => onOpenDay(day.localDay)}
      className={cn(
        'w-full rounded-lg border px-1 py-2 text-center transition-colors hover:bg-elevated sm:px-2 lg:text-left',
        open ? 'border-primary bg-elevated' : 'border-transparent',
      )}
    >
      <span className={cn('block text-xs', day.localDay === today ? 'font-semibold text-primary-text' : 'text-muted')}>
        {day.localDay === today ? say('hoje') : weekdayNames[index]}
      </span>
      <span className="block text-sm font-semibold tabular-nums">
        {Number(day.localDay.slice(8))}
        <span className="hidden sm:inline">{`/${day.localDay.slice(5, 7)}`}</span>
      </span>
      <span className="block truncate text-xs tabular-nums text-muted" data-testid={`plan-energy-${day.localDay}`}>
        {empty ? '—' : formatNumber(amountsOf(day).calories, 0)}
        <span className="hidden xl:inline">{empty ? '' : ' kcal'}</span>
      </span>
      <Reach day={day} />
    </button>
  );
}

export function OutcomeIcon({ outcome }: { outcome: PlanMeal['outcome'] }) {
  if (outcome === null) {
    return null;
  }
  const Icon = outcome === 'eaten' ? Check : RefreshCw;
  return <Icon className={cn('size-3.5 shrink-0', outcome === 'eaten' ? 'text-success' : 'text-warning')} aria-hidden />;
}

function closedReason(day: string, today: string, outcome: PlanMeal['outcome']): string {
  return isOpenDay(day, today) && outcome !== null ? planCopy.logged : planCopy.past;
}

function Cell({
  day, slot, today, held, onPlace, onEdit, onChoose, onClosed,
}: {
  day: PlanDay;
  slot: MealSlot;
  today: string;
  held: TrayDish | null;
  onPlace: (day: string, slot: MealSlot) => void;
  onEdit: (day: string, slot: MealSlot) => void;
  onChoose: (day: string) => void;
  onClosed: (reason: string) => void;
}) {
  const meal = day.meals.find(({ mealSlot }) => mealSlot === slot);
  const [over, setOver] = useState(false);
  const dayOpen = isOpenDay(day.localDay, today);
  const open = canPlace(day, slot, today);
  const eaten = loggedIn(day, slot);
  const target = held !== null && open;
  const when = dayText(day.localDay, { weekday: 'long', day: 'numeric' });
  const foods = meal?.items.map(({ foodName }) => foodName) ?? [];
  const reason = eaten === undefined
    ? closedReason(day.localDay, today, meal?.outcome ?? null) : planCopy.logged;
  const put = () => {
    setOver(false);
    onPlace(day.localDay, slot);
  };
  if (eaten !== undefined) {
    return (
      <button
        type="button"
        aria-label={`${mealNames[slot]}, ${when}${say(', no diário: ')}${eaten.foods.map(({ foodName }) => foodName).join(', ')}, ${formatNumber(eaten.calories, 0)} kcal${meal?.outcome ? `, ${planCopy.outcomes[meal.outcome]}` : ''}`}
        data-testid={`plan-cell-${day.localDay}-${slot}`}
        data-state="logged"
        onClick={() => { onChoose(day.localDay); onClosed(reason); }}
        className="flex h-full min-h-16 w-full flex-col rounded-md border border-success/50 bg-success/10 p-2 text-left text-xs transition-colors hover:border-primary"
      >
        <DishPlate foods={plateOf(eaten.foods)} className="mx-auto max-w-20" />
        <span className="mt-1 line-clamp-2 text-center leading-tight">{eaten.foods[0]?.foodName}</span>
        <span className="mt-auto flex w-full items-center justify-center gap-1 pt-1 tabular-nums text-muted">
          {`${formatNumber(eaten.calories, 0)} kcal`}
          <OutcomeIcon outcome={meal?.outcome ?? 'eaten'} />
        </span>
      </button>
    );
  }
  const spokenPlace = `${say('Pôr ')}${held?.name ?? ''} ${say('em')} ${mealNames[slot]}, ${when}${meal === undefined ? '' : `${say(', no lugar de ')}${meal.dish?.name ?? foods.join(', ')}`}`;
  const spokenMeal = meal === undefined
    ? `${open ? say('Planejar') : say('Ver')} ${mealNames[slot]}, ${when}${open ? '' : `, ${reason}`}`
    : `${mealNames[slot]}, ${when}: ${meal.dish === null ? '' : `${meal.dish.name}, `}${foods.join(', ')}, ${formatNumber(meal.calories, 0)} kcal${
      meal.outcome === null ? '' : `, ${planCopy.outcomes[meal.outcome]}`}${open ? '' : `, ${reason}`}`;
  return (
    <button
      type="button"
      aria-label={target ? spokenPlace : spokenMeal}
      data-testid={`plan-cell-${day.localDay}-${slot}`}
      data-state={meal === undefined ? 'free' : 'planned'}
      onDragOver={(event) => {
        if (target) {
          event.preventDefault();
          setOver(true);
        }
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(event) => {
        event.preventDefault();
        if (target) {
          put();
        }
      }}
      onClick={() => {
        if (target) {
          put();
          return;
        }
        onChoose(day.localDay);
        if (open) {
          onEdit(day.localDay, slot);
        } else {
          onClosed(reason);
        }
      }}
      className={cn(
        'group flex h-full min-h-16 w-full flex-col rounded-md border p-2 text-left text-xs transition-colors hover:border-primary',
        meal === undefined ? 'items-center justify-center border-border text-primary-text' : 'border-border bg-elevated',
        meal === undefined && open && 'border-dashed',
        meal === undefined && !open && 'border-transparent',
        open ? '' : 'opacity-80',
        target && 'border-dashed border-primary-text',
        over && 'bg-primary/20',
      )}
    >
      {meal === undefined && open ? <Plus className="size-4" aria-hidden /> : null}
      {meal === undefined && !open ? <span className="h-px w-4 bg-input" aria-hidden /> : null}
      {meal === undefined ? null : (
        <>
          <DishPlate
            foods={plateOf(meal.items.map(({ foodName, food, grams }) => (
              { foodName, category: food?.category ?? null, grams }
            )))}
            className="mx-auto max-w-20"
          />
          <span className="mt-1 line-clamp-2 text-center leading-tight text-foreground">{meal.dish?.name ?? foods[0]}</span>
          <span className="mt-auto flex w-full items-center justify-center gap-1 pt-1 tabular-nums text-muted">
            {`${formatNumber(meal.calories, 0)} kcal`}
            <OutcomeIcon outcome={meal.outcome} />
          </span>
          {dayOpen ? null : <span className="text-xs text-muted">{planCopy.passed}</span>}
          {meal.outcome === null ? null : (
            <span className="text-xs text-muted">{planCopy.outcomes[meal.outcome]}</span>
          )}
        </>
      )}
    </button>
  );
}

/** The week: its days on a phone, and every meal of every day on a wide screen (014/FR-041). */
export function PlanWeek({
  onEdit, held, onPlace, ...week
}: WeekProps & {
  onEdit: (day: string, slot: MealSlot) => void;
  /** The dish in the hand of the member. */
  held: TrayDish | null;
  onPlace: (day: string, slot: MealSlot) => void;
}) {
  const {
    days, today, chosen, onChoose, onOpenDay, onClosed,
  } = week;
  const [before, setBefore] = useState(false);
  const gone = days.filter(({ localDay }) => !isOpenDay(localDay, today)).length;
  // On a phone the days that are over of the current week stay behind one button (029/FR-020).
  // On a wide screen an empty day that is over is only a narrow column.
  const columns = days.map((day) => (
    !isOpenDay(day.localDay, today) && day.meals.length === 0 && gone < days.length
      ? 'minmax(0,0.45fr)' : 'minmax(0,1fr)'
  )).join(' ');
  const folded = gone > 0 && gone < days.length && !before && isOpenDay(chosen, today);
  return (
    <Card className="p-2 sm:p-3" data-testid="plan-week">
      {folded ? (
        <Button variant="ghost" size="sm" className="mb-1 lg:hidden" data-testid="plan-days-before" onClick={() => setBefore(true)}>
          <History />
          {gone === 1 ? say('Ver o dia que passou') : `${say('Ver os ')}${gone}${say(' dias que passaram')}`}
        </Button>
      ) : null}
      <section aria-label={say('Semana')} className="grid grid-flow-col auto-cols-fr gap-1 lg:grid-flow-row lg:auto-cols-auto lg:grid-cols-(--week) lg:gap-1.5" style={{ '--week': `5.5rem ${columns}` } as CSSProperties}>
        <span className="hidden lg:block" />
        {days.map((day, index) => (
          <div key={day.localDay} className={cn(folded && !isOpenDay(day.localDay, today) && 'hidden lg:block')}>
            <DayButton
              day={day}
              index={index}
              today={today}
              chosen={chosen}
              onOpenDay={onOpenDay}
              onChoose={onChoose}
              onClosed={onClosed}
            />
          </div>
        ))}
        {mealSlots.map((slot) => (
          <div key={slot} className="hidden lg:contents">
            <h3 className="self-center text-xs font-medium text-muted">{mealNames[slot]}</h3>
            {days.map((day) => (
              <Cell
                key={day.localDay}
                day={day}
                slot={slot}
                today={today}
                held={held}
                onPlace={onPlace}
                onEdit={onEdit}
                onChoose={onChoose}
                onClosed={onClosed}
              />
            ))}
          </div>
        ))}
      </section>
    </Card>
  );
}

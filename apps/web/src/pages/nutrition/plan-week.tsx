import { Check, Plus, RefreshCw } from 'lucide-react';
import { mealSlots, type MealSlot } from '@x-nurse/contracts';
import { Card, cn } from '@x-nurse/ui';
import { formatNumber } from '../../format';
import { dayText } from './amounts';
import { mealNames, planCopy, weekdayNames } from './copy';
import {
  isOpenDay, mealCount, type PlanDay, type PlanMeal,
} from './plan-data';

type WeekProps = {
  days: readonly PlanDay[];
  today: string;
  chosen: string;
  onChoose: (day: string) => void;
};

/** How much of the target the planned foods reach; past the target the bar changes color. */
function Reach({ day }: { day: PlanDay }) {
  const share = day.target === null ? 0 : (day.planned.calories / day.target.calories) * 100;
  return (
    <span className="mt-1.5 block h-1.5 w-full overflow-hidden rounded-full bg-input" aria-hidden>
      <span className={cn('block h-full rounded-full', share > 110 ? 'bg-warning' : 'bg-primary')} style={{ width: `${Math.min(100, share)}%` }} />
    </span>
  );
}

const dayLabel = (day: PlanDay): string => [
  dayText(day.localDay, { weekday: 'long', day: 'numeric', month: 'long' }),
  day.meals.length === 0 ? 'sem plano' : `${mealCount(day.meals.length)}, ${formatNumber(day.planned.calories, 0)} kcal`,
  ...(day.target === null ? [] : [`meta ${formatNumber(day.target.calories, 0)} kcal`]),
].join(', ');

function DayButton({
  day, index, today, chosen, onChoose,
}: Omit<WeekProps, 'days'> & { day: PlanDay; index: number }) {
  const open = day.localDay === chosen;
  return (
    <button
      type="button"
      aria-pressed={open}
      aria-label={dayLabel(day)}
      data-testid={`plan-day-${day.localDay}`}
      onClick={() => onChoose(day.localDay)}
      className={cn(
        'w-full rounded-lg border px-1 py-2 text-center transition-colors hover:bg-elevated sm:px-2 lg:text-left',
        open ? 'border-primary bg-elevated' : 'border-transparent',
      )}
    >
      <span className={cn('block text-xs', day.localDay === today ? 'font-semibold text-primary' : 'text-muted')}>
        {day.localDay === today ? 'hoje' : weekdayNames[index]}
      </span>
      <span className="block text-sm font-semibold tabular-nums">
        {Number(day.localDay.slice(8))}
        <span className="hidden sm:inline">{`/${day.localDay.slice(5, 7)}`}</span>
      </span>
      <span className="hidden truncate font-mono text-xs tabular-nums text-muted sm:block">
        {day.meals.length === 0 ? '—' : formatNumber(day.planned.calories, 0)}
        <span className="hidden xl:inline">{day.meals.length === 0 ? '' : ' kcal'}</span>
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

function Cell({
  day, slot, today, onEdit, onChoose,
}: {
  day: PlanDay;
  slot: MealSlot;
  today: string;
  onEdit: (day: string, slot: MealSlot) => void;
  onChoose: (day: string) => void;
}) {
  const meal = day.meals.find(({ mealSlot }) => mealSlot === slot);
  const open = isOpenDay(day.localDay, today) && (meal?.outcome ?? null) === null;
  const when = dayText(day.localDay, { weekday: 'long', day: 'numeric' });
  if (meal === undefined && !open) {
    return <span className="grid h-full min-h-16 place-items-center text-subtle" aria-hidden>—</span>;
  }
  const foods = meal?.items.map(({ foodName }) => foodName) ?? [];
  const spoken = meal === undefined
    ? `Planejar ${mealNames[slot]}, ${when}`
    : `${mealNames[slot]}, ${when}: ${foods.join(', ')}, ${formatNumber(meal.calories, 0)} kcal${
      meal.outcome === null ? '' : `, ${planCopy.outcomes[meal.outcome]}`}`;
  return (
    <button
      type="button"
      aria-label={spoken}
      data-testid={`plan-cell-${day.localDay}-${slot}`}
      onClick={() => {
        onChoose(day.localDay);
        if (open) {
          onEdit(day.localDay, slot);
        }
      }}
      className={cn(
        'group flex h-full min-h-16 w-full flex-col rounded-md border p-2 text-left text-xs transition-colors hover:border-primary',
        meal === undefined ? 'items-center justify-center border-dashed border-border text-subtle' : 'border-border bg-elevated',
      )}
    >
      {meal === undefined ? <Plus className="size-4" aria-hidden /> : (
        <>
          <span className="line-clamp-2 break-words text-foreground">{foods.join(', ')}</span>
          <span className="mt-auto flex w-full items-center justify-between gap-1 pt-1 font-mono tabular-nums text-muted">
            {formatNumber(meal.calories, 0)}
            <OutcomeIcon outcome={meal.outcome} />
          </span>
        </>
      )}
    </button>
  );
}

/** The week: its days on a phone, and every meal of every day on a wide screen (014/FR-041). */
export function PlanWeek({ onEdit, ...week }: WeekProps & {
  onEdit: (day: string, slot: MealSlot) => void;
}) {
  const { days, today, onChoose } = week;
  return (
    <Card className="p-2 sm:p-3" data-testid="plan-week">
      <section aria-label="Semana" className="grid grid-cols-7 gap-1 lg:grid-cols-[5.5rem_repeat(7,minmax(0,1fr))] lg:gap-1.5">
        <span className="hidden lg:block" />
        {days.map((day, index) => (
          <DayButton key={day.localDay} day={day} index={index} {...week} />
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
                onEdit={onEdit}
                onChoose={onChoose}
              />
            ))}
          </div>
        ))}
      </section>
    </Card>
  );
}

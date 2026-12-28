import { Check, Droplets, Plus } from 'lucide-react';
import { mealSlots, type MealSlot, type NutritionDayView } from '@x-nurse/contracts';
import { cn } from '@x-nurse/ui';
import { formatNumber } from '../../format';
import { mealNames } from './copy';
import { tableOfDay } from './table-data';
import { say } from '../../say';

const face = 'flex min-h-16 w-full flex-col items-center justify-center gap-0.5 rounded-xl border px-1 py-2 text-center text-xs transition-colors hover:border-primary-text motion-reduce:transition-none';

/** The six meals and the water of the open day, each one a way in (029/FR-014). */
export function DayStrip({
  day, next, onMeal, onWater,
}: {
  day: NutritionDayView;
  /** The meal that comes next. */
  next: MealSlot | null;
  onMeal: (slot: MealSlot, logged: boolean) => void;
  onWater: () => void;
}) {
  const meals = tableOfDay(day);
  const { totalMl, goalMl } = day.water;
  return (
    <nav aria-label={say('Refeições e água do dia')} data-testid="day-strip">
      <ol className="grid grid-cols-4 gap-2 sm:grid-cols-7">
        {mealSlots.map((slot) => {
          const meal = meals.find((one) => one.slot === slot);
          const logged = meal?.state === 'logged';
          const energy = meal === undefined ? '' : `${formatNumber(meal.calories, 0)} kcal`;
          const state = { logged: say('no diário, abrir para editar'), planned: say('no plano'), free: say('livre, registrar') }[
            meal === undefined ? 'free' : meal.state as 'logged' | 'planned'
          ];
          return (
            <li key={slot}>
              <button
                type="button"
                aria-label={`${mealNames[slot]}: ${energy === '' ? '' : `${energy}, `}${state}`}
                aria-current={slot === next ? 'step' : undefined}
                data-testid={`strip-${slot}`}
                data-state={meal?.state ?? 'free'}
                className={cn(
                  face,
                  logged && 'border-success/50 bg-success/10',
                  !logged && slot === next && 'border-primary-text bg-elevated',
                  !logged && slot !== next && 'border-border bg-card',
                )}
                onClick={() => onMeal(slot, logged)}
              >
                <span className="leading-tight font-medium">{mealNames[slot]}</span>
                <span className="flex items-center gap-1 tabular-nums text-muted">
                  {logged ? <Check className="size-3.5 text-success" aria-hidden /> : null}
                  {meal === undefined ? <Plus className="size-3.5" aria-hidden /> : energy}
                </span>
              </button>
            </li>
          );
        })}
        <li>
          <button
            type="button"
            data-testid="strip-water"
            aria-label={`${say('Água: ')}${formatNumber(totalMl, 0)} ml${goalMl === null ? '' : ` de ${formatNumber(goalMl, 0)} ml`}${say(', registrar')}`}
            className={cn(face, 'border-border bg-card')}
            onClick={onWater}
          >
            <span className="flex items-center gap-1 font-medium">
              <Droplets className="size-3.5 text-accent" aria-hidden />
              {say('Água')}
            </span>
            <span className="tabular-nums text-muted">{`${formatNumber(totalMl, 0)} ml`}</span>
          </button>
        </li>
      </ol>
    </nav>
  );
}

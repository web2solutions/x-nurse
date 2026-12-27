import type { RecipeSummaryView } from '@x-nurse/contracts';
import { cn } from '@x-nurse/ui';
import { formatNumber } from '../../format';
import { macros, type Macro } from './amounts';
import { macroNames } from './copy';
import { energyShares } from './dish-data';
import { say } from '../../say';

export const macroFills: Record<Macro, string> = {
  protein: 'bg-primary', carbohydrate: 'bg-accent', fat: 'bg-success',
};

type Values = Pick<RecipeSummaryView, Macro>;

/** What the three colors of the share bars mean, once for each list. */
export function ShareLegend({ of = say('na energia de cada prato') }: { of?: string }) {
  return (
    <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted">
      {macros.map((macro) => (
        <span key={macro} className="flex items-center gap-1.5">
          <span className={cn('size-2.5 rounded-full', macroFills[macro])} aria-hidden />
          {macroNames[macro]}
        </span>
      ))}
      <span>{of}</span>
    </p>
  );
}

/** The part of the energy each macronutrient gives. Without one of them there is no bar. */
export function ShareBar({ dish, className }: { dish: Values; className?: string }) {
  const shares = energyShares(dish);
  if (shares === null) {
    return null;
  }
  const text = macros.map((macro) => `${macroNames[macro]} ${formatNumber(shares[macro] * 100, 0)}%`).join(', ');
  return (
    <div role="img" aria-label={`${say('Energia: ')}${text}`} className={cn('flex h-1.5 gap-0.5 overflow-hidden rounded-full', className)}>
      {macros.map((macro) => (
        <span key={macro} className={cn('h-full', macroFills[macro])} style={{ width: `${shares[macro] * 100}%` }} />
      ))}
    </div>
  );
}

/** Each macronutrient of the day with this dish in it: eaten, added, and what passes. */
export function DayMacros({
  dish, portions, consumed, target,
}: {
  dish: Values;
  portions: number;
  consumed: Record<Macro, number>;
  target: Record<Macro, number> | null;
}) {
  return (
    <dl className="grid gap-3">
      {macros.map((macro) => {
        const adds = dish[macro] === null ? null : dish[macro] * portions;
        const goal = target?.[macro] ?? 0;
        const after = consumed[macro] + (adds ?? 0);
        const part = (grams: number) => (goal > 0 ? Math.min(100, (grams / goal) * 100) : 0);
        const over = goal > 0 && Math.round(after - goal) > 0;
        return (
          <div key={macro}>
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
              <dt className="font-medium">{macroNames[macro]}</dt>
              <dd className="tabular-nums text-muted">
                <span className="font-semibold text-foreground">{adds === null ? say('não publicada') : `+${formatNumber(adds, 0)} g`}</span>
                {goal > 0 && adds !== null ? `${say(' · dia em ')}${formatNumber(after, 0)} de ${formatNumber(goal, 0)} g` : ''}
                {over ? <span className="font-medium text-warning">{`${say(', passa ')}${formatNumber(after - goal, 0)} g`}</span> : null}
              </dd>
            </div>
            {goal > 0 ? (
              <div className="mt-1.5 flex h-2.5 overflow-hidden rounded-full bg-input" aria-hidden>
                <span className={cn('h-full opacity-45', macroFills[macro])} style={{ width: `${part(consumed[macro])}%` }} />
                <span className={cn('h-full transition-[width] motion-reduce:transition-none', macroFills[macro])} style={{ width: `${part(after) - part(consumed[macro])}%` }} />
              </div>
            ) : null}
          </div>
        );
      })}
    </dl>
  );
}

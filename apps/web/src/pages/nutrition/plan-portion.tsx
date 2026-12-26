import { useState } from 'react';
import type { MealSlot, PlanMealInput, PlateFood } from '@x-nurse/contracts';
import { Button } from '@x-nurse/ui';
import { api } from '../../api';
import { dayText, shiftDay } from './amounts';
import { mealNames, refusals } from './copy';
import { DishPlate } from './dish-plate';
import { dishOf, mealTitle, restorable } from './plan-data';
import { usePlan, type Run } from './use-nutrition';

type Portion = { foodId: string | null; ownFoodId: string | null; grams: number };

/** Puts the portion in the plan. Each day shows the plate that is there now (029/FR-032). */
export function PlanPortion({
  plate, today, slot, foods, dish, run, busy, onDone, onFailure,
}: {
  /** The foods as drawn, before the size of the portion. */
  plate: readonly PlateFood[];
  today: string;
  slot: MealSlot;
  foods: Portion[];
  /** Null for foods that make no known dish. */
  dish: NonNullable<PlanMealInput['dish']> | null;
  run: Run;
  busy: boolean;
  onDone: () => void;
  onFailure: (text: string | null) => void;
}) {
  const [localDay, setLocalDay] = useState(today);
  const first = usePlan(today);
  const last = usePlan(shiftDay(today, 6));
  const known = [...first.data?.days ?? [], ...last.data?.days ?? []];
  const days = Array.from({ length: 7 }, (_, index) => {
    const value = shiftDay(today, index);
    const day = known.find((one) => one.localDay === value);
    return {
      value, day, meal: day?.meals.find(({ mealSlot }) => mealSlot === slot),
    };
  });
  const { day, meal } = days.find(({ value }) => value === localDay)!;
  const closed = meal !== undefined && meal.outcome !== null;
  const nameOf = (value: string) => (value === today ? 'Hoje' : dayText(value, { weekday: 'short', day: 'numeric' }).replace('.,', ''));
  return (
    <section className="space-y-5 rounded-2xl border border-border bg-card p-4 sm:p-6" data-testid="recipe-plan">
      <h2 className="text-xl font-semibold">{`${mealNames[slot]} de que dia?`}</h2>
      <fieldset>
        <legend className="sr-only">Dia</legend>
        <div className="grid grid-cols-4 gap-2 lg:grid-cols-7">
          {days.map(({ value, meal: there }) => {
            const chosen = value === localDay;
            return (
              <label key={value} className="relative cursor-pointer" data-testid={`recipe-plan-day-${value}`}>
                <input type="radio" name="recipe-plan-day" className="peer sr-only" value={value} checked={chosen} onChange={() => setLocalDay(value)} />
                <span className="flex h-full flex-col items-center gap-2 rounded-xl border border-border bg-surface px-1.5 py-3 text-center sm:px-2 transition-colors hover:border-primary-text peer-checked:border-primary-text peer-checked:bg-elevated peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus motion-reduce:transition-none">
                  <span className="text-sm font-semibold max-sm:text-xs">{nameOf(value)}</span>
                  {there === undefined && !chosen
                    ? <span aria-hidden className="grid aspect-square w-full max-w-24 place-items-center rounded-full border-2 border-dashed border-input" />
                    : (
                      <DishPlate
                        className="max-w-24"
                        foods={chosen || there === undefined ? plate
                          : there.items.map(({ foodName, grams, food }) => ({
                            foodName, grams, category: food?.category ?? null,
                          }))}
                      />
                    )}
                  <span className="line-clamp-2 text-xs text-muted">
                    {there === undefined ? 'livre' : mealTitle(there)}
                  </span>
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>
      {first.isError || last.isError ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-danger">
          <p>Não foi possível abrir o plano destes dias.</p>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              Promise.all([first.refetch(), last.refetch()]).catch(() => undefined);
            }}
          >
            Tentar de novo
          </Button>
        </div>
      ) : null}
      {closed ? <p role="status" className="text-sm text-muted">{refusals['meal-closed']}</p> : null}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <Button
          data-testid="recipe-plan-save"
          disabled={busy || day === undefined || closed}
          onClick={() => {
            run(async (token) => {
              const saved = await api.savePlannedMeal(token, {
                localDay, mealSlot: slot, items: foods, ...(dish === null ? {} : { dish }),
              });
              const before = restorable(meal);
              return {
                text: `${mealNames[slot]} no plano`,
                undo: before === null ? null : async (bearer) => {
                  await api.savePlannedMeal(bearer, {
                    localDay, mealSlot: slot, items: before, expected: saved.items, ...dishOf(meal),
                  });
                },
              };
            }).then((reason) => {
              onFailure(reason);
              if (reason === null) {
                onDone();
              }
            }).catch(() => undefined);
          }}
        >
          {`Pôr no plano: ${nameOf(localDay).toLowerCase()}, ${mealNames[slot].toLowerCase()}`}
        </Button>
        {meal === undefined || closed ? null : (
          <p role="status" className="text-sm text-warning" data-testid="recipe-plan-replaces">
            {`Entra no lugar de ${mealTitle(meal)}.`}
          </p>
        )}
      </div>
    </section>
  );
}

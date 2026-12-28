import { useState } from 'react';
import type { MealSlot } from '@x-nurse/contracts';
import { Button, Dialog } from '@x-nurse/ui';
import { api } from '../../api';
import { formatNumber } from '../../format';
import {
  dayText, gramsOf, keyOf, measuresOf, newItem, nutrientIn, portionOf, refOf, withMeasures,
  type BasketItem,
} from './amounts';
import { BasketRow } from './basket';
import { mealNames } from './copy';
import { mealOf } from './meal-data';
import { MealPanel, portionsOf } from './meal-panel';
import { MealProfile } from './meal-profile';
import { Picker } from './picker';
import { dishOf, restorable, type PlanDay } from './plan-data';
import { useFoodShelf, type Run } from './use-nutrition';
import { say } from '../../say';

/** Chooses what one meal of one day will have (014/AC-041.1). */
export function PlanMealEditor({
  day, slot, run, busy, onClose,
}: {
  day: PlanDay; slot: MealSlot; run: Run; busy: boolean; onClose: () => void;
}) {
  const shelf = useFoodShelf();
  const meal = day.meals.find(({ mealSlot }) => mealSlot === slot);
  const [chosen, setItems] = useState<readonly BasketItem[]>(() => (
    portionOf(meal?.items ?? [], 1).map(({ food, grams }) => (
      newItem(food, measuresOf(shelf.data, food), grams)
    ))
  ));
  const items = withMeasures(shelf.data, chosen);
  const avoided = new Set(shelf.data?.avoided.map(keyOf));
  const [failure, setFailure] = useState<string | null>(null);
  const gone = (meal?.items ?? []).filter(({ food }) => food === null);
  const calories = items.reduce((sum, item) => sum + nutrientIn(item.food, 'calories', gramsOf(item)), 0);
  const total = day.planned.calories - (meal?.calories ?? 0) + calories;
  // Saving an empty meal takes it out of the plan.
  const clearing = items.length === 0 && meal !== undefined;
  const ready = !busy && (clearing || items.length > 0)
    && items.every((item) => gramsOf(item) > 0);
  const save = () => {
    if (!ready) {
      return;
    }
    run(async (token) => {
      const saved = await api.savePlannedMeal(token, {
        localDay: day.localDay,
        mealSlot: slot,
        items: items.map((item) => ({
          ...refOf(item.food), grams: Number(gramsOf(item).toFixed(3)),
        })),
      });
      const before = restorable(meal);
      return {
        text: clearing ? `${mealNames[slot]}${say(' fora do plano')}` : `${mealNames[slot]}${say(' no plano')}`,
        undo: before === null ? null : async (bearer) => {
          await api.savePlannedMeal(bearer, {
            localDay: day.localDay,
            mealSlot: slot,
            items: before,
            expected: saved.items,
            ...dishOf(meal),
          });
        },
      };
    }, items).then((reason) => {
      setFailure(reason);
      if (reason === null) {
        onClose();
      }
    }).catch(() => undefined);
  };
  return (
    <Dialog
      side
      open
      onClose={onClose}
      title={`${say('Planejar ')}${mealNames[slot]}`}
      description={dayText(day.localDay, { weekday: 'long', day: 'numeric', month: 'long' })}
      footer={(
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm" data-testid="plan-meal-total" aria-live="polite">
            <span className="text-muted">{say('O dia fica com')} </span>
            <span className="font-semibold tabular-nums">{formatNumber(total, 0)}</span>
            {day.target === null ? ' kcal' : ` de ${formatNumber(day.target.calories, 0)} kcal`}
          </p>
          <Button data-testid="plan-meal-save" disabled={!ready} onClick={save}>
            {clearing ? say('Tirar do plano') : `${say('Salvar ')}${formatNumber(calories, 0)} kcal`}
          </Button>
        </div>
      )}
    >
      <div
        className="space-y-4"
        onKeyDown={(event) => {
          if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
            event.preventDefault();
            save();
          }
        }}
      >
        {failure === null ? null : <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{failure}</p>}
        {gone.length === 0 ? null : (
          <p role="status" className="text-sm text-muted">{`${say('Fora do catálogo, sai ao salvar: ')}${gone.map(({ foodName }) => foodName).join(', ')}`}</p>
        )}
        <div className="flex flex-col-reverse gap-6 lg:grid lg:grid-cols-[1.2fr_1fr]">
          <div className="lg:sticky lg:top-0 lg:-mx-1 lg:max-h-[calc(100dvh-13rem)] lg:self-start lg:overflow-y-auto lg:px-1">
            <Picker
              shelf={shelf.data}
              run={run}
              onFailure={setFailure}
              onAdd={(foods) => setItems((now) => [...now, ...foods.map(({ food, grams }) => (
                newItem(food, measuresOf(shelf.data, food), grams)
              ))].slice(0, 30))}
            />
          </div>
          <section aria-label={say('Nesta refeição')} className="space-y-3">
            <h3 className="text-sm font-semibold">{say('Nesta refeição')}</h3>
            <MealPanel items={items} />
            {items.length === 0 ? (
              <p className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted">
                {clearing ? say('Sem alimentos, a refeição sai do plano.') : say('Escolha os alimentos. Você ajusta as porções aqui.')}
              </p>
            ) : (
              <ul className="space-y-2">
                {items.map((item) => (
                  <BasketRow
                    key={item.key}
                    item={item}
                    avoided={avoided.has(keyOf(item.food))}
                    onChange={(change) => setItems(items.map((one) => (
                      one.key === item.key ? { ...one, ...change } : one
                    )))}
                    onRemove={() => setItems(items.filter((one) => one.key !== item.key))}
                    onDone={() => undefined}
                  />
                ))}
              </ul>
            )}
            {items.length === 0 ? null : <MealProfile meal={mealOf(portionsOf(items))} className="border-t border-border pt-4" />}
          </section>
        </div>
      </div>
    </Dialog>
  );
}

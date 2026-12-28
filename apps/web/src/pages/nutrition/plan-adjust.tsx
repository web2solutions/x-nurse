import { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { Button, Dialog } from '@x-nurse/ui';
import { api } from '../../api';
import { formatNumber } from '../../format';
import { mealNames, planCopy } from './copy';
import { Against } from './plan-day';
import type { PlanDay } from './plan-data';
import { usePlanAdjustment, type Run } from './use-nutrition';
import { say } from '../../say';

const gramsText = (grams: number) => `${formatNumber(grams, grams % 1 === 0 ? 0 : 1)} g`;

/** New grams for the foods the member chose, shown before anything is saved (014/AC-042.1). */
export function PlanAdjust({
  day, run, busy, onClose,
}: {
  day: PlanDay; run: Run; busy: boolean; onClose: () => void;
}) {
  const meals = day.meals.filter(({ outcome }) => outcome === null);
  const foods = meals.flatMap(({ items }) => items.filter(({ food }) => food !== null));
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const [failure, setFailure] = useState<string | null>(null);
  const preview = usePlanAdjustment(day.localDay, [...chosen].sort());
  const result = chosen.size === 0 ? undefined : preview.data;
  const fresh = new Map(result?.portions.map(({ id, grams }) => [id, grams]));
  const all = chosen.size === foods.length;
  return (
    <Dialog
      side
      open
      onClose={onClose}
      title={say('Ajustar porções à meta')}
      description={say('Escolha os alimentos que podem mudar. Os outros ficam como estão.')}
      footer={(
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="max-w-md text-xs text-muted">{planCopy.adjustment}</p>
          <Button
            data-testid="plan-adjust-save"
            disabled={busy || result === undefined || preview.isPlaceholderData}
            onClick={() => {
              run((token) => api.savePlanPortions(token, {
                localDay: day.localDay, portions: [...result!.portions],
              }).then(() => ({
                text: say('Porções ajustadas'),
                undo: (bearer) => api.savePlanPortions(bearer, {
                  localDay: day.localDay,
                  portions: foods.filter(({ id }) => fresh.has(id))
                    .map(({ id, grams }) => ({ id, grams })),
                  expected: [...result!.portions],
                }),
              }))).then((reason) => {
                setFailure(reason);
                if (reason === null) {
                  onClose();
                }
              }).catch(() => undefined);
            }}
          >
            {say('Usar estas porções')}
          </Button>
        </div>
      )}
    >
      <div className="space-y-5">
        {failure === null ? null : <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{failure}</p>}
        {preview.isError ? (
          <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">
            <p>{say('Não foi possível calcular.')}</p>
            <Button size="sm" variant="outline" onClick={() => { preview.refetch().catch(() => undefined); }}>{say('Tentar de novo')}</Button>
          </div>
        ) : null}
        <div aria-live="polite">
          <Against planned={result?.planned ?? day.planned} target={day.target} testId="plan-adjust-total" />
        </div>
        <Button variant="outline" size="sm" onClick={() => setChosen(new Set(all ? [] : foods.map(({ id }) => id)))}>
          {all ? say('Limpar escolha') : say('Escolher todos')}
        </Button>
        {meals.map((meal) => (
          <fieldset key={meal.mealSlot}>
            <legend className="text-sm font-semibold">{mealNames[meal.mealSlot]}</legend>
            <ul className="mt-1 divide-y divide-border">
              {meal.items.filter(({ food }) => food !== null).map((item) => {
                const grams = fresh.get(item.id);
                return (
                  <li key={item.id}>
                    <label className="flex min-h-11 cursor-pointer items-center gap-3 px-1 text-sm hover:bg-elevated" data-testid={`plan-adjust-${item.id}`}>
                      <input
                        type="checkbox"
                        className="tick size-5 shrink-0"
                        checked={chosen.has(item.id)}
                        onChange={(event) => setChosen(new Set(event.target.checked
                          ? [...chosen, item.id]
                          : [...chosen].filter((id) => id !== item.id)))}
                      />
                      <span className="min-w-0 flex-1">{item.foodName}</span>
                      <span className="flex items-center gap-2 tabular-nums">
                        <span className={grams === undefined ? undefined : 'text-muted'}>{gramsText(item.grams)}</span>
                        {grams === undefined ? null : (
                          <>
                            <ArrowRight className="size-3.5 text-muted" aria-label={say('passa a')} />
                            <span className="font-semibold">{gramsText(grams)}</span>
                          </>
                        )}
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </fieldset>
        ))}
      </div>
    </Dialog>
  );
}

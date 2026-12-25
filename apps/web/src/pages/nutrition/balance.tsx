import { useState } from 'react';
import { Link } from 'react-router';
import type { NutritionDayView } from '@x-nurse/contracts';
import { Card, cn } from '@x-nurse/ui';
import { formatNumber } from '../../format';
import {
  leftText, macros, sourcesOf, type Macro,
} from './amounts';
import { macroNames, missingNames } from './copy';
import { FoodThumb } from './food-thumb';
import { DishPlate } from './dish-plate';
import { plateOf } from './dish-data';

const barColor: Record<Macro, string> = {
  protein: 'bg-primary', carbohydrate: 'bg-accent', fat: 'bg-success',
};

function NoTarget({ day }: { day: NutritionDayView }) {
  const names = day.missing.map((key) => missingNames[key] ?? key).join(', ');
  return (
    <p data-testid="nutrition-no-target" className="rounded-lg border border-border bg-surface p-3 text-sm text-muted">
      {day.localDay === day.today && names !== '' ? (
        <>
          {`Para calcular sua meta, informe: ${names}. `}
          <Link to="/nutricao/avaliacao" className="font-medium text-primary underline underline-offset-2">Completar dados</Link>
        </>
      ) : 'Não há meta registrada para este dia. O consumo continua no histórico.'}
    </p>
  );
}

function MacroRow({
  macro, day, chosen, onChoose,
}: {
  macro: Macro; day: NutritionDayView; chosen: boolean; onChoose: () => void;
}) {
  const goal = day.target?.[macro];
  const eaten = day.consumed[macro];
  const width = goal ? Math.min(100, (eaten / goal) * 100) : 0;
  return (
    <button
      type="button"
      aria-expanded={chosen}
      data-testid={`nutrition-macro-${macro}`}
      onClick={onChoose}
      className={cn(
        'w-full rounded-lg border px-3 py-2 text-left transition-colors hover:bg-elevated',
        chosen ? 'border-primary bg-elevated' : 'border-transparent',
      )}
    >
      <span className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
        <span className="flex items-center gap-2 font-medium">
          <span className={cn('size-2.5 rounded-full', barColor[macro])} aria-hidden />
          {macroNames[macro]}
        </span>
        {' '}
        <span className="tabular-nums">
          {`${formatNumber(eaten)} g`}
          {goal === undefined ? null : <span className="text-muted">{` de ${formatNumber(goal)} g`}</span>}
        </span>
      </span>
      {day.left === null ? null : (
        <>
          <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-input" aria-hidden>
            <span className={cn('block h-full rounded-full', barColor[macro])} style={{ width: `${width}%` }} />
          </span>
          <span className="mt-1 block text-xs text-muted">{leftText(day.left[macro], 'g', 1)}</span>
        </>
      )}
    </button>
  );
}

function Sources({ day, macro }: { day: NutritionDayView; macro: Macro }) {
  const sources = sourcesOf(day.entries, macro);
  const total = sources.reduce((sum, source) => sum + source.grams, 0);
  const categories = new Map(day.entries.map((entry) => [entry.id, entry.category]));
  return (
    <div className="border-t border-border p-4 sm:px-6" data-testid="nutrition-sources">
      <h3 className="text-sm font-semibold">{`De onde veio: ${macroNames[macro]}`}</h3>
      {sources.length === 0 ? (
        <p className="mt-1 text-sm text-muted">Nenhum alimento do dia tem esse nutriente.</p>
      ) : (
        <ol className="mt-3 grid gap-x-8 gap-y-2 sm:grid-cols-2">
          {sources.map((source) => (
            <li key={source.id} className="flex items-center gap-3 text-sm">
              <FoodThumb name={source.name} category={categories.get(source.id) ?? null} className="size-8" />
              <span className="min-w-0 flex-1 truncate">{source.name}</span>
              <span className="tabular-nums">{`${formatNumber(source.grams)} g`}</span>
              <span className="w-10 text-right text-xs tabular-nums text-muted">
                {`${formatNumber((source.grams / total) * 100, 0)}%`}
              </span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

/** What was eaten in the open day, on one plate, inside the ring of its energy (014/FR-005). */
export function Balance({ day }: { day: NutritionDayView }) {
  const [chosen, setChosen] = useState<Macro | null>(null);
  const choose = (macro: Macro) => setChosen((now) => (now === macro ? null : macro));
  return (
    <Card data-testid="nutrition-totals" className="overflow-hidden">
      <div className="grid items-center gap-6 p-5 sm:grid-cols-[minmax(12rem,20rem)_1fr] sm:p-6">
        <div data-testid="nutrition-plate">
          <DishPlate
            className="mx-auto max-w-64 sm:max-w-80"
            foods={plateOf(day.entries)}
            portions={1}
            ring={day.target === null ? undefined : {
              eaten: day.consumed.calories / Math.max(1, day.target.calories), adds: 0,
            }}
          />
        </div>
        <div className="space-y-3">
          <div className="px-3">
            <p className="flex flex-wrap items-baseline gap-x-2">
              <span className="text-4xl font-semibold tabular-nums" data-testid="nutrition-calories">
                {formatNumber(day.consumed.calories, 0)}
              </span>
              <span className="text-sm text-muted">
                {day.target === null ? 'kcal consumidas' : `de ${formatNumber(day.target.calories, 0)} kcal`}
              </span>
            </p>
            {day.left === null ? null : (
              <p className="mt-1 text-sm font-medium" data-testid="nutrition-left">
                {leftText(day.left.calories, 'kcal', 0)}
              </p>
            )}
          </div>
          <div>
            {macros.map((macro) => (
              <MacroRow
                key={macro}
                macro={macro}
                day={day}
                chosen={chosen === macro}
                onChoose={() => choose(macro)}
              />
            ))}
          </div>
          {day.target === null ? <NoTarget day={day} /> : null}
        </div>
      </div>
      {chosen === null ? null : <Sources day={day} macro={chosen} />}
    </Card>
  );
}

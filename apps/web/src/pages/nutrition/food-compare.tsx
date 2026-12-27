import { useState } from 'react';
import { X } from 'lucide-react';
import type { FoodShelfView, ShelfFood } from '@x-nurse/contracts';
import { Button } from '@x-nurse/ui';
import { Choice } from '../../choice';
import { formatNumber, formatNutrient } from '../../format';
import { nutrientSheet } from '../../nutrients';
import {
  keyOf, macros, measuresOf, unitsOf,
} from './amounts';
import { foodsCopy, macroNames } from './copy';
import { say } from '../../say';

type Basis = '100' | 'portion';

/** Up to four foods side by side, per 100 g or each in its own portion (014/FR-046). */
export function FoodCompare({ foods, shelf, onRemove }: {
  foods: readonly ShelfFood[];
  shelf: FoodShelfView | undefined;
  onRemove: (food: ShelfFood) => void;
}) {
  const [basis, setBasis] = useState<Basis>('100');
  const [chosen, setChosen] = useState<Record<string, string>>({});
  const columns = foods.map((food) => {
    const portions = unitsOf(food, measuresOf(shelf, food))
      .filter(({ id, other }) => id !== 'g' && !other);
    const portion = portions.find(({ id }) => id === chosen[keyOf(food)]) ?? portions[0];
    return {
      food,
      portions,
      portion,
      grams: basis === 'portion' && portion !== undefined ? portion.grams : 100,
      lines: nutrientSheet(food.per100, food.ownFoodId === null).flatMap(({ lines }) => lines),
    };
  });
  const main = [
    { key: 'calories', label: say('Energia'), unit: 'kcal' },
    ...macros.map((macro) => ({ key: macro, label: macroNames[macro], unit: 'g' })),
  ].map((row) => ({
    ...row, values: columns.map(({ food }) => food.per100[row.key] ?? null),
  }));
  const others = (columns[0]?.lines ?? []).map((line, index) => ({
    ...line, values: columns.map(({ lines }) => lines[index]!.per100),
  })).filter(({ values }) => values.some((value) => value !== null));
  return (
    <div className="space-y-4">
      <div role="group" aria-label={say('Comparar por')} className="flex gap-2">
        {([['100', say('100 g')], ['portion', say('Porção')]] as const).map(([id, label]) => (
          <Button key={id} size="sm" variant={basis === id ? 'default' : 'outline'} aria-pressed={basis === id} data-testid={`compare-by-${id}`} onClick={() => setBasis(id)}>{label}</Button>
        ))}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-max text-sm" data-testid="food-compare">
          <thead>
            <tr className="border-b border-border align-top">
              <th scope="col" className="sticky left-0 bg-card py-2 pr-4 text-left font-medium text-muted">{say('Nutriente')}</th>
              {columns.map(({ food, portion, portions }) => (
                <th key={keyOf(food)} scope="col" className="w-40 px-2 py-2 sm:w-56 text-left font-medium">
                  <span className="flex items-start gap-1">
                    <span className="flex-1">{food.name}</span>
                    <Button variant="ghost" size="icon" className="-mt-2" aria-label={`${say('Tirar ')}${food.name}${say(' da comparação')}`} onClick={() => onRemove(food)}><X /></Button>
                  </span>
                  {basis === 'portion' && portion !== undefined ? (
                    <Choice aria-label={`${say('Porção de ')}${food.name}`} value={portion.id} onChange={(event) => setChosen({ ...chosen, [keyOf(food)]: event.target.value })}>
                      {portions.map(({ id, label }) => (
                        <option key={id} value={id}>{label}</option>
                      ))}
                    </Choice>
                  ) : <span className="text-xs font-normal text-muted">{basis === 'portion' ? say('100 g, sem medida') : say('100 g')}</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[...main, ...others].map((row) => (
              <tr key={row.key} className="border-b border-border/60" data-testid={`compare-${row.key}`}>
                <th scope="row" className="sticky left-0 bg-card py-2 pr-4 text-left font-normal">{row.label}</th>
                {row.values.map((value, index) => {
                  const { food, grams } = columns[index]!;
                  const amount = value === null ? null : (value * grams) / 100;
                  return (
                    <td key={keyOf(food)} className="px-2 py-2 tabular-nums">
                      {amount === null ? <span className="font-sans text-muted">{foodsCopy.noData}</span> : `${row.key === 'calories' ? formatNumber(amount, 0) : formatNutrient(amount)} ${row.unit}`}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

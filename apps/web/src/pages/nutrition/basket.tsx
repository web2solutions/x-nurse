import { Minus, Plus, Trash2 } from 'lucide-react';
import { Button, Input } from '@x-nurse/ui';
import { Choice } from '../../choice';
import { formatNumber } from '../../format';
import {
  gramsOf, keyOf, nutrientIn, unitsOf, type BasketItem,
} from './amounts';
import { FoodThumb } from './food-thumb';

/** One chosen food with its amount, in grams or in a household measure (014/FR-047). */
export function BasketRow({
  item, onChange, onRemove, onDone,
}: {
  item: BasketItem;
  onChange: (change: Partial<BasketItem>) => void;
  onRemove: () => void;
  onDone: () => void;
}) {
  const { food } = item;
  const units = unitsOf(food, item.measures);
  const step = item.unit === 'g' ? 10 : 0.5;
  const move = (by: number) => onChange({
    quantity: String(Math.max(step, Number((Number(item.quantity) + by).toFixed(2)))),
  });
  const grams = gramsOf(item);
  return (
    <li className="space-y-2 rounded-lg border border-border bg-surface p-3" data-testid={`nutrition-item-${keyOf(food)}`}>
      <div className="flex items-start gap-3">
        <FoodThumb category={food.category} className="size-8" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">{food.name}</p>
          <p className="text-xs text-muted">
            {`${item.unit === 'g' ? '' : `${formatNumber(grams, 0)} g · `}${
              formatNumber(nutrientIn(food, 'calories', grams), 0)} kcal · P ${
              formatNumber(nutrientIn(food, 'protein', grams))} g`}
          </p>
        </div>
        <Button variant="ghost" size="icon" aria-label={`Tirar ${food.name}`} onClick={onRemove}><Trash2 /></Button>
      </div>
      <div className="flex items-center gap-2">
        <Button variant="outline" size="icon" className="shrink-0" aria-label={`Menos ${food.name}`} onClick={() => move(-step)}><Minus /></Button>
        <Input
          type="number"
          inputMode="decimal"
          min="0"
          step="any"
          className="w-20 shrink-0 text-center font-mono tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
          aria-label={`Quantidade de ${food.name}`}
          aria-invalid={grams > 0 ? undefined : true}
          data-testid="nutrition-quantity"
          data-quantity={item.key}
          value={item.quantity}
          onChange={(event) => onChange({ quantity: event.target.value })}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.metaKey && !event.ctrlKey) {
              event.preventDefault();
              onDone();
            }
          }}
        />
        <Button variant="outline" size="icon" className="shrink-0" aria-label={`Mais ${food.name}`} onClick={() => move(step)}><Plus /></Button>
        <Choice
          className="min-w-0"
          aria-label={`Unidade de ${food.name}`}
          data-testid="nutrition-unit"
          value={item.unit}
          onChange={(event) => {
            const unit = event.target.value;
            onChange({ unit, quantity: unit === 'g' ? String(Math.round(grams) || 100) : '1' });
          }}
        >
          {units.filter(({ other }) => !other).map(({ id, label }) => (
            <option key={id} value={id}>{label}</option>
          ))}
          <optgroup label="Outras">
            {units.filter(({ other }) => other).map(({ id, label }) => (
              <option key={id} value={id}>{label}</option>
            ))}
          </optgroup>
        </Choice>
      </div>
    </li>
  );
}

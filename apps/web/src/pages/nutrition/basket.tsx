import { Minus, Plus, Trash2 } from 'lucide-react';
import { Button, Input } from '@x-nurse/ui';
import { Choice } from '../../choice';
import { formatNumber } from '../../format';
import {
  gramsOf, keyOf, nutrientIn, unitsOf, type BasketItem,
} from './amounts';
import { FoodThumb } from './food-thumb';
import { AvoidedFlag } from './picker';
import { say } from '../../say';

/** One chosen food with its amount, in grams or in a household measure (014/FR-047). */
export function BasketRow({
  item, avoided = false, onChange, onRemove, onDone,
}: {
  item: BasketItem;
  /** The member marked this food to avoid (014/FR-046). */
  avoided?: boolean;
  onChange: (change: Partial<BasketItem>) => void;
  onRemove: () => void;
  onDone: () => void;
}) {
  const { food } = item;
  const units = unitsOf(food, item.measures);
  const step = item.unit === 'g' ? 10 : 0.5;
  const move = (by: number) => onChange({
    estimated: false,
    quantity: String(Math.max(step, Number((Number(item.quantity) + by).toFixed(2)))),
  });
  const grams = gramsOf(item);
  return (
    <li className="space-y-2 rounded-lg border border-border bg-surface p-3" data-testid={`nutrition-item-${keyOf(food)}`}>
      <div className="flex items-start gap-3">
        <FoodThumb name={food.name} category={food.category} className="size-8" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">{food.name}</p>
          <p className="text-xs text-muted">
            {`${item.unit === 'g' ? '' : `${formatNumber(grams, 0)}${say(' g · ')}`}${
              formatNumber(nutrientIn(food, 'calories', grams), 0)}${say(' kcal · P ')}${
              formatNumber(nutrientIn(food, 'protein', grams))}${say(' g · C ')}${
              formatNumber(nutrientIn(food, 'carbohydrate', grams))}${say(' g · G ')}${
              formatNumber(nutrientIn(food, 'fat', grams))} g`}
          </p>
          {item.estimated ? <p className="text-xs font-medium" data-testid="nutrition-estimate">{say('Estimativa pela foto. Confira os gramas.')}</p> : null}
          {item.doubtful ? <p className="text-xs font-medium" data-testid="nutrition-doubtful">{say('Confira se este é o alimento certo.')}</p> : null}
          {grams > 0 ? null : <p className="text-xs font-medium text-danger">{`${say('Informe a quantidade de ')}${food.name}.`}</p>}
        </div>
        {avoided ? <AvoidedFlag /> : null}
        <Button variant="ghost" size="icon" aria-label={`${say('Tirar ')}${food.name}`} onClick={onRemove}><Trash2 /></Button>
      </div>
      <div className="flex items-center gap-2">
        <Button variant="outline" size="icon" className="shrink-0" aria-label={`${say('Menos ')}${food.name}`} onClick={() => move(-step)}><Minus /></Button>
        <Input
          type="number"
          inputMode="decimal"
          min="0"
          step="any"
          className="w-20 shrink-0 text-center tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
          aria-label={`${say('Quantidade de ')}${food.name}`}
          aria-invalid={grams > 0 ? undefined : true}
          data-testid="nutrition-quantity"
          data-quantity={item.key}
          value={item.quantity}
          onChange={(event) => onChange({ estimated: false, quantity: event.target.value })}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.metaKey && !event.ctrlKey) {
              event.preventDefault();
              onDone();
            }
          }}
        />
        <Button variant="outline" size="icon" className="shrink-0" aria-label={`${say('Mais ')}${food.name}`} onClick={() => move(step)}><Plus /></Button>
        <Choice
          className="min-w-0"
          aria-label={`${say('Unidade de ')}${food.name}`}
          data-testid="nutrition-unit"
          value={item.unit}
          onChange={(event) => {
            const unit = event.target.value;
            onChange({ estimated: false, unit, quantity: unit === 'g' ? String(Math.round(grams) || 100) : '1' });
          }}
        >
          {units.filter(({ other }) => !other).map(({ id, label }) => (
            <option key={id} value={id}>{label}</option>
          ))}
          <optgroup label={say('Outras')}>
            {units.filter(({ other }) => other).map(({ id, label }) => (
              <option key={id} value={id}>{label}</option>
            ))}
          </optgroup>
        </Choice>
      </div>
    </li>
  );
}

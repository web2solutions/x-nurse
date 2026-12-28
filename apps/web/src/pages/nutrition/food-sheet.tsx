import { useState } from 'react';
import {
  Ban, Pencil, Star, Trash2,
} from 'lucide-react';
import type { FoodMeasure, ShelfFood } from '@x-nurse/contracts';
import {
  Button, Field, Input,
} from '@x-nurse/ui';
import { Choice } from '../../choice';
import { formatNumber, formatNutrient } from '../../format';
import { nutrientSheet } from '../../nutrients';
import {
  keyOf, macros, nutrientIn, unitsOf,
} from './amounts';
import {
  foodsCopy, labelDay, macroNames, measureCite, measureSourceLink,
} from './copy';
import { FoodThumb } from './food-thumb';
import { markFavorite } from './saved-meals';
import { dropMeasure, keepMeasure, markAvoided } from './shelf-writes';
import type { Run, Saved } from './use-nutrition';
import { say } from '../../say';

function MeasureForm({ food, run, busy }: { food: ShelfFood; run: Run; busy: boolean }) {
  const [label, setLabel] = useState('');
  const [grams, setGrams] = useState('');
  const [failure, setFailure] = useState<string | null>(null);
  return (
    <form
      className="grid grid-cols-[1fr_6rem_auto] items-end gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        run((token) => (
          keepMeasure(token, food, label.trim(), Number(grams))
        )).then((reason) => {
          setFailure(reason);
          if (reason === null) {
            setLabel('');
            setGrams('');
          }
        }).catch(() => undefined);
      }}
    >
      <Field label={say('Minha medida')}>
        {(id) => (
          <Input id={id} required maxLength={40} placeholder={say('pote pequeno')} value={label} onChange={(event) => setLabel(event.target.value)} />
        )}
      </Field>
      <Field label={say('Gramas')}>
        {(id) => (
          <Input id={id} type="number" inputMode="decimal" min="0.1" step="any" required value={grams} onChange={(event) => setGrams(event.target.value)} />
        )}
      </Field>
      <Button type="submit" variant="secondary" data-testid="measure-add" disabled={busy || label.trim() === ''}>{say('Salvar')}</Button>
      {failure === null ? null : <p role="alert" className="col-span-full text-sm text-danger">{failure}</p>}
    </form>
  );
}

function Measures({
  food, measures, run, busy, onFailure,
}: {
  food: ShelfFood;
  measures: readonly FoodMeasure[];
  run: Run;
  busy: boolean;
  onFailure: (reason: string | null) => void;
}) {
  const published = [...new Set(measures.flatMap(({ source }) => (
    source === null ? [] : [source.name]
  )))];
  return (
    <section aria-label={say('Medidas caseiras')} className="space-y-3">
      <h3 className="font-semibold">{say('Medidas caseiras')}</h3>
      {measures.length === 0 ? <p className="text-sm text-muted">{say('Pese uma vez, salve a medida e registre sem balança.')}</p> : (
        <ul className="divide-y divide-border rounded-lg border border-border">
          {measures.map((measure) => (
            <li key={measure.id ?? measure.label} className="flex min-h-11 items-center gap-3 px-3 py-1 text-sm">
              <span className="flex-1">{measure.label}</span>
              <span className="text-xs text-muted">{measure.source === null ? say('sua medida') : measureCite(measure.source)}</span>
              <span className="w-16 text-right tabular-nums">{`${formatNumber(measure.grams, measure.grams % 1 === 0 ? 0 : 1)} g`}</span>
              {measure.id === null ? null : (
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`${say('Excluir ')}${measure.label}`}
                  disabled={busy}
                  onClick={() => {
                    run((token) => dropMeasure(token, food, measure))
                      .then(onFailure).catch(() => undefined);
                  }}
                >
                  <Trash2 />
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {published.length > 0 ? (
        <p className="text-xs text-muted" data-testid="measure-source">
          {say('Fonte: ')}
          {published.map((name, index) => (
            <span key={name}>
              {index > 0 ? '; ' : null}
              <a className="underline" href={measureSourceLink(name)} target="_blank" rel="noreferrer">{name}</a>
            </span>
          ))}
        </p>
      ) : null}
      <MeasureForm food={food} run={run} busy={busy} />
    </section>
  );
}

/** The full sheet of one food, in any of its amounts (014/FR-046, FR-047). */
export function FoodSheet({
  food, measures, favorite, avoided, run, busy, onEdit,
}: {
  food: ShelfFood;
  measures: readonly FoodMeasure[];
  favorite: boolean;
  avoided: boolean;
  run: Run;
  busy: boolean;
  onEdit: () => void;
}) {
  const [unit, setUnit] = useState('100');
  const [failure, setFailure] = useState<string | null>(null);
  const units = unitsOf(food, measures).filter(({ id, other }) => id !== 'g' && !other);
  const grams = units.find(({ id }) => id === unit)?.grams ?? 100;
  const mark = (action: (token: string) => Promise<Saved>) => {
    run(action).then(setFailure).catch(() => undefined);
  };
  return (
    <div className="space-y-6" data-testid={`food-sheet-${keyOf(food)}`}>
      <div className="flex flex-wrap items-center gap-3">
        <FoodThumb name={food.name} category={food.category} className="size-16" />
        <p className="min-w-0 flex-1 text-sm text-muted">{food.category ?? food.brand ?? say('Meu alimento')}</p>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" aria-pressed={favorite} disabled={busy} onClick={() => mark((token) => markFavorite(token, food, !favorite))}>
            <Star className={favorite ? 'fill-primary-text text-primary' : ''} />
            {say('Favorito')}
          </Button>
          <Button variant={avoided ? 'secondary' : 'outline'} size="sm" aria-pressed={avoided} disabled={busy} data-testid="food-avoid" onClick={() => mark((token) => markAvoided(token, food, !avoided))}>
            <Ban />
            {say('Evitar')}
          </Button>
          {food.ownFoodId === null ? null : (
            <Button variant="outline" size="sm" onClick={onEdit}>
              <Pencil />
              {say('Editar')}
            </Button>
          )}
        </div>
      </div>
      {food.label === null ? null : (
        <p className="text-sm text-muted" data-testid="food-sheet-label">
          {`${labelDay(food.label.savedAt)}${food.label.barcode === null ? '' : `${say(' · Código de barras ')}${food.label.barcode}`}`}
        </p>
      )}
      {failure === null ? null : <p role="alert" className="text-sm text-danger">{failure}</p>}
      <section aria-label={say('Valores')} className="space-y-4">
        <Field label={say('Valores para')}>
          {(id) => (
            <Choice id={id} className="max-w-xs" data-testid="food-sheet-unit" value={unit} onChange={(event) => setUnit(event.target.value)}>
              <option value="100">{say('100 g')}</option>
              {units.map((one) => <option key={one.id} value={one.id}>{one.label}</option>)}
            </Choice>
          )}
        </Field>
        <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <div className="rounded-lg border border-border bg-surface p-3">
            <dt className="text-xs text-muted">{say('Energia')}</dt>
            <dd className="text-xl font-semibold tabular-nums" data-testid="food-sheet-calories">{`${formatNumber(nutrientIn(food, 'calories', grams), 0)} kcal`}</dd>
          </div>
          {macros.map((macro) => (
            <div key={macro} className="rounded-lg border border-border bg-surface p-3">
              <dt className="text-xs text-muted">{macroNames[macro]}</dt>
              <dd className="text-xl font-semibold tabular-nums">
                {typeof food.per100[macro] === 'number' ? `${formatNumber(nutrientIn(food, macro, grams))} g` : foodsCopy.noData}
              </dd>
            </div>
          ))}
        </dl>
        <div className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
          {nutrientSheet(food.per100, food.ownFoodId === null).map(({ title, lines }) => (
            <section key={title} aria-label={title}>
              <h3 className="text-sm font-semibold">{title}</h3>
              <ul className="mt-1 text-sm">
                {lines.map((line) => (
                  <li key={line.key} data-testid={`food-sheet-${line.key}`} className="flex justify-between gap-3 border-b border-border/60 py-1">
                    <span>{line.label}</span>
                    {' '}
                    {line.per100 === null
                      ? <span className="text-muted">{foodsCopy.noData}</span>
                      : <span className="tabular-nums">{`${formatNutrient((line.per100 * grams) / 100)} ${line.unit}`}</span>}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </section>
      <Measures food={food} measures={measures} run={run} busy={busy} onFailure={setFailure} />
      <p className="text-xs text-muted">{foodsCopy.allergens}</p>
    </div>
  );
}

import { useState, type FormEvent } from 'react';
import type { OwnFoodInput, ShelfFood } from '@x-nurse/contracts';
import { Button, Field, Input } from '@x-nurse/ui';
import { api } from '../../api';
import { formatNumber } from '../../format';
import type { Run } from './use-nutrition';

type ValueKey = keyof OwnFoodInput['values'];

const fields: { key: ValueKey; label: string; required: boolean }[] = [
  { key: 'calories', label: 'Calorias (kcal)', required: true },
  { key: 'protein', label: 'Proteína (g)', required: true },
  { key: 'carbohydrate', label: 'Carboidrato (g)', required: true },
  { key: 'fat', label: 'Gordura (g)', required: true },
  { key: 'fiber', label: 'Fibra (g), opcional', required: false },
  { key: 'sodium', label: 'Sódio (mg), opcional', required: false },
  { key: 'calcium', label: 'Cálcio (mg), opcional', required: false },
];

const number = (text: string | undefined): number | null => (
  text === undefined || text.trim() === '' ? null : Number(text)
);

/** A private food copied from a label (014/FR-012). An existing one is shown per 100 g. */
export function OwnFoodForm({
  food, run, busy, onDone,
}: {
  food: ShelfFood | null;
  run: Run;
  busy: boolean;
  onDone: (saved: ShelfFood | null) => void;
}) {
  const [name, setName] = useState(food?.name ?? '');
  const [brand, setBrand] = useState(food?.brand ?? '');
  const [portion, setPortion] = useState(food === null ? '' : '100');
  const [values, setValues] = useState<Partial<Record<ValueKey, string>>>(() => (
    Object.fromEntries(fields.flatMap(({ key }) => {
      const value = food?.per100[key];
      return value === null || value === undefined ? [] : [[key, String(value)]];
    }))
  ));
  const [failure, setFailure] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const get = (key: ValueKey) => number(values[key]) ?? 0;
  const calories = number(values.calories);
  const fromMacros = 4 * get('protein') + 4 * get('carbohydrate') + 9 * get('fat');
  const differs = calories !== null && calories > 0 && fromMacros > 0
    && Math.abs(fromMacros - calories) / calories > 0.25;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    let saved: ShelfFood | null = null;
    run(async (token) => {
      saved = await api.saveOwnFood(token, {
        name: name.trim(),
        brand: brand.trim() === '' ? null : brand.trim(),
        portionGrams: Number(portion),
        values: {
          calories: get('calories'),
          protein: get('protein'),
          carbohydrate: get('carbohydrate'),
          fat: get('fat'),
          fiber: number(values.fiber),
          sodium: number(values.sodium),
          calcium: number(values.calcium),
        },
      }, food?.ownFoodId ?? undefined);
      return `${name.trim()} salvo em Meus alimentos`;
    }).then((reason) => {
      setFailure(reason);
      if (reason === null) {
        onDone(saved);
      }
    }).catch(() => undefined);
  };
  const remove = () => {
    if (!leaving) {
      setLeaving(true);
      return;
    }
    run((token) => api.deleteOwnFood(token, food!.ownFoodId!).then(() => `${food!.name} excluído`))
      .then((reason) => {
        setFailure(reason);
        if (reason === null) {
          onDone(null);
        }
      }).catch(() => undefined);
  };
  return (
    <form className="max-w-xl space-y-4" onSubmit={submit} data-testid="nutrition-own-food-form">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Nome">
          {(id) => (
            <Input
              id={id}
              data-autofocus
              required
              maxLength={120}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          )}
        </Field>
        <Field label="Marca, opcional">
          {(id) => (
            <Input
              id={id}
              maxLength={80}
              value={brand}
              onChange={(event) => setBrand(event.target.value)}
            />
          )}
        </Field>
      </div>
      <Field label="Porção do rótulo (g)" hint="Os valores abaixo são desta porção.">
        {(id) => (
          <Input id={id} className="max-w-40" type="number" inputMode="decimal" min="0.1" step="any" required value={portion} onChange={(event) => setPortion(event.target.value)} />
        )}
      </Field>
      <div className="grid grid-cols-2 gap-3">
        {fields.map(({ key, label, required }) => (
          <Field key={key} label={label}>
            {(id) => (
              <Input
                id={id}
                type="number"
                inputMode="decimal"
                min="0"
                step="any"
                required={required}
                value={values[key] ?? ''}
                onChange={(event) => setValues({ ...values, [key]: event.target.value })}
              />
            )}
          </Field>
        ))}
      </div>
      {differs ? (
        <p role="status" className="text-sm text-muted">
          {`Proteína, carboidrato e gordura somam ${formatNumber(fromMacros, 0)} kcal. Confira se os valores são da mesma porção.`}
        </p>
      ) : null}
      {failure === null ? null : <p role="alert" className="text-sm text-danger">{failure}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={busy} data-testid="nutrition-own-food-save">Salvar alimento</Button>
        <Button variant="ghost" onClick={() => onDone(null)}>Voltar</Button>
        {food === null ? null : (
          <Button variant="destructive" className="ml-auto" disabled={busy} onClick={remove}>
            {leaving ? 'Confirmar exclusão' : 'Excluir'}
          </Button>
        )}
      </div>
      {leaving ? <p className="text-sm text-muted">O que você já registrou com ele continua no diário.</p> : null}
    </form>
  );
}

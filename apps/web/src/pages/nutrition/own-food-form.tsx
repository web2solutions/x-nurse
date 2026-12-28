import { useState, type FormEvent } from 'react';
import { ScanBarcode } from 'lucide-react';
import { ApiFailure, type OwnFoodInput, type ShelfFood } from '@x-nurse/contracts';
import { Button, Field, Input } from '@x-nurse/ui';
import { api } from '../../api';
import { formatNumber } from '../../format';
import { barcodeOf } from './barcode';
import { CodeCamera } from './code-camera';
import { barcodeCopy, labelDay } from './copy';
import { useFoodShelf, type Run } from './use-nutrition';
import { say, spokenTree } from '../../say';

type ValueKey = keyof OwnFoodInput['values'];

const fields: { key: ValueKey; label: string; required: boolean }[] = spokenTree([
  { key: 'calories', label: 'Calorias (kcal)', required: true },
  { key: 'protein', label: 'Proteína (g)', required: true },
  { key: 'carbohydrate', label: 'Carboidrato (g)', required: true },
  { key: 'fat', label: 'Gordura (g)', required: true },
  { key: 'fiber', label: 'Fibra (g), opcional', required: false },
  { key: 'sodium', label: 'Sódio (mg), opcional', required: false },
  { key: 'calcium', label: 'Cálcio (mg), opcional', required: false },
]);

const number = (text: string | undefined): number | null => (
  text === undefined || text.trim() === '' ? null : Number(text)
);

/** A private food copied from a label (014/FR-012), with its barcode (021/FR-001). */
export function OwnFoodForm({
  food, code = '', run, busy, onDone,
}: {
  food: ShelfFood | null;
  /** The code of a new food, when a reading led here. */
  code?: string | undefined;
  run: Run;
  busy: boolean;
  onDone: (saved: ShelfFood | null) => void;
}) {
  const [name, setName] = useState(food?.name ?? '');
  const [brand, setBrand] = useState(food?.brand ?? '');
  const [portion, setPortion] = useState(food === null ? '' : String(food.serving?.grams ?? 100));
  const [barcode, setBarcode] = useState(food === null ? code : food.label?.barcode ?? '');
  const [scanning, setScanning] = useState(false);
  const [taken, setTaken] = useState(false);
  const shelf = useFoodShelf();
  const holder = shelf.data?.ownFoods.find(({ ownFoodId, label }) => (
    label !== null && label.barcode === barcodeOf(barcode) && label.barcode !== null
      && ownFoodId !== food?.ownFoodId
  ));
  const [values, setValues] = useState<Partial<Record<ValueKey, string>>>(() => (
    Object.fromEntries(fields.flatMap(({ key }) => {
      const value = food?.per100[key];
      // Stored per 100 g, shown for the portion of the label.
      return value === null || value === undefined
        ? [] : [[key, String(Number(((value * (food?.serving?.grams ?? 100)) / 100).toFixed(3)))]];
    }))
  ));
  const [failure, setFailure] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const get = (key: ValueKey) => number(values[key]) ?? 0;
  const calories = number(values.calories);
  const fromMacros = 4 * get('protein') + 4 * get('carbohydrate') + 9 * get('fat');
  const differs = calories !== null && calories > 0 && fromMacros > 0
    && Math.abs(fromMacros - calories) / calories > 0.25;

  const changeCode = (next: string) => {
    setBarcode(next);
    setTaken(false);
    setFailure(null);
  };
  const save = (moveBarcode: boolean) => {
    let saved: ShelfFood | null = null;
    let conflict = false;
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
        barcode: barcode.trim() === '' ? null : barcode.trim(),
        moveBarcode,
      }, food?.ownFoodId ?? undefined).catch((error: unknown) => {
        conflict = error instanceof ApiFailure && error.status === 409;
        throw error;
      });
      return `${name.trim()}${say(' salvo em Meus alimentos')}`;
    }).then((reason) => {
      setTaken(conflict);
      setFailure(conflict ? null : reason);
      if (reason === null) {
        onDone(saved);
      }
    }).catch(() => undefined);
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    save(false);
  };
  const remove = () => {
    if (!leaving) {
      setLeaving(true);
      return;
    }
    run((token) => api.deleteOwnFood(token, food!.ownFoodId!).then(() => `${food!.name}${say(' excluído')}`))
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
        <Field label={say('Nome')}>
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
        <Field label={say('Marca, opcional')}>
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
      <Field label={say('Porção do rótulo (g)')} hint={say('Os valores abaixo são desta porção.')}>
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
      <div className="space-y-3">
        <div className="flex items-end gap-2">
          <div className="flex-1">
            <Field label={say('Código de barras, opcional')} hint={barcodeCopy.digits}>
              {(id) => (
                <Input id={id} inputMode="numeric" autoComplete="off" maxLength={20} data-testid="own-food-barcode" value={barcode} onChange={(event) => changeCode(event.target.value)} />
              )}
            </Field>
          </div>
          <Button variant="outline" aria-pressed={scanning} data-testid="own-food-scan" onClick={() => setScanning(!scanning)}>
            <ScanBarcode />
            {scanning ? say('Fechar câmera') : say('Ler código')}
          </Button>
        </div>
        {scanning ? (
          <CodeCamera
            onCode={(read) => {
              changeCode(read);
              setScanning(false);
            }}
          />
        ) : null}
      </div>
      {food?.label ? <p className="text-xs text-muted">{labelDay(food.label.savedAt)}</p> : null}
      {taken ? (
        <div role="alert" data-testid="barcode-taken" className="space-y-3 rounded-lg border border-border bg-elevated p-3 text-sm">
          <p>{`${say('Este código já está em ')}${holder?.name ?? say('outro alimento seu')}${say('. Passar para ')}${name.trim()}?`}</p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" data-testid="barcode-move" disabled={busy} onClick={() => save(true)}>{say('Passar e salvar')}</Button>
            <Button size="sm" variant="outline" onClick={() => changeCode(food?.label?.barcode ?? '')}>{say('Deixar onde está')}</Button>
          </div>
        </div>
      ) : null}
      {differs ? (
        <p role="status" className="text-sm text-muted">
          {`${say('Proteína, carboidrato e gordura somam ')}${formatNumber(fromMacros, 0)}${say(' kcal. Confira se os valores são da mesma porção.')}`}
        </p>
      ) : null}
      {failure === null ? null : <p role="alert" className="text-sm text-danger">{failure}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={busy} data-testid="nutrition-own-food-save">{say('Salvar alimento')}</Button>
        <Button variant="ghost" onClick={() => onDone(null)}>{say('Voltar')}</Button>
        {food === null ? null : (
          <Button variant="destructive" className="ml-auto" disabled={busy} onClick={remove}>
            {leaving ? say('Confirmar exclusão') : say('Excluir')}
          </Button>
        )}
      </div>
      {leaving ? <p className="text-sm text-muted">{say('O que você já registrou com ele continua no diário.')}</p> : null}
    </form>
  );
}

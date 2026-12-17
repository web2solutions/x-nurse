import { useState } from 'react';
import {
  BookmarkPlus, ChevronDown, Plus, RotateCcw, Trash2,
} from 'lucide-react';
import {
  mealSlots, type DiaryEntryView, type MealSlot, type NutritionDayView,
} from '@x-nurse/contracts';
import {
  Button, Card, Dialog, Field, Input, Select, cn,
} from '@x-nurse/ui';
import { api } from '../../api';
import { formatNumber, formatNutrient } from '../../format';
import { relevantNutrients } from '../../nutrients';
import { dayReference } from './amounts';
import { mealNames, noMeal } from './copy';
import { FoodThumb } from './food-thumb';
import type { Run } from './use-nutrition';

type Act = { run: Run; busy: boolean; onFailure: (text: string | null) => void };

const sum = (entries: readonly DiaryEntryView[], key: string) => (
  entries.reduce((total, entry) => total + (entry.nutrients[key] ?? 0), 0)
);

function EntryEditor({ entry, act, onDone }: {
  entry: DiaryEntryView; act: Act; onDone: () => void;
}) {
  const [grams, setGrams] = useState(String(entry.grams));
  const [slot, setSlot] = useState<MealSlot | ''>(entry.mealSlot ?? '');
  const [eatenAt, setEatenAt] = useState(entry.eatenAt ?? '');
  const lines = relevantNutrients(entry.nutrients);
  const save = () => {
    act.run((token) => api.editDiaryEntry(token, entry.id, {
      grams: Number(grams),
      mealSlot: slot === '' ? null : slot,
      eatenAt: eatenAt === '' ? null : eatenAt,
    }).then(() => undefined)).then((reason) => {
      act.onFailure(reason);
      if (reason === null) {
        onDone();
      }
    }).catch(() => undefined);
  };
  return (
    <div className="space-y-4 border-t border-border bg-surface px-4 py-4">
      <form
        className="grid grid-cols-2 items-end gap-3 sm:grid-cols-[7rem_1fr_8rem_auto]"
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        <Field label="Gramas">
          {(id) => (
            <Input id={id} type="number" inputMode="decimal" min="0.001" step="any" required data-testid={`diary-grams-${entry.id}`} value={grams} onChange={(event) => setGrams(event.target.value)} />
          )}
        </Field>
        <Field label="Refeição">
          {(id) => (
            <Select id={id} data-testid={`diary-slot-${entry.id}`} value={slot} onChange={(event) => setSlot(event.target.value as MealSlot | '')}>
              {entry.mealSlot === null ? <option value="">{noMeal}</option> : null}
              {mealSlots.map((one) => <option key={one} value={one}>{mealNames[one]}</option>)}
            </Select>
          )}
        </Field>
        <Field label="Horário">
          {(id) => <Input id={id} type="time" value={eatenAt} onChange={(event) => setEatenAt(event.target.value)} />}
        </Field>
        <Button type="submit" data-testid={`diary-save-${entry.id}`} disabled={act.busy}>Salvar</Button>
      </form>
      <div data-testid={`diary-detail-${entry.id}`}>
        <h4 className="text-xs font-medium text-muted">Vitaminas, minerais e aminoácidos</h4>
        {lines.length === 0 ? <p className="mt-1 text-sm text-muted">O catálogo não tem esses valores para este alimento.</p> : (
          <ul className="mt-2 grid grid-cols-1 gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
            {lines.map((line) => (
              <li key={line.key} className="flex justify-between gap-3 border-b border-border/60 py-1">
                <span>{line.label}</span>
                {' '}
                <span className="font-mono tabular-nums text-muted">{`${formatNutrient(line.value)} ${line.unit}`}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function EntryRow({ entry, act, onDelete }: {
  entry: DiaryEntryView; act: Act; onDelete: () => void;
}) {
  const [open, setOpen] = useState(false);
  const name = entry.foodName ?? 'Alimento';
  return (
    <li data-testid={`diary-entry-${entry.id}`}>
      <div className="flex items-center gap-1 pr-2 transition-colors hover:bg-elevated">
        <button
          type="button"
          aria-expanded={open}
          data-testid={`diary-open-${entry.id}`}
          onClick={() => setOpen(!open)}
          className="flex min-w-0 flex-1 items-center gap-3 px-4 py-2.5 text-left"
        >
          <FoodThumb category={entry.category} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium">{name}</span>
            {' '}
            <span className="block text-xs text-muted">
              {`${formatNumber(entry.grams, entry.grams % 1 === 0 ? 0 : 1)} g${
                entry.eatenAt === null ? '' : ` · ${entry.eatenAt}`}`}
              <span className="hidden sm:inline">
                {` · P ${formatNumber(entry.nutrients.protein ?? 0)} · C ${
                  formatNumber(entry.nutrients.carbohydrate ?? 0)} · G ${
                  formatNumber(entry.nutrients.fat ?? 0)}`}
              </span>
            </span>
          </span>
          {' '}
          <span className="font-mono text-sm tabular-nums">{`${formatNumber(entry.nutrients.calories ?? 0, 0)} kcal`}</span>
          <ChevronDown className={cn('size-4 text-muted transition-transform motion-reduce:transition-none', open && 'rotate-180')} aria-hidden />
        </button>
        <Button variant="ghost" size="icon" aria-label={`Excluir ${name}`} data-testid={`diary-delete-${entry.id}`} onClick={onDelete}><Trash2 /></Button>
      </div>
      {open ? <EntryEditor entry={entry} act={act} onDone={() => setOpen(false)} /> : null}
    </li>
  );
}

function SaveMeal({
  name: suggested, entries, act, onClose,
}: {
  name: string; entries: readonly DiaryEntryView[]; act: Act; onClose: () => void;
}) {
  const [name, setName] = useState(suggested);
  const [failure, setFailure] = useState<string | null>(null);
  // A food that left the catalog has no id to save again.
  const items = entries.filter((entry) => entry.foodId !== null || entry.ownFoodId !== null);
  return (
    <Dialog open onClose={onClose} title="Salvar refeição" description="Ela fica pronta para usar em qualquer dia, com as mesmas porções.">
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          act.run((token) => api.saveMeal(token, {
            name: name.trim(),
            yieldPortions: null,
            items: items.slice(0, 30).map(({ foodId, ownFoodId, grams }) => (
              { foodId, ownFoodId, grams }
            )),
          }).then(() => `${name.trim()} salva em Refeições`)).then((reason) => {
            setFailure(reason);
            if (reason === null) {
              onClose();
            }
          }).catch(() => undefined);
        }}
      >
        <Field label="Nome da refeição">
          {(id) => (
            <Input
              id={id}
              data-autofocus
              required
              maxLength={80}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          )}
        </Field>
        <p className="text-sm text-muted">{items.map((entry) => entry.foodName).join(', ')}</p>
        {failure === null ? null : <p role="alert" className="text-sm text-danger">{failure}</p>}
        <Button type="submit" disabled={act.busy || items.length === 0 || name.trim() === ''}>Salvar</Button>
      </form>
    </Dialog>
  );
}

function Meal({
  slot, day, act, onAdd, onCopy, onDelete,
}: {
  slot: MealSlot | null;
  day: NutritionDayView;
  act: Act;
  onAdd: (slot: MealSlot) => void;
  onCopy: (from: string, slot: MealSlot) => void;
  onDelete: (entry: DiaryEntryView) => void;
}) {
  const [saving, setSaving] = useState(false);
  const entries = day.entries.filter((entry) => entry.mealSlot === slot);
  const name = slot === null ? noMeal : mealNames[slot];
  const previous = slot === null ? undefined : day.previous[slot];
  const calories = sum(entries, 'calories');
  const share = day.target ? Math.round((calories / day.target.calories) * 100) : null;
  return (
    <Card data-testid={`meal-${slot ?? 'none'}`} className="overflow-hidden">
      <section aria-label={name}>
        <div className="flex items-center gap-3 px-4 py-3">
          <div className="flex min-w-0 flex-1 flex-col sm:flex-row sm:items-baseline sm:gap-3">
            <h3 className="font-semibold">{name}</h3>
          {entries.length === 0 ? null : (
            <p className="text-sm text-muted">
              <span className="font-mono tabular-nums text-foreground">{`${formatNumber(calories, 0)} kcal`}</span>
              {share === null ? null : ` · ${share}% da meta`}
            </p>
          )}
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {entries.length === 0 && previous !== undefined && slot !== null ? (
              <Button variant="ghost" size="sm" disabled={act.busy} data-testid={`meal-repeat-${slot}`} onClick={() => onCopy(previous, slot)}>
                <RotateCcw />
                {`Repetir de ${dayReference(previous, day.localDay)}`}
              </Button>
            ) : null}
            {entries.length > 0 ? (
              <Button variant="ghost" size="icon" aria-label={`Salvar ${name} para usar de novo`} data-testid={`meal-save-${slot ?? 'none'}`} onClick={() => setSaving(true)}><BookmarkPlus /></Button>
            ) : null}
            {slot === null ? null : (
              <Button variant="ghost" size="icon" aria-label={`Adicionar em ${name}`} data-testid={`meal-add-${slot}`} onClick={() => onAdd(slot)}><Plus /></Button>
            )}
          </div>
        </div>
        {entries.length === 0 ? null : (
          <ul className="divide-y divide-border border-t border-border">
            {entries.map((entry) => (
              <EntryRow key={entry.id} entry={entry} act={act} onDelete={() => onDelete(entry)} />
            ))}
          </ul>
        )}
      </section>
      {saving ? <SaveMeal name={slot === null ? '' : name} entries={entries} act={act} onClose={() => setSaving(false)} /> : null}
    </Card>
  );
}

/** The six meals of the open day, and the entries that have none (014/FR-001). */
export function Meals(props: Omit<Parameters<typeof Meal>[0], 'slot'>) {
  const { day } = props;
  const loose = day.entries.some((entry) => entry.mealSlot === null);
  return (
    <section aria-label="Refeições" className="space-y-3">
      <h2 className="text-lg font-semibold">Refeições</h2>
      {mealSlots.map((slot) => <Meal key={slot} slot={slot} {...props} />)}
      {loose ? <Meal slot={null} {...props} /> : null}
    </section>
  );
}

import { useState } from 'react';
import {
  BookmarkPlus, CalendarCheck, Check, ChevronDown, Plus, RefreshCw, RotateCcw, Trash2,
} from 'lucide-react';
import {
  mealSlots, type DiaryEntryView, type MealSlot, type NutritionDayView,
} from '@x-nurse/contracts';
import {
  Button, Card, Dialog, Field, Input, cn,
} from '@x-nurse/ui';
import { DishPlate } from '@x-nurse/ui/dish';
import { TimeField } from '../../fields';
import { Choice } from '../../choice';
import { api } from '../../api';
import { formatNumber, formatNutrient } from '../../format';
import { relevantNutrients } from '../../nutrients';
import { dayReference } from './amounts';
import { say } from '../../say';
import { mealNames, noMeal } from './copy';
import { plateOf } from './dish-data';
import { FoodThumb } from './food-thumb';
import type { PlanMeal } from './plan-data';
import { OutcomeIcon } from './plan-week';
import { keepMeal } from './saved-meals';
import type { Run } from './use-nutrition';

type PlanActs = {
  onEat: (slot: MealSlot) => void;
  onReplace: (slot: MealSlot) => void;
  onReopen: (slot: MealSlot) => void;
};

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
    }).then(() => ({
      text: `${entry.foodName ?? say('Alimento')} alterado`,
      undo: async (bearer) => {
        await api.editDiaryEntry(bearer, entry.id, {
          grams: entry.grams, mealSlot: entry.mealSlot, eatenAt: entry.eatenAt,
        });
      },
    }))).then((reason) => {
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
        <Field label={say('Gramas')}>
          {(id) => (
            <Input id={id} type="number" inputMode="decimal" min="0.001" step="any" required data-testid={`diary-grams-${entry.id}`} value={grams} onChange={(event) => setGrams(event.target.value)} />
          )}
        </Field>
        <Field label={say('Refeição')}>
          {(id) => (
            <Choice id={id} data-testid={`diary-slot-${entry.id}`} value={slot} onChange={(event) => setSlot(event.target.value as MealSlot | '')}>
              {entry.mealSlot === null ? <option value="">{say(noMeal)}</option> : null}
              {mealSlots.map((one) => <option key={one} value={one}>{mealNames[one]}</option>)}
            </Choice>
          )}
        </Field>
        <Field label={say('Horário')}>
          {(id) => (
            <TimeField
              id={id}
              value={eatenAt}
              onChange={(event) => setEatenAt(event.target.value)}
            />
          )}
        </Field>
        <Button type="submit" data-testid={`diary-save-${entry.id}`} disabled={act.busy}>{say('Salvar')}</Button>
      </form>
      <div data-testid={`diary-detail-${entry.id}`}>
        <h4 className="text-xs font-medium text-muted">{say('Vitaminas, minerais e aminoácidos')}</h4>
        {lines.length === 0 ? <p className="mt-1 text-sm text-muted">{say('O catálogo não tem esses valores para este alimento.')}</p> : (
          <ul className="mt-2 grid grid-cols-1 gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
            {lines.map((line) => (
              <li key={line.key} className="flex justify-between gap-3 border-b border-border/60 py-1">
                <span>{line.label}</span>
                {' '}
                <span className="tabular-nums text-muted">{`${formatNutrient(line.value)} ${line.unit}`}</span>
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
  const name = entry.foodName ?? say('Alimento');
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
          <FoodThumb name={name} category={entry.category} />
          <span className="min-w-0 flex-1">
            <span className="line-clamp-2 text-sm leading-tight font-medium">{name}</span>
            {' '}
            <span className="block text-xs text-muted">
              {`${formatNumber(entry.grams, entry.grams % 1 === 0 ? 0 : 1)} g${
                entry.eatenAt === null ? '' : ` · ${entry.eatenAt}`}`}
              <span className="hidden sm:inline">
                {`${say(' · P ')}${formatNumber(entry.nutrients.protein ?? 0, 0)}${say(' · C ')}${formatNumber(entry.nutrients.carbohydrate ?? 0, 0)}${say(' · G ')}${formatNumber(entry.nutrients.fat ?? 0, 0)}`}
              </span>
            </span>
          </span>
          {' '}
          <span className="text-sm tabular-nums">{`${formatNumber(entry.nutrients.calories ?? 0, 0)} kcal`}</span>
          <ChevronDown className={cn('size-4 text-muted transition-transform motion-reduce:transition-none', open && 'rotate-180')} aria-hidden />
        </button>
        <Button variant="ghost" size="icon" aria-label={`${say('Excluir ')}${name}`} data-testid={`diary-delete-${entry.id}`} onClick={onDelete}><Trash2 /></Button>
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
    <Dialog open onClose={onClose} title={say('Salvar refeição')} description={say('Ela fica pronta para usar em qualquer dia, com as mesmas porções.')}>
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          act.run((token) => keepMeal(token, {
            name: name.trim(),
            yieldPortions: null,
            items: items.slice(0, 30).map(({ foodId, ownFoodId, grams }) => (
              { foodId, ownFoodId, grams }
            )),
          }, `${name.trim()}${say(' salva em Refeições')}`)).then((reason) => {
            setFailure(reason);
            if (reason === null) {
              onClose();
            }
          }).catch(() => undefined);
        }}
      >
        <Field label={say('Nome da refeição')}>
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
        <Button type="submit" disabled={act.busy || items.length === 0 || name.trim() === ''}>{say('Salvar')}</Button>
      </form>
    </Dialog>
  );
}

/** What was planned for this meal, and how it ended (014/FR-043). */
function Planned({
  slot, meal, busy, onEat, onReplace, onReopen,
}: {
  slot: MealSlot; meal: PlanMeal; busy: boolean;
} & PlanActs) {
  const gone = meal.items.filter(({ food }) => food === null).map(({ foodName }) => foodName);
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3 border-t border-border bg-surface px-4 py-3" data-testid={`meal-plan-${slot}`}>
      {meal.outcome === null ? (
        <>
          <DishPlate
            foods={plateOf(meal.items.map(({ foodName, food, grams }) => (
              { foodName, category: food?.category ?? null, grams }
            )))}
            className="size-14 shrink-0"
          />
          <div className="min-w-48 flex-1 text-sm">
            <p className="flex items-center gap-2 text-xs font-medium text-muted">
              <CalendarCheck className="size-3.5 text-primary" aria-hidden />
              {`${say('Planejado · ')}${formatNumber(meal.calories, 0)} kcal`}
            </p>
            <p className="mt-1">{meal.items.map(({ foodName, grams }) => `${foodName} ${formatNumber(grams, 0)} g`).join(' · ')}</p>
            {gone.length === 0 ? null : <p className="mt-1 text-xs text-warning">{`${say('Fora do catálogo: ')}${gone.join(', ')}${say('. Registre em Troquei.')}`}</p>}
          </div>
          <div className="flex gap-2">
            <Button size="sm" data-testid={`meal-eat-${slot}`} disabled={busy || gone.length > 0} onClick={() => onEat(slot)}>
              <Check />
              {say('Comi')}
            </Button>
            <Button size="sm" variant="outline" data-testid={`meal-replace-${slot}`} disabled={busy} onClick={() => onReplace(slot)}>
              <RefreshCw />
              {say('Troquei')}
            </Button>
          </div>
        </>
      ) : (
        <>
          <p className="flex flex-1 items-center gap-2 text-xs text-muted" data-testid={`meal-outcome-${slot}`}>
            <OutcomeIcon outcome={meal.outcome} />
            {meal.outcome === 'eaten'
              ? say('Comido como planejado')
              : `${say('Trocado. O plano era: ')}${meal.items.map(({ foodName }) => foodName).join(', ')}`}
          </p>
          <Button size="sm" variant="ghost" data-testid={`meal-reopen-${slot}`} disabled={busy} onClick={() => onReopen(slot)}>{say('Desfazer')}</Button>
        </>
      )}
    </div>
  );
}

function Meal({
  slot, day, act, onAdd, onCopy, onDelete, ...plan
}: PlanActs & {
  slot: MealSlot | null;
  day: NutritionDayView;
  act: Act;
  onAdd: (slot: MealSlot) => void;
  onCopy: (from: string, slot: MealSlot) => void;
  onDelete: (entry: DiaryEntryView) => void;
}) {
  const [saving, setSaving] = useState(false);
  const entries = day.entries.filter((entry) => entry.mealSlot === slot);
  const name = slot === null ? say(noMeal) : mealNames[slot];
  const planned = day.plan.find(({ mealSlot }) => mealSlot === slot);
  const previous = slot === null ? undefined : day.previous[slot];
  const calories = sum(entries, 'calories');
  const share = day.target ? Math.round((calories / day.target.calories) * 100) : null;
  return (
    <Card data-testid={`meal-${slot ?? 'none'}`} className="overflow-hidden">
      <section aria-label={name}>
        <div className={cn('flex items-center gap-3 px-4', entries.length === 0 ? 'py-1.5' : 'py-3')}>
          {entries.length === 0 ? null : <DishPlate foods={plateOf(entries)} className="size-14 shrink-0" />}
          <div className="min-w-0 flex-1">
            <h3 className={entries.length === 0 && planned === undefined ? 'font-medium text-muted' : 'font-semibold'}>{name}</h3>
          {entries.length === 0 ? null : (
            <p className="text-sm text-muted">
              <span className="tabular-nums text-foreground">{`${formatNumber(calories, 0)} kcal`}</span>
              {share === null ? null : ` · ${share}${say('% da meta')}`}
            </p>
          )}
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {entries.length === 0 && planned === undefined
              && previous !== undefined && slot !== null ? (
              <Button variant="ghost" size="sm" disabled={act.busy} data-testid={`meal-repeat-${slot}`} onClick={() => onCopy(previous, slot)}>
                <RotateCcw />
                {`${say('Repetir de ')}${dayReference(previous, day.localDay)}`}
              </Button>
              ) : null}
            {entries.length > 0 ? (
              <Button variant="ghost" size="icon" aria-label={`${say('Salvar ')}${name}${say(' para usar de novo')}`} data-testid={`meal-save-${slot ?? 'none'}`} onClick={() => setSaving(true)}><BookmarkPlus /></Button>
            ) : null}
            {slot === null ? null : (
              <Button variant="ghost" className="px-2.5 text-primary-text" aria-label={`${say('Adicionar em ')}${name}`} data-testid={`meal-add-${slot}`} onClick={() => onAdd(slot)}>
                <Plus />
                <span className="hidden sm:inline">{say('Adicionar')}</span>
              </Button>
            )}
          </div>
        </div>
        {planned === undefined || slot === null ? null : (
          <Planned slot={slot} meal={planned} busy={act.busy} {...plan} />
        )}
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
    <section aria-label={say('Refeições')} className="space-y-3">
      <h2 className="text-lg font-semibold">{say('Refeições')}</h2>
      {mealSlots.map((slot) => <Meal key={slot} slot={slot} {...props} />)}
      {loose ? <Meal slot={null} {...props} /> : null}
    </section>
  );
}

import { useEffect, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import type { MealSlot, NutritionDayView, ShelfFood } from '@x-nurse/contracts';
import { mealSlots } from '@x-nurse/contracts';
import {
  Button, Dialog, Field, cn,
} from '@x-nurse/ui';
import { TimeField } from '../../fields';
import { Choice } from '../../choice';
import { api } from '../../api';
import { formatNumber } from '../../format';
import {
  amountOf, dayText, finePointer, gramsOf, keyOf, macros, measuresOf, newItem, nutrientIn,
  proposedItem, refOf,
  withMeasures, type BasketItem,
} from './amounts';
import { BasketRow } from './basket';
import { CodeReader } from './code-reader';
import { macroNames, mealNames, photoCopy } from './copy';
import { MealPhoto } from './meal-photo';
import { OwnFoodForm } from './own-food-form';
import { mealOf } from './meal-data';
import { seenIn } from './plan-data';
import { MealPanel, portionsOf } from './meal-panel';
import { MealProfile } from './meal-profile';
import { Picker } from './picker';
import {
  undoLog, useFoodShelf, useWithheldFoods, type Run,
} from './use-nutrition';
import { say } from '../../say';

/** How the day stays after saving, before saving (014/FR-005). */
function Preview({ day, items }: { day: NutritionDayView; items: readonly BasketItem[] }) {
  const added = (key: string) => (
    items.reduce((sum, item) => sum + nutrientIn(item.food, key, gramsOf(item)), 0)
  );
  const after = day.consumed.calories + added('calories');
  return (
    <div className="space-y-1 text-sm" data-testid="nutrition-preview" aria-live="polite">
      <p>
        <span className="text-muted">{say('Depois de salvar:')} </span>
        <span className="font-semibold tabular-nums">{formatNumber(after, 0)}</span>
        {day.target === null ? ' kcal' : ` ${say('de')} ${formatNumber(day.target.calories, 0)} kcal`}
      </p>
      <p className="text-xs text-muted">
        {macros.map((macro) => (
          `${macroNames[macro]} ${formatNumber(day.consumed[macro] + added(macro), 0)}${
            day.target === null ? '' : `/${formatNumber(day.target[macro], 0)}`} g`
        )).join(' · ')}
      </p>
    </div>
  );
}

/**
 * Logs several foods into one meal in one step (014/FR-002). On a wide screen the foods to pick
 * and the meal stay side by side; on a phone the member switches between them.
 */
export function Logger({
  day, slot: initialSlot, time, replacing, run, busy, onClose,
}: {
  day: NutritionDayView;
  slot: MealSlot;
  time: string;
  /** The foods take the place of the planned meal of this slot (014/AC-043.2). */
  replacing: boolean;
  run: Run;
  busy: boolean;
  onClose: () => void;
}) {
  const shelf = useFoodShelf();
  const body = useRef<HTMLDivElement>(null);
  const [slot, setSlot] = useState(initialSlot);
  const [eatenAt, setEatenAt] = useState(time);
  const [chosen, setItems] = useState<readonly BasketItem[]>([]);
  const gone = useWithheldFoods();
  // An own food whose creation was undone cannot be logged.
  const items = withMeasures(shelf.data, chosen)
    .filter(({ food }) => food.ownFoodId === null || !gone.has(food.ownFoodId));
  const [reviewing, setReviewing] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [ownFood, setOwnFood] = useState<{ food: ShelfFood | null; code?: string } | null>(null);
  const [reader, setReader] = useState<'code' | 'photo' | null>(null);
  /** Names the photo gave that no food has: searches to finish (021/AC-010.1). */
  const [unmatched, setUnmatched] = useState<readonly string[]>([]);
  const [fromPhoto, setFromPhoto] = useState(false);
  const [search, setSearch] = useState('');
  const avoided = new Set(shelf.data?.avoided.map(keyOf));
  const [leaving, setLeaving] = useState(false);
  const [added, setAdded] = useState<string | null>(null);

  useEffect(() => {
    if (added !== null && finePointer()) {
      const field = body.current?.querySelector<HTMLInputElement>(`${'[data-quantity="'}${added}"]`);
      field?.focus();
      field?.select();
    }
  }, [added]);

  const add = (foods: readonly { food: ShelfFood; grams?: number }[]) => {
    const fresh = foods.map(({ food, grams }) => (
      newItem(food, measuresOf(shelf.data, food), grams)
    ));
    setItems((now) => [...now, ...fresh].slice(0, 30));
    setFailure(null);
    setAdded(fresh.length === 1 ? fresh[0]!.key : null);
  };
  const calories = items.reduce((sum, item) => sum + nutrientIn(item.food, 'calories', gramsOf(item)), 0);
  const ready = items.length > 0 && items.every((item) => gramsOf(item) > 0) && !busy;
  const count = items.length === 1 ? say('1 alimento') : `${items.length} ${say('alimentos')}`;
  const save = () => {
    if (!ready) {
      return;
    }
    run(async (token) => {
      const meal = {
        localDay: day.localDay,
        mealSlot: slot,
        eatenAt: eatenAt === '' ? null : eatenAt,
        items: items.map((item) => ({ ...refOf(item.food), ...amountOf(item) })),
      };
      const text = `${count} ${say('em')} ${mealNames[slot]}`;
      if (replacing) {
        await api.closePlannedMeal(token, {
          ...meal,
          outcome: 'replaced',
          ...seenIn(day.plan.find(({ mealSlot }) => mealSlot === slot)),
        });
        return { text, undo: (bearer) => api.reopenPlannedMeal(bearer, day.localDay, slot) };
      }
      return { text, undo: undoLog(await api.logMeal(token, meal)) };
    }, items).then((reason) => {
      setFailure(reason);
      if (reason === null) {
        onClose();
      }
    }).catch(() => undefined);
  };
  const leave = () => {
    if (items.length === 0 || leaving) {
      onClose();
    } else {
      setLeaving(true);
    }
  };
  const when = day.localDay === day.today ? say('Hoje') : dayText(day.localDay, { weekday: 'long', day: 'numeric', month: 'long' });

  if (ownFood !== null) {
    return (
      <Dialog
        key="own-food"
        side
        open
        onClose={() => setOwnFood(null)}
        title={ownFood.food === null ? say('Criar meu alimento') : say('Editar meu alimento')}
        description={say('Copie os valores do rótulo. Só você vê este alimento.')}
      >
        <OwnFoodForm
          food={ownFood.food}
          code={ownFood.code}
          run={run}
          busy={busy}
          onDone={(saved) => {
            setOwnFood(null);
            if (saved !== null && ownFood.food === null) {
              add([{ food: saved }]);
            }
          }}
        />
      </Dialog>
    );
  }
  if (reader === 'photo') {
    return (
      <MealPhoto
        onClose={() => setReader(null)}
        onProposal={(foods) => {
          const matched = foods.flatMap(({ food, ...seen }) => (
            food === null ? [] : [proposedItem(food, measuresOf(shelf.data, food), seen)]
          ));
          setItems((now) => [...now, ...matched].slice(0, 30));
          setUnmatched(foods.flatMap(({ food, name }) => (food === null ? [name] : [])));
          setAdded(null);
          setFailure(null);
          setFromPhoto(true);
          setReviewing(matched.length > 0);
          setReader(null);
        }}
      />
    );
  }
  if (reader === 'code') {
    const goOn = (next: () => void) => {
      setReader(null);
      next();
    };
    return (
      <CodeReader
        action={say('Pôr na refeição')}
        onFood={(food) => goOn(() => add([{ food }]))}
        onEdit={(food) => goOn(() => setOwnFood({ food }))}
        onNew={(code) => goOn(() => setOwnFood({ food: null, code }))}
        onClose={() => setReader(null)}
      />
    );
  }
  return (
    <Dialog
      key="logger"
      side
      open
      onClose={leave}
      title={replacing ? `${say('O que você comeu no lugar: ')}${mealNames[slot]}` : `${say('Registrar em ')}${mealNames[slot]}`}
      description={when}
      footer={items.length === 0 ? null : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Preview day={day} items={items} />
          <div className="flex w-full gap-2 sm:w-auto">
            <Button variant="outline" className="flex-1 lg:hidden" data-testid="nutrition-review" onClick={() => setReviewing(!reviewing)}>
              {reviewing ? say('Escolher mais') : `${say('Ver ')}${count}`}
            </Button>
            <Button className="flex-1" data-testid="nutrition-log" disabled={!ready} onClick={save}>
              {`${say('Salvar ')}${formatNumber(calories, 0)} kcal`}
            </Button>
          </div>
        </div>
      )}
    >
      {/* Ctrl or Cmd with Enter saves from any control inside. */}
      <div
        ref={body}
        className="space-y-4"
        onKeyDown={(event) => {
          if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
            event.preventDefault();
            save();
          }
        }}
      >
        <div className="grid grid-cols-[1fr_8rem] gap-3 lg:max-w-md">
          <Field label={say('Refeição')}>
            {(id) => (
              <Choice id={id} data-testid="nutrition-slot" disabled={replacing} value={slot} onChange={(event) => setSlot(event.target.value as MealSlot)}>
                {mealSlots.map((one) => <option key={one} value={one}>{mealNames[one]}</option>)}
              </Choice>
            )}
          </Field>
          <Field label={say('Horário')}>
            {(id) => (
              <TimeField id={id} data-testid="nutrition-time" value={eatenAt} onChange={(event) => setEatenAt(event.target.value)} />
            )}
          </Field>
        </div>
        {failure === null ? null : (
          <p role="alert" data-testid="nutrition-log-error" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{failure}</p>
        )}
        {leaving ? (
          <div role="alert" className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-elevated p-3 text-sm">
            <p className="flex-1">{`${count}${say(' sem salvar.')}`}</p>
            <Button size="sm" variant="outline" onClick={() => setLeaving(false)}>{say('Continuar')}</Button>
            <Button size="sm" variant="destructive" onClick={onClose}>{say('Descartar')}</Button>
          </div>
        ) : null}
        {fromPhoto ? (
          <div className="space-y-3 rounded-lg border border-border bg-elevated p-3 text-sm" data-testid="photo-review">
            <p>{`${say('Revise antes de salvar. ')}${photoCopy.limits} ${photoCopy.allergens}`}</p>
            {unmatched.length === 0 ? null : (
              <div className="flex flex-wrap items-center gap-2">
                <span>{say('Ainda sem correspondência:')}</span>
                {unmatched.map((name) => (
                  <Button
                    key={name}
                    size="sm"
                    variant="outline"
                    data-testid="photo-unmatched"
                    onClick={() => {
                      setSearch(name);
                      setReviewing(false);
                      setUnmatched(unmatched.filter((one) => one !== name));
                    }}
                  >
                    <Search />
                    {name}
                  </Button>
                ))}
              </div>
            )}
          </div>
        ) : null}
        <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
          <div className={cn('lg:sticky lg:top-0 lg:-mx-1 lg:max-h-[calc(100dvh-13rem)] lg:self-start lg:overflow-y-auto lg:px-1', reviewing && items.length > 0 && 'hidden lg:block')}>
            <Picker
              shelf={shelf.data}
              onAdd={add}
              onOwnFood={(food) => setOwnFood({ food })}
              onScan={() => setReader('code')}
              onPhoto={() => setReader('photo')}
              key={search}
              startText={search}
              run={run}
              onFailure={setFailure}
            />
          </div>
          <section
            aria-label={say('Nesta refeição')}
            className={cn('space-y-3', !reviewing && 'hidden lg:block')}
          >
            <h3 className="text-sm font-semibold">{say('Nesta refeição')}</h3>
            <MealPanel items={items} />
            {items.length === 0 ? (
              <p className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted">
                {say('Escolha os alimentos. Você ajusta as porções aqui.')}
              </p>
            ) : (
              <ul className="space-y-2">
                {items.map((item) => (
                  <BasketRow
                    key={item.key}
                    item={item}
                    avoided={avoided.has(keyOf(item.food))}
                    onChange={(change) => setItems(items.map((one) => (
                      one.key === item.key ? { ...one, ...change } : one
                    )))}
                    onRemove={() => setItems(items.filter((one) => one.key !== item.key))}
                    onDone={() => body.current?.querySelector<HTMLElement>('[data-food-search]')?.focus()}
                  />
                ))}
              </ul>
            )}
            {items.length === 0 ? null : <MealProfile meal={mealOf(portionsOf(items))} className="border-t border-border pt-4" />}
          </section>
        </div>
      </div>
    </Dialog>
  );
}

import { useMemo, useState } from 'react';
import { Check, Circle, Shuffle } from 'lucide-react';
import { mealSlots, type DietPageView, type MealSlot } from '@x-nurse/contracts';
import {
  Button, ToastViewport, Toasts, cn,
} from '@x-nurse/ui';
import { formatNumber } from '../../format';
import {
  keyOf, newItem, refOf, slotNow, type BasketItem,
} from './amounts';
import { BasketRow } from './basket';
import { Chips } from './chips';
import { say } from '../../say';
import { genericFailure, mealNames } from './copy';
import { plateOf } from './dish-data';
import { DishStage } from './dish-stage';
import { FoodThumb } from './food-thumb';
import { mealOf } from './meal-data';
import { portionsOf } from './meal-panel';
import { DishFacts, ProfileToggle } from './meal-profile';
import { PlanPortion } from './plan-portion';
import {
  goalsOf, roundOf, type Tray, type TrayFood,
} from './plate-game-data';
import {
  useFoodShelf, useNutritionDay, useRun, type Run,
} from './use-nutrition';

/**
 * Compose a meal of the diet (029/FR-047): the foods it leaves out stay off the plate, the goals
 * follow each change, and a complete plate goes to the plan.
 */
export function PlateGame({ page, tray }: { page: DietPageView; tray: Tray }) {
  const toasts = useMemo(() => new Toasts(), []);
  const { run, busy } = useRun(toasts);
  const preferences = useFoodShelf();
  const shelf = preferences.data;
  // A list kept from an earlier visit may miss a food marked since on another device, so nothing
  // is offered before this visit reads it (029/AC-047.3).
  const confirmed = shelf !== undefined && preferences.isFetchedAfterMount && !preferences.isError;
  const day = useNutritionDay(undefined).data;
  const [round, setRound] = useState(0);
  const [picked, setItems] = useState<BasketItem[]>([]);
  const [refused, setRefused] = useState<readonly string[]>([]);
  const [said, setSaid] = useState('');
  const [chosen, setChosen] = useState<string | null>(null);
  const [slot, setSlot] = useState<MealSlot>(slotNow);
  const [planning, setPlanning] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const avoided = new Set(shelf?.avoided.map(({ foodId }) => foodId));
  // A food marked to avoid after it was chosen leaves the plate (029/AC-047.3).
  const items = picked.filter(({ food }) => !avoided.has(food.foodId));
  const left = picked.filter(({ food }) => avoided.has(food.foodId)).map(({ food }) => food.name);
  const foods = roundOf(tray, round, avoided);
  const portions = portionsOf(items).filter(({ grams }) => grams > 0);
  const meal = mealOf(portions);
  const goals = goalsOf(meal, {
    maxCarbohydrate: tray.maxCarbohydrate, left: day?.left?.calories ?? null,
  });
  const won = goals.every(({ met }) => met);
  const drop = (key: string) => setItems(items.filter(({ food }) => keyOf(food) !== key));
  /** Another device may have marked a food since: the list is read again before each save. */
  const save: Run = async (action, basket) => {
    const { data: now, isError } = await preferences.refetch();
    if (isError || now === undefined) return say(genericFailure);
    const refusedNow = items.filter(({ food }) => (
      now.avoided.some(({ foodId }) => foodId === food.foodId)
    ));
    return refusedNow.length > 0
      ? `${say('Você evita ')}${refusedNow.map(({ food }) => food.name).join(', ')}${say('. O prato não foi salvo.')}`
      : run(action, basket);
  };
  const touch = ({ food, grams, leftOut }: TrayFood) => {
    setFailure(null);
    if (leftOut) {
      setRefused([...refused, keyOf(food)]);
      setSaid(`${food.name}${say(' fica fora da dieta ')}${page.name}.`);
    } else if (items.some((item) => keyOf(item.food) === keyOf(food))) {
      drop(keyOf(food));
      setSaid(`${food.name}${say(' saiu do prato.')}`);
    } else {
      const measures = shelf?.measures.filter(({ foodId }) => foodId === food.foodId) ?? [];
      setItems([...items, newItem(food, measures, grams)]);
      setSaid(`${food.name}${say(' no prato.')}`);
    }
  };
  return (
    <section className="space-y-4" aria-labelledby="plate-game-title" data-testid="plate-game" data-won={won}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="plate-game-title" className="text-2xl font-bold tracking-tight">{say('Monte o prato')}</h2>
        <Button variant="outline" size="sm" data-testid="plate-game-shuffle" onClick={() => { setRound(round + 1); setRefused([]); setSaid(''); }}>
          <Shuffle />
          {say('Outros alimentos')}
        </Button>
      </div>
      <div className="grid gap-x-10 gap-y-6 rounded-3xl border border-border bg-card p-4 sm:p-8 lg:grid-cols-2">
        {/* On a phone the plate and the goals stay in sight while the foods are chosen. */}
        <div className="sticky top-16 z-10 -mx-4 grid min-w-0 grid-cols-[7.5rem_minmax(0,1fr)] items-center gap-3 self-start border-b border-border bg-card px-4 py-3 sm:-mx-8 sm:px-8 lg:static lg:mx-0 lg:block lg:space-y-5 lg:border-0 lg:p-0">
          <DishStage
            className="w-full lg:mx-auto lg:max-w-sm"
            foods={plateOf(portions.map(({ food, grams }) => ({
              foodName: food.name, category: food.category, grams,
            })))}
            portions={1}
            chosen={chosen}
            onChoose={setChosen}
          />
          <ul className="space-y-2" aria-label={say('O que o prato precisa')}>
            {goals.map(({
              key, text, now, met,
            }) => (
              <li key={key} className="flex items-center gap-3 rounded-xl bg-elevated px-3 py-2 text-sm max-lg:gap-2 max-lg:px-2 max-lg:py-1.5 max-lg:text-xs" data-testid={`plate-goal-${key}`} data-met={met}>
                {met ? <Check aria-hidden className="size-5 shrink-0 text-success max-lg:size-4" /> : <Circle aria-hidden className="size-5 shrink-0 text-muted max-lg:size-4" />}
                <span className="flex-1">
                  {text}
                  <span className="sr-only">{met ? say(', cumprido') : say(', ainda não')}</span>
                </span>
                <span className="shrink-0 font-semibold tabular-nums">{now}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="min-w-0 space-y-5">
          {preferences.isError ? (
            <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-danger">
              <p>{say('Não foi possível abrir os alimentos que você evita.')}</p>
              <Button size="sm" variant="outline" disabled={preferences.isFetching} onClick={() => { preferences.refetch().catch(() => undefined); }}>{say('Tentar de novo')}</Button>
            </div>
          ) : null}
          {!confirmed && !preferences.isError ? <p role="status" className="text-sm text-muted">{say('Abrindo os alimentos…')}</p> : null}
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3" aria-label={say('Alimentos para o prato')}>
            {!confirmed ? null : foods.map((one) => {
              const key = keyOf(one.food);
              const on = items.some(({ food }) => keyOf(food) === key);
              const out = refused.includes(key);
              return (
                <li key={key}>
                  <button
                    type="button"
                    aria-pressed={on}
                    disabled={out}
                    data-testid={`plate-food-${key}`}
                    onClick={() => touch(one)}
                    className={cn(
                      'flex size-full items-center gap-2 rounded-xl border border-border bg-surface p-2 text-left text-sm transition-colors hover:border-primary-text motion-reduce:transition-none',
                      on && 'border-primary-text bg-elevated',
                      out && 'border-dashed text-muted hover:border-border',
                    )}
                  >
                    <FoodThumb name={one.food.name} category={one.food.category} className={cn('size-10 shrink-0', out && 'opacity-40')} />
                    <span className="min-w-0">
                      <span className="line-clamp-2 font-medium leading-tight">{one.food.name}</span>
                      <span className="text-xs text-muted">{out ? say('fica fora') : `${formatNumber(one.grams, 0)} g`}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          <p role="status" className="min-h-5 text-sm text-muted" data-testid="plate-game-said">{left.length === 0 ? said : `${say('Saiu do prato, porque você evita: ')}${left.join(', ')}.`}</p>
          {failure === null ? null : <p role="alert" className="text-sm text-danger">{failure}</p>}
          {items.length === 0 ? null : (
            <>
              <DishFacts meal={meal} />
              <ul className="space-y-2" aria-label={say('No prato')}>
                {items.map((item) => (
                  <BasketRow
                    key={item.key}
                    item={item}
                    onChange={(change) => setItems(items.map((one) => (
                      one.key === item.key ? { ...one, ...change } : one
                    )))}
                    onRemove={() => drop(keyOf(item.food))}
                    onDone={() => undefined}
                  />
                ))}
              </ul>
              <ProfileToggle meal={meal} />
            </>
          )}
        </div>
        {won ? (
          <div className="space-y-4 border-t border-border pt-5 lg:col-span-2" data-testid="plate-game-won">
            <p className="text-xl font-semibold text-success">{say('Prato completo.')}</p>
            <Chips
              legend={say('Refeição')}
              name="plate-game-slot"
              value={slot}
              onChange={setSlot}
              options={mealSlots.map((value) => ({ value, label: mealNames[value] }))}
            />
            {planning ? null : (
              <Button data-testid="plate-game-plan" disabled={day === undefined} onClick={() => setPlanning(true)}>{say('Pôr no plano')}</Button>
            )}
            {planning && day !== undefined ? (
              <PlanPortion
                plate={plateOf(portions.map(({ food, grams }) => ({
                  foodName: food.name, category: food.category, grams,
                })))}
                today={day.today}
                slot={slot}
                foods={portions.map(({ food, grams }) => ({ ...refOf(food), grams }))}
                dish={null}
                run={save}
                busy={busy || preferences.isFetching}
                onDone={() => setPlanning(false)}
                onFailure={setFailure}
              />
            ) : null}
          </div>
        ) : null}
      </div>
      <ToastViewport toasts={toasts} />
    </section>
  );
}

import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Check, Circle, Shuffle } from 'lucide-react';
import { mealSlots, type DietPageView, type MealSlot } from '@x-nurse/contracts';
import {
  Button, ToastViewport, Toasts, activeNow, cn,
} from '@x-nurse/ui';
import { api } from '../../api';
import { formatNumber } from '../../format';
import {
  clock, keyOf, newItem, refOf, slotNow, type BasketItem,
} from './amounts';
import { BasketRow } from './basket';
import { Chips } from './chips';
import { say, spokenTree } from '../../say';
import { genericFailure, mealNames } from './copy';
import { plateOf } from './dish-data';
import { DishStage } from './dish-stage';
import { FoodThumb } from './food-thumb';
import { mealOf } from './meal-data';
import { portionsOf } from './meal-panel';
import { DishFacts, MealProfile } from './meal-profile';
import { PlanPortion } from './plan-portion';
import {
  goalsOf, plateName, refusalText, roundOf, type Tray, type TrayFood,
} from './plate-game-data';
import { keepMeal } from './saved-meals';
import { partOf } from './shell';
import {
  undoLog, useFoodShelf, useNutritionDay, useRun, type Run,
} from './use-nutrition';

const jogos = ['prato', 'nutricao', 'usar'] as const;
type Jogo = (typeof jogos)[number];

const jogoTabs: { id: Jogo; label: string }[] = spokenTree([
  { id: 'prato', label: 'Prato' },
  { id: 'nutricao', label: 'Nutrição' },
  { id: 'usar', label: 'Usar' },
]);

type Fate = 'vazio' | 'montando' | 'completo' | 'gravando' | 'no-diario' | 'no-plano' | 'guardado';

/**
 * Compose a meal of the diet (029/FR-047): the foods it leaves out stay off the plate, the goals
 * follow each change, and a complete plate can be eaten, planned, or saved.
 */
export function PlateGame({
  page, tray, jogo, onJogo, onLogged,
}: {
  page: DietPageView;
  tray: Tray;
  jogo: string | null;
  onJogo: (jogo: Jogo) => void;
  onLogged: () => void;
}) {
  const toasts = useMemo(() => new Toasts(activeNow), []);
  const { run, busy } = useRun(toasts);
  const preferences = useFoodShelf();
  const shelf = preferences.data;
  const confirmed = shelf !== undefined && preferences.isFetchedAfterMount && !preferences.isError;
  const dayQuery = useNutritionDay(undefined);
  const day = dayQuery.data;
  const [round, setRound] = useState(0);
  const [picked, setItems] = useState<BasketItem[]>([]);
  const [refused, setRefused] = useState<readonly string[]>([]);
  const [said, setSaid] = useState('');
  const [chosen, setChosen] = useState<string | null>(null);
  const [slot, setSlot] = useState<MealSlot>(slotNow);
  const [planning, setPlanning] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [fate, setFate] = useState<Fate>('vazio');
  const [openedDay, setOpenedDay] = useState<string | null>(null);
  const avoided = new Set((shelf?.avoided ?? []).map(({ foodId }) => foodId));
  const items = picked.filter(({ food }) => !avoided.has(food.foodId));
  const left = picked.filter(({ food }) => avoided.has(food.foodId)).map(({ food }) => food.name);
  const foods = roundOf(tray, round, avoided);
  const portions = portionsOf(items).filter(({ grams }) => grams > 0);
  const meal = mealOf(portions);
  const goals = goalsOf(meal, {
    maxCarbohydrate: tray.maxCarbohydrate, left: day?.left?.calories ?? null,
  });
  const won = goals.every(({ met }) => met);
  const missing = goals.find(({ met }) => !met);
  const tab = partOf(jogo, jogos, 'prato');
  const drop = (key: string) => setItems(items.filter(({ food }) => keyOf(food) !== key));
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
  const touch = ({
    food, grams, leftOut, leaveOutReason,
  }: TrayFood) => {
    setFailure(null);
    if (leftOut) {
      setRefused([...refused, keyOf(food)]);
      setSaid(refusalText(food.name, page.name, leaveOutReason, food.category));
    } else if (items.some((item) => keyOf(item.food) === keyOf(food))) {
      drop(keyOf(food));
      setSaid(`${food.name}${say(' saiu do prato.')}`);
    } else {
      const measures = shelf?.measures.filter(({ foodId }) => foodId === food.foodId) ?? [];
      setItems([...items, newItem(food, measures, grams)]);
      setSaid(`${food.name} ${say('no prato.')}`);
      setFate('montando');
    }
  };
  const name = plateName(portions.map(({ food }) => food.name));
  /** Whatever went wrong, the plate is not left as if it were still being saved (029/AC-047.4). */
  const unsaved = () => {
    setFailure(say(genericFailure));
    setFate('completo');
  };
  const eat = () => {
    if (day === undefined) {
      return;
    }
    if (day.entries.some((entry) => entry.mealSlot === slot)) {
      setFailure(`${mealNames[slot]} ${say('já está no diário. O prato não grava por cima.')}`);
      return;
    }
    setFate('gravando');
    save(async (token) => {
      const open = await api.nutritionDay(token);
      if (openedDay !== null && open.today !== openedDay) {
        setSaid(`${say('O dia mudou. O prato entra em')} ${open.today}.`);
      }
      setOpenedDay(open.today);
      if (open.entries.some((entry) => entry.mealSlot === slot)) {
        return `${mealNames[slot]} ${say('já está no diário. O prato não grava por cima.')}`;
      }
      const entries = await api.logMeal(token, {
        localDay: open.today,
        mealSlot: slot,
        eatenAt: clock(),
        items: portions.map(({ food, grams }) => ({ ...refOf(food), quantity: grams, unit: 'g' as const })),
      });
      setFate('no-diario');
      onLogged();
      return { text: `${name} ${say('em')} ${mealNames[slot]}`, undo: undoLog(entries) };
    }).then((reason) => {
      setFailure(reason);
      if (reason !== null) {
        setFate('completo');
      }
    }).catch(unsaved);
  };
  const keep = () => {
    setFate('gravando');
    save((token) => keepMeal(token, {
      name,
      yieldPortions: 1,
      items: portions.map(({ food, grams }) => ({ ...refOf(food), grams })),
    }, `${name} ${say('guardado')}`)).then((reason) => {
      setFailure(reason);
      setFate(reason === null ? 'guardado' : 'completo');
    }).catch(unsaved);
  };
  const strip = (() => {
    if (fate === 'no-diario') {
      return say('O prato está no diário.');
    }
    if (fate === 'no-plano') {
      return say('O prato está no plano.');
    }
    if (fate === 'guardado') {
      return say('O prato está guardado.');
    }
    if (missing !== undefined) {
      return missing.text;
    }
    return say('Prato completo.');
  })();
  const state = (() => {
    if (!won) {
      return items.length === 0 ? 'vazio' : 'montando';
    }
    return fate === 'vazio' || fate === 'montando' ? 'completo' : fate;
  })();
  return (
    <section className="space-y-4" aria-labelledby="plate-game-title" data-testid="plate-game" data-won={won} data-fate={state}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="plate-game-title" className="text-2xl font-bold tracking-tight">{say('Monte o prato')}</h2>
        <Button variant="outline" size="sm" data-testid="plate-game-shuffle" onClick={() => { setRound(round + 1); setRefused([]); setSaid(''); }}>
          <Shuffle />
          {say('Outros alimentos')}
        </Button>
      </div>
      <p className="text-sm" data-testid="plate-game-strip" aria-live="polite">
        {strip}
        {meal.calories === null ? '' : ` · ${formatNumber(meal.calories, 0)} kcal`}
        {meal.carbohydrate === null ? '' : ` · ${formatNumber(meal.carbohydrate)} ${say('g de carboidrato')}`}
      </p>
      <div role="tablist" aria-label={say('Monte o prato')} className="flex flex-wrap gap-x-1 border-b border-border">
        {jogoTabs.map((one) => {
          const closed = one.id === 'usar' && !won;
          return (
            <button
              key={one.id}
              type="button"
              role="tab"
              aria-selected={tab === one.id}
              disabled={closed}
              data-testid={`plate-jogo-${one.id}`}
              className={cn(
                'rounded-t-lg px-3 py-2 text-sm font-medium',
                tab === one.id ? 'border-b-2 border-primary-text text-foreground' : 'text-muted',
              )}
              onClick={() => onJogo(one.id)}
            >
              {one.label}
            </button>
          );
        })}
      </div>
      {tab === 'prato' ? (
        <div className="grid gap-x-10 gap-y-6 rounded-3xl border border-border bg-card p-4 sm:p-8 lg:grid-cols-2">
          <div className="sticky top-16 z-10 -mx-4 grid min-w-0 grid-cols-[7.5rem_minmax(0,1fr)] items-center gap-3 self-start border-b border-border bg-card px-4 py-3 sm:-mx-8 sm:px-8 lg:sticky lg:top-16 lg:mx-0 lg:block lg:space-y-5 lg:border-0 lg:bg-card lg:p-0">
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
            <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-2" aria-label={say('Alimentos para o prato')}>
              {!confirmed ? null : foods.map((one) => {
                const key = keyOf(one.food);
                const on = items.some(({ food }) => keyOf(food) === key);
                const out = refused.includes(key);
                const { carbohydrate } = one.food.per100;
                const portionCarb = typeof carbohydrate === 'number'
                  ? (carbohydrate * one.grams) / 100
                  : null;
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
                        <span className="text-xs text-muted">
                          {out
                            ? refusalText(
                              one.food.name,
                              page.name,
                              one.leaveOutReason,
                              one.food.category,
                            )
                            : `${formatNumber(one.grams, 0)} g${portionCarb === null ? '' : ` · ${formatNumber(portionCarb)} ${say('g de carboidrato')}`}`}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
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
              </>
            )}
          </div>
        </div>
      ) : null}
      {tab === 'nutricao' && items.length === 0
        ? <p className="text-sm text-muted">{say('Monte o prato para ver o perfil.')}</p> : null}
      {tab === 'nutricao' && items.length > 0 ? <MealProfile meal={meal} /> : null}
      {tab === 'usar' && won ? (
        <div className="space-y-4" data-testid="plate-game-won">
          <p className="text-xl font-semibold text-success">{say('Prato completo.')}</p>
          <Chips
            legend={say('Refeição')}
            name="plate-game-slot"
            value={slot}
            onChange={setSlot}
            options={mealSlots.map((value) => ({ value, label: mealNames[value] }))}
          />
          <div className="flex flex-wrap gap-2">
            <Button data-testid="plate-game-eat" disabled={busy || day === undefined} onClick={eat}>{say('Comi isto')}</Button>
            <Button data-testid="plate-game-plan" disabled={day === undefined} onClick={() => setPlanning(true)}>{say('Pôr no plano')}</Button>
            <Button variant="outline" data-testid="plate-game-keep" disabled={busy} onClick={keep}>{say('Guardar refeição')}</Button>
          </div>
          {planning && day !== undefined ? (
            <PlanPortion
              plate={plateOf(portions.map(({ food, grams }) => ({
                foodName: food.name, category: food.category, grams,
              })))}
              today={day.today}
              slot={slot}
              foods={portions.map(({ food, grams }) => ({ ...refOf(food), grams }))}
              dish={{
                recipeId: null, savedMealId: null, scale: 1, name,
              }}
              run={save}
              busy={busy || preferences.isFetching}
              onDone={() => {
                setPlanning(false);
                setFate('no-plano');
              }}
              onFailure={setFailure}
            />
          ) : null}
          {fate === 'no-diario' ? <Link className="text-sm underline" to="/nutricao">{say('Ver em Agora')}</Link> : null}
          {fate === 'no-plano' ? <Link className="text-sm underline" to="/nutricao/plano?parte=compras">{say('Ver as compras')}</Link> : null}
          {fate === 'guardado' ? <Link className="text-sm underline" to="/nutricao/alimentos">{say('Ver em Cozinha')}</Link> : null}
        </div>
      ) : null}
      <p role="status" className="min-h-5 text-sm text-muted" data-testid="plate-game-said">{left.length === 0 ? said : `${say('Saiu do prato, porque você evita')}: ${left.join(', ')}.`}</p>
      {failure === null ? null : <p role="alert" className="text-sm text-danger">{failure}</p>}
      <ToastViewport toasts={toasts} />
    </section>
  );
}

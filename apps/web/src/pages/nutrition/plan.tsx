import { useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft, ChevronRight, CopyPlus, SlidersHorizontal, WandSparkles,
} from 'lucide-react';
import type { MealSlot } from '@x-nurse/contracts';
import {
  Button, Dialog, ToastViewport, Toasts, activeNow,
} from '@x-nurse/ui';
import { api } from '../../api';
import { NutritionNav } from '../nutrition-hooks';
import { dayText, keyOf, shiftDay } from './amounts';
import { mealNames, planCopy } from './copy';
import { dishName } from './dish-data';
import { DishTray, foodsOf, type TrayDish } from './dish-tray';
import { PlanAdjust } from './plan-adjust';
import { PlanCopy } from './plan-copy';
import {
  adherenceText, canAdjust, freeMeals, isOpenDay, mealCount, nextWeekPairs,
  type PlanMeal,
} from './plan-data';
import { PlanDayPanel } from './plan-day';
import { PlanMealEditor } from './plan-meal';
import { Shopping } from './plan-shopping';
import { PlanWeek } from './plan-week';
import { placeMeal } from './plan-write';
import { partOf, Shell, useAddress } from './shell';
import { useFoodShelf, usePlan, useRun } from './use-nutrition';
import { Notice } from './notice';
import { say } from '../../say';

const dayPattern = /^\d{4}-\d{2}-\d{2}$/u;

type Open =
  | { view: 'meal'; day: string; slot: MealSlot }
  | { view: 'copy-day' | 'copy-week' | 'adjust' };

type Placing = {
  localDay: string;
  slot: MealSlot;
  dish: TrayDish;
  items: NonNullable<Awaited<ReturnType<typeof foodsOf>>>;
  /** The meal in that space when the dish landed, for a week no longer on the screen. */
  before: PlanMeal | undefined;
  /** The foods of the dish that the member avoids. */
  avoided: readonly string[];
};

const short = (day: string) => dayText(day, { day: 'numeric', month: 'short' });

/** The week to come: meals, totals against the target, shopping, and adherence (014/FR-041). */
export function NutritionPlanPage() {
  const { params, live, setParams } = useAddress();
  const asked = params.get('dia');
  const wanted = asked !== null && dayPattern.test(asked) ? asked : undefined;
  const query = usePlan(wanted);
  const toasts = useMemo(() => new Toasts(activeNow), []);
  const { run, busy } = useRun(toasts);
  const [open, setOpen] = useState<Open | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [closed, setClosed] = useState<string | null>(null);
  const [held, setHeld] = useState<TrayDish | null>(null);
  /** The dishes already put in a space whose write has not started. */
  const [waiting, setWaiting] = useState<readonly Omit<Placing, 'avoided' | 'items'>[]>([]);
  /** A dish with a food the member avoids, waiting for them to decide (029/FR-032). */
  const [asking, setAsking] = useState<Placing | null>(null);
  const shelf = useFoodShelf();
  const view = query.data;
  const weekParts = ['semana', 'dia', 'compras'] as const;
  const part = partOf(params.get('parte'), weekParts, 'semana');
  const go = (day: string) => {
    setFailure(null);
    setClosed(view !== undefined && !isOpenDay(day, view.today) ? planCopy.past : null);
    const address: Record<string, string> = {};
    if (view === undefined || day !== view.today) {
      address.dia = day;
    }
    const current = partOf(live().get('parte'), weekParts, 'semana');
    if (current !== 'semana') {
      address.parte = current;
    }
    setParams(address, { replace: true });
  };
  const openPart = (id: string) => {
    const address: Record<string, string> = {};
    const dia = live().get('dia');
    if (dia !== null) {
      address.dia = dia;
    }
    if (id !== 'semana') {
      address.parte = id;
    }
    setParams(address, { replace: true });
  };
  const days = view?.days ?? [];
  const mealIn = (localDay: string, slot: MealSlot) => days
    .find((one) => one.localDay === localDay)?.meals.find(({ mealSlot }) => mealSlot === slot);
  const put = (token: string, {
    localDay, slot, dish, items, before,
  }: Omit<Placing, 'avoided'>) => placeMeal(
    token,
    {
      localDay,
      mealSlot: slot,
      items: items.map(({ foodId, ownFoodId, grams }) => ({ foodId, ownFoodId, grams })),
      dish: { recipeId: dish.recipeId, savedMealId: dish.savedMealId, scale: 1 },
    },
    days.some((one) => one.localDay === localDay) ? mealIn(localDay, slot) : before,
    `${dishName(dish.name).dish} ${say('em')} ${mealNames[slot]}, ${short(localDay)}`,
  );
  const start = ({
    localDay, slot, dish, before,
  }: Omit<Placing, 'avoided' | 'items'>) => {
    run(async (token) => {
      const items = await foodsOf(token, dish);
      if (items === null) {
        return { text: `${dishName(dish.name).dish}${say(' tem alimento que saiu do catálogo e não foi para o plano')}`, undo: null };
      }
      const marked = new Set((shelf.data ?? await api.foodShelf(token)).avoided.map(keyOf));
      const avoided = [...new Set(items.filter((item) => marked.has(keyOf(item)))
        .map(({ name }) => name))];
      const placing = {
        localDay, slot, dish, items, before,
      };
      if (avoided.length > 0) {
        setAsking({ ...placing, avoided });
        return undefined;
      }
      return put(token, placing);
    }).then(setFailure).catch(() => undefined);
  };
  // A dish that lands while the last one is still being written waits for its turn. It then
  // starts from the plan that the last write left, so its undo gives back the right meal.
  const [next] = waiting;
  const ready = !busy && asking === null && !query.isPlaceholderData;
  useEffect(() => {
    if (next !== undefined && ready) {
      setWaiting((all) => all.slice(1));
      start(next);
    }
  });
  if (view === undefined) {
    return (
      <div className="space-y-6">
        <NutritionNav />
        <h1 className="text-2xl font-semibold tracking-tight">{say('Plano da semana')}</h1>
        {query.isError ? (
          <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-danger/30 bg-danger/10 p-4 text-sm text-danger">
            <p>{say('Não foi possível abrir o plano.')}</p>
            <Button size="sm" variant="outline" onClick={() => { query.refetch().catch(() => undefined); }}>{say('Tentar de novo')}</Button>
            {wanted === undefined ? null : <Button size="sm" variant="outline" onClick={() => setParams({})}>{say('Abrir esta semana')}</Button>}
          </div>
        ) : <p role="status" className="text-sm text-muted">{say('Abrindo o plano…')}</p>}
      </div>
    );
  }
  const { today, adherence } = view;
  const monday = days[0]!.localDay;
  // While another week loads, the one on the screen keeps a day of its own chosen.
  const day = days.find(({ localDay }) => localDay === (wanted ?? today)) ?? days[0]!;
  const close = () => setOpen(null);
  const free = days.reduce((sum, one) => sum + freeMeals(one, today).length, 0);
  const title = free === 0 ? '' : `: ${mealCount(free)} ${free === 1 ? say('livre') : say('livres')}`;
  // Another week was asked for and has not arrived. A day of the week on the screen changes only
  // the address, so a tap on it, or on a meal right after it, still counts.
  const away = query.isPlaceholderData
    && !days.some(({ localDay }) => localDay === (wanted ?? today));
  const still = busy || away;
  const place = (localDay: string, slot: MealSlot) => {
    if (held === null || away) {
      return;
    }
    setHeld(null);
    setWaiting((all) => [...all, {
      localDay, slot, dish: held, before: mealIn(localDay, slot),
    }]);
  };
  const fill = () => {
    run(async (token) => {
      const { fillId, filled, unfilled } = await api.fillPlan(token, day.localDay);
      const low = unfilled.filter(({ reason }) => reason === 'low-energy-day').length;
      const without = unfilled.length - low;
      const notes = [
        ...(without === 0 ? [] : [`${mealCount(without)}${say(' sem prato que sirva')}`]),
        ...(low === 0 ? [] : [`${mealCount(low)}${say(' em dia de jejum')}`]),
      ];
      return {
        text: `${filled.length === 1 ? say('1 refeição preenchida') : `${filled.length}${say(' refeições preenchidas')}`}${notes.length === 0 ? '' : `${say('. Ficou livre: ')}${notes.join(', ')}`}`,
        undo: filled.length === 0
          ? null : async (bearer) => { await api.undoPlanFill(bearer, fillId); },
      };
    }).then(setFailure).catch(() => undefined);
  };
  const thisWeek = days.some(({ localDay }) => localDay === today);
  const edited = open?.view === 'meal' ? days.find(({ localDay }) => localDay === open.day) : undefined;
  const lock = closed ?? (isOpenDay(day.localDay, today) ? null : planCopy.past);
  const repeat = nextWeekPairs(days, today);
  const planned = days.some(({ meals }) => meals.length > 0);
  const weekClosed = repeat.length === 0 && planned;
  return (
    <div className="space-y-6">
      <NutritionNav />
      <header className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <h1 className="w-full text-2xl font-bold tracking-tight sm:w-auto sm:text-3xl" data-testid="plan-title">
          {say('Plano da semana')}
          <span className="text-primary-text">{title}</span>
        </h1>
        <div className="flex items-center">
          <Button variant="ghost" size="icon" className="size-10" title={say('Semana anterior')} data-testid="plan-previous" onClick={() => go(shiftDay(monday, -7))}>
            <ChevronLeft />
            <span className="sr-only">{say('Semana anterior')}</span>
          </Button>
          <p className="min-w-40 text-center text-sm font-medium" data-testid="plan-range">{`${short(monday)}${say(' a ')}${short(days[6]!.localDay)}`}</p>
          <Button variant="ghost" size="icon" className="size-10" title={say('Próxima semana')} data-testid="plan-next" onClick={() => go(shiftDay(monday, 7))}>
            <ChevronRight />
            <span className="sr-only">{say('Próxima semana')}</span>
          </Button>
        </div>
        {thisWeek ? null : <Button variant="secondary" size="sm" onClick={() => go(today)}>{say('Ir para hoje')}</Button>}
        {adherence.planned === 0 ? null : (
          <p className="text-sm text-muted" data-testid="plan-adherence">
            <span className="font-semibold tabular-nums text-foreground">{adherenceText(adherence)}</span>
            {`${say(' refeições como planejado em ')}${adherence.days} ${say('dias')}`}
          </p>
        )}
        <div className="flex flex-wrap gap-2 xl:ml-auto">
        {free === 0 ? null : (
          <Button data-testid="plan-fill" disabled={still} onClick={fill}>
            <WandSparkles />
            {say('Preencher o que falta')}
          </Button>
        )}
        {day.meals.length === 0 ? null : (
          <Button variant="outline" data-testid="plan-copy" disabled={still} onClick={() => setOpen({ view: 'copy-day' })}>
            <CopyPlus />
            {say('Copiar para…')}
          </Button>
        )}
        {canAdjust(day, today) ? (
          <Button variant="outline" data-testid="plan-adjust" disabled={still} onClick={() => setOpen({ view: 'adjust' })}>
            <SlidersHorizontal />
            {say('Ajustar porções')}
          </Button>
        ) : null}
        {weekClosed ? (
          <p className="text-sm text-muted" data-testid="plan-copy-week-closed">{planCopy.noNext}</p>
        ) : null}
        {repeat.length === 0 ? null : (
          <Button variant="outline" data-testid="plan-copy-week" disabled={still} onClick={() => setOpen({ view: 'copy-week' })}>
            <CopyPlus />
            {say('Repetir na próxima')}
          </Button>
        )}
        </div>
      </header>
      {failure === null ? null : <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{failure}</p>}
      {lock === null ? null : (
        <p role="status" data-testid="plan-lock" className="rounded-lg border border-border bg-surface p-3 text-sm text-muted">{lock}</p>
      )}
      <Shell
        label={say('Semana')}
        tabs={[
          { id: 'semana', label: say('Semana') },
          { id: 'dia', label: say('Dia') },
          { id: 'compras', label: view.shopping.length === 0 ? say('Compras') : `${say('Compras')} · ${view.shopping.length}` },
        ]}
        value={part}
        onChange={openPart}
        strip={(
          adherence.planned === 0 ? null : (
            <p className="text-sm text-muted" data-testid="plan-strip">{`${adherenceText(adherence)} ${say('como planejado')}`}</p>
          )
        )}
      >
        <div aria-busy={away} className="flex flex-col gap-6">
          {part === 'semana' ? (
            <>
              {free === 0 && !days.some(({ localDay }) => isOpenDay(localDay, today)) ? null : (
                <DishTray held={held} onHold={setHeld} />
              )}
              <PlanWeek
                days={days}
                today={today}
                chosen={day.localDay}
                onChoose={(localDay) => {
                  setFailure(null);
                  setClosed(isOpenDay(localDay, today) ? null : planCopy.past);
                  setParams({ dia: localDay }, { replace: true });
                }}
                onOpenDay={(localDay) => {
                  setFailure(null);
                  setClosed(isOpenDay(localDay, today) ? null : planCopy.past);
                  setParams({ dia: localDay, parte: 'dia' }, { replace: true });
                }}
                onClosed={setClosed}
                held={held}
                onPlace={place}
                onEdit={(localDay, slot) => {
                  if (away) {
                    return;
                  }
                  setClosed(null);
                  setOpen({ view: 'meal', day: localDay, slot });
                }}
              />
            </>
          ) : null}
          {part === 'dia' ? (
            <PlanDayPanel
              day={day}
              today={today}
              still={away}
              held={held}
              onPlace={(slot) => place(day.localDay, slot)}
              onEdit={(slot) => setOpen({ view: 'meal', day: day.localDay, slot })}
            />
          ) : null}
          {part === 'compras' ? (
            <Shopping lines={view.shopping} week={monday} run={run} onFailure={setFailure} />
          ) : null}
        </div>
      </Shell>
      <Notice of="own" />
      {asking === null ? null : (
        <Dialog
          open
          onClose={() => setAsking(null)}
          title={say('Este prato tem alimento que você evita')}
          description={`${dishName(asking.dish.name).dish} ${say('leva')} ${asking.avoided.join(', ')}.`}
        >
          <div className="flex flex-wrap gap-2" data-testid="plan-avoided">
            <Button
              variant="outline"
              data-testid="plan-avoided-other"
              onClick={() => setAsking(null)}
            >
              {say('Escolher outro prato')}
            </Button>
            <Button
              data-testid="plan-avoided-place"
              disabled={busy}
              onClick={() => {
                setAsking(null);
                run((token) => put(token, asking)).then(setFailure).catch(() => undefined);
              }}
            >
              {say('Pôr mesmo assim')}
            </Button>
          </div>
        </Dialog>
      )}
      {open?.view === 'meal' && edited !== undefined ? (
        <PlanMealEditor day={edited} slot={open.slot} run={run} busy={busy} onClose={close} />
      ) : null}
      {open?.view === 'copy-day' || open?.view === 'copy-week' ? (
        <PlanCopy view={view} source={open.view === 'copy-day' ? day : null} run={run} busy={busy} onClose={close} />
      ) : null}
      {open?.view === 'adjust' ? (
        <PlanAdjust day={day} run={run} busy={busy} onClose={close} />
      ) : null}
      <ToastViewport toasts={toasts} />
    </div>
  );
}

import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import {
  Check, ChevronLeft, ChevronRight, CopyPlus, MoonStar, Plus,
} from 'lucide-react';
import { mealSlots, type MealSlot, type NutritionDayView } from '@x-nurse/contracts';
import {
  Button, Card, Dialog, Field, ToastViewport, Toasts, activeNow, buttonVariants,
} from '@x-nurse/ui';
import { DayField } from '../../fields';
import { Choice } from '../../choice';
import { api } from '../../api';
import { formatNumber } from '../../format';
import { NutritionNav } from '../nutrition-hooks';
import {
  clock, dayText, dayWithout, refOf, shiftDay, slotNow,
} from './amounts';
import { Balance } from './balance';
import { CheckIn } from './check-in';
import { mealNames } from './copy';
import { DayStrip } from './day-strip';
import { Logger } from './logger';
import { MealTable } from './meal-table';
import { Meals } from './meals';
import { NextDishes } from './next-dishes';
import { mealTitle, seenIn } from './plan-data';
import { Rail } from './rail';
import {
  offeredKey, tableOfDay, tableOfDish, withDish, type TableMeal,
} from './table-data';
import {
  undoLog, useNextMeal, useNutritionDay, useRun, useUndoableDelete,
} from './use-nutrition';
import { DietShortcut } from './diets';
import { Notice } from './notice';
import { partOf, Shell, useAddress } from './shell';
import { say } from '../../say';

const dayPattern = /^\d{4}-\d{2}-\d{2}$/u;

function CopyDay({
  open, onCopy, onClose, busy,
}: {
  open: string;
  onCopy: (from: string, slot: MealSlot | null) => Promise<string | null>;
  onClose: () => void;
  busy: boolean;
}) {
  const [from, setFrom] = useState(shiftDay(open, -1));
  const [slot, setSlot] = useState<MealSlot | ''>('');
  const [failure, setFailure] = useState<string | null>(null);
  return (
    <Dialog open onClose={onClose} title={say('Copiar de outro dia')} description={say('Os alimentos entram com as mesmas porções e os valores atuais do catálogo.')}>
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          onCopy(from, slot === '' ? null : slot).then((reason) => {
            setFailure(reason);
            if (reason === null) {
              onClose();
            }
          }).catch(() => undefined);
        }}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={say('Dia')}>
            {(id) => <DayField id={id} required data-testid="copy-from" value={from} onChange={(event) => setFrom(event.target.value)} />}
          </Field>
          <Field label={say('O que copiar')}>
            {(id) => (
              <Choice id={id} data-testid="copy-slot" value={slot} onChange={(event) => setSlot(event.target.value as MealSlot | '')}>
                <option value="">{say('O dia inteiro')}</option>
                {mealSlots.map((one) => <option key={one} value={one}>{mealNames[one]}</option>)}
              </Choice>
            )}
          </Field>
        </div>
        {failure === null ? null : <p role="alert" className="text-sm text-danger">{failure}</p>}
        <Button type="submit" disabled={busy || from === ''} data-testid="copy-confirm">{say('Copiar')}</Button>
      </form>
    </Dialog>
  );
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

const formatDayConsumed = (day: Pick<NutritionDayView, 'consumed' | 'target' | 'left'>) => {
  const eaten = `${formatNumber(day.consumed.calories, 0)} ${say('kcal comidas')}`;
  if (day.target === null || day.left === null) {
    return eaten;
  }
  return `${eaten}. ${say('Faltam')} ${formatNumber(Math.max(0, day.left.calories), 0)} ${say('kcal.')}`;
};

/** The nutrition day: plate and balance, meals, week, water, weight, and nutrients (spec 014). */
export function NutritionDayPage() {
  const { params, live, setParams } = useAddress();
  const asked = params.get('dia');
  const wanted = asked !== null && dayPattern.test(asked) ? asked : undefined;
  const query = useNutritionDay(wanted);
  const toasts = useMemo(() => new Toasts(activeNow), []);
  const { run, busy } = useRun(toasts);
  const { gone, remove } = useUndoableDelete(toasts);
  const [logging, setLogging] = useState<{
    slot: MealSlot; time: string; replacing: boolean;
  } | null>(null);
  const [copying, setCopying] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  /** The dish the member put in the place of the first one, for one meal. */
  const [swap, setSwap] = useState<{ slot: MealSlot; key: string } | null>(null);

  const day = query.data === undefined ? undefined : dayWithout(query.data, gone);
  const agoraParts = ['prato', 'refeicoes', 'dia'] as const;
  const part = partOf(params.get('parte'), agoraParts, 'prato');
  const open = (next: string) => {
    setFailure(null);
    setPicked(null);
    const address: Record<string, string> = {};
    if (day === undefined || next !== day.today) {
      address.dia = next;
    }
    const current = partOf(live().get('parte'), agoraParts, 'prato');
    if (current !== 'prato') {
      address.parte = current;
    }
    setParams(address);
  };
  const openPart = (id: string) => {
    const address: Record<string, string> = {};
    const dia = live().get('dia');
    if (dia !== null) {
      address.dia = dia;
    }
    if (id !== 'prato') {
      address.parte = id;
    }
    setParams(address, { replace: true });
  };
  const isToday = day?.localDay === day?.today;
  const start = (slot?: MealSlot, replacing = false) => setLogging({
    slot: slot ?? (isToday ? slotNow() : 'breakfast'), time: isToday ? clock() : '', replacing,
  });
  const ahead = useNextMeal(day !== undefined && isToday ? day.today : undefined);
  const next = isToday ? ahead.data : undefined;
  const plannedIn = (slot: MealSlot) => day?.plan.find(({ mealSlot }) => mealSlot === slot);
  const eat = (slot: MealSlot, scale = 1) => {
    run((token) => api.closePlannedMeal(token, {
      localDay: day!.localDay,
      mealSlot: slot,
      outcome: 'eaten',
      eatenAt: isToday ? clock() : null,
      ...(scale === 1 ? {} : { scale }),
      ...seenIn(plannedIn(slot)),
    }).then(() => ({
      text: `${mealNames[slot]}${say(' registrado como planejado')}`,
      undo: (bearer) => api.reopenPlannedMeal(bearer, day!.localDay, slot),
    }))).then(setFailure).catch(() => undefined);
  };
  /** Logs a dish that fits, in a free meal or in the place of the planned one (029/FR-012). */
  const eatDish = ({ slot, dish, portions }: TableMeal, planned: boolean) => {
    run(async (token) => {
      const meal = {
        localDay: day!.localDay,
        mealSlot: slot!,
        eatenAt: clock(),
        items: portions.map(({ food, grams }) => (
          { ...refOf(food), quantity: grams, unit: 'g' as const }
        )),
      };
      const text = `${dish} ${say('em')} ${mealNames[slot!]}`;
      if (planned) {
        await api.closePlannedMeal(token, {
          ...meal, outcome: 'replaced', ...seenIn(plannedIn(slot!)),
        });
        return { text, undo: (bearer) => api.reopenPlannedMeal(bearer, meal.localDay, slot!) };
      }
      return { text, undo: undoLog(await api.logMeal(token, meal)) };
    }).then((reason) => {
      setFailure(reason);
      if (reason === null) {
        setSwap(null);
      }
    }).catch(() => undefined);
  };
  const reopen = (slot: MealSlot) => {
    run((token) => api.reopenPlannedMeal(token, day!.localDay, slot).then(() => undefined))
      .then(setFailure).catch(() => undefined);
  };
  const copy = (fromDay: string, mealSlot: MealSlot | null) => run(async (token) => {
    const { logged, ids, skipped } = await api.copyDiary(token, {
      fromDay, toDay: day!.localDay, mealSlot,
    });
    const copied = logged === 1 ? say('1 alimento copiado') : `${logged}${say(' alimentos copiados')}`;
    return {
      text: skipped.length === 0 ? copied : `${copied}${say('. Fora do catálogo: ')}${skipped.join(', ')}`,
      undo: ids.length === 0 ? null : undoLog(ids.map((id) => ({ id }))),
    };
  });
  const act = { run, busy, onFailure: setFailure };
  const jump = (id: string) => {
    const target = document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    target?.scrollIntoView({ block: 'center', behavior: still ? 'auto' : 'smooth' });
    target?.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
  };

  useEffect(() => {
    if (part !== 'refeicoes' || picked === null) {
      return;
    }
    jump(`meal-${picked}`);
  }, [part, picked]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const typing = event.target instanceof HTMLElement
        && event.target.closest('input, select, textarea, [role="dialog"]') !== null;
      const plain = !event.metaKey && !event.ctrlKey && !event.altKey;
      if (event.key.toLowerCase() === 'r' && plain && !typing && logging === null && !copying) {
        event.preventDefault();
        start();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });

  const base = day === undefined ? [] : tableOfDay(day);
  const coming = next?.mealSlot ?? null;
  const own = swap !== null && swap.slot === coming ? swap.key : null;
  const first = next?.planned === true ? undefined : next?.dishes[0];
  const offered = next?.dishes.find((dish) => offeredKey(dish) === own) ?? first;
  const table = coming === null || offered === undefined
    ? base : withDish(base, tableOfDish(coming, offered));
  const plannedNext = coming === null
    ? undefined : day?.plan.find((meal) => meal.mealSlot === coming && meal.outcome === null);

  return (
    <div className="space-y-6 pb-16 sm:pb-0">
      <NutritionNav />
      {day === undefined ? (
        <>
          <h1 className="text-2xl font-semibold tracking-tight">{say('Nutrição')}</h1>
          {query.isError ? (
            <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-danger/30 bg-danger/10 p-4 text-sm text-danger">
              <p>{say('Não foi possível abrir este dia.')}</p>
              <Button size="sm" variant="outline" onClick={() => { query.refetch().catch(() => undefined); }}>{say('Tentar de novo')}</Button>
              {wanted === undefined ? null : <Button size="sm" variant="outline" onClick={() => setParams({})}>{say('Abrir hoje')}</Button>}
            </div>
          ) : <p role="status" className="text-sm text-muted">{say('Abrindo o dia…')}</p>}
        </>
      ) : (
        <>
          <header className="flex flex-wrap items-center gap-x-4 gap-y-3">
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl" data-testid="nutrition-day-title">
              {day.localDay === day.today ? say('Hoje') : capital(dayText(day.localDay, { weekday: 'long' }))}
            </h1>
            <div className="flex items-center">
              <Button variant="ghost" size="icon" className="size-10" aria-label={say('Dia anterior')} data-testid="day-previous" onClick={() => open(shiftDay(day.localDay, -1))}><ChevronLeft /></Button>
              <DayField
                className="w-32 text-center"
                data-testid="day-pick"
                aria-label={say('Dia')}
                max={day.today}
                value={day.localDay}
                onChange={(event) => {
                  if (event.target.value !== '' && event.target.value <= day.today) open(event.target.value);
                }}
              />
              <Button variant="ghost" size="icon" className="size-10" aria-label={say('Próximo dia')} data-testid="day-next" disabled={day.localDay >= day.today} onClick={() => open(shiftDay(day.localDay, 1))}><ChevronRight /></Button>
            </div>
            {day.localDay === day.today ? null : <Button variant="secondary" size="sm" data-testid="day-today" onClick={() => setParams({})}>{say('Ir para hoje')}</Button>}
            <div className="ml-auto flex gap-2">
              <Button variant="outline" aria-label={say('Copiar de outro dia')} className="px-3 sm:px-4" data-testid="day-copy" onClick={() => setCopying(true)}>
                <CopyPlus />
                <span className="hidden sm:inline">{say('Copiar dia')}</span>
              </Button>
              <Button className="hidden sm:inline-flex" data-testid="nutrition-start" aria-keyshortcuts="r" title={say('Atalho: R')} onClick={() => start()}>
                <Plus />
                {say('Registrar')}
              </Button>
            </div>
          </header>
          {failure === null ? null : <p role="alert" data-testid="nutrition-failure" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{failure}</p>}
          <Shell
            label={say('Agora')}
            tabs={[
              { id: 'prato', label: say('Prato') },
              { id: 'refeicoes', label: say('Refeições') },
              { id: 'dia', label: say('Dia') },
            ]}
            value={part}
            onChange={openPart}
            strip={(
              <>
                <DayStrip
                  day={day}
                  next={coming}
                  onMeal={(slot, logged) => {
                    if (logged) {
                      openPart('refeicoes');
                      setPicked(slot);
                    } else if (table.some((meal) => meal.slot === slot)) {
                      setPicked(slot);
                    } else {
                      start(slot);
                    }
                  }}
                  onWater={() => {
                    openPart('dia');
                    jump('water');
                  }}
                />
                <p className="text-sm text-muted" data-testid="agora-strip">
                  {`${formatDayConsumed(day)}`}
                </p>
              </>
            )}
          >
            <div aria-busy={query.isPlaceholderData}>
              <div hidden={part !== 'prato'} className="min-w-0 space-y-6">
                  {next === undefined || next.mealSlot !== null ? null : (
                    <Card className="flex flex-wrap items-center gap-4 p-4 sm:p-5" data-testid="day-closed" role="status">
                      <MoonStar className="size-8 shrink-0 text-accent" aria-hidden />
                      <div className="min-w-48 flex-1">
                        <h2 className="text-lg font-semibold">{say('O dia está fechado')}</h2>
                        <p className="text-sm text-muted">{say('Nenhuma refeição vem depois da última que você registrou.')}</p>
                      </div>
                      <Link className={buttonVariants({ variant: 'outline' })} to={`/nutricao/plano?dia=${shiftDay(day.today, 1)}&parte=dia`}>{say('Ver amanhã')}</Link>
                    </Card>
                  )}
                  {coming === null || plannedNext !== undefined || offered !== undefined ? null : (
                    <p className="text-sm text-muted" data-testid="next-none">
                      {`${say('Nenhum prato seu ou do catálogo serve agora para')} ${mealNames[coming].toLowerCase()}. ${say('Registre os alimentos.')}`}
                    </p>
                  )}
                  {isToday && ahead.isPending && ahead.data === undefined ? <Card className="min-h-96" aria-busy data-testid="meal-table-wait" /> : (
                  <MealTable
                    key={`table-${day.localDay}`}
                    meals={table}
                    picked={picked}
                    onPick={setPicked}
                    next={coming}
                    day={{ consumed: day.consumed, target: day.target }}
                    now={isToday ? slotNow() : null}
                    energy={day.consumed.calories}
                    target={day.target?.calories ?? null}
                    stateNames={{
                      logged: say('No diário'),
                      planned: say('Planejado, ainda não comido'),
                      suggested: say('Conta com o que falta hoje, não é orientação'),
                    }}
                    empty={(
                      <>
                        <h2 className="text-2xl font-bold tracking-tight">{say('O prato deste dia está vazio')}</h2>
                        <Button data-testid="meal-table-start" onClick={() => start()}>
                          <Plus />
                          {`${say('Pôr')} ${mealNames[isToday ? slotNow() : 'breakfast'].toLowerCase()} ${say('no prato')}`}
                        </Button>
                      </>
                    )}
                    actions={(meal, size) => {
                      const { slot, state, gone: missing } = meal;
                      return slot === null ? null : (
                      <>
                        {state === 'planned' ? (
                          <Button data-testid="meal-table-eat" disabled={busy || missing.length > 0} onClick={() => eat(slot, size)}>
                            <Check />
                            {say('Comi este prato')}
                          </Button>
                        ) : null}
                        {state === 'suggested' ? (
                          <Button data-testid="meal-table-eat" disabled={busy} onClick={() => eatDish(meal, plannedNext !== undefined)}>
                            <Check />
                            {say('Comi isto')}
                          </Button>
                        ) : null}
                        <Button variant="outline" data-testid="meal-table-add" onClick={() => start(slot, state === 'planned' || (state === 'suggested' && plannedNext !== undefined))}>
                          {state === 'logged' ? say('Pôr mais no prato') : say('Comi outra coisa')}
                        </Button>
                      </>
                      );
                    }}
                    below={({ slot, state }) => (
                      slot === null || slot !== coming || state === 'logged' || next === undefined ? null : (
                        <NextDishes
                          dishes={next.dishes}
                          planned={plannedNext === undefined ? null : mealTitle(plannedNext)}
                          value={own ?? (first === undefined ? 'plan' : offeredKey(first))}
                          onChange={(key) => setSwap(key === 'plan' ? null : { slot, key })}
                        />
                      )
                    )}
                  />
                  )}
                </div>
              <div hidden={part !== 'refeicoes'}>
                <Meals
                  day={day}
                  act={act}
                  onAdd={start}
                  onEat={eat}
                  onReplace={(slot) => start(slot, true)}
                  onReopen={reopen}
                  onCopy={(from, slot) => {
                    copy(from, slot).then(setFailure).catch(() => undefined);
                  }}
                  onDelete={remove}
                />
              </div>
              <div hidden={part !== 'dia'} className="grid items-start gap-6 xl:grid-cols-[1fr_20rem]">
                  <div className="min-w-0 space-y-6">
                    <Balance day={day} />
                    <CheckIn key={`check-in-${day.localDay}`} day={day} act={act} />
                  </div>
                  <Rail day={day} act={act} onOpen={open} />
              </div>
            </div>
          </Shell>
          <DietShortcut />
          <Notice of={'own'} />
          <Button size="lg" className="glow fixed bottom-20 right-4 z-30 rounded-full sm:hidden" data-testid="nutrition-start-mobile" onClick={() => start()}>
            <Plus />
            {say('Registrar')}
          </Button>
          {logging === null ? null : (
            <Logger day={day} {...logging} run={run} busy={busy} onClose={() => setLogging(null)} />
          )}
          {copying ? (
            <CopyDay
              open={day.localDay}
              busy={busy}
              onCopy={copy}
              onClose={() => setCopying(false)}
            />
          ) : null}
        </>
      )}
      <ToastViewport toasts={toasts} />
    </div>
  );
}

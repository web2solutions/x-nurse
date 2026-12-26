import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import {
  Check, ChevronLeft, ChevronRight, CopyPlus, Plus,
} from 'lucide-react';
import { mealSlots, type MealSlot } from '@x-nurse/contracts';
import {
  Button, Dialog, Field, ToastViewport, Toasts,
} from '@x-nurse/ui';
import { DayField } from '../../fields';
import { Choice } from '../../choice';
import { api } from '../../api';
import { NutritionNav } from '../nutrition-hooks';
import {
  clock, dayText, dayWithout, shiftDay, slotNow,
} from './amounts';
import { Balance } from './balance';
import { CheckIn } from './check-in';
import { mealNames } from './copy';
import { Logger } from './logger';
import { MealTable } from './meal-table';
import { Meals } from './meals';
import { Rail } from './rail';
import { tableOfDay } from './table-data';
import {
  undoLog, useNutritionDay, useRun, useUndoableDelete,
} from './use-nutrition';
import { DietShortcut } from './diets';
import { Notice } from './notice';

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
    <Dialog open onClose={onClose} title="Copiar de outro dia" description="Os alimentos entram com as mesmas porções e os valores atuais do catálogo.">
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
          <Field label="Dia">
            {(id) => <DayField id={id} required data-testid="copy-from" value={from} onChange={(event) => setFrom(event.target.value)} />}
          </Field>
          <Field label="O que copiar">
            {(id) => (
              <Choice id={id} data-testid="copy-slot" value={slot} onChange={(event) => setSlot(event.target.value as MealSlot | '')}>
                <option value="">O dia inteiro</option>
                {mealSlots.map((one) => <option key={one} value={one}>{mealNames[one]}</option>)}
              </Choice>
            )}
          </Field>
        </div>
        {failure === null ? null : <p role="alert" className="text-sm text-danger">{failure}</p>}
        <Button type="submit" disabled={busy || from === ''} data-testid="copy-confirm">Copiar</Button>
      </form>
    </Dialog>
  );
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** The nutrition day: plate and balance, meals, week, water, weight, and nutrients (spec 014). */
export function NutritionDayPage() {
  const [params, setParams] = useSearchParams();
  const asked = params.get('dia');
  const wanted = asked !== null && dayPattern.test(asked) ? asked : undefined;
  const query = useNutritionDay(wanted);
  const toasts = useMemo(() => new Toasts(), []);
  const { run, busy } = useRun(toasts);
  const { gone, remove } = useUndoableDelete(toasts);
  const [logging, setLogging] = useState<{
    slot: MealSlot; time: string; replacing: boolean;
  } | null>(null);
  const [copying, setCopying] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const day = query.data === undefined ? undefined : dayWithout(query.data, gone);
  const open = (next: string) => {
    setFailure(null);
    setParams(day !== undefined && next === day.today ? {} : { dia: next });
  };
  const isToday = day?.localDay === day?.today;
  const start = (slot?: MealSlot, replacing = false) => setLogging({
    slot: slot ?? (isToday ? slotNow() : 'breakfast'), time: isToday ? clock() : '', replacing,
  });
  const eat = (slot: MealSlot) => {
    run((token) => api.closePlannedMeal(token, {
      localDay: day!.localDay, mealSlot: slot, outcome: 'eaten', eatenAt: isToday ? clock() : null,
    }).then(() => ({
      text: `${mealNames[slot]} registrado como planejado`,
      undo: (bearer) => api.reopenPlannedMeal(bearer, day!.localDay, slot),
    }))).then(setFailure).catch(() => undefined);
  };
  const reopen = (slot: MealSlot) => {
    run((token) => api.reopenPlannedMeal(token, day!.localDay, slot).then(() => undefined))
      .then(setFailure).catch(() => undefined);
  };
  const copy = (fromDay: string, mealSlot: MealSlot | null) => run(async (token) => {
    const { logged, ids, skipped } = await api.copyDiary(token, {
      fromDay, toDay: day!.localDay, mealSlot,
    });
    const copied = logged === 1 ? '1 alimento copiado' : `${logged} alimentos copiados`;
    return {
      text: skipped.length === 0 ? copied : `${copied}. Fora do catálogo: ${skipped.join(', ')}`,
      undo: ids.length === 0 ? null : undoLog(ids.map((id) => ({ id }))),
    };
  });
  const act = { run, busy, onFailure: setFailure };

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

  return (
    <div className="space-y-6 pb-16 sm:pb-0">
      <NutritionNav />
      {day === undefined ? (
        <>
          <h1 className="text-2xl font-semibold tracking-tight">Nutrição</h1>
          {query.isError ? (
            <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-danger/30 bg-danger/10 p-4 text-sm text-danger">
              <p>Não foi possível abrir este dia.</p>
              <Button size="sm" variant="outline" onClick={() => { query.refetch().catch(() => undefined); }}>Tentar de novo</Button>
              {wanted === undefined ? null : <Button size="sm" variant="outline" onClick={() => setParams({})}>Abrir hoje</Button>}
            </div>
          ) : <p role="status" className="text-sm text-muted">Abrindo o dia…</p>}
        </>
      ) : (
        <>
          <header className="flex flex-wrap items-center gap-x-4 gap-y-3">
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl" data-testid="nutrition-day-title">
              {day.localDay === day.today ? 'Hoje' : capital(dayText(day.localDay, { weekday: 'long' }))}
            </h1>
            <div className="flex items-center">
              <Button variant="ghost" size="icon" className="size-10" aria-label="Dia anterior" data-testid="day-previous" onClick={() => open(shiftDay(day.localDay, -1))}><ChevronLeft /></Button>
              <DayField
                className="w-32 text-center"
                data-testid="day-pick"
                aria-label="Dia"
                max={day.today}
                value={day.localDay}
                onChange={(event) => {
                  if (event.target.value !== '' && event.target.value <= day.today) open(event.target.value);
                }}
              />
              <Button variant="ghost" size="icon" className="size-10" aria-label="Próximo dia" data-testid="day-next" disabled={day.localDay >= day.today} onClick={() => open(shiftDay(day.localDay, 1))}><ChevronRight /></Button>
            </div>
            {day.localDay === day.today ? null : <Button variant="secondary" size="sm" data-testid="day-today" onClick={() => setParams({})}>Ir para hoje</Button>}
            <div className="ml-auto flex gap-2">
              <Button variant="outline" aria-label="Copiar de outro dia" className="px-3 sm:px-4" data-testid="day-copy" onClick={() => setCopying(true)}>
                <CopyPlus />
                <span className="hidden sm:inline">Copiar dia</span>
              </Button>
              <Button className="hidden sm:inline-flex" data-testid="nutrition-start" aria-keyshortcuts="r" title="Atalho: R" onClick={() => start()}>
                <Plus />
                Registrar
              </Button>
            </div>
          </header>
          {failure === null ? null : <p role="alert" data-testid="nutrition-failure" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{failure}</p>}
          <div className="grid items-start gap-6 xl:grid-cols-[1fr_20rem]" aria-busy={query.isPlaceholderData}>
            <div className="min-w-0 space-y-6">
              <MealTable
                key={`table-${day.localDay}`}
                meals={tableOfDay(day)}
                now={isToday ? slotNow() : null}
                energy={day.consumed.calories}
                target={day.target?.calories ?? null}
                stateNames={{ logged: 'No diário', planned: 'Planejado, ainda não comido' }}
                empty={(
                  <>
                    <h2 className="text-2xl font-bold tracking-tight">O prato deste dia está vazio</h2>
                    <Button data-testid="meal-table-start" onClick={() => start()}>
                      <Plus />
                      {`Pôr ${mealNames[isToday ? slotNow() : 'breakfast'].toLowerCase()} no prato`}
                    </Button>
                  </>
                )}
                actions={({ slot, state, gone: missing }) => (slot === null ? null : (
                  <>
                    {state === 'planned' ? (
                      <Button data-testid="meal-table-eat" disabled={busy || missing.length > 0} onClick={() => eat(slot)}>
                        <Check />
                        Comi este prato
                      </Button>
                    ) : null}
                    <Button variant="outline" data-testid="meal-table-add" onClick={() => start(slot, state === 'planned')}>
                      {state === 'planned' ? 'Comi outra coisa' : 'Pôr mais no prato'}
                    </Button>
                  </>
                ))}
              />
              <Balance day={day} />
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
              <CheckIn key={`check-in-${day.localDay}`} day={day} act={act} />
            </div>
            <Rail day={day} act={act} onOpen={open} />
          </div>
          <DietShortcut />
          <Notice of="own" />
          <Button size="lg" className="glow fixed bottom-20 right-4 z-30 rounded-full sm:hidden" data-testid="nutrition-start-mobile" onClick={() => start()}>
            <Plus />
            Registrar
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

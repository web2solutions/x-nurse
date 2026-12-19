import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import {
  ChevronLeft, ChevronRight, CopyPlus, Plus,
} from 'lucide-react';
import { mealSlots, type MealSlot } from '@x-nurse/contracts';
import {
  Button, Dialog, Disclaimer, Field, Input, Select, ToastViewport, Toasts,
} from '@x-nurse/ui';
import { api } from '../../api';
import { NutritionNav, nutritionNotice } from '../nutrition-hooks';
import {
  dayText, dayWithout, shiftDay, slotNow,
} from './amounts';
import { Balance } from './balance';
import { CheckIn } from './check-in';
import { mealNames } from './copy';
import { Logger } from './logger';
import { Meals } from './meals';
import { Rail } from './rail';
import { useNutritionDay, useRun, useUndoableDelete } from './use-nutrition';
import { DietShortcut } from './diets';

const dayPattern = /^\d{4}-\d{2}-\d{2}$/u;

const clock = () => new Date().toTimeString().slice(0, 5);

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
            {(id) => <Input id={id} type="date" required data-testid="copy-from" value={from} onChange={(event) => setFrom(event.target.value)} />}
          </Field>
          <Field label="O que copiar">
            {(id) => (
              <Select id={id} data-testid="copy-slot" value={slot} onChange={(event) => setSlot(event.target.value as MealSlot | '')}>
                <option value="">O dia inteiro</option>
                {mealSlots.map((one) => <option key={one} value={one}>{mealNames[one]}</option>)}
              </Select>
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
    }).then(() => `${mealNames[slot]} registrado como planejado`)).then(setFailure).catch(() => undefined);
  };
  const reopen = (slot: MealSlot) => {
    run((token) => api.reopenPlannedMeal(token, day!.localDay, slot).then(() => undefined))
      .then(setFailure).catch(() => undefined);
  };
  const copy = (fromDay: string, mealSlot: MealSlot | null) => run(async (token) => {
    const { logged, skipped } = await api.copyDiary(token, {
      fromDay, toDay: day!.localDay, mealSlot,
    });
    const copied = logged === 1 ? '1 alimento copiado' : `${logged} alimentos copiados`;
    return skipped.length === 0 ? copied : `${copied}. Fora do catálogo: ${skipped.join(', ')}`;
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
    <div className="space-y-6 pb-16 lg:pb-0">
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
            <div className="flex min-w-0 items-center sm:gap-1">
              <Button variant="ghost" size="icon" aria-label="Dia anterior" data-testid="day-previous" onClick={() => open(shiftDay(day.localDay, -1))}><ChevronLeft /></Button>
              <div className="relative min-w-0 rounded-lg px-1 text-center focus-within:outline-2 focus-within:outline-focus sm:min-w-56">
                <h1 className="text-xl font-semibold tracking-tight sm:text-2xl" data-testid="nutrition-day-title">
                  {day.localDay === day.today ? 'Hoje' : capital(dayText(day.localDay, { weekday: 'long' }))}
                </h1>
                <p className="text-sm text-muted">{dayText(day.localDay, { day: 'numeric', month: 'long', year: 'numeric' })}</p>
                <input
                  type="date"
                  aria-label="Escolher o dia"
                  data-testid="day-pick"
                  max={day.today}
                  value={day.localDay}
                  onClick={(event) => {
                    if ('showPicker' in event.currentTarget) event.currentTarget.showPicker();
                  }}
                  onChange={(event) => {
                    if (event.target.value !== '' && event.target.value <= day.today) open(event.target.value);
                  }}
                  className="absolute inset-0 size-full cursor-pointer opacity-0"
                />
              </div>
              <Button variant="ghost" size="icon" aria-label="Próximo dia" data-testid="day-next" disabled={day.localDay >= day.today} onClick={() => open(shiftDay(day.localDay, 1))}><ChevronRight /></Button>
            </div>
            {day.localDay === day.today ? null : <Button variant="secondary" size="sm" data-testid="day-today" onClick={() => setParams({})}>Ir para hoje</Button>}
            <div className="ml-auto flex gap-2">
              <Button variant="outline" aria-label="Copiar de outro dia" className="px-3 sm:px-4" data-testid="day-copy" onClick={() => setCopying(true)}>
                <CopyPlus />
                <span className="hidden sm:inline">Copiar dia</span>
              </Button>
              <Button className="hidden lg:inline-flex" data-testid="nutrition-start" aria-keyshortcuts="r" title="Atalho: R" onClick={() => start()}>
                <Plus />
                Registrar
              </Button>
            </div>
          </header>
          {failure === null ? null : <p role="alert" data-testid="nutrition-failure" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{failure}</p>}
          <div className="grid items-start gap-6 xl:grid-cols-[1fr_20rem]" aria-busy={query.isPlaceholderData}>
            <div className="min-w-0 space-y-6">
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
              <CheckIn key={day.localDay} day={day} act={act} />
            </div>
            <Rail day={day} act={act} onOpen={open} />
          </div>
          <DietShortcut />
          <Disclaimer>{`${nutritionNotice.label}. ${nutritionNotice.notice}`}</Disclaimer>
          <Button size="lg" className="glow fixed bottom-20 right-4 z-30 rounded-full lg:hidden" data-testid="nutrition-start-mobile" onClick={() => start()}>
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

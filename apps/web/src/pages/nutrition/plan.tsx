import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { ChevronLeft, ChevronRight, CopyPlus } from 'lucide-react';
import type { MealSlot } from '@x-nurse/contracts';
import {
  Button, Disclaimer, ToastViewport, Toasts,
} from '@x-nurse/ui';
import { NutritionNav, nutritionNotice } from '../nutrition-hooks';
import { dayText, shiftDay } from './amounts';
import { PlanAdjust } from './plan-adjust';
import { PlanCopy } from './plan-copy';
import { adherenceText, nextWeekPairs } from './plan-data';
import { PlanDayPanel } from './plan-day';
import { PlanMealEditor } from './plan-meal';
import { Shopping } from './plan-shopping';
import { PlanWeek } from './plan-week';
import { usePlan, useRun } from './use-nutrition';

const dayPattern = /^\d{4}-\d{2}-\d{2}$/u;

type Open =
  | { view: 'meal'; day: string; slot: MealSlot }
  | { view: 'copy-day' | 'copy-week' | 'adjust' };

const short = (day: string) => dayText(day, { day: 'numeric', month: 'short' });

/** The week to come: meals, totals against the target, shopping, and adherence (014/FR-041). */
export function NutritionPlanPage() {
  const [params, setParams] = useSearchParams();
  const asked = params.get('dia');
  const wanted = asked !== null && dayPattern.test(asked) ? asked : undefined;
  const query = usePlan(wanted);
  const toasts = useMemo(() => new Toasts(), []);
  const { run, busy } = useRun(toasts);
  const [open, setOpen] = useState<Open | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const view = query.data;
  const go = (day: string) => {
    setFailure(null);
    setParams(day === view?.today ? {} : { dia: day }, { replace: true });
  };
  if (view === undefined) {
    return (
      <div className="space-y-6">
        <NutritionNav />
        <h1 className="text-2xl font-semibold tracking-tight">Plano da semana</h1>
        {query.isError ? (
          <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-danger/30 bg-danger/10 p-4 text-sm text-danger">
            <p>Não foi possível abrir o plano.</p>
            <Button size="sm" variant="outline" onClick={() => { query.refetch().catch(() => undefined); }}>Tentar de novo</Button>
            {wanted === undefined ? null : <Button size="sm" variant="outline" onClick={() => setParams({})}>Abrir esta semana</Button>}
          </div>
        ) : <p role="status" className="text-sm text-muted">Abrindo o plano…</p>}
      </div>
    );
  }
  const { days, today, adherence } = view;
  const monday = days[0]!.localDay;
  // While another week loads, the one on the screen keeps a day of its own chosen.
  const day = days.find(({ localDay }) => localDay === (wanted ?? today)) ?? days[0]!;
  const close = () => setOpen(null);
  const thisWeek = days.some(({ localDay }) => localDay === today);
  const edited = open?.view === 'meal' ? days.find(({ localDay }) => localDay === open.day) : undefined;
  return (
    <div className="space-y-6">
      <NutritionNav />
      <header className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="icon" aria-label="Semana anterior" data-testid="plan-previous" onClick={() => go(shiftDay(monday, -7))}><ChevronLeft /></Button>
          <div className="min-w-44 text-center">
            <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">Plano da semana</h1>
            <p className="text-sm text-muted" data-testid="plan-range">{`${short(monday)} a ${short(days[6]!.localDay)}`}</p>
          </div>
          <Button variant="ghost" size="icon" aria-label="Próxima semana" data-testid="plan-next" onClick={() => go(shiftDay(monday, 7))}><ChevronRight /></Button>
        </div>
        {thisWeek ? null : <Button variant="secondary" size="sm" onClick={() => go(today)}>Ir para hoje</Button>}
        <p className="text-sm sm:ml-auto" data-testid="plan-adherence">
          <span className="text-lg font-semibold tabular-nums">{adherenceText(adherence)}</span>
          <span className="block text-xs text-muted">{`refeições comidas como planejado, ${adherence.days} dias até ontem`}</span>
        </p>
        {nextWeekPairs(days, today).length === 0 ? null : (
          <Button variant="outline" data-testid="plan-copy-week" onClick={() => setOpen({ view: 'copy-week' })}>
            <CopyPlus />
            Repetir na próxima
          </Button>
        )}
      </header>
      {failure === null ? null : <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{failure}</p>}
      <div aria-busy={query.isPlaceholderData} className="space-y-6">
        <PlanWeek
          days={days}
          today={today}
          chosen={day.localDay}
          onChoose={go}
          onEdit={(localDay, slot) => setOpen({ view: 'meal', day: localDay, slot })}
        />
        <PlanDayPanel
          day={day}
          today={today}
          onEdit={(slot) => setOpen({ view: 'meal', day: day.localDay, slot })}
          onCopy={() => setOpen({ view: 'copy-day' })}
          onAdjust={() => setOpen({ view: 'adjust' })}
        />
        <Shopping lines={view.shopping} week={monday} run={run} onFailure={setFailure} />
      </div>
      <Disclaimer>{`${nutritionNotice.label}. ${nutritionNotice.notice}`}</Disclaimer>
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

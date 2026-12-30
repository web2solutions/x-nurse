import {
  useEffect, useId, useMemo, useState, useSyncExternalStore,
} from 'react';
import { Link, useSearchParams } from 'react-router';
import {
  ChevronLeft, ChevronRight, Download, Printer, Ruler,
} from 'lucide-react';
import { evolutionPresets, type EvolutionView } from '@x-nurse/contracts';
import {
  Button, Card, Tabs, ToastViewport, Toasts, activeNow, buttonVariants, cn,
} from '@x-nurse/ui';
import { DayField } from '../../fields';
import { formatKg, formatNumber } from '../../format';
import { NutritionNav } from '../nutrition-hooks';
import { dayText, shiftDay } from './amounts';
import {
  DataTable, Legend, LineChart, seriesColors,
} from './chart';
import { evolutionCopy } from './copy';
import { BodyPart } from './evolution-body';
import {
  dayCount, dayStatus, evolutionCsv, labSeries, marksOf, photosOf, pointAt, shortDay, type Mark,
} from './evolution-data';
import { LabsPart } from './evolution-labs';
import { Choice, signed } from './evolution-parts';
import { QualityPart } from './evolution-quality';
import { EvolutionRail, markIcons, markText } from './evolution-rail';
import { EvolutionReport } from './evolution-report';
import { TargetPart } from './evolution-target';
import { ResultAnswer } from './result-answer';
import { adherenceText } from './plan-data';
import {
  useEvolution, useHealthBooks, useNutritionDay, useRun, type RangeQuery,
} from './use-nutrition';
import { Notice } from './notice';
import { say, spoken, spokenTree } from '../../say';

const parts = spokenTree([
  { id: 'corpo', label: 'Corpo' },
  { id: 'meta', label: 'Meta' },
  { id: 'qualidade', label: 'Qualidade da dieta' },
  { id: 'exames', label: 'Exames' },
  { id: 'marcas', label: 'Marcas' },
] as const);

type Part = (typeof parts)[number]['id'];

const presetNames: Record<number, string> = spoken({
  7: '7 dias', 30: '30 dias', 90: '90 dias', 365: '1 ano',
});

const isDay = (text: string | null): text is string => /^\d{4}-\d{2}-\d{2}$/u.test(text ?? '');

/** The address keeps the range, so a reload or a shared link opens the same screen. */
function rangeFrom(params: URLSearchParams): RangeQuery {
  const from = params.get('de');
  const to = params.get('ate');
  if (isDay(from) && isDay(to)) {
    return { from, to };
  }
  const days = Number(params.get('dias'));
  return { days: evolutionPresets.find((preset) => preset === days) ?? 30 };
}

function Tile({
  label, value, hint, before, testId, className, empty = false,
}: {
  /** Nothing was recorded, so the tile does not speak as loud as a number. */
  empty?: boolean;
  className?: string;
  label: string;
  value: string;
  hint: string;
  before: string | null;
  testId: string;
}) {
  // Nothing recorded in either period: no card, so a new member does not read a wall of blanks.
  if (empty && before === null) {
    return null;
  }
  return (
    <Card className={cn('p-4', className)} data-testid={testId}>
      <p className="text-sm text-muted">{label}</p>
      <p className={cn('mt-1 whitespace-nowrap tabular-nums', empty ? 'text-base text-subtle' : 'text-2xl font-semibold tracking-tight')}>{value}</p>
      <p className="text-xs text-muted">{hint}</p>
      {before === null ? null : <p className="mt-2 border-t border-border pt-2 text-xs text-muted" data-testid={`${testId}-before`}>{`${say('Período anterior: ')}${before}`}</p>}
    </Card>
  );
}

type Summary = EvolutionView['summary'];

const weightText = ({ weight }: Summary) => (weight === null ? say('sem peso') : formatKg(weight.last.weightKg));
const waistText = ({ waistCm }: Summary) => (waistCm === null ? say('sem medida') : `${formatNumber(waistCm.last)} cm`);
const insideText = ({ adherence }: Summary) => (
  adherence.compared === 0 ? say('ainda sem dias') : `${adherence.inside} ${say('de')} ${adherence.compared}`
);
const planText = ({ plan }: Summary) => adherenceText(plan);
const energyText = ({ intake }: Summary) => (intake.mean === null ? say('sem registro') : `${formatNumber(intake.mean.calories, 0)} kcal`);

function Tiles({ view }: { view: EvolutionView }) {
  const { summary, previous } = view;
  const { weight, waistCm, intake } = summary;
  // Today is still open, so it is not a day of the mean (029/FR-052).
  const ended = summary.totalDays - (summary.to >= view.today ? 1 : 0);
  const only = view.weights.at(-1);
  const lone = weight === null && only !== undefined;
  const noChange = lone ? say('Mais um peso mostra a mudança') : say('Registre em Progresso');
  const earlier = (text: (one: Summary) => string) => (previous === null ? null : text(previous));
  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(8.5rem,1fr))] gap-3 empty:hidden">
      <Tile testId="tile-weight" label={say('Peso')} value={lone ? formatKg(only.weightKg) : weightText(summary)} empty={weight === null && !lone} before={earlier(weightText)} hint={weight === null ? noChange : `${signed(weight.changeKg)} ${say('kg em')} ${weight.spanDays} ${say('dias')}`} />
      <Tile testId="tile-waist" label={say('Cintura')} value={waistText(summary)} empty={waistCm === null} before={earlier(waistText)} hint={waistCm === null ? say('Registre em Medidas') : `${signed(waistCm.last - waistCm.first)} ${say('cm no período')}`} />
      <Tile testId="tile-inside" label={say('Dentro da faixa')} value={insideText(summary)} empty={summary.adherence.compared === 0} before={earlier(insideText)} hint={summary.adherence.compared === 0 ? say('Conta dias completos, com registro e meta') : say('dias com registro e meta')} />
      <Tile testId="tile-energy" label={say('Energia por dia')} value={energyText(summary)} empty={intake.mean === null} before={earlier(energyText)} hint={`${say('média de')} ${intake.days} ${say('de')} ${ended} ${say('dias')}`} />
      <Tile testId="tile-plan" label={say('Plano seguido')} value={planText(summary)} empty={summary.plan.planned === 0} before={earlier(planText)} hint={say('refeições planejadas, sem contar hoje')} />
    </div>
  );
}

/** Marks too close to be pressed apart share one button that walks through their days. */
function MarkRow({
  view, marks, chosen, onChoose,
}: {
  view: EvolutionView; marks: readonly Mark[]; chosen: string; onChoose: (day: string) => void;
}) {
  const { from, totalDays } = view.summary;
  const near = Math.ceil(totalDays * 0.14);
  const groups = marks.reduce<Mark[][]>((all, mark) => {
    const last = all.at(-1);
    if (last !== undefined && dayCount(last[0]!.localDay, mark.localDay) - 1 < near) {
      last.push(mark);
      return all;
    }
    return [...all, [mark]];
  }, []);
  return (
    <div className="relative ml-11 h-8" data-testid="mark-row">
      {groups.map((group) => {
        const days = [...new Set(group.map(({ localDay }) => localDay))];
        const next = days[(days.indexOf(chosen) + 1) % days.length]!;
        const Icon = markIcons[group[0]!.kind];
        const at = totalDays === 1 ? 50 : ((dayCount(from, days[0]!) - 1) / (totalDays - 1)) * 100;
        const spokenMarks = group
          .map((mark) => `${shortDay(mark.localDay)}, ${markText(mark)}`)
          .join('; ');
        return (
          <button
            key={days[0]}
            type="button"
            aria-label={`${say('Marcos: ')}${spokenMarks}`}
            title={spokenMarks}
            onClick={() => onChoose(next)}
            className={cn(
              'absolute top-0.5 flex h-7 min-w-7 -translate-x-1/2 items-center justify-center gap-1 rounded-full border bg-elevated px-1.5 text-xs tabular-nums hover:border-foreground [&_svg]:size-3.5',
              days.includes(chosen) ? 'border-foreground' : 'border-input',
            )}
            style={{ left: `${at}%` }}
          >
            <Icon aria-hidden />
            {group.length > 1 ? group.length : null}
          </button>
        );
      })}
    </div>
  );
}

function Timeline({
  view, marks, chosen, onChoose,
}: {
  view: EvolutionView; marks: readonly Mark[]; chosen: string; onChoose: (day: string) => void;
}) {
  const { summary } = view;
  const recorded = view.weights.map((one) => ({ day: one.localDay, value: one.weightKg }));
  const averaged = view.weights.map((one) => ({ day: one.localDay, value: one.mean7 }));
  const day = view.days.find(({ localDay }) => localDay === chosen)!;
  const weight = pointAt(recorded, chosen);
  const series = [
    {
      name: say('Peso'), color: seriesColors[0], points: recorded, dots: true,
    },
    { name: say('Média de 7 dias'), color: seriesColors[1], points: averaged },
  ];
  const facts = [
    weight === undefined ? say('sem peso até este dia') : `${formatKg(weight.value)}${weight.day === chosen ? '' : ` ${say('em')} ${shortDay(weight.day)}`}`,
    day.intake === null ? evolutionCopy.unlogged : `${formatNumber(day.intake.calories, 0)} kcal`,
    ...(day.target === null ? [] : [`${say('meta')} ${formatNumber(day.target.calories, 0)} kcal`]),
    ...(day.intake === null || day.target === null
      ? []
      : [evolutionCopy.status[dayStatus(day, view.today)]]),
    ...marks.filter(({ localDay }) => localDay === chosen).map(markText),
  ].join(', ');
  const named = dayText(chosen, { weekday: 'long', day: 'numeric', month: 'long' });
  return (
    <Card className="p-4 sm:p-5">
      <section aria-label={say('Linha do tempo')} className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <div className="flex min-w-0 items-center gap-1">
            <Button variant="ghost" size="icon" aria-label={say('Dia anterior na linha do tempo')} disabled={chosen <= summary.from} onClick={() => onChoose(shiftDay(chosen, -1))}><ChevronLeft /></Button>
            <div className="min-w-0" data-testid="chosen-day" data-day={chosen}>
              <p className="text-sm font-semibold first-letter:uppercase">{named}</p>
              <p className="text-xs text-muted">{facts}</p>
            </div>
            <Button variant="ghost" size="icon" aria-label={say('Próximo dia na linha do tempo')} disabled={chosen >= summary.to} onClick={() => onChoose(shiftDay(chosen, 1))}><ChevronRight /></Button>
          </div>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          {recorded.length === 0 ? null : <Legend items={series} />}
          <Link
            to={`${'/nutricao?dia='}${chosen}`}
            data-testid="open-day"
            className="rounded-lg border border-input px-3 py-1.5 text-sm font-medium hover:bg-elevated"
          >
            {say('Abrir dia')}
          </Link>
          </div>
        </div>
        <LineChart
          label={say('Dia escolhido na linha do tempo')}
          slider={`${named}: ${facts}`}
          range={summary}
          series={recorded.length === 0 ? [] : series}
          reference={recorded.length === 0 || view.weightGoal === null ? undefined : { name: say('Peso-alvo'), value: view.weightGoal.weightKg }}
          chosen={chosen}
          onChoose={onChoose}
          format={(value) => formatKg(value)}
          className={recorded.length === 0 ? 'h-10' : 'h-28'}
        />
        {marks.length === 0 ? null : (
          <MarkRow view={view} marks={marks} chosen={chosen} onChoose={onChoose} />
        )}
      </section>
    </Card>
  );
}

/** Both dates are sent together, and only when the range is one the server accepts. */
function DateRange({
  from, to, today, onApply,
}: {
  from: string; to: string; today: string; onApply: (from: string, to: string) => void;
}) {
  const id = useId();
  const [start, setStart] = useState(from);
  const [end, setEnd] = useState(to);
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <form
      className="flex w-full flex-wrap items-end gap-2"
      data-testid="range-form"
      onSubmit={(event) => {
        event.preventDefault();
        const days = dayCount(start, end);
        if (days < 1) {
          setProblem(say('O primeiro dia vem antes do último.'));
        } else if (days > 365) {
          setProblem(say('Escolha até 365 dias.'));
        } else {
          setProblem(null);
          onApply(start, end);
        }
      }}
    >
      <label htmlFor={`${id}-from`} className="text-xs text-muted">
        {say('De')}
        <DayField id={`${id}-from`} required max={today} value={start} data-testid="range-from" onChange={(event) => setStart(event.target.value)} />
      </label>
      <label htmlFor={`${id}-to`} className="text-xs text-muted">
        {say('Até')}
        <DayField id={`${id}-to`} required max={today} value={end} data-testid="range-to" onChange={(event) => setEnd(event.target.value)} />
      </label>
      <Button type="submit" variant="secondary">{say('Aplicar')}</Button>
      {problem === null ? null : <p role="alert" className="w-full text-sm text-danger">{problem}</p>}
    </form>
  );
}

function download(view: EvolutionView) {
  const url = URL.createObjectURL(new Blob([evolutionCsv(view)], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `evolucao-${view.summary.from}-${view.summary.to}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

const wide = () => window.matchMedia('(min-width: 80rem)');

function watchWide(changed: () => void) {
  const query = wide();
  query.addEventListener('change', changed);
  return () => query.removeEventListener('change', changed);
}

/** The marks have room beside the parts; on a smaller screen they are one of the tabs. */
const useRailBeside = () => useSyncExternalStore(watchWide, () => wide().matches);

/** Body, target, diet quality, and lab results of a range on one timeline (014/FR-020). */
export function NutritionEvolutionPage() {
  // The choices live here and the address follows them. The router updates in a transition, so
  // reading them back from it would lose a key pressed while a range is still rendering.
  const [address, setAddress] = useSearchParams();
  const [params, setParams] = useState(address);
  useEffect(() => {
    setAddress(params, { replace: true, preventScrollReset: true });
  }, [params]);
  const range = rangeFrom(params);
  const compare = params.get('comparar') === '1';
  const beside = useRailBeside();
  const asked: Part = parts.find(({ id }) => id === params.get('parte'))?.id ?? 'corpo';
  const part = beside && asked === 'marcas' ? 'corpo' : asked;
  const query = useEvolution(range, compare);
  const { progress, labs } = useHealthBooks();
  const toasts = useMemo(() => new Toasts(activeNow), []);
  const { run, busy } = useRun(toasts);
  const [dating, setDating] = useState('from' in range);

  const view = query.data;
  const wanted = params.get('dia');
  const inRange = view !== undefined && isDay(wanted)
    && wanted >= view.summary.from && wanted <= view.summary.to;
  const chosen = inRange ? wanted : view?.summary.to;
  const day = useNutritionDay(chosen);

  const put = (changes: Record<string, string | null>) => setParams((current) => {
    const next = new URLSearchParams(current);
    Object.entries(changes).forEach(([key, value]) => {
      if (value === null) next.delete(key);
      else next.set(key, value);
    });
    return next;
  });
  const choose = (one: string) => put({ dia: one });

  const photos = photosOf(progress.data);
  const results = labs.data?.results ?? [];
  const marks = view === undefined ? [] : marksOf(view, photos, results);
  const shared = { view: view!, chosen: chosen!, onChoose: choose };
  const book = part === 'corpo' ? progress : labs;
  const unread = (part === 'corpo' || part === 'exames') && book.isError;

  return (
    <>
      <div className="space-y-6 print:hidden">
        <NutritionNav />
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{say('Resultado')}</h1>
            {view === undefined ? null : (
              <p className="text-sm text-muted" data-testid="evolution-range">
                {`${dayText(view.summary.from, { day: 'numeric', month: 'long', year: 'numeric' })}${say(' a ')}${dayText(view.summary.to, { day: 'numeric', month: 'long', year: 'numeric' })}`}
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <Link to="/nutricao/avaliacao?parte=medidas" className={buttonVariants()} data-testid="open-measures">
              <Ruler />
              {say('Medidas')}
            </Link>
            <Button variant="outline" disabled={view === undefined || view.days.every(({ intake }) => intake === null)} data-testid="evolution-csv" onClick={() => download(view!)}>
              <Download />
              {say('Baixar CSV')}
            </Button>
            <Button variant="outline" disabled={view === undefined} data-testid="evolution-print" onClick={() => window.print()}>
              <Printer />
              {say('Imprimir')}
            </Button>
          </div>
        </header>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          <Choice
            label={say('Período')}
            name="range"
            value={dating ? 'dates' : String('days' in range ? range.days : 'dates')}
            options={[...evolutionPresets.map((days) => ({ id: String(days), label: presetNames[days]! })), { id: 'dates', label: say('Datas') }]}
            onChange={(id) => {
              setDating(id === 'dates');
              if (id !== 'dates') put({ dias: id, de: null, ate: null });
            }}
          />
          <label className="flex min-h-10 cursor-pointer items-center gap-2 text-sm">
            <input type="checkbox" className="tick size-5" data-testid="compare" checked={compare} onChange={(event) => put({ comparar: event.target.checked ? '1' : null })} />
            {say('Comparar com o período anterior')}
          </label>
          {dating && view !== undefined ? (
            <DateRange
              key={`${view.summary.from} ${view.summary.to}`}
              from={view.summary.from}
              to={view.summary.to}
              today={view.today}
              onApply={(from, to) => put({ de: from, ate: to, dias: null })}
            />
          ) : null}
        </div>
        {query.isError ? (
          <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-danger/30 bg-danger/10 p-4 text-sm text-danger">
            <p>{say('Não foi possível abrir este período.')}</p>
            <Button size="sm" variant="outline" onClick={() => { query.refetch().catch(() => undefined); }}>{say('Tentar de novo')}</Button>
            <Button size="sm" variant="outline" onClick={() => { setDating(false); setParams(new URLSearchParams()); }}>{say('Abrir 30 dias')}</Button>
          </div>
        ) : null}
        {view === undefined && !query.isError ? <p role="status" className="text-sm text-muted">{say('Abrindo a evolução…')}</p> : null}
        {view === undefined || chosen === undefined ? null : (
          <div className={cn('space-y-6 transition-opacity', query.isPlaceholderData && 'opacity-60')} aria-busy={query.isPlaceholderData}>
            <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
              <div className="min-w-0 space-y-6">
                <ResultAnswer view={view} run={run} busy={busy} />
                {/* Above the tabs, so the chosen day stays in sight in every part (029/FR-051). */}
                <div className="z-20 bg-background lg:sticky lg:top-16 lg:py-2 [@media(max-height:720px)]:static">
                  <Timeline view={view} marks={marks} chosen={chosen} onChoose={choose} />
                </div>
                <Tabs
                  label={say('Partes da evolução')}
                  tabs={parts.filter((one) => !beside || one.id !== 'marcas')}
                  value={part}
                  onChange={(id) => put({ parte: id })}
                />
                {part === 'marcas' ? (
                  <EvolutionRail {...shared} marks={marks} run={run} busy={busy} />
                ) : (
                  <>
                    {part === 'corpo' || part === 'meta' ? <Tiles view={view} /> : null}
                    {view.weights.length === 0 || part !== 'corpo' ? null : (
                      <DataTable
                        caption={say('Peso do período')}
                        label={say('Ver pesos em tabela')}
                        head={[say('Dia'), say('Peso'), say('Média de 7 dias')]}
                        rows={view.weights.map((one) => [
                          dayText(one.localDay, { dateStyle: 'short' }), formatKg(one.weightKg), formatKg(one.mean7),
                        ])}
                      />
                    )}
                    {unread ? (
                      <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-danger/30 bg-danger/10 p-4 text-sm text-danger">
                        <p>{part === 'corpo' ? say('Não foi possível ler as fotos.') : say('Não foi possível ler os exames.')}</p>
                        <Button size="sm" variant="outline" onClick={() => { book.refetch().catch(() => undefined); }}>{say('Tentar de novo')}</Button>
                      </div>
                    ) : null}
                    {part === 'corpo' ? <BodyPart {...shared} photos={photos} /> : null}
                    {part === 'meta' ? <TargetPart {...shared} waterGoal={day.data?.water.goalMl ?? null} /> : null}
                    {part === 'qualidade' ? <QualityPart {...shared} day={day.data} /> : null}
                    {part === 'exames' ? <LabsPart {...shared} results={results} /> : null}
                  </>
                )}
              </div>
              {beside ? <EvolutionRail {...shared} marks={marks} run={run} busy={busy} /> : null}
            </div>
            <Notice of={'own'} />
          </div>
        )}
        <ToastViewport toasts={toasts} />
      </div>
      {view === undefined ? null : (
        <EvolutionReport
          view={view}
          marks={marks}
          labs={labSeries(results, view.summary.from, view.summary.to)}
        />
      )}
    </>
  );
}

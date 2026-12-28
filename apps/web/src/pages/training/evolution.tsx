import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import {
  Activity, Gauge, Scale, TrendingDown, TrendingUp, Trophy,
} from 'lucide-react';
import {
  trainerPeriods, type EvolutionBody, type FactView,
} from '@x-nurse/contracts';
import {
  Card, PageHeader, Tabs,
} from '@x-nurse/ui';
import { api } from '../../api';
import { Skeleton } from '../../skeletons';
import {
  ColumnChart, DataTable, Legend, LineChart, seriesColors,
} from '../nutrition/chart';
import { kg, useToken } from '../training-hooks';
import {
  Chips, Figure, TrainerNav, muscleText, useCatalog, LoadFailed,
  Tile, recordText, useHashScroll,
} from './kit';
import { say, spoken, spokenTree } from '../../say';
import { FormatLocale } from '../../format';

const periodName: Record<(typeof trainerPeriods)[number], string> = spoken({
  4: '4 semanas', 12: '12 semanas', 26: '6 meses', 52: '1 ano',
});
const isPeriod = (value: number): value is (typeof trainerPeriods)[number] => (
  trainerPeriods.some((period) => period === value)
);
const parts = spokenTree([{ id: 'evolucao', label: 'Evolução' }, { id: 'performance', label: 'Performance' }] as const);
type Part = (typeof parts)[number]['id'];

const short = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString(
  FormatLocale.tag(),
  { day: '2-digit', month: '2-digit', timeZone: 'UTC' },
);
const number = (value: number, digits = 0) => value.toLocaleString(
  FormatLocale.tag(),
  { maximumFractionDigits: digits },
);
const tons = (value: number) => (value >= 1000 ? `${number(value / 1000, 1)} t` : kg(value));

/** Strength over time for one exercise: the Epley estimate and the best load per session. */
export function StrengthChart({ trends, period }: {
  trends: EvolutionBody['trends'];
  period: { from: string; to: string };
}) {
  const token = useToken();
  const { byName } = useCatalog(token);
  const ranked = [...trends].sort((left, right) => right.points.length - left.points.length);
  const [picked, setPicked] = useState<string | null>(null);
  const trend = ranked.find((one) => one.exerciseName === picked) ?? ranked[0];
  const [chosen, setChosen] = useState(period.to);
  if (!trend) {
    return <p className="text-sm text-muted" data-testid="strength-empty">{say('Sem séries de trabalho no período. Conclua um treino e a curva de força começa aqui.')}</p>;
  }
  const estimate = trend.points.map((point) => ({ day: point.localDay, value: point.estimateKg }));
  const best = trend.points.map((point) => ({ day: point.localDay, value: point.bestLoadKg }));
  return (
    <div className="space-y-3" data-testid="strength-chart">
      <Chips label={say('Exercício')} testId="trend" options={ranked.slice(0, 8).map((one) => ({ id: one.exerciseName, name: one.exerciseName }))} value={trend.exerciseName} onChange={setPicked} />
      <div className="flex items-center gap-3">
        <Figure entry={byName(trend.exerciseName)} className="h-12 w-12 shrink-0" still />
        <p className="text-sm">{say('Melhor estimativa no período:')} <strong className="tabular-nums">{kg(trend.bestEstimateKg)}</strong></p>
      </div>
      <Legend items={[{ name: say('1RM estimado'), color: seriesColors[0] }, { name: say('Melhor carga'), color: seriesColors[1] }]} />
      <LineChart
        label={`${say('Força em ')}${trend.exerciseName}`}
        range={period}
        series={[
          {
            name: say('1RM estimado'), color: seriesColors[0], points: estimate, dots: true,
          },
          {
            name: say('Melhor carga'), color: seriesColors[1], points: best, dots: true,
          },
        ]}
        chosen={chosen}
        onChoose={setChosen}
        format={(value) => kg(value)}
        className="h-56"
      />
      <DataTable
        caption={`${say('Força em ')}${trend.exerciseName}`}
        testId="strength-table"
        head={[say('Dia'), say('1RM estimado'), say('Melhor carga')]}
        rows={trend.points.map((point) => [
          short(point.localDay), kg(point.estimateKg), kg(point.bestLoadKg),
        ])}
      />
    </div>
  );
}

/** Weekly columns with the plan or goal line drawn over them. */
function WeekColumns({
  view, value, target, format, color, caption, testId,
}: {
  view: EvolutionBody;
  value: (row: EvolutionBody['weeks'][number]) => number | null;
  target: number | null;
  format: (value: number) => string;
  color: string;
  caption: string;
  testId: string;
}) {
  const every = Math.max(1, Math.ceil(view.weeks.length / 8));
  return (
    <div className="space-y-2" data-testid={testId}>
      <ColumnChart
        columns={view.weeks.map((row) => {
          const amount = value(row);
          return {
            key: row.weekStart,
            label: short(row.weekStart),
            spoken: `${say('Semana de ')}${short(row.weekStart)}: ${amount === null ? say('sem treino') : format(amount)}`,
            value: amount,
            target,
          };
        })}
        color={color}
        format={format}
        every={every}
      />
      <DataTable
        caption={caption}
        head={[say('Semana'), caption]}
        rows={view.weeks.map((row) => {
          const amount = value(row);
          return [short(row.weekStart), amount === null ? say('sem treino') : format(amount)];
        })}
      />
    </div>
  );
}

/** Mean weekly sets per muscle against the range the goal aims at (016/FR-015). */
function MuscleSets({ view }: { view: EvolutionBody }) {
  const trained = view.weeks.filter((row) => row.setsByMuscle !== null);
  const means = Object.keys(muscleText).map((muscle) => ({
    muscle,
    sets: trained.length === 0 ? 0 : trained.reduce(
      (sum, row) => sum + (row.setsByMuscle?.[muscle] ?? 0),
      0,
    ) / trained.length,
  }));
  const range = view.weeklySetRange;
  const top = Math.max(range?.high ?? 0, ...means.map(({ sets }) => sets), 1);
  return (
    <div className="space-y-2" data-testid="muscle-sets">
      {range ? <p className="text-xs text-muted">{say('Faixa da meta:')} {range.low} a {range.high} {say('séries por semana. A faixa clara mostra onde ela fica.')}</p> : null}
      <ul className="space-y-2">
        {means.map(({ muscle, sets }) => (
          <li key={muscle} className="grid grid-cols-[6rem_1fr_3rem] items-center gap-2 text-sm">
            <span>{muscleText[muscle]}</span>
            <span className="relative h-4 rounded bg-elevated" aria-hidden>
              {range ? <span className="absolute inset-y-0 rounded bg-primary/15" style={{ left: `${(range.low / top) * 100}%`, width: `${((range.high - range.low) / top) * 100}%` }} /> : null}
              <span className="absolute inset-y-1 left-0 rounded" style={{ width: `${(sets / top) * 100}%`, background: seriesColors[2] }} />
            </span>
            <span className="text-right font-mono tabular-nums">{number(sets, 1)}</span>
          </li>
        ))}
      </ul>
      <DataTable caption={say('Séries por semana por músculo')} head={[say('Músculo'), say('Média por semana')]} rows={means.map(({ muscle, sets }) => [muscleText[muscle] ?? muscle, number(sets, 1)])} />
    </div>
  );
}

function BodyWeight({ view }: { view: EvolutionBody }) {
  const [chosen, setChosen] = useState(view.period.to);
  if (view.bodyWeight.length === 0) {
    return <p className="text-sm text-muted">{say('Sem peso registrado no período. Registre o peso em Ajustes e ele aparece aqui.')}</p>;
  }
  return (
    <div className="space-y-2" data-testid="body-weight">
      <LineChart
        label={say('Peso corporal')}
        range={view.period}
        series={[{
          name: say('Peso'), color: seriesColors[3], points: view.bodyWeight.map((one) => ({ day: one.localDay, value: one.weightKg })), dots: true,
        }]}
        chosen={chosen}
        onChoose={setChosen}
        format={(value) => kg(value)}
        className="h-44"
      />
      <DataTable caption={say('Peso corporal')} head={[say('Dia'), say('Peso')]} rows={view.bodyWeight.map((one) => [short(one.localDay), kg(one.weightKg)])} />
    </div>
  );
}

/** What one computed fact says, with its number and reason, and a labeled suggestion. */
function factText(fact: FactView): { title: string; detail: string; suggestion: string | null; tone: 'up' | 'down' | 'even' } {
  switch (fact.kind) {
    case 'plateau':
      return {
        title: `${fact.exerciseName}: ${fact.sessions}${say(' sessões sem subir')}`,
        detail: `${say('O 1RM estimado parou em ')}${kg(fact.bestKg)}.`,
        suggestion: say('Sugestão calculada: troque por uma variação do mesmo movimento ou faça uma semana mais leve.'),
        tone: 'even',
      };
    case 'regression':
      return {
        title: `${fact.exerciseName}: ${number(fact.dropPercent, 1)}${say('% abaixo do seu melhor')}`,
        detail: `${say('Última estimativa ')}${kg(fact.latestKg)}${say(', melhor ')}${kg(fact.bestKg)}.`,
        suggestion: say('Sugestão calculada: reveja o descanso entre os treinos e volte a carga um passo.'),
        tone: 'down',
      };
    case 'balance':
      return {
        title: fact.uneven ? say('Equilíbrio entre movimentos fora da faixa') : say('Movimentos equilibrados'),
        detail: `${say('Empurrar ')}${fact.push}${say(' e puxar ')}${fact.pull}${say(' séries; superiores ')}${fact.upper}${say(' e inferiores ')}${fact.lower}.`,
        suggestion: fact.uneven ? say('Sugestão calculada: acrescente séries ao lado com menos volume.') : null,
        tone: fact.uneven ? 'down' : 'up',
      };
    case 'below-range':
      return {
        title: `${muscleText[fact.muscle] ?? fact.muscle}${say(': abaixo da faixa da meta')}`,
        detail: `${say('Média de ')}${number(fact.meanSets, 1)}${say(' séries por semana; a meta começa em ')}${fact.low}.`,
        suggestion: say('Sugestão calculada: some uma série por semana a um exercício deste músculo.'),
        tone: 'down',
      };
    default:
      return {
        title: `${say('Consistência de ')}${fact.percent}%`,
        detail: `${fact.done} de ${fact.planned}${say(' treinos planejados no período.')}`,
        suggestion: fact.percent < 75 ? say('Sugestão calculada: um plano com menos dias pode caber melhor na sua semana.') : null,
        tone: fact.percent >= 75 ? 'up' : 'down',
      };
  }
}

function Performance({ weeks }: { weeks: (typeof trainerPeriods)[number] }) {
  const token = useToken();
  const facts = useQuery({
    queryKey: ['trainer-performance', token, weeks],
    queryFn: () => api.trainerPerformance(token, weeks),
  });
  if (facts.isPending) return <Skeleton className="h-64 rounded-xl" />;
  if (facts.isError) {
    return <LoadFailed testId="facts-error" what={say('a análise')} onRetry={() => { void facts.refetch(); }} />;
  }
  if (!facts.data.length) {
    return <p className="text-sm text-muted" data-testid="facts-empty">{say('Ainda não há dados suficientes no período. Com alguns treinos concluídos a análise aparece aqui.')}</p>;
  }
  return (
    <div className="space-y-3">
      <ul className="grid gap-3 md:grid-cols-2" data-testid="facts">
        {facts.data.map((fact) => {
          const text = factText(fact);
          const Icon = text.tone === 'up' ? TrendingUp : TrendingDown;
          return (
            <li key={`${fact.kind}-${text.title}`} data-testid={`fact-${fact.kind}`}>
              <Card className="h-full space-y-1 p-4">
                <p className="flex items-center gap-2 font-semibold">
                  {text.tone === 'even' ? <Activity className="size-4 text-warning" aria-hidden /> : <Icon className={text.tone === 'up' ? 'size-4 text-success' : 'size-4 text-danger'} aria-hidden />}
                  {text.title}
                </p>
                <p className="text-sm text-muted">{text.detail}</p>
                {text.suggestion ? <p className="text-sm">{text.suggestion}</p> : null}
              </Card>
            </li>
          );
        })}
      </ul>
      <p className="text-xs text-muted">{say('Fatos calculados a partir dos seus treinos. As sugestões de carga são estimativas. Ainda não foram aceitas como prescrição. Não são diagnóstico.')}</p>
    </div>
  );
}

/** Evolução and performance over a chosen period (016/FR-015..FR-017). */
export function TrainingEvolutionPage() {
  const token = useToken();
  const [params, setParams] = useSearchParams();
  const asked = Number(params.get('semanas') ?? 12);
  const weeks = isPeriod(asked) ? asked : 12;
  const part: Part = params.get('parte') === 'performance' ? 'performance' : 'evolucao';
  const put = (patch: Record<string, string>) => {
    setParams({ semanas: String(weeks), parte: part, ...patch }, { replace: true });
  };
  const evolution = useQuery({
    queryKey: ['trainer-evolution', token, weeks],
    queryFn: () => api.trainerEvolution(token, weeks),
  });
  const view = evolution.data;
  useHashScroll(Boolean(view));
  const adherence = view?.plannedPerWeek && view.means.sessions !== null
    ? Math.round((view.means.sessions / view.plannedPerWeek) * 100)
    : null;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <TrainerNav />
      <PageHeader title={say('Evolução')} description={view ? `${short(view.period.from)} a ${short(view.period.to)}` : say('Carregando…')} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Chips label={say('Período')} testId="period" options={trainerPeriods.map((id) => ({ id, name: periodName[id] }))} value={weeks} onChange={(id) => put({ semanas: String(id) })} />
        <Tabs label={say('Partes da evolução')} tabs={[...parts]} value={part} onChange={(id) => put({ parte: id })} />
      </div>
      {part === 'performance' ? <Performance weeks={weeks} /> : null}
      {part === 'evolucao' && evolution.isPending ? <Skeleton className="h-96 rounded-xl" /> : null}
      {part === 'evolucao' && evolution.isError ? (
        <LoadFailed testId="evolution-error" what={say('a evolução')} onRetry={() => { void evolution.refetch(); }} />
      ) : null}
      {part === 'evolucao' && view ? (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Tile testId="mean-sessions" icon={<Activity />} label={say('treinos por semana (média)')} value={view.means.sessions === null ? '—' : number(view.means.sessions, 1)} />
            <Tile testId="mean-tonnage" icon={<Scale />} label={say('tonelagem por semana (média)')} value={view.means.tonnageKg === null ? '—' : tons(view.means.tonnageKg)} />
            <Tile testId="mean-rpe" icon={<Gauge />} label={say('RPE médio')} value={view.means.meanRpe === null ? '—' : number(view.means.meanRpe, 1)} />
            <Tile testId="adherence" icon={<Trophy />} label={say('adesão ao plano')} value={adherence === null ? '—' : `${adherence}%`} />
          </div>
          <Card className="space-y-3 p-4">
            <h2 className="font-semibold">{say('Força')}</h2>
            <StrengthChart key={weeks} trends={view.trends} period={view.period} />
          </Card>
          <div className="grid gap-4 lg:grid-cols-2">
            <Card className="scroll-mt-20 space-y-3 p-4" id="consistencia">
              <h2 className="font-semibold">{say('Treinos por semana')}</h2>
              <WeekColumns view={view} value={(row) => (row.sessions === 0 ? null : row.sessions)} target={view.plannedPerWeek} format={(value) => number(value)} color={seriesColors[0]} caption={say('Treinos')} testId="sessions-chart" />
            </Card>
            <Card className="space-y-3 p-4">
              <h2 className="font-semibold">{say('Tonelagem por semana')}</h2>
              <WeekColumns view={view} value={(row) => row.tonnageKg} target={null} format={tons} color={seriesColors[1]} caption={say('Tonelagem')} testId="tonnage-chart" />
            </Card>
            <Card className="space-y-3 p-4">
              <h2 className="font-semibold">{say('Séries por músculo')}</h2>
              <MuscleSets view={view} />
            </Card>
            <Card className="space-y-3 p-4">
              <h2 className="font-semibold">{say('RPE médio por semana')}</h2>
              <WeekColumns view={view} value={(row) => row.meanRpe} target={null} format={(value) => number(value, 1)} color={seriesColors[4]} caption={say('RPE médio')} testId="rpe-chart" />
            </Card>
            <Card className="space-y-3 p-4">
              <h2 className="font-semibold">{say('Peso corporal')}</h2>
              <BodyWeight key={weeks} view={view} />
            </Card>
            <Card className="space-y-3 p-4">
              <h2 className="flex items-center gap-2 font-semibold"><Trophy className="size-4 text-warning" aria-hidden /> {say('Recordes no período')}</h2>
              {view.records.length === 0 ? <p className="text-sm text-muted">{say('Nenhum recorde novo no período.')}</p> : (
                <ol className="space-y-1.5 text-sm" data-testid="records-timeline">
                  {view.records.map((record) => (
                    <li key={`${record.localDay}-${record.exerciseName}`} className="flex justify-between gap-2">
                      <span><span className="text-muted">{short(record.localDay)}</span> · {record.exerciseName}</span>
                      <span className="font-mono tabular-nums">{recordText(record)}</span>
                    </li>
                  ))}
                </ol>
              )}
            </Card>
          </div>
        </div>
      ) : null}
    </div>
  );
}

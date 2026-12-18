import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router';
import {
  Check, Flame, Play, Sparkles, Trophy,
} from 'lucide-react';
import {
  Badge, Button, Card, PageHeader, cn,
} from '@x-nurse/ui';
import { api } from '../../api';
import { ListEmpty } from '../../empty';
import { Skeleton } from '../../skeletons';
import { kg, useToken } from '../training-hooks';
import {
  Figure, TrainerNav, clock, goalText, reps, useCatalog, LoadFailed,
} from './kit';

const weekday = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString('pt-BR', { weekday: 'short', timeZone: 'UTC' }).replace('.', '');
const dayMonth = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'UTC' });

/** Team programs and the member's own routines, kept below the plan (007/FR-001, FR-002). */
function ProgramsAndRoutines() {
  const token = useToken();
  const go = useNavigate();
  const queryClient = useQueryClient();
  const { byName } = useCatalog(token);
  const programs = useQuery({ queryKey: ['training-programs', token], queryFn: () => api.trainingPrograms(token) });
  const routines = useQuery({ queryKey: ['training-routines', token], queryFn: () => api.trainingRoutines(token) });
  const start = useMutation({
    mutationFn: (programId: string) => api.startProgram(token, programId),
    onSuccess: async (routine) => {
      await queryClient.invalidateQueries({ queryKey: ['training-routines', token] });
      go(`/treinos/rotinas/${routine.id}`);
    },
  });
  type RowLine = { exerciseName: string; setCount: number; repLow: number; repHigh: number };
  const lineRow = (line: RowLine, key: string) => (
    <li key={key} className="flex items-center gap-3">
      <Figure entry={byName(line.exerciseName)} className="h-12 w-12 shrink-0" still />
      <div className="min-w-0">
        <p className="truncate font-medium">{line.exerciseName}</p>
        <p className="font-mono text-xs tabular-nums text-muted">{line.setCount} × {reps(line.repLow, line.repHigh)}</p>
      </div>
    </li>
  );
  const routineList = () => {
    if (routines.isPending) return <Skeleton className="h-32 rounded-xl" />;
    if (routines.isError) {
      return <LoadFailed testId="routines-error" what="as rotinas" onRetry={() => { void routines.refetch(); }} />;
    }
    if (!routines.data?.length) {
      return (
        <ListEmpty
          testId="empty-routines"
          variant="treino"
          title="Nenhuma rotina própria"
          description="Comece por um programa da equipe ou monte uma rotina escolhendo exercícios do catálogo."
        />
      );
    }
    return (
      <ul className="grid gap-3 md:grid-cols-2">
        {routines.data.map((routine) => (
          <li key={routine.id}>
            <Link to={`/treinos/rotinas/${routine.id}`} data-testid={`routine-${routine.id}`}>
              <Card className="h-full p-4 transition-colors hover:border-primary/40">
                <h3 className="font-semibold">{routine.title}</h3>
                <p className="text-xs text-muted">{routine.days.length} {routine.days.length === 1 ? 'dia' : 'dias'}</p>
                <ul className="mt-3 space-y-2">
                  {routine.days[0]?.lines.slice(0, 3).map((line) => lineRow(line, line.id))}
                </ul>
              </Card>
            </Link>
          </li>
        ))}
      </ul>
    );
  };
  return (
    <>
      <section aria-labelledby="programs-title" className="space-y-3">
        <h2 id="programs-title" className="text-lg font-semibold">Programas da equipe</h2>
        {start.isError ? <p role="alert" className="text-sm text-danger">Não foi possível começar o programa.</p> : null}
        {programs.isPending ? <Skeleton className="h-40 rounded-xl" /> : null}
        {programs.data?.length === 0 ? (
          <ListEmpty testId="empty-programs" variant="treino" title="Nenhum programa publicado" description="Quando a equipe publicar programas, eles aparecem aqui com os dias e exercícios de cada um." />
        ) : null}
        <div className="grid gap-3 md:grid-cols-2">
          {programs.data?.map((program) => (
            <Card key={program.id} className="space-y-3 p-4" data-testid={`program-${program.id}`}>
              <h3 className="font-semibold">{program.title}</h3>
              {program.days.map((day) => (
                <div key={day.label} className="space-y-2">
                  <p className="text-sm font-medium">{day.label}</p>
                  <ul className="space-y-2">{day.lines.map((line) => lineRow(line, `${day.label}-${line.exerciseName}`))}</ul>
                </div>
              ))}
              <Button variant="outline" data-testid={`start-program-${program.id}`} disabled={start.isPending} onClick={() => start.mutate(program.id)}>
                Começar este programa
              </Button>
            </Card>
          ))}
        </div>
      </section>
      <section aria-labelledby="routines-title" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 id="routines-title" className="text-lg font-semibold">Suas rotinas</h2>
          <Button variant="outline" data-testid="new-routine" onClick={() => go('/treinos/rotinas/nova')}>Nova rotina</Button>
        </div>
        {routineList()}
      </section>
    </>
  );
}

/**
 * Today (016/FR-010): the next day of the plan with its drawings, the week, the streak, and the
 * latest records, with one button to start.
 */
export function TrainingPage() {
  const token = useToken();
  const go = useNavigate();
  const { byName } = useCatalog(token);
  const today = useQuery({ queryKey: ['trainer-today', token], queryFn: () => api.trainerToday(token) });
  const open = useMutation({
    mutationFn: (routineDayId?: string) => api.openTrainingSession(
      token,
      routineDayId ? { routineDayId } : {},
    ),
    onSuccess: (session) => go(`/treinos/sessao/${session.id}`),
  });
  const { data } = today;
  const first = data?.next?.lines[0];

  const hero = () => {
    if (today.isPending) return <Skeleton className="h-72 rounded-2xl" />;
    if (today.isError) {
      return <LoadFailed testId="today-error" what="o treino de hoje" onRetry={() => { void today.refetch(); }} />;
    }
    if (!data?.plan || !data.next) {
      return (
        <Card className="grid items-center gap-6 overflow-hidden p-6 md:grid-cols-[1fr_16rem]" data-testid="today-no-plan">
          <div className="space-y-3">
            <p className="text-sm font-medium text-primary-text">Personal trainer</p>
            <h2 className="text-2xl font-semibold">Um plano feito para a sua meta</h2>
            <p className="text-muted">Cinco toques: meta, dias, tempo, equipamento e nível. O app monta a semana, ilustra cada exercício e acompanha a sua evolução.</p>
            <Button size="lg" data-testid="start-wizard" onClick={() => go('/treinos/novo-plano')}><Sparkles /> Montar meu plano</Button>
          </div>
          <Figure entry={byName('Agachamento')} className="h-48 w-full" />
        </Card>
      );
    }
    return (
      <Card className="grid gap-6 overflow-hidden p-6 md:grid-cols-[1fr_18rem]" data-testid="today-next">
        <div className="min-w-0 space-y-4">
          <div>
            <p className="text-sm font-medium text-primary-text">{data.plan.title} · {goalText[data.plan.answers.goal].name}</p>
            <h2 className="text-2xl font-semibold" data-testid="today-day">{data.next.label}</h2>
          </div>
          <ol className="space-y-2">
            {data.next.lines.map((line, at) => (
              <li key={line.id} className="flex items-center gap-3">
                <span className="w-5 text-right font-mono text-xs text-subtle">{at + 1}</span>
                <span className="min-w-0 flex-1 truncate">{line.exerciseName}</span>
                <span className="font-mono text-xs tabular-nums text-muted">
                  {line.setCount} × {reps(line.repLow, line.repHigh)}
                  {line.targetLoadKg !== null ? ` · ${kg(line.targetLoadKg)}` : ''}
                  {line.restSeconds !== null ? ` · ${clock(line.restSeconds)}` : ''}
                </span>
              </li>
            ))}
          </ol>
          <Button size="lg" data-testid="start-today" disabled={open.isPending} onClick={() => open.mutate(data.next!.id)}>
            <Play /> Começar treino
          </Button>
        </div>
        <Figure entry={first ? byName(first.exerciseName) : undefined} className="h-56 w-full" />
      </Card>
    );
  };

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      <TrainerNav />
      <PageHeader
        title="Treinos"
        actions={(
          <Button variant="outline" data-testid="start-blank-session" onClick={() => open.mutate(undefined)} disabled={open.isPending}>
            <Play /> Treino livre
          </Button>
        )}
      />
      {hero()}
      {data ? (
        <div className="grid gap-4 md:grid-cols-[2fr_1fr]">
          <Card className="p-4" data-testid="today-week">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold">Esta semana</h2>
              {data.plan ? (
                <span className="font-mono text-sm tabular-nums" data-testid="week-count">
                  {data.doneThisWeek} de {data.plan.answers.daysPerWeek}
                </span>
              ) : null}
            </div>
            <ol className="mt-3 grid grid-cols-7 gap-1">
              {data.week.map((day) => (
                <li key={day.localDay} className="flex flex-col items-center gap-1 text-xs" aria-label={`${weekday(day.localDay)} ${dayMonth(day.localDay)}: ${day.done ? 'treinou' : 'sem treino'}`}>
                  <span className="text-muted">{weekday(day.localDay)}</span>
                  <span className={cn('flex size-9 items-center justify-center rounded-full border', day.done ? 'border-primary bg-primary text-primary-foreground' : 'border-border')}>
                    {day.done ? <Check className="size-4" aria-hidden /> : dayMonth(day.localDay).slice(0, 2)}
                  </span>
                </li>
              ))}
            </ol>
          </Card>
          <Card className="flex flex-col justify-center gap-1 p-4" data-testid="today-streak">
            <Flame className="size-6 text-warning" aria-hidden />
            <p className="text-3xl font-semibold tabular-nums">{data.streakWeeks}</p>
            <p className="text-sm text-muted">{data.streakWeeks === 1 ? 'semana seguida' : 'semanas seguidas'} cumprindo o plano</p>
          </Card>
        </div>
      ) : null}
      {data?.records.length ? (
        <section aria-labelledby="records-title" className="space-y-3">
          <h2 id="records-title" className="flex items-center gap-2 text-lg font-semibold"><Trophy className="size-5 text-warning" aria-hidden /> Recordes recentes</h2>
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3" data-testid="today-records">
            {data.records.map((record) => (
              <li key={`${record.localDay}-${record.exerciseName}`}>
                <Card className="flex items-center gap-3 p-3">
                  <Figure entry={byName(record.exerciseName)} className="h-12 w-12 shrink-0" still />
                  <div className="min-w-0">
                    <p className="truncate font-medium">{record.exerciseName}</p>
                    <p className="text-xs text-muted">{dayMonth(record.localDay)} · <Badge variant="outline">1RM estimado {kg(record.estimateKg)}</Badge></p>
                  </div>
                </Card>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <ProgramsAndRoutines />
    </div>
  );
}

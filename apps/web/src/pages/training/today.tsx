import { useMutation, useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router';
import {
  Check, ChevronRight, Flame, Play, Sparkles, Trophy, X,
} from 'lucide-react';
import type { TodayViewBody } from '@x-nurse/contracts';
import {
  Badge, Button, Card, PageHeader, cn,
} from '@x-nurse/ui';
import { api } from '../../api';
import { ListEmpty } from '../../empty';
import { Skeleton } from '../../skeletons';
import { kg, useToken } from '../training-hooks';
import {
  Figure, TrainerNav, clock, dayName, goalText, originText, recordText, reps, useCatalog,
  weekdayText, LoadFailed,
} from './kit';
import { say, spoken } from '../../say';

type WeekDayView = TodayViewBody['week'][number];

/**
 * Team programs (007/FR-001, 016/FR-023): each card names its days and exercise count and opens
 * the program's full page, where the member can make it the active plan.
 */
function TeamPrograms() {
  const token = useToken();
  const programs = useQuery({ queryKey: ['training-programs', token], queryFn: () => api.trainingPrograms(token) });
  const { byName } = useCatalog(token);
  const list = () => {
    if (programs.isPending) return <Skeleton className="h-40 rounded-xl" />;
    if (programs.isError) {
      return <LoadFailed testId="programs-error" what={say('os programas')} onRetry={() => { void programs.refetch(); }} />;
    }
    if (!programs.data.length) {
      return <ListEmpty testId="empty-programs" variant="treino" title={say('Nenhum programa publicado')} description={say('Quando a equipe publicar programas, eles aparecem aqui com os dias e exercícios de cada um.')} />;
    }
    return (
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {programs.data.map((program) => {
          const exercises = program.days.reduce((sum, day) => sum + day.lines.length, 0);
          const lead = program.days[0]?.lines[0]?.exerciseName;
          return (
            <li key={program.id}>
              <Link to={`/treinos/programas/${program.id}`} data-testid={`program-${program.id}`} className="block h-full rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
                <Card className="flex h-full flex-col gap-3 p-4 transition-colors hover:border-primary/40">
                  <Figure entry={lead ? byName(lead) : undefined} className="h-28 w-full" still />
                  <h3 className="font-semibold">{program.title}</h3>
                  <p className="text-sm text-muted">
                    {program.days.length} {program.days.length === 1 ? 'dia' : 'dias'} · {exercises} {say('exercícios')}
                  </p>
                  <p className="mt-auto flex items-center gap-1 text-sm font-medium text-primary-text">{say('Ver programa')} <ChevronRight className="size-4" aria-hidden /></p>
                </Card>
              </Link>
            </li>
          );
        })}
      </ul>
    );
  };
  return (
    <section aria-labelledby="programs-title" id="programas" className="scroll-mt-20 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="programs-title" className="text-lg font-semibold">{say('Programas da equipe')}</h2>
        <Link to="/treinos/planos" className="text-sm font-medium text-primary-text hover:underline" data-testid="my-plans-link">{say('Meus planos')}</Link>
      </div>
      {list()}
    </section>
  );
}

const statusText: Record<WeekDayView['status'], string> = spoken({
  done: 'treino feito',
  planned: 'treino planejado',
  missed: 'treino perdido',
  rest: 'descanso',
});

/** Where a day of the week leads (016/FR-025): what was done, or the plan to train. */
const dayLink = (day: WeekDayView): string => (
  day.status === 'done' ? `${'/treinos/historico?dia='}${day.localDay}` : '/treinos/plano'
);

/**
 * Today (016/FR-010, FR-022, FR-025): today's workout or the next one on a rest day, the real
 * week with today, done, planned and missed days, the streak, and honest records; every widget
 * opens where its numbers come from.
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
      return <LoadFailed testId="today-error" what={say('o treino de hoje')} onRetry={() => { void today.refetch(); }} />;
    }
    if (!data?.plan) {
      return (
        <Card className="grid items-center gap-6 overflow-hidden p-6 md:grid-cols-[1fr_16rem]" data-testid="today-no-plan">
          <div className="space-y-3">
            <p className="text-sm font-medium text-primary-text">{say('Personal trainer')}</p>
            <h2 className="text-2xl font-semibold">{say('Um plano feito para a sua meta')}</h2>
            <p className="text-muted">{say('Cinco toques: meta, dias, tempo, equipamento e nível. O app monta a semana, ilustra cada exercício e acompanha a sua evolução.')}</p>
            <div className="flex flex-wrap gap-2">
              <Button size="lg" data-testid="start-wizard" onClick={() => go('/treinos/novo-plano')}><Sparkles /> {say('Montar meu plano')}</Button>
              <Button size="lg" variant="outline" onClick={() => go('/treinos/planos')} data-testid="open-plans">{say('Meus planos')}</Button>
            </div>
          </div>
          <Figure entry={byName(say('Agachamento'))} className="h-48 w-full" />
        </Card>
      );
    }
    if (!data.next) {
      return (
        <Card className="space-y-3 p-6" data-testid="today-empty-plan">
          <p className="text-sm font-medium text-primary-text">{data.plan.title}</p>
          <h2 className="text-2xl font-semibold">{say('Este plano ainda não tem exercícios')}</h2>
          <p className="text-muted">{say('Abra o plano para escolher os exercícios de cada dia, ou troque de plano.')}</p>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => go(data.plan?.origin === 'own' ? `/treinos/rotinas/${data.plan.id}` : '/treinos/plano')}>{say('Abrir o plano')}</Button>
            <Button variant="outline" onClick={() => go('/treinos/planos')}>{say('Trocar de plano')}</Button>
          </div>
        </Card>
      );
    }
    const goal = data.plan.answers
      ? goalText[data.plan.answers.goal].name
      : originText[data.plan.origin];
    const heading = () => {
      if (data.trainsToday) return `${say('Hoje: ')}${data.next!.label}`;
      if (data.trainedToday) return say('Treino de hoje feito');
      return say('Hoje é descanso');
    };
    return (
      <Card className="grid gap-6 overflow-hidden p-6 md:grid-cols-[1fr_18rem]" data-testid="today-next">
        <div className="min-w-0 space-y-4">
          <div>
            <p className="text-sm font-medium text-primary-text">
              <Link to="/treinos/plano" className="hover:underline" data-testid="today-plan-link">{data.plan.title}</Link> · {goal}
            </p>
            <h2 className="text-2xl font-semibold" data-testid="today-day">{heading()}</h2>
            {!data.trainsToday && data.nextOn ? (
              <p className="text-muted" data-testid="today-next-on">{say('Próximo treino:')} {dayName(data.nextOn)} · {data.next.label}</p>
            ) : null}
          </div>
          <ol className="space-y-2">
            {data.next.lines.map((line, at) => {
              const entry = byName(line.exerciseName);
              return (
                <li key={line.id} className="flex items-start gap-3">
                  <span className="w-5 text-right font-mono text-xs text-subtle">{at + 1}</span>
                  {entry ? (
                    <Link to={`/treinos/exercicios/${entry.slug}`} className="min-w-0 flex-1 break-words hover:underline">{line.exerciseName}</Link>
                  ) : <span className="min-w-0 flex-1 break-words">{line.exerciseName}</span>}
                  <span className="shrink-0 pt-0.5 font-mono text-xs tabular-nums text-muted">
                    {line.setCount} × {reps(line.repLow, line.repHigh)}
                    {line.targetLoadKg !== null ? ` · ${kg(line.targetLoadKg)}` : ''}
                    {line.restSeconds !== null ? ` · ${clock(line.restSeconds)}` : ''}
                  </span>
                </li>
              );
            })}
          </ol>
          <div className="flex flex-wrap gap-2">
            <Button size="lg" variant={data.trainsToday ? 'default' : 'outline'} data-testid="start-today" disabled={open.isPending} onClick={() => open.mutate(data.next!.id)}>
              <Play /> {data.trainsToday ? say('Começar treino') : say('Adiantar este treino')}
            </Button>
          </div>
          {open.isError ? <p role="alert" className="text-sm text-danger">{say('Não foi possível abrir o treino. Tente de novo.')}</p> : null}
        </div>
        <Figure entry={first ? byName(first.exerciseName) : undefined} className="h-56 w-full" />
      </Card>
    );
  };

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      <TrainerNav />
      <PageHeader
        title={say('Treinos')}
        actions={(
          <Button variant="outline" data-testid="start-blank-session" onClick={() => open.mutate(undefined)} disabled={open.isPending}>
            <Play /> {say('Treino livre')}
          </Button>
        )}
      />
      {hero()}
      {data ? (
        <div className="grid gap-4 md:grid-cols-[2fr_1fr]">
          <Card className="p-4" data-testid="today-week">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-semibold">{say('Esta semana')}</h2>
              {data.plan ? (
                <Link to="/treinos/plano" className="font-mono text-sm tabular-nums hover:underline" data-testid="week-count" aria-label={`${data.doneThisWeek} de ${data.plannedThisWeek}${say(' treinos feitos nesta semana; abrir o plano')}`}>
                  {data.doneThisWeek} {'de'} {data.plannedThisWeek}
                </Link>
              ) : null}
            </div>
            <ol className="mt-3 grid grid-cols-7 gap-1">
              {data.week.map((day) => (
                <li key={day.localDay}>
                  <Link
                    to={dayLink(day)}
                    data-testid={`week-day-${day.localDay}`}
                    data-status={day.status}
                    aria-current={day.today ? 'date' : undefined}
                    aria-label={`${dayName(day.localDay)}${day.today ? say(' (hoje)') : ''}: ${statusText[day.status]}`}
                    className="flex flex-col items-center gap-1 rounded-lg py-1 text-xs hover:bg-elevated focus-visible:outline-2 focus-visible:outline-primary"
                  >
                    <span className={cn('text-muted', day.today && 'font-semibold text-foreground')}>{day.today ? 'hoje' : weekdayText[day.weekday]}</span>
                    <span
                      className={cn(
                        'flex size-9 items-center justify-center rounded-full border-2 font-mono tabular-nums',
                        day.status === 'done' && 'border-primary bg-primary text-primary-foreground',
                        day.status === 'planned' && 'border-dashed border-primary text-primary-text',
                        day.status === 'missed' && 'border-danger/60 text-danger',
                        day.status === 'rest' && 'border-transparent text-subtle',
                        day.today && 'ring-2 ring-foreground ring-offset-2 ring-offset-surface',
                      )}
                    >
                      {day.status === 'done' ? <Check className="size-4" aria-hidden /> : null}
                      {day.status === 'missed' ? <X className="size-4" aria-hidden /> : null}
                      {day.status === 'planned' || day.status === 'rest' ? day.localDay.slice(8, 10) : null}
                    </span>
                  </Link>
                </li>
              ))}
            </ol>
            <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted" aria-label={say('Legenda')}>
              <li className="flex items-center gap-1"><span className="size-3 rounded-full bg-primary" aria-hidden /> {'feito'}</li>
              <li className="flex items-center gap-1"><span className="size-3 rounded-full border-2 border-dashed border-primary" aria-hidden /> {'planejado'}</li>
              <li className="flex items-center gap-1"><X className="size-3 text-danger" aria-hidden /> {'perdido'}</li>
              <li className="flex items-center gap-1"><span className="size-3 rounded-full border border-border" aria-hidden /> {'descanso'}</li>
            </ul>
          </Card>
          <Link to="/treinos/evolucao#consistencia" data-testid="today-streak" className="block rounded-xl focus-visible:outline-2 focus-visible:outline-primary">
            <Card className="flex h-full flex-col justify-center gap-1 p-4 transition-colors hover:border-primary/40">
              <Flame className="size-6 text-warning" aria-hidden />
              <p className="text-3xl font-semibold tabular-nums">{data.streakWeeks}</p>
              <p className="text-sm text-muted">{data.streakWeeks === 1 ? say('semana seguida') : say('semanas seguidas')} {say('cumprindo o plano')}</p>
              <p className="flex items-center gap-1 text-sm font-medium text-primary-text">{say('Ver consistência')} <ChevronRight className="size-4" aria-hidden /></p>
            </Card>
          </Link>
        </div>
      ) : null}
      {data?.records.length ? (
        <section aria-labelledby="records-title" className="space-y-3">
          <h2 id="records-title" className="flex items-center gap-2 text-lg font-semibold"><Trophy className="size-5 text-warning" aria-hidden /> {say('Recordes recentes')}</h2>
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3" data-testid="today-records">
            {data.records.map((record) => {
              const entry = byName(record.exerciseName);
              return (
                <li key={`${record.localDay}-${record.exerciseName}`}>
                  <Link to={entry ? `/treinos/exercicios/${entry.slug}${'#historico'}` : '/treinos/evolucao'} className="block rounded-xl focus-visible:outline-2 focus-visible:outline-primary" data-testid={`record-${entry?.slug ?? record.exerciseName}`}>
                    <Card className="flex items-center gap-3 p-3 transition-colors hover:border-primary/40">
                      <Figure entry={entry} className="h-12 w-12 shrink-0" still />
                      <div className="min-w-0 space-y-1">
                        <p className="truncate font-medium">{record.exerciseName}</p>
                        <Badge variant="outline">{recordText(record)}</Badge>
                        <p className="text-xs text-muted">{dayName(record.localDay)}</p>
                      </div>
                    </Card>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
      <TeamPrograms />
    </div>
  );
}

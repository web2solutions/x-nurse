import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router';
import {
  Activity, Archive, CalendarCheck, Dumbbell, PenLine, Scale, Trophy,
} from 'lucide-react';
import {
  Badge, Button, Card, PageHeader, buttonVariants,
} from '@x-nurse/ui';
import { api } from '../../api';
import { ListEmpty } from '../../empty';
import { formatDay, FormatLocale } from '../../format';
import { Skeleton } from '../../skeletons';
import { ColumnChart, DataTable, seriesColors } from '../nutrition/chart';
import { kg, useToken } from '../training-hooks';
import { StrengthChart } from './evolution';
import {
  Figure, Tile, TrainerNav, goalText, muscleText, originText, recordText, useCatalog, weekdayText,
  LoadFailed,
} from './kit';
import {
  ArchiveDialog, SwitchDialog, adherenceOf, stretchText, usePlanRefresh, usePlans,
} from './plans';
import { say } from '../../say';

const tons = (value: number): string => (value >= 1000 ? `${(value / 1000).toLocaleString(FormatLocale.tag(), { maximumFractionDigits: 1 })} t` : kg(value));

/**
 * One plan's statistics (016/FR-021, AC-021.1), for the active plan and for old ones alike: the
 * stretch it was active, sessions done against planned with adherence per week, tonnage, work
 * sets per muscle, strength per exercise, and the records set while it was active.
 */
export function TrainingPlanStatsPage() {
  const token = useToken();
  const { id = '' } = useParams();
  const { byName } = useCatalog(token);
  const refresh = usePlanRefresh();
  const plans = usePlans();
  const [switching, setSwitching] = useState(false);
  const stats = useQuery({
    queryKey: ['trainer-plan-stats', token, id],
    queryFn: () => api.trainerPlanStats(token, id),
  });
  const routine = useQuery({
    queryKey: ['training-routine', token, id],
    queryFn: () => api.trainingRoutine(token, id),
  });
  const activate = useMutation({
    mutationFn: () => api.activateTrainerPlan(token, id),
    onSuccess: async () => {
      setSwitching(false);
      await refresh();
    },
  });
  const [archiving, setArchiving] = useState(false);
  const archive = useMutation({
    mutationFn: () => api.archiveTrainerPlan(token, id),
    onSuccess: async () => {
      setArchiving(false);
      await refresh();
    },
  });
  const view = stats.data;
  const active = plans.data?.find((plan) => plan.active) ?? null;

  const body = () => {
    if (stats.isPending) return <Skeleton className="h-96 rounded-xl" />;
    if (stats.isError) {
      return <LoadFailed testId="plan-stats-error" what={say('as estatísticas do plano')} onRetry={() => { void stats.refetch(); }} />;
    }
    const { plan } = stats.data;
    const adherence = adherenceOf(plan);
    const muscles = Object.entries(stats.data.setsByMuscle)
      .sort((left, right) => right[1] - left[1]);
    const topMuscle = Math.max(1, ...muscles.map(([, sets]) => sets));
    const created = plan.createdAt.slice(0, 10);
    const period = { from: plan.firstDay ?? created, to: plan.lastDay ?? created };
    return (
      <div className="space-y-6">
        <Card className="flex flex-wrap items-center gap-3 p-4" data-testid="plan-stats-head">
          {plan.active ? <Badge variant="success">{say('Ativo')}</Badge> : null}
          {plan.archivedAt ? <Badge variant="outline">{say('Arquivado')}</Badge> : null}
          <Badge variant="outline">{plan.answers ? goalText[plan.answers.goal].name : originText[plan.origin]}</Badge>
          <span className="text-sm text-muted" data-testid="plan-stats-stretch">{stretchText(plan)}</span>
          <span className="text-sm text-muted">{plan.weekdays.map((day) => weekdayText[day]).join(', ')}</span>
          <span className="ml-auto flex flex-wrap gap-2">
            {plan.active ? (
              <Link to="/treinos/plano" className={buttonVariants({ size: 'sm' })}>{say('Abrir o plano')}</Link>
            ) : (
              <Button size="sm" data-testid="stats-activate" disabled={activate.isPending} onClick={() => (active ? setSwitching(true) : activate.mutate())}>{say('Usar este plano')}</Button>
            )}
            <Link to={`/treinos/rotinas/${plan.id}`} data-testid="stats-edit" className={buttonVariants({ variant: 'ghost', size: 'sm' })}>
              <PenLine /> {say('Editar')}
            </Link>
            {plan.archivedAt ? null : (
              <Button size="sm" variant="ghost" data-testid="stats-archive" disabled={archive.isPending} onClick={() => setArchiving(true)}>
                <Archive /> {say('Arquivar')}
              </Button>
            )}
          </span>
        </Card>
        {activate.isError && !switching ? <p role="alert" className="text-sm text-danger">{say('Não foi possível usar este plano. Tente de novo.')}</p> : null}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Tile testId="stats-sessions" icon={<CalendarCheck />} label={say('treinos feitos de planejados')} value={`${plan.sessionsDone} de ${plan.sessionsPlanned}`} />
          <Tile testId="stats-adherence" icon={<Activity />} label={say('adesão ao plano')} value={adherence === null ? '—' : `${adherence}%`} />
          <Tile testId="stats-tonnage" icon={<Scale />} label={say('tonelagem no plano')} value={tons(stats.data.tonnageKg)} />
          <Tile testId="stats-sets" icon={<Dumbbell />} label={say('séries de trabalho')} value={String(stats.data.workSets)} />
        </div>
        {plan.sessionsDone === 0 ? (
          <ListEmpty testId="stats-empty" variant="treino" title={say('Nenhum treino neste plano ainda')} description={say('Os treinos feitos com este plano aparecem aqui: adesão por semana, força por exercício e recordes.')} />
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            <Card className="space-y-3 p-4">
              <h2 className="font-semibold">{say('Treinos por semana')}</h2>
              <div data-testid="stats-adherence-chart">
                <ColumnChart
                  columns={stats.data.adherence.map((row) => ({
                    key: row.weekStart,
                    label: formatDay(row.weekStart).slice(0, 5),
                    spoken: `${say('Semana de ')}${formatDay(row.weekStart)}: ${row.done} de ${row.planned}`,
                    value: row.done === 0 ? null : row.done,
                    target: row.planned,
                  }))}
                  color={seriesColors[0]}
                  format={(value) => String(value)}
                  every={Math.max(1, Math.ceil(stats.data.adherence.length / 8))}
                />
              </div>
              <DataTable
                caption={say('Treinos por semana')}
                testId="stats-adherence-table"
                head={[say('Semana'), say('Feitos'), say('Planejados')]}
                rows={stats.data.adherence.map((row) => [
                  formatDay(row.weekStart), String(row.done), String(row.planned),
                ])}
              />
            </Card>
            <Card className="space-y-3 p-4">
              <h2 className="font-semibold">{say('Séries por músculo')}</h2>
              <ul className="space-y-2" data-testid="stats-muscles">
                {muscles.map(([muscle, sets]) => (
                  <li key={muscle} className="grid grid-cols-[7rem_1fr_3rem] items-center gap-2 text-sm">
                    <span>{muscleText[muscle] ?? muscle}</span>
                    <span className="h-2 overflow-hidden rounded-full bg-elevated" aria-hidden>
                      <span className="block h-full rounded-full bg-primary" style={{ width: `${(sets / topMuscle) * 100}%` }} />
                    </span>
                    <span className="text-right font-mono tabular-nums">{sets}</span>
                  </li>
                ))}
              </ul>
            </Card>
            <Card className="space-y-3 p-4 lg:col-span-2">
              <h2 className="font-semibold">{say('Força no plano')}</h2>
              {stats.data.trends.length ? (
                <StrengthChart trends={stats.data.trends} period={period} />
              ) : (
                <p className="text-sm text-muted" data-testid="stats-no-load">{say('Os exercícios deste plano usam o peso do corpo ou elástico: a evolução deles aparece em repetições, nos recordes abaixo.')}</p>
              )}
            </Card>
            <Card className="space-y-3 p-4 lg:col-span-2">
              <h2 className="flex items-center gap-2 font-semibold"><Trophy className="size-4 text-warning" aria-hidden /> {say('Recordes neste plano')}</h2>
              {stats.data.records.length === 0 ? <p className="text-sm text-muted">{say('Nenhum recorde neste plano.')}</p> : (
                <ul className="grid gap-2 sm:grid-cols-2" data-testid="stats-records">
                  {stats.data.records.map((record) => {
                    const entry = byName(record.exerciseName);
                    return (
                      <li key={`${record.localDay}-${record.exerciseName}`}>
                        <Link to={entry ? `/treinos/exercicios/${entry.slug}${'#historico'}` : '/treinos/historico'} className="flex items-center gap-3 rounded-lg border border-border p-2 hover:bg-elevated">
                          <Figure entry={entry} className="h-10 w-10 shrink-0" still />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-medium">{record.exerciseName}</span>
                            <span className="text-xs text-muted">{formatDay(record.localDay)}</span>
                          </span>
                          <Badge variant="outline">{recordText(record)}</Badge>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>
          </div>
        )}
        <section aria-labelledby="plan-days-title" className="space-y-3">
          <h2 id="plan-days-title" className="text-lg font-semibold">{say('Dias e exercícios')}</h2>
          {routine.isPending ? <Skeleton className="h-40 rounded-xl" /> : null}
          {routine.isError ? <LoadFailed testId="plan-days-error" what={say('os dias do plano')} onRetry={() => { void routine.refetch(); }} /> : null}
          {routine.data ? (
            <div className="grid gap-3 md:grid-cols-2" data-testid="plan-stats-days">
              {routine.data.days.map((day) => (
                <Card key={day.id} className="space-y-2 p-4">
                  <h3 className="font-semibold">{day.label}</h3>
                  <ol className="space-y-1 text-sm">
                    {day.lines.map((line) => {
                      const entry = byName(line.exerciseName);
                      return (
                        <li key={line.id} className="flex items-center justify-between gap-2">
                          {entry ? <Link to={`/treinos/exercicios/${entry.slug}`} className="truncate hover:underline">{line.exerciseName}</Link> : <span className="truncate">{line.exerciseName}</span>}
                          <span className="shrink-0 font-mono text-xs tabular-nums text-muted">
                            {line.setCount} × {line.repLow === line.repHigh ? line.repLow : `${line.repLow}–${line.repHigh}`}
                          </span>
                        </li>
                      );
                    })}
                  </ol>
                </Card>
              ))}
            </div>
          ) : null}
        </section>
      </div>
    );
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <TrainerNav />
      <nav aria-label={say('Caminho')} className="text-sm">
        <Link to="/treinos/planos" className="text-primary-text hover:underline">{say('Meus planos')}</Link>
      </nav>
      <PageHeader title={view?.plan.title ?? say('Plano')} description={say('Estatísticas do período em que o plano esteve ativo.')} />
      {body()}
      <ArchiveDialog
        plan={archiving && view ? view.plan : null}
        onClose={() => { setArchiving(false); archive.reset(); }}
        onConfirm={() => archive.mutate()}
        busy={archive.isPending}
        failed={archive.isError}
      />
      <SwitchDialog
        open={switching}
        onClose={() => { setSwitching(false); activate.reset(); }}
        onConfirm={() => activate.mutate()}
        busy={activate.isPending}
        failed={activate.isError}
        target={view?.plan.title ?? ''}
        current={active && active.id !== id ? active.title : null}
      />
    </div>
  );
}

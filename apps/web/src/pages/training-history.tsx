import { useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router';
import { ChevronDown } from 'lucide-react';
import {
  Badge, Card, CardContent, CardHeader, CardTitle, PageHeader,
  Table, TBody, TD, TH, THead, TR,
} from '@x-nurse/ui';
import { api } from '../api';
import { MeasureBars } from '../measure-bars';
import { ListEmpty } from '../empty';
import { formatDay } from '../format';
import { Skeleton } from '../skeletons';
import { kg, useToken } from './training-hooks';
import {
  LoadFailed, TrainerNav, measureOf, muscleText, setText, useCatalog,
} from './training/kit';
import { say } from '../say';

/**
 * History screen (007, 016/FR-025): past sessions, each opening to its sets, volume per muscle,
 * and labeled records. `?dia=` narrows the sessions to one day, as the week widget links it.
 */
export function TrainingHistoryPage() {
  const token = useToken();
  const [params, setParams] = useSearchParams();
  const day = params.get('dia');
  const { byName } = useCatalog(token);
  const history = useQuery({
    queryKey: ['training-history', token],
    queryFn: () => api.trainingHistory(token),
  });
  const volume = useQuery({
    queryKey: ['training-volume', token],
    queryFn: () => api.trainingVolume(token),
  });
  const records = useQuery({
    queryKey: ['training-records', token],
    queryFn: () => api.trainingRecords(token),
  });

  const recordsList = () => {
    if (records.isPending) {
      return (
        <div role="status" aria-label={say('Carregando recordes…')} className="space-y-2">
          <span className="sr-only">{say('Carregando recordes…')}</span>
          {[0, 1, 2].map((i) => <Skeleton key={i} className="h-8 w-full" />)}
        </div>
      );
    }
    if (records.isError) {
      return <LoadFailed testId="records-error" what={say('os recordes')} onRetry={() => { void records.refetch(); }} />;
    }
    if (records.data?.length) {
      return (
        <Table>
          <THead>
            <TR>
              <TH>{say('Exercício')}</TH>
              <TH>{say('Melhor carga')}</TH>
              <TH>{say('Repetições')}</TH>
              <TH>{say('Estimativa de 1RM')}</TH>
            </TR>
          </THead>
          <TBody>
            {records.data.map((record) => (
              <TR key={record.exerciseName} data-testid={`record-${record.exerciseName}`}>
                <TD>{record.exerciseName}</TD>
                <TD className="font-mono tabular-nums">{kg(record.bestLoadKg)}</TD>
                <TD className="font-mono tabular-nums">{record.bestRepsAtBestLoad}</TD>
                <TD>
                  {measureOf(byName(record.exerciseName), record.exerciseName) === 'reps' ? (
                    <span className="text-subtle">{say('peso do corpo: conta em repetições')}</span>
                  ) : null}
                  {measureOf(byName(record.exerciseName), record.exerciseName) === 'load' && record.bestEstimateKg !== null ? (
                    <span className="font-mono tabular-nums">
                      {kg(record.bestEstimateKg)} <Badge variant="info">{'estimativa'}</Badge>
                    </span>
                  ) : null}
                  {measureOf(byName(record.exerciseName), record.exerciseName) === 'load' && record.bestEstimateKg === null ? '—' : null}
                </TD>
              </TR>
            ))}
          </TBody>
        </Table>
      );
    }
    return <p className="text-sm text-subtle">{say('Sem recordes ainda — conclua uma sessão.')}</p>;
  };

  const volumeBadges = () => {
    if (volume.isPending) {
      return (
        <div role="status" aria-label={say('Carregando volume…')} className="flex flex-wrap gap-2">
          <span className="sr-only">{say('Carregando volume…')}</span>
          {[0, 1, 2].map((i) => <Skeleton key={i} className="h-8 w-36 rounded-full" />)}
        </div>
      );
    }
    if (volume.isError) {
      return <LoadFailed testId="volume-error" what={say('o volume')} onRetry={() => { void volume.refetch(); }} />;
    }
    const { volume: rows, unclassifiedWorkSets: unclassified } = volume.data;
    if (rows.length === 0 && unclassified === 0) {
      return <p className="text-sm text-subtle">{say('Nenhuma série de trabalho registrada.')}</p>;
    }
    return (
      <>
        <MeasureBars
          caption={say('Séries de trabalho')}
          items={rows.map((row) => ({
            key: row.muscle,
            label: muscleText[row.muscle] ?? row.muscle,
            value: row.workSets,
            text: `${row.workSets}${say(' séries')}`,
          }))}
        />
        <div className="flex flex-wrap gap-2">
          {rows.map((row) => (
            <Badge key={row.muscle} variant="default" data-testid={`volume-${row.muscle}`}>
              {muscleText[row.muscle] ?? row.muscle} · {row.workSets} {say('séries de trabalho')}
            </Badge>
          ))}
        </div>
        {unclassified > 0 ? (
          <p className="w-full text-sm text-subtle" data-testid="volume-unclassified">
            {unclassified}
            {unclassified === 1 ? say(' série registrada') : say(' séries registradas')}
            {' '}{say('sem músculo principal classificado, fora do volume por músculo.')}
          </p>
        ) : null}
      </>
    );
  };

  const historyList = () => {
    if (history.isPending) {
      return (
        <div role="status" aria-label={say('Carregando sessões…')} className="space-y-2">
          <span className="sr-only">{say('Carregando sessões…')}</span>
          {[0, 1, 2].map((i) => <Skeleton key={i} className="h-16 w-full" />)}
        </div>
      );
    }
    if (history.isError) {
      return <LoadFailed testId="sessions-error" what={say('as sessões')} onRetry={() => { void history.refetch(); }} />;
    }
    const sessions = (history.data ?? []).filter((session) => !day || session.localDay === day);
    if (day && sessions.length === 0) {
      return (
        <p className="text-sm text-subtle" data-testid="history-day-empty">
          {say('Nenhuma sessão em')} {formatDay(day)}.
        </p>
      );
    }
    if (sessions.length) {
      return (
        <ul className="space-y-2">
          {sessions.map((session) => {
            const work = session.sets.filter((set) => set.kind === 'work');
            const names = [...new Set(session.sets.map((set) => set.exerciseName))];
            return (
              <li key={session.id} data-testid={`history-${session.id}`} className="rounded-lg border border-border text-sm">
                {session.status === 'draft' ? (
                  <Link to={`/treinos/sessao/${session.id}`} className="flex items-center justify-between gap-2 p-3 hover:bg-elevated">
                    <span>
                      <span className="font-medium">{formatDay(session.localDay)} · {session.routineTitle ?? say('Sessão livre')}</span>
                      <span className="block text-subtle">{session.sets.length} {say('séries · em andamento')}</span>
                    </span>
                    <Badge variant="info">{say('Continuar')}</Badge>
                  </Link>
                ) : (
                  <details open={Boolean(day)}>
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-2 p-3 hover:bg-elevated">
                      <span>
                        <span className="font-medium">{formatDay(session.localDay)} · {session.routineTitle ?? say('Sessão livre')}</span>
                        <span className="block text-subtle">{work.length} {say('séries de trabalho ·')} {names.length} {say('exercícios')}</span>
                      </span>
                      <ChevronDown className="size-4 shrink-0 text-muted" aria-hidden />
                    </summary>
                    <ul className="divide-y divide-border border-t border-border px-3" data-testid={`history-sets-${session.id}`}>
                      {names.map((name) => {
                        const entry = byName(name);
                        const sets = session.sets.filter((set) => set.exerciseName === name);
                        return (
                          <li key={name} className="flex flex-wrap items-baseline justify-between gap-2 py-2">
                            {entry ? <Link to={`/treinos/exercicios/${entry.slug}${'#historico'}`} className="font-medium hover:underline">{name}</Link> : <span className="font-medium">{name}</span>}
                            <span className="font-mono text-xs tabular-nums text-muted">
                              {sets.map((set) => setText(set, measureOf(entry, name))).join(' · ')}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  </details>
                )}
              </li>
            );
          })}
        </ul>
      );
    }
    return (
      <ListEmpty
        testId="empty-sessions"
        variant="treino"
        title={say('Nenhuma sessão registrada')}
        description={say('Conclua uma sessão e ela aparece aqui com dia, rotina e séries registradas.')}
      />
    );
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <TrainerNav />
      <PageHeader
        title={say('Histórico e recordes')}
        description={say('Sessões concluídas, volume por músculo e suas melhores marcas.')}
      />

      <Card>
        <CardHeader><CardTitle>{say('Recordes por exercício')}</CardTitle></CardHeader>
        <CardContent>
          {recordsList()}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>{say('Volume por músculo')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {volumeBadges()}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
          <CardTitle>{day ? `${say('Sessões de ')}${formatDay(day)}` : say('Sessões')}</CardTitle>
          {day ? (
            <button type="button" className="text-sm font-medium text-primary-text hover:underline" data-testid="history-all" onClick={() => setParams({}, { replace: true })}>
              {say('Ver todas')}
            </button>
          ) : null}
        </CardHeader>
        <CardContent>
          {historyList()}
        </CardContent>
      </Card>
    </div>
  );
}

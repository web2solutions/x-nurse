import { useQuery } from '@tanstack/react-query';
import {
  Badge, Button, Card, CardContent, CardHeader, CardTitle, PageHeader,
  Table, TBody, TD, TH, THead, TR,
} from '@x-nurse/ui';
import { api } from '../api';
import { MeasureBars } from '../measure-bars';
import { ListEmpty } from '../empty';
import { formatDay } from '../format';
import { Skeleton } from '../skeletons';
import { kg, useToken } from './training-hooks';

/** A read that failed, kept apart from the empty state (009/FR-008), with a retry. */
function LoadFailed({ testId, what, onRetry }: {
  testId: string; what: string; onRetry: () => void;
}) {
  return (
    <div
      role="alert"
      data-testid={testId}
      className="flex w-full flex-wrap items-center gap-2 rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger"
    >
      <p>{`Não foi possível carregar ${what}. Verifique a conexão e tente de novo.`}</p>
      <Button size="sm" variant="outline" onClick={onRetry}>Tentar de novo</Button>
    </div>
  );
}

/** History screen (007): past sessions, volume per muscle, and labeled records. */
export function TrainingHistoryPage() {
  const token = useToken();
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
        <div role="status" aria-label="Carregando recordes…" className="space-y-2">
          <span className="sr-only">Carregando recordes…</span>
          {[0, 1, 2].map((i) => <Skeleton key={i} className="h-8 w-full" />)}
        </div>
      );
    }
    if (records.isError) {
      return <LoadFailed testId="records-error" what="os recordes" onRetry={() => { void records.refetch(); }} />;
    }
    if (records.data?.length) {
      return (
        <Table>
          <THead>
            <TR>
              <TH>Exercício</TH>
              <TH>Melhor carga</TH>
              <TH>Repetições</TH>
              <TH>Estimativa de 1RM</TH>
            </TR>
          </THead>
          <TBody>
            {records.data.map((record) => (
              <TR key={record.exerciseName} data-testid={`record-${record.exerciseName}`}>
                <TD>{record.exerciseName}</TD>
                <TD className="font-mono tabular-nums">{kg(record.bestLoadKg)}</TD>
                <TD className="font-mono tabular-nums">{record.bestRepsAtBestLoad}</TD>
                <TD>
                  {record.bestEstimateKg !== null ? (
                    <span className="font-mono tabular-nums">
                      {kg(record.bestEstimateKg)} <Badge variant="info">estimativa</Badge>
                    </span>
                  ) : '—'}
                </TD>
              </TR>
            ))}
          </TBody>
        </Table>
      );
    }
    return <p className="text-sm text-subtle">Sem recordes ainda — conclua uma sessão.</p>;
  };

  const volumeBadges = () => {
    if (volume.isPending) {
      return (
        <div role="status" aria-label="Carregando volume…" className="flex flex-wrap gap-2">
          <span className="sr-only">Carregando volume…</span>
          {[0, 1, 2].map((i) => <Skeleton key={i} className="h-8 w-36 rounded-full" />)}
        </div>
      );
    }
    if (volume.isError) {
      return <LoadFailed testId="volume-error" what="o volume" onRetry={() => { void volume.refetch(); }} />;
    }
    const { volume: rows, unclassifiedWorkSets: unclassified } = volume.data;
    if (rows.length === 0 && unclassified === 0) {
      return <p className="text-sm text-subtle">Nenhuma série de trabalho registrada.</p>;
    }
    return (
      <>
        <MeasureBars
          caption="Séries de trabalho"
          items={rows.map((row) => ({
            key: row.muscle,
            label: row.muscle,
            value: row.workSets,
            text: `${row.workSets} séries`,
          }))}
        />
        <div className="flex flex-wrap gap-2">
          {rows.map((row) => (
            <Badge key={row.muscle} variant="default" data-testid={`volume-${row.muscle}`}>
              {row.muscle} · {row.workSets} séries de trabalho
            </Badge>
          ))}
        </div>
        {unclassified > 0 ? (
          <p className="w-full text-sm text-subtle" data-testid="volume-unclassified">
            {unclassified}
            {unclassified === 1 ? ' série registrada' : ' séries registradas'}
            {' '}sem músculo principal classificado, fora do volume por músculo.
          </p>
        ) : null}
      </>
    );
  };

  const historyList = () => {
    if (history.isPending) {
      return (
        <div role="status" aria-label="Carregando sessões…" className="space-y-2">
          <span className="sr-only">Carregando sessões…</span>
          {[0, 1, 2].map((i) => <Skeleton key={i} className="h-16 w-full" />)}
        </div>
      );
    }
    if (history.isError) {
      return <LoadFailed testId="sessions-error" what="as sessões" onRetry={() => { void history.refetch(); }} />;
    }
    if (history.data?.length) {
      return (
        <ul className="space-y-2">
          {history.data.map((session) => (
            <li
              key={session.id}
              data-testid={`history-${session.id}`}
              className="rounded-lg border border-border p-3 text-sm"
            >
              <p className="font-medium">
                {formatDay(session.localDay)} · {session.routineTitle ?? 'Sessão livre'}
              </p>
              <p className="text-subtle">
                {session.sets.length} séries · {session.status === 'completed' ? 'concluída' : 'rascunho'}
              </p>
            </li>
          ))}
        </ul>
      );
    }
    return (
      <ListEmpty
        testId="empty-sessions"
        variant="treino"
        title="Nenhuma sessão registrada"
        description="Conclua uma sessão e ela aparece aqui com dia, rotina e séries registradas."
      />
    );
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <PageHeader
        title="Histórico e recordes"
        description="Sessões concluídas, volume por músculo e suas melhores marcas."
      />

      <Card>
        <CardHeader><CardTitle>Recordes por exercício</CardTitle></CardHeader>
        <CardContent>
          {recordsList()}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Volume por músculo</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {volumeBadges()}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Sessões</CardTitle></CardHeader>
        <CardContent>
          {historyList()}
        </CardContent>
      </Card>
    </div>
  );
}

import { useQuery } from '@tanstack/react-query';
import {
  Badge, Card, CardContent, CardHeader, CardTitle, PageHeader,
  Table, TBody, TD, TH, THead, TR,
} from '@x-nurse/ui';
import { api } from '../api';
import { kg, useToken } from './training-hooks';

/** History screen (007): past sessions, weekly volume per muscle, and labeled records. */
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

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <PageHeader
        title="Histórico e recordes"
        description="Sessões concluídas, volume da semana por músculo e suas melhores marcas."
      />

      <Card>
        <CardHeader><CardTitle>Recordes por exercício</CardTitle></CardHeader>
        <CardContent>
          {records.data?.length ? (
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
          ) : <p className="text-sm text-subtle">Sem recordes ainda — conclua uma sessão.</p>}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Volume da semana</CardTitle></CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          {volume.data?.length ? volume.data.map((row) => (
            <Badge key={row.muscle} variant="default" data-testid={`volume-${row.muscle}`}>
              {row.muscle} · {row.workSets} séries de trabalho
            </Badge>
          )) : <p className="text-sm text-subtle">Nenhuma série de trabalho na semana.</p>}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Sessões</CardTitle></CardHeader>
        <CardContent>
          {history.data?.length ? (
            <ul className="space-y-2">
              {history.data.map((session) => (
                <li
                  key={session.id}
                  data-testid={`history-${session.id}`}
                  className="rounded-lg border border-border p-3 text-sm"
                >
                  <p className="font-medium">
                    {session.localDay} · {session.routineTitle ?? 'Sessão livre'}
                  </p>
                  <p className="text-subtle">
                    {session.sets.length} séries · {session.status === 'completed' ? 'concluída' : 'rascunho'}
                  </p>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-subtle">Nenhuma sessão registrada.</p>}
        </CardContent>
      </Card>
    </div>
  );
}

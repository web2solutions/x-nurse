import { useQuery } from '@tanstack/react-query';
import { Trophy } from 'lucide-react';
import {
  Card, EmptyState, PageHeader, TBody, TD, TH, THead, TR, Table,
} from '@x-nurse/ui';
import { api } from '../api';
import { MeasureBars } from '../measure-bars';
import { useSession } from '../session';
import { say } from '../say';

/** Public ranking from completed sessions and reactions (XNU-129). */
export function RankingPage() {
  const { state } = useSession();
  const token = state.status === 'signed_in' ? state.session.accessToken : '';
  const rank = useQuery({
    queryKey: ['training-rank', token],
    queryFn: () => api.trainingRank(token),
  });
  const rows = rank.data ?? [];
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        title={say('Ranking')}
        description={say('Conta sessões concluídas e reações gravadas no servidor. Carga, refeição e medida não entram.')}
      />
      {rows.length === 0 ? (
        <EmptyState
          icon={<Trophy />}
          title={say('Nenhuma sessão concluída')}
          description={say('O ranking aparece quando alguém conclui uma sessão ou recebe uma reação. Um zero aqui é a contagem vazia, não um número fixo.')}
        />
      ) : (
        <Card>
          <div className="space-y-4 p-4">
            <MeasureBars
              caption={say('Sessões concluídas')}
              items={rows.map((row) => ({
                key: row.accountId,
                label: row.displayName,
                value: row.completedSessions,
                text: String(row.completedSessions),
              }))}
            />
            <MeasureBars
              caption={say('Reações')}
              items={rows.map((row) => ({
                key: row.accountId,
                label: row.displayName,
                value: row.reactionCount,
                text: String(row.reactionCount),
              }))}
            />
          </div>
          <Table>
            <THead>
              <TR>
                <TH>{say('Nome')}</TH>
                <TH>{say('Sessões')}</TH>
                <TH>{say('Reações')}</TH>
              </TR>
            </THead>
            <TBody>
              {rows.map((row) => (
                <TR key={row.accountId} data-testid="rank-row">
                  <TD>{row.displayName}</TD>
                  <TD className="font-mono tabular-nums">{row.completedSessions}</TD>
                  <TD className="font-mono tabular-nums">{row.reactionCount}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </Card>
      )}
    </div>
  );
}

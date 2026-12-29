import { Database } from 'lucide-react';
import { useInvestigation } from '../../components/UI/navigation.ts';
import { DeedButton } from '../../components/widgets/menu.tsx';
import { State } from '../../components/widgets/state.tsx';
import { deeds } from '../../deeds.ts';
import { useLive, useNow } from '../../live.ts';
import { useTab } from '../../shell/route.ts';
import { Bar, Nothing, Waiting } from '../../shell/shells.tsx';
import { lasting } from '../../words.ts';
import Copies from './copies.tsx';
import Queries from './queries.tsx';
import Summary from './summary.tsx';
import Tables from './tables.tsx';

/** 040/FR-006: what the database does, what is slow in it, what it holds, and its copies. */
export default function Postgres() {
  const { database, backups } = useLive('database', 'backups');
  const now = useNow();
  const { target } = useInvestigation();
  const chosen = useTab(['resumo', 'consultas', 'tabelas', 'copias']);
  const tab = (target?.kind === 'query' && 'consultas') || (target?.kind === 'backup' && 'copias') || chosen;
  const slow = database?.queries?.slow.length ?? 0;
  const late = backups !== undefined && (!backups[0] || now - backups[0].at >= 2 * 86_400_000);
  const body = () => {
    if (tab === 'copias') return <Copies backups={backups} ready={Boolean(database)} />;
    if (database === undefined) return <div className="p-4"><Waiting rows={6} /></div>;
    if (database === null) {
      return <Nothing icon={<Database />} title="O PostgreSQL não responde">Sem ele ninguém entra na conta. As páginas prontas do site continuam abrindo. <a href="#servidor?aba=servicos&servico=database">Ver o serviço e o log</a></Nothing>;
    }
    if (tab === 'consultas') return <Queries database={database} asked={target?.kind === 'query' ? target.id : null} />;
    return tab === 'tabelas' ? <Tables tables={database.tables} total={database.sizeBytes} /> : <Summary database={database} copies={backups} />;
  };
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Bar
        screen="postgresql"
        tab={tab}
        tabs={[
          { key: 'resumo', name: 'Resumo' },
          {
            key: 'consultas', name: 'Consultas', count: slow, tone: slow > 0 ? 'warn' : undefined,
          },
          { key: 'tabelas', name: 'Tabelas' },
          {
            key: 'copias', name: 'Cópias', count: backups?.length, tone: late ? 'bad' : undefined,
          },
        ]}
      >
        {database ? <State tone="good">{`No ar há ${lasting(now - database.startedAt)}`}</State> : null}
        {database === null ? <State tone="bad">Não responde</State> : null}
        {tab === 'consultas' ? <DeedButton deed={deeds.queries} /> : <DeedButton deed={deeds.backup} />}
      </Bar>
      {body()}
    </div>
  );
}

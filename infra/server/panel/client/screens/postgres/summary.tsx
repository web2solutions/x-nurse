import {
  Cable, Clock, DatabaseBackup, HardDrive, Lock, MemoryStick, Repeat, Table2, Timer,
} from 'lucide-react';
import type { BackupView, DatabaseView } from '../../../views.ts';
import { reasonOf } from '../../../advice.ts';
import EvidenceLocation from '../../../evidence.ts';
import { TimeChart, useRange } from '../../chart.tsx';
import Ring from '../../components/charts/ring.tsx';
import { Kpi, useSparks } from '../../components/widgets/kpi.tsx';
import { useNow } from '../../live.ts';
import { hrefOf } from '../../shell/route.ts';
import {
  Board, Kpis, Nothing, Panel,
} from '../../shell/shells.tsx';
import {
  bytes, decimal, lasting, many, percent, speed, whole,
} from '../../words.ts';
import { tilesOf } from './tables.tsx';
import Treemap from '../../components/charts/treemap.tsx';

export default function Summary({ database, copies }: {
  database: DatabaseView;
  copies: readonly BackupView[] | undefined
}) {
  const [range] = useRange();
  const now = useNow();
  const sparks = useSparks(['database.connections', 'database.commits', 'database.cache', 'database.size'], range);
  const {
    active, idle, held, most,
  } = database.connections;
  const used = active + idle + held;
  const slow = database.queries?.slow ?? [];
  const copy = copies?.[0];
  const old = copies !== undefined && (!copy || now - copy.at >= 2 * 86_400_000);
  const cold = database.cachePercent !== null && database.cachePercent < 90;
  return (
    <Board className="lg:grid-rows-[auto_minmax(260px,1fr)_minmax(260px,1fr)]">
      <Kpis>
        <Kpi range={range} icon={<Cable />} label="Conexões" href={EvidenceLocation.href({ screen: 'servidor', kind: 'service', service: 'database' })} value={whole(used)} note={`de ${whole(most)}`} top={most} spark={sparks['database.connections']} tone={used >= most * 0.8 ? 'warn' : 'calm'} />
        <Kpi range={range} icon={<Repeat />} label="Transações por s" href={hrefOf('postgresql', { aba: 'consultas' })} value={database.commitsPerSecond === null ? '—' : decimal(database.commitsPerSecond)} note={database.rollbacksPerSecond ? `${decimal(database.rollbacksPerSecond)} desfeitas` : 'nenhuma desfeita'} spark={sparks['database.commits']} />
        <Kpi range={range} icon={<MemoryStick />} label="Lido da memória" href={hrefOf('postgresql', { aba: 'consultas' })} value={percent(database.cachePercent, 1)} note="resto: disco" top={100} spark={sparks['database.cache']} good="up" tone={cold ? 'warn' : 'calm'} />
        <Kpi range={range} icon={<HardDrive />} label="Tamanho" href={hrefOf('postgresql', { aba: 'tabelas' })} value={bytes(database.sizeBytes)} note={`+ ${bytes(database.walBytes)}`} spark={sparks['database.size']} />
        <Kpi range={range} icon={<DatabaseBackup />} label="Última cópia" href={hrefOf('postgresql', { aba: 'copias' })} value={copy ? `há ${lasting(now - copy.at).replace(/ \d+ min$/u, '')}` : 'Nenhuma'} note={copy ? bytes(copy.bytes) : undefined} tone={old ? 'bad' : 'calm'} />
      </Kpis>
      <Panel title="Conexões agora" icon={<Cable />} className="lg:col-span-3" topics={['database']} help="Cada programa abre algumas conexões e as usa de novo. Presa é a que começou uma gravação e não terminou: ela segura as outras.">
        <div className="grid h-full content-center gap-3">
          <Ring label={`${used} de ${most} conexões`} value={used} top={most}><strong className="text-2xl tabular-nums">{whole(used)}</strong><span className="text-[11px] text-muted-foreground">de {whole(most)}</span></Ring>
          <ul className="grid grid-cols-3 gap-2 text-center text-xs">
            {([['Trabalhando', active], ['Livres', idle], ['Presas', held]] as const).map(([name, value]) => <li key={name} className={`rounded-lg p-2 ${name === 'Presas' && value > 0 ? 'bg-warn/15' : 'bg-muted/50'}`}><strong className="block text-base tabular-nums">{whole(value)}</strong><span className="text-muted-foreground">{name}</span></li>)}
          </ul>
        </div>
      </Panel>
      <Panel title="Transações e conexões" icon={<Clock />} className="lg:col-span-5"><TimeChart fill title="Transações por segundo e conexões abertas" range={range} format={(value) => decimal(value)} series={[{ key: 'database.commits', name: 'Transações por segundo' }, { key: 'database.connections', name: 'Conexões' }]} /></Panel>
      <Panel title="O que ocupa o banco" icon={<Table2 />} className="lg:col-span-4" topics={['database']}>
        {database.tables.length === 0 ? <Nothing title="Nenhuma tabela ainda" /> : <Treemap label="Tamanho de cada tabela" format={bytes} tiles={tilesOf(database.tables.slice(0, 30), () => { window.location.hash = hrefOf('postgresql', { aba: 'tabelas' }); })} />}
      </Panel>
      <Panel title="Consultas lentas" icon={<Timer />} className="lg:col-span-8" topics={['database']} note={database.queries ? `${whole(database.queries.seen)} medidas há ${lasting(now - database.queries.since)}` : undefined}>
        {slow.length === 0 ? <Nothing icon={<Timer />} title="Nenhuma consulta lenta" /> : (
          <ul className="grid gap-1.5">
            {slow.slice(0, 8).map((query) => (
              <li key={query.id}><a href={EvidenceLocation.href({ screen: 'postgresql', kind: 'query', id: query.id })} className="grid grid-cols-[minmax(0,1fr)_96px_64px] items-center gap-3 rounded-lg bg-muted/50 px-3 py-2 text-foreground no-underline hover:bg-muted">
                <span className="min-w-0"><strong className="block truncate text-[13px] font-medium">{query.verb} {query.tables.join(', ') || 'o banco'}</strong><span className="block truncate text-xs text-muted-foreground">{reasonOf(query).text}</span></span>
                <span aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-muted"><i className="block h-full rounded-full bg-warn" style={{ width: `${query.sharePercent ?? 0}%` }} /></span>
                <span className="text-right text-[13px] tabular-nums">{speed(query.meanMs)}</span>
              </a></li>
            ))}
          </ul>
        )}
      </Panel>
      <Panel title="Espera" icon={<Lock />} className="lg:col-span-4" topics={['database']} help="Duas gravações na mesma linha não acontecem juntas: a segunda espera. Quando uma espera a outra e a outra espera a primeira, o PostgreSQL cancela uma delas.">
        <ul className="grid gap-2">
          {([
            ['Esperando outra gravação', many(database.blocked, 'consulta', 'consultas'), database.blocked > 0],
            ['A mais longa agora', database.longestSeconds > 0 ? `${whole(database.longestSeconds)} s` : 'Nenhuma', database.longestSeconds > 30],
            ['Travaram uma à outra', `${whole(database.deadlocks)} desde a criação`, database.deadlocks > 0],
          ] as const).map(([name, value, warn]) => <li key={name} className="flex items-center justify-between gap-3 rounded-lg bg-muted/50 px-3 py-2.5 text-[13px]"><span className="text-muted-foreground">{name}</span><strong className={`font-medium tabular-nums ${warn ? 'text-warn' : ''}`}>{value}</strong></li>)}
        </ul>
      </Panel>
    </Board>
  );
}

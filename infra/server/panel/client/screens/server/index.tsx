import { TimeChart, useRange } from '../../chart.tsx';
import { useInvestigation } from '../../components/UI/navigation.ts';
import Summary from '../../components/UI/summary.tsx';
import { useLive } from '../../live.ts';
import { useTab, type Tab } from '../../shell/route.ts';
import { Bar, Nothing } from '../../shell/shells.tsx';
import {
  bytes, decimal, exact, percent,
} from '../../words.ts';
import Jobs, { JobWindow } from './jobs.tsx';
import ServerOverview from './overview.tsx';
import Processes, { ProcessWindow } from './processes.tsx';
import Services, { ServiceWindow } from './services.tsx';

type Key = 'resumo' | 'servicos' | 'processos' | 'tarefas';
const measures = {
  cpu: 'Processador', memory: 'Memória', disk: 'Disco', network: 'Rede',
} as const;

function CpuWindow({ id, onClose }: { id: string; onClose: () => void }) {
  const { host } = useLive('host');
  const [range] = useRange();
  const cpu = host?.cpus?.find(({ historyKey }) => historyKey === id);
  const name = cpu ? `CPU ${cpu.id.replace(/^cpu/u, '')}` : 'CPU não encontrada';
  return (
    <Summary title={name} onClose={onClose} context={cpu ? `Observada desde ${exact(cpu.since)}${cpu.endedAt === null ? '' : `, até ${exact(cpu.endedAt)}`}` : undefined}>
      {cpu ? (
        <>
          <p className="flex items-baseline gap-2"><strong className="text-3xl tabular-nums">{percent(cpu.percent, 1)}</strong><span className="text-muted-foreground">agora</span></p>
          <TimeChart title={`Histórico de ${name}`} range={range} top={100} format={(value) => percent(value, 1)} series={[{ key: id, name }, { key: 'cpu', name: 'Média do servidor' }]} />
        </>
      ) : <Nothing title="Este histórico já saiu do servidor">Nenhuma outra CPU foi posta no lugar.</Nothing>}
    </Summary>
  );
}

export default function Server() {
  const { units, jobs } = useLive('units', 'jobs');
  const tab = useTab<Key>(['resumo', 'servicos', 'processos', 'tarefas']);
  const investigation = useInvestigation();
  const { target } = investigation;
  const [range] = useRange();
  const stopped = units?.filter(({ state }) => state !== 'active').length ?? 0;
  const failed = jobs?.failed.length ?? 0;
  const tabs: Tab<Key>[] = [
    { key: 'resumo', name: 'Resumo' },
    { key: 'servicos', name: 'Serviços', ...(stopped > 0 ? { count: stopped, tone: 'bad' as const } : {}) },
    { key: 'processos', name: 'Processos' },
    { key: 'tarefas', name: 'Tarefas', ...(failed > 0 ? { count: failed, tone: 'bad' as const } : {}) },
  ];
  return (
    <>
      <Bar screen="servidor" tabs={tabs} tab={tab} />
      {tab === 'resumo' ? <ServerOverview /> : null}
      {tab === 'servicos' ? <Services /> : null}
      {tab === 'processos' ? <Processes /> : null}
      {tab === 'tarefas' ? <Jobs /> : null}
      {target?.kind === 'service' ? <ServiceWindow key={target.service} service={target.service} onClose={investigation.close} /> : null}
      {target?.kind === 'job' ? <JobWindow job={target.job} onClose={investigation.close} /> : null}
      {target?.kind === 'cpu' ? <CpuWindow id={target.id} onClose={investigation.close} /> : null}
      {target?.kind === 'process' ? (
        <ProcessWindow key={`${target.pid}-${target.startedAt}`} pid={target.pid} startedAt={target.startedAt} onClose={investigation.close} onOpen={(row) => investigation.open({
          screen: 'servidor', kind: 'process', pid: row.pid, startedAt: row.startedAt,
        })} />
      ) : null}
      {target?.kind === 'host' && target.screen === 'servidor' ? (
        <Summary title={measures[target.measure]} onClose={investigation.close}>
          <TimeChart title={`Histórico de ${measures[target.measure]}`} range={range} format={target.measure === 'network' ? bytes : (value) => `${decimal(value)}%`} {...(target.measure === 'network' ? {} : { top: 100 })} series={target.measure === 'network' ? [{ key: 'net.in', name: 'Recebido' }, { key: 'net.out', name: 'Enviado' }] : [{ key: target.measure, name: measures[target.measure] }]} />
          {target.measure === 'cpu' ? <TimeChart title="Processador por serviço" range={range} format={(value) => `${decimal(value)}%`} series={[{ key: 'unit.api.cpu', name: 'API' }, { key: 'unit.site.cpu', name: 'Site' }, { key: 'unit.database.cpu', name: 'PostgreSQL' }, { key: 'unit.nginx.cpu', name: 'nginx' }]} /> : null}
          {target.measure === 'memory' ? <TimeChart title="Memória por serviço" range={range} format={bytes} series={[{ key: 'unit.api.own', name: 'API' }, { key: 'unit.site.own', name: 'Site' }, { key: 'unit.database.own', name: 'PostgreSQL' }, { key: 'unit.cache.own', name: 'Redis' }]} /> : null}
        </Summary>
      ) : null}
    </>
  );
}

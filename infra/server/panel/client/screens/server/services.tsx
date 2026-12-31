import {
  Bell, ChartColumn, FileText, Globe, KeyRound, ListOrdered, Mail, MonitorCog, PlugZap, ShieldCheck,
  Table2, Users, type LucideIcon,
} from 'lucide-react';
import { logSources, type LogSource } from '../../../log-sources.ts';
import type { ServiceKey, UnitView } from '../../../services.ts';
import {
  TimeChart, UptimeBars, UptimeNumbers, useRange,
} from '../../chart.tsx';
import { brands, type Brand } from '../../components/drawings/brands.ts';
import { useInvestigation } from '../../components/UI/navigation.ts';
import Summary from '../../components/UI/summary.tsx';
import { useSparks } from '../../components/widgets/kpi.tsx';
import { LogLines } from '../../components/widgets/log.tsx';
import { ActionMenu, DeedButton, type Way } from '../../components/widgets/menu.tsx';
import Spark from '../../components/widgets/spark.tsx';
import { State } from '../../components/widgets/state.tsx';
import { deedsOf } from '../../deeds.ts';
import { useLive, useNow } from '../../live.ts';
import { hrefOf } from '../../shell/route.ts';
import { Nothing, Waiting } from '../../shell/shells.tsx';
import {
  bytes, decimal, lasting, many, percent, serviceNames, uptimeWords, whole, type Tone,
} from '../../words.ts';

export const logOf: Readonly<Record<ServiceKey, LogSource>> = {
  api: 'api', site: 'site', database: 'database', nginx: 'nginx', cache: 'cache', mail: 'mail', guard: 'guard', firewall: 'system', panel: 'panel', agent: 'panel', outside: 'panel', data: 'data',
};
const drawings: Readonly<Partial<Record<ServiceKey, Brand>>> = {
  api: 'bun', site: 'next', database: 'postgresql', nginx: 'nginx', cache: 'redis', outside: 'github',
};
const icons: Readonly<Partial<Record<ServiceKey, LucideIcon>>> = {
  mail: Mail, guard: KeyRound, firewall: ShieldCheck, panel: MonitorCog, agent: PlugZap, data: Table2,
};
const what: Readonly<Record<ServiceKey, string>> = {
  api: 'Conta, dados e regras', site: 'Páginas públicas', database: 'Banco do produto', nginx: 'Porta de entrada', cache: 'Respostas prontas da API', mail: 'Envia e recebe', guard: 'Bloqueia quem erra a senha', firewall: 'Fecha o que não é do site', panel: 'Este painel', agent: 'Mede e executa as ações', outside: 'Fala com Linear e GitHub', data: 'Tela Dados',
};
const stateOf = (state: string): readonly [string, Tone] => ({
  active: ['No ar', 'good'], activating: ['Iniciando', 'warn'], reloading: ['Recarregando', 'warn'], deactivating: ['Parando', 'warn'], failed: ['Falhou', 'bad'], inactive: ['Parado', 'bad'],
} as Record<string, readonly [string, Tone]>)[state] ?? ['Sem leitura', 'warn'];

// Next runs only while it makes pages. Stopped is its usual state, and no failure: nginx sends the files.
const programOf = (program: string): readonly [string, Tone] => ({
  active: ['Next rodando', 'good'], activating: ['Next iniciando', 'warn'], deactivating: ['Next parando', 'warn'], inactive: ['Next parado', 'calm'],
} as Record<string, readonly [string, Tone]>)[program] ?? ['Sem leitura', 'warn'];
const shown = ({ state, program }: UnitView) => (
  state === 'active' && program !== undefined ? programOf(program) : stateOf(state));

function Mark({ service }: { service: ServiceKey }) {
  const brand = drawings[service];
  const Icon = icons[service] ?? Bell;
  return (
    <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-lg bg-muted">
      {brand ? <svg viewBox="0 0 24 24" className="size-5" fill="currentColor"><path d={brands[brand]} /></svg> : <Icon className="size-5" />}
    </span>
  );
}
const waysOf = (key: ServiceKey): Way[] => [
  { name: `Log de ${logSources[logOf[key]].name}`, href: hrefOf('logs', { aba: 'linhas', de: logOf[key] }), icon: FileText },
  ...(key === 'api' || key === 'site' ? [{ name: 'Pedidos dos visitantes', href: hrefOf('acessos', { aba: 'pedidos', host: key === 'api' ? 'api.x-coach.app' : 'x-coach.app' }), icon: Users }] : []),
  ...(key === 'mail' ? [
    { name: 'Mensagens', href: hrefOf('email'), icon: Mail },
    { name: 'Indicadores', href: hrefOf('email', { aba: 'indicadores' }), icon: ChartColumn },
    { name: 'Contas', href: hrefOf('email', { aba: 'contas' }), icon: Users },
    { name: 'Fila do servidor', href: hrefOf('email', { aba: 'servidor' }), icon: ListOrdered },
  ] : []),
  ...(key === 'nginx' ? [{ name: 'Limites e endereços', href: hrefOf('nginx', { aba: 'limites' }), icon: Globe }] : []),
  ...(key === 'guard' || key === 'firewall' ? [{ name: 'Endereços bloqueados', href: hrefOf('firewall'), icon: ShieldCheck }] : []),
];

function Tile({ unit, cpu, onOpen }: { unit: UnitView; cpu: readonly number[]; onOpen: () => void }) {
  const { uptime, processes } = useLive('uptime', 'processes');
  const now = useNow();
  const on = unit.state === 'active';
  const [words, tone] = shown(unit);
  const view = uptime?.[unit.key];
  const instances = processes?.filter(({ service, status }) => service === unit.key && status === 'online').length ?? 0;
  const name = serviceNames[unit.key]!;
  return (
    <article aria-label={name} className={`flex min-w-0 flex-col gap-2 rounded-xl bg-card p-3 ring-1 ${on ? 'ring-foreground/10' : 'ring-bad/60'}`}>
      <header className="flex items-start gap-2.5">
        <Mark service={unit.key} />
        <div className="min-w-0 flex-1">
          <button type="button" onClick={onOpen} className="block max-w-full cursor-pointer truncate text-left text-sm font-medium hover:underline">{name}</button>
          <p className="truncate text-xs text-muted-foreground">{what[unit.key]}</p>
        </div>
        {on ? <ActionMenu name={name} deeds={deedsOf(unit.key, on)} ways={waysOf(unit.key)} /> : deedsOf(unit.key, false).slice(0, 1).map((deed) => <DeedButton key={deed.action} deed={deed} variant="default" size="xs">{deed.name.split(' ')[0]}</DeedButton>)}
      </header>
      <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground"><State tone={tone}>{words}</State>{on && unit.since && unit.program === undefined ? `há ${lasting(now - unit.since)}` : ''}{on && unit.program === 'inactive' ? 'liga para gerar páginas' : ''}{instances > 0 ? ` · ${many(instances, 'instância', 'instâncias')}` : ''}{unit.restarts > 0 ? <span className="text-warn">{many(unit.restarts, 'reinício', 'reinícios')}</span> : null}</p>
      <div className="grid grid-cols-2 gap-3 text-xs">
        <span className="min-w-0"><span className="flex justify-between text-muted-foreground">CPU<strong className="text-foreground tabular-nums">{percent(unit.cpuPercent, 1)}</strong></span><Spark className="mt-1 h-5" values={cpu} /></span>
        <span className="min-w-0"><span className="flex justify-between text-muted-foreground">Memória<strong className="text-foreground tabular-nums">{bytes(unit.memoryBytes)}</strong></span><span className="mt-1 block truncate text-muted-foreground" title="Cache de arquivos, que o Linux devolve">{unit.cacheBytes ? `+ ${bytes(unit.cacheBytes)} de cache` : 'sem cache'}</span></span>
      </div>
      {view ? (
        <div className="mt-auto">
          <span aria-hidden="true" className="flex h-3 gap-px">{view.days.slice(-60).map(({ at, percent: value }) => <i key={at} className={`flex-1 rounded-[1px] ${(value === null && 'bg-muted') || (value! >= 99.9 && 'bg-good') || (value! >= 98 && 'bg-warn') || 'bg-bad'}`} />)}</span>
          <p className="mt-1 flex justify-between text-[11px] text-muted-foreground"><span>60 dias</span><span>{uptimeWords(view.percent[30])} em 30 dias</span></p>
        </div>
      ) : null}
    </article>
  );
}

export function ServiceWindow({ service, onClose }: { service: ServiceKey; onClose: () => void }) {
  const { units, uptime } = useLive('units', 'uptime');
  const [range] = useRange();
  const now = useNow();
  const unit = units?.find(({ key }) => key === service);
  const name = serviceNames[service]!;
  if (!unit) return <Summary title={name} onClose={onClose}>{units ? <Nothing title="Este serviço não está na leitura atual" /> : <Waiting />}</Summary>;
  const on = unit.state === 'active';
  const [words, tone] = shown(unit);
  const view = uptime?.[service];
  return (
    <Summary title={name} onClose={onClose} context={<span className="flex flex-wrap items-center gap-x-3"><State tone={tone}>{words}</State><code className="text-xs">{unit.unit}</code></span>}>
      <div className="flex flex-wrap gap-2">{deedsOf(service, on).map((deed) => <DeedButton key={deed.action} deed={deed} variant={(deed.heavy && 'destructive') || (on ? 'outline' : 'default')} />)}</div>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[[unit.program === undefined ? 'No ar há' : 'Ligado há', on && unit.since ? lasting(now - unit.since) : '—'], ['CPU', percent(unit.cpuPercent, 1)], ['Memória', bytes(unit.memoryBytes)], ['Reinícios', whole(unit.restarts)]].map(([label, value]) => <div key={label} className="rounded-lg bg-muted/50 p-2.5"><dt className="text-xs">{label}</dt><dd>{value}</dd></div>)}
      </dl>
      {view ? <div><UptimeBars view={view} name={name} /><UptimeNumbers view={view} now={now} /></div> : null}
      <TimeChart title="Processador" range={range} format={(value) => `${decimal(value)}%`} series={[{ key: `unit.${service}.cpu`, name: 'Processador' }]} />
      <TimeChart title="Memória" range={range} format={bytes} series={[{ key: `unit.${service}.own`, name: 'Do programa' }, { key: `unit.${service}.files`, name: 'Cache de arquivos' }]} />
      <section aria-label="Log do serviço" className="flex h-80 flex-col overflow-hidden rounded-lg border"><LogLines source={logOf[service]} tools={<a className="text-xs" href={hrefOf('logs', { aba: 'linhas', de: logOf[service] })}>Abrir em Logs</a>} /></section>
    </Summary>
  );
}

export default function Services() {
  const { units } = useLive('units', 'uptime', 'processes');
  const investigation = useInvestigation();
  const [range] = useRange();
  const sparks = useSparks((units ?? []).map(({ key }) => `unit.${key}.cpu`), range);
  if (!units) return <div className="p-4"><Waiting rows={6} /></div>;
  // What is stopped comes first.
  const sorted = [...units].sort((one, other) => Number(one.state === 'active') - Number(other.state === 'active'));
  return (
    <div className="grid flex-1 grid-cols-1 content-start gap-3 overflow-auto p-3 sm:grid-cols-2 sm:p-4 xl:grid-cols-4">
      {sorted.map((unit) => <Tile key={unit.key} unit={unit} cpu={sparks[`unit.${unit.key}.cpu`]?.points.map(([, average]) => average) ?? []} onOpen={() => investigation.open({ screen: 'servidor', kind: 'service', service: unit.key })} />)}
    </div>
  );
}

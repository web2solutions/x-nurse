import { useState } from 'react';
import {
  ChartArea, Cpu, Gauge, HardDrive, ListOrdered, MemoryStick, Network,
} from 'lucide-react';
import type { SparkView } from '../../../history.ts';
import type { DiskUseView } from '../../../views.ts';
import EvidenceLocation from '../../../evidence.ts';
import { TimeChart, useRange } from '../../chart.tsx';
import {
  Cores, type Part,
} from '../../components/drawings/rack.tsx';
import Horizon from '../../components/charts/horizon.tsx';
import Treemap, { type Tile } from '../../components/charts/treemap.tsx';
import { Kpi, useSparks } from '../../components/widgets/kpi.tsx';
import { BarCell } from '../../components/widgets/table.tsx';
import { Button } from '../../kit.ts';
import type { Live } from '../../../live.ts';
import { useAsk, useLive, useNow } from '../../live.ts';
import { hrefOf, usePart } from '../../shell/route.ts';
import {
  Board, Kpis, Nothing, Panel, Views, Waiting,
} from '../../shell/shells.tsx';
import { share } from '../../states.ts';
import {
  bytes, decimal, many, percent, serviceNames,
} from '../../words.ts';

const day = 86_400_000;
/** The history accepts twelve lines in one question: the average and eleven CPUs. */
const perChart = 11;

/** When the disk is full if it goes on growing as in the last seven days. */
function Forecast({ used }: { used: number }) {
  const now = useNow();
  const end = Math.floor(now / 3_600_000) * 3_600_000;
  const { value } = useAsk<Record<string, SparkView>>({
    kind: 'sparks', keys: ['disk'], from: end - 7 * day, to: end,
  });
  const points = value?.disk?.points ?? [];
  const [first, last] = [points[0], points.at(-1)];
  if (!first || !last || last[0] - first[0] < 2 * day) return <>Previsão depois de 2 dias de medida</>;
  const perDay = (last[1] - first[1]) / ((last[0] - first[0]) / day);
  if (perDay < 0.02) return <>Não está enchendo</>;
  const days = (100 - used) / perDay;
  return <>{days > 365 ? 'Mais de um ano até encher' : `Enche em ${many(Math.round(days), 'dia', 'dias')}, neste ritmo`}</>;
}

const places: Readonly<Record<string, readonly [string, string]>> = {
  database: ['Banco de dados', 'var(--chart-1)'], backups: ['Cópias do banco', 'var(--chart-2)'], releases: ['Versões do produto', 'var(--chart-3)'], logs: ['Logs', 'var(--chart-4)'], panel: ['Histórico do painel', 'color-mix(in oklab, var(--chart-1) 50%, var(--foreground))'],
};

function Disk({ total, used }: { total: number; used: number }) {
  const { value: use, problem } = useAsk<DiskUseView>({ kind: 'disk-use' });
  const known: Part[] = (use?.parts ?? []).map(({ key, bytes: size }) => ({
    key, name: places[key]?.[0] ?? key, bytes: size, color: places[key]?.[1] ?? 'var(--chart-5)',
  }));
  const system = Math.max(0, used - known.reduce((sum, { bytes: size }) => sum + size, 0));
  return (
    <div className="flex h-full flex-col gap-2">
      <p className="flex items-baseline gap-2"><strong className="text-2xl tabular-nums">{bytes(total - used)}</strong><span className="text-muted-foreground">livres de {bytes(total)}</span></p>
      <div className="min-h-0 flex-1"><Treemap least={110} label="O que ocupa o disco" format={bytes} tiles={known.map(({
        key, name, bytes: value, color,
      }) => ({
        key, name, value, color,
      }))} /></div>
      <p className="text-xs text-muted-foreground">{bytes(system)} são do Linux e dos programas. {problem ?? <Forecast used={share(used, total)} />}</p>
    </div>
  );
}

const tints = ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)', 'var(--chart-4)', 'var(--chart-5)'];
/** Every service, then what is of nobody known. */
function memoryTiles(host: Live['host'], units: Live['units'] | undefined): Tile[] {
  const services = (units ?? []).filter(({ memoryBytes }) => (memoryBytes ?? 0) > 0);
  const known = services.reduce((sum, { memoryBytes }) => sum + memoryBytes!, 0);
  return [
    ...services.map(({ key, memoryBytes, cpuPercent }, index) => ({
      key, name: serviceNames[key] ?? key, value: memoryBytes!, color: tints[index % tints.length]!, note: `CPU ${percent(cpuPercent, 1)}`, href: EvidenceLocation.href({ screen: 'servidor', kind: 'service', service: key }),
    })),
    {
      key: 'other', name: 'Outros programas', value: Math.max(0, host.memory.usedBytes - known), color: 'var(--muted-foreground)', href: hrefOf('servidor', { aba: 'processos' }),
    },
  ];
}

function Heaviest() {
  const { table } = useLive('table');
  const [by, setBy] = useState<'cpuPercent' | 'memoryBytes'>('memoryBytes');
  if (!table) return <Waiting />;
  const rows = [...table].filter(({ kernel }) => !kernel).sort((one, other) => other[by] - one[by]).slice(0, 7);
  const most = Math.max(rows[0]?.[by] ?? 1, 0.1);
  return (
    <div className="grid gap-2">
      <div role="group" aria-label="Ordem" className="flex w-fit rounded-lg bg-muted p-0.5">
        <Button size="xs" variant={by === 'memoryBytes' ? 'outline' : 'ghost'} aria-pressed={by === 'memoryBytes'} onClick={() => setBy('memoryBytes')}>Memória</Button>
        <Button size="xs" variant={by === 'cpuPercent' ? 'outline' : 'ghost'} aria-pressed={by === 'cpuPercent'} onClick={() => setBy('cpuPercent')}>CPU</Button>
      </div>
      <ul className="grid gap-0.5">
        {rows.map((row) => (
          <li key={row.pid}><a href={EvidenceLocation.href({
            screen: 'servidor', kind: 'process', pid: row.pid, startedAt: row.startedAt,
          })} className="flex min-h-8 items-center gap-2 rounded-md px-2 text-[13px] text-foreground no-underline hover:bg-muted"><span className="min-w-0 flex-1 truncate">{row.name} <span className="text-xs text-muted-foreground">{row.pid}</span></span><BarCell share={(row[by] / most) * 100}>{by === 'cpuPercent' ? percent(row.cpuPercent, 1) : bytes(row.memoryBytes)}</BarCell></a></li>
        ))}
      </ul>
    </div>
  );
}

/** 040/FR-018, FR-025: every CPU, and who uses the memory, the disk, and the network. */
export default function ServerOverview() {
  const { host, units } = useLive('host', 'units');
  const [range] = useRange();
  const [group, setGroup] = useState(0);
  const [look, setLook] = usePart('desenho', 'faixas');
  const sparks = useSparks(['load', 'cpu', 'memory', 'disk', 'net.in', 'net.out'], range);
  if (!host) return <Nothing title="Os recursos do servidor estão sem leitura">Serviços e processos continuam nas outras partes.</Nothing>;
  const active = (host.cpus ?? []).filter(({ endedAt }) => endedAt === null)
    .sort((one, other) => one.id.localeCompare(other.id, undefined, { numeric: true }));
  const groups = Math.max(1, Math.ceil(active.length / perChart));
  const shown = active.slice(Math.min(group, groups - 1) * perChart, (Math.min(group, groups - 1) + 1) * perChart);
  const series = [{ key: 'cpu', name: 'Média' }, ...shown.map((cpu) => ({ key: cpu.historyKey, name: `CPU ${cpu.id.replace(/^cpu/u, '')}` }))];
  const load = host.load[0] ?? 0;
  const count = Math.max(1, active.length || host.perCore.length);
  const memory = share(host.memory.usedBytes, host.memory.totalBytes);
  const disk = host.disks[0];
  const full = disk ? share(disk.usedBytes, disk.totalBytes) : 0;
  const measure = (name: 'cpu' | 'memory' | 'disk' | 'network') => EvidenceLocation.href({ screen: 'servidor', kind: 'host', measure: name });
  return (
    <Board className="lg:grid-rows-[auto_minmax(300px,1.2fr)_minmax(250px,1fr)]">
      <Kpis>
        <Kpi range={range} icon={<Cpu />} label="Processador" value={percent(host.cpuPercent)} note={`média de ${many(count, 'CPU', 'CPUs')}`} href={measure('cpu')} spark={sparks.cpu} top={100} good="down" tone={(host.cpuPercent ?? 0) >= 90 ? 'bad' : 'calm'} />
        <Kpi range={range} icon={<Gauge />} label="Fila de trabalho" value={decimal(load, 2)} note={load > count ? 'mais trabalho que CPUs' : `folga até ${count}`} href={hrefOf('servidor', { aba: 'processos' })} spark={sparks.load} good="down" tone={load > count ? 'warn' : 'calm'} />
        <Kpi range={range} icon={<MemoryStick />} label="Memória" value={percent(memory)} note={`${bytes(host.memory.totalBytes - host.memory.usedBytes)} livres`} href={measure('memory')} spark={sparks.memory} top={100} good="down" tone={memory >= 90 ? 'bad' : 'calm'} />
        <Kpi range={range} icon={<HardDrive />} label="Disco" value={percent(full)} note={disk ? `${bytes(disk.totalBytes - disk.usedBytes)} livres` : undefined} href={measure('disk')} spark={sparks.disk} top={100} good="down" tone={(full >= 90 && 'bad') || (full >= 75 && 'warn') || 'calm'} />
        <Kpi range={range} icon={<Network />} label="Enviando" value={host.network ? `${bytes(host.network.outPerSecond)}/s` : '—'} href={measure('network')} spark={sparks['net.out']} />
      </Kpis>
      <Panel title="CPUs" icon={<Cpu />} topics={['host']} className="lg:col-span-4" note={`${active.length} disponíveis`} help="Uso de cada CPU agora, lido a cada 2 segundos. Clique em uma para ver o histórico dela. A média do servidor é outra conta e fica no gráfico ao lado.">
        <Cores cpus={host.cpus} />
        {(host.cpus ?? []).some(({ endedAt }) => endedAt !== null) ? <p className="mt-3 text-xs text-muted-foreground">CPUs que saíram do servidor continuam no histórico de cada endereço guardado.</p> : null}
      </Panel>
      <Panel
        title="Média e cada CPU"
        icon={<ChartArea />}
        className="lg:col-span-8"
        help="Em faixas, cada CPU tem a sua linha, e o que passa de 25%, 50% e 75% dobra por cima em cor mais forte. Em linhas, todas ficam no mesmo gráfico, com a média."
        tools={(
          <>
            {groups > 1 ? <span className="flex items-center gap-1 text-xs text-muted-foreground"><Button size="xs" variant="outline" disabled={group === 0} onClick={() => setGroup(group - 1)}>Grupo anterior</Button>{group + 1} de {groups}<Button size="xs" variant="outline" disabled={group + 1 >= groups} onClick={() => setGroup(group + 1)}>Próximo grupo</Button></span> : null}
            <Views label="Desenho" value={look} onChange={setLook} options={[{ value: 'faixas', name: 'Faixas' }, { value: 'linhas', name: 'Linhas' }]} />
          </>
        )}
      >
        {look === 'faixas' ? (
          <Horizon label="Uso da média e de cada CPU no tempo" minutes={Number(range)} top={100} format={(value) => percent(value, value < 10 ? 1 : 0)} rows={series.map(({ key, name }) => ({ key, name, ...(key === 'cpu' ? {} : { href: EvidenceLocation.href({ screen: 'servidor', kind: 'cpu', id: key }) }) }))} />
        ) : <TimeChart fill title="Média e cada CPU" range={range} top={100} format={(value) => percent(value, value < 10 ? 1 : 0)} series={series} />}
      </Panel>
      <Panel title="Quem usa a memória" icon={<MemoryStick />} topics={['host', 'units']} className="lg:col-span-4" help="Cache de arquivos é o que o Linux guarda para abrir mais rápido. Ele devolve sozinho quando um programa precisa, por isso não conta como uso.">
        <p className="mb-3 flex items-baseline gap-2"><strong className="text-2xl tabular-nums">{bytes(host.memory.usedBytes)}</strong><span className="text-muted-foreground">em uso de {bytes(host.memory.totalBytes)}, mais {bytes(host.memory.cacheBytes)} de cache</span></p>
        <div className="h-[calc(100%-2.75rem)] min-h-32"><Treemap
          least={120}
          label="Quem usa a memória"
          format={bytes}
          tiles={memoryTiles(host, units)}
        /></div>
      </Panel>
      <Panel title="O que enche o disco" icon={<HardDrive />} topics={['host']} className="lg:col-span-4">{disk ? <Disk total={disk.totalBytes} used={disk.usedBytes} /> : <Waiting />}</Panel>
      <Panel title="Mais pesados agora" icon={<ListOrdered />} topics={['table']} className="lg:col-span-4" tools={<Button asChild size="xs" variant="ghost"><a href={hrefOf('servidor', { aba: 'processos' })}>Todos</a></Button>}><Heaviest /></Panel>
    </Board>
  );
}

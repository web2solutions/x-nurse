import {
  ArrowDownToLine, ArrowUpFromLine, HardDrive, MemoryStick,
} from 'lucide-react';
import { cn } from 'cn';
import type { Live } from '../../../live.ts';
import EvidenceLocation from '../../../evidence.ts';
import { useTrail } from '../../live.ts';
import { share } from '../../states.ts';
import { bytes, percent, serviceNames } from '../../words.ts';
import Spark from '../widgets/spark.tsx';

const color = (value: number | null) => (
  (value !== null && value >= 90 && 'var(--bad)') || (value !== null && value >= 75 && 'var(--warn)') || 'var(--chart-1)');
const nameOf = (id: string) => `CPU ${id.replace(/^cpu/u, '')}`;
export const mostWaves = 16;

/** The chip fills with its use. */
function Chip({ value }: { value: number | null }) {
  const full = Math.max(0, Math.min(100, value ?? 0)) * 0.2;
  return (
    <svg viewBox="0 0 36 36" className="size-9" aria-hidden="true">
      {[10, 18, 26].map((place) => (
        <g key={place} stroke="var(--muted-foreground)" strokeWidth={2} strokeLinecap="round">
          <path d={`M${place} 2v4M${place} 30v4M2 ${place}h4M30 ${place}h4`} />
        </g>
      ))}
      <rect x={6} y={6} width={24} height={24} rx={4} fill="var(--muted)" stroke="var(--muted-foreground)" strokeWidth={1.5} />
      <rect x={8} y={28 - full} width={20} height={full} rx={2} fill={color(value)} className="level" />
    </svg>
  );
}

/** Every CPU of the server: a wave for each, or a map of colors when there are many (040/FR-018, FR-025). */
export function Cores({ cpus, className }: { cpus: Live['host']['cpus']; className?: string }) {
  const trail = useTrail();
  const active = (cpus ?? []).filter(({ endedAt }) => endedAt === null)
    .sort((one, other) => one.id.localeCompare(other.id, undefined, { numeric: true }));
  if (active.length === 0) return <p className="text-[13px] text-muted-foreground">As CPUs estão sem leitura.</p>;
  if (active.length > mostWaves) {
    return (
      <ul aria-label="Uso de cada CPU" className={cn('grid grid-cols-[repeat(auto-fill,minmax(38px,1fr))] gap-1', className)}>
        {active.map((cpu) => (
          <li key={cpu.historyKey}>
            <a href={EvidenceLocation.href({ screen: 'servidor', kind: 'cpu', id: cpu.historyKey })} aria-label={`${nameOf(cpu.id)}: ${percent(cpu.percent)}`} title={`${nameOf(cpu.id)}: ${percent(cpu.percent)}`} className="grid h-8 place-items-center rounded text-[11px] text-foreground tabular-nums no-underline" style={{ background: `color-mix(in oklab, ${color(cpu.percent)} ${Math.round(12 + (cpu.percent ?? 0) * 0.7)}%, transparent)` }}>{Math.round(cpu.percent ?? 0)}</a>
          </li>
        ))}
      </ul>
    );
  }
  if (active.length > 4) {
    return (
      <ul aria-label="Uso de cada CPU" className={cn('grid grid-cols-[repeat(auto-fill,minmax(64px,1fr))] gap-1.5', className)}>
        {active.map((cpu) => (
          <li key={cpu.historyKey}>
            <a href={EvidenceLocation.href({ screen: 'servidor', kind: 'cpu', id: cpu.historyKey })} aria-label={`${nameOf(cpu.id)}: ${percent(cpu.percent)}. Abrir o histórico`} className="grid gap-0.5 rounded-lg border bg-background/60 px-2 py-1 text-foreground no-underline hover:border-ring">
              <span className="flex items-baseline justify-between text-[11px] text-muted-foreground">{cpu.id.replace(/^cpu/u, '')}<strong className="text-[13px] text-foreground tabular-nums">{percent(cpu.percent)}</strong></span>
              <Spark className="h-4" top={100} color={color(cpu.percent)} values={trail.flatMap(({ cpus: each }) => each[cpu.historyKey] ?? [])} />
            </a>
          </li>
        ))}
      </ul>
    );
  }
  return (
    <ul aria-label="Uso de cada CPU" className={cn('grid gap-2', className)}>
      {active.map((cpu) => (
        <li key={cpu.historyKey}>
          <a href={EvidenceLocation.href({ screen: 'servidor', kind: 'cpu', id: cpu.historyKey })} aria-label={`${nameOf(cpu.id)}: ${percent(cpu.percent)}. Abrir o histórico`} className="grid grid-cols-[auto_1fr_auto] items-center gap-3 rounded-lg border bg-background/60 px-2.5 py-1.5 text-foreground no-underline hover:border-ring">
            <Chip value={cpu.percent} />
            <span className="min-w-0"><span className="text-xs text-muted-foreground">{nameOf(cpu.id)}</span><Spark className="h-6" top={100} color={color(cpu.percent)} values={trail.flatMap(({ cpus: each }) => each[cpu.historyKey] ?? [])} /></span>
            <strong className="w-11 text-right text-lg tabular-nums">{percent(cpu.percent)}</strong>
          </a>
        </li>
      ))}
    </ul>
  );
}

export type Part = { key: string; name: string; bytes: number; color: string };
const memoryColors = ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)', 'var(--chart-4)'];

/** Who uses the memory: the four largest services, the others, the cache, and what is free. */
export function memoryParts(host: Live['host'], units: Partial<Live>['units']): Part[] {
  const services = (units ?? []).filter(({ memoryBytes }) => (memoryBytes ?? 0) > 0)
    .sort((one, other) => other.memoryBytes! - one.memoryBytes!).slice(0, 4);
  const known = services.reduce((sum, { memoryBytes }) => sum + memoryBytes!, 0);
  return [
    ...services.map(({ key, memoryBytes }, index) => ({
      key, name: serviceNames[key] ?? key, bytes: memoryBytes!, color: memoryColors[index]!,
    })),
    {
      key: 'other', name: 'Outros programas', bytes: Math.max(0, host.memory.usedBytes - known), color: 'var(--chart-5)',
    },
    {
      key: 'cache', name: 'Cache de arquivos', bytes: host.memory.cacheBytes, color: 'color-mix(in oklab, var(--chart-1) 35%, var(--muted))',
    },
  ].filter((part) => part.bytes > 0);
}

export function Stack({
  parts, total, label, legend = true, tall = false,
}: { parts: readonly Part[]; total: number; label: string; legend?: boolean; tall?: boolean }) {
  return (
    <div>
      <div role="img" aria-label={`${label}: ${parts.map(({ name, bytes: size }) => `${name} ${bytes(size)}`).join(', ')}`} className={cn('flex gap-px overflow-hidden rounded-md bg-muted', tall ? 'h-7' : 'h-4')}>
        {parts.map((part) => <span key={part.key} title={`${part.name}: ${bytes(part.bytes)}`} style={{ width: `${share(part.bytes, total)}%`, background: part.color }} />)}
      </div>
      {legend ? (
        <ul className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
          {parts.map((part) => (
            <li key={part.key} className="flex items-center gap-1.5"><i aria-hidden="true" className="size-2 shrink-0 rounded-sm" style={{ background: part.color }} /><span className="truncate text-muted-foreground">{part.name}</span><span className="ml-auto tabular-nums">{bytes(part.bytes)}</span></li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/** 040/FR-025: the machine, as if its door was open. */
export default function Rack({ host, units }: { host: Live['host']; units: Partial<Live>['units'] }) {
  const trail = useTrail();
  const disk = host.disks[0];
  const row = 'grid grid-cols-[auto_1fr_auto] items-center gap-3 rounded-lg border bg-background/60 px-2.5 py-2 text-foreground no-underline hover:border-ring';
  const memory = share(host.memory.usedBytes, host.memory.totalBytes);
  const full = disk ? share(disk.usedBytes, disk.totalBytes) : 0;
  return (
    <div className="grid content-start gap-2">
      <Cores cpus={host.cpus} />
      <a href="#servidor?medida=memory&evidencia=host&aba=resumo" aria-label={`Memória: ${bytes(host.memory.usedBytes)} de ${bytes(host.memory.totalBytes)}. Abrir`} className={row}>
        <MemoryStick aria-hidden="true" className="size-7 text-muted-foreground" />
        <span className="min-w-0"><span className="flex justify-between gap-2 text-xs text-muted-foreground"><span>Memória</span><span>{bytes(host.memory.usedBytes)} de {bytes(host.memory.totalBytes)}</span></span>
          <span className="mt-1 block"><Stack label="Memória" legend={false} parts={memoryParts(host, units)} total={host.memory.totalBytes} /></span></span>
        <strong className="w-11 text-right text-lg tabular-nums" style={{ color: memory >= 75 ? color(memory) : undefined }}>{percent(memory)}</strong>
      </a>
      {disk ? (
        <a href="#servidor?medida=disk&evidencia=host&aba=resumo" aria-label={`Disco: ${bytes(disk.usedBytes)} de ${bytes(disk.totalBytes)}. Abrir`} className={row}>
          <HardDrive aria-hidden="true" className="size-7 text-muted-foreground" />
          <span className="min-w-0"><span className="flex justify-between gap-2 text-xs text-muted-foreground"><span>Disco</span><span>{bytes(disk.usedBytes)} de {bytes(disk.totalBytes)}</span></span>
            <span className="mt-1 block h-4 overflow-hidden rounded-md bg-muted"><span className="block h-full rounded-md" style={{ width: `${full}%`, background: color(full) }} /></span></span>
          <strong className="w-11 text-right text-lg tabular-nums" style={{ color: full >= 75 ? color(full) : undefined }}>{percent(full)}</strong>
        </a>
      ) : null}
      <a href="#servidor?medida=network&evidencia=host&aba=resumo" aria-label="Rede: abrir" className="grid grid-cols-2 gap-3 rounded-lg border bg-background/60 px-2.5 py-2 text-foreground no-underline hover:border-ring">
        {([['Recebe', 'in', ArrowDownToLine, 'var(--chart-2)'], ['Envia', 'out', ArrowUpFromLine, 'var(--chart-1)']] as const).map(([name, key, Icon, stroke]) => (
          <span key={key} className="min-w-0">
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground"><Icon aria-hidden="true" className="size-3.5" />{name}<strong className="ml-auto text-foreground tabular-nums">{host.network ? `${bytes(key === 'in' ? host.network.inPerSecond : host.network.outPerSecond)}/s` : '—'}</strong></span>
            <Spark className="mt-1 h-6" color={stroke} values={trail.map((each) => each[key])} />
          </span>
        ))}
      </a>
    </div>
  );
}

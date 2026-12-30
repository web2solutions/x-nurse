import { useMemo, useState } from 'react';
import { CornerDownRight } from 'lucide-react';
import type { ProcessDetail, ProcessRow } from '../../../processes.ts';
import type { ServiceKey } from '../../../services.ts';
import { units } from '../../../services.ts';
import Bubbles from '../../components/charts/bubbles.tsx';
import { useInvestigation } from '../../components/UI/navigation.ts';
import Summary from '../../components/UI/summary.tsx';
import { Copied, LogLines } from '../../components/widgets/log.tsx';
import { BarCell, DataTable, type Column } from '../../components/widgets/table.tsx';
import { Button, Switch } from '../../kit.ts';
import { useAsk, useLive, useNow } from '../../live.ts';
import { usePart } from '../../shell/route.ts';
import {
  Nothing, Sheet, Views, Waiting,
} from '../../shell/shells.tsx';
import {
  bytes, lasting, many, moment, percent, serviceNames, whole,
} from '../../words.ts';
import { logOf } from './services.tsx';

const states: Readonly<Record<string, string>> = {
  R: 'Trabalhando', S: 'Esperando', D: 'Esperando o disco', Z: 'Terminou e ficou', T: 'Pausado', I: 'Livre',
};
const serviceOf = (unit: string | null | undefined): ServiceKey | null => (
  (Object.keys(units) as ServiceKey[]).find((key) => units[key] === unit) ?? null);
const nameOfUnit = (unit: string | null | undefined): string => {
  const known = serviceOf(unit);
  return known ? serviceNames[known]! : unit?.replace(/\.service$/u, '') ?? 'Nenhum';
};

export function ProcessWindow({
  pid, startedAt, onClose, onOpen,
}: { pid: number; startedAt: number | null; onClose: () => void; onOpen: (row: ProcessRow) => void }) {
  const { table } = useLive('table');
  const now = useNow();
  const found = table?.find((row) => row.pid === pid && row.startedAt === startedAt);
  const [kept, setKept] = useState(found);
  if (found && found !== kept) setKept(found);
  const { value, problem } = useAsk<ProcessDetail>(found && startedAt !== null ? { kind: 'process', pid, startedAt } : null);
  const row = found ?? kept;
  if (!row) {
    return (
      <Summary title={`Processo ${pid}`} onClose={onClose}>
        {table ? <Nothing title="Este processo não existe mais">{startedAt === null ? 'O aviso não guardou quando ele começou, então o painel não troca por outro com o mesmo número.' : 'Ele terminou, ou o número agora é de outro processo.'}</Nothing> : <Waiting />}
      </Summary>
    );
  }
  const parent = table?.find((each) => each.pid === row.parent);
  const children = table?.filter((each) => each.parent === row.pid) ?? [];
  const service = serviceOf(row.unit);
  const facts: [string, string, (string | undefined)?][] = [
    ['CPU', percent(row.cpuPercent, 1), 'de um núcleo'], ['Memória', bytes(row.memoryBytes), value?.ownBytes ? `${bytes(value.ownBytes)} só dele` : undefined],
    ['No ar há', lasting(now - row.startedAt), moment(row.startedAt)], ['Estado', states[row.state] ?? row.state, many(row.threads, 'linha de execução', 'linhas de execução')],
    ['Usuário', row.user], ['Serviço', nameOfUnit(row.unit)], ['Leu do disco', bytes(value?.readBytes)], ['Gravou no disco', bytes(value?.writeBytes)],
  ];
  return (
    <Summary title={`${row.name} (${row.pid})`} onClose={onClose}>
      {found ? null : <p className="rounded-lg bg-warn/10 p-3 text-[13px]">Este processo já terminou. Os números são os últimos.</p>}
      <p className="flex items-start gap-2 rounded-lg bg-background p-3"><code className="min-w-0 flex-1 text-xs [overflow-wrap:anywhere]">{row.command || row.name}</code><Copied text={row.command || row.name} /></p>
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">{facts.map(([label, words, note]) => <div key={label} className="min-w-0 rounded-lg bg-muted/50 p-2.5"><dt className="text-xs">{label}</dt><dd className="truncate text-sm">{words}</dd>{note ? <dd className="truncate text-xs font-normal text-muted-foreground">{note}</dd> : null}</div>)}</dl>
      {problem ? <p className="text-[13px] text-warn">{problem}</p> : null}
      {parent || children.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2 text-[13px]">
          {parent ? <Button variant="outline" size="xs" onClick={() => onOpen(parent)}>Quem iniciou: {parent.name}</Button> : null}
          {children.slice(0, 20).map((each) => <Button variant="outline" size="xs" key={each.pid} onClick={() => onOpen(each)}><CornerDownRight aria-hidden="true" />{each.name} {each.pid}</Button>)}
          {children.length > 20 ? <span className="text-muted-foreground">e mais {children.length - 20}</span> : null}
        </div>
      ) : null}
      <details><summary>Conexões ({value?.connections.length ?? 0})</summary>
        <ul className="grid gap-1 text-xs">{value?.connections.map((each, index) => <li key={`${each.local}${each.remote}${index}`} className="grid grid-cols-[48px_1fr_1fr_auto] gap-2 rounded px-2 py-1 odd:bg-muted/50"><span>{each.protocol}</span><code className="truncate">{each.local}</code><code className="truncate">{each.remote}</code><span>{each.state}</span></li>)}</ul></details>
      <details><summary>Arquivos abertos ({value ? whole(value.open.count) : 0}{value?.open.most ? ` de ${whole(value.open.most)}` : ''})</summary>
        <ul className="grid gap-1 text-xs">{value?.open.files.map((file) => <li key={file} className="[overflow-wrap:anywhere]"><code>{file}</code></li>)}</ul></details>
      {service ? <section aria-label="Log do serviço" className="flex h-72 flex-col overflow-hidden rounded-lg border"><LogLines source={logOf[service]} /></section> : null}
      <p className="text-xs text-muted-foreground">As variáveis de ambiente nunca aparecem aqui, porque guardam senhas.</p>
    </Summary>
  );
}

type Placed = { row: ProcessRow; depth: number };

export default function Processes() {
  const { table } = useLive('table');
  const now = useNow();
  const investigation = useInvestigation();
  const [tree, setTree] = useState(false);
  const [kernel, setKernel] = useState(false);
  const [look, setLook] = usePart('desenho', 'tabela');
  const rows = useMemo((): Placed[] => {
    const visible = (table ?? []).filter((row) => kernel || !row.kernel);
    if (!tree) return visible.map((row) => ({ row, depth: 0 }));
    const sorted = [...visible].sort((one, other) => other.memoryBytes - one.memoryBytes);
    const known = new Set(visible.map(({ pid }) => pid));
    const children = Map.groupBy(sorted, (row) => (known.has(row.parent) ? row.parent : 0));
    const walk = (
      parent: number,
      depth: number,
    ): Placed[] => (children.get(parent) ?? []).flatMap((row) => [{ row, depth }, ...walk(row.pid, depth + 1)]);
    return walk(0, 0);
  }, [table, tree, kernel]);
  if (!table) return <div className="p-4"><Waiting rows={8} /></div>;
  const most = Math.max(1, ...table.map(({ memoryBytes }) => memoryBytes));
  const all: Column<Placed>[] = [
    {
      key: 'name',
      name: 'Processo',
      opens: false,
      value: ({ row }) => row.name,
      className: 'max-w-sm',
      cell: ({ row, depth }) => (
        <span className="flex items-center gap-1.5" style={{ paddingLeft: depth * 16 }}>
          {depth > 0 ? <CornerDownRight aria-hidden="true" className="size-3 shrink-0 text-muted-foreground" /> : null}
          <span className="grid min-w-0"><button type="button" className="cursor-pointer truncate text-left font-medium hover:underline" onClick={() => investigation.open({
            screen: 'servidor', kind: 'process', pid: row.pid, startedAt: row.startedAt,
          })}>{row.name}</button><span className="truncate text-xs text-muted-foreground">{row.command}</span></span>
        </span>
      ),
    },
    {
      key: 'pid', name: 'Número', value: ({ row }) => row.pid, right: true, cell: ({ row }) => row.pid, from: 'md',
    },
    {
      key: 'cpu', name: 'CPU', value: ({ row }) => row.cpuPercent, cell: ({ row }) => <BarCell share={row.cpuPercent} tone={row.cpuPercent >= 80 ? 'warn' : 'calm'}>{percent(row.cpuPercent, 1)}</BarCell>,
    },
    {
      key: 'memory', name: 'Memória', value: ({ row }) => row.memoryBytes, cell: ({ row }) => <BarCell share={(row.memoryBytes / most) * 100}>{bytes(row.memoryBytes)}</BarCell>,
    },
    {
      key: 'service', name: 'Serviço', value: ({ row }) => nameOfUnit(row.unit), cell: ({ row }) => nameOfUnit(row.unit), from: 'md',
    },
    {
      key: 'user', name: 'Usuário', value: ({ row }) => row.user, cell: ({ row }) => row.user, from: 'lg',
    },
    {
      key: 'state', name: 'Estado', value: ({ row }) => states[row.state] ?? row.state, cell: ({ row }) => states[row.state] ?? row.state, from: 'lg',
    },
    {
      key: 'start', name: 'No ar há', value: ({ row }) => row.startedAt, right: true, cell: ({ row }) => <span title={moment(row.startedAt)}>{lasting(now - row.startedAt)}</span>, from: 'sm',
    },
    {
      key: 'threads', name: 'Linhas', value: ({ row }) => row.threads, right: true, cell: ({ row }) => row.threads, off: true,
    },
  ];
  const looks = <Views label="Desenho" value={look} onChange={setLook} options={[{ value: 'tabela', name: 'Tabela' }, { value: 'bolhas', name: 'Bolhas' }]} />;
  if (look === 'bolhas') {
    const shown = (table ?? []).filter((row) => !row.kernel).sort((one, other) => other.memoryBytes - one.memoryBytes)
      .slice(0, 160);
    const groups = [...new Set(shown.map(({ unit }) => nameOfUnit(unit)))].map((name) => ({
      name,
      bytes: shown.filter(({ unit }) => nameOfUnit(unit) === name)
        .reduce((sum, { memoryBytes }) => sum + memoryBytes, 0),
    }))
      .sort((one, other) => other.bytes - one.bytes);
    const main = groups.slice(0, 11).map(({ name }) => name);
    const groupOf = (row: ProcessRow) => (main.includes(nameOfUnit(row.unit)) ? nameOfUnit(row.unit) : 'Outros');
    return (
      <div className="flex min-h-0 flex-1 flex-col gap-2 p-3 sm:p-4">
        <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground"><span className="mr-auto">Tamanho é a memória. Cor é o uso de CPU. Clique em um para abrir.</span>{looks}</div>
        <div className="min-h-0 flex-1 overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10"><Bubbles
          label="Processos por serviço"
          format={bytes}
          groups={[...main, ...(groups.length > 11 ? ['Outros'] : [])].map((name) => ({ key: name, name }))}
          bubbles={shown.map((row) => ({
            key: `${row.pid}-${row.startedAt}`,
            name: row.name,
            group: groupOf(row),
            value: row.memoryBytes,
            note: `CPU ${percent(row.cpuPercent, 1)} · processo ${row.pid} · ${row.user}`,
            color: (row.cpuPercent >= 80 && 'var(--bad)') || (row.cpuPercent >= 30 && 'var(--warn)') || (row.cpuPercent >= 2 && 'var(--chart-2)') || 'var(--chart-1)',
            onOpen: () => investigation.open({
              screen: 'servidor', kind: 'process', pid: row.pid, startedAt: row.startedAt,
            }),
          }))}
        /></div>
      </div>
    );
  }
  return (
    <Sheet>
      <DataTable
        key={String(tree)}
        name="processos"
        label="Processos"
        rows={rows}
        columns={tree ? all.map(({ value: _value, ...column }) => column) : all}
        keyOf={({ row }) => `${row.pid}-${row.startedAt}`}
        find={({ row }) => `${row.pid} ${row.name} ${row.command} ${row.user} ${row.unit ?? ''}`}
        search="Procurar processo"
        {...(tree ? {} : { order: { key: 'memory', down: true } })}
        facets={[
          { key: 'service', name: 'Serviço', of: ({ row }) => nameOfUnit(row.unit) },
          { key: 'user', name: 'Usuário', of: ({ row }) => row.user },
          { key: 'state', name: 'Estado', of: ({ row }) => states[row.state] ?? row.state },
        ]}
        onOpen={({ row }) => investigation.open({
          screen: 'servidor', kind: 'process', pid: row.pid, startedAt: row.startedAt,
        })}
        tools={(
          <>
            {looks}
            <label className="flex items-center gap-1.5 text-xs text-foreground"><Switch size="sm" checked={tree} onCheckedChange={setTree} />Quem iniciou quem</label>
            <label className="flex items-center gap-1.5 text-xs text-foreground max-md:hidden"><Switch size="sm" checked={kernel} onCheckedChange={setKernel} />Do Linux</label>
          </>
        )}
        empty={<Nothing title="Nenhum processo assim" />}
      />
    </Sheet>
  );
}

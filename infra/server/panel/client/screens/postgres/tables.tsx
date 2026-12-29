import { useState } from 'react';
import { Eraser } from 'lucide-react';
import type { TableView } from '../../../views.ts';
import Treemap, { type Tile } from '../../components/charts/treemap.tsx';
import { BarCell, DataTable, type Column } from '../../components/widgets/table.tsx';
import { useNow } from '../../live.ts';
import { Help, Nothing } from '../../shell/shells.tsx';
import {
  bytes, exact, lasting, many, percent, whole,
} from '../../words.ts';

const deadShare = ({ rows, dead }: TableView) => (rows + dead === 0 ? 0 : (dead / (rows + dead)) * 100);
/** PostgreSQL cleans by itself at a fifth of the table, so more than that is late. */
const isDirty = (table: TableView) => table.dead > 1000 && deadShare(table) >= 25;
export const tilesOf = (
  tables: readonly TableView[],
  open: (table: TableView) => void,
  on?: string | null,
): Tile[] => tables.map((table) => ({
  key: table.name,
  name: table.name,
  value: table.bytes,
  color: isDirty(table) ? 'var(--warn)' : 'var(--chart-1)',
  note: `${many(table.rows, 'linha', 'linhas')} · ${whole(table.dead)} apagadas`,
  onOpen: () => open(table),
  ...(on === undefined ? {} : { on: on === table.name }),
}));

export default function Tables({ tables, total }: { tables: readonly TableView[]; total: number }) {
  const now = useNow();
  const [chosen, setChosen] = useState<string | null>(null);
  const most = Math.max(1, ...tables.map((table) => table.bytes));
  const columns: Column<TableView>[] = [
    {
      key: 'name', name: 'Tabela', value: ({ name }) => name, cell: ({ name }) => <strong className="font-mono text-[13px] font-medium">{name}</strong>,
    },
    {
      key: 'bytes', name: 'Tamanho', value: (table) => table.bytes, cell: (table) => <BarCell share={(table.bytes / most) * 100}>{bytes(table.bytes)}</BarCell>,
    },
    {
      key: 'share', name: 'Do banco', right: true, value: (table) => table.bytes / total, cell: (table) => percent((table.bytes / total) * 100, 1), from: 'md',
    },
    {
      key: 'rows', name: 'Linhas', right: true, value: ({ rows }) => rows, cell: ({ rows }) => whole(rows),
    },
    {
      key: 'dead', name: 'Apagadas', value: ({ dead }) => dead, cell: (table) => <BarCell share={deadShare(table)} tone={isDirty(table) ? 'warn' : 'calm'}>{whole(table.dead)}</BarCell>, from: 'sm',
    },
    {
      key: 'cleaned', name: 'Limpa', right: true, value: ({ cleanedAt }) => cleanedAt, cell: ({ cleanedAt }) => (cleanedAt ? <span title={exact(cleanedAt)}>há {lasting(now - cleanedAt)}</span> : 'Ainda não'), from: 'md',
    },
  ];
  const dirty = tables.filter(isDirty).length;
  if (tables.length === 0) return <Nothing title="Nenhuma tabela ainda" />;
  return (
    <div className="flex min-h-0 flex-1 flex-col lg:overflow-hidden">
      <section aria-label="Tamanho de cada tabela" className="flex shrink-0 flex-col gap-2 p-3 sm:p-4 lg:h-[42%]">
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span>{many(tables.length, 'tabela', 'tabelas')}. Área é o tamanho.</span>
          {dirty > 0 ? <span className="inline-flex items-center gap-1 text-warn"><Eraser aria-hidden="true" className="size-3.5" />{many(dirty, 'espera limpeza', 'esperam limpeza')}</span> : null}
          <Help label="O que são linhas apagadas">Uma linha apagada ou alterada fica no disco até a limpeza automática do PostgreSQL. Com muitas, a tabela cresce e as leituras ficam lentas.</Help>
          {chosen ? <button type="button" className="ml-auto cursor-pointer text-foreground underline" onClick={() => setChosen(null)}>Mostrar todas</button> : null}
        </div>
        <div className="min-h-44 flex-1"><Treemap label="Tamanho de cada tabela" format={bytes} tiles={tilesOf(tables, ({ name }) => setChosen(chosen === name ? null : name), chosen)} /></div>
      </section>
      <div className="flex min-h-0 flex-1 flex-col border-t"><DataTable key={chosen ?? ''} name="tabelas" label="Tabelas" rows={chosen ? tables.filter(({ name }) => name === chosen) : tables} columns={columns} keyOf={({ name }) => name} find={({ name }) => name} search="Procurar tabela" order={{ key: 'bytes', down: true }} empty={<Nothing title="Nenhuma tabela assim" />} /></div>
    </div>
  );
}

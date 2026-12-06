import { useState } from 'react';
import { Beaker, Droplets, Plus, Search, Snowflake } from 'lucide-react';
import {
  Badge, Button, Card, Dialog, Field, Input, PageHeader, Progress, Select, TBody, TD, TH, THead, TR, Table, Tabs,
} from '@x-nurse/ui';
import { inventory, type InventoryItem } from '@x-nurse/fixtures';

type Filter = 'all' | 'reconstituted' | 'sealed';

const stateBadge = { reconstituted: ['default', 'Reconstituído'], sealed: ['secondary', 'Lacrado'], empty: ['danger', 'Vazio'] } as const;

export function InventoryPage() {
  const [filter, setFilter] = useState<Filter>('all');
  const [target, setTarget] = useState<InventoryItem | null>(null);
  const [water, setWater] = useState(2);
  const list = inventory.filter((i) => filter === 'all' || i.state === filter);
  const vialMg = target ? Number.parseFloat(target.remaining.replace(',', '.')) : 0;
  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHeader
        title="Estoque"
        description="5 itens · 2 reconstituídos · valor estimado US$ 312"
        actions={<><Button variant="outline"><Beaker /> Receber pedido</Button><Button><Plus /> Adicionar item</Button></>}
      />
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <Tabs<Filter> label="Filtrar estoque" value={filter} onChange={setFilter} tabs={[{ id: 'all', label: 'Todos' }, { id: 'reconstituted', label: 'Reconstituídos' }, { id: 'sealed', label: 'Lacrados' }]} />
        <div className="relative sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-subtle" aria-hidden />
          <Input aria-label="Buscar no estoque" placeholder="Buscar produto ou lote" className="pl-9" />
        </div>
      </div>

      <Card className="hidden md:block">
        <Table>
          <THead><TR><TH>Produto</TH><TH>Estado</TH><TH className="w-48">Restante</TH><TH>Concentração</TH><TH>Validade</TH><TH>Local</TH><TH className="text-right">Ações</TH></TR></THead>
          <TBody>
            {list.map((i) => {
              const [v, l] = stateBadge[i.state];
              return (
                <TR key={i.id}>
                  <TD><p className="font-medium">{i.product}</p><p className="font-mono text-xs text-subtle">{i.lot}</p></TD>
                  <TD><Badge variant={v}>{l}</Badge></TD>
                  <TD><div className="space-y-1.5"><Progress value={i.remainingPct} tone={i.remainingPct < 25 ? 'danger' : 'primary'} label={`${i.product}: ${i.remainingPct}%`} /><p className="font-mono text-xs text-muted tabular-nums">{i.remaining} · {i.remainingPct}%</p></div></TD>
                  <TD className="font-mono tabular-nums">{i.concentration}</TD>
                  <TD><p className="tabular-nums">{i.expires}</p><p className={i.daysLeft <= 7 ? 'text-xs text-danger' : i.daysLeft <= 15 ? 'text-xs text-accent' : 'text-xs text-subtle'}>{i.daysLeft} dias</p></TD>
                  <TD><span className="inline-flex items-center gap-1 text-muted"><Snowflake className="size-3.5" aria-hidden />{i.location}</span></TD>
                  <TD className="text-right">{i.state === 'sealed' ? <Button size="sm" variant="secondary" onClick={() => setTarget(i)}><Droplets /> Reconstituir</Button> : <Button size="sm" variant="ghost">Detalhes</Button>}</TD>
                </TR>
              );
            })}
          </TBody>
        </Table>
      </Card>

      <ul className="space-y-3 md:hidden">
        {list.map((i) => {
          const [v, l] = stateBadge[i.state];
          return (
            <li key={i.id}>
              <Card className="space-y-3 p-4">
                <div className="flex items-start justify-between"><div><p className="font-medium">{i.product}</p><p className="font-mono text-xs text-subtle">{i.lot} · vence {i.expires}</p></div><Badge variant={v}>{l}</Badge></div>
                <Progress value={i.remainingPct} tone={i.remainingPct < 25 ? 'danger' : 'primary'} label={`${i.product}: ${i.remainingPct}%`} />
                <div className="flex items-center justify-between text-xs text-muted"><span className="font-mono">{i.remaining}</span>{i.state === 'sealed' ? <Button size="sm" variant="secondary" onClick={() => setTarget(i)}><Droplets /> Reconstituir</Button> : <span>{i.daysLeft} dias</span>}</div>
              </Card>
            </li>
          );
        })}
      </ul>

      <Dialog
        open={target !== null}
        onClose={() => setTarget(null)}
        title={`Reconstituir ${target?.product ?? ''}`}
        description={`Lote ${target?.lot ?? ''} · ${target?.remaining ?? ''}`}
        footer={<><Button variant="ghost" onClick={() => setTarget(null)}>Cancelar</Button><Button onClick={() => setTarget(null)}>Confirmar reconstituição</Button></>}
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Água bacteriostática (ml)">{(id) => <Input id={id} type="number" min={0.5} step={0.5} value={water} onChange={(e) => setWater(Number(e.target.value))} />}</Field>
            <Field label="Diluente">{(id) => <Select id={id}><option>Água bacteriostática</option><option>Água estéril</option></Select>}</Field>
          </div>
          <dl className="grid grid-cols-3 gap-3 rounded-lg border border-border bg-surface p-3 text-sm">
            <div><dt className="text-xs text-subtle">Concentração</dt><dd className="font-mono text-primary tabular-nums">{water > 0 ? (vialMg / water).toFixed(2) : '—'} mg/ml</dd></div>
            <div><dt className="text-xs text-subtle">Validade</dt><dd className="font-mono tabular-nums">28 dias</dd></div>
            <div><dt className="text-xs text-subtle">Vence em</dt><dd className="font-mono tabular-nums">03/01/2027</dd></div>
          </dl>
        </div>
      </Dialog>
    </div>
  );
}

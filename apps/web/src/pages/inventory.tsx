import { type FormEvent, useCallback, useEffect, useState } from 'react';
import {
  Archive, Droplets, Plus, Syringe,
} from 'lucide-react';
import {
  Badge, Button, Card, Dialog, Field, Input, PageHeader, Progress, Select, TBody, TD,
  TH, THead, TR, Table, Tabs,
} from '@x-nurse/ui';
import {
  ApiFailure, type InventoryItem, type ItemState, type Product, type Protocol,
} from '@x-nurse/contracts';
import { api } from '../api';
import { useSession } from '../session';
import { ListEmpty } from '../empty';

type View = 'active' | 'archive';
type Action = { kind: 'reconstitute' | 'use'; item: InventoryItem } | null;

const stateBadge: Record<ItemState, readonly ['default' | 'secondary' | 'danger' | 'warning', string]> = {
  arriving: ['warning', 'A caminho'],
  sealed: ['secondary', 'Lacrado'],
  in_use: ['default', 'Em uso'],
  empty: ['danger', 'Finalizado'],
  discarded: ['danger', 'Descartado'],
};

const refusals: Record<string, string> = {
  owner_only: 'Somente o dono do grupo gerencia esta área. Suas doses ficam em Hoje.',
  product_missing: 'Escolha um produto publicado no catálogo.',
  quantity_invalid: 'Informe quantidades maiores que zero.',
  not_sealed: 'Este item já foi aberto.',
  reconstitution_not_needed: 'Este item não precisa de reconstituição.',
  reconstitution_needed: 'Reconstitua o item antes de usar.',
  not_in_use: 'Abra ou reconstitua o item antes de registrar uso.',
  amount_over_remaining: 'A quantidade passa do que resta no item.',
  already_finished: 'Este item já foi finalizado.',
  cycle_open: 'Já existe um protocolo aberto para este produto. Escolha-o para ligar o item.',
  protocol_mismatch: 'O protocolo escolhido é de outro produto.',
  validation_failed: 'Revise os campos.',
  unauthorized: 'Sua sessão terminou. Entre de novo.',
};

const mg = (value: number) => `${value.toLocaleString('pt-BR', { maximumFractionDigits: 3 })} mg`;

const localDate = (day: string | null) => (day ? day.split('-').reverse().join('/') : '—');

const failure = (error: unknown) => refusals[error instanceof ApiFailure ? error.code : ''] ?? 'Não foi possível concluir. Tente de novo.';

/** Decimal inputs accept a comma, as people in Brazil type them. */
const decimal = { inputMode: 'decimal', pattern: '[0-9]+([.,][0-9]+)?', autoComplete: 'off' } as const;

const numberOf = (data: FormData, name: string) => {
  const raw = String(data.get(name) ?? '').replace(',', '.').trim();
  return raw === '' ? null : Number(raw);
};

/** The group's inventory from the API (001/FR-007 to FR-009, FR-020, FR-046). */
export function InventoryPage() {
  const { state } = useSession();
  const token = state.status === 'signed_in' ? state.session.accessToken : '';
  const [view, setView] = useState<View>('active');
  const [items, setItems] = useState<InventoryItem[] | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [protocols, setProtocols] = useState<Protocol[]>([]);
  const [adding, setAdding] = useState(false);
  const [liquid, setLiquid] = useState(false);
  const [action, setAction] = useState<Action>(null);
  const [volume, setVolume] = useState('2');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setItems(await api.inventory(token, view === 'archive'));
    } catch (problem) {
      setError(failure(problem));
    }
  }, [token, view]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    void api.publicProducts().then(setProducts, () => setProducts([]));
  }, []);

  const run = async (work: () => Promise<InventoryItem>, done: string) => {
    setError(null);
    setNotice(null);
    try {
      await work();
      setNotice(done);
      setAdding(false);
      setAction(null);
      await load();
    } catch (problem) {
      setError(failure(problem));
    }
  };

  const add = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    void run(() => api.addItem(token, {
      productSlug: String(data.get('product') ?? ''),
      quantityMode: liquid ? 'liquid' : 'mass',
      totalMg: liquid ? null : numberOf(data, 'totalMg'),
      concentrationMgPerMl: liquid ? numberOf(data, 'concentration') : null,
      volumeMl: liquid ? numberOf(data, 'volume') : null,
      needsReconstitution: !liquid && data.get('needsReconstitution') === 'on',
      batch: String(data.get('batch') ?? '') || null,
      protocolId: String(data.get('protocol') ?? '') || null,
    }), 'Item adicionado ao estoque.');
  };

  const act = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!action) {
      return;
    }
    const data = new FormData(event.currentTarget);
    const { item } = action;
    if (action.kind === 'reconstitute') {
      void run(() => api.reconstitute(token, item.id, {
        volumeMl: numberOf(data, 'volume') ?? 0,
        day: String(data.get('day') ?? '') || null,
      }), `${item.productName} reconstituído.`);
    } else {
      void run(() => api.useItem(token, item.id, numberOf(data, 'amount') ?? 0), 'Uso registrado.');
    }
  };

  const target = action?.item;
  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHeader
        title="Estoque"
        description={items ? `${items.length} ${items.length === 1 ? 'item' : 'itens'} ${view === 'archive' ? 'no arquivo' : 'ativos'}` : 'Carregando…'}
        actions={<Button onClick={() => { setAdding(true); setError(null); void api.protocols(token).then(setProtocols, () => setProtocols([])); }}><Plus /> Adicionar item</Button>}
      />
      <Tabs<View> label="Ver estoque" value={view} onChange={setView} tabs={[{ id: 'active', label: 'Ativos' }, { id: 'archive', label: 'Arquivo' }]} />
      {error ? <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{error}</p> : null}
      {notice ? <p role="status" className="rounded-lg border border-success/30 bg-success/10 p-3 text-sm text-success">{notice}</p> : null}

      {items && items.length === 0 ? (
        <ListEmpty
          testId="empty-inventory"
          variant="estoque"
          title={view === 'archive' ? 'Arquivo vazio' : 'Nenhum item'}
          description={view === 'archive' ? 'Itens finalizados aparecem aqui.' : 'Adicione o primeiro frasco ou pote. Ele entra lacrado e o restante vem dos registros de uso.'}
        />
      ) : (
        <Card>
          <Table>
            <THead><TR><TH>Produto</TH><TH>Estado</TH><TH className="w-56">Restante</TH><TH>Concentração</TH><TH>Validade</TH><TH className="text-right">Ações</TH></TR></THead>
            <TBody>
              {(items ?? []).map((item) => {
                const [variant, label] = stateBadge[item.state];
                const percent = item.totalMg > 0 ? Math.round((item.remainingMg / item.totalMg) * 100) : 0;
                return (
                  <TR key={item.id} data-testid="inventory-row">
                    <TD><p className="font-medium">{item.productName}</p><p className="font-mono text-xs text-subtle">{item.batch ? `Lote ${item.batch}` : '—'}</p></TD>
                    <TD><Badge variant={variant}>{label}</Badge></TD>
                    <TD>
                      <div className="space-y-1.5">
                        <Progress value={percent} tone={percent < 25 ? 'danger' : 'primary'} label={`${item.productName}: ${percent}%`} />
                        <p className="font-mono text-xs text-muted tabular-nums" data-testid="remaining">{mg(item.remainingMg)} de {mg(item.totalMg)}</p>
                      </div>
                    </TD>
                    <TD className="font-mono tabular-nums" data-testid="concentration">{item.concentrationMgPerMl ? `${item.concentrationMgPerMl.toLocaleString('pt-BR')} mg/ml` : '—'}</TD>
                    <TD className="tabular-nums" data-testid="expires">{localDate(item.expiresOn)}</TD>
                    <TD className="text-right">
                      <div className="flex justify-end gap-1.5">
                        {item.state === 'sealed' && item.needsReconstitution ? <Button size="sm" variant="secondary" onClick={() => { setVolume('2'); setAction({ kind: 'reconstitute', item }); }}><Droplets /> Reconstituir</Button> : null}
                        {item.state === 'sealed' && !item.needsReconstitution ? <Button size="sm" variant="secondary" onClick={() => { void run(() => api.openItem(token, item.id), `${item.productName} aberto.`); }}>Abrir</Button> : null}
                        {item.state === 'in_use' ? <Button size="sm" variant="secondary" onClick={() => setAction({ kind: 'use', item })}><Syringe /> Registrar uso</Button> : null}
                        {view === 'active' ? <Button size="sm" variant="ghost" onClick={() => { void run(() => api.finishItem(token, item.id), `${item.productName} finalizado.`); }}><Archive /> Finalizar</Button> : null}
                      </div>
                    </TD>
                  </TR>
                );
              })}
            </TBody>
          </Table>
        </Card>
      )}

      <Dialog open={adding} onClose={() => setAdding(false)} title="Adicionar item" description="O item entra lacrado. O restante vem dos registros de uso.">
        <form onSubmit={add} className="space-y-4">
          <Field label="Produto">{(id) => (
            <Select id={id} name="product" required defaultValue="">
              <option value="" disabled>Escolha</option>
              {products.map((product) => <option key={product.id} value={product.slug}>{product.name}</option>)}
            </Select>
          )}
          </Field>
          <Field label="Forma">{(id) => (
            <Select id={id} value={liquid ? 'liquid' : 'mass'} onChange={(event) => setLiquid(event.target.value === 'liquid')}>
              <option value="mass">Pó ou sólido (massa total)</option>
              <option value="liquid">Líquido (concentração × volume)</option>
            </Select>
          )}
          </Field>
          {liquid ? (
            <div className="grid grid-cols-2 gap-3">
              <Field label="Concentração (mg/ml)">{(id) => <Input id={id} name="concentration" {...decimal} required />}</Field>
              <Field label="Volume (ml)">{(id) => <Input id={id} name="volume" {...decimal} required />}</Field>
            </div>
          ) : (
            <>
              <Field label="Quantidade total (mg)">{(id) => <Input id={id} name="totalMg" {...decimal} required />}</Field>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="needsReconstitution" defaultChecked className="size-4" />Precisa reconstituir</label>
            </>
          )}
          <Field label="Lote">{(id) => <Input id={id} name="batch" maxLength={80} />}</Field>
          <Field label="Protocolo" hint="Vazio cria um ciclo avulso para você. Escolher um protocolo aberto liga o item sem criar outro ciclo.">{(id) => (
            <Select id={id} name="protocol" defaultValue="">
              <option value="">Nenhum — criar ciclo</option>
              {protocols.filter((protocol) => protocol.state !== 'completed').map((protocol) => (
                <option key={protocol.id} value={protocol.id}>{protocol.name}</option>
              ))}
            </Select>
          )}
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setAdding(false)}>Cancelar</Button>
            <Button type="submit">Salvar item</Button>
          </div>
        </form>
      </Dialog>

      <Dialog open={action !== null} onClose={() => setAction(null)} title={action?.kind === 'use' ? `Registrar uso de ${target?.productName ?? ''}` : `Reconstituir ${target?.productName ?? ''}`} description={target ? `Restam ${mg(target.remainingMg)}` : ''}>
        <form onSubmit={act} className="space-y-4">
          {action?.kind === 'use' ? (
            <Field label="Quantidade usada (mg)">{(id) => <Input id={id} name="amount" {...decimal} required />}</Field>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Volume do diluente (ml)">{(id) => <Input id={id} name="volume" {...decimal} required value={volume} onChange={(event) => setVolume(event.target.value)} />}</Field>
                <Field label="Data da reconstituição" hint="Vazio usa hoje.">{(id) => <Input id={id} name="day" type="date" />}</Field>
              </div>
              <p className="rounded-lg border border-border bg-surface p-3 text-sm">Concentração: <span className="font-mono text-primary tabular-nums">{target && Number(volume.replace(',', '.')) > 0 ? `${(target.totalMg / Number(volume.replace(',', '.'))).toLocaleString('pt-BR', { maximumFractionDigits: 3 })} mg/ml` : '—'}</span></p>
            </>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setAction(null)}>Cancelar</Button>
            <Button type="submit">{action?.kind === 'use' ? 'Registrar uso' : 'Confirmar reconstituição'}</Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}

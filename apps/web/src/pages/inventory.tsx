import {
  type ChangeEvent, type FormEvent, useCallback, useEffect, useRef, useState,
} from 'react';
import { useSearchParams } from 'react-router';
import {
  Archive, Copy, Droplets, Pencil, Plus, Syringe, Trash2,
} from 'lucide-react';
import {
  Badge, Button, Card, Dialog, Field, Input, PageHeader, Progress, TBody, TD,
  TH, THead, TR, Table, Tabs,
} from '@x-nurse/ui';
import {
  ApiFailure, type InventoryItem, type ItemProposal, type ItemState, type Product, type Protocol,
} from '@x-nurse/contracts';
import { DayField } from '../fields';
import { Choice } from '../choice';
import { api } from '../api';
import { useSession } from '../session';
import { ListEmpty } from '../empty';
import { readLabelPhoto } from './inventory-label-photo';
import { say, spoken, spokenTree } from '../say';
import { FormatLocale } from '../format';

type View = 'active' | 'archive';
type Action = { kind: 'reconstitute' | 'use' | 'edit' | 'discard'; item: InventoryItem } | null;

const stateBadge: Record<ItemState, readonly ['default' | 'secondary' | 'danger' | 'warning', string]> = spokenTree({
  arriving: ['warning', 'A caminho'],
  sealed: ['secondary', 'Lacrado'],
  in_use: ['default', 'Em uso'],
  empty: ['danger', 'Finalizado'],
  discarded: ['danger', 'Descartado'],
});

const refusals: Record<string, string> = spoken({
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
  label_reader_unavailable: 'A leitura do rótulo está indisponível no momento. Tente de novo em instantes.',
  validation_failed: 'Revise os campos.',
  unauthorized: 'Sua sessão terminou. Entre de novo.',
});

const mg = (value: number) => `${value.toLocaleString(FormatLocale.tag(), { maximumFractionDigits: 3 })} mg`;

const localDate = (day: string | null) => (day ? day.split('-').reverse().join('/') : '—');

const failure = (error: unknown) => refusals[error instanceof ApiFailure ? error.code : ''] ?? say('Não foi possível concluir. Tente de novo.');

/** Decimal inputs accept a comma, as people in Brazil type them. */
const decimal = { inputMode: 'decimal', pattern: '[0-9]+([.,][0-9]+)?', autoComplete: 'off' } as const;

const numberOf = (data: FormData, name: string) => {
  const raw = String(data.get(name) ?? '').replace(',', '.').trim();
  return raw === '' ? null : Number(raw);
};

/** One component row of the new formula form (001/FR-006). */
type ComponentDraft = { name: string; quantity: string; unit: string };

const blankComponent = (): ComponentDraft => ({ name: '', quantity: '', unit: '' });

/** The review and visibility state of a group's compounded product (decision 0019 item 17). */
const formulaBadge = (product: Product): readonly ['default' | 'secondary' | 'warning', string] => {
  if (product.lifecycle === 'published') {
    return ['default', say('Publicada')];
  }
  return product.reviewedAt ? ['secondary', say('Privada do grupo')] : ['warning', say('Aguardando revisão')];
};

/** The group's inventory from the API (001/FR-007 to FR-009, FR-020, FR-046). */
export function InventoryPage() {
  const { state } = useSession();
  const token = state.status === 'signed_in' ? state.session.accessToken : '';
  const [params] = useSearchParams();
  const adicionar = (params.get('adicionar') ?? '').trim();
  const [view, setView] = useState<View>('active');
  const [items, setItems] = useState<InventoryItem[] | null>(null);
  /** Published catalog products; null while loading, 'failed' when the read failed (FR-008). */
  const [products, setProducts] = useState<Product[] | null | 'failed'>(null);
  const [protocols, setProtocols] = useState<Protocol[]>([]);
  const [adding, setAdding] = useState(false);
  /** The new formula dialog (001/FR-006): a name and at least one component row. */
  const [formulaOpen, setFormulaOpen] = useState(false);
  const [components, setComponents] = useState<ComponentDraft[]>([blankComponent()]);
  /** The item being duplicated: the add form opens pre-filled and saves only on
   * confirm (FR-009). */
  const [draft, setDraft] = useState<InventoryItem | null>(null);
  /** The label-photo proposal (001/FR-027): pre-fills the add form; saves only on confirm. */
  const [proposal, setProposal] = useState<ItemProposal | null>(null);
  const [proposalKey, setProposalKey] = useState(0);
  const [readingPhoto, setReadingPhoto] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [liquid, setLiquid] = useState(false);
  const [action, setAction] = useState<Action>(null);
  const [volume, setVolume] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const openedAdd = useRef<string | null>(null);

  const load = useCallback(async () => {
    try {
      setItems(await api.inventory(token, view === 'archive'));
    } catch (problem) {
      setError(failure(problem));
    }
  }, [token, view]);

  useEffect(() => { void load(); }, [load]);
  // The household catalog (001/FR-006): the published catalog plus the group's own formulas.
  const loadProducts = useCallback(() => {
    setProducts(null);
    void api.appProducts(token).then(setProducts, () => setProducts('failed'));
  }, [token]);

  useEffect(() => { loadProducts(); }, [loadProducts]);

  useEffect(() => {
    if (!adicionar || !Array.isArray(products) || openedAdd.current === adicionar) {
      return;
    }
    const found = products.some((product) => product.slug === adicionar && product.lifecycle === 'published');
    if (!found) {
      setError(say('Produto não encontrado no catálogo.'));
      return;
    }
    openedAdd.current = adicionar;
    setDraft(null);
    setProposal(null);
    setPhotoError(null);
    setLiquid(false);
    setAdding(true);
    void api.protocols(token).then(setProtocols, () => setProtocols([]));
  }, [adicionar, products, token]);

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
    const chosen = String(data.get('protocol') ?? '');
    void run(() => api.addItem(token, {
      productSlug: String(data.get('product') ?? ''),
      quantityMode: liquid ? 'liquid' : 'mass',
      totalMg: liquid ? null : numberOf(data, 'totalMg'),
      concentrationMgPerMl: liquid ? numberOf(data, 'concentration') : null,
      volumeMl: liquid ? numberOf(data, 'volume') : null,
      needsReconstitution: !liquid && data.get('needsReconstitution') === 'on',
      nickname: String(data.get('nickname') ?? '') || null,
      batch: String(data.get('batch') ?? '') || null,
      protocolId: chosen === '' || chosen === 'ad-hoc' ? null : chosen,
    }), say('Item adicionado ao estoque.'));
  };

  const act = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!action) {
      return;
    }
    const data = new FormData(event.currentTarget);
    const { item } = action;
    if (action.kind === 'edit') {
      void run(() => api.editItem(token, item.id, {
        nickname: String(data.get('nickname') ?? '') || null,
        batch: String(data.get('batch') ?? '') || null,
      }), say('Item atualizado.'));
    } else if (action.kind === 'discard') {
      void run(() => api.discardItem(token, item.id), `${item.productName} ${say('descartado.')}`);
    } else if (action.kind === 'reconstitute') {
      const day = String(data.get('day') ?? '');
      if (day === '') {
        setError(say('Informe a data da reconstituição.'));
        return;
      }
      void run(() => api.reconstitute(token, item.id, {
        volumeMl: numberOf(data, 'volume') ?? 0,
        day,
      }), `${item.productName}${say(' reconstituído.')}`);
    } else {
      void run(() => api.useItem(token, item.id, numberOf(data, 'amount') ?? 0), say('Uso registrado.'));
    }
  };

  const openAdd = (from: InventoryItem | null) => {
    setDraft(from);
    setProposal(null);
    setPhotoError(null);
    setLiquid(from?.quantityMode === 'liquid');
    setAdding(true);
    setError(null);
    void api.protocols(token).then(setProtocols, () => setProtocols([]));
  };

  /** 001/FR-027: reads the chosen label photo and opens the proposal on the form. Nothing
   * is saved here — the confirm of the form is the first write (001/NFR-004). */
  const readPhoto = (event: ChangeEvent<HTMLInputElement>) => {
    const field = event.target;
    const file = field.files?.[0];
    field.value = '';
    if (!file) {
      return;
    }
    setPhotoError(null);
    setError(null);
    setNotice(null);
    const contentType = file.type;
    if (contentType !== 'image/jpeg' && contentType !== 'image/png' && contentType !== 'image/webp') {
      setPhotoError(say('Formato não aceito. Envie uma foto em JPEG, PNG ou WebP.'));
      return;
    }
    setReadingPhoto(true);
    // XNU-200: a phone photo is past the 1 MiB envelope of the proposal route; the
    // downscale re-encodes it client-side, a small photo passes through untouched.
    void readLabelPhoto(file)
      .then((upload) => api.proposeItem(token, { file: upload }))
      .then((answer) => {
        setProposal(answer);
        setProposalKey((key) => key + 1);
        setLiquid(answer.quantityMode === 'liquid');
      })
      .catch((problem) => setPhotoError(failure(problem)))
      .finally(() => setReadingPhoto(false));
  };

  /** Creates the compounded product; only the group sees it until the review (0019 item 17). */
  const saveFormula = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const name = String(data.get('formulaName') ?? '').trim();
    const rows = components.map((row) => ({
      name: row.name.trim(),
      quantity: Number(row.quantity.replace(',', '.').trim()),
      unit: row.unit.trim(),
    }));
    setError(null);
    setNotice(null);
    void (async () => {
      try {
        await api.createCompoundedProduct(token, { name, components: rows });
        setNotice(say('Fórmula criada no catálogo do grupo. A equipe revisa antes de ela poder ser publicada.'));
        setFormulaOpen(false);
        setComponents([blankComponent()]);
        loadProducts();
      } catch (problem) {
        setError(failure(problem));
      }
    })();
  };

  const setComponent = (index: number, field: keyof ComponentDraft, value: string) => {
    setComponents((rows) => rows.map(
      (row, at) => (at === index ? { ...row, [field]: value } : row),
    ));
  };

  const target = action?.item;
  const catalog = Array.isArray(products) ? products : [];
  // A low-confidence reading (001/FR-027) marks every field the proposal prefilled.
  const lowConfidence = proposal !== null && proposal.confidence === false;
  const proposalHint = say('Sugerido pela leitura do rótulo — confira o valor.');
  // Stock items point at published products; the group's formulas wait for review and publish.
  const published = catalog.filter((product) => product.lifecycle === 'published');
  const formulas = catalog.filter((product) => (
    product.compounded && product.creatorGroupId !== null));
  const adicionarKnown = published.some((product) => product.slug === adicionar);
  let draftSlug = '';
  if (draft) {
    draftSlug = catalog.find((product) => product.id === draft.productId)?.slug ?? '';
  } else if (adicionarKnown) {
    draftSlug = adicionar;
  }
  const actionTitles = {
    use: `${say('Registrar uso de ')}${target?.productName ?? ''}`,
    reconstitute: `${say('Reconstituir ')}${target?.productName ?? ''}`,
    edit: `${say('Editar ')}${target?.productName ?? ''}`,
    discard: `${say('Descartar ')}${target?.productName ?? ''}`,
  };
  const actionButtons = {
    use: say('Registrar uso'), reconstitute: say('Confirmar reconstituição'), edit: say('Salvar alterações'), discard: say('Descartar item'),
  };
  const actionForm = () => {
    if (action?.kind === 'edit') {
      return (
        <>
          <Field label={say('Apelido')}>{(id) => <Input id={id} name="nickname" maxLength={80} defaultValue={target?.nickname ?? ''} />}</Field>
          <Field label={say('Lote')}>{(id) => <Input id={id} name="batch" maxLength={80} defaultValue={target?.batch ?? ''} />}</Field>
          <p className="text-xs text-subtle">{say('As quantidades não mudam aqui: o restante vem dos registros de uso. Um item lançado errado se descarta e se lança de novo.')}</p>
        </>
      );
    }
    if (action?.kind === 'discard') {
      return <p className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{say('O item sai do estoque e vai para o arquivo. Não dá para desfazer. O histórico de uso fica guardado.')}</p>;
    }
    if (action?.kind === 'use') {
      return <Field label={say('Quantidade usada (mg)')}>{(id) => <Input id={id} name="amount" {...decimal} required />}</Field>;
    }
    return (
      <>
        <div className="grid grid-cols-2 gap-3">
          <Field label={say('Volume do diluente (ml)')}>{(id) => <Input id={id} name="volume" {...decimal} required value={volume} onChange={(event) => setVolume(event.target.value)} />}</Field>
          <Field label={say('Data da reconstituição')}>{(id) => <DayField id={id} name="day" required />}</Field>
        </div>
        <p className="rounded-lg border border-border bg-surface p-3 text-sm">{say('Concentração:')} <span className="font-mono text-primary tabular-nums">{target && Number(volume.replace(',', '.')) > 0 ? `${(target.totalMg / Number(volume.replace(',', '.'))).toLocaleString(FormatLocale.tag(), { maximumFractionDigits: 3 })}${' mg/ml'}` : '—'}</span></p>
      </>
    );
  };
  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHeader
        title={say('Estoque')}
        description={items ? `${items.length} ${items.length === 1 ? say('item') : say('itens')} ${view === 'archive' ? say('no arquivo') : say('ativos')}` : say('Carregando…')}
        actions={(
          <div className="flex gap-2">
            <Button variant="secondary" data-testid="new-formula" onClick={() => { setComponents([blankComponent()]); setFormulaOpen(true); }}><Plus /> {say('Nova fórmula')}</Button>
            <Button onClick={() => openAdd(null)}><Plus /> {say('Adicionar item')}</Button>
          </div>
        )}
      />
      <Tabs<View> label={say('Ver estoque')} value={view} onChange={setView} tabs={[{ id: 'active', label: say('Ativos') }, { id: 'archive', label: say('Arquivo') }]} />
      {error ? <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{error}</p> : null}
      {notice ? <p role="status" className="rounded-lg border border-success/30 bg-success/10 p-3 text-sm text-success">{notice}</p> : null}

      {items && items.length === 0 ? (
        <ListEmpty
          testId="empty-inventory"
          variant="estoque"
          title={view === 'archive' ? say('Arquivo vazio') : say('Nenhum item')}
          description={view === 'archive' ? say('Itens finalizados aparecem aqui.') : say('Adicione o primeiro frasco ou pote. Ele entra lacrado e o restante vem dos registros de uso.')}
        />
      ) : (
        <Card>
          <Table>
            <THead>
              <TR>
                <TH>{say('Produto')}</TH>
                <TH>{say('Estado')}</TH>
                <TH className="w-56">{say('Restante')}</TH>
                <TH>{say('Concentração')}</TH>
                <TH>{say('Validade')}</TH>
                <TH className="text-right">{say('Ações')}</TH>
              </TR>
            </THead>
            <TBody>
              {(items ?? []).map((item) => {
                const [variant, label] = stateBadge[item.state];
                const percent = item.totalMg > 0
                  ? Math.round((item.remainingMg / item.totalMg) * 100)
                  : 0;
                return (
                  <TR key={item.id} data-testid="inventory-row">
                    <TD>
                      <p className="font-medium">{item.productName}</p>
                      {[item.nickname, item.batch ? `${say('Lote ')}${item.batch}` : null].some(Boolean) ? (
                        <p className="font-mono text-xs text-subtle">{[item.nickname, item.batch ? `${say('Lote ')}${item.batch}` : null].filter(Boolean).join(' · ')}</p>
                      ) : null}
                    </TD>
                    <TD><Badge variant={variant}>{say(label)}</Badge></TD>
                    <TD>
                      <div className="space-y-1.5">
                        <Progress value={percent} tone={percent < 25 ? 'danger' : 'primary'} label={`${item.productName}: ${percent}%`} />
                        <p className="font-mono text-xs text-muted tabular-nums" data-testid="remaining">{mg(item.remainingMg)} {'de'} {mg(item.totalMg)}</p>
                      </div>
                    </TD>
                    <TD className="font-mono tabular-nums" data-testid="concentration">{item.concentrationMgPerMl ? `${item.concentrationMgPerMl.toLocaleString(FormatLocale.tag())}${' mg/ml'}` : '—'}</TD>
                    <TD className="tabular-nums" data-testid="expires">{localDate(item.expiresOn)}</TD>
                    <TD className="text-right">
                      <div className="flex justify-end gap-1.5">
                        {item.state === 'sealed' && item.needsReconstitution ? <Button size="sm" variant="secondary" onClick={() => { setVolume(''); setAction({ kind: 'reconstitute', item }); }}><Droplets /> {say('Reconstituir')}</Button> : null}
                        {item.state === 'sealed' && !item.needsReconstitution ? <Button size="sm" variant="secondary" onClick={() => { void run(() => api.openItem(token, item.id), `${item.productName} aberto.`); }}>{say('Abrir')}</Button> : null}
                        {item.state === 'in_use' ? <Button size="sm" variant="secondary" onClick={() => setAction({ kind: 'use', item })}><Syringe /> {say('Registrar uso')}</Button> : null}
                        {view === 'active' ? <Button size="sm" variant="ghost" onClick={() => { void run(() => api.finishItem(token, item.id), `${item.productName} finalizado.`); }}><Archive /> {say('Finalizar')}</Button> : null}
                        {view === 'active' ? <Button size="sm" variant="ghost" aria-label={`${say('Editar ')}${item.productName}`} onClick={() => setAction({ kind: 'edit', item })}><Pencil /> {say('Editar')}</Button> : null}
                        <Button size="sm" variant="ghost" aria-label={`${say('Duplicar ')}${item.productName}`} onClick={() => openAdd(item)}><Copy /> {say('Duplicar')}</Button>
                        {view === 'active' ? <Button size="sm" variant="ghost" aria-label={`${say('Descartar ')}${item.productName}`} onClick={() => setAction({ kind: 'discard', item })}><Trash2 /> {say('Descartar')}</Button> : null}
                      </div>
                    </TD>
                  </TR>
                );
              })}
            </TBody>
          </Table>
        </Card>
      )}

      {formulas.length > 0 ? (
        <Card>
          <section data-testid="group-formulas" className="space-y-3">
            <h2 className="text-lg font-semibold">{say('Fórmulas do grupo')}</h2>
            <p className="text-sm text-muted">{say('Produtos manipulados que o grupo criou. Só o grupo vê; a equipe revisa cada um antes de ele poder ser publicado.')}</p>
            <Table>
              <THead>
                <TR>
                  <TH>{say('Fórmula')}</TH>
                  <TH>{say('Composição')}</TH>
                  <TH>{say('Estado')}</TH>
                </TR>
              </THead>
              <TBody>
                {formulas.map((formula) => {
                  const [variant, label] = formulaBadge(formula);
                  return (
                    <TR key={formula.id} data-testid="formula-row">
                      <TD className="font-medium">{formula.name}</TD>
                      <TD className="text-sm" data-testid="formula-composition">
                        {formula.components.map((component) => `${component.name} ${component.quantity.toLocaleString(FormatLocale.tag())} ${component.unit}`).join(' · ')}
                      </TD>
                      <TD><Badge variant={variant}>{say(label)}</Badge></TD>
                    </TR>
                  );
                })}
              </TBody>
            </Table>
          </section>
        </Card>
      ) : null}

      <Dialog open={adding} onClose={() => { setAdding(false); setProposal(null); setPhotoError(null); }} title={draft ? say('Duplicar item') : say('Adicionar item')} description={draft ? say('Rascunho preenchido a partir do item. Nada é salvo até você confirmar.') : say('O item entra lacrado. O restante vem dos registros de uso.')}>
        {products === null ? (
          <p role="status" className="text-sm text-muted">{say('Carregando produtos do catálogo…')}</p>
        ) : null}
        {products === 'failed' ? (
          <div role="alert" className="space-y-3 rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">
            <p>{say('Não foi possível carregar os produtos do catálogo. Nada foi salvo.')}</p>
            <Button type="button" size="sm" variant="secondary" onClick={loadProducts}>{say('Tentar de novo')}</Button>
          </div>
        ) : null}
        {Array.isArray(products) && published.length === 0 ? (
          <div data-testid="no-published-products" className="space-y-3 text-sm">
            <h3 className="font-semibold">{say('Nenhum produto publicado no catálogo')}</h3>
            <p className="text-muted">{say('Todo item do estoque aponta para um produto do catálogo. Ainda não há nenhum publicado, então não dá para adicionar itens agora. Assim que a equipe publicar um produto, ele aparece aqui.')}</p>
            <div className="flex justify-end"><Button type="button" variant="ghost" onClick={() => setAdding(false)}>{say('Fechar')}</Button></div>
          </div>
        ) : null}
        {published.length > 0 ? (
        <form key={proposal ? `photo-${proposalKey}` : draft?.id ?? 'new'} onSubmit={add} className="space-y-4">
          <Field label={say('Foto do rótulo (JPEG, PNG ou WebP)')} hint={say('A foto é lida e os campos abaixo são sugeridos. Nada é salvo até você confirmar o item.')}>
            {(id) => (
              <Input
                id={id}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                data-testid="label-photo"
                disabled={readingPhoto}
                onChange={readPhoto}
              />
            )}
          </Field>
          {readingPhoto ? <p role="status" className="text-sm text-muted">{say('Lendo o rótulo…')}</p> : null}
          {photoError ? <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{photoError}</p> : null}
          {proposal ? (
            <div data-testid="item-proposal" className="space-y-2 rounded-lg border border-border bg-surface p-3">
              <p className="text-sm">
                {say('Sugestão da leitura:')} <span className="font-mono font-medium">{proposal.productName}</span>
              </p>
              {proposal.qualityWarning !== null ? (
                <p role="alert" className="text-sm text-warning">{say('A imagem parece de baixa qualidade. A leitura seguiu mesmo assim — confira cada campo.')}</p>
              ) : null}
              {proposal.confidence === false ? (
                <p role="alert" className="text-sm text-warning">{say('Leitura de baixa confiança: os valores sugeridos podem estar imprecisos.')}</p>
              ) : null}
            </div>
          ) : null}
          <Field label={say('Produto')}>{(id) => (
            <Choice id={id} name="product" required defaultValue={draftSlug}>
              <option value="" disabled>{say('Escolha')}</option>
              {published.map((product) => (
                <option key={product.id} value={product.slug}>{product.name}</option>
              ))}
            </Choice>
          )}
          </Field>
          <Field label={say('Forma')}>{(id) => (
            <Choice id={id} value={liquid ? 'liquid' : 'mass'} onChange={(event) => setLiquid(event.target.value === 'liquid')}>
              <option value="mass">{say('Pó ou sólido (massa total)')}</option>
              <option value="liquid">{say('Líquido (concentração × volume)')}</option>
            </Choice>
          )}
          </Field>
          {liquid ? (
            <div className="grid grid-cols-2 gap-3">
              <Field label={say('Concentração (mg/ml)')} hint={lowConfidence ? proposalHint : undefined}>{(id) => <Input id={id} name="concentration" {...decimal} required defaultValue={proposal?.concentrationMgPerMl?.toLocaleString(FormatLocale.tag()) ?? draft?.concentrationMgPerMl?.toLocaleString(FormatLocale.tag()) ?? ''} />}</Field>
              <Field label={say('Volume (ml)')} hint={lowConfidence ? proposalHint : undefined}>{(id) => <Input id={id} name="volume" {...decimal} required defaultValue={proposal?.volumeMl?.toLocaleString(FormatLocale.tag()) ?? draft?.volumeMl?.toLocaleString(FormatLocale.tag()) ?? ''} />}</Field>
            </div>
          ) : (
            <>
              <Field label={say('Quantidade total (mg)')} hint={lowConfidence ? proposalHint : undefined}>{(id) => <Input id={id} name="totalMg" {...decimal} required defaultValue={proposal?.totalMg?.toLocaleString(FormatLocale.tag()) ?? draft?.totalMg.toLocaleString(FormatLocale.tag()) ?? ''} />}</Field>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="needsReconstitution" defaultChecked={proposal ? proposal.needsReconstitution : (draft?.needsReconstitution ?? true)} className="size-4" />{say('Precisa reconstituir')}</label>
            </>
          )}
          <Field label={say('Apelido')}>{(id) => <Input id={id} name="nickname" maxLength={80} defaultValue={draft?.nickname ?? ''} />}</Field>
          <Field label={say('Lote')}>{(id) => <Input id={id} name="batch" maxLength={80} defaultValue={draft?.batch ?? ''} />}</Field>
          <Field label={say('Protocolo')} hint={say('Abrir um ciclo avulso não inventa dose nem horário: os dois se preenchem na Agenda. Ligar a um protocolo aberto não cria outro ciclo.')}>{(id) => (
            <Choice id={id} name="protocol" required defaultValue="">
              <option value=""> </option>
              <option value="ad-hoc">{say('Abrir um ciclo avulso')}</option>
              {protocols.filter((protocol) => protocol.state !== 'completed').map((protocol) => (
                <option key={protocol.id} value={protocol.id}>{protocol.name}</option>
              ))}
            </Choice>
          )}
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setAdding(false)}>{say('Cancelar')}</Button>
            <Button type="submit">{say('Salvar item')}</Button>
          </div>
        </form>
        ) : null}
      </Dialog>

      <Dialog open={action !== null} onClose={() => setAction(null)} title={action ? actionTitles[action.kind] : ''} description={target ? `${say('Restam ')}${mg(target.remainingMg)}` : ''}>
        <form key={action ? `${action.kind}-${action.item.id}` : 'none'} onSubmit={act} className="space-y-4">
          {actionForm()}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setAction(null)}>{say('Cancelar')}</Button>
            <Button type="submit" variant={action?.kind === 'discard' ? 'destructive' : undefined}>{action ? actionButtons[action.kind] : ''}</Button>
          </div>
        </form>
      </Dialog>

      <Dialog open={formulaOpen} onClose={() => setFormulaOpen(false)} title={say('Nova fórmula')} description={say('O produto manipulado entra no catálogo do grupo na hora. Só o grupo vê, até a equipe revisar.')}>
        <form data-testid="formula-form" onSubmit={saveFormula} className="space-y-4">
          <Field label={say('Nome da fórmula')}>{(id) => <Input id={id} name="formulaName" maxLength={160} required />}</Field>
          <div className="space-y-3">
            <p className="text-sm font-medium">{say('Componentes')}</p>
            {components.map((component, index) => (
              // Rows stay positional: the formula keeps the order the person wrote.
              <div key={index} data-testid="component-row" className="grid grid-cols-[1fr_7rem_7rem_auto] items-end gap-2">
                <Field label={`${say('Nome ')}${index + 1}`}>{(id) => <Input id={id} required maxLength={160} value={component.name} onChange={(event) => setComponent(index, 'name', event.target.value)} />}</Field>
                <Field label={`${say('Quantidade ')}${index + 1}`}>{(id) => <Input id={id} required {...decimal} value={component.quantity} onChange={(event) => setComponent(index, 'quantity', event.target.value)} />}</Field>
                <Field label={`${say('Unidade ')}${index + 1}`}>{(id) => <Input id={id} required maxLength={40} value={component.unit} onChange={(event) => setComponent(index, 'unit', event.target.value)} />}</Field>
                <Button type="button" size="sm" variant="ghost" aria-label={`${say('Remover componente ')}${index + 1}`} disabled={components.length === 1} onClick={() => setComponents((rows) => rows.filter((_, at) => at !== index))}><Trash2 /></Button>
              </div>
            ))}
            <Button type="button" size="sm" variant="secondary" data-testid="add-component" onClick={() => setComponents((rows) => [...rows, blankComponent()])}><Plus /> {say('Adicionar componente')}</Button>
          </div>
          <p className="text-xs text-subtle">{say('Depois de revisada e publicada pela equipe, a fórmula pode entrar no estoque como qualquer produto do catálogo.')}</p>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setFormulaOpen(false)}>{say('Cancelar')}</Button>
            <Button type="submit" data-testid="save-formula">{say('Salvar fórmula')}</Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}

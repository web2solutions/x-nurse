import {
  type FormEvent, useCallback, useEffect, useState,
} from 'react';
import { Link } from 'react-router';
import {
  AlertTriangle, Check, Clock, Package, Pencil, RotateCcw, Syringe, X,
} from 'lucide-react';
import {
  Badge, Button, Card, CardContent, CardHeader, CardTitle, Dialog, Field, Input, PageHeader,
  Progress, Select, StatCard, buttonVariants, cn,
} from '@x-nurse/ui';
import {
  ApiFailure, type Dose, type InventoryItem,
} from '@x-nurse/contracts';
import { api } from '../api';
import { useSession } from '../session';
import { ListEmpty } from '../empty';

const doseBadge = {
  pending: ['outline', 'Pendente'],
  taken: ['success', 'Feita'],
  rejected: ['secondary', 'Rejeitada'],
} as const;

const refusals: Record<string, string> = {
  not_pending: 'Esta dose já foi decidida.',
  not_decided: 'Esta dose ainda está pendente.',
  not_in_use: 'Abra o item antes de registrar o lote.',
  dose_invalid: 'Informe quantidades maiores que zero.',
  amount_over_remaining: 'O item não tem o suficiente para esta dose.',
  unauthorized: 'Sua sessão terminou. Entre de novo.',
};

const failure = (error: unknown) => refusals[error instanceof ApiFailure ? error.code : ''] ?? 'Não foi possível concluir. Tente de novo.';

const mg = (value: number) => `${value.toLocaleString('pt-BR', { maximumFractionDigits: 3 })} mg`;

const shortDay = (day: string) => day.split('-').reverse().slice(0, 2).join('/');

type Decide = (dose: Dose, action: 'confirm' | 'reject' | 'undo') => Promise<void>;

/** One dose with its actions; `when` names it in the button labels (001/FR-019). */
function DoseRow({
  dose, when, decide, edit,
}: { dose: Dose; when: string; decide: Decide; edit?: () => void }) {
  const [variant, label] = dose.origin === 'automatic' && dose.state === 'taken'
    ? (['success', 'Assumida'] as const)
    : doseBadge[dose.state];
  const name = `${dose.name} ${when}`;
  return (
    <li data-testid="dose-row" className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-3 sm:flex-row sm:items-center">
      <span className={cn('flex size-10 shrink-0 items-center justify-center rounded-full border font-mono text-[11px] tabular-nums', dose.state === 'taken' ? 'border-success/40 bg-success/10 text-success' : 'border-border bg-card text-muted')}>
        {dose.dueTime}
      </span>
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-2 font-medium">{dose.name}<Badge variant={variant}>{label}</Badge></p>
        <p className="mt-0.5 font-mono text-xs text-muted tabular-nums">{mg(dose.doseMg)}{dose.note ? ` · ${dose.note}` : ''}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {dose.state === 'pending' ? (
          <>
            {edit ? <Button size="sm" variant="outline" onClick={edit} aria-label={`Editar ${name}`}><Pencil /> Editar</Button> : null}
            <Button size="sm" variant="outline" onClick={() => { void decide(dose, 'reject'); }} aria-label={`Rejeitar ${name}`}><X /> Rejeitar</Button>
            <Button size="sm" onClick={() => { void decide(dose, 'confirm'); }} aria-label={`Confirmar ${name}`}><Check /> Confirmar</Button>
          </>
        ) : (
          <Button size="sm" variant="ghost" onClick={() => { void decide(dose, 'undo'); }} aria-label={`Desfazer ${name}`}><RotateCcw /> Desfazer</Button>
        )}
      </div>
    </li>
  );
}

const longDay = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString('pt-BR', {
  weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC',
});

/** The group's doses of the local day, from the API (001/FR-018, FR-019). */
export function TodayPage() {
  const { state } = useSession();
  const token = state.status === 'signed_in' ? state.session.accessToken : '';
  const [day, setDay] = useState<string | null>(null);
  const [doses, setDoses] = useState<Dose[] | null>(null);
  const [earlier, setEarlier] = useState<Dose[]>([]);
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [owner, setOwner] = useState(false);
  const [editing, setEditing] = useState<Dose | null>(null);
  const [batching, setBatching] = useState(false);
  const [loggingUse, setLoggingUse] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      // A linked member sees only their own doses; the stock stays with the owner (decision 0011).
      const [today, stock] = await Promise.all([
        api.today(token),
        api.inventory(token, false).catch((problem: unknown) => {
          if (problem instanceof ApiFailure && problem.code === 'owner_only') return null;
          throw problem;
        }),
      ]);
      setDay(today.day);
      setDoses(today.doses);
      setEarlier(today.earlier);
      setOwner(stock !== null);
      setItems(stock ?? []);
    } catch (problem) {
      setError(failure(problem));
    }
  }, [token]);

  useEffect(() => { void load(); }, [load]);

  const decide: Decide = async (dose, action) => {
    setError(null);
    setNotice(null);
    try {
      await api.decideDose(token, dose.id, action);
      await load();
    } catch (problem) {
      setError(failure(problem));
    }
  };

  const saveDose = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editing) {
      return;
    }
    const data = new FormData(event.currentTarget);
    const { id } = editing;
    setError(null);
    setNotice(null);
    void api.editDose(token, id, {
      doseMg: Number(String(data.get('dose') ?? '').replace(',', '.')),
      unit: 'mg',
      note: String(data.get('note') ?? '') || null,
    }).then(async () => {
      setEditing(null);
      setNotice('Dose atualizada.');
      await load();
    }, (problem: unknown) => setError(failure(problem)));
  };

  const saveBatch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const amounts = [data.get('first'), data.get('second')]
      .map((value) => Number(String(value ?? '').replace(',', '.')));
    setError(null);
    setNotice(null);
    void api.recordBatch(token, {
      itemId: String(data.get('item') ?? ''),
      amountsMg: amounts,
    }).then(async (result) => {
      setBatching(false);
      setNotice(result.confirmed ? 'Lote registrado e a dose de hoje confirmada.' : 'Lote registrado.');
      await load();
    }, (problem: unknown) => setError(failure(problem)));
  };

  const saveUse = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const itemId = String(data.get('item') ?? '');
    const amount = Number(String(data.get('amount') ?? '').replace(',', '.'));
    if (itemId === '' || !(amount > 0)) {
      return;
    }
    setError(null);
    setNotice(null);
    void api.useItem(token, itemId, amount).then(async () => {
      setLoggingUse(false);
      setNotice('Uso avulso registrado. Nenhum horário foi criado.');
      await load();
    }, (problem: unknown) => setError(failure(problem)));
  };

  const inUse = items.filter((item) => item.state === 'in_use');

  const list = doses ?? [];
  const taken = list.filter((dose) => dose.state === 'taken').length;
  const next = list.find((dose) => dose.state === 'pending');
  const low = items.filter((item) => item.state === 'in_use' && item.totalMg > 0 && item.remainingMg / item.totalMg < 0.25);
  return (
    <div className="mx-auto max-w-6xl space-y-8">
      <PageHeader
        eyebrow={day ? longDay(day) : 'Carregando…'}
        title="Hoje"
        description={doses ? `${taken} de ${list.length} doses feitas hoje no grupo.` : 'Carregando…'}
        actions={owner ? (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => { setBatching(true); setError(null); }}><Syringe /> Confirmar lote</Button>
            <Button variant="outline" onClick={() => { setLoggingUse(true); setError(null); }}><Syringe /> Uso avulso</Button>
          </div>
        ) : undefined}
      />
      {error ? <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{error}</p> : null}
      {notice ? <p role="status" className="rounded-lg border border-success/30 bg-success/10 p-3 text-sm text-success">{notice}</p> : null}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 lg:gap-4">
        <StatCard label="Doses hoje" value={`${taken}/${list.length}`} icon={<Syringe />} />
        <StatCard label="Itens em uso" value={String(items.filter((item) => item.state === 'in_use').length)} hint={`${low.length} abaixo de 25%`} icon={<Package />} tone="accent" />
        <StatCard label="Próxima dose" value={next ? next.dueTime : '—'} hint={next ? `${next.name} · ${mg(next.doseMg)}` : 'Nada pendente'} icon={<Clock />} />
      </div>

      {/* minmax(0, 1fr): no column grows past the screen to fit wide content (XNU-107). */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle>Doses de hoje</CardTitle>
            <Link to="/agenda" className={buttonVariants({ variant: 'link', size: 'sm' })}>Protocolos</Link>
          </CardHeader>
          <CardContent>
            {doses && list.length === 0 ? (
              <ListEmpty
                testId="empty-doses"
                variant="doses"
                title="Nenhuma dose hoje"
                description="Doses aparecem para protocolos ativos com item em uso. Crie um protocolo na agenda para começar."
                action={<Link to="/agenda" className={buttonVariants({ variant: 'outline', size: 'sm' })}>Ver protocolos</Link>}
              />
            ) : (
              <ol className="space-y-3">
                {list.map((dose) => (
                  <DoseRow
                    key={dose.id}
                    dose={dose}
                    when={`às ${dose.dueTime}`}
                    decide={decide}
                    edit={owner ? () => { setEditing(dose); setError(null); } : undefined}
                  />
                ))}
              </ol>
            )}
            {earlier.length > 0 ? (
              <section aria-labelledby="earlier-title" className="mt-6 space-y-3 border-t border-border pt-4">
                <h3 id="earlier-title" className="text-sm font-semibold">Dias anteriores</h3>
                <p className="text-xs text-subtle">Doses assumidas como feitas no fim do dia. Desfaça se alguma não foi tomada.</p>
                <ol className="space-y-3">
                  {earlier.map((dose) => <DoseRow key={dose.id} dose={dose} when={`de ${shortDay(dose.dueOn)} às ${dose.dueTime}`} decide={decide} />)}
                </ol>
              </section>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2"><AlertTriangle className="size-4 text-warning" aria-hidden />Alertas de estoque</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            {list.length > 0 ? (
              <div className="space-y-2">
                <p className="text-sm font-medium">Andamento do dia</p>
                <Progress value={(taken / list.length) * 100} tone={taken === list.length ? 'success' : 'primary'} label={`${taken} de ${list.length} doses feitas`} />
                <p className="text-xs text-subtle">
                  {`${taken} feitas · ${list.filter((dose) => dose.state === 'rejected').length} rejeitadas · ${list.filter((dose) => dose.state === 'pending').length} pendentes`}
                </p>
              </div>
            ) : null}
            {low.length === 0 ? <p className="text-sm text-subtle">Nenhum item abaixo de 25%.</p> : null}
            {low.map((item) => {
              const percent = Math.round((item.remainingMg / item.totalMg) * 100);
              return (
                <div key={item.id} className="space-y-2">
                  <p className="text-sm font-medium">{item.productName}</p>
                  <Progress value={percent} tone="danger" label={`${item.productName}: ${percent}% restante`} />
                  <p className="text-xs text-subtle">{mg(item.remainingMg)} restantes</p>
                </div>
              );
            })}
            <Link to="/estoque" className={cn(buttonVariants({ variant: 'secondary', size: 'sm' }), 'w-full')}><Package /> Abrir estoque</Link>
          </CardContent>
        </Card>
      </div>

      <Dialog open={editing !== null} onClose={() => setEditing(null)} title="Editar dose" description="A quantidade e a nota valem para esta dose pendente. A unidade do estoque é mg.">
        {editing ? (
          <form key={editing.id} onSubmit={saveDose} className="space-y-4">
            <Field label="Dose (mg)" hint="A unidade do estoque é mg. Este número vale só para esta dose pendente.">{(id) => <Input id={id} name="dose" inputMode="decimal" pattern="[0-9]+([.,][0-9]+)?" autoComplete="off" required defaultValue={String(editing.doseMg)} />}</Field>
            <Field label="Nota" hint="Opcional. Até 280 caracteres. Aparece ao lado da dose.">{(id) => <Input id={id} name="note" maxLength={280} defaultValue={editing.note ?? ''} />}</Field>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setEditing(null)}>Cancelar</Button>
              <Button type="submit">Salvar dose</Button>
            </div>
          </form>
        ) : null}
      </Dialog>

      <Dialog open={loggingUse} onClose={() => setLoggingUse(false)} title="Uso avulso" description="Registra miligramas saídos de um item em uso. Não cria horário. Este registro não tem nota; a nota fica na dose da agenda.">
        {inUse.length === 0 ? (
          <div className="space-y-3 text-sm">
            <p>Nenhum item em uso. Abra ou reconstitua um item no estoque antes de registrar.</p>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setLoggingUse(false)}>Cancelar</Button>
              <Link to="/estoque" className={buttonVariants({ size: 'sm' })}>Ir para o estoque</Link>
            </div>
          </div>
        ) : (
          <form onSubmit={saveUse} className="space-y-4">
            <Field label="Item em uso">{(id) => (
              <Select id={id} name="item" required defaultValue="">
                <option value="" disabled>Escolha</option>
                {inUse.map((item) => (
                  <option key={item.id} value={item.id}>{item.productName}</option>
                ))}
              </Select>
            )}
            </Field>
            <Field label="Dose (mg)">{(id) => <Input id={id} name="amount" inputMode="decimal" pattern="[0-9]+([.,][0-9]+)?" required />}</Field>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setLoggingUse(false)}>Cancelar</Button>
              <Button type="submit">Registrar uso avulso</Button>
            </div>
          </form>
        )}
      </Dialog>

      <Dialog open={batching} onClose={() => setBatching(false)} title="Confirmar lote" description="Duas aplicações já feitas, em mg. A soma sai do item em uso. Se ela fecha a dose de hoje, essa dose fica confirmada.">
        <form onSubmit={saveBatch} className="space-y-4">
          <Field label="Item em uso">{(id) => (
            <Select id={id} name="item" required defaultValue="">
              <option value="" disabled>Escolha</option>
              {inUse.map((item) => (
                <option key={item.id} value={item.id}>{item.productName}</option>
              ))}
            </Select>
          )}
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Primeira quantidade (mg)">{(id) => <Input id={id} name="first" inputMode="decimal" pattern="[0-9]+([.,][0-9]+)?" required />}</Field>
            <Field label="Segunda quantidade (mg)">{(id) => <Input id={id} name="second" inputMode="decimal" pattern="[0-9]+([.,][0-9]+)?" required />}</Field>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setBatching(false)}>Cancelar</Button>
            <Button type="submit">Registrar lote</Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}

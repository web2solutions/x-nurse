import {
  type FormEvent, useCallback, useEffect, useState,
} from 'react';
import { Link } from 'react-router';
import {
  AlertTriangle, Check, Clock, Package, Pencil, RotateCcw, Syringe, X,
} from 'lucide-react';
import {
  Badge, Button, Card, CardContent, CardHeader, CardTitle, Dialog, Field, Input, PageHeader,
  Progress, StatCard, buttonVariants, cn,
} from '@x-nurse/ui';
import {
  ApiFailure, type Dose, type InjectionSite, type InventoryItem, type RoutineWindow,
} from '@x-nurse/contracts';
import { Choice } from '../choice';
import { api } from '../api';
import { useSession } from '../session';
import { ListEmpty } from '../empty';
import { NutritionTodayCard } from './nutrition/today-card';
import { PrescriptionToday } from './prescription';
import { FormatLocale } from '../format';
import { say, spoken, spokenTree } from '../say';

const doseBadge = spokenTree({
  pending: ['outline', 'Pendente'],
  taken: ['success', 'Feita'],
  rejected: ['secondary', 'Rejeitada'],
} as const);

const refusals: Record<string, string> = spoken({
  not_pending: 'Esta dose já foi decidida.',
  not_decided: 'Esta dose ainda está pendente.',
  not_in_use: 'Abra o item antes de registrar o lote.',
  dose_invalid: 'Informe quantidades maiores que zero.',
  amount_over_remaining: 'O item não tem o suficiente para esta dose.',
  not_combinable: 'Só é possível combinar doses do mesmo membro no mesmo horário.',
  unauthorized: 'Sua sessão terminou. Entre de novo.',
});

const failure = (error: unknown) => refusals[error instanceof ApiFailure ? error.code : ''] ?? say('Não foi possível concluir. Tente de novo.');

const mg = (value: number) => `${value.toLocaleString(FormatLocale.tag(), { maximumFractionDigits: 3 })} mg`;

const shortDay = (day: string) => day.split('-').reverse().slice(0, 2).join('/');

/** The grouping rule of 001/FR-039 as the screen applies it: same member, same day and time. */
const sameShot = (a: Dose, b: Dose) => (
  (a.memberId ?? '') === (b.memberId ?? '')
  && a.dueOn === b.dueOn
  && a.dueTime === b.dueTime
);

type Decide = (dose: Dose, action: 'confirm' | 'reject' | 'undo') => Promise<void>;

/** One dose with its actions; `when` names it in the button labels (001/FR-019). */
function DoseRow({
  dose, when, decide, confirm, edit,
}: {
  dose: Dose;
  when: string;
  decide: Decide;
  /** Opens the site choice before confirming; absent means the plain confirm (001/FR-022). */
  confirm?: (dose: Dose) => void;
  edit?: () => void;
}) {
  const [variant, label] = dose.origin === 'automatic' && dose.state === 'taken'
    ? (['success', say('Assumida')] as const)
    : doseBadge[dose.state];
  const name = `${dose.name} ${when}`;
  return (
    <li data-testid="dose-row" className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-3 sm:flex-row sm:items-center">
      <span className={cn('flex size-10 shrink-0 items-center justify-center rounded-full border font-mono text-[11px] tabular-nums', dose.state === 'taken' ? 'border-success/40 bg-success/10 text-success' : 'border-border bg-card text-muted')}>
        {dose.dueTime}
      </span>
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-2 font-medium">{dose.name}<Badge variant={variant}>{say(label)}</Badge>{dose.state === 'taken' && dose.injectionGroupId ? <Badge variant="outline">{say('Aplicação combinada')}</Badge> : null}</p>
        <p className="mt-0.5 font-mono text-xs text-muted tabular-nums">
          {mg(dose.doseMg)}{dose.note ? ` · ${dose.note}` : ''}
          {dose.state === 'pending' && dose.suggestedSite
            ? `${say(' · Sugerido: ')}${dose.suggestedSite.label}`
            : ''}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        {dose.state === 'pending' ? (
          <>
            {edit ? <Button size="sm" variant="outline" onClick={edit} aria-label={`${say('Editar ')}${name}`}><Pencil /> {say('Editar')}</Button> : null}
            <Button size="sm" variant="outline" onClick={() => { void decide(dose, 'reject'); }} aria-label={`${say('Rejeitar ')}${name}`}><X /> {say('Rejeitar')}</Button>
            <Button
              size="sm"
              onClick={() => {
                if (confirm) {
                  confirm(dose);
                  return;
                }
                void decide(dose, 'confirm');
              }}
              aria-label={`${say('Confirmar ')}${name}`}
            >
              <Check /> {say('Confirmar')}
            </Button>
          </>
        ) : (
          <Button size="sm" variant="ghost" onClick={() => { void decide(dose, 'undo'); }} aria-label={`${say('Desfazer ')}${name}`}><RotateCcw /> {say('Desfazer')}</Button>
        )}
      </div>
    </li>
  );
}

const longDay = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString(FormatLocale.tag(), {
  weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC',
});

/** The group's doses of the local day, from the API (001/FR-018, FR-019). */
export function TodayPage() {
  const { state } = useSession();
  const token = state.status === 'signed_in' ? state.session.accessToken : '';
  const [day, setDay] = useState<string | null>(null);
  const [doses, setDoses] = useState<Dose[] | null>(null);
  const [windows, setWindows] = useState<RoutineWindow[]>([]);
  const [earlier, setEarlier] = useState<Dose[]>([]);
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [sites, setSites] = useState<InjectionSite[]>([]);
  const [owner, setOwner] = useState(false);
  const [editing, setEditing] = useState<Dose | null>(null);
  const [confirming, setConfirming] = useState<Dose | null>(null);
  const [withShot, setWithShot] = useState<string[]>([]);
  const [batching, setBatching] = useState(false);
  const [loggingUse, setLoggingUse] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      // A linked member sees only their own doses; the stock stays with the owner (decision 0011).
      const [today, stock, rotation] = await Promise.all([
        api.today(token),
        api.inventory(token, false).catch((problem: unknown) => {
          if (problem instanceof ApiFailure && problem.code === 'owner_only') return null;
          throw problem;
        }),
        api.injectionSites(token),
      ]);
      setDay(today.day);
      setDoses(today.doses);
      setWindows(today.windows);
      setEarlier(today.earlier);
      setSites(rotation);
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

  /**
   * The confirmation with the injection site it used; null ignores the suggestion (001/FR-022).
   * With other doses of the same member at the same time checked, the confirmation is one shot:
   * one site, one note, one deduction per product (001/FR-039, AC-039.1).
   */
  const confirmDose = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!confirming) {
      return;
    }
    const data = new FormData(event.currentTarget);
    const siteId = String(data.get('site') ?? '');
    const site = siteId === '' ? null : siteId;
    setError(null);
    setNotice(null);
    try {
      if (withShot.length > 0) {
        const note = String(data.get('note') ?? '').trim();
        await api.confirmCombined(token, [confirming.id, ...withShot], site, note || null);
        setNotice(`${say('Aplicação combinada confirmada: ')}${withShot.length + 1} doses.`);
      } else {
        await api.decideDose(token, confirming.id, 'confirm', site);
      }
      setConfirming(null);
      setWithShot([]);
      await load();
    } catch (problem) {
      setError(failure(problem));
    }
  };

  /** Confirms or rejects every pending dose of one routine window (001/FR-038, AC-038.1). */
  const decideWindow = async (window: RoutineWindow, action: 'confirm' | 'reject') => {
    setError(null);
    setNotice(null);
    try {
      const result = await api.decideWindow(token, window.id, action);
      const did = action === 'confirm' ? 'confirmadas' : 'rejeitadas';
      setNotice(`${say('Janela ')}${window.name}: ${result.decided} doses ${did}.`);
      await load();
    } catch (problem) {
      setError(failure(problem));
    }
  };

  const saveSite = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const label = String(new FormData(event.currentTarget).get('label') ?? '').trim();
    if (label === '') {
      return;
    }
    setError(null);
    setNotice(null);
    void api.addInjectionSite(token, label).then(async () => {
      setNotice(say('Local de aplicação adicionado.'));
      await load();
    }, (problem: unknown) => setError(failure(problem)));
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
      setNotice(say('Dose atualizada.'));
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
      setNotice(result.confirmed ? say('Lote registrado e a dose de hoje confirmada.') : say('Lote registrado.'));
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
      setNotice(say('Uso avulso registrado. Nenhum horário foi criado.'));
      await load();
    }, (problem: unknown) => setError(failure(problem)));
  };

  const inUse = items.filter((item) => item.state === 'in_use');

  const list = doses ?? [];
  /** Every other pending dose of the same member at the same time: combinable into one shot. */
  const combinableWith = (dose: Dose) => list.filter(
    (other) => other.id !== dose.id && other.state === 'pending' && sameShot(dose, other),
  );
  const taken = list.filter((dose) => dose.state === 'taken').length;
  const next = list.find((dose) => dose.state === 'pending');
  const low = items.filter((item) => item.state === 'in_use' && item.totalMg > 0 && item.remainingMg / item.totalMg < 0.25);
  return (
    <div className="mx-auto max-w-6xl space-y-8">
      <PageHeader
        eyebrow={day ? longDay(day) : say('Carregando…')}
        title={say('Hoje')}
        description={doses ? `${taken} de ${list.length}${say(' doses feitas hoje no grupo.')}` : say('Carregando…')}
        actions={owner ? (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => { setBatching(true); setError(null); }}><Syringe /> {say('Confirmar lote')}</Button>
            <Button variant="outline" onClick={() => { setLoggingUse(true); setError(null); }}><Syringe /> {say('Uso avulso')}</Button>
          </div>
        ) : undefined}
      />
      {error ? <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{error}</p> : null}
      {notice ? <p role="status" className="rounded-lg border border-success/30 bg-success/10 p-3 text-sm text-success">{notice}</p> : null}

      {/* 3 columns even on a phone: one card row keeps the dose actions on screen (XNU-107). */}
      <div className="grid grid-cols-3 gap-2 sm:gap-3 lg:gap-4">
        <StatCard label={say('Doses hoje')} value={`${taken}/${list.length}`} icon={<Syringe />} />
        <StatCard label={say('Itens em uso')} value={String(items.filter((item) => item.state === 'in_use').length)} hint={`${low.length}${say(' abaixo de 25%')}`} icon={<Package />} tone={'accent'} />
        <StatCard label={say('Próxima dose')} value={next ? next.dueTime : '—'} hint={next ? `${next.name} · ${mg(next.doseMg)}` : say('Nada pendente')} icon={<Clock />} />
      </div>

      {/* minmax(0, 1fr): no column grows past the screen to fit wide content (XNU-107). */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle>{say('Doses de hoje')}</CardTitle>
            <Link to="/agenda" className={buttonVariants({ variant: 'link', size: 'sm' })}>{say('Agenda')}</Link>
          </CardHeader>
          <CardContent>
            {doses && list.length === 0 ? (
              <ListEmpty
                testId="empty-doses"
                variant="doses"
                title={say('Nenhuma dose hoje')}
                description={say('Doses aparecem para protocolos ativos com item em uso. Crie um protocolo na agenda para começar.')}
                action={<Link to="/agenda" className={buttonVariants({ variant: 'outline', size: 'sm' })}>{say('Agenda')}</Link>}
              />
            ) : (
              <ol className="space-y-4">
                {[
                  // The doses group under the routine window they belong to (001/FR-038);
                  // a dose without a window lists under "Sem janela" at the end.
                  ...windows.map((window) => ({
                    window,
                    rows: list.filter((dose) => dose.windowId === window.id),
                  })),
                  {
                    window: null,
                    rows: list.filter((dose) => !windows.some((w) => w.id === dose.windowId)),
                  },
                ].filter(({ rows }) => rows.length > 0).map(({ window, rows }) => (
                  <li key={window?.id ?? 'none'} data-testid="window-section">
                    <div className="mb-2 flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-semibold">{window ? window.name : say('Sem janela')}</h3>
                      {window ? (
                        <span className="font-mono text-xs text-muted tabular-nums">{`${window.startsAt}–${window.endsAt}`}</span>
                      ) : null}
                      {window && rows.some((dose) => dose.state === 'pending') ? (
                        // Icon-only on a phone so the dose rows stay on screen (XNU-107).
                        <span className="ml-auto flex flex-nowrap gap-1.5">
                          <Button size="sm" variant="outline" onClick={() => { void decideWindow(window, 'reject'); }} aria-label={`${say('Rejeitar janela ')}${window.name}`}><X /><span className="hidden sm:inline">{say('Rejeitar janela')}</span></Button>
                          <Button size="sm" onClick={() => { void decideWindow(window, 'confirm'); }} aria-label={`${say('Confirmar janela ')}${window.name}`}><Check /><span className="hidden sm:inline">{say('Confirmar janela')}</span></Button>
                        </span>
                      ) : null}
                    </div>
                    <ol className="space-y-3">
                      {rows.map((dose) => (
                        <DoseRow
                          key={dose.id}
                          dose={dose}
                          when={`${say('às ')}${dose.dueTime}`}
                          decide={decide}
                          confirm={
                            dose.suggestedSite || combinableWith(dose).length > 0
                              ? (row) => { setConfirming(row); setWithShot([]); setError(null); }
                              : undefined
                          }
                          edit={owner ? () => { setEditing(dose); setError(null); } : undefined}
                        />
                      ))}
                    </ol>
                  </li>
                ))}
              </ol>
            )}
            {earlier.length > 0 ? (
              <section aria-labelledby="earlier-title" className="mt-6 space-y-3 border-t border-border pt-4">
                <h3 id="earlier-title" className="text-sm font-semibold">{say('Dias anteriores')}</h3>
                <p className="text-xs text-subtle">{say('Doses assumidas como feitas no fim do dia. Desfaça se alguma não foi tomada.')}</p>
                <ol className="space-y-3">
                  {earlier.map((dose) => <DoseRow key={dose.id} dose={dose} when={`de ${shortDay(dose.dueOn)}${say(' às ')}${dose.dueTime}`} decide={decide} />)}
                </ol>
              </section>
            ) : null}
          </CardContent>
        </Card>

        <div className="space-y-6">
        <PrescriptionToday />
        <NutritionTodayCard />
        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2"><AlertTriangle className="size-4 text-warning" aria-hidden />{say('Alertas de estoque')}</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            {list.length > 0 ? (
              <div className="space-y-2">
                <p className="text-sm font-medium">{say('Andamento do dia')}</p>
                <Progress value={(taken / list.length) * 100} tone={taken === list.length ? 'success' : 'primary'} label={`${taken} de ${list.length}${say(' doses feitas')}`} />
                <p className="text-xs text-subtle">
                  {`${taken}${say(' feitas · ')}${list.filter((dose) => dose.state === 'rejected').length}${say(' rejeitadas · ')}${list.filter((dose) => dose.state === 'pending').length} pendentes`}
                </p>
              </div>
            ) : null}
            {low.length === 0 ? <p className="text-sm text-subtle">{say('Nenhum item abaixo de 25%.')}</p> : null}
            {low.map((item) => {
              const percent = Math.round((item.remainingMg / item.totalMg) * 100);
              return (
                <div key={item.id} className="space-y-2">
                  <p className="text-sm font-medium">{item.productName}</p>
                  <Progress value={percent} tone={'danger'} label={`${item.productName}: ${percent}${say('% restante')}`} />
                  <p className="text-xs text-subtle">{mg(item.remainingMg)} {'restantes'}</p>
                </div>
              );
            })}
            <Link to="/estoque" className={cn(buttonVariants({ variant: 'secondary', size: 'sm' }), 'w-full')}><Package /> {say('Abrir estoque')}</Link>
          </CardContent>
        </Card>
        </div>
      </div>

      <Card>
        <CardHeader><CardTitle className="flex items-center gap-2"><Syringe className="size-4 text-accent" aria-hidden />{say('Locais de aplicação')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-subtle">
            {say('A rotação sugere o próximo local por substância. Os oito locais iniciais valem para todo mundo; o local que você adiciona é só seu e entra no fim da sua rotação.')}
          </p>
          <ul className="space-y-2">
            {sites.map((site) => (
              <li key={site.id} data-testid="site-row" className="flex items-center justify-between rounded-lg border border-border bg-surface px-3 py-2 text-sm">
                <span>{site.label}</span>
                {site.memberId ? <Badge variant="secondary">{say('Meu')}</Badge> : <Badge variant="outline">{say('Sistema')}</Badge>}
              </li>
            ))}
          </ul>
          <form onSubmit={saveSite} className="flex flex-wrap items-end gap-2">
            <Field label={say('Novo local')} hint={say('Até 60 caracteres. Entra no fim da sua rotação.')}>{(id) => (
              <Input id={id} name="label" maxLength={60} required />
            )}
            </Field>
            <Button type="submit" variant="secondary">{say('Adicionar local')}</Button>
          </form>
        </CardContent>
      </Card>

      <Dialog open={confirming !== null} onClose={() => { setConfirming(null); setWithShot([]); }} title={say('Confirmar dose')} description={say('A rotação sugere um local para esta aplicação. Você pode seguir a sugestão, escolher outro local da sua rotação ou confirmar sem local. Doses do mesmo membro no mesmo horário podem sair em uma aplicação só.')}>
        {confirming ? (
          <form key={confirming.id} onSubmit={confirmDose} className="space-y-4">
            <Field label={say('Local da aplicação')} hint={say('Sem local confirma sem registrar onde foi.')}>{(id) => (
              <Choice id={id} name="site" defaultValue={confirming.suggestedSite?.id ?? ''}>
                <option value="">{say('Sem local')}</option>
                {sites.map((site) => (
                  <option key={site.id} value={site.id}>{site.label}</option>
                ))}
              </Choice>
            )}
            </Field>
            {combinableWith(confirming).length > 0 ? (
              <fieldset data-testid="combine-shot" className="space-y-2 rounded-lg border border-border p-3">
                <legend className="px-1 text-sm font-medium">{say('Aplicar junto')}</legend>
                <p className="text-xs text-subtle">{say('Uma aplicação, um local, uma nota. Cada produto desconta a sua dose do próprio item.')}</p>
                {combinableWith(confirming).map((other) => (
                  <label key={other.id} className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      name="also"
                      value={other.id}
                      checked={withShot.includes(other.id)}
                      onChange={(event) => {
                        setWithShot(event.target.checked
                          ? [...withShot, other.id]
                          : withShot.filter((id) => id !== other.id));
                      }}
                      className="size-4"
                    />
                    {`${other.name} · ${mg(other.doseMg)}`}
                  </label>
                ))}
              </fieldset>
            ) : null}
            {withShot.length > 0 ? (
              <Field label={say('Nota da aplicação')} hint={say('Opcional. Até 280 caracteres. Vale para a aplicação toda.')}>{(id) => (
                <Input id={id} name="note" maxLength={280} />
              )}
              </Field>
            ) : null}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => { setConfirming(null); setWithShot([]); }}>{say('Cancelar')}</Button>
              <Button type="submit">{withShot.length > 0 ? `${say('Confirmar aplicação (')}${withShot.length + 1})` : say('Confirmar dose')}</Button>
            </div>
          </form>
        ) : null}
      </Dialog>

      <Dialog open={editing !== null} onClose={() => setEditing(null)} title={say('Editar dose')} description={say('A quantidade e a nota valem para esta dose pendente. A unidade do estoque é mg.')}>
        {editing ? (
          <form key={editing.id} onSubmit={saveDose} className="space-y-4">
            <Field label={say('Dose (mg)')} hint={say('A unidade do estoque é mg. Este número vale só para esta dose pendente.')}>{(id) => <Input id={id} name="dose" inputMode="decimal" pattern="[0-9]+([.,][0-9]+)?" autoComplete="off" required defaultValue={String(editing.doseMg)} />}</Field>
            <Field label={say('Nota')} hint={say('Opcional. Até 280 caracteres. Aparece ao lado da dose.')}>{(id) => <Input id={id} name="note" maxLength={280} defaultValue={editing.note ?? ''} />}</Field>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setEditing(null)}>{say('Cancelar')}</Button>
              <Button type="submit">{say('Salvar dose')}</Button>
            </div>
          </form>
        ) : null}
      </Dialog>

      <Dialog open={loggingUse} onClose={() => setLoggingUse(false)} title={say('Uso avulso')} description={say('Registra miligramas saídos de um item em uso. Não cria horário. Este registro não tem nota; a nota fica na dose da agenda.')}>
        {inUse.length === 0 ? (
          <div className="space-y-3 text-sm">
            <p>{say('Nenhum item em uso. Abra ou reconstitua um item no estoque antes de registrar.')}</p>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setLoggingUse(false)}>{say('Cancelar')}</Button>
              <Link to="/estoque" className={buttonVariants({ size: 'sm' })}>{say('Ir para o estoque')}</Link>
            </div>
          </div>
        ) : (
          <form onSubmit={saveUse} className="space-y-4">
            <Field label={say('Item em uso')}>{(id) => (
              <Choice id={id} name="item" required defaultValue="">
                <option value="" disabled>{say('Escolha')}</option>
                {inUse.map((item) => (
                  <option key={item.id} value={item.id}>{item.productName}</option>
                ))}
              </Choice>
            )}
            </Field>
            <Field label={say('Dose (mg)')}>{(id) => <Input id={id} name="amount" inputMode="decimal" pattern="[0-9]+([.,][0-9]+)?" required />}</Field>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setLoggingUse(false)}>{say('Cancelar')}</Button>
              <Button type="submit">{say('Registrar uso avulso')}</Button>
            </div>
          </form>
        )}
      </Dialog>

      <Dialog open={batching} onClose={() => setBatching(false)} title={say('Confirmar lote')} description={say('Duas aplicações já feitas, em mg. A soma sai do item em uso. Se ela fecha a dose de hoje, essa dose fica confirmada.')}>
        <form onSubmit={saveBatch} className="space-y-4">
          <Field label={say('Item em uso')}>{(id) => (
            <Choice id={id} name="item" required defaultValue="">
              <option value="" disabled>{say('Escolha')}</option>
              {inUse.map((item) => (
                <option key={item.id} value={item.id}>{item.productName}</option>
              ))}
            </Choice>
          )}
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={say('Primeira quantidade (mg)')}>{(id) => <Input id={id} name="first" inputMode="decimal" pattern="[0-9]+([.,][0-9]+)?" required />}</Field>
            <Field label={say('Segunda quantidade (mg)')}>{(id) => <Input id={id} name="second" inputMode="decimal" pattern="[0-9]+([.,][0-9]+)?" required />}</Field>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setBatching(false)}>{say('Cancelar')}</Button>
            <Button type="submit">{say('Registrar lote')}</Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}

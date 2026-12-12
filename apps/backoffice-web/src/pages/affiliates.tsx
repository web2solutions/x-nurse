import {
  type FormEvent, useCallback, useEffect, useRef, useState,
} from 'react';
import { HandCoins } from 'lucide-react';
import {
  Button, DataTable, DetailDrawer, Dialog, Facts, Field, Input, PageHeader, StatusBadge, Tabs,
  Textarea, type Column,
} from '@x-nurse/ui';
import {
  ApiFailure, type AffiliateDetailView, type AffiliateSummaryView, type CommissionDecisionInput,
  type CommissionView, type PayoutDecisionInput, type PayoutView,
} from '@x-nurse/contracts';
import { api } from '../api';
import { useOfficeSession } from '../session';

type Tone = 'success' | 'warning' | 'neutral' | 'danger' | 'info';
const states: Record<string, [Tone, string]> = {
  pending: ['warning', 'Pendente'],
  requested: ['warning', 'Solicitado'],
  approved: ['info', 'Aprovado'],
  rejected: ['danger', 'Rejeitado'],
  paid: ['success', 'Pago'],
};

const money = (cents: number) => (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const formatCommission = (cents: number) => (cents / 100).toFixed(2).replace('.', ',');
const when = (value: string | null) => (value === null ? '—'
  : new Date(value).toLocaleDateString('pt-BR', { dateStyle: 'short' }));
const today = () => new Date().toISOString().slice(0, 10);

/** The Portuguese message for a refused affiliate call. */
export function affiliateFailure(failure: unknown): string {
  const code = failure instanceof ApiFailure ? failure.code : 'unexpected';
  const messages: Record<string, string> = {
    invalid_transition: 'Esse item mudou de situação. Atualize e tente de novo.',
    validation_failed: 'Revise o motivo, a data e a referência.',
    role_denied: 'Seu papel não decide comissões e saques.',
    session_ended: 'Sua sessão terminou. Entre de novo.',
    not_found: 'Item não encontrado. Atualize a lista.',
  };
  return messages[code] ?? 'Não foi possível concluir. Tente de novo.';
}

type Target = { kind: 'commission' | 'payout'; id: string; amountCents: number };
type Action = 'approve' | 'reject' | 'pay';

function commissionDecision(
  action: Action,
  reason: string,
  paidAt: string,
): CommissionDecisionInput {
  if (action === 'reject') {
    return { action, reason };
  }
  return action === 'pay' ? { action, paidAt } : { action };
}

function payoutDecision(
  action: Action,
  reason: string,
  paidAt: string,
  externalReference: string,
): PayoutDecisionInput {
  if (action === 'reject') {
    return { action, reason };
  }
  return action === 'pay' ? { action, paidAt, externalReference } : { action };
}
type Asking = { target: Target; action: Action } | null;

/**
 * Affiliate finance (003/FR-016, FR-017, AC-017.1): affiliates with clicks, commissions, and
 * balance; commission and payout decisions. A rejection asks for a reason, and a payout marked
 * as paid asks for the payment date and the external reference.
 */
export function AffiliatesPage() {
  const { session } = useOfficeSession();
  const [rows, setRows] = useState<AffiliateSummaryView[] | null>(null);
  const [current, setCurrent] = useState<AffiliateDetailView | null>(null);
  const [tab, setTab] = useState<'commissions' | 'payouts'>('payouts');
  const [asking, setAsking] = useState<Asking>(null);
  const [reason, setReason] = useState('');
  const [paidAt, setPaidAt] = useState(today());
  const [reference, setReference] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [commission, setCommission] = useState<number | null>(null);
  const [commissionInput, setCommissionInput] = useState('');
  const [savingCommission, setSavingCommission] = useState(false);
  // The operator's typing wins over any in-flight reload: a background load (StrictMode
  // double-mount, refresh after a decision) must not reset the input being edited.
  const commissionTouched = useRef(false);

  const load = useCallback(async () => {
    if (!session) {
      return;
    }
    try {
      const listed = await api.adminAffiliates(session.token);
      setRows(listed.affiliates);
      setCommission((known) => (commissionTouched.current ? known : listed.commissionCents));
      setCommissionInput((known) => (commissionTouched.current
        ? known
        : formatCommission(listed.commissionCents)));
    } catch (failure) {
      setRows([]);
      setMessage(affiliateFailure(failure));
    }
  }, [session]);

  useEffect(() => { void load(); }, [load]);

  const open = async (row: AffiliateSummaryView) => {
    if (!session) {
      return;
    }
    setMessage(null);
    try {
      setCurrent(await api.adminAffiliate(session.token, row.id));
    } catch (failure) {
      setMessage(affiliateFailure(failure));
    }
  };

  const ask = (target: Target, action: Action) => {
    setReason('');
    setPaidAt(today());
    setReference('');
    setAsking({ target, action });
  };

  const decide = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!session || !current || !asking) {
      return;
    }
    const { target, action } = asking;
    setBusy(true);
    try {
      const { token } = session;
      const commissionChange = commissionDecision(action, reason, paidAt);
      const payoutChange = payoutDecision(action, reason, paidAt, reference);
      const next = target.kind === 'commission'
        ? await api.adminDecideCommission(token, current.id, target.id, commissionChange)
        : await api.adminDecidePayout(token, current.id, target.id, payoutChange);
      setCurrent(next);
      setMessage({ approve: 'Aprovado.', reject: 'Rejeitado com o motivo registrado.', pay: 'Marcado como pago.' }[action]);
      setAsking(null);
      await load();
    } catch (failure) {
      setMessage(affiliateFailure(failure));
      setAsking(null);
    } finally {
      setBusy(false);
    }
  };

  const commissionValue = Math.round(Number(commissionInput.replace(',', '.')) * 100);
  const commissionReady = Number.isInteger(commissionValue) && commissionValue >= 0
    && commissionValue <= 100_000 && commissionValue !== commission;

  const saveCommission = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!session || !commissionReady) {
      return;
    }
    setSavingCommission(true);
    try {
      const listed = await api.adminSetCommission(session.token, commissionValue);
      commissionTouched.current = false;
      setRows(listed.affiliates);
      setCommission(listed.commissionCents);
      setCommissionInput(formatCommission(listed.commissionCents));
      setMessage(listed.commissionCents === 0
        ? 'Comissão desligada: novos cadastros não geram comissão.'
        : `Novos cadastros pelo link geram ${money(listed.commissionCents)} de comissão.`);
    } catch (failure) {
      setMessage(affiliateFailure(failure));
    } finally {
      setSavingCommission(false);
    }
  };

  const columns: Column<AffiliateSummaryView>[] = [
    {
      key: 'code',
      header: 'Afiliado',
      sortValue: (row) => row.code,
      cell: (row) => (
        <span className="min-w-0">
          <span className="block font-mono font-medium">{row.code}</span>
          <span className="block truncate text-[11px] text-subtle">{row.accountEmail}</span>
        </span>
      ),
    },
    {
      key: 'clicks', header: 'Cliques', align: 'end', hideBelow: 'md', sortValue: (row) => row.clicks, cell: (row) => <span className="tabular-nums">{row.clicks}</span>,
    },
    {
      key: 'signUps', header: 'Cadastros', align: 'end', hideBelow: 'md', sortValue: (row) => row.signUps, cell: (row) => <span className="tabular-nums">{row.signUps}</span>,
    },
    {
      key: 'pending', header: 'Pendente', align: 'end', hideBelow: 'lg', sortValue: (row) => row.pendingCents, cell: (row) => <span className="tabular-nums text-muted">{money(row.pendingCents)}</span>,
    },
    {
      key: 'balance', header: 'Saldo a pagar', align: 'end', sortValue: (row) => row.balanceCents, cell: (row) => <span className="tabular-nums font-medium">{money(row.balanceCents)}</span>,
    },
    {
      key: 'payouts',
      header: 'Saques abertos',
      align: 'end',
      sortValue: (row) => row.openPayouts,
      cell: (row) => (row.openPayouts > 0 ? <StatusBadge tone="warning">{String(row.openPayouts)}</StatusBadge> : <span className="text-subtle">—</span>),
    },
  ];

  const actions = (target: Target, state: string) => {
    const waiting = state === 'pending' || state === 'requested';
    if (!waiting && state !== 'approved') {
      return null;
    }
    return (
      <span className="flex flex-wrap justify-end gap-1">
        {waiting ? <Button size="sm" variant="secondary" onClick={() => ask(target, 'approve')}>Aprovar</Button> : null}
        {waiting ? <Button size="sm" variant="ghost" onClick={() => ask(target, 'reject')}>Rejeitar</Button> : null}
        {state === 'approved' ? <Button size="sm" variant="secondary" onClick={() => ask(target, 'pay')}>Marcar como pago</Button> : null}
      </span>
    );
  };

  const item = (entry: CommissionView | PayoutView, kind: Target['kind']) => {
    const [tone, label] = states[entry.state]!;
    const at = 'createdAt' in entry ? entry.createdAt : entry.requestedAt;
    return (
      <li key={entry.id} data-testid={`${kind}-${entry.id}`} className="space-y-1 rounded-lg border border-border p-3 text-sm">
        <span className="flex items-center justify-between gap-2">
          <span className="font-medium tabular-nums">{money(entry.amountCents)}</span>
          <StatusBadge tone={tone}>{label}</StatusBadge>
        </span>
        <span className="block text-[11px] text-subtle">
          {`${kind === 'commission' ? 'Cadastro em' : 'Pedido em'} ${when(at)}`}
          {entry.decidedByEmail ? ` · decidido por ${entry.decidedByEmail}` : ''}
        </span>
        {entry.rejectionReason ? <span className="block text-muted">{`Motivo: ${entry.rejectionReason}`}</span> : null}
        {entry.paidAt ? (
          <span className="block text-muted">
            {`Pago em ${when(entry.paidAt)}`}
            {'externalReference' in entry && entry.externalReference ? ` · ref. ${entry.externalReference}` : ''}
          </span>
        ) : null}
        {actions({ kind, id: entry.id, amountCents: entry.amountCents }, entry.state)}
      </li>
    );
  };

  const movements = (
    entries: (CommissionView | PayoutView)[],
    kind: Target['kind'],
    empty: string,
  ) => (entries.length === 0 ? <p className="text-sm text-muted">{empty}</p>
    : <ol className="space-y-2">{entries.map((entry) => item(entry, kind))}</ol>);

  const asked = asking ? {
    approve: 'Aprovar', reject: 'Rejeitar', pay: 'Marcar como pago',
  }[asking.action] : '';
  const commissionTitles = {
    approve: 'Aprovar comissão?', reject: 'Rejeitar comissão?', pay: 'Marcar comissão como paga?',
  };
  const payoutTitles = {
    approve: 'Aprovar saque?', reject: 'Rejeitar saque?', pay: 'Marcar saque como pago?',
  };
  let title = '';
  if (asking) {
    title = (asking.target.kind === 'commission' ? commissionTitles : payoutTitles)[asking.action];
  }
  const ready = asking === null || asking.action === 'approve'
    || (asking.action === 'reject' && reason.trim().length >= 5)
    || (asking.action === 'pay' && paidAt !== '' && (asking.target.kind === 'commission' || reference.trim().length >= 3));

  return (
    <div className="space-y-4">
      <PageHeader title="Afiliados" description={rows === null ? 'Carregando…' : `${rows.length} afiliados`} />
      {message && current === null ? <p role="status" data-testid="affiliates-message" className="rounded-lg border border-border bg-card p-3 text-sm">{message}</p> : null}
      <form
        onSubmit={(event) => { void saveCommission(event); }}
        className="flex flex-wrap items-end gap-3 rounded-xl border border-border bg-card p-4"
        data-testid="commission-setting"
      >
        <Field
          label="Comissão por cadastro (R$)"
          hint={commission === 0 ? 'Desligada: cadastros pelo link não geram comissão.' : 'Vale para os próximos cadastros pelo link.'}
        >
          {(id) => (
            <Input
              id={id}
              inputMode="decimal"
              className="w-32"
              value={commissionInput}
              onChange={(event) => {
                commissionTouched.current = true;
                setCommissionInput(event.target.value);
              }}
            />
          )}
        </Field>
        <Button type="submit" variant="secondary" disabled={!commissionReady || savingCommission}>
          Salvar comissão
        </Button>
      </form>
      <DataTable
        caption="Afiliados"
        columns={columns}
        rows={rows ?? []}
        rowKey={(row) => row.id}
        rowTestId={(row) => `affiliate-row-${row.code}`}
        onRowSelect={(row) => { void open(row); }}
        selectedKey={current?.id ?? null}
        testId="affiliates-table"
        empty={{
          icon: <HandCoins />,
          title: 'Nenhum afiliado',
          description: rows === null ? 'Carregando…' : 'Afiliados aparecem aqui quando uma conta ativa o link.',
        }}
      />
      <DetailDrawer
        open={current !== null}
        onClose={() => { setCurrent(null); setMessage(null); }}
        title={current?.code ?? ''}
        subtitle={current?.accountEmail}
        testId="affiliate-detail"
      >
        {current ? (
          <div className="space-y-5">
            {message ? <p role="status" data-testid="affiliate-message" className="rounded-lg border border-border bg-card p-3 text-sm">{message}</p> : null}
            <Facts items={[
              { label: 'Link', value: <span className="break-all font-mono text-xs">{current.link}</span> },
              { label: 'Cliques', value: String(current.clicks) },
              { label: 'Cadastros', value: String(current.signUps) },
              { label: 'Pendente', value: money(current.pendingCents) },
              { label: 'Saldo a pagar', value: <span data-testid="affiliate-balance">{money(current.balanceCents)}</span> },
              { label: 'Pago', value: money(current.paidCents) },
            ]}
            />
            <Tabs
              label="Movimentos"
              value={tab}
              onChange={setTab}
              tabs={[
                { id: 'payouts', label: `Saques (${current.payouts.length})` },
                { id: 'commissions', label: `Comissões (${current.commissions.length})` },
              ]}
            />
            {tab === 'payouts' ? movements(current.payouts, 'payout', 'Nenhum saque pedido.') : null}
            {tab === 'commissions'
              ? movements(current.commissions, 'commission', 'Nenhuma comissão.')
              : null}
          </div>
        ) : null}
      </DetailDrawer>
      <Dialog
        open={asking !== null}
        onClose={() => setAsking(null)}
        title={title}
        description={asking ? `Valor: ${money(asking.target.amountCents)}.` : undefined}
      >
        <form onSubmit={(event) => { void decide(event); }} className="space-y-4">
          {asking?.action === 'reject' ? (
            <Field label="Motivo da rejeição" hint="Obrigatório. Fica no histórico e no aviso ao afiliado.">
              {(id) => (
                <Textarea
                  id={id}
                  rows={3}
                  maxLength={500}
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                />
              )}
            </Field>
          ) : null}
          {asking?.action === 'pay' ? (
            <>
              <Field label="Data do pagamento">
                {(id) => <Input id={id} type="date" max={today()} required value={paidAt} onChange={(event) => setPaidAt(event.target.value)} />}
              </Field>
              {asking.target.kind === 'payout' ? (
                <Field label="Referência externa" hint="Identificador da transferência, por exemplo o código do Pix.">
                  {(id) => (
                    <Input
                      id={id}
                      maxLength={120}
                      value={reference}
                      onChange={(event) => setReference(event.target.value)}
                    />
                  )}
                </Field>
              ) : null}
            </>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setAsking(null)}>Cancelar</Button>
            <Button type="submit" disabled={busy || !ready}>{asked}</Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}

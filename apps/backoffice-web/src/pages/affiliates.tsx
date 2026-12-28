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
import { useConfirmWrite } from '../confirm-write';
import { useLanguage, type OfficeLanguage } from '../language';
import { useOfficeSession } from '../session';
import { DeskSkeleton } from '../load-state';

type Tone = 'success' | 'warning' | 'neutral' | 'danger' | 'info';
type Translate = (pt: string, en: string) => string;

function states(t: Translate): Record<string, [Tone, string]> {
  return {
    pending: ['warning', t('Pendente', 'Pending')],
    requested: ['warning', t('Solicitado', 'Requested')],
    approved: ['info', t('Aprovado', 'Approved')],
    rejected: ['danger', t('Rejeitado', 'Rejected')],
    paid: ['success', t('Pago', 'Paid')],
  };
}

const money = (cents: number) => (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const formatCommission = (cents: number) => (cents / 100).toFixed(2).replace('.', ',');
function when(value: string | null, language: OfficeLanguage): string {
  if (value === null) return language === 'en' ? 'No stored date' : 'Sem data gravada';
  return new Date(value).toLocaleDateString(language === 'en' ? 'en-US' : 'pt-BR', { dateStyle: 'short' });
}
const today = () => new Date().toISOString().slice(0, 10);

/** The message for a refused affiliate call, in the interface language. */
export function affiliateFailure(failure: unknown, t: Translate): string {
  const code = failure instanceof ApiFailure ? failure.code : 'unexpected';
  const messages: Record<string, string> = {
    invalid_transition: t('Esse item mudou de situação. Atualize e tente de novo.', 'This item changed state. Refresh and try again.'),
    validation_failed: t('Revise o motivo, a data e a referência.', 'Review the reason, the date, and the reference.'),
    role_denied: t('Seu papel não decide comissões e saques.', 'Your role does not decide commissions and payouts.'),
    session_ended: t('Sua sessão terminou. Entre de novo.', 'Your session ended. Sign in again.'),
    not_found: t('Item não encontrado. Atualize a lista.', 'Item not found. Refresh the list.'),
  };
  return messages[code] ?? t('Não foi possível concluir. Tente de novo.', 'It did not work. Try again.');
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
  const { language, t } = useLanguage();
  const { confirmWrite, writeDialog } = useConfirmWrite();
  const [rows, setRows] = useState<AffiliateSummaryView[] | null>(null);
  const [current, setCurrent] = useState<AffiliateDetailView | null>(null);
  const [tab, setTab] = useState<'commissions' | 'payouts'>('payouts');
  const [asking, setAsking] = useState<Asking>(null);
  const [reason, setReason] = useState('');
  const [paidAt, setPaidAt] = useState('');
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
      setMessage(affiliateFailure(failure, t));
    }
  }, [session, t]);

  useEffect(() => { void load(); }, [load]);

  const open = async (row: AffiliateSummaryView) => {
    if (!session) {
      return;
    }
    setMessage(null);
    try {
      setCurrent(await api.adminAffiliate(session.token, row.id));
    } catch (failure) {
      setMessage(affiliateFailure(failure, t));
    }
  };

  const ask = (target: Target, action: Action) => {
    setReason('');
    setPaidAt('');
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
      setMessage({
        approve: t('Aprovado.', 'Approved.'),
        reject: t('Rejeitado com o motivo registrado.', 'Rejected with the reason recorded.'),
        pay: t('Marcado como pago.', 'Marked as paid.'),
      }[action]);
      setAsking(null);
      await load();
    } catch (failure) {
      setMessage(affiliateFailure(failure, t));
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
    if (!await confirmWrite(t('Salvar comissão?', 'Save commission?'), money(commissionValue))) return;
    setSavingCommission(true);
    try {
      const listed = await api.adminSetCommission(session.token, commissionValue);
      commissionTouched.current = false;
      setRows(listed.affiliates);
      setCommission(listed.commissionCents);
      setCommissionInput(formatCommission(listed.commissionCents));
      setMessage(listed.commissionCents === 0
        ? t(
          'Comissão desligada: novos cadastros não geram comissão.',
          'Commission off: new sign-ups earn no commission.',
        )
        : t(
          `Novos cadastros pelo link geram ${money(listed.commissionCents)} de comissão.`,
          `New sign-ups through the link earn ${money(listed.commissionCents)} in commission.`,
        ));
    } catch (failure) {
      setMessage(affiliateFailure(failure, t));
    } finally {
      setSavingCommission(false);
    }
  };

  const columns: Column<AffiliateSummaryView>[] = [
    {
      key: 'code',
      header: t('Afiliado', 'Affiliate'),
      sortValue: (row) => row.code,
      cell: (row) => (
        <span className="min-w-0">
          <span className="block font-mono font-medium">{row.code}</span>
          <span className="block text-[11px] text-subtle">{row.accountEmail}</span>
        </span>
      ),
    },
    {
      key: 'clicks', header: t('Cliques', 'Clicks'), align: 'end', sortValue: (row) => row.clicks, cell: (row) => <span className="tabular-nums">{row.clicks}</span>,
    },
    {
      key: 'signUps', header: t('Cadastros', 'Sign-ups'), align: 'end', sortValue: (row) => row.signUps, cell: (row) => <span className="tabular-nums">{row.signUps}</span>,
    },
    {
      key: 'pending', header: t('Pendente', 'Pending'), align: 'end', sortValue: (row) => row.pendingCents, cell: (row) => <span className="tabular-nums text-muted">{money(row.pendingCents)}</span>,
    },
    {
      key: 'balance', header: t('Saldo a pagar', 'Balance to pay'), align: 'end', sortValue: (row) => row.balanceCents, cell: (row) => <span className="tabular-nums font-medium">{money(row.balanceCents)}</span>,
    },
    {
      key: 'payouts',
      header: t('Saques abertos', 'Open payouts'),
      align: 'end',
      sortValue: (row) => row.openPayouts,
      cell: (row) => (row.openPayouts > 0 ? <StatusBadge tone="warning">{String(row.openPayouts)}</StatusBadge> : <span className="text-subtle">{t('0 saques abertos', '0 open payouts')}</span>),
    },
  ];

  const actions = (target: Target, state: string, amount: string) => {
    const waiting = state === 'pending' || state === 'requested';
    if (!waiting && state !== 'approved') {
      return null;
    }
    const record = target.kind === 'commission'
      ? { pt: `comissão ${amount}`, en: `commission ${amount}` }
      : { pt: `saque ${amount}`, en: `payout ${amount}` };
    return (
      <span className="flex flex-wrap justify-end gap-1">
        {waiting ? (
          <Button
            size="sm"
            variant="secondary"
            aria-label={t(`Aprovar ${record.pt}`, `Approve ${record.en}`)}
            onClick={() => ask(target, 'approve')}
          >
            {t('Aprovar', 'Approve')}
          </Button>
        ) : null}
        {waiting ? (
          <Button
            size="sm"
            variant="ghost"
            aria-label={t(`Rejeitar ${record.pt}`, `Reject ${record.en}`)}
            onClick={() => ask(target, 'reject')}
          >
            {t('Rejeitar', 'Reject')}
          </Button>
        ) : null}
        {state === 'approved' ? (
          <Button
            size="sm"
            variant="secondary"
            aria-label={t(`Marcar como pago ${record.pt}`, `Mark as paid ${record.en}`)}
            onClick={() => ask(target, 'pay')}
          >
            {t('Marcar como pago', 'Mark as paid')}
          </Button>
        ) : null}
      </span>
    );
  };

  const item = (entry: CommissionView | PayoutView, kind: Target['kind']) => {
    const [tone, label] = states(t)[entry.state]!;
    const at = 'createdAt' in entry ? entry.createdAt : entry.requestedAt;
    return (
      <li key={entry.id} data-testid={`${kind}-${entry.id}`} className="space-y-1 rounded-lg border border-border p-3 text-sm">
        <span className="flex items-center justify-between gap-2">
          <span className="font-medium tabular-nums">{money(entry.amountCents)}</span>
          <StatusBadge tone={tone}>{label}</StatusBadge>
        </span>
        <span className="block text-[11px] text-subtle">
          {`${kind === 'commission' ? t('Cadastro em', 'Sign-up at') : t('Pedido em', 'Requested at')} ${when(at, language)}`}
          {entry.decidedByEmail ? ` · ${t('decidido por', 'decided by')} ${entry.decidedByEmail}` : ''}
        </span>
        {entry.rejectionReason ? <span className="block text-muted">{t(`Motivo: ${entry.rejectionReason}`, `Reason: ${entry.rejectionReason}`)}</span> : null}
        {entry.paidAt ? (
          <span className="block text-muted">
            {`${t('Pago em', 'Paid on')} ${when(entry.paidAt, language)}`}
            {'externalReference' in entry && entry.externalReference ? ` · ${t('ref.', 'ref.')} ${entry.externalReference}` : ''}
          </span>
        ) : null}
        {actions(
          { kind, id: entry.id, amountCents: entry.amountCents },
          entry.state,
          money(entry.amountCents),
        )}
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
    approve: t('Aprovar', 'Approve'),
    reject: t('Rejeitar', 'Reject'),
    pay: t('Marcar como pago', 'Mark as paid'),
  }[asking.action] : '';
  const commissionTitles = {
    approve: t('Aprovar comissão?', 'Approve commission?'),
    reject: t('Rejeitar comissão?', 'Reject commission?'),
    pay: t('Marcar comissão como paga?', 'Mark commission as paid?'),
  };
  const payoutTitles = {
    approve: t('Aprovar saque?', 'Approve payout?'),
    reject: t('Rejeitar saque?', 'Reject payout?'),
    pay: t('Marcar saque como pago?', 'Mark payout as paid?'),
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
      {writeDialog}
      <PageHeader title={t('Afiliados', 'Affiliates')} description={rows === null ? t('Carregando afiliados', 'Loading affiliates') : t(`${rows.length} afiliados`, `${rows.length} affiliates`)} />
      {rows === null ? <DeskSkeleton label={t('Carregando afiliados', 'Loading affiliates')} /> : null}
      {message && current === null ? <p role="status" data-testid="affiliates-message" className="rounded-lg border border-border bg-card p-3 text-sm">{message}</p> : null}
      <form
        onSubmit={(event) => { void saveCommission(event); }}
        className="flex flex-wrap items-end gap-3 rounded-xl border border-border bg-card p-4"
        data-testid="commission-setting"
      >
        <Field
          label={t('Comissão por cadastro (R$)', 'Commission per sign-up (R$)')}
          hint={commission === 0
            ? t('Desligada: cadastros pelo link não geram comissão.', 'Off: sign-ups through the link earn no commission.')
            : t('Vale para os próximos cadastros pelo link.', 'Applies to the next sign-ups through the link.')}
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
          {t('Salvar comissão', 'Save commission')}
        </Button>
      </form>
      {rows === null ? null : <DataTable
        caption={t('Afiliados', 'Affiliates')}
        columns={columns}
        rows={rows}
        rowKey={(row) => row.id}
        rowTestId={(row) => `affiliate-row-${row.code}`}
        onRowSelect={(row) => { void open(row); }}
        selectedKey={current?.id ?? null}
        testId="affiliates-table"
        empty={{
          icon: <HandCoins />,
          title: t('Nenhum afiliado', 'No affiliate'),
          description: t('Afiliados aparecem aqui quando uma conta ativa o link.', 'Affiliates appear here when an account activates the link.'),
        }}
      />}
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
              { label: t('Link', 'Link'), value: <span className="break-all font-mono text-xs">{current.link}</span> },
              { label: t('Cliques', 'Clicks'), value: String(current.clicks) },
              { label: t('Cadastros', 'Sign-ups'), value: String(current.signUps) },
              { label: t('Pendente', 'Pending'), value: money(current.pendingCents) },
              { label: t('Saldo a pagar', 'Balance to pay'), value: <span data-testid="affiliate-balance">{money(current.balanceCents)}</span> },
              { label: t('Pago', 'Paid'), value: money(current.paidCents) },
            ]}
            />
            <Tabs
              label={t('Movimentos', 'Movements')}
              value={tab}
              onChange={setTab}
              tabs={[
                { id: 'payouts', label: t(`Saques (${current.payouts.length})`, `Payouts (${current.payouts.length})`) },
                { id: 'commissions', label: t(`Comissões (${current.commissions.length})`, `Commissions (${current.commissions.length})`) },
              ]}
            />
            {tab === 'payouts' ? movements(current.payouts, 'payout', t('Nenhum saque pedido.', 'No payout requested.')) : null}
            {tab === 'commissions'
              ? movements(current.commissions, 'commission', t('Nenhuma comissão.', 'No commission.'))
              : null}
          </div>
        ) : null}
      </DetailDrawer>
      <Dialog
        open={asking !== null}
        onClose={() => setAsking(null)}
        title={title}
        description={asking && current
          ? `${current.code} · ${money(asking.target.amountCents)} · ${asking.target.id}`
          : undefined}
      >
        <form onSubmit={(event) => { void decide(event); }} className="space-y-4">
          {asking?.action === 'reject' ? (
            <Field label={t('Motivo da rejeição', 'Rejection reason')} hint={t('Obrigatório. Fica no histórico e no aviso ao afiliado.', 'Required. Kept in the history and in the notice to the affiliate.')}>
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
              <Field label={t('Data do pagamento', 'Payment date')}>
                {(id) => <Input id={id} type="date" max={today()} required value={paidAt} onChange={(event) => setPaidAt(event.target.value)} />}
              </Field>
              {asking.target.kind === 'payout' ? (
                <Field label={t('Referência externa', 'External reference')} hint={t('Identificador da transferência, por exemplo o código do Pix.', 'The transfer identifier, for example the Pix code.')}>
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
            <Button type="button" variant="ghost" onClick={() => setAsking(null)}>{t('Cancelar', 'Cancel')}</Button>
            <Button type="submit" disabled={busy || !ready}>{asked}</Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}

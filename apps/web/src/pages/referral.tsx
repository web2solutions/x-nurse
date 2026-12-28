import {
  type FormEvent, useCallback, useEffect, useState,
} from 'react';
import { Check, Copy, Gift } from 'lucide-react';
import {
  Button, Card, CardContent, Field, Input, PageHeader, StatusBadge,
} from '@x-nurse/ui';
import { ApiFailure, type OwnAffiliateView } from '@x-nurse/contracts';
import { api } from '../api';
import { useSession } from '../session';
import { say, spokenTree } from '../say';
import { FormatLocale } from '../format';

type Tone = 'success' | 'warning' | 'danger' | 'info';
const states: Record<string, [Tone, string]> = spokenTree({
  pending: ['warning', 'Em análise'],
  requested: ['warning', 'Solicitado'],
  approved: ['info', 'Aprovado'],
  rejected: ['danger', 'Rejeitado'],
  paid: ['success', 'Pago'],
});

const money = (cents: number) => (cents / 100).toLocaleString(FormatLocale.tag(), { style: 'currency', currency: 'BRL' });
const day = (value: string) => new Date(value).toLocaleDateString(FormatLocale.tag(), { dateStyle: 'short' });

/** The Portuguese message for a refused call on this page. */
export function referralFailure(error: unknown): string {
  const code = error instanceof ApiFailure ? error.code : '';
  const messages: Record<string, string> = {
    code_taken: say('Esse código já é de outra pessoa. Escolha outro.'),
    already_affiliate: say('Sua conta já tem um código de convite.'),
    validation_failed: say('Use de 3 a 32 letras minúsculas, números ou hífens.'),
    over_balance: say('O valor passa do saldo disponível.'),
    owner_only: say('Só o dono da conta participa do programa de indicação.'),
    unauthorized: say('Sua sessão terminou. Entre de novo.'),
  };
  return messages[code] ?? say('Não foi possível concluir. Tente de novo.');
}

/**
 * The affiliate's own side (001/FR-037, 002/FR-020): the account owner activates a code, copies
 * the link, follows clicks and sign-ups, sees each commission and payout with its state and the
 * rejection reason, and requests a payout up to the available balance. There is no price
 * coupon; the commission comes from sign-ups through the link.
 */
export function ReferralPage() {
  const { state } = useSession();
  const session = state.status === 'signed_in' ? state.session : null;
  const [affiliate, setAffiliate] = useState<OwnAffiliateView | undefined>(undefined);
  const [code, setCode] = useState('');
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!session) return;
    try {
      setAffiliate(await api.myAffiliate(session.accessToken));
    } catch (problem) {
      setAffiliate(null);
      setError(referralFailure(problem));
    }
  }, [session]);

  useEffect(() => { void load(); }, [load]);

  const activate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!session) return;
    setBusy(true);
    setError(null);
    try {
      setAffiliate(await api.activateAffiliate(session.accessToken, code));
      setNotice(say('Código ativado. Compartilhe o link abaixo.'));
    } catch (problem) {
      setError(referralFailure(problem));
    } finally {
      setBusy(false);
    }
  };

  const cents = Math.round(Number(amount.replace(',', '.')) * 100);
  const canRequest = affiliate != null && Number.isInteger(cents) && cents >= 100
    && cents <= affiliate.availableCents;

  const request = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!session || !canRequest) return;
    setBusy(true);
    setError(null);
    try {
      setAffiliate(await api.requestPayout(session.accessToken, cents));
      setAmount('');
      setNotice(say('Saque solicitado. A equipe financeira analisa e você acompanha aqui.'));
    } catch (problem) {
      setError(referralFailure(problem));
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    if (!affiliate) return;
    try {
      await navigator.clipboard.writeText(affiliate.link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader title={say('Indicar amigos')} description={say('Convide pessoas pelo seu link. Cada cadastro pelo link gera uma comissão analisada pela equipe.')} />
      {notice ? <p role="status" data-testid="referral-notice" className="rounded-lg border border-border bg-card p-3 text-sm">{notice}</p> : null}
      {error ? <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{error}</p> : null}
      {affiliate === undefined ? <p className="text-sm text-muted">{say('Carregando…')}</p> : null}
      {affiliate === null ? (
        <Card>
          <CardContent className="space-y-4 p-6">
            <p className="flex items-center gap-2 font-medium"><Gift className="size-4 text-primary" aria-hidden />{say('Ative seu código de convite')}</p>
            <form onSubmit={(event) => { void activate(event); }} className="flex flex-wrap items-end gap-3">
              <Field label={say('Código')} hint={say('De 3 a 32 letras minúsculas, números ou hífens. Não muda depois.')}>
                {(id) => (
                  <Input id={id} value={code} maxLength={32} className="w-60 font-mono" onChange={(event) => setCode(event.target.value.toLowerCase())} />
                )}
              </Field>
              <Button type="submit" disabled={busy || code.trim().length < 3}>{say('Ativar código')}</Button>
            </form>
          </CardContent>
        </Card>
      ) : null}
      {affiliate ? (
        <>
          <Card>
            <CardContent className="space-y-3 p-6">
              <p className="text-sm text-muted">{say('Seu link')}</p>
              <div className="flex flex-wrap items-center gap-2">
                <code data-testid="referral-link" className="min-w-0 flex-1 break-all rounded-md bg-muted/10 px-3 py-2 font-mono text-sm">{affiliate.link}</code>
                <Button type="button" variant="outline" size="sm" aria-live="polite" onClick={() => { void copy(); }}>
                  {copied ? <Check className="text-success" /> : <Copy />}
                  {copied ? say('Copiado') : say('Copiar link')}
                </Button>
              </div>
              <dl className="grid grid-cols-2 gap-3 pt-2 text-sm sm:grid-cols-4" data-testid="referral-numbers">
                <div><dt className="text-muted">{say('Cliques')}</dt><dd className="text-lg font-semibold tabular-nums">{affiliate.clicks}</dd></div>
                <div><dt className="text-muted">{say('Cadastros')}</dt><dd className="text-lg font-semibold tabular-nums">{affiliate.signUps}</dd></div>
                <div><dt className="text-muted">{say('Em análise')}</dt><dd className="text-lg font-semibold tabular-nums">{money(affiliate.pendingCents)}</dd></div>
                <div><dt className="text-muted">{say('Disponível')}</dt><dd data-testid="referral-available" className="text-lg font-semibold tabular-nums">{money(affiliate.availableCents)}</dd></div>
              </dl>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="space-y-3 p-6">
              <p className="font-medium">{say('Pedir saque')}</p>
              <form onSubmit={(event) => { void request(event); }} className="flex flex-wrap items-end gap-3">
                <Field label={say('Valor (R$)')} hint={`${say('Mínimo R$ 1,00. Disponível: ')}${money(affiliate.availableCents)}.`}>
                  {(id) => <Input id={id} inputMode="decimal" className="w-40" value={amount} onChange={(event) => setAmount(event.target.value)} />}
                </Field>
                <Button type="submit" disabled={busy || !canRequest}>{say('Pedir saque')}</Button>
              </form>
            </CardContent>
          </Card>
          <section className="space-y-2" aria-labelledby="payouts-title">
            <h2 id="payouts-title" className="text-sm font-semibold">{say('Saques')}</h2>
            {affiliate.payouts.length === 0 ? <p className="text-sm text-muted">{say('Nenhum saque pedido.')}</p> : (
              <ul className="space-y-2">
                {affiliate.payouts.map((payout) => {
                  const [tone, label] = states[payout.state]!;
                  return (
                    <li key={payout.id} data-testid={`my-payout-${payout.id}`} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-3 text-sm">
                      <span className="tabular-nums">{`${money(payout.amountCents)}${say(' · pedido em ')}${day(payout.requestedAt)}`}</span>
                      <StatusBadge tone={tone}>{label}</StatusBadge>
                      {payout.rejectionReason ? <span className="w-full text-muted">{`${say('Motivo: ')}${payout.rejectionReason}`}</span> : null}
                      {payout.paidAt ? <span className="w-full text-muted">{`${say('Pago em ')}${day(payout.paidAt)}`}</span> : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
          <section className="space-y-2" aria-labelledby="commissions-title">
            <h2 id="commissions-title" className="text-sm font-semibold">{say('Comissões')}</h2>
            {affiliate.commissions.length === 0 ? <p className="text-sm text-muted">{say('Nenhum cadastro pelo seu link ainda.')}</p> : (
              <ul className="space-y-2">
                {affiliate.commissions.map((commission) => {
                  const [tone, label] = states[commission.state]!;
                  return (
                    <li key={commission.id} data-testid="my-commission" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-3 text-sm">
                      <span className="tabular-nums">{`${money(commission.amountCents)}${say(' · cadastro em ')}${day(commission.createdAt)}`}</span>
                      <StatusBadge tone={tone}>{label}</StatusBadge>
                      {commission.rejectionReason ? <span className="w-full text-muted">{`${say('Motivo: ')}${commission.rejectionReason}`}</span> : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </>
      ) : null}
    </div>
  );
}

import {
  useCallback, useEffect, useMemo, useRef, useState,
} from 'react';
import { useNavigate } from 'react-router';
import {
  KeyRound, MailCheck, Search, Trash2, Users,
} from 'lucide-react';
import {
  Avatar, Button, ConfirmDialog, DataTable, DetailDrawer, Facts, FilterBar, FilterField, Input,
  PageHeader, Select, StatusBadge, type Column,
} from '@x-nurse/ui';
import {
  ApiFailure, type AdminAccount, type AdminAccountSearch, type GroupMember,
} from '@x-nurse/contracts';
import { api } from '../api';
import { useConfirmWrite } from '../confirm-write';
import { useLanguage, type OfficeLanguage } from '../language';
import { useOfficeSession } from '../session';
import { HealthRevealPanel } from './health-reveal';
import { deletionFailure } from './deletions';
import { DeskSkeleton, LoadBar } from '../load-state';

type Translate = (pt: string, en: string) => string;

function statusLabel(
  state: AdminAccount['status'],
  t: Translate,
): [tone: 'success' | 'warning', label: string] {
  return state === 'active'
    ? ['success', t('Ativa', 'Active')]
    : ['warning', t('Verificação pendente', 'Pending verification')];
}

/** The message for a refused accounts call, in the interface language. */
export function accountsFailure(failure: unknown, t: Translate): string {
  const code = failure instanceof ApiFailure ? failure.code : 'unexpected';
  const messages: Record<string, string> = {
    role_denied: t('Seu papel não permite consultar contas.', 'Your role does not allow reading accounts.'),
    session_ended: t('Sua sessão terminou. Entre de novo.', 'Your session ended. Sign in again.'),
    validation_failed: t('Revise a busca destacada.', 'Fix the highlighted search.'),
    already_confirmed: t('Esta conta já confirmou o e-mail.', 'This account already confirmed the e-mail.'),
    no_password: t('Esta conta não entra com senha; não há o que recuperar.', 'This account does not sign in with a password; there is nothing to recover.'),
    not_found: t('A conta não existe mais.', 'The account no longer exists.'),
  };
  return messages[code] ?? t('Não foi possível concluir. Tente de novo.', 'It did not work. Try again.');
}

type SupportMail = 'confirmation' | 'recovery';

const deletionMin = 10;

function supportMailCopy(
  mail: SupportMail,
  t: Translate,
): { title: string; body: string; action: string; sent: string } {
  return mail === 'confirmation'
    ? {
      title: t('Reenviar a confirmação?', 'Resend the confirmation?'),
      body: t('A conta recebe um novo link de confirmação, válido por 24 horas.', 'The account receives a new confirmation link, valid for 24 hours.'),
      action: t('Reenviar confirmação', 'Resend confirmation'),
      sent: t('Link de confirmação enviado para', 'Confirmation link sent to'),
    }
    : {
      title: t('Enviar o link de recuperação?', 'Send the recovery link?'),
      body: t('A conta recebe um link para definir uma nova senha, válido por 1 hora. Você não vê nem define a senha.', 'The account receives a link to set a new password, valid for 1 hour. You never see or set the password.'),
      action: t('Enviar recuperação de senha', 'Send password recovery'),
      sent: t('Link de recuperação enviado para', 'Recovery link sent to'),
    };
}

function shortId(id: string): string {
  return id.slice(0, 8);
}

function formatDay(value: string, language: OfficeLanguage): string {
  return new Date(`${value.slice(0, 10)}T00:00:00`).toLocaleDateString(language === 'en' ? 'en-US' : 'pt-BR');
}

function formatAccess(value: string | null, language: OfficeLanguage, t: Translate): string {
  if (value === null) {
    return t('Sem acesso gravado', 'No stored access');
  }
  return new Date(value).toLocaleString(language === 'en' ? 'en-US' : 'pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

function members(count: number, t: Translate): string {
  return `${count} ${count === 1 ? t('membro', 'member') : t('membros', 'members')}`;
}

/**
 * Customer accounts for support (003/FR-011): search by name, e-mail or id, filter by status, and a
 * side drawer with the account's group and usage. Health values never reach this screen.
 */
export function AccountsPage() {
  const { session } = useOfficeSession();
  const { language, t } = useLanguage();
  const { confirmWrite, writeDialog } = useConfirmWrite();
  const go = useNavigate();
  const [typed, setTyped] = useState('');
  const [applied, setApplied] = useState('');
  const [status, setStatus] = useState<'' | AdminAccount['status']>('');
  const [result, setResult] = useState<AdminAccountSearch | null>(null);
  const [reading, setReading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<AdminAccount | null>(null);
  const [asking, setAsking] = useState<SupportMail | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deletionReason, setDeletionReason] = useState('');
  const [groupMembers, setGroupMembers] = useState<GroupMember[] | null>(null);
  const [memberTarget, setMemberTarget] = useState<GroupMember | null>(null);

  // The drawer's member list feeds the member deletion request (003/FR-013; XNU-153): support
  // picks one member of the account's group, and the API refuses a member with an account.
  useEffect(() => {
    if (!session || selected === null) {
      setGroupMembers(null);
      return undefined;
    }
    let current = true;
    api.adminGroupMembers(session.token, selected.id).then(
      (list) => { if (current) setGroupMembers(list); },
      () => { if (current) setGroupMembers([]); },
    );
    return () => { current = false; };
  }, [session, selected]);

  const requestDeletion = async () => {
    if (!session || !selected) {
      return;
    }
    setBusy(true);
    try {
      const reason = deletionReason.trim();
      const made = await api.adminRequestDeletion(
        session.token,
        selected.id,
        reason,
        memberTarget?.memberId,
      );
      const target = memberTarget?.name ?? selected.email;
      setNotice(made.mailSent
        ? t(`Pedido de exclusão de ${target} registrado. ${selected.email} recebeu o link de confirmação.`, `Deletion request for ${target} recorded. ${selected.email} received the confirmation link.`)
        : t('Pedido registrado, mas o e-mail falhou. Cancele e peça de novo em instantes.', 'Request recorded, but the e-mail failed. Cancel and ask again in a moment.'));
      setDeleting(false);
      setDeletionReason('');
      setMemberTarget(null);
    } catch (failure) {
      setNotice(deletionFailure(failure, t));
    } finally {
      setBusy(false);
    }
  };
  const canSupport = session?.roles.some((role) => role === 'support' || role === 'super admin') ?? false;

  const startAttendance = async (purpose: 'kyc' | 'test') => {
    if (!session || !selected) return;
    if (!await confirmWrite(t('Iniciar atendimento?', 'Start attendance?'), `${selected.email} · ${purpose.toUpperCase()}`)) return;
    const attendance = await api.createOperatorAttendance(session.token, selected.id, purpose);
    go(`/atendimento/${attendance.id}`);
  };

  const sendSupport = async () => {
    if (!session || !selected || asking === null) {
      return;
    }
    setBusy(true);
    try {
      const sent = asking === 'confirmation'
        ? await api.adminResendConfirmation(session.token, selected.id)
        : await api.adminSendRecovery(session.token, selected.id);
      setNotice(sent.mailSent
        ? `${supportMailCopy(asking, t).sent} ${selected.email}.`
        : t('O envio de e-mail falhou. Tente de novo em instantes.', 'The e-mail send failed. Try again in a moment.'));
    } catch (failure) {
      setNotice(accountsFailure(failure, t));
    } finally {
      setBusy(false);
      setAsking(null);
    }
  };
  // A new search fires while the previous one may still be in flight; only the latest answer
  // may reach the table, so a stale page cannot overwrite the current query (003/FR-011).
  const requestSeq = useRef(0);

  const load = useCallback(async () => {
    if (!session) {
      return;
    }
    const seq = requestSeq.current + 1;
    requestSeq.current = seq;
    setReading(true);
    try {
      const found = await api.adminAccounts(session.token, applied);
      if (seq !== requestSeq.current) {
        return;
      }
      setResult(found);
      setSelected((current) => (
        current ? found.accounts.find((account) => account.id === current.id) ?? null : current
      ));
      setError(null);
    } catch (failure) {
      if (seq === requestSeq.current) {
        setError(accountsFailure(failure, t));
      }
    } finally {
      if (seq === requestSeq.current) {
        setReading(false);
      }
    }
  }, [session, applied, t]);

  useEffect(() => { void load(); }, [load]);

  // Searching the same text again refreshes the rows, so a change made elsewhere shows up.
  const search = () => {
    const next = typed.trim();
    if (next === applied) {
      void load();
    } else {
      setApplied(next);
    }
  };

  const deletionDescription = (() => {
    if (!selected) {
      return '';
    }
    if (memberTarget) {
      return t(
        `${selected.email} recebe um link para confirmar a exclusão de ${memberTarget.name}, válido por 7 dias. A exclusão só acontece depois, na tela Exclusões.`,
        `${selected.email} receives a link to confirm the deletion of ${memberTarget.name}, valid for 7 days. The deletion only happens afterwards, on the Deletions screen.`,
      );
    }
    return t(
      `${selected.email} recebe um link para confirmar, válido por 7 dias. A exclusão só acontece depois, na tela Exclusões.`,
      `${selected.email} receives a link to confirm, valid for 7 days. The deletion only happens afterwards, on the Deletions screen.`,
    );
  })();

  const columns: Column<AdminAccount>[] = [
    {
      key: 'email',
      header: t('Conta', 'Account'),
      sortValue: (account) => account.email,
      cell: (account) => (
        <span className="flex min-w-0 items-center gap-3">
          <Avatar name={account.email} className="size-7 text-[11px]" />
          <span className="min-w-0">
            <span className="block font-medium">{account.email}</span>
            <span className="block font-mono text-[11px] text-subtle">{`ID ${shortId(account.id)}`}</span>
          </span>
        </span>
      ),
    },
    {
      key: 'group',
      header: t('Grupo', 'Group'),
      sortValue: (account) => account.members,
      cell: (account) => (
        <span className="text-muted">
          <span className="font-mono text-xs">{shortId(account.groupId)}</span>
          {` · ${members(account.members, t)}`}
        </span>
      ),
    },
    {
      key: 'status',
      header: t('Status', 'Status'),
      sortValue: (account) => account.status,
      cell: (account) => {
        const [tone, label] = statusLabel(account.status, t);
        return <StatusBadge tone={tone}>{label}</StatusBadge>;
      },
    },
    {
      key: 'usage',
      header: t('Itens · protocolos', 'Items · protocols'),
      align: 'end',
      sortValue: (account) => account.items,
      cell: (account) => <span className="font-mono text-xs tabular-nums">{`${account.items} · ${account.protocols}`}</span>,
    },
    {
      key: 'created',
      header: t('Criada', 'Created'),
      sortValue: (account) => account.createdAt,
      cell: (account) => <span className="tabular-nums text-muted">{formatDay(account.createdAt, language)}</span>,
    },
    {
      key: 'access',
      header: t('Último acesso', 'Last access'),
      sortValue: (account) => account.lastAccess,
      cell: (account) => <span className="text-muted">{formatAccess(account.lastAccess, language, t)}</span>,
    },
  ];

  const rows = useMemo(
    () => (result?.accounts ?? []).filter((account) => status === '' || account.status === status),
    [result, status],
  );
  const shown = result === null ? t('Carregando contas', 'Loading accounts')
    : `${result.total} ${result.total === 1 ? t('conta', 'account') : t('contas', 'accounts')}${applied === '' ? '' : ` ${t('para', 'for')} “${applied}”`}`;
  const capped = result !== null && result.total > result.accounts.length;

  return (
    <div className="space-y-4">
      {writeDialog}
      <PageHeader title={t('Contas', 'Accounts')} description={shown} />
      {error ? <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{error}</p> : null}
      <FilterBar label={t('Busca de contas', 'Account search')} onApply={search}>
        <FilterField label={t('Nome, e-mail ou identificador', 'Name, e-mail or identifier')} grow>
          {(id) => (
            <span className="relative block">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-subtle" aria-hidden />
              <Input id={id} aria-label={t('Buscar contas', 'Search accounts')} type="search" placeholder={t('cliente@exemplo.com', 'customer@example.com')} className="h-9 pl-9" value={typed} onChange={(event) => setTyped(event.target.value)} />
            </span>
          )}
        </FilterField>
        <FilterField label={t('Status', 'Status')}>
          {(id) => (
            <Select id={id} className="h-9" value={status} onChange={(event) => setStatus(event.target.value as typeof status)}>
              <option value="">{t('Todos', 'All')}</option>
              <option value="active">{t('Ativa', 'Active')}</option>
              <option value="pending">{t('Verificação pendente', 'Pending verification')}</option>
            </Select>
          )}
        </FilterField>
        <Button type="submit" variant="secondary" size="sm" className="h-9">{t('Buscar', 'Search')}</Button>
      </FilterBar>
      {capped ? (
        <p className="text-xs text-muted" data-testid="accounts-capped">
          {t(`Mostrando as ${result.accounts.length} contas mais recentes de ${result.total}. Refine a busca para encontrar as demais.`, `Showing the ${result.accounts.length} most recent accounts of ${result.total}. Refine the search to find the rest.`)}
        </p>
      ) : null}
      {result === null && reading ? <DeskSkeleton label={t('Carregando contas', 'Loading accounts')} /> : null}
      {result !== null && reading ? <LoadBar label={t('Carregando contas', 'Loading accounts')} /> : null}
      {result === null ? null : <DataTable
        caption={t('Contas de clientes', 'Customer accounts')}
        columns={columns}
        rows={rows}
        rowKey={(account) => account.id}
        onRowSelect={setSelected}
        selectedKey={selected?.id ?? null}
        testId="accounts-table"
        empty={{
          icon: <Users />,
          title: t('Nenhuma conta', 'No accounts'),
          description: t('Nenhuma conta encontrada para esta busca.', 'No account found for this search.'),
        }}
      />}
      <DetailDrawer
        open={selected !== null}
        onClose={() => { setSelected(null); setNotice(null); }}
        title={selected?.email ?? ''}
        subtitle={selected ? <span className="font-mono">{`ID ${selected.id}`}</span> : undefined}
        testId="account-detail"
      >
        {selected ? (
          <div className="space-y-6">
            <div className="flex items-center gap-3">
              <Avatar name={selected.email} className="size-11 text-sm" />
              <StatusBadge tone={statusLabel(selected.status, t)[0]}>
                {statusLabel(selected.status, t)[1]}
              </StatusBadge>
            </div>
            <Facts
              items={[
                { label: t('E-mail', 'E-mail'), value: <span className="font-mono text-xs">{selected.email}</span> },
                { label: t('Grupo', 'Group'), value: <span><span className="font-mono text-xs">{shortId(selected.groupId)}</span>{` · ${members(selected.members, t)}`}</span> },
                { label: t('Fuso', 'Time zone'), value: selected.groupTimeZone ?? t('Sem fuso gravado', 'No stored time zone') },
                { label: t('Cadastrada em', 'Signed up'), value: formatDay(selected.createdAt, language) },
                { label: t('Último acesso', 'Last access'), value: formatAccess(selected.lastAccess, language, t) },
                { label: t('Itens', 'Items'), value: <span className="font-mono">{selected.items}</span> },
                { label: t('Protocolos', 'Protocols'), value: <span className="font-mono">{selected.protocols}</span> },
              ]}
            />
            {canSupport ? (
              <section className="space-y-3 rounded-lg border border-border bg-card p-4" aria-labelledby="support-mail-title">
                <h3 id="support-mail-title" className="text-sm font-medium">{t('Atendimento', 'Support')}</h3>
                <p className="text-xs text-muted">
                  {t('O cliente recebe o link por e-mail. O suporte nunca vê nem define a senha.', 'The customer receives the link by e-mail. Support never sees or sets the password.')}
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    className="whitespace-nowrap"
                    onClick={() => { void startAttendance('kyc'); }}
                  >
                    {t('Iniciar KYC', 'Start KYC')}
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    className="whitespace-nowrap"
                    onClick={() => { void startAttendance('test'); }}
                  >
                    {t('Iniciar teste', 'Start test')}
                  </Button>
                  {selected.status === 'pending' ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      aria-label={t(
                        `Reenviar confirmação para ${selected.email}`,
                        `Resend confirmation for ${selected.email}`,
                      )}
                      onClick={() => { setNotice(null); setAsking('confirmation'); }}
                    >
                      <MailCheck className="size-4" aria-hidden />
                      {supportMailCopy('confirmation', t).action}
                    </Button>
                  ) : (
                    <Button
                      variant="secondary"
                      size="sm"
                      aria-label={t(
                        `Enviar recuperação de senha para ${selected.email}`,
                        `Send password recovery for ${selected.email}`,
                      )}
                      onClick={() => { setNotice(null); setAsking('recovery'); }}
                    >
                      <KeyRound className="size-4" aria-hidden />
                      {supportMailCopy('recovery', t).action}
                    </Button>
                  )}
                </div>
                {groupMembers !== null && groupMembers.length > 0 ? (
                  <div className="space-y-2 border-t border-border pt-3" data-testid="group-members">
                    <p className="text-xs font-medium text-muted">{t('Membros do grupo', 'Group members')}</p>
                    <ul className="space-y-1.5">
                      {groupMembers.map((member) => (
                        <li key={member.memberId} className="flex items-center justify-between gap-2">
                          <span className="text-sm">{member.name}</span>
                          {member.accountId === null ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="shrink-0 text-danger"
                              aria-label={t(
                                `Pedir exclusão de ${member.name}`,
                                `Request deletion of ${member.name}`,
                              )}
                              onClick={() => {
                                setNotice(null);
                                setMemberTarget(member);
                                setDeleting(true);
                              }}
                            >
                              <Trash2 className="size-4" aria-hidden />
                              {t('Pedir exclusão', 'Request deletion')}
                            </Button>
                          ) : (
                            <span className="shrink-0 text-xs text-muted">{t('tem conta própria', 'has an own account')}</span>
                          )}
                        </li>
                      ))}
                    </ul>
                    <p className="text-xs text-muted">{t('Quem tem conta própria fecha a conta; a exclusão de membro é só para quem não tem.', 'A person with an own account closes the account; member deletion is only for those without one.')}</p>
                  </div>
                ) : null}
                <div className="border-t border-border pt-3">
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-danger"
                    aria-label={t(
                      `Pedir exclusão da conta ${selected.email}`,
                      `Request account deletion of ${selected.email}`,
                    )}
                    onClick={() => { setNotice(null); setMemberTarget(null); setDeleting(true); }}
                  >
                    <Trash2 className="size-4" aria-hidden />
                    {t('Pedir exclusão da conta', 'Request account deletion')}
                  </Button>
                </div>
                {notice ? <p role="status" className="text-sm" data-testid="account-support-notice">{notice}</p> : null}
              </section>
            ) : null}
            {canSupport && session ? (
              <HealthRevealPanel
                token={session.token}
                accountId={selected.id}
                superAdmin={session.roles.includes('super admin')}
              />
            ) : null}
          </div>
        ) : null}
      </DetailDrawer>
      <ConfirmDialog
        open={deleting}
        title={memberTarget ? t(`Pedir a exclusão de ${memberTarget.name}?`, `Request the deletion of ${memberTarget.name}?`) : t('Pedir a exclusão desta conta?', 'Request the deletion of this account?')}
        description={deletionDescription}
        confirmLabel={t('Registrar pedido', 'Record request')}
        destructive
        busy={busy || deletionReason.trim().length < deletionMin}
        onConfirm={() => { void requestDeletion(); }}
        onCancel={() => { setDeleting(false); setDeletionReason(''); setMemberTarget(null); }}
      >
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          {t('Motivo do pedido', 'Reason for the request')}
          <textarea
            className="min-h-24 rounded-md border border-border bg-background p-2 text-sm font-normal focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            maxLength={500}
            value={deletionReason}
            onChange={(event) => setDeletionReason(event.target.value)}
          />
          <span className="text-xs font-normal text-muted">{t(`${deletionReason.trim().length}/500 · mínimo de ${deletionMin} caracteres`, `${deletionReason.trim().length}/500 · minimum of ${deletionMin} characters`)}</span>
        </label>
      </ConfirmDialog>
      <ConfirmDialog
        open={asking !== null}
        title={asking ? supportMailCopy(asking, t).title : ''}
        description={asking && selected ? `${supportMailCopy(asking, t).body} ${t('Destino', 'Destination')}: ${selected.email}.` : ''}
        confirmLabel={asking ? supportMailCopy(asking, t).action : ''}
        busy={busy}
        onConfirm={() => { void sendSupport(); }}
        onCancel={() => setAsking(null)}
      />
    </div>
  );
}

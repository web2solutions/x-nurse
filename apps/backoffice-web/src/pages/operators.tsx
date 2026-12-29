import {
  type FormEvent, useCallback, useEffect, useState,
} from 'react';
import {
  MailPlus, Send, ShieldCheck, UserCheck, UserCog, UserX,
} from 'lucide-react';
import {
  Avatar, Button, ConfirmDialog, DataTable, DetailDrawer, Facts, Field, Input, PageHeader,
  StatusBadge, TypeToConfirmDialog, type Column,
} from '@x-nurse/ui';
import {
  ApiFailure, type AdminOperator, type OperatorRoleName,
} from '@x-nurse/contracts';
import { api } from '../api';
import { useConfirmWrite } from '../confirm-write';
import { roleLabels, roleLabelsEn } from '../areas';
import { useLanguage, type OfficeLanguage } from '../language';
import { useOfficeSession } from '../session';
import { DeskSkeleton } from '../load-state';

type Translate = (pt: string, en: string) => string;

const roleOrder: readonly OperatorRoleName[] = [
  'super admin', 'catalog editor', 'support', 'affiliate finance',
];

function statusLabel(
  state: AdminOperator['status'],
  t: Translate,
): [tone: 'success' | 'warning' | 'neutral', label: string] {
  if (state === 'active') {
    return ['success', t('Ativo', 'Active')];
  }
  return state === 'invited'
    ? ['warning', t('Convite pendente', 'Invite pending')]
    : ['neutral', t('Desativado', 'Disabled')];
}

/** The message for a refused operator call, in the interface language. */
export function operatorsFailure(failure: unknown, t: Translate): string {
  const code = failure instanceof ApiFailure ? failure.code : 'unexpected';
  const fields = failure instanceof ApiFailure ? failure.fields : [];
  if (code === 'validation_failed' && fields.includes('self')) {
    return t('Você não pode desativar a própria conta. Outro super admin pode fazer isso.', 'You cannot deactivate your own account. Another super admin can do it.');
  }
  const messages: Record<string, string> = {
    role_denied: t('Seu papel não permite administrar operadores.', 'Your role does not allow managing operators.'),
    session_ended: t('Sua sessão terminou. Entre de novo.', 'Your session ended. Sign in again.'),
    validation_failed: t('Revise o e-mail e escolha ao menos um papel.', 'Check the e-mail and choose at least one role.'),
    email_taken: t('Já existe um operador com este e-mail.', 'An operator with this e-mail already exists.'),
    last_super_admin: t('Este é o último super admin ativo. Dê o papel a outro operador antes.', 'This is the last active super admin. Give the role to another operator first.'),
    not_invited: t('Este operador já definiu a senha; não há convite para reenviar.', 'This operator already set a password; there is no invite to resend.'),
    invites_unavailable: t('Convites indisponíveis: o endereço do backoffice não está configurado na API.', 'Invites unavailable: the backoffice address is not configured in the API.'),
    not_found: t('Operador não encontrado. Atualize a lista.', 'Operator not found. Refresh the list.'),
  };
  return messages[code] ?? t('Não foi possível concluir. Tente de novo.', 'It did not work. Try again.');
}

function rolesText(roles: readonly string[], language: OfficeLanguage): string {
  const labels = language === 'en' ? roleLabelsEn : roleLabels;
  return roles.map((role) => labels[role] ?? role).join(', ');
}

function formatDay(value: string, language: OfficeLanguage): string {
  return new Date(value).toLocaleDateString(language === 'en' ? 'en-US' : 'pt-BR');
}

function RolePicker({
  value, onChange, legend, language,
}: {
  value: readonly OperatorRoleName[];
  onChange: (roles: OperatorRoleName[]) => void;
  legend: string;
  language: OfficeLanguage;
}) {
  const labels = language === 'en' ? roleLabelsEn : roleLabels;
  return (
    <fieldset className="space-y-2">
      <legend className="mb-1 text-sm font-medium">{legend}</legend>
      {roleOrder.map((role) => (
        <label key={role} className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={value.includes(role)}
            onChange={(event) => onChange(event.target.checked
              ? roleOrder.filter((known) => known === role || value.includes(known))
              : value.filter((known) => known !== role))}
          />
          {labels[role]}
        </label>
      ))}
    </fieldset>
  );
}

type Pending =
  | { kind: 'roles'; roles: OperatorRoleName[] }
  | { kind: 'disable' }
  | { kind: 'enable' };

/**
 * Operators for the super admin (003/FR-004, AC-004.1): invite by e-mail, grant and remove
 * roles, deactivate and reactivate. Every change asks for confirmation; deactivation asks for
 * the operator's e-mail (003/FR-022). The API refuses to remove the last active super admin.
 */
export function OperatorsPage() {
  const { session } = useOfficeSession();
  const { language, t } = useLanguage();
  const { confirmWrite, writeDialog } = useConfirmWrite();
  const [operators, setOperators] = useState<AdminOperator[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [selected, setSelected] = useState<AdminOperator | null>(null);
  const [roles, setRoles] = useState<OperatorRoleName[]>([]);
  const [pending, setPending] = useState<Pending | null>(null);
  const [inviting, setInviting] = useState(false);
  const [inviteRoles, setInviteRoles] = useState<OperatorRoleName[]>(['support']);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!session) {
      return;
    }
    try {
      const found = await api.adminOperators(session.token);
      setOperators(found);
      setSelected((current) => found.find((row) => row.id === current?.id) ?? null);
      setError(null);
    } catch (failure) {
      setError(operatorsFailure(failure, t));
    }
  }, [session, t]);
  useEffect(() => { void load(); }, [load]);

  const select = (operator: AdminOperator | null) => {
    setSelected(operator);
    setRoles(operator ? [...operator.roles] : []);
    setNotice(null);
  };

  const run = async (work: () => Promise<AdminOperator>, done: string) => {
    setBusy(true);
    try {
      const changed = await work();
      setNotice(done);
      setError(null);
      setSelected(changed);
      setRoles([...changed.roles]);
      await load();
    } catch (failure) {
      setError(operatorsFailure(failure, t));
    } finally {
      setBusy(false);
      setPending(null);
    }
  };

  const invite = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!session) {
      return;
    }
    const email = String(new FormData(event.currentTarget).get('email') ?? '');
    if (!await confirmWrite(t('Enviar convite?', 'Send invitation?'), email)) return;
    setBusy(true);
    try {
      const result = await api.adminInviteOperator(session.token, { email, roles: inviteRoles });
      setNotice(result.mailSent
        ? t(`Convite enviado para ${result.operator.email}.`, `Invite sent to ${result.operator.email}.`)
        : t(`Convite criado para ${result.operator.email}, mas o e-mail falhou. Reenvie o convite.`, `Invite created for ${result.operator.email}, but the e-mail failed. Resend the invite.`));
      setError(null);
      setInviting(false);
      setInviteRoles(['support']);
      await load();
    } catch (failure) {
      setError(operatorsFailure(failure, t));
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    if (!session || !selected) {
      return;
    }
    if (!await confirmWrite(t('Reenviar convite?', 'Resend invitation?'), selected.email)) return;
    setBusy(true);
    try {
      const result = await api.adminResendOperatorInvite(session.token, selected.id);
      setNotice(result.mailSent
        ? t('Novo convite enviado; o link anterior deixou de valer.', 'New invite sent; the previous link no longer works.')
        : t('O e-mail do convite falhou. Tente de novo.', 'The invite e-mail failed. Try again.'));
      setError(null);
      await load();
    } catch (failure) {
      setError(operatorsFailure(failure, t));
    } finally {
      setBusy(false);
    }
  };

  const confirm = () => {
    if (!session || !selected || !pending) {
      return;
    }
    const { token } = session;
    if (pending.kind === 'roles') {
      void run(
        () => api.adminSetOperatorRoles(token, selected.id, pending.roles),
        t('Papéis salvos.', 'Roles saved.'),
      );
    } else {
      const active = pending.kind === 'enable';
      void run(
        () => api.adminSetOperatorActive(token, selected.id, active),
        active
          ? t('Operador reativado.', 'Operator reactivated.')
          : t('Operador desativado; as sessões dele terminaram.', 'Operator deactivated; their sessions ended.'),
      );
    }
  };

  const self = selected !== null && selected.email === session?.email;
  const rolesChanged = selected !== null && (roles.length !== selected.roles.length
    || roles.some((role) => !selected.roles.includes(role)));
  const count = operators === null ? t('Carregando operadores', 'Loading operators')
    : `${operators.length} ${operators.length === 1 ? t('operador', 'operator') : t('operadores', 'operators')}`;

  const columns: Column<AdminOperator>[] = [
    {
      key: 'email',
      header: t('Operador', 'Operator'),
      sortValue: (operator) => operator.email,
      cell: (operator) => (
        <span className="flex min-w-0 items-center gap-3">
          <Avatar name={operator.email} className="size-7 text-[11px]" />
          <span className="font-medium">{operator.email}</span>
        </span>
      ),
    },
    {
      key: 'roles',
      header: t('Papéis', 'Roles'),
      sortValue: (operator) => rolesText(operator.roles, language),
      cell: (operator) => <span className="text-muted">{rolesText(operator.roles, language)}</span>,
    },
    {
      key: 'status',
      header: t('Situação', 'Status'),
      sortValue: (operator) => statusLabel(operator.status, t)[1],
      cell: (operator) => (
        <StatusBadge tone={statusLabel(operator.status, t)[0]}>
          {statusLabel(operator.status, t)[1]}
        </StatusBadge>
      ),
    },
    {
      key: 'secondFactor',
      header: t('Segundo fator', 'Second factor'),
      sortValue: (operator) => (operator.secondFactor ? 1 : 0),
      cell: (operator) => (operator.secondFactor
        ? <span className="inline-flex items-center gap-1 text-success"><ShieldCheck className="size-4" aria-hidden />{t('Ativo', 'Active')}</span>
        : <span className="text-muted">{t('Não ativado', 'Not enabled')}</span>),
    },
    {
      key: 'createdAt',
      header: t('Criado', 'Created'),
      sortValue: (operator) => operator.createdAt,
      cell: (operator) => <span className="text-muted">{formatDay(operator.createdAt, language)}</span>,
    },
  ];

  return (
    <div className="space-y-4">
      {writeDialog}
      <PageHeader
        title={t('Operadores', 'Operators')}
        description={count}
        actions={(
          <Button type="button" onClick={() => { setInviting(true); setNotice(null); }}>
            <MailPlus /> {t('Convidar operador', 'Invite operator')}
          </Button>
        )}
      />
      {error ? <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{error}</p> : null}
      {notice ? <p role="status" data-testid="operators-notice" className="rounded-lg border border-success/30 bg-success/10 p-3 text-sm">{notice}</p> : null}
      {operators === null && !error ? <DeskSkeleton label={t('Carregando operadores', 'Loading operators')} /> : null}
      {operators === null ? null : <DataTable
        caption={t('Operadores do backoffice', 'Backoffice operators')}
        columns={columns}
        rows={operators}
        rowKey={(operator) => operator.id}
        onRowSelect={select}
        selectedKey={selected?.id ?? null}
        testId="operators-table"
        rowTestId={(operator) => `operator-row-${operator.email}`}
        empty={{
          icon: <UserCog />,
          title: t('Nenhum operador', 'No operators'),
        }}
      />}

      <DetailDrawer
        open={inviting}
        onClose={() => setInviting(false)}
        title={t('Convidar operador', 'Invite operator')}
        subtitle={t('O convite chega por e-mail e vale 7 dias.', 'The invite arrives by e-mail and is valid for 7 days.')}
        testId="invite-drawer"
      >
        <form onSubmit={invite} className="space-y-5">
          <Field label={t('E-mail do operador', 'Operator e-mail')}>
            {(id) => <Input id={id} name="email" type="email" required maxLength={254} autoComplete="off" />}
          </Field>
          <RolePicker legend={t('Papéis', 'Roles')} value={inviteRoles} onChange={setInviteRoles} language={language} />
          <Button type="submit" disabled={busy || inviteRoles.length === 0}>
            <Send /> {t('Enviar convite', 'Send invite')}
          </Button>
        </form>
      </DetailDrawer>

      <DetailDrawer
        open={selected !== null && !inviting}
        onClose={() => select(null)}
        title={selected?.email ?? ''}
        subtitle={selected ? rolesText(selected.roles, language) : undefined}
        testId="operator-detail"
      >
        {selected ? (
          <div className="space-y-6">
            <Facts
              items={[
                { label: t('Situação', 'Status'), value: <StatusBadge tone={statusLabel(selected.status, t)[0]} testId="operator-status">{statusLabel(selected.status, t)[1]}</StatusBadge> },
                { label: t('Segundo fator', 'Second factor'), value: selected.secondFactor ? t('Ativo', 'Active') : t('Não ativado', 'Not enabled') },
                { label: t('Criado em', 'Created'), value: formatDay(selected.createdAt, language) },
                ...(selected.inviteExpiresAt ? [{ label: t('Convite vale até', 'Invite valid until'), value: new Date(selected.inviteExpiresAt).toLocaleString(language === 'en' ? 'en-US' : 'pt-BR') }] : []),
              ]}
            />
            <section className="space-y-3 rounded-lg border border-border p-4">
              <RolePicker legend={t('Papéis do operador', 'Operator roles')} value={roles} onChange={setRoles} language={language} />
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={busy || !rolesChanged || roles.length === 0}
                aria-label={t(`Salvar papéis de ${selected.email}`, `Save roles of ${selected.email}`)}
                onClick={() => setPending({ kind: 'roles', roles })}
              >
                {t('Salvar papéis', 'Save roles')}
              </Button>
            </section>
            <section className="flex flex-wrap gap-2">
              {selected.status === 'invited' ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  aria-label={t(`Reenviar convite para ${selected.email}`, `Resend invite to ${selected.email}`)}
                  onClick={() => { void resend(); }}
                >
                  <Send /> {t('Reenviar convite', 'Resend invite')}
                </Button>
              ) : null}
              {selected.status === 'disabled' ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  aria-label={t(`Reativar ${selected.email}`, `Reactivate ${selected.email}`)}
                  onClick={() => setPending({ kind: 'enable' })}
                >
                  <UserCheck /> {t('Reativar', 'Reactivate')}
                </Button>
              ) : null}
              {selected.status !== 'disabled' && !self ? (
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  disabled={busy}
                  aria-label={t(`Desativar ${selected.email}`, `Deactivate ${selected.email}`)}
                  onClick={() => setPending({ kind: 'disable' })}
                >
                  <UserX /> {t('Desativar', 'Deactivate')}
                </Button>
              ) : null}
              {self ? <p className="text-xs text-muted">{t('Esta é a sua conta: outro super admin pode desativá-la.', 'This is your account: another super admin can deactivate it.')}</p> : null}
            </section>
          </div>
        ) : null}
      </DetailDrawer>

      <ConfirmDialog
        open={pending?.kind === 'roles' || pending?.kind === 'enable'}
        title={pending?.kind === 'enable' ? t('Reativar este operador?', 'Reactivate this operator?') : t('Salvar os papéis?', 'Save the roles?')}
        description={pending?.kind === 'roles'
          ? t(`${selected?.email ?? ''} passa a ter: ${rolesText(pending.roles, language)}.`, `${selected?.email ?? ''} will have: ${rolesText(pending.roles, language)}.`)
          : t(`${selected?.email ?? ''} volta a entrar no backoffice com os papéis atuais.`, `${selected?.email ?? ''} can sign in to the backoffice again with the current roles.`)}
        confirmLabel={pending?.kind === 'enable' ? t('Reativar', 'Reactivate') : t('Salvar papéis', 'Save roles')}
        onConfirm={confirm}
        onCancel={() => setPending(null)}
        busy={busy}
      />
      <TypeToConfirmDialog
        open={pending?.kind === 'disable'}
        title={t('Desativar este operador?', 'Deactivate this operator?')}
        description={t('As sessões abertas terminam na hora e a entrada fica bloqueada até alguém reativar.', 'Open sessions end immediately and sign-in stays blocked until someone reactivates.')}
        target={selected?.email ?? ''}
        confirmLabel={t('Desativar', 'Deactivate')}
        onConfirm={confirm}
        onCancel={() => setPending(null)}
        busy={busy}
      />
    </div>
  );
}

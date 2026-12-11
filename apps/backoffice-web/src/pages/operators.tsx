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
import { roleLabels } from '../areas';
import { useOfficeSession } from '../session';

const roleOrder: readonly OperatorRoleName[] = [
  'super admin', 'catalog editor', 'support', 'affiliate finance',
];

const statusLabel: Record<AdminOperator['status'], [tone: 'success' | 'warning' | 'neutral', label: string]> = {
  active: ['success', 'Ativo'],
  invited: ['warning', 'Convite pendente'],
  disabled: ['neutral', 'Desativado'],
};

/** The Portuguese message for a refused operator call. */
export function operatorsFailure(failure: unknown): string {
  const code = failure instanceof ApiFailure ? failure.code : 'unexpected';
  const fields = failure instanceof ApiFailure ? failure.fields : [];
  if (code === 'validation_failed' && fields.includes('self')) {
    return 'Você não pode desativar a própria conta. Outro super admin pode fazer isso.';
  }
  const messages: Record<string, string> = {
    role_denied: 'Seu papel não permite administrar operadores.',
    session_ended: 'Sua sessão terminou. Entre de novo.',
    validation_failed: 'Revise o e-mail e escolha ao menos um papel.',
    email_taken: 'Já existe um operador com este e-mail.',
    last_super_admin: 'Este é o último super admin ativo. Dê o papel a outro operador antes.',
    not_invited: 'Este operador já definiu a senha; não há convite para reenviar.',
    invites_unavailable: 'Convites indisponíveis: o endereço do backoffice não está configurado na API.',
    not_found: 'Operador não encontrado. Atualize a lista.',
  };
  return messages[code] ?? 'Não foi possível concluir. Tente de novo.';
}

function rolesText(roles: readonly string[]): string {
  return roles.map((role) => roleLabels[role] ?? role).join(', ');
}

function formatDay(value: string): string {
  return new Date(value).toLocaleDateString('pt-BR');
}

const columns: Column<AdminOperator>[] = [
  {
    key: 'email',
    header: 'Operador',
    sortValue: (operator) => operator.email,
    cell: (operator) => (
      <span className="flex min-w-0 items-center gap-3">
        <Avatar name={operator.email} className="size-7 text-[11px]" />
        <span className="truncate font-medium">{operator.email}</span>
      </span>
    ),
  },
  {
    key: 'roles',
    header: 'Papéis',
    sortValue: (operator) => rolesText(operator.roles),
    cell: (operator) => <span className="text-muted">{rolesText(operator.roles)}</span>,
  },
  {
    key: 'status',
    header: 'Situação',
    sortValue: (operator) => statusLabel[operator.status][1],
    cell: (operator) => (
      <StatusBadge tone={statusLabel[operator.status][0]}>
        {statusLabel[operator.status][1]}
      </StatusBadge>
    ),
  },
  {
    key: 'secondFactor',
    header: 'Segundo fator',
    hideBelow: 'md',
    sortValue: (operator) => (operator.secondFactor ? 1 : 0),
    cell: (operator) => (operator.secondFactor
      ? <span className="inline-flex items-center gap-1 text-success"><ShieldCheck className="size-4" aria-hidden />Ativo</span>
      : <span className="text-muted">Não ativado</span>),
  },
  {
    key: 'createdAt',
    header: 'Criado',
    hideBelow: 'lg',
    sortValue: (operator) => operator.createdAt,
    cell: (operator) => <span className="text-muted">{formatDay(operator.createdAt)}</span>,
  },
];

function RolePicker({ value, onChange, legend }: {
  value: readonly OperatorRoleName[];
  onChange: (roles: OperatorRoleName[]) => void;
  legend: string;
}) {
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
          {roleLabels[role]}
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
      setError(operatorsFailure(failure));
    }
  }, [session]);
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
      setError(operatorsFailure(failure));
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
    setBusy(true);
    try {
      const result = await api.adminInviteOperator(session.token, { email, roles: inviteRoles });
      setNotice(result.mailSent
        ? `Convite enviado para ${result.operator.email}.`
        : `Convite criado para ${result.operator.email}, mas o e-mail falhou. Reenvie o convite.`);
      setError(null);
      setInviting(false);
      setInviteRoles(['support']);
      await load();
    } catch (failure) {
      setError(operatorsFailure(failure));
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    if (!session || !selected) {
      return;
    }
    setBusy(true);
    try {
      const result = await api.adminResendOperatorInvite(session.token, selected.id);
      setNotice(result.mailSent ? 'Novo convite enviado; o link anterior deixou de valer.' : 'O e-mail do convite falhou. Tente de novo.');
      setError(null);
      await load();
    } catch (failure) {
      setError(operatorsFailure(failure));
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
      void run(() => api.adminSetOperatorRoles(token, selected.id, pending.roles), 'Papéis salvos.');
    } else {
      const active = pending.kind === 'enable';
      void run(
        () => api.adminSetOperatorActive(token, selected.id, active),
        active ? 'Operador reativado.' : 'Operador desativado; as sessões dele terminaram.',
      );
    }
  };

  const self = selected !== null && selected.email === session?.email;
  const rolesChanged = selected !== null && (roles.length !== selected.roles.length
    || roles.some((role) => !selected.roles.includes(role)));
  const count = operators === null ? 'Carregando…'
    : `${operators.length} ${operators.length === 1 ? 'operador' : 'operadores'}`;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Operadores"
        description={count}
        actions={(
          <Button type="button" onClick={() => { setInviting(true); setNotice(null); }}>
            <MailPlus /> Convidar operador
          </Button>
        )}
      />
      {error ? <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{error}</p> : null}
      {notice ? <p role="status" data-testid="operators-notice" className="rounded-lg border border-success/30 bg-success/10 p-3 text-sm">{notice}</p> : null}
      <DataTable
        caption="Operadores do backoffice"
        columns={columns}
        rows={operators ?? []}
        rowKey={(operator) => operator.id}
        onRowSelect={select}
        selectedKey={selected?.id ?? null}
        testId="operators-table"
        rowTestId={(operator) => `operator-row-${operator.email}`}
        empty={{
          icon: <UserCog />,
          title: operators === null ? 'Carregando…' : 'Nenhum operador',
        }}
      />

      <DetailDrawer
        open={inviting}
        onClose={() => setInviting(false)}
        title="Convidar operador"
        subtitle="O convite chega por e-mail e vale 7 dias."
        testId="invite-drawer"
      >
        <form onSubmit={invite} className="space-y-5">
          <Field label="E-mail do operador">
            {(id) => <Input id={id} name="email" type="email" required maxLength={254} autoComplete="off" />}
          </Field>
          <RolePicker legend="Papéis" value={inviteRoles} onChange={setInviteRoles} />
          <Button type="submit" disabled={busy || inviteRoles.length === 0}>
            <Send /> Enviar convite
          </Button>
        </form>
      </DetailDrawer>

      <DetailDrawer
        open={selected !== null && !inviting}
        onClose={() => select(null)}
        title={selected?.email ?? ''}
        subtitle={selected ? rolesText(selected.roles) : undefined}
        testId="operator-detail"
      >
        {selected ? (
          <div className="space-y-6">
            <Facts
              items={[
                { label: 'Situação', value: <StatusBadge tone={statusLabel[selected.status][0]} testId="operator-status">{statusLabel[selected.status][1]}</StatusBadge> },
                { label: 'Segundo fator', value: selected.secondFactor ? 'Ativo' : 'Não ativado' },
                { label: 'Criado em', value: formatDay(selected.createdAt) },
                ...(selected.inviteExpiresAt ? [{ label: 'Convite vale até', value: new Date(selected.inviteExpiresAt).toLocaleString('pt-BR') }] : []),
              ]}
            />
            <section className="space-y-3 rounded-lg border border-border p-4">
              <RolePicker legend="Papéis do operador" value={roles} onChange={setRoles} />
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={busy || !rolesChanged || roles.length === 0}
                onClick={() => setPending({ kind: 'roles', roles })}
              >
                Salvar papéis
              </Button>
            </section>
            <section className="flex flex-wrap gap-2">
              {selected.status === 'invited' ? (
                <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => { void resend(); }}>
                  <Send /> Reenviar convite
                </Button>
              ) : null}
              {selected.status === 'disabled' ? (
                <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => setPending({ kind: 'enable' })}>
                  <UserCheck /> Reativar
                </Button>
              ) : null}
              {selected.status !== 'disabled' && !self ? (
                <Button type="button" variant="destructive" size="sm" disabled={busy} onClick={() => setPending({ kind: 'disable' })}>
                  <UserX /> Desativar
                </Button>
              ) : null}
              {self ? <p className="text-xs text-muted">Esta é a sua conta: outro super admin pode desativá-la.</p> : null}
            </section>
          </div>
        ) : null}
      </DetailDrawer>

      <ConfirmDialog
        open={pending?.kind === 'roles' || pending?.kind === 'enable'}
        title={pending?.kind === 'enable' ? 'Reativar este operador?' : 'Salvar os papéis?'}
        description={pending?.kind === 'roles'
          ? `${selected?.email ?? ''} passa a ter: ${rolesText(pending.roles)}.`
          : `${selected?.email ?? ''} volta a entrar no backoffice com os papéis atuais.`}
        confirmLabel={pending?.kind === 'enable' ? 'Reativar' : 'Salvar papéis'}
        onConfirm={confirm}
        onCancel={() => setPending(null)}
        busy={busy}
      />
      <TypeToConfirmDialog
        open={pending?.kind === 'disable'}
        title="Desativar este operador?"
        description="As sessões abertas terminam na hora e a entrada fica bloqueada até alguém reativar."
        target={selected?.email ?? ''}
        confirmLabel="Desativar"
        onConfirm={confirm}
        onCancel={() => setPending(null)}
        busy={busy}
      />
    </div>
  );
}

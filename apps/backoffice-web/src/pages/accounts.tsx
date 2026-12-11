import {
  useCallback, useEffect, useMemo, useRef, useState,
} from 'react';
import {
  KeyRound, MailCheck, Search, ShieldAlert, Users,
} from 'lucide-react';
import {
  Avatar, Button, ConfirmDialog, DataTable, DetailDrawer, Facts, FilterBar, FilterField, Input,
  PageHeader, Select, StatusBadge, type Column,
} from '@x-nurse/ui';
import { ApiFailure, type AdminAccount, type AdminAccountSearch } from '@x-nurse/contracts';
import { api } from '../api';
import { useOfficeSession } from '../session';

const statusLabel: Record<AdminAccount['status'], [tone: 'success' | 'warning', label: string]> = {
  active: ['success', 'Ativa'],
  pending: ['warning', 'Verificação pendente'],
};

/** The Portuguese message for a refused accounts call. */
export function accountsFailure(failure: unknown): string {
  const code = failure instanceof ApiFailure ? failure.code : 'unexpected';
  const messages: Record<string, string> = {
    role_denied: 'Seu papel não permite consultar contas.',
    session_ended: 'Sua sessão terminou. Entre de novo.',
    validation_failed: 'Revise a busca destacada.',
    already_confirmed: 'Esta conta já confirmou o e-mail.',
    no_password: 'Esta conta não entra com senha; não há o que recuperar.',
    not_found: 'A conta não existe mais.',
  };
  return messages[code] ?? 'Não foi possível concluir. Tente de novo.';
}

type SupportMail = 'confirmation' | 'recovery';

type SupportCopy = { title: string; body: string; action: string; sent: string };

const supportCopy: Record<SupportMail, SupportCopy> = {
  confirmation: {
    title: 'Reenviar a confirmação?',
    body: 'A conta recebe um novo link de confirmação, válido por 24 horas.',
    action: 'Reenviar confirmação',
    sent: 'Link de confirmação enviado para',
  },
  recovery: {
    title: 'Enviar o link de recuperação?',
    body: 'A conta recebe um link para definir uma nova senha, válido por 1 hora. '
      + 'Você não vê nem define a senha.',
    action: 'Enviar recuperação de senha',
    sent: 'Link de recuperação enviado para',
  },
};

function shortId(id: string): string {
  return id.slice(0, 8);
}

function formatDay(value: string): string {
  return new Date(`${value.slice(0, 10)}T00:00:00`).toLocaleDateString('pt-BR');
}

function formatAccess(value: string | null): string {
  return value === null ? 'Nunca' : new Date(value).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

function members(count: number): string {
  return `${count} ${count === 1 ? 'membro' : 'membros'}`;
}

const columns: Column<AdminAccount>[] = [
  {
    key: 'email',
    header: 'Conta',
    sortValue: (account) => account.email,
    cell: (account) => (
      <span className="flex min-w-0 items-center gap-3">
        <Avatar name={account.email} className="size-7 text-[11px]" />
        <span className="min-w-0">
          <span className="block truncate font-medium">{account.email}</span>
          <span className="block font-mono text-[11px] text-subtle">{`ID ${shortId(account.id)}`}</span>
        </span>
      </span>
    ),
  },
  {
    key: 'group',
    header: 'Grupo',
    hideBelow: 'md',
    sortValue: (account) => account.members,
    cell: (account) => (
      <span className="text-muted">
        <span className="font-mono text-xs">{shortId(account.groupId)}</span>
        {` · ${members(account.members)}`}
      </span>
    ),
  },
  {
    key: 'status',
    header: 'Status',
    sortValue: (account) => account.status,
    cell: (account) => {
      const [tone, label] = statusLabel[account.status];
      return <StatusBadge tone={tone}>{label}</StatusBadge>;
    },
  },
  {
    key: 'usage',
    header: 'Itens · protocolos',
    hideBelow: 'xl',
    align: 'end',
    sortValue: (account) => account.items,
    cell: (account) => <span className="font-mono text-xs tabular-nums">{`${account.items} · ${account.protocols}`}</span>,
  },
  {
    key: 'created',
    header: 'Criada',
    hideBelow: 'lg',
    sortValue: (account) => account.createdAt,
    cell: (account) => <span className="tabular-nums text-muted">{formatDay(account.createdAt)}</span>,
  },
  {
    key: 'access',
    header: 'Último acesso',
    hideBelow: 'lg',
    sortValue: (account) => account.lastAccess,
    cell: (account) => <span className="text-muted">{formatAccess(account.lastAccess)}</span>,
  },
];

/**
 * Customer accounts for support (003/FR-011): search by e-mail or id, filter by status, and a
 * side drawer with the account's group and usage. Health values never reach this screen.
 */
export function AccountsPage() {
  const { session } = useOfficeSession();
  const [typed, setTyped] = useState('');
  const [applied, setApplied] = useState('');
  const [status, setStatus] = useState<'' | AdminAccount['status']>('');
  const [result, setResult] = useState<AdminAccountSearch | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<AdminAccount | null>(null);
  const [asking, setAsking] = useState<SupportMail | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const canSupport = session?.roles.some((role) => role === 'support' || role === 'super admin') ?? false;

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
        ? `${supportCopy[asking].sent} ${selected.email}.`
        : 'O envio de e-mail falhou. Tente de novo em instantes.');
    } catch (failure) {
      setNotice(accountsFailure(failure));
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
        setError(accountsFailure(failure));
      }
    }
  }, [session, applied]);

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

  const rows = useMemo(
    () => (result?.accounts ?? []).filter((account) => status === '' || account.status === status),
    [result, status],
  );
  const shown = result === null ? 'Carregando…'
    : `${result.total} ${result.total === 1 ? 'conta' : 'contas'}${applied === '' ? '' : ` para “${applied}”`}`;
  const capped = result !== null && result.total > result.accounts.length;

  return (
    <div className="space-y-4">
      <PageHeader title="Contas" description={shown} />
      {error ? <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{error}</p> : null}
      <FilterBar label="Busca de contas" onApply={search}>
        <FilterField label="E-mail ou identificador" grow>
          {(id) => (
            <span className="relative block">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-subtle" aria-hidden />
              <Input id={id} aria-label="Buscar contas" type="search" placeholder="cliente@exemplo.com" className="h-9 pl-9" value={typed} onChange={(event) => setTyped(event.target.value)} />
            </span>
          )}
        </FilterField>
        <FilterField label="Status">
          {(id) => (
            <Select id={id} className="h-9" value={status} onChange={(event) => setStatus(event.target.value as typeof status)}>
              <option value="">Todos</option>
              <option value="active">Ativa</option>
              <option value="pending">Verificação pendente</option>
            </Select>
          )}
        </FilterField>
        <Button type="submit" variant="secondary" size="sm" className="h-9">Buscar</Button>
      </FilterBar>
      {capped ? (
        <p className="text-xs text-muted" data-testid="accounts-capped">
          {`Mostrando as ${result.accounts.length} contas mais recentes de ${result.total}. Refine a busca para encontrar as demais.`}
        </p>
      ) : null}
      <DataTable
        caption="Contas de clientes"
        columns={columns}
        rows={rows}
        rowKey={(account) => account.id}
        onRowSelect={setSelected}
        selectedKey={selected?.id ?? null}
        testId="accounts-table"
        empty={{
          icon: <Users />,
          title: 'Nenhuma conta',
          description: result === null ? 'Carregando…' : 'Nenhuma conta encontrada para esta busca.',
        }}
      />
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
              <StatusBadge tone={statusLabel[selected.status][0]}>
                {statusLabel[selected.status][1]}
              </StatusBadge>
            </div>
            <Facts
              items={[
                { label: 'E-mail', value: <span className="font-mono text-xs">{selected.email}</span> },
                { label: 'Grupo', value: <span><span className="font-mono text-xs">{shortId(selected.groupId)}</span>{` · ${members(selected.members)}`}</span> },
                { label: 'Fuso', value: selected.groupTimeZone ?? '—' },
                { label: 'Cadastrada em', value: formatDay(selected.createdAt) },
                { label: 'Último acesso', value: formatAccess(selected.lastAccess) },
                { label: 'Itens', value: <span className="font-mono">{selected.items}</span> },
                { label: 'Protocolos', value: <span className="font-mono">{selected.protocols}</span> },
              ]}
            />
            {canSupport ? (
              <section className="space-y-3 rounded-lg border border-border bg-card p-4" aria-labelledby="support-mail-title">
                <h3 id="support-mail-title" className="text-sm font-medium">Atendimento</h3>
                <p className="text-xs text-muted">
                  O cliente recebe o link por e-mail. O suporte nunca vê nem define a senha.
                </p>
                <div className="flex flex-wrap gap-2">
                  {selected.status === 'pending' ? (
                    <Button variant="secondary" size="sm" onClick={() => { setNotice(null); setAsking('confirmation'); }}>
                      <MailCheck className="size-4" aria-hidden />
                      {supportCopy.confirmation.action}
                    </Button>
                  ) : (
                    <Button variant="secondary" size="sm" onClick={() => { setNotice(null); setAsking('recovery'); }}>
                      <KeyRound className="size-4" aria-hidden />
                      {supportCopy.recovery.action}
                    </Button>
                  )}
                </div>
                {notice ? <p role="status" className="text-sm" data-testid="account-support-notice">{notice}</p> : null}
              </section>
            ) : null}
            <section className="rounded-lg border border-border bg-card p-4">
              <h3 className="flex items-center gap-2 text-sm font-medium">
                <ShieldAlert className="size-4 text-accent" aria-hidden />
                Dados de saúde (cifrados)
              </h3>
              <p className="mt-1 text-xs text-muted">
                Os valores de saúde desta conta ficam cifrados e não aparecem no backoffice. Só uma
                revelação com motivo registrado, por tempo limitado e auditada, pode abri-los.
              </p>
            </section>
          </div>
        ) : null}
      </DetailDrawer>
      <ConfirmDialog
        open={asking !== null}
        title={asking ? supportCopy[asking].title : ''}
        description={asking && selected ? `${supportCopy[asking].body} Destino: ${selected.email}.` : ''}
        confirmLabel={asking ? supportCopy[asking].action : ''}
        busy={busy}
        onConfirm={() => { void sendSupport(); }}
        onCancel={() => setAsking(null)}
      />
    </div>
  );
}

import {
  useCallback, useEffect, useMemo, useState,
} from 'react';
import { Trash2 } from 'lucide-react';
import {
  Button, ConfirmDialog, DataTable, DetailDrawer, Facts, FilterBar, FilterField, PageHeader,
  Select, StatusBadge, TypeToConfirmDialog, type Column,
} from '@x-nurse/ui';
import {
  ApiFailure, type DeletionRequestView, type DeletionState,
} from '@x-nurse/contracts';
import { api } from '../api';
import { useOfficeSession } from '../session';

type Tone = 'success' | 'warning' | 'neutral' | 'danger';

export const deletionStateLabel: Record<DeletionState, [tone: Tone, label: string]> = {
  pending_confirmation: ['warning', 'Aguardando confirmação'],
  confirmed: ['danger', 'Confirmado pela conta'],
  completed: ['neutral', 'Concluído'],
  cancelled: ['neutral', 'Cancelado'],
  expired: ['neutral', 'Expirado'],
};

/** The Portuguese message for a refused deletion call. */
export function deletionFailure(failure: unknown): string {
  const code = failure instanceof ApiFailure ? failure.code : 'unexpected';
  const fields = failure instanceof ApiFailure ? failure.fields : [];
  if (code === 'validation_failed' && fields.includes('confirmEmail')) {
    return 'O e-mail digitado não é o da conta.';
  }
  const messages: Record<string, string> = {
    role_denied: 'Seu papel não permite tratar exclusões.',
    session_ended: 'Sua sessão terminou. Entre de novo.',
    validation_failed: 'Escreva um motivo de 10 a 500 caracteres.',
    open_exists: 'Esta conta já tem um pedido de exclusão aberto.',
    not_confirmed: 'A conta ainda não confirmou o pedido pelo e-mail.',
    closed: 'Este pedido já foi encerrado.',
    close_conflict: 'O grupo da conta mudou enquanto a exclusão rodava. Tente de novo.',
    not_found: 'Pedido ou conta não encontrado. Atualize a lista.',
  };
  return messages[code] ?? 'Não foi possível concluir. Tente de novo.';
}

function when(value: string | null): string {
  return value === null ? '—'
    : new Date(value).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

const columns: Column<DeletionRequestView>[] = [
  {
    key: 'account',
    header: 'Conta',
    sortValue: (request) => request.accountEmail ?? request.accountId,
    cell: (request) => (
      <span className="min-w-0">
        <span className="block truncate font-medium">{request.accountEmail ?? 'Dados apagados'}</span>
        <span className="block font-mono text-[11px] text-subtle">{`ID ${request.accountId.slice(0, 8)}`}</span>
      </span>
    ),
  },
  {
    key: 'state',
    header: 'Situação',
    sortValue: (request) => request.state,
    cell: (request) => {
      const [tone, label] = deletionStateLabel[request.state];
      return <StatusBadge tone={tone}>{label}</StatusBadge>;
    },
  },
  {
    key: 'by',
    header: 'Pedido por',
    hideBelow: 'md',
    sortValue: (request) => request.requestedByOperatorEmail ?? '',
    cell: (request) => (
      <span className="text-muted">{request.requestedVia === 'app' ? 'A própria conta' : request.requestedByOperatorEmail ?? '—'}</span>
    ),
  },
  {
    key: 'requested',
    header: 'Pedido em',
    hideBelow: 'lg',
    sortValue: (request) => request.requestedAt,
    cell: (request) => <span className="tabular-nums text-muted">{when(request.requestedAt)}</span>,
  },
  {
    key: 'expires',
    header: 'Expira',
    hideBelow: 'xl',
    sortValue: (request) => request.expiresAt,
    cell: (request) => <span className="tabular-nums text-muted">{request.state === 'pending_confirmation' ? when(request.expiresAt) : '—'}</span>,
  },
];

/**
 * Account deletion requests (003/FR-013, AC-013.1). Support follows each request from the
 * e-mail confirmation to completion; completing needs the account e-mail typed, and the API
 * checks it again before the account is closed.
 */
export function DeletionsPage() {
  const { session } = useOfficeSession();
  const [requests, setRequests] = useState<DeletionRequestView[] | null>(null);
  const [state, setState] = useState<'' | DeletionState>('');
  const [selected, setSelected] = useState<DeletionRequestView | null>(null);
  const [asking, setAsking] = useState<'cancel' | 'complete' | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!session) {
      return;
    }
    try {
      const found = await api.adminDeletions(session.token);
      setRequests(found);
      setSelected((current) => (
        current ? found.find((entry) => entry.id === current.id) ?? null : null
      ));
      setError(null);
    } catch (failure) {
      setError(deletionFailure(failure));
    }
  }, [session]);

  useEffect(() => { void load(); }, [load]);

  const rows = useMemo(
    () => (requests ?? []).filter((request) => state === '' || request.state === state),
    [requests, state],
  );

  const act = async (typed?: string) => {
    if (!session || !selected || asking === null) {
      return;
    }
    setBusy(true);
    try {
      if (asking === 'cancel') {
        await api.adminCancelDeletion(session.token, selected.id);
        setNotice('Pedido cancelado. Nada foi excluído.');
      } else {
        await api.adminCompleteDeletion(session.token, selected.id, typed ?? '');
        setNotice('Exclusão concluída. A conta não existe mais; a auditoria guarda quem pediu e por quê.');
      }
      setAsking(null);
      await load();
    } catch (failure) {
      setNotice(deletionFailure(failure));
      setAsking(null);
    } finally {
      setBusy(false);
    }
  };

  const open = selected !== null && (selected.state === 'pending_confirmation' || selected.state === 'confirmed');
  const shown = requests === null ? 'Carregando…' : `${requests.length} ${requests.length === 1 ? 'pedido' : 'pedidos'}`;

  return (
    <div className="space-y-4">
      <PageHeader title="Exclusões" description={shown} />
      {error ? <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{error}</p> : null}
      {notice ? <p role="status" className="rounded-lg border border-border bg-card p-3 text-sm" data-testid="deletions-notice">{notice}</p> : null}
      <FilterBar label="Filtro de exclusões" onApply={() => { void load(); }}>
        <FilterField label="Situação">
          {(id) => (
            <Select id={id} className="h-9" value={state} onChange={(event) => setState(event.target.value as typeof state)}>
              <option value="">Todas</option>
              {Object.entries(deletionStateLabel).map(([value, [, label]]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </Select>
          )}
        </FilterField>
        <Button type="submit" variant="secondary" size="sm" className="h-9">Atualizar</Button>
      </FilterBar>
      <DataTable
        caption="Pedidos de exclusão de conta"
        columns={columns}
        rows={rows}
        rowKey={(request) => request.id}
        rowTestId={(request) => `deletion-row-${request.accountId}`}
        onRowSelect={(request) => { setNotice(null); setSelected(request); }}
        selectedKey={selected?.id ?? null}
        testId="deletions-table"
        empty={{
          icon: <Trash2 />,
          title: 'Nenhum pedido',
          description: requests === null ? 'Carregando…' : 'Peça uma exclusão pela tela Contas.',
        }}
      />
      <DetailDrawer
        open={selected !== null}
        onClose={() => setSelected(null)}
        title={selected?.accountEmail ?? 'Conta excluída'}
        subtitle={selected ? <span className="font-mono">{`Pedido ${selected.id}`}</span> : undefined}
        testId="deletion-detail"
      >
        {selected ? (
          <div className="space-y-6">
            <StatusBadge tone={deletionStateLabel[selected.state][0]} testId="deletion-state">
              {deletionStateLabel[selected.state][1]}
            </StatusBadge>
            <Facts
              items={[
                { label: 'Motivo', value: selected.reason },
                { label: 'Pedido por', value: selected.requestedVia === 'app' ? 'A própria conta' : selected.requestedByOperatorEmail ?? '—' },
                { label: 'Pedido em', value: when(selected.requestedAt) },
                { label: 'Expira', value: when(selected.expiresAt) },
                { label: 'Confirmado em', value: when(selected.confirmedAt) },
                { label: 'Encerrado em', value: when(selected.closedAt) },
              ]}
            />
            {open ? (
              <div className="flex flex-wrap gap-2">
                <Button variant="ghost" size="sm" onClick={() => setAsking('cancel')}>Cancelar pedido</Button>
                <Button variant="destructive" size="sm" disabled={selected.state !== 'confirmed'} onClick={() => setAsking('complete')}>
                  Concluir exclusão
                </Button>
              </div>
            ) : null}
            {selected.state === 'pending_confirmation' ? (
              <p className="text-xs text-muted">A conclusão libera quando a conta confirmar pelo link do e-mail.</p>
            ) : null}
          </div>
        ) : null}
      </DetailDrawer>
      <ConfirmDialog
        open={asking === 'cancel'}
        title="Cancelar este pedido de exclusão?"
        description="O link enviado deixa de valer e nada é excluído."
        confirmLabel="Cancelar pedido"
        busy={busy}
        onConfirm={() => { void act(); }}
        onCancel={() => setAsking(null)}
      />
      <TypeToConfirmDialog
        open={asking === 'complete'}
        title="Excluir esta conta?"
        description="A conta e os dados dela são apagados e isso não pode ser desfeito. Se outro membro tem conta, o grupo passa para ele."
        target={selected?.accountEmail ?? ''}
        confirmLabel="Excluir conta"
        busy={busy}
        onConfirm={(typed) => { void act(typed); }}
        onCancel={() => setAsking(null)}
      />
    </div>
  );
}

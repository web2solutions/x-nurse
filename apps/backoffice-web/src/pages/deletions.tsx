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
import { useLanguage, type OfficeLanguage } from '../language';
import { useOfficeSession } from '../session';
import { DeskSkeleton } from '../load-state';

type Tone = 'success' | 'warning' | 'neutral' | 'danger';

type Translate = (pt: string, en: string) => string;

/** The state badge of a deletion request in the interface language. */
export function deletionStateLabel(
  state: DeletionState,
  t: Translate,
): [tone: Tone, label: string] {
  const labels: Record<DeletionState, [Tone, string, string]> = {
    pending_confirmation: ['warning', 'Aguardando confirmação', 'Awaiting confirmation'],
    confirmed: ['danger', 'Confirmado pela conta', 'Confirmed by the account'],
    completed: ['neutral', 'Concluído', 'Completed'],
    cancelled: ['neutral', 'Cancelado', 'Cancelled'],
    expired: ['neutral', 'Expirado', 'Expired'],
  };
  const [tone, pt, en] = labels[state];
  return [tone, t(pt, en)];
}

/** The message for a refused deletion call, in the interface language. */
export function deletionFailure(failure: unknown, t: Translate): string {
  const code = failure instanceof ApiFailure ? failure.code : 'unexpected';
  const fields = failure instanceof ApiFailure ? failure.fields : [];
  if (code === 'validation_failed' && fields.includes('confirmEmail')) {
    return t('O texto digitado não é o nome do membro nem o e-mail da conta.', 'The typed text is neither the member name nor the account e-mail.');
  }
  const messages: Record<string, string> = {
    role_denied: t('Seu papel não permite tratar exclusões.', 'Your role does not allow handling deletions.'),
    session_ended: t('Sua sessão terminou. Entre de novo.', 'Your session ended. Sign in again.'),
    validation_failed: t('Escreva um motivo de 10 a 500 caracteres.', 'Write a reason of 10 to 500 characters.'),
    open_exists: t('Já existe um pedido de exclusão aberto para essa conta ou membro.', 'An open deletion request already exists for this account or member.'),
    not_confirmed: t('A conta ainda não confirmou o pedido pelo e-mail.', 'The account has not confirmed the request by e-mail yet.'),
    closed: t('Este pedido já foi encerrado.', 'This request is already closed.'),
    close_conflict: t('O grupo da conta mudou enquanto a exclusão rodava. Tente de novo.', 'The account group changed while the deletion ran. Try again.'),
    member_has_account: t('Este membro tem conta própria; peça a exclusão da conta.', 'This member has an own account; request the account deletion.'),
    not_found: t('Pedido ou conta não encontrado. Atualize a lista.', 'Request or account not found. Refresh the list.'),
  };
  return messages[code] ?? t('Não foi possível concluir. Tente de novo.', 'It did not work. Try again.');
}

function when(value: string | null, language: OfficeLanguage): string {
  if (value === null) return language === 'en' ? 'No stored date' : 'Sem data gravada';
  return new Date(value).toLocaleString(language === 'en' ? 'en-US' : 'pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

/**
 * Account and member deletion requests (003/FR-013, AC-013.1; 002/FR-017; XNU-153). Support
 * follows each request from the e-mail confirmation to completion; completing needs the account
 * e-mail or the member name typed, and the API checks it again before the target is closed.
 */
export function DeletionsPage() {
  const { session } = useOfficeSession();
  const { language, t } = useLanguage();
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
      setError(deletionFailure(failure, t));
    }
  }, [session, t]);

  useEffect(() => { void load(); }, [load]);

  const rows = useMemo(
    () => (requests ?? []).filter((request) => state === '' || request.state === state),
    [requests, state],
  );

  const columns: Column<DeletionRequestView>[] = [
    {
      key: 'account',
      header: t('Conta', 'Account'),
      sortValue: (request) => request.memberName ?? request.accountEmail ?? request.accountId,
      cell: (request) => (
        <span className="min-w-0">
          <span className="block font-medium">{request.memberName ?? request.accountEmail ?? t('Dados apagados', 'Data erased')}</span>
          {request.memberName !== null ? (
            <span className="block text-[11px] text-muted">{request.accountEmail}</span>
          ) : null}
          <span className="block font-mono text-[11px] text-subtle">{`ID ${request.accountId.slice(0, 8)}`}</span>
        </span>
      ),
    },
    {
      key: 'state',
      header: t('Situação', 'State'),
      sortValue: (request) => request.state,
      cell: (request) => {
        const [tone, label] = deletionStateLabel(request.state, t);
        return <StatusBadge tone={tone}>{label}</StatusBadge>;
      },
    },
    {
      key: 'by',
      header: t('Pedido por', 'Requested by'),
      sortValue: (request) => request.requestedByOperatorEmail ?? '',
      cell: (request) => (
        <span className="text-muted">{request.requestedVia === 'app' ? t('A própria conta', 'The account itself') : request.requestedByOperatorEmail ?? t('Sem operador gravado', 'No stored operator')}</span>
      ),
    },
    {
      key: 'requested',
      header: t('Pedido em', 'Requested at'),
      sortValue: (request) => request.requestedAt,
      cell: (request) => <span className="tabular-nums text-muted">{when(request.requestedAt, language)}</span>,
    },
    {
      key: 'expires',
      header: t('Expira', 'Expires'),
      sortValue: (request) => request.expiresAt,
      cell: (request) => <span className="tabular-nums text-muted">{request.state === 'pending_confirmation' ? when(request.expiresAt, language) : t('Sem expiração', 'No expiration')}</span>,
    },
  ];

  const act = async (typed?: string) => {
    if (!session || !selected || asking === null) {
      return;
    }
    setBusy(true);
    try {
      if (asking === 'cancel') {
        await api.adminCancelDeletion(session.token, selected.id);
        setNotice(t('Pedido cancelado. Nada foi excluído.', 'Request cancelled. Nothing was deleted.'));
      } else {
        await api.adminCompleteDeletion(session.token, selected.id, typed ?? '');
        setNotice(selected.memberName !== null
          ? t('Exclusão concluída. O membro não existe mais; a conta continua e a auditoria guarda quem pediu e por quê.', 'Deletion completed. The member no longer exists; the account remains and the audit keeps who asked and why.')
          : t('Exclusão concluída. A conta não existe mais; a auditoria guarda quem pediu e por quê.', 'Deletion completed. The account no longer exists; the audit keeps who asked and why.'));
      }
      setAsking(null);
      await load();
    } catch (failure) {
      setNotice(deletionFailure(failure, t));
      setAsking(null);
    } finally {
      setBusy(false);
    }
  };

  const open = selected !== null && (selected.state === 'pending_confirmation' || selected.state === 'confirmed');
  const shown = requests === null
    ? t('Carregando exclusões', 'Loading deletions')
    : t(`${requests.length} ${requests.length === 1 ? 'pedido' : 'pedidos'}`, `${requests.length} ${requests.length === 1 ? 'request' : 'requests'}`);

  return (
    <div className="space-y-4">
      <PageHeader title={t('Exclusões', 'Deletions')} description={shown} />
      {error ? <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{error}</p> : null}
      {notice ? <p role="status" className="rounded-lg border border-border bg-card p-3 text-sm" data-testid="deletions-notice">{notice}</p> : null}
      <FilterBar label={t('Filtro de exclusões', 'Deletion filter')} onApply={() => { void load(); }}>
        <FilterField label={t('Situação', 'State')}>
          {(id) => (
            <Select id={id} className="h-9" value={state} onChange={(event) => setState(event.target.value as typeof state)}>
              <option value="">{t('Todas', 'All')}</option>
              {(['pending_confirmation', 'confirmed', 'completed', 'cancelled', 'expired'] as DeletionState[]).map((value) => (
                <option key={value} value={value}>{deletionStateLabel(value, t)[1]}</option>
              ))}
            </Select>
          )}
        </FilterField>
        <Button type="submit" variant="secondary" size="sm" className="h-9">{t('Atualizar', 'Refresh')}</Button>
      </FilterBar>
      {requests === null && !error ? <DeskSkeleton label={t('Carregando exclusões', 'Loading deletions')} /> : null}
      {requests === null ? null : <DataTable
        caption={t('Pedidos de exclusão de conta', 'Account deletion requests')}
        columns={columns}
        rows={rows}
        rowKey={(request) => request.id}
        rowTestId={(request) => `deletion-row-${request.accountId}`}
        onRowSelect={(request) => { setNotice(null); setSelected(request); }}
        selectedKey={selected?.id ?? null}
        testId="deletions-table"
        empty={{
          icon: <Trash2 />,
          title: t('Nenhum pedido', 'No request'),
          description: t('Peça uma exclusão pela tela Contas.', 'Request a deletion from the Accounts screen.'),
        }}
      />}
      <DetailDrawer
        open={selected !== null}
        onClose={() => setSelected(null)}
        title={selected?.memberName ?? selected?.accountEmail ?? t('Conta excluída', 'Deleted account')}
        subtitle={selected ? <span className="font-mono">{t(`Pedido ${selected.id}`, `Request ${selected.id}`)}</span> : undefined}
        testId="deletion-detail"
      >
        {selected ? (
          <div className="space-y-6">
            <StatusBadge tone={deletionStateLabel(selected.state, t)[0]} testId="deletion-state">
              {deletionStateLabel(selected.state, t)[1]}
            </StatusBadge>
            <Facts
              items={[
                ...(selected.memberName !== null
                  ? [{ label: t('Membro', 'Member'), value: selected.memberName }]
                  : []),
                { label: t('Motivo', 'Reason'), value: selected.reason },
                { label: t('Pedido por', 'Requested by'), value: selected.requestedVia === 'app' ? t('A própria conta', 'The account itself') : selected.requestedByOperatorEmail ?? t('Sem operador gravado', 'No stored operator') },
                { label: t('Pedido em', 'Requested at'), value: when(selected.requestedAt, language) },
                { label: t('Expira', 'Expires'), value: when(selected.expiresAt, language) },
                { label: t('Confirmado em', 'Confirmed at'), value: when(selected.confirmedAt, language) },
                { label: t('Encerrado em', 'Closed at'), value: when(selected.closedAt, language) },
              ]}
            />
            {open ? (
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={t(
                    `Cancelar pedido de ${selected.memberName ?? selected.accountEmail ?? selected.accountId}`,
                    `Cancel request of ${selected.memberName ?? selected.accountEmail ?? selected.accountId}`,
                  )}
                  onClick={() => setAsking('cancel')}
                >
                  {t('Cancelar pedido', 'Cancel request')}
                </Button>
                <Button
                  variant="destructive"
                  size="sm"
                  disabled={selected.state !== 'confirmed'}
                  aria-label={t(
                    `Concluir exclusão de ${selected.memberName ?? selected.accountEmail ?? selected.accountId}`,
                    `Complete deletion of ${selected.memberName ?? selected.accountEmail ?? selected.accountId}`,
                  )}
                  onClick={() => setAsking('complete')}
                >
                  {t('Concluir exclusão', 'Complete deletion')}
                </Button>
              </div>
            ) : null}
            {selected.state === 'pending_confirmation' ? (
              <p className="text-xs text-muted">{t('A conclusão libera quando a conta confirmar pelo link do e-mail.', 'Completion unlocks when the account confirms through the e-mail link.')}</p>
            ) : null}
          </div>
        ) : null}
      </DetailDrawer>
      <ConfirmDialog
        open={asking === 'cancel'}
        title={t('Cancelar este pedido de exclusão?', 'Cancel this deletion request?')}
        description={t(
          `${selected?.memberName ?? selected?.accountEmail ?? ''} · O link enviado deixa de valer e nada é excluído.`,
          `${selected?.memberName ?? selected?.accountEmail ?? ''} · The sent link stops working and nothing is deleted.`,
        )}
        confirmLabel={t('Cancelar pedido', 'Cancel request')}
        busy={busy}
        onConfirm={() => { void act(); }}
        onCancel={() => setAsking(null)}
      />
      <TypeToConfirmDialog
        open={asking === 'complete'}
        title={selected?.memberName !== null && selected?.memberName !== undefined ? t('Excluir este membro?', 'Delete this member?') : t('Excluir esta conta?', 'Delete this account?')}
        description={selected?.memberName !== null && selected?.memberName !== undefined
          ? t('O membro e os dados dele são apagados e isso não pode ser desfeito. A conta do grupo continua.', 'The member and their data are erased and this cannot be undone. The group account remains.')
          : t('A conta e os dados dela são apagados e isso não pode ser desfeito. Se outro membro tem conta, o grupo passa para ele.', 'The account and its data are erased and this cannot be undone. If another member has an account, the group passes to them.')}
        target={selected?.memberName ?? selected?.accountEmail ?? ''}
        confirmLabel={selected?.memberName !== null && selected?.memberName !== undefined ? t('Excluir membro', 'Delete member') : t('Excluir conta', 'Delete account')}
        busy={busy}
        onConfirm={(typed) => { void act(typed); }}
        onCancel={() => setAsking(null)}
      />
    </div>
  );
}

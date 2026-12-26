import {
  useCallback, useEffect, useRef, useState,
} from 'react';
import { Stethoscope } from 'lucide-react';
import {
  Button, DataTable, DetailDrawer, Facts, FilterBar, FilterField, PageHeader, Select,
  StatusBadge, Textarea, type Column, type StatusTone,
} from '@x-nurse/ui';
import {
  ApiFailure, professionalStatuses, type ProfessionalListingView, type ProfessionalStatusValue,
} from '@x-nurse/contracts';
import { api } from '../api';
import { useConfirmWrite } from '../confirm-write';
import { useLanguage, type OfficeLanguage } from '../language';
import { useOfficeSession } from '../session';

type Translate = (pt: string, en: string) => string;

function statusOf(status: ProfessionalStatusValue, t: Translate): [StatusTone, string] {
  const labels: Record<ProfessionalStatusValue, [StatusTone, string, string]> = {
    pending: ['warning', 'Aguardando conferência', 'Waiting for the check'],
    approved: ['success', 'Aprovado', 'Approved'],
    refused: ['danger', 'Recusado', 'Refused'],
    suspended: ['danger', 'Suspenso', 'Suspended'],
  };
  const [tone, pt, en] = labels[status];
  return [tone, t(pt, en)];
}

function failureOf(failure: unknown, t: Translate): string {
  const messages: Record<string, string> = {
    role_denied: t('Seu papel não permite conferir profissionais.', 'Your role does not allow checking professionals.'),
    session_ended: t('Sua sessão terminou. Entre de novo.', 'Your session ended. Sign in again.'),
    state_changed: t('O registro ou a situação mudou. Atualize a lista e confira de novo.', 'The registration or the state changed. Refresh the list and check again.'),
    not_found: t('Esta conta não existe mais.', 'This account no longer exists.'),
    validation_failed: t('Escreva um motivo de 10 a 500 caracteres.', 'Write a reason of 10 to 500 characters.'),
  };
  return messages[failure instanceof ApiFailure ? failure.code : '']
    ?? t('Não foi possível concluir. Tente de novo.', 'It did not work. Try again.');
}

const when = (value: string, language: OfficeLanguage) => (
  new Date(value).toLocaleString(language === 'en' ? 'en-US' : 'pt-BR', { dateStyle: 'short', timeStyle: 'short' })
);

/**
 * The check of professional registrations (021/FR-021). The desk sees what the professional
 * declared and never who they follow or any nutrition data.
 */
export function ProfessionalsPage() {
  const { session } = useOfficeSession();
  const { language, t } = useLanguage();
  const { confirmWrite, writeDialog } = useConfirmWrite();
  const [rows, setRows] = useState<ProfessionalListingView[] | null>(null);
  const [status, setStatus] = useState<'' | ProfessionalStatusValue>('pending');
  const [selected, setSelected] = useState<ProfessionalListingView | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [invite, setInvite] = useState({
    email: '', name: '', kind: 'nutritionist', country: '', authority: '', registration: '',
  });

  // Only the newest read fills the table: an older filter can answer last.
  const newest = useRef(0);
  const load = useCallback(async () => {
    if (!session) {
      return;
    }
    newest.current += 1;
    const turn = newest.current;
    try {
      const found = await api.adminProfessionals(session.token, status === '' ? null : status);
      if (turn === newest.current) {
        setRows(found);
        setError(null);
      }
    } catch (failure) {
      if (turn === newest.current) {
        setError(failureOf(failure, t));
      }
    }
  }, [session, status, t]);

  useEffect(() => { void load(); }, [load]);

  const change = async (
    work: (token: string, id: string) => Promise<ProfessionalListingView>,
    done: string,
    action: string,
    destructive = false,
  ) => {
    if (!session || !selected) {
      return;
    }
    if (!await confirmWrite(action, selected.email, destructive)) return;
    setBusy(true);
    try {
      setSelected(await work(session.token, selected.id));
      setReason('');
      setNotice(done);
      await load();
    } catch (failure) {
      setNotice(failureOf(failure, t));
    } finally {
      setBusy(false);
    }
  };

  const columns: Column<ProfessionalListingView>[] = [
    {
      key: 'name',
      header: t('Profissional', 'Professional'),
      sortValue: (row) => row.name,
      cell: (row) => (
        <span className="min-w-0">
          <span className="block font-medium">{row.name}</span>
          <span className="block text-[11px] text-subtle">{row.email}</span>
        </span>
      ),
    },
    {
      key: 'registration',
      header: t('Registro', 'Registration'),
      hideBelow: 'md',
      sortValue: (row) => `${row.council} ${row.region} ${row.registration}`,
      cell: (row) => <span className="tabular-nums">{`${row.council} ${row.region} · ${row.registration}`}</span>,
    },
    {
      key: 'status',
      header: t('Situação', 'State'),
      sortValue: (row) => row.status,
      cell: (row) => {
        const [tone, label] = statusOf(row.status, t);
        return <StatusBadge tone={tone}>{label}</StatusBadge>;
      },
    },
    {
      key: 'created',
      header: t('Cadastro', 'Signed up'),
      hideBelow: 'lg',
      sortValue: (row) => row.createdAt,
      cell: (row) => <span className="tabular-nums text-muted">{when(row.createdAt, language)}</span>,
    },
  ];

  const reasonReady = reason.trim().length >= 10;
  const approve = {
    label: selected?.status === 'suspended' ? t('Reativar', 'Reinstate') : t('Aprovar', 'Approve'),
    run: (checked: ProfessionalListingView) => change((token, id) => (
      api.adminDecideProfessional(token, id, { status: 'approved', checked })
    ), t('Registro aprovado.', 'Registration approved.'), approve.label),
  };
  const shown = rows === null
    ? t('Carregando…', 'Loading…')
    : t(`${rows.length} ${rows.length === 1 ? 'conta' : 'contas'}`, `${rows.length} ${rows.length === 1 ? 'account' : 'accounts'}`);

  return (
    <div className="space-y-4">
      {writeDialog}
      <PageHeader title={t('Profissionais', 'Professionals')} description={shown} />
      {error ? <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{error}</p> : null}
      <form
        className="grid gap-2 rounded-lg border border-border bg-card p-3 sm:grid-cols-2"
        data-testid="professional-invite"
        onSubmit={async (event) => {
          event.preventDefault();
          if (!session) return;
          if (!await confirmWrite(t('Enviar convite?', 'Send invitation?'), invite.email)) return;
          setBusy(true);
          void api.adminInviteProfessional(session.token, invite).then(async () => {
            setNotice(t('Convite enviado.', 'Invitation sent.'));
            setInvite({
              email: '', name: '', kind: 'nutritionist', country: '', authority: '', registration: '',
            });
            await load();
          }, (failure: unknown) => setError(failureOf(failure, t))).finally(() => setBusy(false));
        }}
      >
        <p className="sm:col-span-2 text-sm font-medium">{t('Convidar profissional', 'Invite a professional')}</p>
        {([
          ['email', t('E-mail', 'Email')],
          ['name', t('Nome', 'Name')],
          ['country', t('País', 'Country')],
          ['authority', t('Autoridade', 'Authority')],
          ['registration', t('Número', 'Number')],
        ] as const).map(([key, label]) => (
          <label key={key} className="text-sm">
            {label}
            <input
              className="mt-1 h-9 w-full rounded-md border border-border bg-surface px-2"
              value={invite[key]}
              onChange={(event) => setInvite({ ...invite, [key]: event.currentTarget.value })}
              required
            />
          </label>
        ))}
        <label className="text-sm">
          {t('Tipo', 'Kind')}
          <Select
            className="mt-1 h-9"
            value={invite.kind}
            onChange={(event) => setInvite({ ...invite, kind: event.target.value })}
          >
            <option value="physician">{t('Médico', 'Physician')}</option>
            <option value="nutrologist">{t('Nutrólogo', 'Nutrologist')}</option>
            <option value="nutritionist">{t('Nutricionista', 'Nutritionist')}</option>
            <option value="personal-trainer">{t('Personal Trainer', 'Personal trainer')}</option>
          </Select>
        </label>
        <Button type="submit" size="sm" disabled={busy}>{t('Enviar convite', 'Send invitation')}</Button>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          disabled={busy || invite.email.trim() === ''}
          onClick={async () => {
            if (!session || !await confirmWrite(t('Reenviar convite?', 'Resend invitation?'), invite.email)) return;
            setBusy(true);
            void api.adminResendProfessionalInvitation(session.token, invite.email).then(() => {
              setNotice(t('Convite reenviado.', 'Invitation resent.'));
            }, (failure: unknown) => setError(failureOf(failure, t))).finally(() => setBusy(false));
          }}
        >
          {t('Reenviar convite', 'Resend invitation')}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          disabled={busy || invite.email.trim() === ''}
          onClick={async () => {
            if (!session || !await confirmWrite(t('Revogar convite?', 'Revoke invitation?'), invite.email.trim(), true)) return;
            setBusy(true);
            void api.adminRevokeProfessionalInvitation(session.token, invite.email).then(() => {
              setNotice(t('Convite revogado.', 'Invitation revoked.'));
            }, (failure: unknown) => setError(failureOf(failure, t))).finally(() => setBusy(false));
          }}
        >
          {t('Revogar convite', 'Revoke invitation')}
        </Button>
      </form>
      <FilterBar label={t('Filtro de profissionais', 'Professional filter')} onApply={() => { void load(); }}>
        <FilterField label={t('Situação', 'State')}>
          {(id) => (
            <Select id={id} className="h-9" value={status} onChange={(event) => setStatus(event.target.value as typeof status)}>
              <option value="">{t('Todas', 'All')}</option>
              {professionalStatuses.map((value) => (
                <option key={value} value={value}>{statusOf(value, t)[1]}</option>
              ))}
            </Select>
          )}
        </FilterField>
        <Button type="submit" variant="secondary" size="sm" className="h-9">{t('Atualizar', 'Refresh')}</Button>
      </FilterBar>
      <DataTable
        caption={t('Contas profissionais', 'Professional accounts')}
        columns={columns}
        rows={rows ?? []}
        rowKey={(row) => row.id}
        rowTestId={(row) => `professional-row-${row.id}`}
        onRowSelect={(row) => { setNotice(null); setReason(''); setSelected(row); }}
        selectedKey={selected?.id ?? null}
        testId="professionals-table"
        empty={{
          icon: <Stethoscope />,
          title: t('Nenhuma conta', 'No account'),
          description: rows === null ? t('Carregando…', 'Loading…') : t('Nada nesta situação. Troque o filtro para ver as outras.', 'Nothing in this state. Switch the filter to see the others.'),
        }}
      />
      <DetailDrawer
        open={selected !== null}
        onClose={() => setSelected(null)}
        title={selected?.name ?? ''}
        subtitle={selected?.email}
        testId="professional-detail"
      >
        {selected ? (
          <div className="space-y-6">
            <StatusBadge tone={statusOf(selected.status, t)[0]} testId="professional-state">{statusOf(selected.status, t)[1]}</StatusBadge>
            {notice ? <p role="status" data-testid="professional-notice" className="rounded-lg border border-border bg-card p-3 text-sm">{notice}</p> : null}
            <Facts
              items={[
                { label: t('Tipo', 'Kind'), value: selected.kind ?? selected.council },
                { label: t('País', 'Country'), value: selected.country ?? selected.region },
                { label: t('Autoridade', 'Authority'), value: selected.authority ?? selected.council },
                { label: t('Registro', 'Registration'), value: selected.registration },
                { label: t('Cadastro', 'Signed up'), value: when(selected.createdAt, language) },
                { label: t('Segundo fator', 'Second factor'), value: selected.secondFactor ? t('Ativo', 'On') : t('Ainda não ativou', 'Not set up yet') },
                ...(selected.decidedAt === null ? [] : [{ label: t('Decisão', 'Decision'), value: `${when(selected.decidedAt, language)} · ${selected.decidedBy ?? t('Operador removido', 'Removed operator')}` }]),
                ...(selected.reason === null ? [] : [{ label: t('Motivo', 'Reason'), value: selected.reason }]),
              ]}
            />
            <p className="text-sm text-muted">{t('Confira nome e número na consulta pública do conselho antes de aprovar.', 'Check the name and the number in the public search of the council before you approve.')}</p>
            {selected.status === 'approved' ? null : (
              <Button size="sm" disabled={busy} onClick={() => { void approve.run(selected); }}>{approve.label}</Button>
            )}
            <div className="space-y-2 border-t border-border pt-4">
              <label htmlFor="professional-reason" className="text-sm font-medium">{t('Motivo', 'Reason')}</label>
              <Textarea id="professional-reason" value={reason} maxLength={500} onChange={(event) => setReason(event.target.value)} aria-describedby="professional-reason-hint" />
              <p id="professional-reason-hint" className="text-xs text-muted">{t('De 10 a 500 caracteres. O profissional lê o motivo da recusa e da suspensão.', '10 to 500 characters. The professional reads the reason of a refusal and of a suspension.')}</p>
              <div className="flex flex-wrap gap-2">
                {selected.status === 'pending' ? (
                  <Button variant="destructive" size="sm" disabled={busy || !reasonReady} onClick={() => { void change((token, id) => api.adminDecideProfessional(token, id, { status: 'refused', reason }), t('Registro recusado.', 'Registration refused.'), t('Recusar registro?', 'Refuse registration?'), true); }}>{t('Recusar', 'Refuse')}</Button>
                ) : null}
                {selected.status === 'approved' ? (
                  <Button variant="destructive" size="sm" disabled={busy || !reasonReady} onClick={() => { void change((token, id) => api.adminDecideProfessional(token, id, { status: 'suspended', reason }), t('Conta suspensa. Todas as leituras pararam.', 'Account suspended. Every read stopped.'), t('Suspender conta?', 'Suspend account?'), true); }}>{t('Suspender', 'Suspend')}</Button>
                ) : null}
                {selected.secondFactor ? (
                  <Button variant="secondary" size="sm" disabled={busy || !reasonReady} onClick={() => { void change((token, id) => api.adminResetProfessionalFactor(token, id, reason), t('Segundo fator zerado. A próxima entrada ativa um novo.', 'Second factor cleared. The next sign-in sets up a new one.'), t('Zerar segundo fator?', 'Clear second factor?'), true); }}>{t('Zerar segundo fator', 'Clear second factor')}</Button>
                ) : null}
              </div>
            </div>
          </div>
        ) : null}
      </DetailDrawer>
    </div>
  );
}

import {
  type FormEvent, useCallback, useEffect, useState,
} from 'react';
import { MessageSquare } from 'lucide-react';
import {
  Button, DataTable, DetailDrawer, Facts, FilterBar, FilterField, PageHeader, Select,
  StatusBadge, Textarea, type Column,
} from '@x-nurse/ui';
import {
  ApiFailure, type FeedbackCategoryValue, type FeedbackEntryView, type FeedbackStateValue,
} from '@x-nurse/contracts';
import { api } from '../api';
import { useConfirmWrite } from '../confirm-write';
import { useLanguage, type OfficeLanguage } from '../language';
import { useOfficeSession } from '../session';
import { DeskSkeleton } from '../load-state';

type Tone = 'success' | 'warning' | 'neutral' | 'info';

type Translate = (pt: string, en: string) => string;

/** The state badge of a feedback entry in the interface language. */
export function feedbackStateLabel(
  state: FeedbackStateValue,
  t: Translate,
): [tone: Tone, label: string] {
  const labels: Record<FeedbackStateValue, [Tone, string, string]> = {
    new: ['warning', 'Nova', 'New'],
    read: ['info', 'Lida', 'Read'],
    resolved: ['success', 'Resolvida', 'Resolved'],
    archived: ['neutral', 'Arquivada', 'Archived'],
  };
  const [tone, pt, en] = labels[state];
  return [tone, t(pt, en)];
}

/** The category name of a feedback entry in the interface language. */
export function feedbackCategoryLabel(category: FeedbackCategoryValue, t: Translate): string {
  const labels: Record<FeedbackCategoryValue, [string, string]> = {
    bug: ['Erro no app', 'App bug'],
    suggestion: ['Sugestão', 'Suggestion'],
    usage: ['Dúvida de uso', 'Usage question'],
    other: ['Outro assunto', 'Other subject'],
  };
  const [pt, en] = labels[category];
  return t(pt, en);
}

/** The message for a refused feedback call, in the interface language. */
export function feedbackFailure(failure: unknown, t: Translate): string {
  const code = failure instanceof ApiFailure ? failure.code : 'unexpected';
  const messages: Record<string, string> = {
    role_denied: t('Seu papel não permite tratar feedback.', 'Your role does not allow handling feedback.'),
    session_ended: t('Sua sessão terminou. Entre de novo.', 'Your session ended. Sign in again.'),
    validation_failed: t('Escreva uma nota de até 1000 caracteres.', 'Write a note of up to 1000 characters.'),
    not_found: t('Feedback não encontrado. Atualize a lista.', 'Feedback not found. Refresh the list.'),
  };
  return messages[code] ?? t('Não foi possível concluir. Tente de novo.', 'It did not work. Try again.');
}

function when(value: string, language: OfficeLanguage): string {
  return new Date(value).toLocaleString(language === 'en' ? 'en-US' : 'pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

const stars = (value: number | null, t: Translate) => (value === null ? t('Sem nota', 'No rating') : `${'★'.repeat(value)}${'☆'.repeat(5 - value)}`);

/**
 * Customer feedback (003/FR-015, AC-015.1). Support filters by state, opens one message,
 * moves it to read, resolved, or archived, and leaves notes; each step is audited.
 */
export function FeedbackPage() {
  const { session } = useOfficeSession();
  const { language, t } = useLanguage();
  const { confirmWrite, writeDialog } = useConfirmWrite();
  const [entries, setEntries] = useState<FeedbackEntryView[] | null>(null);
  const [state, setState] = useState<'' | FeedbackStateValue>('new');
  const [selected, setSelected] = useState<FeedbackEntryView | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!session) {
      return;
    }
    try {
      setEntries(await api.adminFeedback(session.token, state === '' ? null : state));
      setError(null);
    } catch (failure) {
      setError(feedbackFailure(failure, t));
    }
  }, [session, state, t]);

  useEffect(() => { void load(); }, [load]);

  const keep = (entry: FeedbackEntryView) => {
    setSelected(entry);
    setEntries((current) => (current ?? []).map((row) => (row.id === entry.id ? entry : row)));
  };

  const move = async (next: FeedbackStateValue) => {
    if (!session || !selected) {
      return;
    }
    const label = feedbackStateLabel(next, t)[1];
    if (!await confirmWrite(t(`Alterar para “${label}”?`, `Change to “${label}”?`), selected.message)) return;
    setBusy(true);
    try {
      keep(await api.adminSetFeedbackState(session.token, selected.id, next));
      setNotice(t(`Feedback marcado como ${feedbackStateLabel(next, t)[1].toLowerCase()}.`, `Feedback marked as ${feedbackStateLabel(next, t)[1].toLowerCase()}.`));
    } catch (failure) {
      setNotice(feedbackFailure(failure, t));
    } finally {
      setBusy(false);
    }
  };

  const addNote = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!session || !selected || note.trim().length === 0) {
      return;
    }
    if (!await confirmWrite(t('Adicionar nota?', 'Add note?'), selected.message)) return;
    setBusy(true);
    try {
      keep(await api.adminAddFeedbackNote(session.token, selected.id, note));
      setNote('');
      setNotice(t('Nota salva.', 'Note saved.'));
    } catch (failure) {
      setNotice(feedbackFailure(failure, t));
    } finally {
      setBusy(false);
    }
  };

  const columns: Column<FeedbackEntryView>[] = [
    {
      key: 'message',
      header: t('Mensagem', 'Message'),
      sortValue: (entry) => entry.message,
      cell: (entry) => (
        <span className="min-w-0">
          <span className="font-medium whitespace-normal [overflow-wrap:anywhere]">{entry.message}</span>
          <span className="block text-[11px] text-subtle">{feedbackCategoryLabel(entry.category, t)}</span>
        </span>
      ),
    },
    {
      key: 'state',
      header: t('Situação', 'State'),
      sortValue: (entry) => entry.state,
      cell: (entry) => {
        const [tone, label] = feedbackStateLabel(entry.state, t);
        return <StatusBadge tone={tone}>{label}</StatusBadge>;
      },
    },
    {
      key: 'stars',
      header: t('Nota', 'Rating'),
      sortValue: (entry) => entry.stars ?? 0,
      cell: (entry) => <span className="text-muted" aria-label={entry.stars === null ? t('Sem nota', 'No rating') : t(`${entry.stars} de 5`, `${entry.stars} of 5`)}>{stars(entry.stars, t)}</span>,
    },
    {
      key: 'sent',
      header: t('Enviada em', 'Sent at'),
      sortValue: (entry) => entry.sentAt,
      cell: (entry) => <span className="tabular-nums text-muted">{when(entry.sentAt, language)}</span>,
    },
  ];

  const moves: { state: FeedbackStateValue; label: string }[] = [
    { state: 'read', label: t('Marcar como lida', 'Mark as read') },
    { state: 'resolved', label: t('Resolver', 'Resolve') },
    { state: 'archived', label: t('Arquivar', 'Archive') },
    { state: 'new', label: t('Voltar para nova', 'Back to new') },
  ];

  const shown = entries === null
    ? t('Carregando feedback', 'Loading feedback')
    : t(`${entries.length} ${entries.length === 1 ? 'mensagem' : 'mensagens'}`, `${entries.length} ${entries.length === 1 ? 'message' : 'messages'}`);

  return (
    <div className="space-y-4">
      {writeDialog}
      <PageHeader title="Feedback" description={shown} />
      {error ? <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{error}</p> : null}
      {notice ? <p role="status" className="rounded-lg border border-border bg-card p-3 text-sm" data-testid="feedback-notice">{notice}</p> : null}
      <FilterBar label={t('Filtro de feedback', 'Feedback filter')} onApply={() => { void load(); }}>
        <FilterField label={t('Situação', 'State')}>
          {(id) => (
            <Select id={id} className="h-9" value={state} onChange={(event) => setState(event.target.value as typeof state)}>
              <option value="">{t('Todas', 'All')}</option>
              {(['new', 'read', 'resolved', 'archived'] as FeedbackStateValue[]).map((value) => (
                <option key={value} value={value}>{feedbackStateLabel(value, t)[1]}</option>
              ))}
            </Select>
          )}
        </FilterField>
        <Button type="submit" variant="secondary" size="sm" className="h-9">{t('Atualizar', 'Refresh')}</Button>
      </FilterBar>
      {entries === null && !error ? <DeskSkeleton label={t('Carregando feedback', 'Loading feedback')} /> : null}
      {entries === null ? null : <DataTable
        caption={t('Feedback dos clientes', 'Customer feedback')}
        columns={columns}
        rows={entries}
        rowKey={(entry) => entry.id}
        rowTestId={(entry) => `feedback-row-${entry.id}`}
        onRowSelect={(entry) => { setNotice(null); setNote(''); setSelected(entry); }}
        selectedKey={selected?.id ?? null}
        testId="feedback-table"
        empty={{
          icon: <MessageSquare />,
          title: t('Nenhuma mensagem', 'No message'),
          description: t('Nada nesta situação. Troque o filtro para ver as outras.', 'Nothing in this state. Switch the filter to see the others.'),
        }}
      />}
      <DetailDrawer
        open={selected !== null}
        onClose={() => setSelected(null)}
        title={selected ? feedbackCategoryLabel(selected.category, t) : ''}
        subtitle={selected ? when(selected.sentAt, language) : undefined}
        testId="feedback-detail"
      >
        {selected ? (
          <div className="space-y-6">
            <StatusBadge tone={feedbackStateLabel(selected.state, t)[0]} testId="feedback-state">
              {feedbackStateLabel(selected.state, t)[1]}
            </StatusBadge>
            <p className="whitespace-pre-wrap rounded-lg border border-border bg-card p-3 text-sm">{selected.message}</p>
            <Facts
              items={[
                { label: t('Nota', 'Rating'), value: stars(selected.stars, t) },
                { label: t('Responder para', 'Reply to'), value: selected.contactEmail ?? (selected.allowContact ? t('Conta excluída', 'Deleted account') : t('Não quer contato', 'No contact wanted')) },
                { label: t('Atualizada em', 'Updated at'), value: when(selected.updatedAt, language) },
              ]}
            />
            <div className="flex flex-wrap gap-2">
              {moves.filter((option) => option.state !== selected.state).map((option) => (
                <Button
                  key={option.state}
                  variant="secondary"
                  size="sm"
                  disabled={busy}
                  aria-label={`${option.label} · ${feedbackCategoryLabel(selected.category, t)}`}
                  onClick={() => { void move(option.state); }}
                >
                  {option.label}
                </Button>
              ))}
            </div>
            <section aria-labelledby="feedback-notes" className="space-y-3">
              <h3 id="feedback-notes" className="text-sm font-semibold">{t('Notas internas', 'Internal notes')}</h3>
              {selected.notes.length === 0 ? <p className="text-sm text-muted">{t('Nenhuma nota ainda.', 'No note yet.')}</p> : (
                <ol className="space-y-2" data-testid="feedback-notes">
                  {selected.notes.map((entry) => (
                    <li key={entry.id} className="rounded-lg border border-border p-3 text-sm">
                      <p className="whitespace-pre-wrap">{entry.body}</p>
                      <p className="mt-1 text-[11px] text-subtle">{`${entry.operatorEmail ?? t('Operador removido', 'Removed operator')} · ${when(entry.createdAt, language)}`}</p>
                    </li>
                  ))}
                </ol>
              )}
              <form onSubmit={(event) => { void addNote(event); }} className="space-y-2">
                <label htmlFor="feedback-note" className="text-sm font-medium">{t('Nova nota', 'New note')}</label>
                <Textarea id="feedback-note" value={note} maxLength={1000} onChange={(event) => setNote(event.target.value)} />
                <div className="flex justify-end">
                  <Button type="submit" size="sm" disabled={busy || note.trim().length === 0}>{t('Adicionar nota', 'Add note')}</Button>
                </div>
              </form>
            </section>
          </div>
        ) : null}
      </DetailDrawer>
    </div>
  );
}

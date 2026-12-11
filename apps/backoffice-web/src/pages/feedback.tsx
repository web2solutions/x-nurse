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
import { useOfficeSession } from '../session';

type Tone = 'success' | 'warning' | 'neutral' | 'info';

export const feedbackStateLabel: Record<FeedbackStateValue, [tone: Tone, label: string]> = {
  new: ['warning', 'Nova'],
  read: ['info', 'Lida'],
  resolved: ['success', 'Resolvida'],
  archived: ['neutral', 'Arquivada'],
};

export const feedbackCategoryLabel: Record<FeedbackCategoryValue, string> = {
  bug: 'Erro no app',
  suggestion: 'Sugestão',
  usage: 'Dúvida de uso',
  other: 'Outro assunto',
};

/** The Portuguese message for a refused feedback call. */
export function feedbackFailure(failure: unknown): string {
  const code = failure instanceof ApiFailure ? failure.code : 'unexpected';
  const messages: Record<string, string> = {
    role_denied: 'Seu papel não permite tratar feedback.',
    session_ended: 'Sua sessão terminou. Entre de novo.',
    validation_failed: 'Escreva uma nota de até 1000 caracteres.',
    not_found: 'Feedback não encontrado. Atualize a lista.',
  };
  return messages[code] ?? 'Não foi possível concluir. Tente de novo.';
}

function when(value: string): string {
  return new Date(value).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

const stars = (value: number | null) => (value === null ? 'Sem nota' : `${'★'.repeat(value)}${'☆'.repeat(5 - value)}`);

const columns: Column<FeedbackEntryView>[] = [
  {
    key: 'message',
    header: 'Mensagem',
    sortValue: (entry) => entry.message,
    cell: (entry) => (
      <span className="min-w-0">
        <span className="line-clamp-2 font-medium">{entry.message}</span>
        <span className="block text-[11px] text-subtle">{feedbackCategoryLabel[entry.category]}</span>
      </span>
    ),
  },
  {
    key: 'state',
    header: 'Situação',
    sortValue: (entry) => entry.state,
    cell: (entry) => {
      const [tone, label] = feedbackStateLabel[entry.state];
      return <StatusBadge tone={tone}>{label}</StatusBadge>;
    },
  },
  {
    key: 'stars',
    header: 'Nota',
    hideBelow: 'md',
    sortValue: (entry) => entry.stars ?? 0,
    cell: (entry) => <span className="text-muted" aria-label={entry.stars === null ? 'Sem nota' : `${entry.stars} de 5`}>{stars(entry.stars)}</span>,
  },
  {
    key: 'sent',
    header: 'Enviada em',
    hideBelow: 'lg',
    sortValue: (entry) => entry.sentAt,
    cell: (entry) => <span className="tabular-nums text-muted">{when(entry.sentAt)}</span>,
  },
];

const moves: { state: FeedbackStateValue; label: string }[] = [
  { state: 'read', label: 'Marcar como lida' },
  { state: 'resolved', label: 'Resolver' },
  { state: 'archived', label: 'Arquivar' },
  { state: 'new', label: 'Voltar para nova' },
];

/**
 * Customer feedback (003/FR-015, AC-015.1). Support filters by state, opens one message,
 * moves it to read, resolved, or archived, and leaves notes; each step is audited.
 */
export function FeedbackPage() {
  const { session } = useOfficeSession();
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
      setError(feedbackFailure(failure));
    }
  }, [session, state]);

  useEffect(() => { void load(); }, [load]);

  const keep = (entry: FeedbackEntryView) => {
    setSelected(entry);
    setEntries((current) => (current ?? []).map((row) => (row.id === entry.id ? entry : row)));
  };

  const move = async (next: FeedbackStateValue) => {
    if (!session || !selected) {
      return;
    }
    setBusy(true);
    try {
      keep(await api.adminSetFeedbackState(session.token, selected.id, next));
      setNotice(`Feedback marcado como ${feedbackStateLabel[next][1].toLowerCase()}.`);
    } catch (failure) {
      setNotice(feedbackFailure(failure));
    } finally {
      setBusy(false);
    }
  };

  const addNote = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!session || !selected || note.trim().length === 0) {
      return;
    }
    setBusy(true);
    try {
      keep(await api.adminAddFeedbackNote(session.token, selected.id, note));
      setNote('');
      setNotice('Nota salva.');
    } catch (failure) {
      setNotice(feedbackFailure(failure));
    } finally {
      setBusy(false);
    }
  };

  const shown = entries === null ? 'Carregando…' : `${entries.length} ${entries.length === 1 ? 'mensagem' : 'mensagens'}`;

  return (
    <div className="space-y-4">
      <PageHeader title="Feedback" description={shown} />
      {error ? <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{error}</p> : null}
      {notice ? <p role="status" className="rounded-lg border border-border bg-card p-3 text-sm" data-testid="feedback-notice">{notice}</p> : null}
      <FilterBar label="Filtro de feedback" onApply={() => { void load(); }}>
        <FilterField label="Situação">
          {(id) => (
            <Select id={id} className="h-9" value={state} onChange={(event) => setState(event.target.value as typeof state)}>
              <option value="">Todas</option>
              {Object.entries(feedbackStateLabel).map(([value, [, label]]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </Select>
          )}
        </FilterField>
        <Button type="submit" variant="secondary" size="sm" className="h-9">Atualizar</Button>
      </FilterBar>
      <DataTable
        caption="Feedback dos clientes"
        columns={columns}
        rows={entries ?? []}
        rowKey={(entry) => entry.id}
        rowTestId={(entry) => `feedback-row-${entry.id}`}
        onRowSelect={(entry) => { setNotice(null); setNote(''); setSelected(entry); }}
        selectedKey={selected?.id ?? null}
        testId="feedback-table"
        empty={{
          icon: <MessageSquare />,
          title: 'Nenhuma mensagem',
          description: entries === null ? 'Carregando…' : 'Nada nesta situação. Troque o filtro para ver as outras.',
        }}
      />
      <DetailDrawer
        open={selected !== null}
        onClose={() => setSelected(null)}
        title={selected ? feedbackCategoryLabel[selected.category] : ''}
        subtitle={selected ? when(selected.sentAt) : undefined}
        testId="feedback-detail"
      >
        {selected ? (
          <div className="space-y-6">
            <StatusBadge tone={feedbackStateLabel[selected.state][0]} testId="feedback-state">
              {feedbackStateLabel[selected.state][1]}
            </StatusBadge>
            <p className="whitespace-pre-wrap rounded-lg border border-border bg-card p-3 text-sm">{selected.message}</p>
            <Facts
              items={[
                { label: 'Nota', value: stars(selected.stars) },
                { label: 'Responder para', value: selected.contactEmail ?? (selected.allowContact ? 'Conta excluída' : 'Não quer contato') },
                { label: 'Atualizada em', value: when(selected.updatedAt) },
              ]}
            />
            <div className="flex flex-wrap gap-2">
              {moves.filter((option) => option.state !== selected.state).map((option) => (
                <Button key={option.state} variant="secondary" size="sm" disabled={busy} onClick={() => { void move(option.state); }}>
                  {option.label}
                </Button>
              ))}
            </div>
            <section aria-labelledby="feedback-notes" className="space-y-3">
              <h3 id="feedback-notes" className="text-sm font-semibold">Notas internas</h3>
              {selected.notes.length === 0 ? <p className="text-sm text-muted">Nenhuma nota ainda.</p> : (
                <ol className="space-y-2" data-testid="feedback-notes">
                  {selected.notes.map((entry) => (
                    <li key={entry.id} className="rounded-lg border border-border p-3 text-sm">
                      <p className="whitespace-pre-wrap">{entry.body}</p>
                      <p className="mt-1 text-[11px] text-subtle">{`${entry.operatorEmail ?? 'Operador removido'} · ${when(entry.createdAt)}`}</p>
                    </li>
                  ))}
                </ol>
              )}
              <form onSubmit={(event) => { void addNote(event); }} className="space-y-2">
                <label htmlFor="feedback-note" className="text-sm font-medium">Nova nota</label>
                <Textarea id="feedback-note" value={note} maxLength={1000} onChange={(event) => setNote(event.target.value)} />
                <div className="flex justify-end">
                  <Button type="submit" size="sm" disabled={busy || note.trim().length === 0}>Adicionar nota</Button>
                </div>
              </form>
            </section>
          </div>
        ) : null}
      </DetailDrawer>
    </div>
  );
}

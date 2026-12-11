import {
  type FormEvent, useCallback, useEffect, useState,
} from 'react';
import {
  Button, ConfirmDialog, Field, PageHeader, StatusBadge, Tabs, Textarea, Input,
} from '@x-nurse/ui';
import {
  ApiFailure, type LegalDocumentView, type LegalKindValue,
} from '@x-nurse/contracts';
import { api } from '../api';
import { useOfficeSession } from '../session';

const kindLabel: Record<LegalKindValue, string> = { terms: 'Termos de uso', privacy: 'Política de privacidade' };

/** The Portuguese message for a refused terms call. */
export function legalFailure(failure: unknown): string {
  const code = failure instanceof ApiFailure ? failure.code : 'unexpected';
  const messages: Record<string, string> = {
    role_denied: 'Só o super admin publica termos e privacidade.',
    session_ended: 'Sua sessão terminou. Entre de novo.',
    validation_failed: 'Os dois textos precisam de pelo menos 20 caracteres.',
  };
  return messages[code] ?? 'Não foi possível concluir. Tente de novo.';
}

function when(value: string): string {
  return new Date(value).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

/**
 * Terms of use and privacy policy (003/FR-024). The super admin starts from the current text,
 * edits both languages, and publishes a new version; every customer then has to accept it
 * before using the app again. Published versions never change.
 */
export function LegalPage() {
  const { session } = useOfficeSession();
  const [kind, setKind] = useState<LegalKindValue>('terms');
  const [documents, setDocuments] = useState<LegalDocumentView[] | null>(null);
  const [bodyPt, setBodyPt] = useState('');
  const [bodyEn, setBodyEn] = useState('');
  const [changeNote, setChangeNote] = useState('');
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const versions = (documents ?? []).filter((entry) => entry.kind === kind);
  const current = versions[0] ?? null;

  const load = useCallback(async () => {
    if (!session) {
      return;
    }
    try {
      setDocuments(await api.adminLegal(session.token));
    } catch (failure) {
      setDocuments([]);
      setProblem(legalFailure(failure));
    }
  }, [session]);

  useEffect(() => { void load(); }, [load]);

  // Each tab starts from the current text of its document.
  const currentPt = current?.bodyPt ?? '';
  const currentEn = current?.bodyEn ?? '';
  useEffect(() => {
    setBodyPt(currentPt);
    setBodyEn(currentEn);
    setChangeNote('');
  }, [currentPt, currentEn, kind]);

  const review = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setProblem(null);
    setAsking(true);
  };

  const publish = async () => {
    if (!session) {
      return;
    }
    setBusy(true);
    try {
      const next = await api.adminPublishLegal(session.token, kind, {
        bodyPt, bodyEn, changeNote: changeNote.trim() === '' ? null : changeNote,
      });
      setDocuments(next);
      const version = next.find((entry) => entry.kind === kind)?.version ?? 0;
      setNotice(`${kindLabel[kind]} publicados como versão ${version}. Clientes aceitam no próximo acesso.`);
    } catch (failure) {
      setProblem(legalFailure(failure));
    } finally {
      setAsking(false);
      setBusy(false);
    }
  };

  const changed = current === null
    || bodyPt.trim() !== current.bodyPt
    || bodyEn.trim() !== current.bodyEn;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Termos e privacidade"
        description="Cada publicação cria uma versão nova. Clientes precisam aceitá-la para continuar usando o app."
      />
      <Tabs
        label="Documento"
        value={kind}
        onChange={(value) => { setKind(value); setNotice(null); setProblem(null); }}
        tabs={[{ id: 'terms', label: 'Termos de uso' }, { id: 'privacy', label: 'Privacidade' }]}
      />
      {notice ? <p role="status" data-testid="legal-notice" className="rounded-lg border border-success/30 bg-success/10 p-3 text-sm">{notice}</p> : null}
      {problem ? <p role="alert" data-testid="legal-problem" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{problem}</p> : null}
      {documents === null ? <p className="text-sm text-muted">Carregando versões…</p> : (
      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <form onSubmit={review} className="space-y-4 rounded-xl border border-border bg-card p-4">
          <p className="text-sm text-muted" data-testid="legal-current">
            {current
              ? `Versão atual: ${current.version}, publicada em ${when(current.publishedAt)}.`
              : 'Nenhuma versão publicada ainda.'}
          </p>
          <Field label="Texto em português">
            {(id) => <Textarea id={id} lang="pt" rows={12} required minLength={20} value={bodyPt} onChange={(event) => setBodyPt(event.target.value)} />}
          </Field>
          <Field label="Texto em inglês">
            {(id) => <Textarea id={id} lang="en" rows={12} required minLength={20} value={bodyEn} onChange={(event) => setBodyEn(event.target.value)} />}
          </Field>
          <Field label="Resumo da mudança" hint="Opcional. Aparece para o cliente no aviso de aceite.">
            {(id) => (
              <Input
                id={id}
                maxLength={500}
                value={changeNote}
                onChange={(event) => setChangeNote(event.target.value)}
              />
            )}
          </Field>
          <div className="flex justify-end">
            <Button type="submit" disabled={busy || !changed}>Publicar nova versão</Button>
          </div>
        </form>
        <section aria-labelledby="legal-history" className="space-y-2">
          <h2 id="legal-history" className="text-sm font-semibold">Versões publicadas</h2>
          {versions.length === 0 ? <p className="text-sm text-muted">Nenhuma versão.</p> : (
            <ol className="space-y-2" data-testid="legal-history-list">
              {versions.map((entry, index) => (
                <li key={entry.version} className="space-y-1 rounded-lg border border-border p-3 text-sm">
                  <span className="flex items-center justify-between gap-2">
                    <span className="font-medium">{`Versão ${entry.version}`}</span>
                    {index === 0 ? <StatusBadge tone="success">Atual</StatusBadge> : null}
                  </span>
                  <span className="block text-[11px] text-subtle">{`${when(entry.publishedAt)} · ${entry.publishedByEmail ?? 'Operador removido'}`}</span>
                  <span className="block text-[11px] text-subtle">{`${entry.acceptances} ${entry.acceptances === 1 ? 'aceite' : 'aceites'}`}</span>
                  {entry.changeNote ? <span className="block text-muted">{entry.changeNote}</span> : null}
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
      )}
      <ConfirmDialog
        open={asking}
        title={`Publicar ${kindLabel[kind].toLowerCase()}?`}
        description="A versão nova vale na hora. Todo cliente vai precisar aceitá-la antes de continuar usando o app. Versões publicadas não podem ser editadas."
        confirmLabel="Publicar"
        busy={busy}
        onConfirm={() => { void publish(); }}
        onCancel={() => setAsking(false)}
      />
    </div>
  );
}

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
import { useLanguage, type OfficeLanguage } from '../language';
import { useOfficeSession } from '../session';
import { DeskSkeleton } from '../load-state';

const kindLabel: Record<OfficeLanguage, Record<LegalKindValue, string>> = {
  pt: { terms: 'Termos de uso', privacy: 'Política de privacidade' },
  en: { terms: 'Terms of use', privacy: 'Privacy policy' },
};

/** The message for a refused terms call, in the interface language. */
export function legalFailure(
  failure: unknown,
  t: (pt: string, en: string) => string,
): string {
  const code = failure instanceof ApiFailure ? failure.code : 'unexpected';
  const messages: Record<string, string> = {
    role_denied: t('Só o super admin publica termos e privacidade.', 'Only the super admin publishes terms and privacy.'),
    session_ended: t('Sua sessão terminou. Entre de novo.', 'Your session ended. Sign in again.'),
    validation_failed: t('Os dois textos precisam de pelo menos 20 caracteres.', 'Both texts need at least 20 characters.'),
  };
  return messages[code] ?? t('Não foi possível concluir. Tente de novo.', 'It did not work. Try again.');
}

function when(value: string, language: OfficeLanguage): string {
  return new Date(value).toLocaleString(language === 'en' ? 'en-US' : 'pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

/**
 * Terms of use and privacy policy (003/FR-024). The super admin starts from the current text,
 * edits both languages, and publishes a new version; every customer then has to accept it
 * before using the app again. Published versions never change.
 */
export function LegalPage() {
  const { session } = useOfficeSession();
  const { language, t } = useLanguage();
  const [kind, setKind] = useState<LegalKindValue>('terms');
  const [documents, setDocuments] = useState<LegalDocumentView[] | null>(null);
  const [bodyPt, setBodyPt] = useState('');
  const [bodyEn, setBodyEn] = useState('');
  const [changeNote, setChangeNote] = useState('');
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [sitePending, setSitePending] = useState(false);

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
      setProblem(legalFailure(failure, t));
    }
  }, [session, t]);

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
      setDocuments(next.documents);
      // 002/FR-024: without the site's confirmation the version stays and the screen reads
      // the update as pending until a retry succeeds.
      if (next.siteRefresh === 'pending') {
        setSitePending(true);
        setNotice(null);
      } else {
        setSitePending(false);
        const version = next.documents.find((entry) => entry.kind === kind)?.version ?? 0;
        setNotice(t(
          `${kindLabel[language][kind]} publicados como versão ${version}. Clientes aceitam no próximo acesso.`,
          `${kindLabel[language][kind]} published as version ${version}. Customers accept it on their next visit.`,
        ));
      }
    } catch (failure) {
      setProblem(legalFailure(failure, t));
    } finally {
      setAsking(false);
      setBusy(false);
    }
  };

  // The pending notice polls the queue read; success shows as soon as a retry clears the scope.
  useEffect(() => {
    if (!sitePending || !session) {
      return undefined;
    }
    const scope = `legal:${kind}`;
    const timer = window.setInterval(() => {
      void api.adminSiteRefresh(session.token).then((status) => {
        if (!status.scopes.includes(scope)) {
          setSitePending(false);
          setNotice(t('Site atualizado. A nova versão está no ar.', 'Site updated. The new version is live.'));
        }
      }, () => undefined);
    }, 2_000);
    return () => window.clearInterval(timer);
  }, [sitePending, session, kind, t]);

  const changed = current === null
    || bodyPt.trim() !== current.bodyPt
    || bodyEn.trim() !== current.bodyEn;

  return (
    <div className="space-y-4">
      <PageHeader
        title={t('Termos e privacidade', 'Terms and privacy')}
        description={t('Cada publicação cria uma versão nova. Clientes precisam aceitá-la para continuar usando o app.', 'Each publish creates a new version. Customers must accept it to keep using the app.')}
      />
      <Tabs
        label={t('Documento', 'Document')}
        value={kind}
        onChange={(value) => { setKind(value); setNotice(null); setProblem(null); }}
        tabs={[{ id: 'terms', label: kindLabel[language].terms }, { id: 'privacy', label: kindLabel[language].privacy }]}
      />
      {notice ? <p role="status" data-testid="legal-notice" className="rounded-lg border border-success/30 bg-success/10 p-3 text-sm">{notice}</p> : null}
      {sitePending ? (
        <p role="alert" data-testid="site-refresh-pending" className="rounded-lg border border-warning/30 bg-warning/10 p-3 text-sm text-warning">
          {t(
            'Atualização do site pendente: a tela avisa quando a próxima tentativa confirmar.',
            'Site update pending: the screen announces when the next attempt confirms.',
          )}
        </p>
      ) : null}
      {problem ? <p role="alert" data-testid="legal-problem" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{problem}</p> : null}
      {documents === null ? <DeskSkeleton label={t('Carregando versões', 'Loading versions')} /> : (
      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <form onSubmit={review} className="space-y-4 rounded-xl border border-border bg-card p-4">
          <p className="text-sm text-muted" data-testid="legal-current">
            {current
              ? t(`Versão atual: ${current.version}, publicada em ${when(current.publishedAt, language)}.`, `Current version: ${current.version}, published on ${when(current.publishedAt, language)}.`)
              : t('Nenhuma versão publicada ainda.', 'No version published yet.')}
          </p>
          <Field label={t('Texto em português', 'Portuguese text')}>
            {(id) => <Textarea id={id} lang="pt" rows={12} required minLength={20} value={bodyPt} onChange={(event) => setBodyPt(event.target.value)} />}
          </Field>
          <Field label={t('Texto em inglês', 'English text')}>
            {(id) => <Textarea id={id} lang="en" rows={12} required minLength={20} value={bodyEn} onChange={(event) => setBodyEn(event.target.value)} />}
          </Field>
          <Field label={t('Resumo da mudança', 'Change summary')} hint={t('Opcional. Aparece para o cliente no aviso de aceite.', 'Optional. Shown to the customer in the acceptance notice.')}>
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
            <Button type="submit" disabled={busy || !changed}>{t('Publicar nova versão', 'Publish new version')}</Button>
          </div>
        </form>
        <section aria-labelledby="legal-history" className="space-y-2">
          <h2 id="legal-history" className="text-sm font-semibold">{t('Versões publicadas', 'Published versions')}</h2>
          {versions.length === 0 ? <p className="text-sm text-muted">{t('Nenhuma versão.', 'No version yet.')}</p> : (
            <ol className="space-y-2" data-testid="legal-history-list">
              {versions.map((entry, index) => (
                <li key={entry.version} className="space-y-1 rounded-lg border border-border p-3 text-sm">
                  <span className="flex items-center justify-between gap-2">
                    <span className="font-medium">{t(`Versão ${entry.version}`, `Version ${entry.version}`)}</span>
                    {index === 0 ? <StatusBadge tone="success">{t('Atual', 'Current')}</StatusBadge> : null}
                  </span>
                  <span className="block text-[11px] text-subtle">{`${when(entry.publishedAt, language)} · ${entry.publishedByEmail ?? t('Operador removido', 'Removed operator')}`}</span>
                  <span className="block text-[11px] text-subtle">{`${entry.acceptances} ${entry.acceptances === 1 ? t('aceite', 'acceptance') : t('aceites', 'acceptances')}`}</span>
                  <span className="block text-muted">{entry.changeNote || t('Sem resumo da mudança', 'No change summary')}</span>
                  {index === 0 && current ? (
                    <>
                      <span className="block whitespace-normal">{current.bodyPt}</span>
                      <span className="block whitespace-normal" lang="en">{current.bodyEn}</span>
                    </>
                  ) : null}
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
      )}
      <ConfirmDialog
        open={asking}
        title={t(`Publicar ${kindLabel[language][kind].toLowerCase()}?`, `Publish ${kindLabel[language][kind].toLowerCase()}?`)}
        description={t('A versão nova vale na hora. Todo cliente vai precisar aceitá-la antes de continuar usando o app. Versões publicadas não podem ser editadas.', 'The new version takes effect immediately. Every customer must accept it before continuing to use the app. Published versions cannot be edited.')}
        confirmLabel={t('Publicar', 'Publish')}
        busy={busy}
        onConfirm={() => { void publish(); }}
        onCancel={() => setAsking(false)}
      />
    </div>
  );
}

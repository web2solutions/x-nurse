import {
  type ReactNode, useCallback, useEffect, useRef, useState,
} from 'react';
import { Scale } from 'lucide-react';
import { Button, Logo } from '@x-nurse/ui';
import type { LegalDocumentView } from '@x-nurse/contracts';
import { api } from './api';
import { PageSkeleton } from './skeletons';
import { say, spoken } from './say';

const titles: Record<LegalDocumentView['kind'], string> = spoken({
  terms: 'Termos de uso',
  privacy: 'Política de privacidade',
});

type GateState =
  | { status: 'checking' }
  | { status: 'failed' }
  | { status: 'pending'; documents: LegalDocumentView[] }
  | { status: 'clear' };

/**
 * Blocks the signed-in app until the account accepts the current terms of use and privacy
 * policy (003/FR-024; 001 "Legal acceptance"). A version published after the last acceptance
 * brings the person here; the acceptance is stored per version. If the check fails, the app
 * stays closed and offers a retry, so no one skips a new version by a network error.
 */
export function LegalGate({
  token, onSignOut, children,
}: { token: string; onSignOut: () => void; children: ReactNode }) {
  const [state, setState] = useState<GateState>({ status: 'checking' });
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  // The access credential renews every few minutes; the check runs once per page load and
  // never unmounts the app on a renewal.
  const tokenRef = useRef(token);
  tokenRef.current = token;

  const check = useCallback(async () => {
    setState({ status: 'checking' });
    try {
      const documents = await api.legalPending(tokenRef.current);
      setState(documents.length === 0 ? { status: 'clear' } : { status: 'pending', documents });
    } catch {
      setState({ status: 'failed' });
    }
  }, []);

  useEffect(() => { void check(); }, [check]);

  if (state.status === 'clear') {
    return children;
  }
  if (state.status === 'checking') {
    return <PageSkeleton />;
  }

  const accept = async (documents: LegalDocumentView[]) => {
    setBusy(true);
    try {
      // One version at a time, so each acceptance row names exactly what was shown.
      const left = await documents.reduce<Promise<LegalDocumentView[]>>(
        async (previous, document) => {
          await previous;
          return api.acceptLegal(tokenRef.current, document.kind, document.version);
        },
        Promise.resolve(documents),
      );
      setState(left.length === 0 ? { status: 'clear' } : { status: 'pending', documents: left });
      setAgreed(false);
    } catch {
      // A version replaced while the person read it: show the newest texts.
      await check();
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="min-h-dvh bg-background px-4 py-10 text-foreground">
      <div className="mx-auto max-w-2xl space-y-6">
        <Logo />
        {state.status === 'failed' ? (
          <div role="alert" className="space-y-3 rounded-xl border border-danger/30 bg-danger/10 p-4 text-sm">
            <p className="font-medium">{say('Não conseguimos conferir os termos agora.')}</p>
            <Button onClick={() => { void check(); }}>{say('Tentar de novo')}</Button>
          </div>
        ) : (
          <section aria-labelledby="legal-gate-title" className="space-y-5" data-testid="legal-gate">
            <header className="space-y-1">
              <h1 id="legal-gate-title" className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
                <Scale className="size-6 text-primary" aria-hidden />
                {say('Atualizamos nossos termos')}
              </h1>
              <p className="text-sm text-muted">{say('Leia e aceite para continuar usando o x-nurse.')}</p>
            </header>
            {state.documents.map((document) => (
              <article key={document.kind} aria-labelledby={`legal-${document.kind}`} className="space-y-2 rounded-xl border border-border bg-card p-4">
                <h2 id={`legal-${document.kind}`} className="font-semibold">
                  {`${say(titles[document.kind])} · ${say('versão')} ${document.version}`}
                </h2>
                {document.changeNote ? <p className="text-sm text-muted">{`${say('O que mudou:')} ${document.changeNote}`}</p> : null}
                <div tabIndex={0} className="max-h-64 overflow-y-auto whitespace-pre-wrap rounded-lg border border-border p-3 text-sm leading-relaxed" data-testid={`legal-text-${document.kind}`}>
                  {document.bodyPt}
                </div>
              </article>
            ))}
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" checked={agreed} onChange={(event) => setAgreed(event.target.checked)} className="mt-0.5 size-4 accent-[var(--color-primary)]" />
              <span>{say('Li e aceito as versões acima.')}</span>
            </label>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Button variant="ghost" onClick={onSignOut}>{say('Sair')}</Button>
              <Button disabled={!agreed || busy} onClick={() => { void accept(state.documents); }}>
                {say('Aceitar e continuar')}
              </Button>
            </div>
          </section>
        )}
      </div>
    </main>
  );
}

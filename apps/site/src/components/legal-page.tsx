import type { ReactNode } from 'react';
import { Badge, PageHeader } from '@x-nurse/ui';

/**
 * Shared shell for the legal pages (005/FR-015). The backoffice does not publish a versioned
 * document yet, so these pages are explicit preliminary drafts: generic content, no company,
 * jurisdiction, or liability claims. Marked for owner review before launch.
 */
export function LegalPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-10 lg:px-8" data-design="public-legal">
      <PageHeader
        eyebrow="Legal"
        title={title}
        actions={<Badge variant="warning">Rascunho preliminar · em revisão</Badge>}
      />
      <p className="mt-2 text-sm text-muted">Versão preliminar · dezembro de 2026. O documento oficial será publicado aqui antes do lançamento.</p>
      <article className="public-surface public-reading mt-8 space-y-8 p-6 sm:p-8 [&_h2]:text-lg [&_h2]:font-semibold [&_p]:mt-2 [&_p]:text-muted">
        {children}
      </article>
    </main>
  );
}

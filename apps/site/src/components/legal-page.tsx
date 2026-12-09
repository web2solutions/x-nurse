import {
  Children, cloneElement, isValidElement, type ReactNode,
} from 'react';
import { Badge, PageHeader } from '@x-nurse/ui';
import { FileCheck2, LockKeyhole } from 'lucide-react';

/**
 * Shared shell for the legal pages (005/FR-015). The backoffice does not publish a versioned
 * document yet, so these pages are explicit preliminary drafts: generic content, no company,
 * jurisdiction, or liability claims. Marked for owner review before launch.
 */
export function LegalPage({ title, children }: { title: string; children: ReactNode }) {
  const sections = Children.toArray(children).filter(
    isValidElement<{ children?: ReactNode; id?: string; className?: string }>,
  );
  const Icon = title === 'Política de privacidade' ? LockKeyhole : FileCheck2;
  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-10 lg:px-8" data-design="public-legal">
      <PageHeader
        eyebrow="Legal"
        title={title}
        actions={<Badge variant="warning">Rascunho preliminar · em revisão</Badge>}
      />
      <p className="mt-2 text-sm text-muted">Versão preliminar · dezembro de 2026. O documento oficial será publicado aqui antes do lançamento.</p>
      <div className="public-surface mt-6 flex items-center gap-5 p-5">
        <span className="rounded-2xl border border-primary/30 bg-primary/10 p-4"><Icon className="size-9 text-primary" aria-hidden /></span>
        <div><p className="public-kicker">Leitura por assunto</p><p className="mt-2 text-sm text-muted">Consulte o documento completo ou vá direto ao trecho que procura.</p></div>
      </div>
      <details className="mt-6 rounded-xl border border-border p-4" open>
        <summary className="cursor-pointer text-sm font-semibold">Nesta página</summary>
        <nav aria-label="Seções do documento" className="mt-4 grid gap-2 text-sm">
          {sections.map((section, index) => {
            const heading = Children.toArray(section.props.children).find((child) => isValidElement(child) && child.type === 'h2');
            return isValidElement<{ children: ReactNode }>(heading) ? <a key={section.key ?? index} href={`#secao-${index + 1}`} className="rounded-lg px-3 py-2 text-muted hover:bg-elevated hover:text-primary">{heading.props.children}</a> : null;
          })}
        </nav>
      </details>
      <article className="public-surface public-reading mt-8 space-y-8 p-6 sm:p-8 [&_h2]:text-lg [&_h2]:font-semibold [&_p]:mt-2 [&_p]:text-muted">
        {sections.map((section, index) => cloneElement(section, { id: `secao-${index + 1}`, className: 'scroll-mt-24' }))}
      </article>
    </main>
  );
}

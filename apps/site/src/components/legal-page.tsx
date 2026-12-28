import {
  Children, cloneElement, isValidElement, type ReactNode,
} from 'react';
import { Badge, PageHeader } from '@x-nurse/ui';
import { FileCheck2, LockKeyhole } from 'lucide-react';
import type { LegalDocumentView } from '@x-nurse/contracts';
import type { Locale } from '@x-nurse/i18n';
import { siteDate, siteSay } from '../lib/site-say';
import { catalog } from '../lib/catalog';

/** The version the backoffice published for a kind, when there is one (005/FR-015). */
export async function publishedLegal(kind: LegalDocumentView['kind']): Promise<LegalDocumentView | null> {
  const documents = await catalog.publicLegal().catch(() => [] as LegalDocumentView[]);
  return documents.find((document) => document.kind === kind) ?? null;
}

const publishedDate = (iso: string, locale: Locale) => siteDate(locale, new Date(iso), { timeZone: 'UTC' });

/**
 * The backoffice-published version of a legal document (005/FR-015): the body the operator
 * wrote, as paragraphs, with its version and publication date. Replaces the preliminary draft
 * the moment a version exists.
 */
export function PublishedLegalPage({ title, document, locale = 'pt' }: {
  title: string;
  document: LegalDocumentView;
  locale?: Locale;
}) {
  const Icon = title === siteSay(locale, 'Política de privacidade') ? LockKeyhole : FileCheck2;
  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-10 lg:px-8" data-design="public-legal">
      <PageHeader
        eyebrow={siteSay(locale, 'Legal')}
        title={title}
        actions={<Badge variant="secondary">{`Versão ${document.version}`}</Badge>}
      />
      <p className="mt-2 text-sm text-muted">{`${siteSay(locale, 'Publicada em')} ${publishedDate(document.publishedAt, locale)}. ${siteSay(locale, 'A versão vigente é sempre a desta página.')}`}</p>
      <div className="public-surface mt-6 flex items-center gap-5 p-5">
        <span className="rounded-2xl border border-primary/30 bg-primary/10 p-4"><Icon className="size-9 text-primary" aria-hidden /></span>
        <div><p className="public-kicker">{siteSay(locale, 'Documento vigente')}</p><p className="mt-2 text-sm text-muted">{siteSay(locale, 'Texto oficial publicado pela equipe.')}</p></div>
      </div>
      <article className="public-surface public-reading mt-8 space-y-4 p-6 sm:p-8 [&_p]:text-muted">
        {document.bodyPt.split(/\n{2,}/u).map((paragraph) => <p key={paragraph.slice(0, 40)}>{paragraph}</p>)}
      </article>
    </main>
  );
}

/**
 * Shared shell for the legal pages (005/FR-015). The backoffice does not publish a versioned
 * document yet, so these pages are explicit preliminary drafts: generic content, no company,
 * jurisdiction, or liability claims. Marked for owner review before launch.
 */
export function LegalPage({ title, children, locale = 'pt' }: { title: string; children: ReactNode; locale?: Locale }) {
  const sections = Children.toArray(children).filter(
    isValidElement<{ children?: ReactNode; id?: string; className?: string }>,
  );
  const Icon = title === siteSay(locale, 'Política de privacidade') ? LockKeyhole : FileCheck2;
  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-10 lg:px-8" data-design="public-legal">
      <PageHeader
        eyebrow={siteSay(locale, 'Legal')}
        title={title}
        actions={<Badge variant="warning">{siteSay(locale, 'Rascunho preliminar · em revisão')}</Badge>}
      />
      <p className="mt-2 text-sm text-muted">{siteSay(locale, 'Versão preliminar · dezembro de 2026. O documento oficial será publicado aqui antes do lançamento.')}</p>
      <div className="public-surface mt-6 flex items-center gap-5 p-5">
        <span className="rounded-2xl border border-primary/30 bg-primary/10 p-4"><Icon className="size-9 text-primary" aria-hidden /></span>
        <div><p className="public-kicker">{siteSay(locale, 'Leitura por assunto')}</p><p className="mt-2 text-sm text-muted">{siteSay(locale, 'Consulte o documento completo ou vá direto ao trecho que procura.')}</p></div>
      </div>
      <details className="mt-6 rounded-xl border border-border p-4" open>
        <summary className="cursor-pointer text-sm font-semibold">{siteSay(locale, 'Nesta página')}</summary>
        <nav aria-label={siteSay(locale, 'Seções do documento')} className="mt-4 grid gap-2 text-sm">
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

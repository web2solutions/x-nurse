import type { Locale } from '@x-nurse/i18n';
import type { ReactNode } from 'react';
import { PageHeader } from '@x-nurse/ui';
import Link from './page-link';
import { requestLocale } from '../lib/site-request-locale';
import { siteSay } from '../lib/site-say';
import SiteLocale from '../lib/site-locale';

export type ArticleSection = { id: string; title: string; body: ReactNode };

/** Shared article layout for the guide pages: side index on wide screens, numbered sections. */
export async function GuideArticle({
  eyebrow, title, description, sections, design,
}: {
  eyebrow: string; title: string; description: string; sections: ArticleSection[]; design: string;
}) {
  const locale = await requestLocale();

  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-10 lg:px-8" data-design={design}>
      <PageHeader
        eyebrow={siteSay(locale, eyebrow)}
        title={siteSay(locale, title)}
        description={siteSay(locale, description)}
      />
      <div className="mt-8 grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[220px_minmax(0,1fr)]">
        <nav aria-label={siteSay(locale, 'Nesta página')} className="h-fit lg:sticky lg:top-24">
          <p className="mb-2 text-xs font-medium uppercase tracking-wider text-muted">{siteSay(locale, 'Nesta página')}</p>
          <ol className="flex flex-wrap gap-1.5 text-sm lg:flex-col lg:gap-0.5">
            {sections.map((s, i) => (
              <li key={s.id}><a href={`#${s.id}`} className="block rounded-lg px-3 py-1.5 text-muted hover:bg-elevated hover:text-foreground"><span className="mr-2 font-mono text-xs text-primary">{i + 1}</span>{siteSay(locale, s.title)}</a></li>
            ))}
          </ol>
        </nav>
        <article className="min-w-0 space-y-12">
          {sections.map((s, i) => (
            <section key={s.id} id={s.id} aria-labelledby={`${s.id}-t`} className="scroll-mt-28">
              <h2 id={`${s.id}-t`} className="public-display flex items-baseline gap-3 text-xl font-semibold sm:text-2xl"><span className="font-mono text-sm text-primary">{String(i + 1).padStart(2, '0')}</span>{siteSay(locale, s.title)}</h2>
              <div className="mt-4 space-y-4 text-sm leading-relaxed text-muted [&_strong]:text-foreground">{s.body}</div>
            </section>
          ))}
        </article>
      </div>
    </main>
  );
}

/** Inline link to a glossary term. */
export function Term({
  id, children, locale,
}: { id: string; children: ReactNode; locale: Locale }) {
  return <Link href={`${SiteLocale.publicPath(locale, '/glossario')}#${id}`} className="text-foreground underline decoration-primary/50 decoration-dotted underline-offset-4 hover:text-primary">{children}</Link>;
}

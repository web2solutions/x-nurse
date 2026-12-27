import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ExternalLink } from 'lucide-react';
import { PageHeader } from '@x-nurse/ui';
import type { Locale } from '@x-nurse/i18n';
import { requestLocale } from '../../lib/site-request-locale';
import { siteDate, siteSay } from '../../lib/site-say';
import { pageMeta } from '../../lib/seo';
import { publishedNews } from '../../lib/editorial';

export const dynamic = 'force-dynamic';
export async function generateMetadata(): Promise<Metadata> {
  const locale = await requestLocale();

  return pageMeta(siteSay(locale, 'Notícias'), '/noticias', siteSay(locale, 'Notícias acompanhadas pela equipe, com fonte e link para a publicação original.'));
}

const dateLabel = (iso: string, locale: Locale): string => {
  const date = new Date(`${iso}T12:00:00Z`);
  return Number.isNaN(date.getTime()) ? iso : siteDate(locale, date, { timeZone: 'UTC' });
};

/**
 * The public news feed (005/FR-012, AC-012.1): title, date, source and summary, newest first,
 * with a link to the destination. Scheduled news only appears when its time arrives (the API
 * applies `visible_from`). With nothing published the page leaves the navigation and the
 * sitemap and its address answers not-found (005/FR-002).
 */
export default async function Page() {
  const locale = await requestLocale();

  const news = await publishedNews();
  if (news.length === 0) notFound();
  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-10 lg:px-8" data-design="public-news">
      <PageHeader eyebrow={siteSay(locale, 'Notícias')} title={siteSay(locale, 'Notícias')} description={siteSay(locale, 'O que a equipe acompanha, com a fonte de cada item.')} />
      <ol className="mt-8 space-y-4">
        {news.map((item) => (
          <li key={item.slug} className="public-surface p-5">
            <p className="text-xs text-muted">
              <time dateTime={item.date}>{dateLabel(item.date, locale)}</time>
              {item.source ? <> · {item.source}</> : null}
            </p>
            <h2 className="public-display mt-2 text-lg font-semibold">{item.title}</h2>
            {item.summary ? <p className="mt-2 text-sm leading-relaxed text-muted">{item.summary}</p> : null}
            {item.destination ? (
              <p className="mt-3">
                <a href={item.destination} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 text-sm text-primary hover:underline">
                  {siteSay(locale, 'Ler na fonte')}<ExternalLink className="size-3.5" aria-hidden />
                </a>
              </p>
            ) : null}
          </li>
        ))}
      </ol>
    </main>
  );
}

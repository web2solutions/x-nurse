import type { Locale } from '@x-nurse/i18n';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ArrowRight } from 'lucide-react';
import Link from '../../components/page-link';
import { siteDate, siteSay } from '../../lib/site-say';
import { pageMeta } from '../../lib/seo';
import { DomainWheel } from '../../components/guides/domain-wheel';
import { publishedDomains } from '../../lib/domain-guides';
import { publishedArticles } from '../../lib/editorial';
import { requestLocale } from '../../lib/site-request-locale';
import SiteLocale from '../../lib/site-locale';

export const dynamic = 'force-dynamic';
export async function generateMetadata(): Promise<Metadata> {
  const locale = await requestLocale();

  return pageMeta('Guia', '/guia', siteSay(locale, 'Gire, toque e abra: peptídeos, esteroides, SARMs, suplementos, alimentos, treino e mais.'));
}

const dateLabel = (iso: string, locale: Locale): string => {
  const date = new Date(`${iso}T12:00:00Z`);
  return Number.isNaN(date.getTime()) ? iso : siteDate(locale, date, { timeZone: 'UTC' });
};

/**
 * The guide hub (005/FR-009, FR-028): every published domain, then the published articles. With
 * neither, the guide leaves the navigation and the sitemap and answers not-found (005/FR-002).
 */
export default async function Page() {
  const locale = await requestLocale();
  const [domainsRaw, articles] = await Promise.all([publishedDomains(), publishedArticles()]);
  const domains = domainsRaw.map((domain) => ({
    ...domain,
    href: SiteLocale.publicPath(locale, domain.href),
    list: SiteLocale.publicPath(locale, domain.list),
  }));
  if (domains.length === 0 && articles.length === 0) notFound();
  const guideHref = (path: string) => SiteLocale.publicPath(locale, path);
  return (
    <main className="pb-16" data-design="public-guide">
      <h1 className="public-display px-4 pt-8 text-center text-3xl sm:text-5xl">{siteSay(locale, 'O que você quer abrir?')}</h1>
      {domains.length > 0 ? <DomainWheel domains={domains} /> : null}
      <section className="mx-auto mt-16 max-w-7xl px-4 lg:px-8" aria-labelledby="leituras">
        <h2 id="leituras" className="public-display text-2xl sm:text-4xl">{siteSay(locale, 'Para ler e preparar')}</h2>
        <ol className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <li>
            <Link href={guideHref('/guia/reconstituicao')} className="public-surface-hover flex h-full flex-col rounded-2xl border border-border p-5 hover:bg-elevated/40">
              <h3 className="public-display text-lg font-semibold">{siteSay(locale, 'Reconstituição passo a passo')}</h3>
              <span className="mt-2 text-sm text-muted">{siteSay(locale, 'Pó, diluente e seringa, na ordem certa.')}</span>
              <span className="mt-auto inline-flex items-center gap-1 pt-4 text-sm text-primary">{siteSay(locale, 'Abrir')}<ArrowRight className="size-3.5" aria-hidden /></span>
            </Link>
          </li>
          {articles.map((article) => (
            <li key={article.slug}>
              <Link href={guideHref(`/guia/${article.slug}`)} className="public-surface-hover flex h-full flex-col rounded-2xl border border-border p-5 hover:bg-elevated/40">
                <span className="text-xs text-muted">{dateLabel(article.date, locale)}</span>
                <h3 className="public-display mt-2 text-lg font-semibold">{article.title}</h3>
                {article.summary ? <span className="mt-2 line-clamp-3 text-sm text-muted">{article.summary}</span> : null}
                <span className="mt-auto inline-flex items-center gap-1 pt-4 text-sm text-primary">{siteSay(locale, 'Ler artigo')}<ArrowRight className="size-3.5" aria-hidden /></span>
              </Link>
            </li>
          ))}
        </ol>
      </section>
    </main>
  );
}

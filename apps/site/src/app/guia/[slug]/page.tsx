import type { Locale } from '@x-nurse/i18n';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { PageHeader } from '@x-nurse/ui';
import Link from '../../../components/page-link';
import { siteDate, siteSay } from '../../../lib/site-say';
import {
  catalog, publicProductHref, type Product,
} from '../../../lib/catalog';
import { publishedArticles } from '../../../lib/editorial';
import { GuideRecommendations } from '../../../components/guide-recommendations';
import { pageMeta } from '../../../lib/seo';
import { requestLocale } from '../../../lib/site-request-locale';
import SiteLocale from '../../../lib/site-locale';

export const dynamic = 'force-dynamic';

type Params = { slug: string };

const findArticle = async (slug: string) => {
  // `/guia/reconstituicao` is the interactive tool's own route; it never shadows an article.
  if (slug === 'reconstituicao') return null;
  const articles = await publishedArticles();
  return articles.find((article) => article.slug === slug) ?? null;
};

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const article = await findArticle((await params).slug);
  if (!article) return {};
  return pageMeta(article.title, `/guia/${article.slug}`, article.summary);
}

const dateLabel = (iso: string, locale: Locale): string => {
  const date = new Date(`${iso}T12:00:00Z`);
  return Number.isNaN(date.getTime()) ? iso : siteDate(locale, date, { timeZone: 'UTC' });
};

/**
 * A published guide article (005/FR-009). The body is the operator's plain text, shown as
 * paragraphs; the products the editor related to the article appear as links (AC-009.1).
 * Related glossary terms stay out: the public snapshot carries their internal ids, and the
 * public read exposes only slugs, so no honest link can be built from them yet.
 */
export default async function Page({ params }: { params: Promise<Params> }) {
  const article = await findArticle((await params).slug);
  if (!article) notFound();
  const products = article.relatedProducts.length
    ? await catalog.publicProducts().catch(() => [] as Product[])
    : [];
  const recommendations = await catalog.publicArticleRecommendations(article.slug);
  const related = article.relatedProducts
    .map((id) => products.find((product) => product.id === id))
    .filter((product): product is Product => Boolean(product));
  const locale = await requestLocale();
  const paragraphs = article.body.split(/\n{2,}/u).map((part) => part.trim()).filter(Boolean);
  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-10 lg:px-8" data-design="public-guide-article">
      <p>
        <Link href={SiteLocale.publicPath(locale, '/guia')} className="inline-flex items-center gap-1 text-sm text-muted hover:text-foreground">
          <ArrowLeft className="size-3.5" aria-hidden />{siteSay(locale, 'Guia')}
        </Link>
      </p>
      <div className="mt-4">
        <PageHeader
          eyebrow={dateLabel(article.date, locale)}
          title={article.title}
          description={article.summary}
        />
      </div>
      <article className="mt-8 space-y-4 text-sm leading-relaxed text-foreground">
        {paragraphs.map((paragraph) => <p key={paragraph.slice(0, 40)}>{paragraph}</p>)}
      </article>
      <div className="mt-8">
        <GuideRecommendations recommendations={recommendations} locale={locale} />
      </div>
      {related.length ? (
        <nav aria-label={siteSay(locale, 'Fichas relacionadas')} className="mt-10 rounded-2xl border border-border p-5">
          <h2 className="text-xs font-medium uppercase tracking-wider text-muted">{siteSay(locale, 'Fichas relacionadas')}</h2>
          <ul className="mt-3 flex flex-wrap gap-2">
            {related.map((product) => (
              <li key={product.id}>
                <Link href={publicProductHref(locale, product)} className="inline-flex rounded-full border border-border px-3 py-1.5 text-sm hover:bg-elevated">{product.name}</Link>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}
    </main>
  );
}

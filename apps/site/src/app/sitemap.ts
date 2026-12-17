import type { MetadataRoute } from 'next';
import type { StackSummary } from '@x-nurse/contracts';
import {
  catalog, productHref, publishedSections, sectionOf, type Product,
} from '../lib/catalog';
import { publishedDomains } from '../lib/domain-guides';
import { publishedArticles, publishedNews } from '../lib/editorial';

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://127.0.0.1:3100';

export const dynamic = 'force-dynamic';

/**
 * The training entries come from the API: a program or exercise only appears once the launch
 * switch is on and the page carries operator-confirmed fields (007/FR-009).
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const training = await catalog.publicTrainingSitemap().catch(() => []);
  const nutrition = await catalog.publicNutritionSitemap().catch(() => []);
  // 005/FR-002: a catalog list with no published item is left out of the page list.
  const catalogs = (await publishedSections()).map((section) => section.href);
  const stacks = await catalog.publicStacks().catch(() => [] as StackSummary[]);
  const foods = await catalog.publicFoods().catch(() => []);
  // 005/FR-002: the guide and the news join the page list only with a published item (XNU-154).
  const [articles, news, domains] = await Promise.all([
    publishedArticles(), publishedNews(), publishedDomains(),
  ]);
  // 005/FR-025: the guides of these domains wait for the launch switch, like their pages. The
  // entries of the API hold a list only once it is launched with eligible pages.
  const launched = new Set([...training, ...nutrition].map((path) => `/${path.split('/')[1]}`));
  const guides = domains.filter(({ ready, kind, list }) => (
    ready && (!['food', 'exercise', 'program'].includes(kind) || launched.has(list))
  ));
  const fixed = [
    '/',
    ...catalogs,
    ...(foods.length > 0 ? ['/alimentos'] : []),
    ...(stacks.length > 0 ? ['/stacks'] : []),
    '/sobre',
    '/busca',
    '/calculadoras',
    ...(articles.length > 0 || domains.length > 0 ? ['/guia'] : []),
    ...guides.map(({ href }) => href),
    '/guia/reconstituicao',
    '/glossario',
    ...(news.length > 0 ? ['/noticias'] : []),
    '/termos',
    '/privacidade',
  ];
  // Every published product a public catalog page lists, dated by its last change.
  const products = (await catalog.publicProducts().catch(() => [] as Product[]))
    .filter((p) => sectionOf(p.type))
    .map((p) => ({ url: `${SITE_URL}${productHref(p)}`, lastModified: new Date(p.updatedAt) }));
  const stackUrls = stacks.map((stack) => ({
    url: `${SITE_URL}/stacks/${stack.slug}`,
    lastModified: new Date(),
  }));
  // Every published guide article, dated by its publication date (005/FR-009).
  const articleUrls = articles.map((article) => ({
    url: `${SITE_URL}/guia/${article.slug}`,
    lastModified: new Date(`${article.date}T00:00:00Z`),
  }));
  return [
    ...[...fixed, ...training, ...nutrition].map((path) => ({
      url: `${SITE_URL}${path}`,
      lastModified: new Date(),
    })),
    ...products,
    ...stackUrls,
    ...articleUrls,
  ];
}

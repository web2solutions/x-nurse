import type { MetadataRoute } from 'next';
import { catalog, publishedSections } from '../lib/catalog';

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
  const fixed = ['/', ...catalogs, '/calculadoras', '/guia', '/guia/reconstituicao', '/glossario'];
  return [...fixed, ...training, ...nutrition].map((path) => ({
    url: `${SITE_URL}${path}`,
    lastModified: new Date(),
  }));
}

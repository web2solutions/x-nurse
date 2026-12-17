import { cache } from 'react';
import { catalog } from './catalog';
import { publishedDomains } from './domain-guides';
import { publishedArticles, publishedTerms } from './editorial';
import { buildSearchIndex, type SearchRecord } from './search';

/**
 * One read of the public catalogs, stacks, foods and the published glossary for the header
 * and `/busca`. The terms come from the editorial API (XNU-154); the guide page record only
 * exists while a guide article or a public domain is published (005/FR-002, FR-009).
 */
export const loadSearchRecords = cache(async (): Promise<SearchRecord[]> => {
  const [products, categories, stacks, foods, terms, articles, domains] = await Promise.all([
    catalog.publicProducts().catch(() => []),
    catalog.publicCategories().catch(() => []),
    catalog.publicStacks().catch(() => []),
    catalog.publicFoods().catch(() => []),
    publishedTerms(),
    publishedArticles(),
    publishedDomains(),
  ]);
  return buildSearchIndex({
    products,
    categories,
    stacks,
    foods,
    terms,
    guide: articles.length > 0 || domains.length > 0,
  });
});

import { cache } from 'react';
import { catalog } from './catalog';
import { publishedArticles, publishedTerms } from './editorial';
import { buildSearchIndex, type SearchRecord } from './search';

/**
 * One read of the public catalogs, stacks, foods and the published glossary for the header
 * and `/busca`. The terms come from the editorial API (XNU-154); the guide page record only
 * exists while a guide article is published (005/FR-002).
 */
export const loadSearchRecords = cache(async (): Promise<SearchRecord[]> => {
  const [products, categories, stacks, foods, terms, articles] = await Promise.all([
    catalog.publicProducts().catch(() => []),
    catalog.publicCategories().catch(() => []),
    catalog.publicStacks().catch(() => []),
    catalog.publicFoods().catch(() => []),
    publishedTerms(),
    publishedArticles(),
  ]);
  return buildSearchIndex({
    products, categories, stacks, foods, terms, guide: articles.length > 0,
  });
});

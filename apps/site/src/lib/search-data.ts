import { cache } from 'react';
import { catalog } from './catalog';
import { publishedDomains } from './domain-guides';
import { publishedArticles, publishedTerms } from './editorial';
import { buildSearchIndex, type SearchRecord } from './search';
import { requestLocale } from './site-request-locale';

/**
 * One read of the public catalogs, stacks, foods, training and the published glossary
 * for the header and `/busca`. The terms come from the editorial API (XNU-154); the guide page
 * record only exists while a guide article or a public domain is published (005/FR-002, FR-009).
 */
export const loadSearchRecords = cache(async (): Promise<SearchRecord[]> => {
  const [
    locale, products, categories, stacks, foods, exercises, programs, terms, articles, domains,
  ] = await Promise.all([
    requestLocale(),
    catalog.publicProducts().catch(() => []),
    catalog.publicCategories().catch(() => []),
    catalog.publicStacks().catch(() => []),
    catalog.publicFoods().catch(() => []),
    catalog.publicExerciseCatalog().then((list) => list.exercises, () => []),
    catalog.publicProgramCatalog().then((list) => list.programs, () => []),
    publishedTerms(),
    publishedArticles(),
    publishedDomains(),
  ]);
  return buildSearchIndex({
    products,
    categories,
    stacks,
    foods,
    exercises,
    programs,
    terms,
    guide: articles.length > 0 || domains.length > 0,
    locale,
  });
});

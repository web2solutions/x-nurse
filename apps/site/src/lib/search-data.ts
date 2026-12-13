import { cache } from 'react';
import { catalog } from './catalog';
import { glossary } from './glossary';
import { buildSearchIndex, type SearchRecord } from './search';

/** One read of the public catalogs, stacks and glossary for the header and `/busca`. */
export const loadSearchRecords = cache(async (): Promise<SearchRecord[]> => {
  const [products, categories, stacks, foods] = await Promise.all([
    catalog.publicProducts().catch(() => []),
    catalog.publicCategories().catch(() => []),
    catalog.publicStacks().catch(() => []),
    catalog.publicFoods().catch(() => []),
  ]);
  return buildSearchIndex({
    products, categories, stacks, foods, terms: glossary,
  });
});

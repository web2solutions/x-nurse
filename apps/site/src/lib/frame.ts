import { cache } from 'react';
import { publishedDomains } from './domain-guides';
import { publishedArticles, publishedNews } from './editorial';
import { catalogsFromRecords } from './search';
import { loadSearchRecords } from './search-data';

/**
 * What the header and the footer of every page show (005/FR-002, FR-009): the catalogs with a
 * published item, the guide with a published domain or article, and the news with a published item.
 */
export const loadFrame = cache(async () => {
  const [records, domains, articles, news] = await Promise.all([
    loadSearchRecords(), publishedDomains(), publishedArticles(), publishedNews(),
  ]);
  return {
    catalogs: catalogsFromRecords(records),
    guide: domains.length > 0 || articles.length > 0,
    news: news.length > 0,
  };
});

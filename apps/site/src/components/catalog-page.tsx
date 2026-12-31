import { notFound } from 'next/navigation';
import { catalog, forBrowser, type ProductType } from '../lib/catalog';
import { suggestedPairs } from '../lib/editorial';
import { harmCatalog } from '../lib/harm-control';
import { CatalogList } from './catalog-list';

/** Reads one public catalog list; the browser selects from it (005/FR-019, 039/FR-005). */
import { siteSay } from '../lib/site-say';
import { requestLocale } from '../lib/site-request-locale';

export async function CatalogPage({ type }: { type: ProductType }) {
  const harm = type === 'supply';
  const [domain, products, categories, stacks] = await Promise.all([
    harm ? harmCatalog() : null,
    harm ? [] : catalog.publicProducts(type),
    catalog.publicCategories(),
    harm ? catalog.publicStacks().catch(() => []) : [],
  ]);
  // 005/FR-002, AC-002.4: a catalog with no published item has no page; its address is not-found.
  const locale = await requestLocale();
  const items = domain?.items ?? products;
  if (items.length === 0) notFound();
  const held = new Set(items.map(({ categoryId }) => categoryId));
  const pairs = Object.fromEntries(await Promise.all(
    categories.filter(({ id }) => held.has(id))
      .map(async ({ slug }) => [slug, await suggestedPairs(slug)] as const),
  ));
  return (
    <>
      <noscript><p className="px-4 py-2 text-sm text-muted">{siteSay(locale, 'Filtrar e buscar precisa de JavaScript.')}</p></noscript>
      <CatalogList
        type={type}
        domain={domain && { ...domain, items: forBrowser(domain.items) }}
        products={forBrowser(products)}
        categories={categories}
        stacks={stacks}
        pairs={pairs}
      />
    </>
  );
}

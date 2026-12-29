import { notFound } from 'next/navigation';
import { AddressSelection } from '../lib/address';
import { catalog, forBrowser, type ProductType } from '../lib/catalog';
import { suggestedPairs } from '../lib/editorial';
import { harmCatalog } from '../lib/harm-control';
import { CatalogList } from './catalog-list';

/** Reads one public catalog list; the browser selects from it (005/FR-019, 039/FR-005). */
export async function CatalogPage({ type, selection = {} }: {
  type: ProductType; selection?: Record<string, string>;
}) {
  const harm = type === 'supply';
  const [domain, products, categories, stacks] = await Promise.all([
    harm ? harmCatalog() : null,
    harm ? [] : catalog.publicProducts(type),
    catalog.publicCategories(),
    harm ? catalog.publicStacks().catch(() => []) : [],
  ]);
  // 005/FR-002, AC-002.4: a catalog with no published item has no page; its address is not-found.
  const items = domain?.items ?? products;
  if (items.length === 0) notFound();
  const held = new Set(items.map(({ categoryId }) => categoryId));
  const pairs = Object.fromEntries(await Promise.all(
    categories.filter(({ id }) => held.has(id))
      .map(async ({ slug }) => [slug, await suggestedPairs(slug)] as const),
  ));
  return (
    <AddressSelection selection={selection}>
      <CatalogList selection={selection}
        type={type}
        domain={domain && { ...domain, items: forBrowser(domain.items) }}
        products={forBrowser(products)}
        categories={categories}
        stacks={stacks}
        pairs={pairs}
      />
    </AddressSelection>
  );
}

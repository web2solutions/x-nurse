import { visibleCatalog, type CatalogProduct } from '@x-nurse/domain';

export const catalogScreen = 'catalog' as const;

export function householdCatalog(groupId: string, products: readonly CatalogProduct[]): {
  screen: typeof catalogScreen;
  products: CatalogProduct[];
} {
  return { screen: catalogScreen, products: visibleCatalog(groupId, products) };
}

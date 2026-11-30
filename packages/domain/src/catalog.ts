export type CatalogProduct = {
  id: string;
  name: string;
  compounded: boolean;
  groupId: string | null;
};

export const globalCatalogGroup = null;

export function visibleCatalog(
  groupId: string,
  products: readonly CatalogProduct[],
): CatalogProduct[] {
  return products.filter((product) => !product.compounded || product.groupId === groupId);
}

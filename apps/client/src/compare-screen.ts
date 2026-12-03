export const compareScreen = 'compare' as const;

export type ComparedProduct = {
  id: string;
  name: string;
  inInventory: boolean;
};

export function compareProducts(
  left: { id: string; name: string },
  right: { id: string; name: string },
  inventoryIds: readonly string[],
): { screen: typeof compareScreen; products: ComparedProduct[] } {
  const products = [left, right].map((product) => ({
    ...product,
    inInventory: inventoryIds.includes(product.id),
  }));
  return { screen: compareScreen, products };
}

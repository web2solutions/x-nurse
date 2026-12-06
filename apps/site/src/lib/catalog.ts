import { ApiClient, type Category, type Product, type ProductType } from '@x-nurse/contracts';

/** The API origin the site server calls; the browser never reaches it from these pages. */
const API_ORIGIN = process.env.API_ORIGIN ?? 'http://127.0.0.1:8788';

/**
 * Public catalog reads (005/FR-019). Every request goes to the API with `no-store`, so a product
 * an operator publishes shows on the next page load.
 */
export const catalog = new ApiClient(API_ORIGIN, (input, init) => fetch(input, { ...init, cache: 'no-store' }));

/** The Portuguese text when present, else the English one. */
export function localText(texts: Product['texts'], kind: 'summary' | 'description'): string {
  return texts[kind]?.pt ?? texts[kind]?.en ?? '';
}

export function productHref(p: Pick<Product, 'type' | 'slug'>): string {
  return `/${p.type === 'supplement' ? 'suplementos' : 'peptideos'}/${p.slug}`;
}

/** The category name for a product, or an empty string when the category is unknown. */
export function categoryName(categories: Category[], id: string): string {
  return categories.find((category) => category.id === id)?.namePt ?? '';
}

export type { Category, Product, ProductType };

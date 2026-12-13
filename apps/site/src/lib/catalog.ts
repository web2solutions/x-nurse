import {
  ApiClient, type Category, type Product, type ProductType,
} from '@x-nurse/contracts';

/** The API origin the site server calls; the browser never reaches it from these pages. */
const API_ORIGIN = process.env.API_ORIGIN ?? 'http://127.0.0.1:8788';

/**
 * Public catalog reads (005/FR-019). Every request goes to the API with `no-store`, so a product
 * an operator publishes shows on the next page load. One retry keeps a dropped socket from
 * turning that load into an error page.
 */
const readCatalog = async (input: string, init?: RequestInit): Promise<Response> => {
  const load = () => fetch(input, { ...init, cache: 'no-store' });
  try {
    return await load();
  } catch (error) {
    if (!(error instanceof TypeError)) throw error;
    return load();
  }
};

export const catalog = new ApiClient(API_ORIGIN, readCatalog);

/** The Portuguese text when present, else the English one. */
export function localText(texts: Product['texts'], kind: 'summary' | 'description'): string {
  return texts[kind]?.pt ?? texts[kind]?.en ?? '';
}

/** The category name, or the explicit gap when the guide states none. */
export function categoryName(categories: Category[], id: string | null): string {
  if (!id) return 'Não consta no guia';
  return categories.find((category) => category.id === id)?.namePt ?? '';
}

export type { Category, Product, ProductType };

/** A public catalog list page. Each product type that has a public list has one. */
export type CatalogSection = {
  type: ProductType;
  href: string;
  label: string;
};

const sections: CatalogSection[] = [
  { type: 'peptide', href: '/peptideos', label: 'Peptídeos' },
  { type: 'steroid', href: '/esteroides', label: 'Esteroides' },
  { type: 'SARM', href: '/sarms', label: 'SARMs' },
  { type: 'supplement', href: '/suplementos', label: 'Suplementos' },
  { type: 'supply', href: '/insumos', label: 'Insumos' },
];

/** The catalog section a product type lists under, or undefined when no public page lists it. */
export function sectionOf(type: ProductType): CatalogSection | undefined {
  return sections.find((section) => section.type === type);
}

export function productHref(p: Pick<Product, 'type' | 'slug'>): string {
  const section = sectionOf(p.type);
  return section ? `${section.href}/${p.slug}` : `/${p.slug}`;
}

/**
 * The catalog sections that have at least one published item, read from the API (005/FR-002,
 * AC-002.4). Only these are linked from the navigation, the footer, and the sitemap. When the API
 * cannot be reached the answer is no section: the site never links a page it cannot vouch for.
 */
export async function publishedSections(): Promise<CatalogSection[]> {
  const products = await catalog.publicProducts().catch(() => [] as Product[]);
  return sections.filter((section) => products.some((p) => p.type === section.type));
}

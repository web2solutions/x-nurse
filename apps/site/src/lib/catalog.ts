import {
  ApiClient, contentReadOf, type Category, type Product, type ProductType,
} from '@x-nurse/contracts';
import type { Locale } from '@x-nurse/i18n';
import { harmItems } from './harm-items';
import { countReadFailure } from './pages/read-failures';
import SiteLocale from './site-locale';

/** The API origin the site server calls; the browser never reaches it from these pages. */
const API_ORIGIN = process.env.API_ORIGIN ?? 'http://127.0.0.1:8788';

/**
 * The content groups of a cached public read (005/T-026, spec 039). Each write of public content
 * confirms its group through the signed `POST /internal/refresh` (002/FR-024), which forgets the
 * reads that carry it. A read outside the list is a private link, and is never cached.
 */
export function cacheTagsFor(input: string): readonly string[] {
  return contentReadOf(new URL(input).pathname)?.groups ?? [];
}

/**
 * How long a read stays in the data cache of the site (005/AC-019.2, spec 039). A page is a file,
 * and is made again after each publication. This only keeps a refresh that was lost from making
 * the next file with an old answer.
 */
export const SELF_REVALIDATE_SECONDS = 60;

/**
 * The tagged data cache stays on in every real deployment. The e2e suites set
 * `SITE_PUBLIC_READS_CACHE=off` (playwright configs): they write beside the publish flow —
 * the real seed command and direct SQL fixtures — and a refresh the site never received must
 * not turn those writes into staleness a test cannot wait out. The dedicated site-cache suite
 * keeps the cache on and proves AC-019.1 and AC-019.2 against the real cache.
 */
const publicReadsCacheEnabled = () => process.env.SITE_PUBLIC_READS_CACHE !== 'off';

/**
 * Public catalog reads (005/FR-019) through the tagged data cache of T-026. A response is
 * cached under its refresh scopes and invalidated by the signed `/internal/refresh` hook after
 * a publish or archive, so the next load shows the change (AC-019.1); the 60-second revalidate
 * re-fetches on its own a refresh the site missed while down (AC-019.2). One retry keeps a
 * dropped socket from turning that load into an error page.
 */
const readCatalog = async (input: string, init?: RequestInit): Promise<Response> => {
  const tags = cacheTagsFor(input);
  const load = () => fetch(input, publicReadsCacheEnabled() && tags.length > 0
    ? {
      ...init,
      cache: 'force-cache',
      next: { tags: [...tags], revalidate: SELF_REVALIDATE_SECONDS },
    }
    : { ...init, cache: 'no-store' });
  try {
    const answer = await load().catch((error: unknown) => {
      if (!(error instanceof TypeError)) throw error;
      return load();
    });
    if (answer.status >= 500 || answer.status === 429) countReadFailure();
    return answer;
  } catch (error) {
    countReadFailure();
    throw error;
  }
};

export const catalog = new ApiClient(API_ORIGIN, readCatalog);

/** The text of the page language when present, else the other language. */
export function localText(
  texts: Product['texts'],
  kind: 'summary' | 'description',
  locale: Locale = 'pt',
): string {
  const own = texts[kind];
  return locale === 'en' ? (own?.en ?? own?.pt ?? '') : (own?.pt ?? own?.en ?? '');
}

/**
 * The products as the browser gets them (023/FR-008): the page carries what a component of the
 * browser receives, and the field of the private notes does not belong there, not even empty.
 */
export function forBrowser(products: readonly Product[]): Product[] {
  return products.map((product) => {
    const { sourceNotes, ...profile } = product.profile;
    return { ...product, profile: profile as Product['profile'] };
  });
}

/** The category name in the page language, or the explicit gap when the guide states none. */
export function categoryName(
  categories: Category[],
  id: string | null,
  locale: Locale = 'pt',
): string {
  if (!id) return locale === 'en' ? 'Not in the guide' : 'Não consta no guia';
  const found = categories.find((category) => category.id === id);
  if (!found) return '';
  const named = locale === 'en' ? found.nameEn : found.namePt;
  return named || found.namePt || found.nameEn;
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
  { type: 'supply', href: '/controle-de-danos', label: 'Controle de danos' },
];

/** The catalog section a product type lists under, or undefined when no public page lists it. */
export function sectionOf(type: ProductType): CatalogSection | undefined {
  return sections.find((section) => section.type === type);
}

export function productHref(p: Pick<Product, 'type' | 'slug'>): string {
  const section = sectionOf(p.type);
  return section ? `${section.href}/${p.slug}` : `/${p.slug}`;
}

/** Locale-prefixed public URL for a product sheet (032/FR-004). */
export function publicProductHref(locale: Locale, p: Pick<Product, 'type' | 'slug'>): string {
  return SiteLocale.publicPath(locale, productHref(p));
}

/**
 * The catalog sections that have at least one published item, read from the API (005/FR-002,
 * AC-002.4). Only these are linked from the navigation, the footer, and the sitemap. When the API
 * cannot be reached the answer is no section: the site never links a page it cannot vouch for.
 */
export async function publishedSections(): Promise<CatalogSection[]> {
  const products = await catalog.publicProducts().catch(() => [] as Product[]);
  const open = sections.filter(({ type }) => products.some((p) => p.type === type));
  if (open.some(({ type }) => type === 'supply')) return open;
  // Harm control also opens with a peptide or supplement alone (023/FR-007).
  if (!products.length) return open;
  const [contexts, evidence] = await Promise.all([
    catalog.publicHarmControl().catch(() => []),
    catalog.publicCollaterals().then((known) => known.evidence, () => []),
  ]);
  return harmItems(products, contexts, evidence).length ? [...open, sectionOf('supply')!] : open;
}

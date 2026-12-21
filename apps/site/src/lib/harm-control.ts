import type { Product } from '@x-nurse/contracts';
import { productHref } from './catalog';

export type HarmItem = {
  slug: string;
  name: string;
  type: Product['type'];
  href: string;
  pct: boolean;
  ancillary: boolean;
};

export type PublishedCollateral = {
  slug: string;
  name: string;
  effect: string;
  mitigation: string | null;
};

/** A published product enters harm control by a stored post-cycle or ancillary mark. */
export function inHarmControl(
  product: Product,
  controlSlugs: ReadonlySet<string> = new Set(),
): boolean {
  return product.profile.pctRequired
    || product.profile.ancillaryRequired
    || controlSlugs.has(product.slug);
}

export function harmItems(
  products: readonly Product[],
  controlSlugs: ReadonlySet<string> = new Set(),
): HarmItem[] {
  return products
    .filter((product) => inHarmControl(product, controlSlugs))
    .map((product) => ({
      slug: product.slug,
      name: product.name,
      type: product.type,
      href: productHref(product),
      pct: product.profile.pctRequired,
      ancillary: product.profile.ancillaryRequired,
    }))
    .sort((left, right) => left.name.localeCompare(right.name, 'pt-BR'));
}

/** Published side effects only. A missing mitigation stays missing. */
export function publishedCollaterals(products: readonly Product[]): PublishedCollateral[] {
  return products.flatMap((product) => {
    const effects = product.guide?.insights?.sideEffects ?? [];
    return effects.map((effect) => ({
      slug: product.slug,
      name: product.name,
      effect: effect.name,
      mitigation: effect.mitigation,
    }));
  });
}

/** Published collaterals stay visible. A stored context adds its own row. */
export function harmCollaterals(
  published: readonly PublishedCollateral[],
  contexts: readonly {
    productSlug: string;
    collateral: string;
    mitigation: string | null;
  }[],
  names: ReadonlyMap<string, string>,
): PublishedCollateral[] {
  return [
    ...published,
    ...contexts.map((row) => ({
      slug: row.productSlug,
      name: names.get(row.productSlug) ?? row.productSlug,
      effect: row.collateral,
      mitigation: row.mitigation,
    })),
  ];
}

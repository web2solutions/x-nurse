import { harmSignals } from './compound-scenes';
import { namesCompound, type Compound, type HarmCatalog } from './harm-items';
import { slugOf } from './slug';

/**
 * The domain as one compound in use sees it (023/FR-016): the collaterals that a record or a
 * source ties to it. Where a record names the compound, only the items of those records answer;
 * for any other collateral, all of its items do. An item that acts on a driver answers too, unless
 * a source says that the compound does not go through that driver: Primobolan and DHT, for example.
 */
export function harmOf(domain: HarmCatalog, compound: Compound): HarmCatalog {
  const named = domain.contexts.filter((context) => namesCompound(context, compound));
  const covered = new Set(named.map(({ collateral }) => slugOf(collateral)));
  const caused = domain.evidence.filter(({ productSlug, role }) => (
    role === 'cause' && productSlug === compound.slug));
  const open = new Set(caused.flatMap(({ collateralSlug }) => (
    covered.has(collateralSlug) ? [] : [collateralSlug])));
  const missed = new Set(domain.evidence.flatMap(({ productSlug, role, collateralSlug }) => (
    role === 'limit' && productSlug === compound.slug ? [collateralSlug] : [])));
  const own = {
    ...domain,
    only: [...covered, ...open],
    contexts: [
      ...named,
      ...domain.contexts.filter(({ collateral }) => open.has(slugOf(collateral))),
    ],
    compounds: [compound],
    evidence: domain.evidence.filter(({ productSlug, role, collateralSlug }) => {
      if (role === 'cause') return productSlug === compound.slug;
      return role === 'limit' || !covered.has(collateralSlug);
    }),
    paths: domain.paths.filter(({ causeSlug, effectSlug }) => (
      !covered.has(effectSlug) && !missed.has(causeSlug))),
  };
  const slugs = new Set(harmSignals(domain.items, own)
    .flatMap(({ items }) => items.map(({ slug }) => slug)));
  return { ...own, items: domain.items.filter(({ slug }) => slugs.has(slug)) };
}

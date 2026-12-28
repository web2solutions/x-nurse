import { cache } from 'react';
import { catalog } from './catalog';
import { harmCompounds, harmItems, type HarmCatalog } from './harm-items';

export const noHarm: HarmCatalog = {
  items: [],
  contexts: [],
  compounds: [],
  collaterals: [],
  evidence: [],
  paths: [],
  effects: [],
  places: [],
  classes: [],
};

/**
 * One read per request of the domain: its items of every type, the records that tie them to a
 * collateral, what public sources say, and the compounds that cause a collateral. A read that fails
 * fails the domain: without its records, an item would say that no collateral is stored for it.
 */
export const harmCatalog = cache(async (): Promise<HarmCatalog> => {
  const [products, contexts, knowledge] = await Promise.all([
    catalog.publicProducts(),
    catalog.publicHarmControl(),
    catalog.publicCollaterals(),
  ]);
  return {
    items: harmItems(products, contexts, knowledge.evidence),
    contexts,
    compounds: harmCompounds(products, contexts, knowledge.evidence),
    collaterals: knowledge.collaterals,
    evidence: knowledge.evidence,
    paths: knowledge.paths,
    effects: knowledge.effects,
    places: knowledge.places,
    classes: knowledge.classes,
  };
});

import type {
  BodyPlace, Collateral, CollateralEffect, CollateralEvidence, CollateralPath,
  HarmControlContext, Product, ProductClass,
} from '@x-nurse/contracts';
import { slugOf } from './slug';

/** What the public site reads of a stored context (023/FR-007). */
export type Context = Pick<HarmControlContext, 'productSlug' | 'collateral'>
& Partial<Pick<HarmControlContext, 'mitigation' | 'cycle' | 'complaint' | 'sex'>>;

/** The types a stored context brings into harm control; steroids and SARMs never enter. */
const crossing: readonly Product['type'][] = ['peptide', 'supplement'];

/**
 * Every published supply, and every peptide or supplement that a stored record or a public source
 * ties to a collateral (023/FR-007, FR-017).
 */
export function harmItems(
  products: readonly Product[],
  contexts: readonly Pick<Context, 'productSlug'>[],
  evidence: readonly Pick<CollateralEvidence, 'productSlug' | 'role'>[] = [],
): Product[] {
  const tied = new Set([
    ...contexts.map(({ productSlug }) => productSlug),
    ...evidence.flatMap(({ role, productSlug }) => (role === 'control' ? [productSlug] : [])),
  ]);
  return products.filter(({ type, slug }) => (
    type === 'supply' || (crossing.includes(type) && tied.has(slug))
  ));
}

/** The kinds of an item, as an address names them, with one and many. */
export const kindNames = {
  farmaco: ['Fármaco', 'Fármacos'],
  peptideo: ['Peptídeo', 'Peptídeos'],
  planta: ['Planta', 'Plantas'],
  suplemento: ['Suplemento', 'Suplementos'],
} as const;
export type KindKey = keyof typeof kindNames;

export const isKind = (value: string): value is KindKey => Object.hasOwn(kindNames, value);

/** How many items there are of each kind, without the kinds that have none. */
export function countKinds(items: readonly { kind: string }[]): { key: KindKey; count: number }[] {
  return (Object.keys(kindNames) as KindKey[])
    .map((key) => ({ key, count: items.filter(({ kind }) => kind === kindNames[key][0]).length }))
    .filter(({ count }) => count > 0);
}

/** What an item of harm control is, in one word. */
export function substanceKind(
  { type, profile }: Pick<Product, 'type' | 'profile'>,
  classes: readonly ProductClass[],
): string {
  if (type === 'peptide') return kindNames.peptideo[0];
  if (type !== 'supplement') return kindNames.farmaco[0];
  const plant = classes.some((own) => own.plant && own.name === profile.productClass);
  return kindNames[plant ? 'planta' : 'suplemento'][0];
}

/** The published class in Portuguese. A class without a stored name shows as it was published. */
export const classLabel = (
  { profile }: Pick<Product, 'profile'>,
  classes: readonly ProductClass[],
): string => (
  classes.find(({ name }) => name === profile.productClass)?.label ?? profile.productClass ?? ''
);

/** A steroid or a SARM that a stored record or a public source ties to a collateral. */
export type Compound = { slug: string; name: string; type: Product['type'] };

/** What harm control knows besides its items. */
export type HarmDomain = {
  /** The records that tie an item to a collateral. */
  contexts: Context[];
  compounds: Compound[];
  collaterals: Collateral[];
  /** What public sources say (023/FR-017). */
  evidence: CollateralEvidence[];
  /** The collaterals that lead to other ones: DHT to hair loss, for example. */
  paths: CollateralPath[];
  /** Where a collateral acts on the body, in men and in women (023/FR-022). */
  effects: CollateralEffect[];
  /** The points of the drawn body, and the published classes in Portuguese (023/FR-019). */
  places: BodyPlace[];
  classes: ProductClass[];
  /** The only collaterals to read, for one compound in use; absent for all of them. */
  only?: string[];
};

/** The domain with its items of every type, as the server reads it. */
export type HarmCatalog = HarmDomain & { items: Product[] };

/** Whether a record is about the use of this compound: its cycle carries the published name. */
export const namesCompound = (
  { cycle }: Partial<Context>,
  { name }: Pick<Compound, 'name'>,
): boolean => (
  Boolean(cycle) && slugOf(cycle!) === slugOf(name)
);

/** The published compounds that a record names or a source ties, by name (023/FR-016). */
export function harmCompounds(
  products: readonly Product[],
  contexts: readonly Context[],
  evidence: readonly CollateralEvidence[] = [],
): Compound[] {
  const causes = new Set(evidence.flatMap(({ role, productSlug }) => (
    role === 'cause' ? [productSlug] : [])));
  return products
    .filter((product) => (product.type === 'steroid' || product.type === 'SARM')
      && (causes.has(product.slug)
        || contexts.some((context) => namesCompound(context, product))))
    .map(({ slug, name, type }) => ({ slug, name, type }))
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
}

/** The most names one line of circumstances spells out. */
const NAMED = 3;
const sexes = { female: 'Mulheres', male: 'Homens' } as const;

const listed = (label: string, values: readonly (string | null | undefined)[]): string[] => {
  const all = [...new Set(values.filter((value): value is string => Boolean(value)))]
    .sort((a, b) => a.localeCompare(b, 'pt-BR'));
  if (!all.length) return [];
  const more = all.length - NAMED;
  return [`${label}: ${all.slice(0, NAMED).join(', ')}${more > 0 ? ` e mais ${more}` : ''}`];
};

/** The stored circumstances of some records, in words; empty when none is stored. */
export function circumstances(contexts: readonly Partial<Context>[]): string[] {
  return [
    ...listed('Ciclo', contexts.map(({ cycle }) => cycle)),
    ...listed('Queixa', contexts.map(({ complaint, sex }) => (
      complaint && sex ? `${complaint} (${sexes[sex].toLowerCase()})` : complaint))),
    ...new Set(contexts.flatMap(({ complaint, sex }) => (sex && !complaint ? [sexes[sex]] : []))),
  ];
}

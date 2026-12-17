import { readableChain } from '@x-nurse/ui/residues';
import type { Product } from './catalog';
import { supplyDrawers } from './compound-scenes';
import { halfLives } from './half-life';

/**
 * The bands a list scene filters by (005/AC-029.4): how long an item lasts, how long its chain
 * is, or what its class does. An item without the published value is in no band.
 */
export type Band = { key: string; label: string; count: number };

type Rule = { key: string; label: string; has: (product: Product) => boolean };

const DAY = 24;
const WEEK = 7 * DAY;

/** An item with two forms is in the band of each one. */
const lasts = (from: number, to: number) => ({ facts }: Product): boolean => (
  halfLives(facts.halfLife).some(({ high }) => high > from && high <= to)
);

const sized = (from: number, to: number) => ({ index }: Product): boolean => {
  const size = readableChain(index?.sequence)?.length ?? 0;
  return size >= from && size <= to;
};

const durations: Rule[] = [
  { key: 'ate-um-dia', label: 'Até 1 dia', has: lasts(0, DAY) },
  { key: 'ate-uma-semana', label: 'De 1 a 7 dias', has: lasts(DAY, WEEK) },
  { key: 'mais-de-uma-semana', label: 'Mais de 7 dias', has: lasts(WEEK, Infinity) },
];

const sizes: Rule[] = [
  { key: 'curtos', label: 'Até 10 aminoácidos', has: sized(1, 10) },
  { key: 'medios', label: 'De 11 a 30', has: sized(11, 30) },
  { key: 'longos', label: 'Mais de 30', has: sized(31, Infinity) },
];

const slugOf = (label: string): string => label.normalize('NFD').replace(/\p{M}/gu, '')
  .toLowerCase().replace(/[^a-z0-9]+/gu, '-');

const classes = (products: readonly Product[]): Rule[] => (
  supplyDrawers(products).map(({ label, items }) => {
    const inside = new Set(items.map(({ slug }) => slug));
    return { key: slugOf(label), label, has: ({ slug }) => inside.has(slug) };
  })
);

const rulesOf = (products: readonly Product[]): Rule[] => {
  switch (products[0]?.type) {
    case 'steroid':
    case 'SARM': return durations;
    case 'peptide': return sizes;
    case 'supply': return classes(products);
    default: return [];
  }
};

/** The bands with at least one item. One band alone would filter nothing, so it is not offered. */
export function bandsOf(products: readonly Product[]): Band[] {
  const bands = rulesOf(products)
    .map(({ key, label, has }) => ({ key, label, count: products.filter(has).length }))
    .filter(({ count }) => count > 0);
  return bands.length > 1 ? bands : [];
}

/** The items of one band; an unknown or empty key keeps them all. */
export function inBand(products: Product[], key: string): Product[] {
  const rule = rulesOf(products).find((one) => one.key === key);
  return rule ? products.filter(rule.has) : products;
}

import type { PublicProgramCatalog, StackSummary } from '@x-nurse/contracts';
import { readableChain } from '@x-nurse/ui/residues';
import type { Product } from './catalog';
import { harmSignals } from './compound-scenes';
import { halfLives } from './half-life';
import type { HarmDomain } from './harm-items';
import { weeksOf } from './stack-scenes';

/**
 * The bands a list scene filters by (005/AC-029.4): how long an item lasts, how long its chain
 * is, what its class does, or how many days it trains. An item without the published value is in
 * no band.
 */
export type Band = { key: string; label: string; count: number };

export type Rule<T> = { key: string; label: string; has: (item: T) => boolean };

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

const durations: Rule<Product>[] = [
  { key: 'ate-um-dia', label: 'Até 1 dia', has: lasts(0, DAY) },
  { key: 'ate-uma-semana', label: 'De 1 a 7 dias', has: lasts(DAY, WEEK) },
  { key: 'mais-de-uma-semana', label: 'Mais de 7 dias', has: lasts(WEEK, Infinity) },
];

const sizes: Rule<Product>[] = [
  { key: 'curtos', label: 'Até 10 aminoácidos', has: sized(1, 10) },
  { key: 'medios', label: 'De 11 a 30', has: sized(11, 30) },
  { key: 'longos', label: 'Mais de 30', has: sized(31, Infinity) },
];

const signals = (products: readonly Product[], domain?: HarmDomain): Rule<Product>[] => (
  harmSignals(products, domain).map(({ key, label, items }) => {
    const inside = new Set(items.map(({ slug }) => slug));
    return { key, label, has: ({ slug }) => inside.has(slug) };
  })
);

/** With a domain, the list is harm control, which mixes types. */
const rulesOf = (products: readonly Product[], domain?: HarmDomain): Rule<Product>[] => {
  if (domain) return signals(products, domain);
  switch (products[0]?.type) {
    case 'steroid':
    case 'SARM': return durations;
    case 'peptide': return sizes;
    case 'supply': return signals(products);
    default: return [];
  }
};

/**
 * The bands of a list, counted in the result of its other filters, so none leads to an empty
 * page. One band alone would filter nothing, so it is not offered; the chosen one always stays,
 * so a visitor can leave it.
 */
export function countBands<T>(
  rules: readonly Rule<T>[],
  result: readonly T[],
  chosen = '',
): Band[] {
  const bands = rules
    .map(({ key, label, has }) => ({ key, label, count: result.filter(has).length }))
    .filter(({ key, count }) => count > 0 || key === chosen);
  return bands.length > 1 || bands.some(({ key }) => key === chosen) ? bands : [];
}

/** The items of one band; an unknown or empty key keeps them all. */
export function keepBand<T>(
  rules: readonly Rule<T>[],
  key: string,
  result: readonly T[],
): T[] {
  const rule = rules.find((one) => one.key === key);
  return rule ? result.filter(rule.has) : [...result];
}

/** The bands of a product list. The whole list defines them; the result fills them. */
export const bandsOf = (
  products: readonly Product[],
  result: readonly Product[] = products,
  chosen = '',
  domain?: HarmDomain,
): Band[] => countBands(rulesOf(products, domain), result, chosen);

export const inBand = (
  products: readonly Product[],
  key: string,
  result: readonly Product[] = products,
  domain?: HarmDomain,
): Product[] => keepBand(rulesOf(products, domain), key, result);

/** What a band of the list is called; empty for a key it does not have. */
export const bandLabel = (products: readonly Product[], key: string): string => (
  rulesOf(products).find((one) => one.key === key)?.label ?? ''
);

const weeks = (from: number, to: number) => (stack: StackSummary): boolean => {
  const length = stack.compounds === 0 ? null : weeksOf(stack);
  return length !== null && length > from && length <= to;
};

/** How long a stack lasts. A stack without published weeks is in no band. */
export const stackBands: Rule<StackSummary>[] = [
  { key: 'ate-8-semanas', label: 'Até 8 semanas', has: weeks(0, 8) },
  { key: 'de-9-a-16-semanas', label: 'De 9 a 16', has: weeks(8, 16) },
  { key: 'mais-de-16-semanas', label: 'Mais de 16', has: weeks(16, Infinity) },
];

type Program = PublicProgramCatalog['programs'][number];

/** One band for each number of training days that a program publishes. */
export const programBands = (programs: readonly Program[]): Rule<Program>[] => (
  [...new Set(programs.flatMap(({ volume }) => (volume ? [volume.days] : [])))]
    .sort((a, b) => a - b)
    .map((days) => ({
      key: `${days}-${days === 1 ? 'dia' : 'dias'}`,
      label: `${days} ${days === 1 ? 'dia' : 'dias'}`,
      has: ({ volume }) => volume?.days === days,
    }))
);

import { domainGuides } from './domain-guides';

export const compoundFamilies = [
  'oral', 'injectable', 'nor', 'prohormone', 'sarm', 'support', 'steroid', 'supply',
] as const;

export type CompoundFamily = typeof compoundFamilies[number];

export const dossierWidgets = [
  'class', 'cycle', 'horizon', 'rates', 'decay', 'route', 'halfLife', 'flags',
  'trials', 'chips', 'food',
] as const;

export type DossierWidget = typeof dossierWidgets[number];

const order: Record<CompoundFamily, readonly DossierWidget[]> = {
  oral: ['class', 'cycle', 'horizon', 'rates', 'route', 'halfLife', 'flags', 'trials', 'chips', 'food', 'decay'],
  injectable: ['class', 'route', 'halfLife', 'cycle', 'horizon', 'flags', 'rates', 'trials', 'chips', 'food', 'decay'],
  nor: ['class', 'route', 'halfLife', 'cycle', 'horizon', 'flags', 'rates', 'trials', 'chips', 'food', 'decay'],
  prohormone: ['class', 'cycle', 'horizon', 'rates', 'route', 'halfLife', 'flags', 'trials', 'chips', 'food', 'decay'],
  sarm: ['class', 'cycle', 'horizon', 'rates', 'route', 'halfLife', 'trials', 'chips', 'food', 'flags', 'decay'],
  support: ['class', 'flags', 'trials', 'chips', 'halfLife', 'route', 'cycle', 'food', 'rates', 'horizon', 'decay'],
  steroid: ['class', 'cycle', 'horizon', 'rates', 'route', 'halfLife', 'flags', 'trials', 'chips', 'food', 'decay'],
  supply: ['class', 'route', 'halfLife', 'cycle', 'trials', 'chips', 'food', 'flags', 'rates', 'horizon', 'decay'],
};

/** The layout family follows the class the catalog already recorded. */
export function compoundFamily(type: string, productClass: string | null): CompoundFamily {
  const text = (productClass ?? '').toLocaleLowerCase('en-US');
  if (type === 'SARM' || text.includes('sarm')) return 'sarm';
  if (text.includes('prohormone')) return 'prohormone';
  if (text.includes('19-nor') || text.includes('19 nor')) return 'nor';
  if (text.includes('inject')) return 'injectable';
  if (text.includes('oral') || text.includes('17')) return 'oral';
  if (/aromatase|serm|antiestrogen|anti-estrogen|ancillary/u.test(text)) return 'support';
  if (type === 'steroid') return 'steroid';
  return 'supply';
}

export function dossierOrder(family: CompoundFamily): readonly DossierWidget[] {
  return order[family];
}

/**
 * The accent of the public domain (decision 0026). The opening scene owns the first
 * screen; these widgets only carry the same color.
 */
export function domainColor(type: string): string | null {
  if (!Object.hasOwn(domainGuides, type)) return null;
  return domainGuides[type as keyof typeof domainGuides].color;
}

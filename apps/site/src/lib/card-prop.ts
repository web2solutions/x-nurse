import type { Prop } from '@x-nurse/ui/scene-layout';
import type { Product } from './catalog';
import {
  durationProp, rhythm, harmSignals, timedForms, timedProp,
} from './compound-scenes';
import { domainGuides, hasWorld } from './domain-guides';
import type { HarmDomain } from './harm-items';

/** Four weeks: the vial of a card is full at the longest half-life a catalog can hold. */
const FULL_HOURS = 24 * 24;

/**
 * The drawing of one item on its card (005/FR-029): its longest published half-life as a vial or
 * a ring, its times a day as capsules in a jar, the first collateral that
 * `domain` ties to it as a signal on a body. Null when
 * the domain has no object of its own or the item does not publish what its object shows.
 */
export function cardProp(product: Product, domain?: HarmDomain): Prop | null {
  if (!hasWorld(product.type)) return null;
  const { color } = domainGuides[product.type];
  if (product.type === 'steroid' || product.type === 'SARM') {
    const form = timedForms([product]).at(-1);
    if (!form) return null;
    if (product.type === 'steroid') return durationProp(form, FULL_HOURS, color);
    return { ...timedProp('dial', form, 0, color), hour: null } as Prop;
  }
  if (product.type === 'supplement') {
    const { perDay } = rhythm(product);
    return perDay ? { kind: 'jar', color, pills: perDay } : null;
  }
  if (product.type !== 'supply') return null;
  const place = harmSignals([product], domain).find(({ items }) => items.length)?.place;
  return place ? {
    kind: 'signals', color, places: [place], lit: 0,
  } : null;
}

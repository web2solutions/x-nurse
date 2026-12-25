import type { StackSummary } from '@x-nurse/contracts';
import type { Cause, Signal, SignalItem } from './compound-scenes';

export type StackLink = Pick<StackSummary, 'slug' | 'name'>;

/** The published stacks that hold one of these items. */
export function stacksWith(
  items: readonly { slug: string }[],
  stacks: readonly Pick<StackSummary, 'slug' | 'name' | 'memberSlugs'>[],
): StackLink[] {
  const slugs = new Set(items.map(({ slug }) => slug));
  return stacks.filter(({ memberSlugs }) => memberSlugs.some((slug) => slugs.has(slug)))
    .map(({ slug, name }) => ({ slug, name }));
}

/** The indexes of the signals on each side of the body, from the head to the feet. */
export type Sides = { left: number[]; right: number[] };

/** Close to the middle a point may take the side with more room. */
const MIDDLE = 0.08;

/**
 * Where each name stands around the body (005/FR-037): on the side of its own point, in the order
 * of the height, so no two lines of a side cross. A name without a point goes to the end.
 */
export function sidesOf(signals: readonly Pick<Signal, 'place'>[]): Sides {
  const spots = signals.map(({ place }, index) => {
    const { x, y } = place ?? { x: 0, y: -Infinity };
    return { index, x, y };
  }).sort((a, b) => b.y - a.y || a.index - b.index);
  const fixed = (side: -1 | 1) => spots.filter(({ x }) => x * side > MIDDLE).length;
  const room = { left: fixed(-1), right: fixed(1) };
  const sides: Sides = { left: [], right: [] };
  spots.forEach(({ index, x }) => {
    const free = Math.abs(x) <= MIDDLE;
    const side = (free ? room.left <= room.right : x < 0) ? 'left' : 'right';
    if (free) room[side] += 1;
    sides[side].push(index);
  });
  return sides;
}

/** One line of the map: from a name to a point of the body. */
export type Thread<T> = { id: string; to: number; own: T };

export type Chain = {
  causes: Thread<Cause>[]; items: Thread<SignalItem>[];
  /** The collaterals that lead to the chosen one, with their own points. */
  drivers: Thread<Signal['drivers'][number]>[];
};

/**
 * What the lines join when a collateral is chosen (005/FR-037): who causes it, and what acts on
 * it. An item that acts on a driver is joined to the driver, because that is where it acts.
 */
export function chainOf(signals: readonly Signal[], at: number): Chain {
  const signal = signals[at]!;
  const drivers = signal.drivers.flatMap((own) => {
    const to = signals.findIndex(({ key, place }) => key === own.key && place);
    return to < 0 ? [] : [{ id: `via-${own.key}`, to, own }];
  });
  return {
    drivers,
    causes: signal.causes.map((own) => ({ id: `causa-${own.slug}`, to: at, own })),
    items: signal.items.map((own) => ({
      id: `item-${own.slug}`, to: drivers.find(({ own: { label } }) => label === own.via)?.to ?? at, own,
    })),
  };
}

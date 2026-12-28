import type { StackSummary } from '@x-nurse/contracts';
import type { BodyPlace, Sex } from '@x-nurse/ui/scene-layout';
import type {
  Cause, Effect, Signal, SignalItem,
} from './compound-scenes';

export type StackLink = Pick<StackSummary, 'slug' | 'name'>;

/** A label in the middle of a sentence: its first letter goes down, and an acronym stays. */
export const inSentence = (label: string, locale: 'en' | 'pt' = 'pt'): string => (
  /^\p{Lu}(?!\p{Lu})/u.test(label)
    ? `${label.charAt(0).toLocaleLowerCase(locale === 'en' ? 'en-GB' : 'pt-BR')}${label.slice(1)}` : label);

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
 * The place that stands for a collateral on the body of one sex (023/FR-022): its own, or the first
 * one where it acts in that sex. Null when nothing of it is on that body.
 */
export const placeIn = (
  { place, effects }: Pick<Signal, 'place' | 'effects'>,
  sex: Sex,
): BodyPlace | null => (place?.[sex] ? place
  : effects.find((own) => own.sex !== (sex === 'men' ? 'women' : 'men') && own.place[sex])?.place ?? null);

/**
 * Where each name stands around the body (005/FR-037): on the side of its own point, in the order
 * of the height, so no two lines of a side cross. A name without a point goes to the end.
 */
export function sidesOf(signals: readonly Pick<Signal, 'place' | 'effects'>[], sex: Sex): Sides {
  const spots = signals.map((signal, index) => {
    const { x, y } = placeIn(signal, sex)?.[sex] ?? { x: 0, y: -Infinity };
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

/** What a collateral does in one sex, and whether the other one differs (023/FR-022). */
export function effectsIn(
  { effects }: Pick<Signal, 'effects'>,
  asked: Sex | null,
): { sex: Sex; effects: Effect[]; only: 'both' | Sex | null } {
  const has = (sex: Sex) => effects.some((own) => own.sex === sex);
  const sex = asked ?? (has('women') && !has('men') ? 'women' : 'men');
  const shared = effects.some((own) => own.sex === 'both');
  let only: 'both' | Sex | null = null;
  if (!has('men') && !has('women')) only = 'both';
  else if (!shared && !has('men')) only = 'women';
  else if (!shared && !has('women')) only = 'men';
  return {
    sex: only === 'men' || only === 'women' ? only : sex,
    only,
    effects: effects.filter((own) => own.sex === 'both' || own.sex === (only === 'men' || only === 'women' ? only : sex)),
  };
}

/** Every point of the scene: one for each signal, and then the other places of the effects. */
export function pointsOf(
  signals: readonly Pick<Signal, 'place' | 'effects'>[],
): (Effect['place'] | null)[] {
  const own = signals.map(({ place }) => place);
  const known = new Set(own.map((place) => place?.slug));
  const more = new Map(signals.flatMap(({ effects }) => effects)
    .filter(({ place }) => !known.has(place.slug)).map(({ place }) => [place.slug, place]));
  return [...own, ...more.values()];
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

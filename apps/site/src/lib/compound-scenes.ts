import type { Prop } from '@x-nurse/ui/scene-layout';
import { productHref, type Product } from './catalog';
import { frequencyLabel } from './catalog-query';
import {
  halfLives, rangeLabel, remaining, type HalfLife,
} from './half-life';

/** One published half-life of one item: an item with two esters has two (005/FR-028). */
export type TimedForm = HalfLife & { slug: string; name: string; href: string; range: string };

/** The half-lives that can be drawn, from the shortest to the longest. */
export function timedForms(products: readonly Product[]): TimedForm[] {
  return products.flatMap((product) => halfLives(product.facts.halfLife).map((one) => ({
    ...one,
    slug: product.slug,
    name: product.name,
    href: productHref(product),
    range: rangeLabel(one),
  }))).sort((a, b) => a.high - b.high || a.name.localeCompare(b.name, 'pt-BR'));
}

/** Up to `limit` forms, spread from the shortest to the longest, one for each item at most. */
export function spreadForms(forms: readonly TimedForm[], limit: number): TimedForm[] {
  const seen = new Set<string>();
  // The longest form of an item is the one that shows its difference from the others.
  const single = [...forms].reverse()
    .filter(({ slug }) => !seen.has(slug) && seen.add(slug)).reverse();
  if (single.length <= limit) return single;
  return Array.from({ length: limit }, (_, index) => (
    single[Math.round((index * (single.length - 1)) / (limit - 1))]!
  ));
}

const DAY = 24;

/** The object of a form after some hours: a vial that empties, or a ring of 24 hours. */
export function timedProp(
  figure: 'ampoule' | 'dial',
  form: HalfLife,
  hours: number,
  color: string,
): Prop {
  if (figure === 'ampoule') return { kind: 'ampoule', color, ...remaining(form, hours) };
  const bars = Array.from({ length: DAY }, (_, hour) => remaining(form, hour));
  return {
    kind: 'dial',
    color,
    low: bars.map(({ low }) => low),
    high: bars.map(({ high }) => high),
    hour: Math.min(hours, DAY - 1),
  };
}

/** A vial filled by how long the half-life is, beside the longest one of the list. */
export function durationProp(form: HalfLife, longest: number, color: string): Prop {
  const share = (hours: number) => Math.max(0.06, Math.log1p(hours) / Math.log1p(longest));
  return {
    kind: 'ampoule', color, low: share(form.low), high: share(form.high),
  };
}

/** The last hour a slider shows: one day for a ring, or four half-lives in whole days. */
export function horizonOf(figure: 'ampoule' | 'dial', forms: readonly HalfLife[]): number {
  if (figure === 'dial') return DAY - 1;
  const longest = Math.max(0, ...forms.map(({ high }) => high));
  return Math.min(28, Math.max(1, Math.ceil((longest * 4) / DAY))) * DAY;
}

const timesADay: Record<string, number> = {
  'once-daily': 1, 'twice-daily': 2, 'three-times-daily': 3,
};

/** The published rhythm of an item: its label, and how many times a day when it is daily. */
export function rhythm(product: Product): { label: string; perDay: number } {
  const raw = product.profile.doseFrequency ?? '';
  return { label: frequencyLabel(raw), perDay: timesADay[raw] ?? 0 };
}

const drawers: [string, RegExp][] = [
  ['Aromatase', /aromatase/iu],
  ['SERMs', /\bserm\b|estrogen receptor modulator/iu],
  ['Eixo hormonal', /gonadotropin|gnrh|kiss1r|\blh\b/iu],
  ['Prolactina', /dopamine/iu],
  ['Colesterol', /reductase|npc1l1|statin|lipid/iu],
  ['Pressão', /beta.?blocker|angiotensin|diuretic/iu],
  ['Estrogênio', /estrogen/iu],
];

export type Drawer = { label: string; items: { slug: string; name: string; href: string }[] };

/** The drawers of the cabinet: the items by what their published class does. */
export function supplyDrawers(products: readonly Product[]): Drawer[] {
  const labelOf = ({ profile }: Product) => (
    drawers.find(([, test]) => test.test(profile.productClass ?? ''))?.[0] ?? 'Outros'
  );
  return [...drawers.map(([label]) => label), 'Outros'].flatMap((label) => {
    const items = products.filter((product) => labelOf(product) === label).map((product) => ({
      slug: product.slug, name: product.name, href: productHref(product),
    })).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    return items.length ? [{ label, items }] : [];
  });
}

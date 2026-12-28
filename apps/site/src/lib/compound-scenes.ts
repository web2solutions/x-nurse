import type {
  Collateral, CollateralEffect, CollateralEvidence, CollateralPath,
} from '@x-nurse/contracts';
import type { BodyPlace, Prop } from '@x-nurse/ui/scene-layout';
import type { Locale } from '@x-nurse/i18n';
import { productHref, publicProductHref, type Product } from './catalog';
import { frequencyLabel } from './catalog-query';
import {
  halfLives, rangeLabel, remaining, type HalfLife,
} from './half-life';
import {
  circumstances, classLabel, namesCompound, substanceKind, type Compound, type Context,
  type HarmDomain,
} from './harm-items';
import { slugOf } from './slug';

/** One published half-life of one item: an item with two esters has two (005/FR-028). */
export type TimedForm = HalfLife & { slug: string; name: string; href: string; range: string };

/** The half-lives that can be drawn, from the shortest to the longest. */
export function timedForms(products: readonly Product[], locale?: Locale): TimedForm[] {
  const hrefFor = (product: Product) => (
    locale ? publicProductHref(locale, product) : productHref(product)
  );
  return products.flatMap((product) => halfLives(product.facts.halfLife).map((one) => ({
    ...one,
    slug: product.slug,
    name: product.name,
    href: hrefFor(product),
    range: rangeLabel(one, locale ?? 'pt'),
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
  return Math.max(1, Math.ceil((longest * 4) / DAY)) * DAY;
}

const timesADay: Record<string, number> = {
  'once-daily': 1, 'twice-daily': 2, 'three-times-daily': 3,
};

/** The published rhythm of an item: its label, and how many times a day when it is daily. */
export function rhythm(product: Product): { label: string; perDay: number } {
  const raw = product.profile.doseFrequency ?? '';
  return { label: frequencyLabel(raw), perDay: timesADay[raw] ?? 0 };
}

export type SignalItem = {
  slug: string; name: string; href: string;
  /** What it is: a drug, a peptide, a plant, or a supplement. */
  kind: string;
  /** The published class, in Portuguese. */
  note: string;
  /** The driver it acts on, when it reaches this collateral only through that one. */
  via: string;
  halfLife: string;
  /** The stored circumstances: the cycles, the complaints, and whom they are about. */
  lines: string[];
  mitigations: string[];
};
/** One thing a public source says, with the way to it (023/FR-017). */
export type Source = Pick<
CollateralEvidence,
'productSlug' | 'role' | 'scope' | 'kind' | 'statement' | 'sourceTitle' | 'sourceUrl'
>;

/** Another collateral at one end of a path, with what the source says about the path. */
export type Link = Pick<CollateralPath, 'statement' | 'sourceTitle' | 'sourceUrl'>
& { key: string; label: string };

/** What a collateral does in one place of the body, in whom, and how (023/FR-022). */
export type Effect = Pick<CollateralEffect, 'sex' | 'what' | 'how' | 'look' | 'sourceTitle' | 'sourceUrl'>
& { place: BodyPlace };

/** A compound tied to a collateral: by itself, or only through its class. */
export type Cause = Compound & { href: string; own: boolean };

export type Signal = {
  key: string; label: string; says: string; place: BodyPlace | null; items: SignalItem[];
  causes: Cause[];
  effects: Effect[];
  sources: Source[];
  /** What the sources warn about: a risk of an item, or what it does not reach. */
  limits: Source[];
  /** What to do besides any item, with its source. */
  care: Collateral['care'];
  /** The collaterals that lead to this one, and the ones it leads to. */
  drivers: Link[];
  leads: Link[];
  /** Whether a record names one of the compounds for this collateral. */
  recorded: boolean;
};

/** One item under one collateral, with the record that says so; null when a source does. */
type Tie = { product: Product; key: string; context: Context | null; via?: string };

const OTHERS = 'Sem colateral gravado';

/** The compounds tied to a collateral, the ones that a record or a source names first. */
const causesOf = (
  key: string,
  { compounds, contexts, evidence }: HarmDomain,
  locale?: Locale,
): Cause[] => (
  compounds.flatMap((compound): Cause[] => {
    const href = locale ? publicProductHref(locale, compound) : productHref(compound);
    const said = evidence.filter(({ role, productSlug, collateralSlug }) => (
      role === 'cause' && productSlug === compound.slug && collateralSlug === key));
    const named = contexts.some((context) => (
      slugOf(context.collateral) === key && namesCompound(context, compound)));
    return said.length || named ? [{
      ...compound,
      href,
      own: named || said.some(({ scope }) => scope === 'compound'),
    }] : [];
  }).sort((a, b) => Number(b.own) - Number(a.own))
);

/** Each thing a source says once, about a compound itself before about its class. */
const sourcesOf = (
  key: string,
  slugs: ReadonlySet<string>,
  evidence: readonly CollateralEvidence[],
  limits: boolean,
): Source[] => [...new Map(evidence
  .filter(({ collateralSlug, productSlug, role }) => (
    collateralSlug === key && slugs.has(productSlug) && (role === 'limit') === limits))
  .sort((a, b) => Number(a.scope === 'class') - Number(b.scope === 'class'))
  .map((row) => [
    `${row.scope === 'class' ? '' : row.productSlug} ${row.role} ${row.sourceUrl}`, row,
  ])).values()];

/** What ties an item to collaterals by itself: its records and its sources. */
function tiesOf(product: Product, { contexts, evidence }: HarmDomain): Tie[] {
  const records = contexts.filter(({ productSlug }) => productSlug === product.slug)
    .map((context): Tie => ({ product, key: slugOf(context.collateral), context }));
  const recorded = new Set(records.map(({ key }) => key));
  const said = new Set(evidence.flatMap(({ role, productSlug, collateralSlug }) => (
    role === 'control' && productSlug === product.slug && !recorded.has(collateralSlug)
      ? [collateralSlug] : [])));
  const own = [...records, ...[...said].map((key): Tie => ({ product, key, context: null }))];
  if (own.length || product.type !== 'supply') return own;
  // A supply always belongs to the domain; without a record or a source it says so.
  return [{ product, key: slugOf(OTHERS), context: null }];
}

/**
 * The collaterals with what causes and what is used for each one, items in the order of the
 * products (005/AC-028.10, AC-028.11). Only a stored record or a public source ties an item to a
 * collateral. An item that acts on a driver also answers for what the driver leads to: saw palmetto
 * acts on DHT, and DHT leads to hair loss (023/FR-017). The stored collateral says where it stands
 * on the body (023/FR-019); a name that is not stored has no point.
 */
export function harmSignals(
  products: readonly Product[],
  known: Partial<HarmDomain> = {},
  locale?: Locale,
): Signal[] {
  const domain: HarmDomain = {
    contexts: [],
    compounds: [],
    collaterals: [],
    evidence: [],
    paths: [],
    effects: [],
    places: [],
    classes: [],
    ...known,
  };
  const {
    contexts, collaterals, evidence, paths, effects, places, classes, only,
  } = domain;
  const ties = products.flatMap((product) => tiesOf(product, domain));
  const names = new Map(contexts.map(({ collateral }) => [slugOf(collateral), collateral]));
  const others = slugOf(OTHERS);
  const labelOf = (key: string): string => (
    collaterals.find(({ slug }) => slug === key)?.label ?? names.get(key) ?? OTHERS);
  // The stored collaterals give the order; then any other name.
  const order = [...new Set([
    ...collaterals.map(({ slug }) => slug),
    ...[...names.keys()].sort((a, b) => names.get(a)!.localeCompare(names.get(b)!, 'pt-BR')),
    others,
  ])];
  return order.filter((key) => !only || only.includes(key)).flatMap((key) => {
    const into = paths.filter(({ effectSlug }) => effectSlug === key);
    const direct = ties.filter((tie) => tie.key === key);
    const held = new Set(direct.map(({ product }) => product));
    const own: Tie[] = [...direct, ...into.flatMap(({ causeSlug }) => ties
      .filter((tie) => tie.key === causeSlug && !held.has(tie.product))
      .map(({ product }) => ({
        product, key, context: null, via: labelOf(causeSlug),
      })))];
    const causes = causesOf(key, domain, locale);
    if (!own.length && !causes.length) return [];
    const stored = collaterals.find(({ slug }) => slug === key);
    const items = [...new Set(own.map(({ product }) => product))].map((product) => {
      const records = own.flatMap((tie) => (
        tie.product === product && tie.context ? [tie.context] : []));
      const href = locale ? publicProductHref(locale, product) : productHref(product);
      return {
        slug: product.slug,
        name: product.name,
        href,
        kind: substanceKind(product, classes),
        note: classLabel(product, classes),
        via: own.find((tie) => tie.product === product)?.via ?? '',
        halfLife: timedForms([product], locale)
          .map(({ form, range }) => (form ? `${range} (${form})` : range)).join(' · '),
        lines: circumstances(records),
        mitigations: [...new Set(records.flatMap(({ mitigation }) => mitigation ?? []))],
      };
    });
    const slugs = new Set([...items, ...causes].map(({ slug }) => slug));
    const link = (end: 'causeSlug' | 'effectSlug') => (path: CollateralPath): Link => ({
      key: path[end],
      label: labelOf(path[end]),
      statement: path.statement,
      sourceTitle: path.sourceTitle,
      sourceUrl: path.sourceUrl,
    });
    return [{
      key,
      label: labelOf(key),
      says: stored?.summary ?? '',
      place: places.find(({ slug }) => slug === stored?.place) ?? null,
      items,
      causes,
      effects: effects.filter(({ collateralSlug }) => collateralSlug === key)
        .flatMap(({ collateralSlug: _, placeSlug, ...effect }) => {
          const place = places.find(({ slug }) => slug === placeSlug);
          return place ? [{ ...effect, place }] : [];
        }),
      sources: sourcesOf(key, slugs, evidence, false),
      limits: sourcesOf(key, slugs, evidence, true),
      care: stored?.care ?? null,
      drivers: into.map(link('causeSlug')),
      leads: paths.filter(({ causeSlug }) => causeSlug === key).map(link('effectSlug')),
      recorded: contexts.some((context) => slugOf(context.collateral) === key
        && domain.compounds.some((compound) => namesCompound(context, compound))),
    }];
  });
}

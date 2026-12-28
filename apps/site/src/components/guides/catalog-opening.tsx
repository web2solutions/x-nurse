import type { CSSProperties, ReactNode } from 'react';
import type { ProductClass, StackSummary } from '@x-nurse/contracts';
import { cn } from '@x-nurse/ui';
import type { Locale } from '@x-nurse/i18n';
import Link from '../page-link';
import { siteLower, siteSay } from '../../lib/site-say';
import type { Product } from '../../lib/catalog';
import {
  durationProp, timedForms, timedProp, type Signal,
} from '../../lib/compound-scenes';
import {
  accentOf, domainGuides, drawnChains, type WorldType,
} from '../../lib/domain-guides';
import { objectives, type ObjectiveKey } from '../../lib/objectives';
import { itemFacts, type FactName } from '../../lib/item-facts';
import type { Band } from '../../lib/list-bands';
import {
  countKinds, kindNames, substanceKind, type KindKey,
} from '../../lib/harm-items';
import { stacksWith } from '../../lib/harm-map';
import SiteLocale from '../../lib/site-locale';
import { BandFilter } from './band-filter';
import { FigureList, type FigureEntry } from './figure-list';
import { OpeningFrame } from './guide-frame';
import { PeptideCurtain } from './peptide-curtain';
import { ListSignals, type InUse } from './signal-stage';

type Opening = {
  products: Product[]; list: Product[];
  objective: ObjectiveKey | '';
  objectiveHref: (key: ObjectiveKey | '') => string;
  bands: Band[]; band: string; bandTotal: number; bandHref: (key: string) => string;
  locale: Locale;
};

/** The published facts a scene shows about one item, without the one it already draws. */
const detail = (product: Product | undefined, drawn: FactName, locale: Locale) => (product ? {
  slug: product.slug,
  grade: product.facts.evidenceGrade,
  facts: itemFacts(product, '', locale).filter(([name]) => name !== drawn),
} : {});

/** Vials by duration, or rings of 24 hours: one for each published half-life of the result. */
const timed = (type: 'steroid' | 'SARM') => ({
  list, locale,
}: Opening): ReactNode => {
  const { color } = domainGuides[type];
  const forms = timedForms(list, locale);
  const longest = forms.at(-1)?.high ?? 1;
  if (!forms.length) return null;
  const bySlug = new Map(list.map((product) => [product.slug, product]));
  return (
    <FigureList
      layout={type === 'steroid' ? 'wall' : 'domains'}
      label={type === 'steroid' ? `${forms.length} ${siteSay(locale, 'ampolas por duração em 3D')}` : `${forms.length} ${siteSay(locale, 'relógios de 24 horas em 3D')}`}
      hint={type === 'steroid' ? siteSay(locale, 'Toque em uma ampola') : siteSay(locale, 'Toque em um relógio')}
      about={`${siteSay(locale, 'De')} ${forms[0]!.range} ${siteSay(locale, 'a')} ${forms.at(-1)!.range} ${siteSay(locale, 'de meia-vida')}`}
      scope={type}
      entries={forms.map((form) => ({
        href: form.href,
        name: form.form ? `${form.name} ${siteSay(locale, form.form)}` : form.name,
        note: `${siteSay(locale, 'Meia-vida de')} ${form.range}`,
        ...detail(bySlug.get(form.slug), 'Meia-vida', locale),
        prop: type === 'steroid' ? durationProp(form, longest, color)
          : { ...timedProp('dial', form, 0, color), hour: null } as FigureEntry['prop'],
      }))}
    />
  );
};

/** A shelf with one jar for each objective; a jar filters the list. */
const shelf = ({
  products, objective, objectiveHref, locale,
}: Opening): ReactNode => {
  const jars = objectives(products, locale);
  if (!jars.length) return null;
  return (
    <>
      <FigureList
        layout="wall"
        label={`${siteSay(locale, 'Prateleira com')} ${jars.length} ${siteSay(locale, 'potes em 3D')}`}
        hint={siteSay(locale, 'Toque em um pote')}
        entries={jars.map(({
          key, label, color, items,
        }) => ({
          href: objectiveHref(key),
          name: siteSay(locale, label),
          note: `${items.length} ${items.length === 1 ? siteSay(locale, 'suplemento') : siteSay(locale, 'suplementos')}`,
          prop: { kind: 'jar', color, pills: items.length },
        }))}
      />
      <nav aria-label={siteSay(locale, 'Objetivo')} className="flex flex-wrap justify-center gap-2 px-4 pb-8">
        {jars.map(({
          key, label, color, items,
        }) => (
          <Link
            key={key}
            href={objectiveHref(objective === key ? '' : key)}
            aria-current={objective === key ? 'true' : undefined}
            className={cn('inline-flex min-h-11 items-center gap-2 rounded-full border-2 px-4 text-sm font-semibold', objective === key && 'text-background')}
            style={{ borderColor: color, backgroundColor: objective === key ? color : undefined }}
          >
            {siteSay(locale, label)}<span className="font-mono text-xs opacity-80">{items.length}</span>
          </Link>
        ))}
      </nav>
    </>
  );
};

type SceneType = Exclude<WorldType, 'supply'>;

const openings: Record<SceneType, (opening: Opening) => ReactNode> = {
  peptide: ({ list, locale }) => {
    const chains = drawnChains(list, locale);
    return chains.length ? (
      <PeptideCurtain
        chains={chains}
        details={Object.fromEntries(list.map((product) => [product.slug, detail(product, 'Sequência', locale)]))}
      />
    ) : null;
  },
  steroid: timed('steroid'),
  SARM: timed('SARM'),
  supplement: shelf,
};

const bandNames: Record<SceneType, string> = {
  peptide: 'Tamanho', steroid: 'Duração', SARM: 'Duração', supplement: 'Objetivo',
};

/** The opening of one catalog list: its color, its count, and the scene of the result shown. */
export function CatalogOpening({
  type, title, total, ...opening
}: Opening & { type: SceneType; title: string; total: number }) {
  return (
    <OpeningFrame
      kind={type}
      title={type === 'SARM' ? title : siteLower(opening.locale, title)}
      total={total}
      locale={opening.locale}
      overlap
      tools={opening.bands.length ? (
        <BandFilter
          label={siteSay(opening.locale, bandNames[type])}
          bands={opening.bands}
          band={opening.band}
          total={opening.bandTotal}
          to={opening.bandHref}
          locale={opening.locale}
        />
      ) : null}
    >
      {openings[type](opening)}
    </OpeningFrame>
  );
}

/** The opening of harm control: the body fills the screen, with what relates to it (005/FR-037). */
export function HarmOpening({
  title, signals, band, bandHref, use, stacks, items, classes, kind, kindHref, locale,
}: {
  title: string; signals: Signal[];
  band: string; bandHref: (key: string) => string;
  use: InUse; stacks: StackSummary[];
  /** The items of the search, of every kind. */
  items: Product[];
  classes: readonly ProductClass[];
  kind: KindKey | ''; kindHref: (key: KindKey | '') => string;
  locale: Locale;
}) {
  const { color, slug } = domainGuides.supply;
  const keys = ['', ...signals.map(({ key }) => key)];
  const kinds = countKinds(items.map((own) => ({ kind: substanceKind(own, classes) })));
  return (
    <section
      style={{ '--domain': accentOf(color) } as CSSProperties}
      className="border-b border-border bg-[radial-gradient(60%_70%_at_50%_45%,color-mix(in_srgb,var(--domain)_20%,transparent),transparent)]"
      data-list-opening="supply"
    >
      <ListSignals
        title={title}
        use={use}
        signals={signals}
        chosen={band}
        hrefs={Object.fromEntries(keys.map((key) => [key, bandHref(key)]))}
        kinds={kinds.map(({ key, count }) => ({
          label: siteSay(locale, kindNames[key][count === 1 ? 0 : 1]),
          count,
          href: kindHref(kind === key ? '' : key),
          on: kind === key,
        }))}
        stacksOf={Object.fromEntries(
          signals.map((own) => [own.key, stacksWith(own.items, stacks)]),
        )}
        guide={SiteLocale.publicPath(locale, `/guia/${slug}`)}
        locale={locale}
        color={color}
        className="lg:h-[calc(100dvh-4.125rem)] lg:max-h-[60rem] lg:min-h-[41rem]"
      />
    </section>
  );
}

import type { ReactNode } from 'react';
import Link from 'next/link';
import { cn } from '@x-nurse/ui';
import type { Product } from '../../lib/catalog';
import { durationProp, timedForms, timedProp } from '../../lib/compound-scenes';
import { domainGuides, drawnChains, type WorldType } from '../../lib/domain-guides';
import { objectives, type ObjectiveKey } from '../../lib/objectives';
import { itemFacts, type FactName } from '../../lib/item-facts';
import type { Band } from '../../lib/list-bands';
import { BandFilter } from './band-filter';
import { FigureList, type FigureEntry } from './figure-list';
import { OpeningFrame } from './guide-frame';
import { PeptideCurtain } from './peptide-curtain';

type Opening = {
  products: Product[]; list: Product[]; objective: ObjectiveKey | '';
  objectiveHref: (key: ObjectiveKey | '') => string;
  bands: Band[]; band: string; bandTotal: number; bandHref: (key: string) => string;
};

/** The published facts a scene shows about one item, without the one it already draws. */
const detail = (product: Product | undefined, drawn: FactName) => (product ? {
  slug: product.slug,
  grade: product.facts.evidenceGrade,
  facts: itemFacts(product).filter(([name]) => name !== drawn),
} : {});

/** Vials by duration, or rings of 24 hours: one for each published half-life of the result. */
const timed = (type: 'steroid' | 'SARM') => ({ list }: Opening): ReactNode => {
  const { color } = domainGuides[type];
  const forms = timedForms(list);
  const longest = forms.at(-1)?.high ?? 1;
  if (!forms.length) return null;
  const bySlug = new Map(list.map((product) => [product.slug, product]));
  return (
    <FigureList
      layout={type === 'steroid' ? 'wall' : 'domains'}
      label={type === 'steroid' ? `${forms.length} ampolas por duração em 3D` : `${forms.length} relógios de 24 horas em 3D`}
      hint={type === 'steroid' ? 'Toque em uma ampola' : 'Toque em um relógio'}
      about={`De ${forms[0]!.range} a ${forms.at(-1)!.range} de meia-vida`}
      scope={type}
      entries={forms.map((form) => ({
        href: form.href,
        name: form.form ? `${form.name} ${form.form}` : form.name,
        note: `Meia-vida de ${form.range}`,
        ...detail(bySlug.get(form.slug), 'Meia-vida'),
        prop: type === 'steroid' ? durationProp(form, longest, color)
          : { ...timedProp('dial', form, 0, color), hour: null } as FigureEntry['prop'],
      }))}
    />
  );
};

/** A shelf with one jar for each objective; a jar filters the list. */
const shelf = ({ products, objective, objectiveHref }: Opening): ReactNode => {
  const jars = objectives(products);
  if (!jars.length) return null;
  return (
    <>
      <FigureList
        layout="wall"
        label={`Prateleira com ${jars.length} potes em 3D`}
        hint="Toque em um pote"
        entries={jars.map(({
          key, label, color, items,
        }) => ({
          href: objectiveHref(key),
          name: label,
          note: `${items.length} ${items.length === 1 ? 'suplemento' : 'suplementos'}`,
          prop: { kind: 'jar', color, pills: items.length },
        }))}
      />
      <nav aria-label="Objetivo" className="flex flex-wrap justify-center gap-2 px-4 pb-8">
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
            {label}<span className="font-mono text-xs opacity-80">{items.length}</span>
          </Link>
        ))}
      </nav>
    </>
  );
};

/** A cabinet with one drawer for each item of the result. */
const cabinet = ({ list }: Opening): ReactNode => (list.length ? (
  <FigureList
    layout="wall"
    label={`Armário com ${list.length} gavetas em 3D`}
    hint="Toque em uma gaveta"
    about="Veja os dados, compare ou abra a ficha"
    scope="supply"
    entries={list.map((product) => ({
      href: `/controle-de-danos/${product.slug}`,
      name: product.name,
      note: product.profile.productClass ?? '',
      ...detail(product, 'Classe'),
      prop: { kind: 'drawer', color: domainGuides.supply.color, label: product.name },
    }))}
  />
) : null);

const openings: Record<WorldType, (opening: Opening) => ReactNode> = {
  peptide: ({ list }) => {
    const chains = drawnChains(list);
    return chains.length ? (
      <PeptideCurtain
        chains={chains}
        details={Object.fromEntries(list.map((product) => [product.slug, detail(product, 'Sequência')]))}
      />
    ) : null;
  },
  steroid: timed('steroid'),
  SARM: timed('SARM'),
  supplement: shelf,
  supply: cabinet,
};

const bandNames: Record<WorldType, string> = {
  peptide: 'Tamanho', steroid: 'Duração', SARM: 'Duração', supplement: 'Objetivo', supply: 'Classe',
};

/** The opening of one catalog list: its color, its count, and the scene of the result shown. */
export function CatalogOpening({
  type, title, total, ...opening
}: Opening & { type: WorldType; title: string; total: number }) {
  return (
    <OpeningFrame
      kind={type}
      title={type === 'SARM' ? title : title.toLocaleLowerCase('pt-BR')}
      total={total}
      tools={opening.bands.length ? (
        <BandFilter
          label={bandNames[type]}
          bands={opening.bands}
          band={opening.band}
          total={opening.bandTotal}
          to={opening.bandHref}
        />
      ) : null}
    >
      {openings[type](opening)}
    </OpeningFrame>
  );
}

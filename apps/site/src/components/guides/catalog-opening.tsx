import type { CSSProperties, ReactNode } from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { cn } from '@x-nurse/ui';
import type { Product, ProductType } from '../../lib/catalog';
import { durationProp, timedForms, timedProp } from '../../lib/compound-scenes';
import { domainGuides, drawnChains } from '../../lib/domain-guides';
import { objectives, type ObjectiveKey } from '../../lib/objectives';
import { FigureList, type FigureEntry } from './figure-list';
import { PeptideCurtain } from './peptide-curtain';

type Opening = {
  products: Product[]; list: Product[]; objective: ObjectiveKey | '';
  objectiveHref: (key: ObjectiveKey | '') => string;
};

/** Vials by duration, or rings of 24 hours: one for each published half-life of the result. */
const timed = (type: 'steroid' | 'SARM') => ({ list }: Opening): ReactNode => {
  const { color } = domainGuides[type];
  const forms = timedForms(list);
  const longest = forms.at(-1)?.high ?? 1;
  if (!forms.length) return null;
  return (
    <FigureList
      layout={type === 'steroid' ? 'wall' : 'domains'}
      label={type === 'steroid' ? `${forms.length} ampolas por duração em 3D` : `${forms.length} relógios de 24 horas em 3D`}
      hint="Toque em uma ampola"
      entries={forms.map((form) => ({
        href: form.href,
        name: form.form ? `${form.name} ${form.form}` : form.name,
        note: `Meia-vida de ${form.range}`,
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
    entries={list.map((product) => ({
      href: `/insumos/${product.slug}`,
      name: product.name,
      note: product.profile.productClass ?? '',
      prop: { kind: 'drawer', color: domainGuides.supply.color, label: product.name },
    }))}
  />
) : null);

const openings: Partial<Record<ProductType, (opening: Opening) => ReactNode>> = {
  peptide: ({ list }) => {
    const chains = drawnChains(list);
    return chains.length ? <PeptideCurtain chains={chains} /> : null;
  },
  steroid: timed('steroid'),
  SARM: timed('SARM'),
  supplement: shelf,
  supply: cabinet,
};

/** True when the list of this type has its own opening (005/FR-029). */
export const hasOpening = (type: ProductType): boolean => type in openings;

/** The opening of one catalog list: its color, its count, and the scene of the result shown. */
export function CatalogOpening({
  type, title, total, ...opening
}: Opening & { type: ProductType; title: string; total: number }) {
  const { color, slug } = domainGuides[type as 'peptide'];
  const scene = openings[type]?.(opening) ?? null;
  return (
    <section
      style={{ '--domain': color } as CSSProperties}
      className="overflow-hidden rounded-3xl border border-[color-mix(in_srgb,var(--domain)_35%,var(--color-border))] bg-[linear-gradient(180deg,color-mix(in_srgb,var(--domain)_16%,var(--color-card)),var(--color-surface))]"
      data-list-opening={type}
    >
      <header className={cn('pointer-events-none relative z-10 flex flex-wrap items-start justify-between gap-4 p-6 sm:p-8', scene && 'sm:-mb-32')}>
        <h1 className="public-display text-4xl sm:text-6xl"><span className="text-[var(--domain)]">{total}</span> {type === 'SARM' ? title : title.toLocaleLowerCase('pt-BR')}</h1>
        <Link href={`/guia/${slug}`} className="pointer-events-auto inline-flex min-h-11 items-center gap-2 rounded-full border border-[var(--domain)] px-5 text-sm font-semibold hover:bg-[color-mix(in_srgb,var(--domain)_18%,transparent)]">Abrir o guia<ArrowRight className="size-4" aria-hidden /></Link>
      </header>
      {scene}
    </section>
  );
}

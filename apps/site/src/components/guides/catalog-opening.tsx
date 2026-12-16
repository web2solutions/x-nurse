import type { CSSProperties } from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import type { Product, ProductType } from '../../lib/catalog';
import { domainGuides, drawnChains } from '../../lib/domain-guides';
import { PeptideCurtain } from './peptide-curtain';

/** True when the list of this type has its own opening (005/FR-029, one wave at a time). */
export const hasOpening = (type: ProductType): boolean => type === 'peptide';

/** The opening of one catalog list: its color, its count, and the scene of the result shown. */
export function CatalogOpening({
  type, title, total, list,
}: {
  type: ProductType; title: string; total: number; list: Product[];
}) {
  const { color, slug } = domainGuides[type as 'peptide'];
  const chains = drawnChains(list);
  return (
    <section
      style={{ '--domain': color } as CSSProperties}
      className="overflow-hidden rounded-3xl border border-[color-mix(in_srgb,var(--domain)_35%,var(--color-border))] bg-[linear-gradient(180deg,color-mix(in_srgb,var(--domain)_16%,var(--color-card)),var(--color-surface))]"
      data-list-opening={type}
    >
      <header className={`pointer-events-none relative z-10 flex flex-wrap items-start justify-between gap-4 p-6 sm:p-8 ${chains.length > 0 ? 'sm:-mb-32' : ''}`}>
        <h1 className="public-display text-4xl sm:text-6xl"><span className="text-[var(--domain)]">{total}</span> {title.toLocaleLowerCase('pt-BR')}</h1>
        <Link href={`/guia/${slug}`} className="pointer-events-auto inline-flex min-h-11 items-center gap-2 rounded-full border border-[var(--domain)] px-5 text-sm font-semibold hover:bg-[color-mix(in_srgb,var(--domain)_18%,transparent)]">Abrir o guia<ArrowRight className="size-4" aria-hidden /></Link>
      </header>
      {chains.length > 0 ? <PeptideCurtain chains={chains} /> : null}
    </section>
  );
}

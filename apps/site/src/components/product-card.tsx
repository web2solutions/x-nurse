import Link from 'next/link';
import {
  ArrowUpRight, Atom, CalendarRange, Clock, Repeat, Scale, Syringe,
} from 'lucide-react';
import { Badge, PublishedText } from '@x-nurse/ui';
import {
  ChainArt, MoleculeThumb, PropArt, readableChain,
} from '@x-nurse/ui/scenes';
import { cardProp } from '../lib/card-prop';
import { cardLead } from '../lib/card-copy';
import { localText, productHref, type Product } from '../lib/catalog';
import { frequencyLabel, routeLabel } from '../lib/catalog-query';
import { structureFits } from '../lib/domain-guides';
import { CatalogGlyph } from './catalog-art';

export const gradeVariant = (g: string | null) => ({
  A: 'success', B: 'default', C: 'warning', D: 'danger',
} as const)[g as 'A'] ?? 'secondary';

const sameText = (left: string, right: string): boolean => (
  left.localeCompare(right, 'pt', { sensitivity: 'accent' }) === 0
);

const cycleLabel = (min: number | null, max: number | null): string | null => {
  if (min === null || max === null || max < min) return null;
  return min === max ? `${min} sem` : `${min}–${max} sem`;
};

export function ProductCard({ p, category }: { p: Product; category: string }) {
  const lead = cardLead(PublishedText.plain(localText(p.texts, 'summary')))
    || cardLead(p.index?.mechanism ?? '');
  const klass = p.profile.productClass;
  const chain = p.type === 'peptide' ? readableChain(p.index?.sequence) : null;
  const facts: [typeof Clock, string, string | null][] = [
    [Clock, 'Meia-vida', p.facts.halfLife],
    [Syringe, 'Via', routeLabel(p.facts.primaryRoute) || null],
    [Atom, 'Classe', klass && !sameText(klass, category) ? klass : null],
    [Repeat, 'Frequência', frequencyLabel(p.profile.doseFrequency) || null],
    [CalendarRange, 'Ciclo', cycleLabel(p.profile.cycleMinWeeks, p.profile.cycleMaxWeeks)],
    [Scale, 'Massa', p.index?.molarMass
      ? `${p.index.molarMass.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} g/mol` : null],
    [Atom, 'Sequência', chain ? `${chain.length} aminoácidos` : null],
  ];
  const shownFacts = facts
    .filter((entry): entry is [typeof Clock, string, string] => entry[2] !== null)
    .slice(0, 4);
  const prop = cardProp(p);
  const flat = chain ? (
    <ChainArt tokens={chain} className="relative max-h-28 w-[82%] transition-transform group-hover:scale-105 motion-reduce:transition-none" />
  ) : (
    <div className="relative grid size-20 place-items-center rounded-2xl border border-primary/25 bg-primary/10 transition-transform group-hover:scale-105">
      <CatalogGlyph type={p.type} className="size-14" />
    </div>
  );
  const drawing = prop ? (
    <PropArt prop={prop} className="relative h-40 transition-transform group-hover:scale-110 motion-reduce:transition-none" />
  ) : flat;
  return (
    <Link href={productHref(p)} className="public-surface-hover group flex w-full flex-col overflow-hidden rounded-2xl border border-border bg-card transition-colors hover:bg-elevated/40" data-design="product-card">
      <div className="relative flex h-48 items-center justify-center border-b border-border bg-surface">
        <div className="bg-grid absolute inset-0 opacity-30" aria-hidden />
        {structureFits(p) ? (
          <MoleculeThumb source={`/molecula/${p.slug}`} poster={drawing} className="size-full" />
        ) : drawing}
        {structureFits(p) ? (
          <span className="pointer-events-none absolute left-3 top-3 rounded-full border border-border bg-background/80 px-2 py-0.5 text-[11px] text-muted">Estrutura 3D</span>
        ) : null}
        {p.facts.evidenceGrade ? (
          <Badge variant={gradeVariant(p.facts.evidenceGrade)} className="absolute right-3 top-3">Evidência {p.facts.evidenceGrade}</Badge>
        ) : null}
      </div>
      <div className="flex flex-1 flex-col p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs text-muted">
              {category}
              {p.index?.peptideClass ? <span> · {p.index.peptideClass}</span> : null}
            </p>
            <h3 className="public-display mt-1 text-lg font-semibold tracking-tight group-hover:text-primary">{p.name}</h3>
          </div>
          <ArrowUpRight className="size-4 shrink-0 text-muted transition-colors group-hover:text-primary" aria-hidden />
        </div>
        {lead ? <p className="mt-2 line-clamp-2 text-sm text-muted">{lead}</p> : null}
        {shownFacts.length ? (
          <dl className="mt-4 grid grid-cols-2 gap-x-3 gap-y-2 border-t border-border pt-4">
            {shownFacts.map(([Icon, label, value]) => (
              <div key={label} className="min-w-0">
                <dt className="text-[11px] uppercase tracking-wide text-muted">{label}</dt>
                <dd className="mt-0.5 flex items-center gap-1.5 text-sm">
                  <Icon className="size-3.5 shrink-0 text-primary" aria-hidden />
                  <span className="truncate">{value}</span>
                </dd>
              </div>
            ))}
          </dl>
        ) : null}
      </div>
    </Link>
  );
}

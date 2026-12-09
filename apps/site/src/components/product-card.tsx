import Link from 'next/link';
import { ArrowUpRight, Clock, Syringe } from 'lucide-react';
import { Badge, PublishedText } from '@x-nurse/ui';
import { localText, productHref, type Product } from '../lib/catalog';
import { ProductGlyph } from './illustrations';

export const gradeVariant = (g: string | null) => ({
  A: 'success', B: 'default', C: 'warning', D: 'danger',
} as const)[g as 'A'] ?? 'secondary';

export function ProductCard({ p, category }: { p: Product; category: string }) {
  const facts: [typeof Clock, string, string | null][] = [
    [Clock, 'Meia-vida', p.facts.halfLife],
    [Syringe, 'Via', p.facts.primaryRoute],
  ];
  const shownFacts = facts.filter(([, , value]) => value);
  return (
    <Link href={productHref(p)} className="public-surface-hover group flex flex-col overflow-hidden rounded-2xl border border-border bg-card transition-colors hover:bg-elevated/40" data-design="product-card">
      <div className="relative flex h-32 items-center justify-center border-b border-border bg-surface">
        <div className="bg-grid absolute inset-0 opacity-30" aria-hidden />
        <div className="relative grid size-20 place-items-center rounded-2xl border border-primary/25 bg-primary/10 transition-transform group-hover:scale-105">
          <ProductGlyph seed={p.slug} className="size-14" />
        </div>
        {p.facts.evidenceGrade ? (
          <Badge variant={gradeVariant(p.facts.evidenceGrade)} className="absolute right-3 top-3">Evidência {p.facts.evidenceGrade}</Badge>
        ) : null}
      </div>
      <div className="flex flex-1 flex-col p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs text-muted">{category}</p>
            <h3 className="public-display mt-1 text-lg font-semibold tracking-tight group-hover:text-primary">{p.name}</h3>
          </div>
          <ArrowUpRight className="size-4 shrink-0 text-muted transition-colors group-hover:text-primary" aria-hidden />
        </div>
        <p className="mt-2 line-clamp-2 text-sm text-muted">{PublishedText.plain(localText(p.texts, 'summary'))}</p>
        {shownFacts.length ? (
          <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-border pt-4 text-xs">
            {shownFacts.map(([Icon, label, value]) => (
              <div key={label} className="flex items-center gap-1.5 text-muted">
                <Icon className="size-3.5" aria-hidden /><dt className="sr-only">{label}</dt><dd className="truncate">{value}</dd>
              </div>
            ))}
          </dl>
        ) : null}
      </div>
    </Link>
  );
}

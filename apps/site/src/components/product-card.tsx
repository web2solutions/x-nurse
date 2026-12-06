import Link from 'next/link';
import { ArrowUpRight, Clock, Syringe } from 'lucide-react';
import { Badge } from '@x-nurse/ui';
import { categoryName, type Product } from '@x-nurse/fixtures';

export const gradeVariant = (g: string) => ({ A: 'success', B: 'default', C: 'warning', D: 'danger' } as const)[g as 'A'] ?? 'secondary';

export function productHref(p: Product) {
  return `/${p.type === 'peptide' ? 'peptideos' : 'suplementos'}/${p.slug}`;
}

export function ProductCard({ p }: { p: Product }) {
  return (
    <Link href={productHref(p)} className="group flex flex-col rounded-xl border border-border bg-card p-5 transition-colors hover:border-primary/40 hover:bg-elevated/40">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs text-subtle">{categoryName(p.category)}</p>
          <h3 className="mt-1 text-lg font-semibold tracking-tight group-hover:text-primary">{p.name}</h3>
        </div>
        <ArrowUpRight className="size-4 text-subtle transition-colors group-hover:text-primary" aria-hidden />
      </div>
      <p className="mt-2 line-clamp-2 text-sm text-muted">{p.summary}</p>
      <div className="mt-4 flex flex-wrap gap-1.5">
        <Badge variant={gradeVariant(p.evidenceGrade)}>Evidência {p.evidenceGrade}</Badge>
        <Badge variant="secondary">{p.peptideClass}</Badge>
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-border pt-4 text-xs">
        <div className="flex items-center gap-1.5 text-muted"><Clock className="size-3.5" aria-hidden /><dt className="sr-only">Meia-vida</dt><dd className="truncate">{p.halfLife}</dd></div>
        <div className="flex items-center gap-1.5 text-muted"><Syringe className="size-3.5" aria-hidden /><dt className="sr-only">Via</dt><dd className="truncate">{p.route}</dd></div>
      </dl>
    </Link>
  );
}

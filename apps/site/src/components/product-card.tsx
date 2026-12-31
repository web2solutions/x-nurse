import type { Locale } from '@x-nurse/i18n';
import {
  ArrowUpRight, Atom, CalendarRange, Clock, Repeat, Scale, Syringe,
} from 'lucide-react';
import { Badge, PublishedText } from '@x-nurse/ui';
import {
  ChainArt, MoleculeThumb, PropArt, readableChain,
} from '@x-nurse/ui/scenes';
import Link from './page-link';
import { siteSay } from '../lib/site-say';
import { classLabel, type HarmDomain } from '../lib/harm-items';
import { cardProp } from '../lib/card-prop';
import { cardLead } from '../lib/card-copy';
import { localText, publicProductHref, type Product } from '../lib/catalog';
import { itemFacts, type FactName, type ItemFact } from '../lib/item-facts';
import { structureFits } from '../lib/domain-guides';
import { CatalogGlyph } from './catalog-art';

export const gradeVariant = (g: string | null) => ({
  A: 'success', B: 'default', C: 'warning', D: 'danger',
} as const)[g as 'A'] ?? 'secondary';

const factIcons: Record<FactName, typeof Clock> = {
  'Meia-vida': Clock, Via: Syringe, Classe: Atom, Frequência: Repeat, Ciclo: CalendarRange, Massa: Scale, Sequência: Atom,
};

export function ProductCard({
  p, category, kind, domain, locale,
}: {
  p: Product; category: string;
  /** What the item is, in a list that mixes types (023/FR-007). */
  kind?: string;
  /** What the site knows of harm control, for the signal of its items. */
  domain?: HarmDomain;
  locale: Locale;
}) {
  const lead = cardLead(PublishedText.plain(localText(p.texts, 'summary')))
    || cardLead(p.index?.mechanism ?? '');
  const chain = p.type === 'peptide' ? readableChain(p.index?.sequence) : null;
  const shownFacts = itemFacts(p, category, locale).map(([name, value]): ItemFact<FactName> => [
    name,
    // Harm control uses the stored Portuguese class; an unpublished label stays literal
    // (023/AC-019.2).
    name === 'Classe' && domain ? classLabel(p, domain.classes) : value,
  ]).slice(0, 4);
  const prop = cardProp(p, domain);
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
    <Link href={publicProductHref(locale, p)} className="public-surface-hover group flex w-full flex-col overflow-hidden rounded-2xl border border-border bg-card transition-colors hover:bg-elevated/40" data-design="product-card">
      <div className="relative flex h-48 items-center justify-center border-b border-border bg-surface">
        <div className="bg-grid absolute inset-0 opacity-30" aria-hidden />
        {structureFits(p) ? (
          <MoleculeThumb source={`/molecula/${p.slug}`} poster={drawing} className="size-full" />
        ) : drawing}
        {structureFits(p) ? (
          <span className="pointer-events-none absolute left-3 top-3 rounded-full border border-border bg-background/80 px-2 py-0.5 text-[11px] text-muted">{siteSay(locale, 'Estrutura 3D')}</span>
        ) : null}
        {p.facts.evidenceGrade ? (
          <Badge variant={gradeVariant(p.facts.evidenceGrade)} className="absolute right-3 top-3">{siteSay(locale, 'Evidência')} {p.facts.evidenceGrade}</Badge>
        ) : null}
      </div>
      <div className="flex flex-1 flex-col p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs text-muted">
              {kind ? <span className="font-semibold text-foreground">{siteSay(locale, kind)}</span> : category}
              {p.index?.peptideClass ? <span> · {p.index.peptideClass}</span> : null}
            </p>
            <h3 className="public-display mt-1 text-lg font-semibold tracking-tight group-hover:text-primary">{p.name}</h3>
          </div>
          <ArrowUpRight className="size-4 shrink-0 text-muted transition-colors group-hover:text-primary" aria-hidden />
        </div>
        {lead ? <p className="mt-2 line-clamp-2 text-sm text-muted">{lead}</p> : null}
        {shownFacts.length ? (
          <dl className="mt-4 grid grid-cols-2 gap-x-3 gap-y-2 border-t border-border pt-4">
            {shownFacts.map(([label, value]) => {
              const Icon = factIcons[label];
              return (
              <div key={label} className="min-w-0">
                <dt className="text-[11px] uppercase tracking-wide text-muted">{siteSay(locale, label)}</dt>
                <dd className="mt-0.5 flex items-center gap-1.5 text-sm">
                  <Icon className="size-3.5 shrink-0 text-primary" aria-hidden />
                  <span className="truncate">{siteSay(locale, value)}</span>
                </dd>
              </div>
              );
            })}
          </dl>
        ) : null}
      </div>
    </Link>
  );
}

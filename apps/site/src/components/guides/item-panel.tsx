'use client';

import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import type { ItemFact } from '../../lib/item-facts';
import { CompareToggle } from '../compare-tray';

/** What a scene says about its chosen item, and what can be done with it (005/AC-029.5). */
export type PanelItem = {
  href: string; name: string; note: string;
  slug?: string; facts?: ItemFact[]; grade?: string | null;
};

export function ItemPanel({ item, scope }: { item: PanelItem; scope?: string | undefined }) {
  const facts = [
    ...(item.grade ? [['Evidência', `Grau ${item.grade}`]] : []),
    ...(item.facts ?? []),
  ];
  return (
    <div data-testid="item-panel" className="text-center">
      <Link href={item.href} className="public-display inline-flex items-center gap-2 text-xl leading-tight hover:text-[var(--domain)] sm:text-2xl">{item.name}<ArrowRight className="size-5 shrink-0 text-[var(--domain)]" aria-hidden /></Link>
      <p className="text-sm text-muted">{item.note}</p>
      {facts.length ? (
        <dl className="mt-3 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-border bg-border text-left sm:grid-cols-4">
          {facts.slice(0, 4).map(([label, value]) => (
            <div key={label} className="min-w-0 bg-background/90 px-3 py-2">
              <dt className="text-[11px] uppercase tracking-wide text-muted">{label}</dt>
              <dd className="mt-0.5 line-clamp-2 text-sm font-medium" title={value}>{value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {scope && item.slug ? (
        <div className="mt-3 flex flex-wrap justify-center gap-2">
          <Link href={item.href} className="inline-flex min-h-11 items-center rounded-full bg-[var(--domain)] px-5 text-sm font-semibold text-background">Abrir ficha</Link>
          <CompareToggle scope={scope} slug={item.slug} name={item.name} className="min-h-11 px-5 text-sm" />
        </div>
      ) : null}
    </div>
  );
}

'use client';

import { cn } from '@x-nurse/ui';
import type { BenchAct } from '@x-nurse/ui/bench';
import type { DomainKind, HomeDomain } from '../lib/home-domains';
import Link from './page-link';
import { useSiteNumber, useSiteSay } from './site-locale-provider';

const shelves: readonly { act: BenchAct; kinds: readonly DomainKind[]; tone: string }[] = [
  { act: 'eat', kinds: ['food'], tone: '[--act:var(--domain-food)]' },
  {
    act: 'take',
    kinds: ['peptide', 'supplement', 'steroid', 'SARM', 'stack', 'supply'],
    tone: '[--act:var(--domain-compounds)]',
  },
  { act: 'train', kinds: ['exercise', 'program'], tone: '[--act:var(--domain-training)]' },
];

/** Every published catalog in the first screen, a link each, with its live count (005/FR-052). */
export function CatalogShelf({ domains, act }: { domains: readonly HomeDomain[]; act: BenchAct }) {
  const say = useSiteSay();
  const number = useSiteNumber();
  if (!domains.length) return null;
  return (
    <nav aria-label={say('Mapa dos catálogos')} className="relative z-10 border-t border-border bg-surface">
      <div className="mx-auto flex max-w-[96rem] flex-col lg:flex-row lg:px-4">
        {shelves.map(({ act: own, kinds, tone }) => {
          const shown = kinds.flatMap((kind) => domains.filter((domain) => domain.kind === kind));
          if (!shown.length) return null;
          return (
            <ul
              key={own}
              data-shelf={own}
              data-chosen={own === act}
              className={cn(
                'group/shelf relative grid grid-cols-3 border-b border-border px-2 py-2 last:border-b-0 lg:flex lg:flex-auto lg:border-b-0 lg:border-l lg:px-3 lg:py-3 lg:first:border-l-0',
                'before:absolute before:inset-x-0 before:-top-px before:h-[3px] before:origin-left before:scale-x-0 before:bg-[var(--act)] before:transition-transform before:duration-500 data-[chosen=true]:before:scale-x-100 motion-reduce:before:transition-none',
                tone,
              )}
            >
              {shown.map(({
                kind, href, label, count, unit,
              }) => (
                <li key={kind} data-live-item={kind} className="min-w-0 lg:flex-auto">
                  <Link
                    href={href}
                    data-live-section={kind}
                    aria-label={`${say(label)}: ${number(count)} ${say(unit)}`}
                    className="flex min-h-16 flex-col justify-center rounded-lg px-2 text-sm text-muted hover:bg-elevated hover:text-foreground"
                  >
                    <span
                      data-live-count={kind}
                      data-live-form="number"
                      className="public-display text-xl leading-tight tabular-nums text-foreground group-data-[chosen=true]/shelf:text-[var(--act)] xl:text-2xl"
                    >
                      {number(count)}
                    </span>
                    <span>{say(label)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          );
        })}
      </div>
    </nav>
  );
}

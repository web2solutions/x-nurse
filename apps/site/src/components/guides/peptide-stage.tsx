'use client';

import { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { cn } from '@x-nurse/ui';
import Link from '../page-link';
import { useSiteSay } from '../site-locale-provider';
import type { DrawnChain } from '../../lib/domain-guides';
import { ChainViewer } from './chain-viewer';
import { guideStage } from './guide-stage';

/** The first screen of the peptide guide: pick a name, turn its chain (005/FR-028). */
export function PeptideStage({ chains }: { chains: DrawnChain[] }) {
  const say = useSiteSay();

  const [slug, setSlug] = useState(chains[0]?.slug);
  const shown = chains.find((chain) => chain.slug === slug) ?? chains[0];
  if (!shown) return null;
  return (
    <div data-testid="peptide-stage">
      <ChainViewer tokens={shown.tokens} stage={guideStage} />
      <p className="mt-3 text-center">
        <Link href={shown.href} className="public-display inline-flex items-center gap-3 text-2xl text-foreground hover:text-[var(--domain)] sm:text-4xl">
          {shown.name}<ArrowRight className="size-6 shrink-0 text-[var(--domain)]" aria-hidden />
        </Link>
      </p>
      <div className="public-rail mx-auto mt-3 max-w-7xl px-4 pb-2 lg:px-8" role="group" aria-label={say('Escolha um peptídeo')}>
        {chains.map((chain) => (
          <button
            key={chain.slug}
            type="button"
            aria-pressed={chain.slug === shown.slug}
            onClick={() => setSlug(chain.slug)}
            className={cn(
              'min-h-11 shrink-0 rounded-full border px-4 text-sm transition-colors',
              chain.slug === shown.slug
                ? 'border-[var(--domain)] bg-[var(--domain)] font-semibold text-background'
                : 'border-border bg-background/70 text-muted hover:border-[var(--domain)] hover:text-foreground',
            )}
          >
            {chain.name}
          </button>
        ))}
      </div>
    </div>
  );
}

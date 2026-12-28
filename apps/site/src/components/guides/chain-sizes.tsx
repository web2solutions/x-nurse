'use client';

import { useMemo, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import {
  ChainArt, DomainStage, chainColors, residueInfo, type SceneSpec,
} from '@x-nurse/ui/scenes';
import { cn } from '@x-nurse/ui';
import Link from '../page-link';
import { useSiteSay } from '../site-locale-provider';
import type { DrawnChain } from '../../lib/domain-guides';

/** Every published chain on one slider: the chain grows as the visitor drags (005/FR-028). */
export function ChainSizes({ chains }: { chains: DrawnChain[] }) {
  const say = useSiteSay();

  const [at, setAt] = useState(Math.floor(chains.length / 2));
  const shown = chains[at];
  const tokens = shown?.tokens;
  const spec = useMemo<SceneSpec>(() => ({ kind: 'chain', colors: chainColors(tokens ?? []) }), [tokens]);
  if (!shown) return null;
  const longest = chains.at(-1)?.tokens.length ?? 1;
  return (
    <div data-testid="chain-sizes">
      <div className="relative isolate">
        <p className="public-display pointer-events-none absolute inset-0 -z-10 grid select-none place-items-center text-[min(46vw,26rem)] leading-none text-[color-mix(in_srgb,var(--domain)_20%,transparent)]" aria-hidden>{shown.tokens.length}</p>
        <DomainStage
          spec={spec}
          label={`${shown.name} ${say('em 3D')}`}
          nameOf={(index) => residueInfo(shown.tokens[index] ?? '').name}
          className="h-[min(60svh,34rem)] min-h-80"
          poster={<ChainArt tokens={shown.tokens} className="max-h-[78%] w-[min(88%,60rem)]" />}
        />
      </div>
      <div className="mx-auto max-w-5xl px-4">
        <p className="text-center" aria-live="polite">
          <Link href={shown.href} className="public-display inline-flex min-h-12 items-center gap-3 text-2xl hover:text-[var(--domain)] sm:text-4xl" data-testid="size-open">
            {shown.name}<ArrowRight className="size-6 shrink-0 text-[var(--domain)]" aria-hidden />
          </Link>
          <span className="block text-muted">{shown.tokens.length} {say('aminoácidos')}</span>
        </p>
        <div className="mt-6 flex h-20 items-end gap-px sm:gap-1" aria-hidden>
          {chains.map((chain, index) => (
            <span
              key={chain.slug}
              className={cn('min-w-0 flex-1 rounded-t-full transition-colors', index <= at ? 'bg-[var(--domain)]' : 'bg-border')}
              // The root keeps a chain of two visible beside one of 191.
              style={{ height: `${Math.sqrt(chain.tokens.length / longest) * 100}%` }}
            />
          ))}
        </div>
        <input
          type="range"
          min={0}
          max={chains.length - 1}
          value={at}
          onChange={(event) => setAt(Number(event.target.value))}
          aria-label={say('Tamanho do peptídeo')}
          aria-valuetext={`${shown.name}, ${shown.tokens.length} aminoácidos`}
          className="h-11 w-full cursor-grab accent-[var(--domain)] active:cursor-grabbing"
        />
      </div>
    </div>
  );
}

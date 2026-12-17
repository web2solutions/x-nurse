'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight } from 'lucide-react';
import {
  CurtainArt, DomainStage, chainColors, type SceneSpec,
} from '@x-nurse/ui/scenes';
import { lampOrder } from '../../lib/lamp-order';
import type { DrawnChain } from '../../lib/domain-guides';
import { StageStep } from './stage-step';

/** The opening of the peptide list: every chain of the result, hung by length (005/FR-029). */
export function PeptideCurtain({ chains: byLength }: { chains: DrawnChain[] }) {
  const chains = lampOrder(byLength);
  const router = useRouter();
  const [slug, setSlug] = useState<string | null>(null);
  const found = chains.findIndex((chain) => chain.slug === slug);
  const at = found < 0 ? null : found;
  // The list is a new array on every navigation; the scene changes only with its chains.
  const key = JSON.stringify(chains.map(({ tokens }) => chainColors(tokens)));
  const strands = useMemo(() => JSON.parse(key) as string[][], [key]);
  const spec = useMemo<SceneSpec>(() => ({ kind: 'curtain', strands }), [strands]);
  const shown = at === null ? null : chains[at];
  return (
    <div data-testid="peptide-curtain" data-strands={chains.length}>
      <DomainStage
        spec={spec}
        label={`${chains.length} peptídeos em 3D`}
        nameOf={(index) => chains[index]?.name}
        onOpen={(index) => { const chain = chains[index]; if (chain) router.push(chain.href); }}
        selected={at}
        onPick={(index) => setSlug(index === null ? null : chains[index]?.slug ?? null)}
        className="h-[min(68svh,42rem)] min-h-96"
        poster={<div className="public-rail size-full"><CurtainArt strands={strands} selected={at} className="h-full max-w-none shrink-0" /></div>}
      />
      <div className="mx-auto max-w-lg px-4 pb-6">
        <StageStep at={at} count={chains.length} previous="Colar anterior" next="Próximo colar" onStep={(index) => setSlug(chains[index]?.slug ?? null)}>
          <p className="min-h-14 text-center leading-tight">
            {shown ? (
              <>
                <Link href={shown.href} className="public-display inline-flex items-center gap-2 text-xl text-foreground hover:text-[var(--domain)]">{shown.name}<ArrowRight className="size-5 shrink-0 text-[var(--domain)]" aria-hidden /></Link>
                <span className="block text-sm text-muted">{shown.tokens.length} aminoácidos</span>
              </>
            ) : (
              <>
                <span className="public-display block text-xl">Puxe um fio</span>
                <span className="text-sm text-muted">Arraste para girar</span>
              </>
            )}
          </p>
        </StageStep>
      </div>
    </div>
  );
}

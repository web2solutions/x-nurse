'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  CurtainArt, DomainStage, chainColors, type SceneSpec,
} from '@x-nurse/ui/scenes';
import { useSiteSay } from '../site-locale-provider';
import { lampOrder } from '../../lib/lamp-order';
import type { DrawnChain } from '../../lib/domain-guides';
import { ItemPanel, type PanelItem } from './item-panel';
import { StageStep } from './stage-step';

/** The opening of the peptide list: every chain of the result, hung by length (005/FR-029). */
export function PeptideCurtain({ chains: byLength, details }: {
  chains: DrawnChain[]; details: Record<string, Pick<PanelItem, 'facts' | 'grade'>>;
}) {
  const say = useSiteSay();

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
        label={`${chains.length} ${say('peptídeos em 3D')}`}
        nameOf={(index) => chains[index]?.name}
        onOpen={(index) => { const chain = chains[index]; if (chain) router.push(chain.href); }}
        selected={at}
        onPick={(index) => setSlug(index === null ? null : chains[index]?.slug ?? null)}
        className="h-[min(68svh,42rem)] min-h-96"
        poster={<div className="public-rail size-full"><CurtainArt strands={strands} selected={at} className="h-full max-w-none shrink-0" /></div>}
      />
      <div className="mx-auto max-w-3xl px-4 pb-6">
        <StageStep at={at} count={chains.length} previous={say('Colar anterior')} next={say('Próximo colar')} onStep={(index) => setSlug(chains[index]?.slug ?? null)}>
          {shown ? (
            <ItemPanel scope="peptide" item={{ ...shown, note: `${shown.tokens.length} aminoácidos`, ...details[shown.slug] }} />
          ) : (
            <p className="min-h-14 text-center leading-tight">
              <span className="public-display block text-xl">{say('Puxe um fio')}</span>
              <span className="text-sm text-muted">{say('Veja os dados, compare ou abra a ficha')}</span>
            </p>
          )}
        </StageStep>
      </div>
    </div>
  );
}

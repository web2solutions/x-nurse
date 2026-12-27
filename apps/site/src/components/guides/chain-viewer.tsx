'use client';

import { useMemo, useState } from 'react';
import {
  ChainArt, DomainStage, chainColors, residueInfo, residueLegend, type SceneSpec,
} from '@x-nurse/ui/scenes';
import { useSiteSay } from '../site-locale-provider';
import { StageStep } from './stage-step';

/** One published chain to turn and touch, residue by residue (005/FR-028, FR-030). */
export function ChainViewer({ tokens, stage }: { tokens: string[]; stage: string }) {
  const say = useSiteSay();

  const [picked, setPicked] = useState<{ tokens: string[]; at: number } | null>(null);
  // A pick belongs to its chain: the next chain opens with none.
  const at = picked?.tokens === tokens ? picked.at : null;
  const setAt = (index: number | null) => setPicked(index === null ? null : { tokens, at: index });
  const spec = useMemo<SceneSpec>(() => ({ kind: 'chain', colors: chainColors(tokens) }), [tokens]);
  const residue = at === null ? null : residueInfo(tokens[at] ?? '');
  return (
    <div data-chain-viewer={tokens.length}>
      <DomainStage
        spec={spec}
        label={`${say('Corrente de')} ${tokens.length} ${say('aminoácidos em 3D')}`}
        nameOf={(index) => residueInfo(tokens[index] ?? '').name}
        selected={at}
        onPick={setAt}
        className={stage}
        poster={<ChainArt tokens={tokens} selected={at} className="max-h-[70%] w-[min(86%,54rem)]" />}
      />
      <div className="mx-auto w-full max-w-md px-4">
        <StageStep at={at} count={tokens.length} previous={say('Aminoácido anterior')} next={say('Próximo aminoácido')} onStep={setAt}>
          <p className="min-h-12 text-center text-sm leading-tight" data-testid="residue">
            {residue ? (
              <>
                <span className="block text-lg font-semibold" style={{ color: residueLegend[residue.kind].color }}>{residue.name}</span>
                <span className="text-muted">{(at ?? 0) + 1} de {tokens.length}</span>
              </>
            ) : (
              <>
                <span className="block text-lg font-semibold">{tokens.length} {say('aminoácidos')}</span>
                <span className="text-muted">{say('Toque em uma conta')}</span>
              </>
            )}
          </p>
        </StageStep>
      </div>
    </div>
  );
}

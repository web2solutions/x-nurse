'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import {
  DomainStage, PropRow, type Prop, type SceneSpec,
} from '@x-nurse/ui/scenes';
import type { Drawer } from '../../lib/compound-scenes';
import { guideStage } from './guide-frame';
import { StageStep } from './stage-step';

/** Open a drawer: the supplies of one class come out of it (005/FR-028). */
export function DrawerStage({ drawers, color }: { drawers: Drawer[]; color: string }) {
  const [at, setAt] = useState<number | null>(0);
  const figures = useMemo<Prop[]>(() => drawers.map(({ label }) => ({ kind: 'drawer', color, label })), [drawers, color]);
  const spec = useMemo<SceneSpec>(() => ({ kind: 'wall', figures }), [figures]);
  const open = at === null ? null : drawers[at];
  return (
    <div data-testid="drawer-stage">
      <DomainStage
        spec={spec}
        label={`Armário com ${drawers.length} gavetas em 3D`}
        selected={at}
        onPick={setAt}
        nameOf={(index) => { const drawer = drawers[index]; return drawer && `${drawer.label}: ${drawer.items.length}`; }}
        className={guideStage}
        poster={<PropRow props={figures} selected={at} />}
      />
      <div className="mx-auto max-w-4xl px-4">
        <StageStep at={at} count={drawers.length} previous="Gaveta anterior" next="Próxima gaveta" onStep={setAt}>
          <p className="public-display text-center text-2xl sm:text-4xl">{open ? open.label : 'Toque em uma gaveta'}</p>
        </StageStep>
        <ul className="mt-4 flex min-h-14 flex-wrap justify-center gap-2" data-testid="drawer-items">
          {(open?.items ?? []).map((item) => (
            <li key={item.slug}>
              <Link href={item.href} className="inline-flex min-h-12 items-center gap-2 rounded-full border border-[var(--domain)] bg-background/80 px-5 font-semibold hover:bg-[var(--domain)] hover:text-background">{item.name}<ArrowRight className="size-4" aria-hidden /></Link>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

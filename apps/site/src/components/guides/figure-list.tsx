'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  DomainStage, PropRow, type Prop, type SceneSpec,
} from '@x-nurse/ui/scenes';
import { useSiteSay } from '../site-locale-provider';
import { ItemPanel, type PanelItem } from './item-panel';
import { StageStep } from './stage-step';

export type FigureEntry = PanelItem & { prop: Prop };

/** The opening of a list: one object for each result, and the chosen one opens (005/FR-029). */
export function FigureList({
  entries, layout, label, hint, scope, about,
}: {
  entries: FigureEntry[];
  /** A turntable always has one in front; a wall starts with none chosen. */
  layout: 'domains' | 'wall';
  label: string;
  hint: string;
  /** The comparison the chosen item can join; absent when the list has none. */
  scope?: string;
  about?: string;
}) {
  const say = useSiteSay();
  const aboutText = about ?? say('Dois cliques abrem');
  const router = useRouter();
  const first = layout === 'domains' ? 0 : null;
  const [chosen, setChosen] = useState<string | null>(null);
  const found = entries.findIndex(({ href }) => href === chosen);
  const at = found < 0 ? first : found;
  // The list is a new array on every navigation; the scene changes only with what it draws.
  const key = JSON.stringify(entries.map(({ prop }) => prop));
  const figures = useMemo(() => JSON.parse(key) as Prop[], [key]);
  const spec = useMemo<SceneSpec>(() => ({ kind: layout, figures }), [layout, figures]);
  const pick = (index: number | null) => {
    setChosen(index === null ? null : entries[index]?.href ?? null);
  };
  const shown = at === null ? null : entries[at];
  return (
    <div data-testid="figure-list" data-figures={entries.length}>
      <DomainStage
        spec={spec}
        label={label}
        selected={at}
        onPick={pick}
        onOpen={(index) => { const entry = entries[index]; if (entry) router.push(entry.href); }}
        nameOf={(index) => entries[index]?.name}
        className="h-[min(64svh,38rem)] min-h-96"
        poster={<PropRow props={figures} selected={at} />}
      />
      <div className="mx-auto max-w-3xl px-4 pb-6">
        <StageStep at={at} count={entries.length} previous={say('Item anterior')} next={say('Próximo item')} onStep={pick}>
          {shown ? <ItemPanel item={shown} scope={scope} /> : (
            <p className="min-h-14 text-center leading-tight">
              <span className="public-display block text-xl">{hint}</span>
              <span className="text-sm text-muted">{aboutText}</span>
            </p>
          )}
        </StageStep>
      </div>
    </div>
  );
}

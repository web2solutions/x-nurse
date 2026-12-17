'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight } from 'lucide-react';
import {
  DomainStage, PropRow, type Prop, type SceneSpec,
} from '@x-nurse/ui/scenes';
import { StageStep } from './stage-step';

export type FigureEntry = { href: string; name: string; note: string; prop: Prop };

/** The opening of a list: one object for each result, and the chosen one opens (005/FR-029). */
export function FigureList({
  entries, layout, label, hint,
}: {
  entries: FigureEntry[];
  /** A turntable always has one in front; a wall starts with none chosen. */
  layout: 'domains' | 'wall';
  label: string;
  hint: string;
}) {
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
      <div className="mx-auto max-w-lg px-4 pb-6">
        <StageStep at={at} count={entries.length} previous="Item anterior" next="Próximo item" onStep={pick}>
          <p className="min-h-14 text-center leading-tight">
            {shown ? (
              <>
                <Link href={shown.href} className="public-display inline-flex items-center gap-2 text-xl hover:text-[var(--domain)]">{shown.name}<ArrowRight className="size-5 shrink-0 text-[var(--domain)]" aria-hidden /></Link>
                <span className="block text-sm text-muted">{shown.note}</span>
              </>
            ) : (
              <>
                <span className="public-display block text-xl">{hint}</span>
                <span className="text-sm text-muted">Dois cliques abrem</span>
              </>
            )}
          </p>
        </StageStep>
      </div>
    </div>
  );
}

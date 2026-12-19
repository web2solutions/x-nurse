'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight } from 'lucide-react';
import { cn } from '@x-nurse/ui';
import { DomainStage, PropArt, type SceneSpec } from '@x-nurse/ui/scenes';
import type { Objective } from '../../lib/objectives';
import { guideStage } from './guide-frame';
import { StageStep } from './stage-step';

/** Choose an objective: its supplements fall into the jar, bigger by score (005/FR-028). */
export function JarStage({ objectives }: { objectives: Objective[] }) {
  const router = useRouter();
  // It opens on the fullest jar: the one with the most to see.
  const [chosen, setChosen] = useState(() => (
    [...objectives].sort((a, b) => b.items.length - a.items.length)[0]?.key
  ));
  const [at, setAt] = useState<number | null>(null);
  const shown = objectives.find(({ key }) => key === chosen) ?? objectives[0];
  const spec = useMemo<SceneSpec>(() => ({
    kind: 'pour',
    pills: (shown?.items ?? []).map(({ score }) => ({
      color: shown?.color ?? '#f472b6', size: 0.75 + score * 0.06,
    })),
  }), [shown]);
  if (!shown) return null;
  const item = at === null ? null : shown.items[at];
  return (
    <div data-testid="jar-stage" data-objective={shown.key} data-pills={shown.items.length}>
      <div className="mt-6 flex flex-wrap justify-center gap-2 px-4" role="group" aria-label="Objetivo">
        {objectives.map(({ key, label, color }) => (
          <button
            key={key}
            type="button"
            aria-pressed={key === shown.key}
            onClick={() => { setChosen(key); setAt(null); }}
            className={cn('public-display min-h-12 rounded-full border-2 px-5 transition-colors', key === shown.key ? 'text-background' : 'bg-background/70 text-foreground')}
            style={{ borderColor: color, backgroundColor: key === shown.key ? color : undefined }}
          >
            {label}
          </button>
        ))}
      </div>
      <DomainStage
        spec={spec}
        label={`Pote de ${shown.label.toLocaleLowerCase('pt-BR')} com ${shown.items.length} suplementos em 3D`}
        selected={at}
        onPick={setAt}
        onOpen={(index) => { const open = shown.items[index]; if (open) router.push(open.href); }}
        nameOf={(index) => shown.items[index]?.name}
        className={guideStage}
        poster={<PropArt prop={{ kind: 'jar', color: shown.color, pills: shown.items.length }} className="h-[80%]" />}
      />
      <div className="mx-auto max-w-2xl px-4">
        <StageStep at={at} count={shown.items.length} previous="Cápsula anterior" next="Próxima cápsula" onStep={setAt}>
          <p className="min-h-20 text-center leading-tight" data-testid="jar-item">
            {item ? (
              <>
                <Link href={item.href} className="public-display inline-flex items-center gap-3 text-2xl hover:text-[var(--domain)] sm:text-4xl">{item.name}<ArrowRight className="size-6 shrink-0 text-[var(--domain)]" aria-hidden /></Link>
                <span className="mt-1 block text-muted">{shown.label} {item.score} de 10 na ficha</span>
              </>
            ) : (
              <>
                <span className="public-display block text-2xl sm:text-4xl">{shown.items.length} no pote</span>
                <span className="mt-1 block text-muted">Toque em uma cápsula. A maior tem a nota mais alta.</span>
              </>
            )}
          </p>
        </StageStep>
      </div>
    </div>
  );
}

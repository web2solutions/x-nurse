'use client';

import { useMemo, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { cn } from '@x-nurse/ui';
import {
  AtlasCredit, DomainStage, PropArt, type SceneSpec,
} from '@x-nurse/ui/scenes';
import { muscleLabel, partId, type BodyExercise } from '../lib/training-scenes';
import Link from './page-link';
import { useSiteSay } from './site-locale-provider';

type Muscle = NonNullable<BodyExercise['muscle']>;
/** A muscle group with the exercises the home page shows, and how many are published. */
export type HomeMuscle = {
  muscle: Muscle; total: number; exercises: Pick<BodyExercise, 'name' | 'href' | 'equipment'>[];
};

/** Choose a muscle; the body lights it and its exercises show (005/FR-053, AC-053.3). */
export function HomeBody({ groups, color, list }: {
  groups: readonly HomeMuscle[]; color: string; list: string;
}) {
  const say = useSiteSay();
  const [at, setAt] = useState(0);
  const spec = useMemo<SceneSpec>(
    () => ({ kind: 'body', color, muscles: groups.map(({ muscle }) => muscle) }),
    [color, groups],
  );
  const chosen = groups[at];
  if (!chosen) return null;
  const { muscle: lit, exercises, total } = chosen;
  return (
    <div data-testid="home-body" data-muscle={lit} className="grid grid-cols-[minmax(0,1fr)] items-center gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:gap-12">
      <div>
        <DomainStage
          spec={spec}
          label={`${say('Corpo com')} ${groups.length} ${say('grupos musculares em 3D')}`}
          selected={at}
          onPick={(index) => { if (index !== null) setAt(index); }}
          nameOf={(index) => (groups[index] ? say(muscleLabel(groups[index].muscle)) : undefined)}
          releases
          className="h-[26rem] [--domain:var(--act)]"
          poster={<PropArt prop={{ kind: 'body', color, lit }} className="h-[92%]" />}
        />
        <AtlasCredit className="mt-1 text-center" />
      </div>
      <div className="min-w-0">
        <div className="flex flex-wrap gap-2" role="group" aria-label={say('Grupo muscular')}>
          {groups.map(({ muscle, total: own }, index) => (
            <button
              key={muscle}
              type="button"
              aria-pressed={at === index}
              onClick={() => setAt(index)}
              className={cn(
                'inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm font-semibold',
                at === index ? 'border-[var(--act)] bg-[var(--act)] text-background' : 'border-border bg-card hover:border-[var(--act)]',
              )}
            >
              {say(muscleLabel(muscle))}<span className="tabular-nums opacity-85">{own}</span>
            </button>
          ))}
        </div>
        <ul data-testid="home-body-exercises" aria-live="polite" className="mt-5 divide-y divide-border border-y border-border">
          {exercises.map(({ name, href, equipment }) => (
            <li key={href}>
              <Link href={href} className="flex min-h-12 items-center justify-between gap-4 py-2 hover:text-[var(--act)]">
                <span className="min-w-0 font-semibold">{name}</span>
                <span className="shrink-0 text-sm text-muted">{say(equipment)}</span>
              </Link>
            </li>
          ))}
        </ul>
        <Link href={`${list}#${partId(lit)}`} data-domain="exercise" className="mt-4 inline-flex items-center gap-2 font-semibold text-[var(--act)] hover:underline">
          {`${say('Ver')} ${total} ${say(total === 1 ? 'exercício' : 'exercícios')}: ${say(muscleLabel(lit)).toLocaleLowerCase()}`}
          <ArrowRight className="size-4" aria-hidden />
        </Link>
      </div>
    </div>
  );
}

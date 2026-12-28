'use client';

import { useMemo, useState, type ReactNode } from 'react';
import { ArrowRight } from 'lucide-react';
import { cn } from '@x-nurse/ui';
import {
  AtlasCredit, DomainStage, PropArt, type SceneSpec,
} from '@x-nurse/ui/scenes';
import Link from '../page-link';
import { useSiteSay } from '../site-locale-provider';
import { muscleLabel, partId, type BodyPart } from '../../lib/training-scenes';

/**
 * Touch a muscle: it lights, and its exercises show (005/FR-028). In the list (`jump`) it leads to
 * the group on the same page.
 */
export function BodyStage({
  parts, color, jump = false, className,
}: {
  parts: BodyPart[]; color: string; jump?: boolean; className: string;
}) {
  const say = useSiteSay();

  const groups = useMemo(
    () => parts.flatMap(({ muscle, ...part }) => (muscle ? [{ ...part, muscle }] : [])),
    [parts],
  );
  const spec = useMemo<SceneSpec>(
    () => ({ kind: 'body', color, muscles: groups.map(({ muscle }) => muscle) }),
    [color, groups],
  );
  // The guide opens with the fullest group lit; the list opens on the whole body.
  const [at, setAt] = useState<number | null>(() => (jump ? null : groups.reduce(
    (best, { exercises }, index) => (
      exercises.length > groups[best]!.exercises.length ? index : best
    ),
    0,
  )));
  if (groups.length === 0) return null;
  const shown = at === null ? null : groups[at] ?? null;
  const pick = (index: number | null) => {
    setAt(index);
    const group = index === null ? null : groups[index];
    if (!jump || !group) return;
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    document.getElementById(partId(group.muscle))
      ?.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' });
  };
  let detail: ReactNode = null;
  if (!jump && shown) {
    detail = (
      <>
        <p className="public-display mt-6 text-3xl sm:text-5xl" aria-live="polite">{shown.label}</p>
        <ul className="mt-3 divide-y divide-border border-y border-border" data-testid="body-exercises">
          {shown.exercises.map((exercise) => (
            <li key={exercise.href}>
              <Link href={exercise.href} className="flex min-h-14 items-center justify-between gap-4 text-lg font-semibold hover:text-[var(--domain)]">
                <span>{exercise.name}{exercise.equipment ? <span className="block text-sm font-normal text-muted">{exercise.equipment}</span> : null}</span>
                <ArrowRight className="size-5 shrink-0 text-[var(--domain)]" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      </>
    );
  }
  return (
    <div data-testid="body-stage" data-muscle={shown?.muscle ?? ''} className="mx-auto grid max-w-6xl items-center gap-6 px-4 pb-6 md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
      <div>
      <DomainStage
        spec={spec}
        label={`${say('Corpo com')} ${groups.length} ${say('grupos musculares em 3D')}`}
        selected={at}
        onPick={pick}
        nameOf={(index) => groups[index]?.label}
        className={className}
        poster={<PropArt prop={{ kind: 'body', color, lit: shown?.muscle ?? null }} className="h-[88%]" />}
      />
      <AtlasCredit className="mt-2" />
      </div>
      <div>
        <div className="flex flex-wrap gap-2" role="group" aria-label={say('Grupo muscular')}>
          {groups.map(({ muscle, exercises }, index) => (
            <button
              key={muscle}
              type="button"
              aria-pressed={at === index}
              onClick={() => pick(index)}
              className={cn('public-display inline-flex min-h-12 items-center gap-2 rounded-full border-2 border-[var(--domain)] px-5 transition-colors', at === index ? 'bg-[var(--domain)] text-background' : 'bg-background/70')}
            >
              {muscleLabel(muscle)}<span className="text-sm opacity-80">{exercises.length}</span>
            </button>
          ))}
        </div>
        {detail}
      </div>
    </div>
  );
}

'use client';

import { useMemo, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { cn } from '@x-nurse/ui';
import { DomainStage, PropArt, type SceneSpec } from '@x-nurse/ui/scenes';
import type { ProgramPage } from '@x-nurse/contracts';
import Link from '../page-link';
import { useSiteSay } from '../site-locale-provider';
import { dayBar, plateColor, restLabel } from '../../lib/training-scenes';

export type LoadedProgram = { title: string; href: string; days: ProgramPage['structure'] };

/** Change the day: the bar takes one plate for each set (005/FR-028, FR-030). */
export function BarStage({
  programs, color, linked = true, className,
}: {
  programs: LoadedProgram[]; color: string;
  /** False on the page of the program itself. */
  linked?: boolean;
  className: string;
}) {
  const say = useSiteSay();

  const [at, setAt] = useState(0);
  const [dayAt, setDayAt] = useState(0);
  const program = programs[at];
  const day = program?.days[dayAt];
  const bar = useMemo(() => (day ? dayBar(day, color) : null), [day, color]);
  const spec = useMemo<SceneSpec | null>(() => (bar ? { kind: 'domains', figures: [bar] } : null), [bar]);
  if (!program || !day || !bar || !spec) return null;
  const sets = day.lines.reduce((sum, { setCount }) => sum + setCount, 0);
  return (
    <div data-testid="bar-stage" data-sets={sets}>
      {programs.length > 1 ? (
        <div className="mt-6 flex flex-wrap justify-center gap-2 px-4" role="group" aria-label={say('Programa')}>
          {programs.map(({ title, href }, index) => (
            <button key={href} type="button" aria-pressed={index === at} onClick={() => { setAt(index); setDayAt(0); }} className={cn('public-display min-h-12 rounded-full border-2 border-[var(--domain)] px-5', index === at ? 'bg-[var(--domain)] text-background' : 'bg-background/70')}>{title}</button>
          ))}
        </div>
      ) : null}
      <DomainStage
        spec={spec}
        label={`${say('Barra com')} ${sets} ${say('anilhas em 3D')}`}
        selected={0}
        onPick={() => {}}
        className={className}
        poster={<PropArt prop={bar} className="h-[85%]" />}
      />
      <div className="mx-auto max-w-3xl px-4">
        <div className="flex gap-2 overflow-x-auto pb-2" role="group" aria-label={say('Dia')}>
          {program.days.map(({ label }, index) => (
            <button key={index} type="button" aria-pressed={index === dayAt} onClick={() => setDayAt(index)} className={cn('min-h-12 flex-1 whitespace-nowrap rounded-xl border px-4 font-semibold', index === dayAt ? 'border-[var(--domain)] bg-[color-mix(in_srgb,var(--domain)_18%,transparent)]' : 'border-border text-muted hover:border-[var(--domain)]')}>{label}</button>
          ))}
        </div>
        <p className="public-display mt-4 text-center text-3xl" aria-live="polite" data-testid="bar-sets">{sets} {say('séries')}</p>
        <ol className="mt-4 divide-y divide-border border-y border-border" aria-label={`${say('Exercícios de')} ${day.label}`}>
          {day.lines.map((line, index) => (
            <li key={index} className="flex min-h-14 items-center gap-4">
              <span className="h-8 w-2 shrink-0 rounded-sm" style={{ backgroundColor: plateColor(index) }} aria-hidden />
              <span className="min-w-0 flex-1 text-lg font-semibold">{line.exerciseName}</span>
              <span className="text-right text-sm text-muted"><strong className="public-display block text-lg text-foreground">{line.setCount} × {line.repLow === line.repHigh ? line.repLow : `${line.repLow}–${line.repHigh}`}</strong>{line.restSeconds === null ? null : `${restLabel(line.restSeconds)} de descanso`}</span>
            </li>
          ))}
        </ol>
        {linked ? <p className="mt-5 text-center"><Link href={program.href} className="public-display inline-flex min-h-11 items-center gap-3 text-xl hover:text-[var(--domain)]">{program.title}<ArrowRight className="size-5 text-[var(--domain)]" aria-hidden /></Link></p> : null}
      </div>
    </div>
  );
}

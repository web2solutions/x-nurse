'use client';

import { useMemo, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { cn } from '@x-nurse/ui';
import {
  DomainStage, PropArt, type Prop, type SceneSpec,
} from '@x-nurse/ui/scenes';
import Link from '../page-link';
import { useSiteSay } from '../site-locale-provider';
import { isIn, type StackPlan } from '../../lib/stack-scenes';
import { StageStep } from './stage-step';

/** Drag the week: the compounds of a stack enter and leave its tower (005/FR-028, FR-030). */
export function TowerStage({
  plans, color, linked = true, className,
}: {
  plans: StackPlan[]; color: string;
  /** False on the page of the stack itself. */
  linked?: boolean;
  className: string;
}) {
  const say = useSiteSay();

  const [at, setAt] = useState(0);
  const [time, setTime] = useState(1);
  const plan = plans[at];
  const tower = useMemo<Prop>(() => ({
    kind: 'tower',
    color,
    height: 1,
    floors: (plan?.blocks ?? []).map((block) => ({ color: block.color, on: isIn(block, time) })),
  }), [plan, time, color]);
  const spec = useMemo<SceneSpec>(() => ({ kind: 'domains', figures: [tower] }), [tower]);
  if (!plan) return null;
  const unit = plan.span === 'week' ? say('Semana') : say('Dia');
  const inside = plan.blocks.filter((block) => isIn(block, time));
  const title = (
    <Link href={plan.href} className="public-display flex items-center justify-center gap-3 text-center text-2xl leading-tight hover:text-[var(--domain)] sm:text-3xl">{plan.name}<ArrowRight className="size-6 shrink-0 text-[var(--domain)]" aria-hidden /></Link>
  );
  return (
    <div data-testid="tower-stage" data-inside={inside.length}>
      <div className="mx-auto grid max-w-6xl items-center px-4 md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <div className="relative isolate">
          <p className="public-display pointer-events-none absolute inset-x-0 top-1/2 -z-10 -translate-y-1/2 select-none text-center text-[min(48vw,20rem)] leading-none text-[color-mix(in_srgb,var(--domain)_22%,transparent)]" aria-hidden>{time}</p>
          <DomainStage
            spec={spec}
            label={`${say('Torre de')} ${plan.name} ${say('com')} ${inside.length} ${say('blocos em 3D')}`}
            selected={0}
            onPick={() => {}}
            className={className}
            poster={<PropArt prop={tower} className="h-[85%]" />}
          />
        </div>
        <div>
          {linked && plans.length === 1 ? title : null}
          {plans.length > 1 ? (
            <StageStep at={at} count={plans.length} previous={say('Stack anterior')} next={say('Próximo stack')} onStep={(index) => { setAt(index); setTime(1); }}>
              {title}
            </StageStep>
          ) : null}
          <ul className="mt-5 flex flex-wrap gap-2" aria-label={say('Compostos')}>
            {plan.blocks.map((block) => {
              const on = isIn(block, time);
              const label = (
                <>
                  <span className="size-3.5 shrink-0 rounded-sm" style={{ backgroundColor: block.color }} aria-hidden />
                  {block.name}
                  <span className="sr-only">{on ? ', dentro' : ', fora'}</span>
                </>
              );
              const look = cn('inline-flex min-h-11 items-center gap-2 rounded-xl border px-4 font-semibold transition-colors', on ? 'bg-card' : 'border-dashed border-border text-muted');
              const edge = on ? { borderColor: block.color } : undefined;
              return (
                <li key={block.slug}>
                  {linked && block.href
                    ? <Link href={block.href} className={cn(look, 'hover:text-[var(--domain)]')} style={edge}>{label}</Link>
                    : <span className={look} style={edge}>{label}</span>}
                </li>
              );
            })}
          </ul>
        </div>
      </div>
      <div className="mx-auto mt-4 max-w-3xl px-4">
        <p className="public-display text-center text-2xl" aria-live="polite" data-testid="tower-time">{unit} {time} de {plan.length}</p>
        <input
          type="range"
          min={1}
          max={plan.length}
          value={time}
          onChange={(event) => setTime(Number(event.target.value))}
          aria-label={unit}
          aria-valuetext={`${unit} ${time}: ${inside.map(({ name }) => name).join(', ') || 'pausa'}`}
          className="h-11 w-full cursor-grab accent-[var(--domain)] active:cursor-grabbing"
        />
        <div className="space-y-1" aria-hidden>
          {plan.blocks.map((block) => (
            <div key={block.slug} className="relative h-2">
              {(block.times.length ? block.times : [[1, plan.length]]).map(([from, to]) => (
                <span key={from} className="absolute inset-y-0 rounded-full" style={{ left: `${((from! - 1) / plan.length) * 100}%`, width: `${((to! - from! + 1) / plan.length) * 100}%`, backgroundColor: block.color }} />
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

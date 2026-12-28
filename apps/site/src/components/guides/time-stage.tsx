'use client';

import {
  useEffect, useMemo, useRef, useState,
} from 'react';
import { ArrowRight } from 'lucide-react';
import { DomainStage, PropRow, type SceneSpec } from '@x-nurse/ui/scenes';
import Link from '../page-link';
import { useSiteLocale, useSiteSay } from '../site-locale-provider';
import {
  horizonOf, timedProp, type TimedForm,
} from '../../lib/compound-scenes';
import { remaining, shareLabel, timeLabel } from '../../lib/half-life';
import { StageStep } from './stage-step';

const PLAY_MS = 70;
const PLAY_STEPS = 46;

/** Drag the time: every form shows what is left of it by its published half-life (005/FR-028). */
export function TimeStage({
  figure, forms, color, linked = true, className,
}: {
  figure: 'ampoule' | 'dial'; forms: TimedForm[]; color: string;
  /** False on the page of the item itself. */
  linked?: boolean;
  className: string;
}) {
  const say = useSiteSay();
  const locale = useSiteLocale();

  const last = horizonOf(figure, forms);
  const step = figure === 'dial' ? 1 : Math.max(1, Math.round(last / 112));
  const [hours, setHours] = useState(0);
  const [at, setAt] = useState(forms.length - 1);
  const playing = useRef(true);
  const take = (value: number) => { playing.current = false; setHours(value); };

  // The scene plays by itself once, up to a third of the time, until the visitor takes it.
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setHours(Math.round(last / 3));
      return undefined;
    }
    const goal = figure === 'dial' ? last : last / 3;
    let tick = 0;
    const timer = window.setInterval(() => {
      tick += 1;
      if (!playing.current || tick > PLAY_STEPS) window.clearInterval(timer);
      else setHours((goal * tick) / PLAY_STEPS);
    }, PLAY_MS);
    return () => window.clearInterval(timer);
  }, [figure, last]);

  const figures = useMemo(
    () => forms.map((form) => timedProp(figure, form, hours, color)),
    [figure, forms, hours, color],
  );
  const spec = useMemo<SceneSpec>(() => ({ kind: 'domains', figures }), [figures]);
  const shown = forms[at];
  if (!shown) return null;
  const name = shown.form ? `${shown.name} ${shown.form}` : shown.name;
  const left = shareLabel(remaining(shown, hours));
  const clock = timeLabel(Math.round(hours), locale);
  const reading = (
          <p className="text-center leading-tight" data-testid="time-left">
            {linked ? (
              <Link href={shown.href} className="public-display inline-flex items-center gap-3 text-2xl hover:text-[var(--domain)] sm:text-4xl">{name}<ArrowRight className="size-6 shrink-0 text-[var(--domain)]" aria-hidden /></Link>
            ) : shown.form && <span className="public-display text-2xl first-letter:uppercase">{shown.form}</span>}
            <span className="mt-1 block text-muted"><strong className="text-[var(--domain)]">{left}</strong> {say('depois de')} {clock}{say('. Meia-vida de')} {shown.range}.</span>
          </p>
  );
  return (
    <div data-testid="time-stage" data-figure={figure}>
      <div className="relative isolate">
        <p className="public-display pointer-events-none absolute inset-x-0 top-2 -z-10 select-none text-center text-[min(24vw,15rem)] leading-none text-[color-mix(in_srgb,var(--domain)_20%,transparent)]" aria-hidden>{clock}</p>
        <DomainStage
          spec={spec}
          label={`${forms.length === 1 ? name : `${forms.length} ${say('itens')}`} ${say('em 3D')}`}
          selected={at}
          onPick={(index) => setAt(index ?? at)}
          nameOf={(index) => forms[index]?.name}
          className={className}
          poster={<PropRow props={figures} selected={at} />}
        />
      </div>
      <div className="mx-auto max-w-3xl px-4">
        {forms.length > 1 ? (
          <StageStep at={at} count={forms.length} previous={say('Item anterior')} next={say('Próximo item')} onStep={setAt}>{reading}</StageStep>
        ) : reading}
        <input
          type="range"
          min={0}
          max={last}
          step={step}
          value={hours}
          onPointerDown={() => { playing.current = false; }}
          onChange={(event) => take(Number(event.target.value))}
          aria-label={say('Tempo')}
          aria-valuetext={`${clock}: restam ${left} de ${name}`}
          className="mt-4 h-11 w-full cursor-grab accent-[var(--domain)] active:cursor-grabbing"
        />
        <p className="text-center text-xs text-muted">{say('Calculado da meia-vida publicada na ficha.')}</p>
      </div>
    </div>
  );
}

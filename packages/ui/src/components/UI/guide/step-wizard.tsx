'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useUiSay } from '../../../ui-locale';
import {
  wizardFromHash, wizardHash, wizardIndex, wizardMove, WIZARD_LENGTH,
} from '../../../step-wizard';

export type WizardStepContent = {
  key: string;
  title: string;
  body: ReactNode;
};

const idle = 'inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-border px-4 text-sm text-muted';
const next = 'inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-accent bg-accent/10 px-4 text-sm text-foreground';

/**
 * Four-step guide. One step fills the phone; from the large screen up, the
 * steps stay in a rail beside the illustration and the text.
 */
export function StepWizard({
  label,
  reminder,
  steps,
}: {
  label: string;
  reminder?: string;
  steps: readonly [WizardStepContent, WizardStepContent, WizardStepContent, WizardStepContent];
}) {
  const say = useUiSay();
  const [index, setIndex] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const fromControl = useRef(false);
  const current = wizardIndex(index, WIZARD_LENGTH);
  const focused = useRef(current);
  const step = steps[current];

  const choose = (next: number) => {
    fromControl.current = true;
    setIndex(wizardIndex(next));
  };

  useEffect(() => {
    const fromHash = wizardFromHash(window.location.hash);
    if (fromHash !== 0) setIndex(fromHash);
    const apply = () => {
      const next = wizardHash(window.location.hash);
      if (next !== null) setIndex(next);
    };
    window.addEventListener('hashchange', apply);
    return () => window.removeEventListener('hashchange', apply);
  }, []);

  useEffect(() => {
    if (!fromControl.current) return;
    fromControl.current = false;
    const next = `#passo-${current + 1}`;
    if (window.location.hash !== next) history.replaceState(null, '', next);
  }, [current]);

  useEffect(() => {
    // Only a change of step moves the focus. The first render leaves the page at the top.
    if (focused.current === current) return;
    focused.current = current;
    heading.current?.focus();
  }, [current]);

  if (!step) return null;
  return <section className="guide-panel" aria-label={label} data-testid="step-wizard">
    <div className="lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:items-start lg:gap-4">
      <div>
        <p className="text-xs text-muted lg:hidden">{say('Passo')} {current + 1} {say('de')} {WIZARD_LENGTH}</p>
        <ol className="mt-3 grid grid-cols-4 gap-2 lg:sticky lg:top-24 lg:mt-0 lg:grid-cols-1" aria-label={say('Passos')}>
          {steps.map((item, position) => {
            const on = position === current;
            return <li key={item.key}>
              <button
                type="button"
                aria-current={on ? 'step' : undefined}
                onClick={() => choose(position)}
                className={`flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border px-2 text-sm lg:justify-start lg:px-3 ${on ? 'border-accent bg-accent/10 text-foreground' : 'border-border text-muted'}`}
              >
                <span className={`font-mono text-xs ${on ? 'text-accent' : ''}`}>{position + 1}</span>
                <span className="hidden text-left lg:inline">{item.title}</span>
              </button>
            </li>;
          })}
        </ol>
      </div>
      <div>
        <h3 ref={heading} id={`passo-${current + 1}`} tabIndex={-1} className="flex scroll-mt-40 items-center gap-2 text-sm font-semibold outline-none">
          <span className="font-mono text-xs text-accent">{current + 1}</span>
          {step.title}
        </h3>
        {current > 0 && reminder ? <p className="mt-2 text-xs leading-relaxed text-muted">{reminder}</p> : null}
        <div className="mt-4" aria-live="polite">{step.body}</div>
        <div className="sticky bottom-4 z-20 mt-5 flex items-center justify-between gap-3 rounded-2xl border border-border bg-card/95 p-2 backdrop-blur lg:static lg:border-0 lg:bg-transparent lg:p-0">
          {current > 0 ? <button type="button" className={idle} onClick={() => choose(wizardMove(current, -1))}>
            <ChevronLeft className="size-4" aria-hidden />{say('Voltar')}
          </button> : <span />}
          {current < WIZARD_LENGTH - 1 ? <button type="button" className={next} onClick={() => choose(wizardMove(current, 1))}>
            {say('Próximo')}<ChevronRight className="size-4" aria-hidden />
          </button> : null}
        </div>
      </div>
    </div>
  </section>;
}

import type { CSSProperties } from 'react';
import type { SettingsView, TargetView } from '@x-nurse/contracts';
import { cn } from '@x-nurse/ui';
import { DishPlate } from '@x-nurse/ui/dish';
import { formatNumber } from '../../format';
import {
  controlRange, controlStep, goalOfChange, goalSteps, macroPlate, weeklyPace,
} from './assessment-data';
import { assessmentCopy } from './copy';
import { say } from '../../say';

type Computed = NonNullable<TargetView['target']>;

const goals = ['lose-fat', 'maintain', 'gain-muscle'] as const;

function paceText(change: number): string {
  const pace = Math.abs(weeklyPace(change));
  if (pace < 0.005) {
    return say('Peso estável, pela conta.');
  }
  return `${change < 0 ? say('Perde') : say('Ganha')} ${say('cerca de')} ${formatNumber(pace, 2)} ${say('kg por semana, pela conta.')}`;
}

/**
 * The goal as one control, from losing to gaining, with what it does to the day in sight
 * (029/FR-060). It never asks for less energy than the body spends at rest (029/FR-061).
 */
export function GoalControl({
  basalRate, expenditure, change, stored, target, waiting, onMove,
}: {
  basalRate: number;
  expenditure: number;
  /** The change of the expenditure on the screen, which may come from an exact field. */
  change: number;
  stored: SettingsView;
  /** The computed target closest to what is on the screen. */
  target: Computed;
  waiting: boolean;
  onMove: (change: number) => void;
}) {
  const { low, high } = controlRange(basalRate, expenditure, stored.adjustmentKcal);
  const energy = expenditure + change;
  const at = Math.min(high, Math.max(low, change));
  const filled = high === low ? 0 : ((at - low) / (high - low)) * 100;
  const said = `${formatNumber(energy, 0)} ${say('kcal por dia.')} ${paceText(change)}`;
  // A step below the basal rate goes to the lowest end instead.
  const stepOf = (goal: (typeof goals)[number]) => Math.max(low, goalSteps[goal]);
  const now = goalOfChange(change);
  return (
    <div className="grid items-center gap-x-8 gap-y-4 sm:grid-cols-[13rem_minmax(0,1fr)]">
      <figure className="mx-auto w-44 sm:w-52" data-testid="goal-plate">
        <DishPlate foods={macroPlate(target)} portions={1} className={cn('transition-opacity motion-reduce:transition-none', waiting && 'opacity-80')} />
        <figcaption className="mt-1 text-center text-xs text-muted">
          {say('Desenho da proporção em um almoço: proteína, carboidrato e gordura. Não é um prato pronto.')}
        </figcaption>
      </figure>
      <div className="min-w-0 space-y-5">
        <div>
          <p>
            <span className="text-5xl font-semibold tracking-tight tabular-nums" data-testid="goal-energy">{formatNumber(energy, 0)}</span>
            <span className="text-sm text-muted"> {say('kcal por dia')}</span>
          </p>
          <p className="mt-1 text-base" data-testid="goal-pace">{paceText(change)}</p>
        </div>
        <div>
          <input
            type="range"
            aria-label={say('Meta, de perder a ganhar')}
            aria-valuetext={said}
            className="size-slider h-11 w-full cursor-pointer"
            data-testid="goal-control"
            min={low}
            max={high}
            step={controlStep}
            value={at}
            style={{ '--filled': `${filled}%` } as CSSProperties}
            onChange={(event) => onMove(Number(event.target.value))}
          />
          <p className="flex justify-between gap-4 text-xs tabular-nums text-muted">
            <span>{`${formatNumber(expenditure + low, 0)} ${say('kcal, perto do gasto em repouso')}`}</span>
            <span>{`${formatNumber(expenditure + high, 0)} kcal`}</span>
          </p>
          <div className="mt-3 grid grid-cols-3 gap-2" role="group" aria-label={say('Ir para o passo usual')}>
            {goals.map((goal) => (
              <button
                key={goal}
                type="button"
                aria-pressed={goal === now}
                data-testid={`settings-goal-${goal}`}
                onClick={() => onMove(stepOf(goal))}
                className={cn(
                  'min-h-11 rounded-lg border px-2 py-2 text-sm font-medium transition-colors',
                  goal === now ? 'border-primary bg-primary/10' : 'border-border text-muted hover:border-input hover:bg-elevated hover:text-foreground',
                )}
              >
                {assessmentCopy.goals[goal].name}
              </button>
            ))}
          </div>
        </div>
        {energy < basalRate ? (
          <p className="rounded-lg border border-warning/30 bg-warning/10 p-3 text-sm" data-testid="goal-below-basal">
            {`${say('Está abaixo do gasto em repouso, de')} ${formatNumber(basalRate, 0)} ${say('kcal. O controle não desce até aqui: este valor veio do ajuste fino.')}`}
          </p>
        ) : null}
      </div>
    </div>
  );
}

import type { NutritionDayView } from '@x-nurse/contracts';
import { cn } from '@x-nurse/ui';
import { macros, plateShares, type Macro } from './amounts';

const center = 120;
const radius = 88;

export const macroFill: Record<Macro, string> = {
  protein: 'fill-primary', carbohydrate: 'fill-accent', fat: 'fill-success',
};

function point(turn: number, distance: number): string {
  const angle = (turn - 0.25) * 2 * Math.PI;
  return `${center + distance * Math.cos(angle)} ${center + distance * Math.sin(angle)}`;
}

function wedge(from: number, size: number, distance: number): string {
  // A whole turn has the same start and end, so it stops just short of closing.
  const to = from + Math.min(size, 0.9999);
  return `M ${center} ${center} L ${point(from, distance)} A ${distance} ${distance} 0 ${
    size > 0.5 ? 1 : 0} 1 ${point(to, distance)} Z`;
}

/**
 * The plate of the day. Each slice is the energy share of a macronutrient in the target, and it
 * fills from the center as the member eats. With no target the slices are what was eaten. The
 * buttons beside it say and do the same, so the drawing is hidden from assistive technology.
 */
export function Plate({ day, chosen, onChoose }: {
  day: NutritionDayView; chosen: Macro | null; onChoose: (macro: Macro) => void;
}) {
  const shares = plateShares(day.target ?? day.consumed);
  let turn = 0;
  const slices = macros.map((macro) => {
    const from = turn;
    turn += shares[macro];
    const goal = day.target?.[macro] ?? 0;
    const eaten = day.target === null ? 1 : Math.min(1, goal > 0 ? day.consumed[macro] / goal : 0);
    return {
      macro, from, size: shares[macro], distance: radius * Math.sqrt(eaten),
    };
  }).filter((slice) => slice.size > 0);
  const over = day.target !== null && day.consumed.calories > day.target.calories;
  return (
    <svg viewBox="-34 0 308 240" aria-hidden className="mx-auto w-full max-w-80" data-testid="nutrition-plate">
      <defs>
        <radialGradient id="plate-china" cx="38%" cy="30%">
          <stop offset="0%" stopColor="var(--color-input)" />
          <stop offset="100%" stopColor="var(--color-surface)" />
        </radialGradient>
        <radialGradient id="plate-light" cx="35%" cy="25%">
          <stop offset="0%" stopColor="var(--color-foreground)" stopOpacity="0.22" />
          <stop offset="60%" stopColor="var(--color-foreground)" stopOpacity="0" />
        </radialGradient>
      </defs>
      <g className="fill-none stroke-muted" strokeWidth="4" strokeLinecap={'round'} strokeLinejoin={'round'}>
        <path d="M-27 62v24a9 9 0 0 0 18 0V62M-18 62v126" />
        <path d="M258 188V62c-11 10-13 34-11 58h11" className="fill-muted/30" />
      </g>
      <ellipse cx={center} cy={center + 8} rx="114" ry="110" className="fill-input" opacity="0.6" />
      <circle cx={center} cy={center} r="114" fill="url(#plate-china)" className="stroke-input" />
      <circle cx={center} cy={center} r="96" className={cn('fill-background', over ? 'stroke-foreground' : 'stroke-border')} strokeWidth="2" />
      {slices.map((slice) => (
        <g
          key={slice.macro}
          onClick={() => onChoose(slice.macro)}
          className={cn(
            'cursor-pointer transition-opacity motion-reduce:transition-none',
            chosen !== null && chosen !== slice.macro && 'opacity-35',
          )}
        >
          <path d={wedge(slice.from, slice.size, radius)} className={cn(macroFill[slice.macro], 'stroke-background')} fillOpacity="0.14" strokeWidth="3" />
          {slice.distance > 0 ? (
            <path d={wedge(slice.from, slice.size, slice.distance)} className={cn(macroFill[slice.macro], 'stroke-background')} strokeWidth="3" strokeLinejoin={'round'} />
          ) : null}
        </g>
      ))}
      <circle cx={center} cy={center} r={radius} fill="url(#plate-light)" pointerEvents={'none'} />
    </svg>
  );
}

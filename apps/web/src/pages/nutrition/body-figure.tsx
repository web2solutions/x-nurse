import { cn } from '@x-nurse/ui';
import type { MeasureField } from './assessment-data';
import { say } from '../../say';

type Spot = { view: 'front' | 'back'; x: number; y: number; band?: number };

/** Where each measurement is taken. The right side of the body faces left on the front view. */
const spots: Record<MeasureField, Spot> = {
  neckCm: {
    view: 'front', x: 100, y: 64, band: 13,
  },
  waistCm: {
    view: 'front', x: 100, y: 168, band: 34,
  },
  hipCm: {
    view: 'front', x: 100, y: 222, band: 40,
  },
  chestMm: { view: 'front', x: 82, y: 106 },
  midaxillaryMm: { view: 'front', x: 69, y: 130 },
  abdomenMm: { view: 'front', x: 91, y: 170 },
  suprailiacMm: { view: 'front', x: 75, y: 190 },
  thighMm: { view: 'front', x: 81, y: 274 },
  tricepsMm: { view: 'back', x: 146, y: 128 },
  subscapularMm: { view: 'back', x: 118, y: 120 },
};

/** Half of the body; it crosses the middle by a point, so its mirror leaves no seam. */
const half = 'M99 52 L111 54 L112 72 C122 80 140 80 147 94 C153 110 154 148 160 192 L165 212 C165 222 157 224 153 215 L147 194 C142 168 138 142 134 122 C133 148 131 160 131 176 C133 198 139 212 139 236 C139 280 131 300 130 328 C130 350 127 370 125 388 L132 399 C132 404 113 404 111 399 C111 360 109 340 108 318 C107 290 105 262 101 240 L99 240 Z';

/**
 * The sites of the chosen method on a body, numbered like the fields beside it. The fields carry
 * the same numbers and the words, so the drawing is hidden from assistive technology.
 */
export function BodyFigure({ fields, active, onPick }: {
  fields: readonly MeasureField[];
  active: MeasureField | null;
  /** The pointer chooses a site here; the keyboard does it in the list beside the figure. */
  onPick?: (field: MeasureField) => void;
}) {
  const views = (['front', 'back'] as const)
    .filter((view) => view === 'front' || fields.some((field) => spots[field].view === view));
  return (
    <div className="flex justify-center gap-4 md:sticky md:top-20" aria-hidden data-testid="body-figure">
      {views.map((view) => (
        <figure key={view} className="text-center">
          <svg viewBox="28 0 144 410" className="h-64 w-auto sm:h-80">
            <g className="fill-input">
              <ellipse cx="100" cy="32" rx="19" ry="24" />
              <path d={half} />
              <path d={half} transform={'matrix(-1 0 0 1 200 0)'} />
            </g>
            {fields.map((field, index) => {
              const spot = spots[field];
              if (spot.view !== view) {
                return null;
              }
              const lit = active === field;
              return (
                <g key={field} className={cn(onPick && 'cursor-pointer')} onPointerUp={() => onPick?.(field)} data-testid={`figure-${field}`}>
                  {spot.band === undefined ? null : (
                    <ellipse cx={spot.x} cy={spot.y} rx={spot.band} ry={spot.band / 5} className={cn('fill-none', lit ? 'stroke-accent' : 'stroke-primary')} strokeWidth={lit ? 4 : 2.5} />
                  )}
                  <circle cx={spot.x + (spot.band === undefined ? 0 : spot.band + 12)} cy={spot.y} r="12" className={cn('stroke-background', lit ? 'fill-accent' : 'fill-primary')} strokeWidth="2" />
                  <text x={spot.x + (spot.band === undefined ? 0 : spot.band + 12)} y={spot.y + 5} textAnchor={'middle'} className={cn('text-[15px] font-bold', lit ? 'fill-accent-foreground' : 'fill-primary-foreground')}>{index + 1}</text>
                </g>
              );
            })}
          </svg>
          <figcaption className="text-xs text-muted">{view === 'front' ? say('Frente') : say('Costas')}</figcaption>
        </figure>
      ))}
    </div>
  );
}

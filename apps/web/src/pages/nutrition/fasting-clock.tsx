import { useRef, type CSSProperties, type PointerEvent } from 'react';
import { hourText, latestStart, windowHours } from './diet-text';
import { say } from '../../say';

const middle = 120;
const radius = 92;

const spot = (hour: number, distance: number) => {
  const angle = (hour / 24) * 2 * Math.PI - Math.PI / 2;
  return { x: middle + distance * Math.cos(angle), y: middle + distance * Math.sin(angle) };
};

/** The hour of the day under the pointer, from the middle of the dial. */
export function hourAt(x: number, y: number): number {
  const turn = (Math.atan2(y - middle, x - middle) + Math.PI / 2) / (2 * Math.PI);
  return ((turn + 1) % 1) * 24;
}

/** The start of the window after a drag; a jump over midnight stays where it was. */
export function startAfter(start: number, hour: number, grabbed: number): number {
  const next = Math.min(latestStart, Math.max(0, Math.round(hour - grabbed)));
  return Math.abs(next - start) > 12 ? start : next;
}

/** The eating window on the 24 hours of a day, moved by drag, touch, or keys (029/FR-045). */
export function FastingClock({ start, meals, onStart }: {
  start: number;
  /** When each meal of the day is served, as an hour with its minutes in the fraction. */
  meals: readonly { name: string; hour: number }[];
  onStart: (start: number) => void;
}) {
  const grabbed = useRef<number | null>(null);
  const under = (event: PointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    return hourAt(
      ((event.clientX - box.left) / box.width) * 2 * middle,
      ((event.clientY - box.top) / box.height) * 2 * middle,
    );
  };
  const from = spot(start, radius);
  const to = spot(start + windowHours, radius);
  const clock = `${hourText(start)}${say(' às ')}${hourText(start + windowHours)}`;
  return (
    <div className="w-full max-w-64 space-y-2" data-testid="fasting-clock">
      <svg
        viewBox="0 0 240 240"
        className="w-full cursor-grab touch-none select-none active:cursor-grabbing"
        aria-hidden
        data-testid="fasting-dial"
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          const hour = under(event);
          const inside = hour >= start && hour <= start + windowHours;
          grabbed.current = inside ? hour - start : windowHours / 2;
          onStart(startAfter(start, hour, grabbed.current));
        }}
        onPointerMove={(event) => {
          if (grabbed.current !== null) {
            onStart(startAfter(start, under(event), grabbed.current));
          }
        }}
        onPointerUp={() => { grabbed.current = null; }}
        onPointerCancel={() => { grabbed.current = null; }}
      >
        <circle cx={middle} cy={middle} r={radius} className="fill-none stroke-elevated" strokeWidth={26} />
        <path
          d={`M ${from.x} ${from.y} A ${radius} ${radius} 0 0 1 ${to.x} ${to.y}`}
          className="fill-none stroke-primary"
          strokeWidth={26}
          strokeLinecap="round"
        />
        {[0, 6, 12, 18].map((hour) => {
          const { x, y } = spot(hour, 64);
          return <text key={hour} x={x} y={y} className="fill-muted text-[11px]" textAnchor="middle" dominantBaseline="middle">{`${hour}h`}</text>;
        })}
        {meals.map(({ name, hour }) => {
          const { x, y } = spot(hour, radius);
          return <circle key={name} cx={x} cy={y} r={5} className="fill-primary-foreground" />;
        })}
        <text x={middle} y={middle - 9} className="fill-foreground text-[19px] font-bold" textAnchor="middle" dominantBaseline="middle">{hourText(start)}</text>
        <text x={middle} y={middle + 13} className="fill-muted text-[13px]" textAnchor="middle" dominantBaseline="middle">{`${say('às')} ${hourText(start + windowHours)}`}</text>
      </svg>
      <input
        type="range"
        className="size-slider h-11 w-full cursor-pointer"
        style={{ '--filled': `${(start / latestStart) * 100}%` } as CSSProperties}
        aria-label={say('Início da janela de comer')}
        aria-valuetext={clock}
        data-testid="diet-window-start"
        min={0}
        max={latestStart}
        step={1}
        value={start}
        onChange={(event) => onStart(Number(event.target.value))}
      />
    </div>
  );
}

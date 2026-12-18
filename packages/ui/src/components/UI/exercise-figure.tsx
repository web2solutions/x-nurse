import { useEffect, useRef, useState } from 'react';
import { cn } from '../../cn';
import {
  figureShapes, poseAt, type Equipment, type LoadPlace, type Shape, type Tone,
} from '../../exercise-figure';
import { isMovementKey, movements } from '../../exercise-movements';

export { movementKeys, isMovementKey, type MovementKey } from '../../exercise-movements';
export type { Equipment, LoadPlace } from '../../exercise-figure';

const paint: Record<Tone, string> = {
  body: 'var(--figure-body, currentColor)',
  'body-far': 'var(--figure-far, color-mix(in srgb, currentColor 45%, transparent))',
  load: 'var(--figure-load, #ffb44a)',
  equipment: 'var(--figure-equipment, color-mix(in srgb, currentColor 35%, transparent))',
  floor: 'var(--figure-floor, color-mix(in srgb, currentColor 20%, transparent))',
};

function Draw({ shapes }: { shapes: Shape[] }) {
  return (
    <>
      {shapes.map((shape, index) => {
        const color = paint[shape.tone];
        if (shape.kind === 'path') {
          return (
            <polyline
              key={index}
              points={shape.points.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ')}
              fill="none" stroke={color} strokeWidth={shape.width} strokeLinecap="round" strokeLinejoin="round"
            />
          );
        }
        if (shape.kind === 'circle') {
          return (
            <circle
              key={index} cx={shape.at[0]} cy={shape.at[1]} r={shape.r}
              fill={shape.fill ? color : 'none'} stroke={color} strokeWidth={3}
            />
          );
        }
        if (shape.kind === 'rect') {
          const middle = `${shape.x + shape.width / 2} ${shape.y + shape.height / 2}`;
          return (
            <rect
              key={index} x={shape.x} y={shape.y} width={shape.width} height={shape.height} rx={2} fill={color}
              transform={shape.rotate ? `rotate(${shape.rotate} ${middle})` : undefined}
            />
          );
        }
        return (
          <line
            key={index} x1={shape.from[0]} y1={shape.from[1]} x2={shape.to[0]} y2={shape.to[1]}
            stroke={color} strokeWidth={shape.width} strokeLinecap="round"
            strokeDasharray={shape.dashed ? '4 3' : undefined}
          />
        );
      })}
    </>
  );
}

const calmQuery = '(prefers-reduced-motion: reduce)';

function useCalm(): boolean {
  const [calm, setCalm] = useState(() => typeof window !== 'undefined' && window.matchMedia(calmQuery).matches);
  useEffect(() => {
    const query = window.matchMedia(calmQuery);
    const change = () => { setCalm(query.matches); };
    query.addEventListener('change', change);
    return () => { query.removeEventListener('change', change); };
  }, []);
  return calm;
}

/**
 * An original drawing of an exercise (016/FR-002). It moves between the key poses in a loop while
 * it is on screen. With reduced motion, or `still`, it shows the poses side by side instead.
 */
export function ExerciseFigure({
  movement, equipment, load = 'hands', label, still = false, className,
}: {
  movement: string;
  equipment: Equipment;
  load?: LoadPlace;
  /** What the drawing shows, for a screen reader. */
  label: string;
  still?: boolean;
  className?: string;
}) {
  const calm = useCalm();
  const host = useRef<SVGSVGElement>(null);
  const [seconds, setSeconds] = useState(0);
  const known = isMovementKey(movement) ? movements[movement] : null;
  const moving = known !== null && !calm && !still && known.poses.length > 1;

  useEffect(() => {
    if (!moving || !host.current) return undefined;
    let frame = 0;
    let visible = false;
    const start = performance.now();
    const tick = (now: number) => {
      setSeconds((now - start) / 1000);
      frame = visible ? requestAnimationFrame(tick) : 0;
    };
    const watch = new IntersectionObserver(([entry]) => {
      visible = entry?.isIntersecting ?? false;
      if (visible && frame === 0) frame = requestAnimationFrame(tick);
    });
    watch.observe(host.current);
    return () => { watch.disconnect(); cancelAnimationFrame(frame); };
  }, [moving]);

  if (known === null) {
    return <svg viewBox="0 0 200 200" role="img" aria-label={label} className={className} data-figure="missing" />;
  }
  if (!moving) {
    const poses = known.poses.length > 1 && !still ? known.poses : known.poses.slice(0, 1);
    return (
      <div role="img" aria-label={label} className={cn('flex gap-2', className)} data-figure="still" data-poses={poses.length}>
        {poses.map((pose, index) => (
          <svg key={index} viewBox="0 0 200 200" aria-hidden className="h-full min-w-0 flex-1">
            <Draw shapes={figureShapes(known, pose, equipment, load)} />
          </svg>
        ))}
      </div>
    );
  }
  return (
    <svg ref={host} viewBox="0 0 200 200" role="img" aria-label={label} className={className} data-figure="moving">
      <Draw shapes={figureShapes(known, poseAt(known, seconds), equipment, load)} />
    </svg>
  );
}

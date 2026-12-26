'use client';

import {
  useCallback, useEffect, useImperativeHandle, useRef, type Ref, type RefObject,
} from 'react';
import { cn } from '@x-nurse/ui';

/** Where each point of the body is now, in the stage; null for a name without a point. */
export type Spots = readonly (readonly [x: number, y: number] | null)[];
export type ThreadsHandle = { move: (spots: Spots) => void };
export type Line = { id: string; tone: 'name' | 'effect' | 'item'; to: number };

const tones = {
  name: 'stroke-[var(--domain)]', effect: 'stroke-danger', item: 'stroke-[var(--domain)]',
};

/** A line stands out when its name is looked at, and the others of the case step back. */
const strength = (tone: Line['tone'], hot: string, id: string) => {
  if (hot === id) return 'opacity-100';
  if (tone === 'name') return 'opacity-40';
  return hot ? 'opacity-25' : 'opacity-70';
};

/**
 * The lines between the names and the body (005/FR-037). Every `[data-thread]` in the board is the
 * loose end of the line with its id, and every `[data-pin]` is a name that stands on its point. The
 * body moves on every frame, so the lines follow it without React.
 */
export function SignalThreads({
  board, stage, lines, joins, hot, ref,
}: {
  board: RefObject<HTMLElement | null>; stage: RefObject<HTMLElement | null>;
  lines: readonly Line[];
  /** Lines between two points of the body: from a driver to what it leads to. */
  joins: readonly { id: string; from: number; to: number }[];
  hot: string;
  ref: Ref<ThreadsHandle>;
}) {
  const svg = useRef<SVGSVGElement>(null);
  const spots = useRef<Spots>([]);
  const ends = useRef(new Map<string, readonly [number, number]>());
  const offset = useRef<readonly [number, number]>([0, 0]);

  const draw = useCallback(() => {
    const [left, top] = offset.current;
    const at = (index: string | undefined) => {
      const spot = spots.current[Number(index)];
      return spot ? [spot[0] + left, spot[1] + top] as const : null;
    };
    svg.current?.querySelectorAll<SVGPathElement>('path').forEach((path) => {
      const { id, from, to } = path.dataset;
      const start = from === undefined ? ends.current.get(id!) : at(from);
      const end = at(to);
      if (!start || !end) {
        path.removeAttribute('d');
        return;
      }
      const [x, y] = start;
      const [u, v] = end;
      if (from !== undefined) {
        // An arc beside the body, away from the middle.
        path.setAttribute('d', `M${x} ${y}Q${(x + u) / 2 + (x < u ? -70 : 70)} ${(y + v) / 2} ${u} ${v}`);
        return;
      }
      const bend = Math.abs(v - y) > Math.abs(u - x) * 2 ? null : x + (u - x) * 0.55;
      path.setAttribute('d', bend === null
        ? `M${x} ${y}C${x} ${(y + v) / 2} ${u} ${(y + v) / 2} ${u} ${v}`
        : `M${x} ${y}C${bend} ${y} ${bend} ${v} ${u} ${v}`);
    });
    const floor = top + (stage.current?.clientHeight ?? 0);
    const placed: { x: number; y: number; width: number }[] = [];
    board.current?.querySelectorAll<HTMLElement>('[data-pin]').forEach((pin) => {
      const { style, offsetWidth: width, offsetHeight: height } = pin;
      const spot = at(pin.dataset.pin);
      style.visibility = spot ? 'visible' : 'hidden';
      if (!spot) return;
      const room = (board.current?.clientWidth ?? 0) - width - 8;
      const x = Math.max(8, Math.min(spot[0] + 14, room));
      let y = Math.max(top + 8, Math.min(spot[1] - height / 2, floor - height - 8));
      // A name never covers another: it goes under the ones already there.
      placed.sort((one, other) => one.y - other.y).forEach((other) => {
        const beside = x > other.x + other.width || other.x > x + width;
        if (!beside && Math.abs(y - other.y) < height + 4) y = other.y + height + 4;
      });
      placed.push({ x, y, width });
      style.transform = `translate(${x}px, ${y}px)`;
    });
  }, [board, stage]);

  const measure = useCallback(() => {
    const own = board.current?.getBoundingClientRect();
    const scene = stage.current?.getBoundingClientRect();
    if (!own || !scene) return;
    offset.current = [scene.left - own.left, scene.top - own.top];
    const loose = [...board.current!.querySelectorAll<HTMLElement>('[data-thread]')];
    ends.current = new Map(loose.flatMap((end) => {
      const rect = end.getBoundingClientRect();
      return rect.width ? [[
        end.dataset.thread!,
        [rect.left + rect.width / 2 - own.left, rect.top + rect.height / 2 - own.top] as const,
      ] as const] : [];
    }));
    // Without the scene, the points are those of the drawing.
    if (stage.current!.querySelector('[data-live="false"]')) {
      const next: (readonly [number, number] | null)[] = lines.map(() => null);
      stage.current!.querySelectorAll<SVGGElement>('[data-signal]').forEach((point) => {
        const rect = point.getBoundingClientRect();
        next[Number(point.dataset.index)] = [
          rect.left + rect.width / 2 - scene.left, rect.top + rect.height / 2 - scene.top,
        ];
      });
      spots.current = next;
    }
    draw();
  }, [board, stage, draw, lines]);

  useImperativeHandle(ref, () => ({
    move: (next) => {
      spots.current = next;
      draw();
    },
  }), [draw]);

  useEffect(() => {
    measure();
    const watch = new ResizeObserver(measure);
    [board.current, stage.current].forEach((own) => own && watch.observe(own));
    document.fonts?.ready.then(measure).catch(() => {});
    return () => watch.disconnect();
  }, [board, stage, measure, lines]);

  return (
    <svg ref={svg} aria-hidden className="pointer-events-none absolute inset-0 z-10 size-full overflow-visible" fill="none">
      {joins.map(({ id, from, to }) => (
        <path key={id} data-id={id} data-from={from} data-to={to} className="signal-flow stroke-warning" strokeWidth="2.5" strokeLinecap="round" />
      ))}
      {lines.map(({ id, tone, to }) => (
        <path
          key={id}
          data-id={id}
          data-to={to}
          strokeWidth={hot === id ? 2.5 : 1.25}
          className={cn(
            'transition-opacity motion-reduce:transition-none',
            tones[tone],
            tone === 'item' && 'signal-flow',
            strength(tone, hot, id),
          )}
        />
      ))}
    </svg>
  );
}

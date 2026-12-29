import {
  useCallback, useEffect, useRef, useState, type ReactNode, type RefObject,
} from 'react';
import { cn } from 'cn';

/** The size of the region of a drawing, which changes with the window. */
export function useSize(): [RefObject<HTMLDivElement | null>, number, number] {
  const box = useRef<HTMLDivElement>(null);
  const [[width, height], setSize] = useState([0, 0]);
  useEffect(() => {
    const watch = new ResizeObserver(([entry]) => setSize([
      Math.floor(entry!.contentRect.width), Math.floor(entry!.contentRect.height),
    ]));
    watch.observe(box.current!);
    return () => watch.disconnect();
  }, []);
  return [box, width, height];
}

type Shown = { x: number; y: number; words: ReactNode } | null;
export type Tip = { show: (event: { clientX: number; clientY: number }, words: ReactNode) => void; hide: () => void };

/**
 * 040/FR-025: the region where D3 draws. It gives the drawing its size, and one note that follows the pointer. What
 * the drawing says is also in the words beside it, for who does not see it.
 */
export default function Stage({
  label, least = 160, className, children, tools,
}: {
  label: string;
  least?: number;
  className?: string;
  tools?: ReactNode;
  children: (size: { width: number; height: number; tip: Tip }) => ReactNode;
}) {
  const [box, width, height] = useSize();
  const [shown, setShown] = useState<Shown>(null);
  const show = useCallback<Tip['show']>((event, words) => {
    const place = box.current?.getBoundingClientRect();
    if (place) setShown({ x: event.clientX - place.left, y: event.clientY - place.top, words });
  }, []);
  const hide = useCallback(() => setShown(null), []);
  return (
    <div ref={box} role="group" aria-label={label} className={cn('relative h-full w-full', className)} style={{ minHeight: least }} onPointerLeave={hide}>
      {width > 0 ? <div className="absolute inset-0 overflow-hidden">{children({ width, height: Math.max(least, height), tip: { show, hide } })}</div> : null}
      {tools ? <div className="absolute top-0 right-0 z-10 flex gap-1">{tools}</div> : null}
      {shown ? (
        <div role="status" className="pointer-events-none absolute z-20 w-max max-w-64 rounded-lg bg-popover px-2.5 py-1.5 text-xs text-popover-foreground shadow-lg ring-1 ring-foreground/15" style={{ left: Math.max(0, Math.min(shown.x + 12, width - 200)), top: shown.y > height - 90 ? shown.y - 64 : shown.y + 14 }}>{shown.words}</div>
      ) : null}
    </div>
  );
}

export const scheme = ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)', 'var(--chart-4)', 'var(--chart-5)', 'var(--muted-foreground)'] as const;
/** Movement only for who accepts it. */
export const still = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

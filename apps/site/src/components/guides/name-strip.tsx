'use client';

import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@x-nurse/ui';
import { useSiteSay } from '../site-locale-provider';

/** An item a list can bring into focus. */
export type Named = { id: string; name: string };

/** More names than any row holds. The ones that do not fit stay out of sight and out of reach. */
const most = 24;
const arrow = 'inline-flex h-11 shrink-0 items-center rounded-lg border border-border px-2 hover:border-[var(--domain)] disabled:pointer-events-none disabled:opacity-40';

/** About how wide a name is, with its space, before it is drawn. */
const widthOf = ({ name }: Named) => name.length * 8 + 32;

/**
 * The items of the list in one row, to change the one in focus. The row holds as many names as
 * its width takes, so it has no empty space and no scrollbar.
 */
export function NameStrip({
  items, nouns, chosen, onChoose, className,
}: {
  items: readonly Named[];
  /** What the items are, for the labels: "Alimentos", "Peptídeos". */
  nouns: string;
  chosen: string; onChoose: (id: string) => void; className?: string;
}) {
  const say = useSiteSay();
  const at = items.findIndex(({ id }) => id === chosen);
  const [start, setStart] = useState(Math.max(0, at));
  const [fit, setFit] = useState(6);
  const [height, setHeight] = useState(44);
  // An item chosen outside the row brings the row to it.
  const [followed, setFollowed] = useState(chosen);
  if (followed !== chosen) {
    setFollowed(chosen);
    if (at >= 0 && (at < start || at >= start + fit)) setStart(at);
  }
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const row = list.current;
    if (!row) return undefined;
    const measure = () => {
      if (row.clientWidth === 0) return;
      // The end of the list goes back until the row is full.
      let [from, room] = [start, row.clientWidth];
      items.slice(start).forEach((item) => { room -= widthOf(item); });
      while (from > 0 && room >= widthOf(items[from - 1]!)) {
        from -= 1;
        room -= widthOf(items[from]!);
      }
      if (from !== start) { setStart(from); return; }
      const names = [...row.children] as HTMLElement[];
      const firstRow = names.filter((name) => name.offsetTop === names[0]?.offsetTop);
      setFit(Math.max(1, firstRow.length));
      setHeight(Math.max(44, ...firstRow.map((name) => name.offsetHeight)));
    };
    const resize = new ResizeObserver(measure);
    resize.observe(row);
    measure();
    return () => resize.disconnect();
  }, [start, items]);
  const end = Math.min(items.length, start + fit);
  return (
    <div
      role="group"
      aria-label={say(`${nouns} da lista`)}
      className={cn('flex min-w-0 items-center gap-2', className)}
      data-name-strip={`${start + 1}-${end}`}
    >
      <button
        type="button"
        className={arrow}
        aria-label={say(`${nouns} anteriores`)}
        disabled={start === 0}
        onClick={() => setStart(Math.max(0, start - fit))}
      >
        <ChevronLeft className="size-4" aria-hidden />
      </button>
      <ul ref={list} style={{ height }} className="flex min-h-11 min-w-0 flex-1 flex-wrap content-start gap-1.5 overflow-hidden">
        {items.slice(start, start + most).map((item, index) => (
          // A list that fits whole keeps the width of its names.
          <li key={item.id} inert={index >= fit} className={cn('min-w-0 max-w-full', (start > 0 || end < items.length) && 'flex-auto')}>
            <button
              type="button"
              aria-current={item.id === chosen ? 'true' : undefined}
              onClick={() => onChoose(item.id)}
              className={cn(
                'min-h-11 w-full whitespace-normal break-words rounded-full border px-3 py-2 text-sm',
                item.id === chosen
                  ? 'border-[var(--domain)] bg-[color-mix(in_srgb,var(--domain)_16%,transparent)] font-semibold'
                  : 'border-border text-muted hover:border-[var(--domain)] hover:text-foreground',
              )}
            >
              {item.name}
            </button>
          </li>
        ))}
      </ul>
      <button
        type="button"
        className={arrow}
        aria-label={`${say('Próximos')} ${say(nouns).toLowerCase()}`}
        disabled={end >= items.length}
        onClick={() => setStart(end)}
      >
        <ChevronRight className="size-4" aria-hidden />
      </button>
    </div>
  );
}

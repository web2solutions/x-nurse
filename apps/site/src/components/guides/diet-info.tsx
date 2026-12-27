'use client';

import { useId, useRef } from 'react';
import { Info } from 'lucide-react';
import { cn } from '@x-nurse/ui';

export type DietNote = { slug: string; name: string; summary: string };

const width = 320;
const gap = 8;

/**
 * An info button that says what the diets are, in the words of the catalog. The browser owns the
 * panel: Escape or a press outside closes it, and the focus goes back to the button.
 */
export function DietInfo({ label, notes, className = '' }: {
  label: string; notes: DietNote[]; className?: string;
}) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  /** Under the button, or over it when the screen ends, and never past a side. */
  const place = () => {
    if (!button.current || !panel.current) return;
    const from = button.current.getBoundingClientRect();
    const { offsetWidth, offsetHeight, style } = panel.current;
    const left = Math.min(from.left, window.innerWidth - offsetWidth - gap);
    const below = from.bottom + gap;
    const fits = below + offsetHeight <= window.innerHeight - gap;
    style.left = `${Math.max(gap, left)}px`;
    style.top = `${fits ? below : Math.max(gap, from.top - offsetHeight - gap)}px`;
  };
  return (
    <>
      <button
        ref={button}
        type="button"
        popoverTarget={id}
        aria-label={label}
        className={cn('inline-flex min-h-11 min-w-6 items-center justify-center rounded-full text-muted hover:text-foreground', className)}
      >
        <Info className="size-4" aria-hidden />
      </button>
      <div
        ref={panel}
        id={id}
        popover="auto"
        role="dialog"
        aria-label={label}
        // Long notes scroll, so the keyboard reaches the panel itself.
        tabIndex={0}
        onToggle={({ newState }) => { if (newState === 'open') place(); }}
        className="fixed m-0 max-h-[70vh] overflow-y-auto rounded-xl border border-border bg-elevated p-4 text-sm text-foreground shadow-lg"
        style={{ width: `min(${width}px, calc(100vw - ${2 * gap}px))` }}
      >
        <dl className="grid gap-3">
          {notes.map(({ slug, name, summary }) => (
            <div key={slug}>
              <dt className="font-semibold">{name}</dt>
              <dd className="mt-1 leading-relaxed text-muted">{summary}</dd>
            </div>
          ))}
        </dl>
      </div>
    </>
  );
}

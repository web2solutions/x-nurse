'use client';

import type { ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

const button = 'grid size-12 shrink-0 place-items-center rounded-full border border-border bg-background/80 text-foreground hover:border-[var(--domain)]';

/** The previous and next controls of a scene: everything a pointer can pick, a key can reach. */
export function StageStep({
  at, count, previous, next, onStep, children,
}: {
  at: number | null; count: number; previous: string; next: string;
  onStep: (index: number) => void; children: ReactNode;
}) {
  const move = (by: 1 | -1) => {
    const from = at ?? (by === 1 ? -1 : count);
    onStep((from + by + count) % count);
  };
  return (
    <div className="flex items-center gap-3">
      <button type="button" className={button} aria-label={previous} onClick={() => move(-1)}><ChevronLeft className="size-5" aria-hidden /></button>
      <div className="min-w-0 flex-1" aria-live="polite">{children}</div>
      <button type="button" className={button} aria-label={next} onClick={() => move(1)}><ChevronRight className="size-5" aria-hidden /></button>
    </div>
  );
}

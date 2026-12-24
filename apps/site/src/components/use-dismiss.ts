'use client';

import { useEffect, useRef, type RefObject } from 'react';

/**
 * Closes an open panel on Escape, on a press outside it, and when the focus leaves it
 * (005/AC-035.3). Escape returns the focus to the control. `root` holds the control and the
 * panel.
 */
export default function useDismiss(
  open: boolean,
  close: () => void,
  root: RefObject<HTMLElement | null>,
  control: RefObject<HTMLElement | null>,
): void {
  const latest = useRef(close);
  useEffect(() => { latest.current = close; });

  useEffect(() => {
    if (!open) return undefined;
    const onOutside = (event: Event) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) latest.current();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      latest.current();
      control.current?.focus();
    };
    document.addEventListener('pointerdown', onOutside);
    document.addEventListener('focusin', onOutside);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onOutside);
      document.removeEventListener('focusin', onOutside);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, root, control]);
}

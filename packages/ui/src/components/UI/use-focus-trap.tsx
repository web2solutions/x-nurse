'use client';

import { useEffect, useRef, type RefObject } from 'react';
import FocusTrap, { type FocusPlace } from '../../focus-trap';

const focusableSelector = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
].join(', ');

function placeOf(root: HTMLElement, active: Element | null, items: readonly HTMLElement[]): FocusPlace {
  const first = items[0];
  const last = items[items.length - 1];
  if (first === undefined || last === undefined || active === null || !root.contains(active)) {
    return 'outside';
  }
  if (active === first) {
    return 'first';
  }
  if (active === last) {
    return 'last';
  }
  return 'inside';
}

/**
 * Keeps Tab inside `root` while `active` is true, then returns focus to the previous control.
 * It starts at the `data-autofocus` control, or at the first one.
 */
export default function useFocusTrap<T extends HTMLElement = HTMLDivElement>(
  active: boolean,
  onEscape: () => void,
): RefObject<T | null> {
  const rootRef = useRef<T | null>(null);
  const escapeRef = useRef(onEscape);
  escapeRef.current = onEscape;

  useEffect(() => {
    if (!active) {
      return undefined;
    }
    const root = rootRef.current;
    if (!root) {
      return undefined;
    }
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const items = () => [...root.querySelectorAll<HTMLElement>(focusableSelector)];
    const initial = items();
    (root.querySelector<HTMLElement>('[data-autofocus]') ?? initial[0] ?? root).focus();

    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        escapeRef.current();
        return;
      }
      if (event.key !== 'Tab') {
        return;
      }
      const controls = items();
      const destination = FocusTrap.tabDestination(
        placeOf(root, document.activeElement, controls),
        event.shiftKey,
      );
      if (destination === null) {
        return;
      }
      event.preventDefault();
      const target = destination === 'first' ? controls[0] : controls[controls.length - 1];
      (target ?? root).focus();
    };

    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      previous?.focus();
    };
  }, [active]);

  return rootRef;
}

'use client';

import {
  useId, useRef, useState, type ReactNode,
} from 'react';
import { cn } from '@x-nurse/ui';
import useDismiss from './use-dismiss';

export type DisclosurePanel = { id: string; open: boolean; close: () => void };

/**
 * A header control and the panel it opens (005/FR-035). The panel holds navigation or the
 * search field, so the pair is a disclosure and not an application menu. The caller remounts
 * it with a new `key` when the page changes, which leaves it closed.
 */
export function HeaderDisclosure({
  label, children, panel, className, controlClassName,
}: {
  /** Accessible name when the control shows only an icon. */
  label?: (open: boolean) => string;
  children: (open: boolean) => ReactNode;
  panel: (state: DisclosurePanel) => ReactNode;
  className?: string;
  controlClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const control = useRef<HTMLButtonElement>(null);
  const close = () => setOpen(false);
  useDismiss(open, close, root, control);
  return (
    <div ref={root} className={className}>
      <button
        ref={control}
        type="button"
        aria-label={label?.(open)}
        aria-expanded={open}
        aria-controls={id}
        className={cn(
          'flex min-h-11 items-center rounded-lg text-sm transition-colors',
          'hover:bg-elevated hover:text-foreground',
          controlClassName,
        )}
        onClick={() => setOpen(!open)}
      >
        {children(open)}
      </button>
      {panel({ id, open, close })}
    </div>
  );
}

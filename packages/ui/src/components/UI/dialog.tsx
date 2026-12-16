'use client';

import { type ReactNode, useId } from 'react';
import { X } from 'lucide-react';
import InterfaceCopy from '../../interface-copy';
import { Button } from '../primitives';
import useFocusTrap from './use-focus-trap';

export function Dialog({
  open, onClose, title, description, children, footer, closeLabel,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  closeLabel?: string;
}) {
  const titleId = useId();
  const descriptionId = useId();
  const panelRef = useFocusTrap(open, onClose);
  if (!open) {
    return null;
  }
  const language = typeof document === 'undefined' ? 'pt' : document.documentElement.lang;
  const label = closeLabel ?? InterfaceCopy.text(InterfaceCopy.locale(language), 'close');
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-4 backdrop-blur-sm sm:items-center">
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        {...(description ? { 'aria-describedby': descriptionId } : {})}
        tabIndex={-1}
        className="max-h-[calc(100dvh-2rem)] w-full max-w-lg overflow-y-auto rounded-xl border border-border bg-card shadow-2xl outline-none"
      >
        <div className="flex items-start justify-between gap-4 p-5 pb-3">
          <div>
            <h2 id={titleId} className="text-lg font-semibold">{title}</h2>
            {description ? <p id={descriptionId} className="mt-1 text-sm text-muted">{description}</p> : null}
          </div>
          <Button variant="ghost" size="icon" aria-label={label} onClick={onClose}><X /></Button>
        </div>
        <div className="px-5 pb-5">{children}</div>
        {footer ? <div className="flex justify-end gap-2 border-t border-border p-4">{footer}</div> : null}
      </div>
    </div>
  );
}

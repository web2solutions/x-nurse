'use client';

import { useUiSay } from '../../ui-locale';

import { type ReactNode, useId } from 'react';
import { X } from 'lucide-react';
import { cn } from '../../cn';
import InterfaceCopy, { type InterfaceLocale } from '../../interface-copy';
import { Button } from '../primitives';
import useFocusTrap from './use-focus-trap';

export function Dialog({
  open, onClose, title, description, children, footer, closeLabel, lang, side = false,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  closeLabel?: string;
  /** The language of this dialog, when it is not the one of the page. */
  lang?: InterfaceLocale;
  /** A full-height panel on the right, and the whole screen on a phone. */
  side?: boolean;
}) {
  const say = useUiSay();
  const titleId = useId();
  const descriptionId = useId();
  const panelRef = useFocusTrap(open, onClose);
  if (!open) {
    return null;
  }
  const language = lang ?? (typeof document === 'undefined' ? 'pt' : document.documentElement.lang);
  const label = closeLabel ?? InterfaceCopy.text(InterfaceCopy.locale(language), 'close');
  return (
    <div className={cn(
      'fixed inset-0 z-50 flex bg-black/60 backdrop-blur-sm',
      side ? 'justify-end' : 'items-end justify-center p-4 sm:items-center',
    )}
    >
      <div
        ref={panelRef}
        role="dialog"
        lang={lang}
        aria-modal="true"
        aria-labelledby={titleId}
        {...(description ? { 'aria-describedby': descriptionId } : {})}
        tabIndex={-1}
        className={cn(
          'w-full border-border bg-card shadow-2xl outline-none',
          side
            ? 'flex h-dvh flex-col sm:max-w-xl sm:border-l lg:max-w-4xl'
            : 'max-h-[calc(100dvh-2rem)] max-w-lg overflow-y-auto rounded-xl border',
        )}
      >
        <div className="flex items-start justify-between gap-4 p-5 pb-3">
          <div>
            <h2 id={titleId} className="text-lg font-semibold">{title}</h2>
            {description ? <p id={descriptionId} className="mt-1 text-sm text-muted">{description}</p> : null}
          </div>
          <Button variant="ghost" size="icon" aria-label={label} onClick={onClose}><X /></Button>
        </div>
        <div className={cn('px-5 pb-5', side && 'min-h-0 flex-1 overflow-y-auto')}>{children}</div>
        {footer ? <div className={cn('border-t border-border p-4', !side && 'flex justify-end gap-2')}>{footer}</div> : null}
      </div>
    </div>
  );
}

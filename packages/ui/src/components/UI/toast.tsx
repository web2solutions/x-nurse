'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { X } from 'lucide-react';
import { cn } from '../../cn';
import InterfaceCopy from '../../interface-copy';
import type Toasts from '../../toast-store';
import { Button } from '../primitives';

function locale() {
  return InterfaceCopy.locale(typeof document === 'undefined' ? 'pt' : document.documentElement.lang);
}

/**
 * The transient-feedback viewport of 009/FR-008 (XNU-45). A success or info toast is a polite
 * status; a failure toast is an alert, because the operator must not miss that the action did
 * not persist (AC-008.1). Timers live here, not in the store: each toast leaves at its own
 * `expiresAt`, and the close button dismisses it sooner. Expiry is checked on a short
 * interval instead of one exact timer, so a store whose clock pauses — interactive time,
 * XNU-439 — keeps its notices until they really expire. Color never carries the tone alone —
 * every toast spells out what happened.
 */
export function ToastViewport({ toasts }: { toasts: Toasts }) {
  const items = useSyncExternalStore(
    (listener) => toasts.subscribe(listener),
    () => toasts.snapshot(),
    () => toasts.snapshot(),
  );
  const nextExpiry = toasts.nextExpiry();
  useEffect(() => {
    if (nextExpiry === null) {
      return undefined;
    }
    const interval = setInterval(() => toasts.prune(), 100);
    return () => clearInterval(interval);
  }, [toasts, nextExpiry]);
  if (items.length === 0) {
    return null;
  }
  const language = locale();
  return (
    <div
      aria-label={InterfaceCopy.text(language, 'notices')}
      className="pointer-events-none fixed inset-x-4 bottom-20 z-50 flex flex-col gap-2 sm:left-auto sm:w-full sm:max-w-sm lg:bottom-4"
    >
      {items.map((toast) => {
        const failure = toast.tone === 'failure';
        return (
          <div
            key={toast.id}
            role={failure ? 'alert' : 'status'}
            className={cn(
              'pointer-events-auto flex items-start gap-3 rounded-xl border p-4 text-sm shadow-2xl backdrop-blur-sm',
              failure ? 'border-danger/30 bg-danger/10' : 'border-border bg-card',
              toast.tone === 'success' && 'border-success/30 bg-success/10',
            )}
          >
            <div className="min-w-0 flex-1">
              <p className={cn(
                'font-medium',
                failure && 'text-danger',
                toast.tone === 'success' && 'text-success',
              )}
              >
                {toast.title}
              </p>
              {toast.description ? <p className="mt-1 text-muted">{toast.description}</p> : null}
            </div>
            {toast.action ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  toast.action?.run();
                  toasts.dismiss(toast.id);
                }}
              >
                {toast.action.label}
              </Button>
            ) : null}
            <Button
              variant="ghost"
              size="icon"
              aria-label={InterfaceCopy.text(language, 'dismissNotice')}
              onClick={() => toasts.dismiss(toast.id)}
            >
              <X />
            </Button>
          </div>
        );
      })}
    </div>
  );
}

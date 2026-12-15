'use client';

import {
  cloneElement, isValidElement, type AriaAttributes, type ReactElement, type ReactNode, useId,
} from 'react';
import { Label } from '../primitives';

type WiredAria = Pick<AriaAttributes, 'aria-describedby'> & { 'aria-invalid'?: true };

/** Label, control, hint, and error wired by id. The child receives the control id. */
export function Field({
  label, hint, error, children,
}: {
  label: string;
  hint?: string;
  error?: string;
  children: (id: string) => ReactNode;
}) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [errorId, hintId].filter((value): value is string => value !== undefined).join(' ');
  const aria: WiredAria = {};
  if (error) {
    aria['aria-invalid'] = true;
  }
  if (describedBy !== '') {
    aria['aria-describedby'] = describedBy;
  }
  const rendered = children(id);
  const wired = isValidElement(rendered)
    ? cloneElement(rendered as ReactElement<WiredAria>, aria)
    : rendered;
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {wired}
      {hint ? <p id={hintId} className="text-xs text-subtle">{hint}</p> : null}
      {error ? <p id={errorId} role="alert" className="text-xs text-danger">{error}</p> : null}
    </div>
  );
}

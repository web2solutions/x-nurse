'use client';

import { cn } from '../../cn';
import InterfaceCopy from '../../interface-copy';

function locale() {
  return InterfaceCopy.locale(typeof document === 'undefined' ? 'pt' : document.documentElement.lang);
}

/**
 * A value that stays masked until a permitted reveal (009 component inventory "Backoffice
 * support and operations", 003/FR-011; XNU-45). The bullets are announced by their hidden
 * label, never read as characters; the reveal itself — reason, duration, audit — belongs to
 * the calling flow, not to this field.
 */
export function MaskedField({
  label, value, revealed = false, masked = '••••••••', hiddenLabel, className,
}: {
  label?: string;
  /** The revealed text; rendered only when `revealed` is true. */
  value?: string;
  revealed?: boolean;
  /** The mask shown while hidden; decorative bullets by default. */
  masked?: string;
  /** Accessible name of the mask; defaults to the shared "hidden content" label. */
  hiddenLabel?: string;
  className?: string;
}) {
  const language = locale();
  return (
    <span className={cn('flex flex-col gap-0.5', className)}>
      {label ? <span className="text-xs font-medium text-muted">{label}</span> : null}
      {revealed && value !== undefined ? (
        <span className="text-sm">{value}</span>
      ) : (
        <span aria-label={hiddenLabel ?? InterfaceCopy.text(language, 'hiddenValue')} className="font-mono text-xs text-subtle">{masked}</span>
      )}
    </span>
  );
}

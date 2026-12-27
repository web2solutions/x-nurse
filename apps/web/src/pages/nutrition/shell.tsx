import type { ReactNode } from 'react';
import { Tabs, cn } from '@x-nurse/ui';

/** The named tab, or the first one when the address names none or an unknown one (029/FR-071). */
export function partOf<T extends string>(
  asked: string | null,
  parts: readonly T[],
  first: T,
): T {
  return parts.find((id) => id === asked) ?? first;
}

/** A strip that stays, and tabs that hold one part of a long page (029/FR-071). */
export function Shell({
  strip, tabs, value, onChange, label, children, className,
}: {
  strip: ReactNode;
  tabs: { id: string; label: string }[];
  value: string;
  onChange: (id: string) => void;
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('space-y-5', className)}>
      {strip === null ? null : <div className="space-y-3" data-testid="shell-strip">{strip}</div>}
      <Tabs tabs={tabs} value={value} onChange={onChange} label={label} />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

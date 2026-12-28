import { useEffect, useRef, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { Tabs, cn } from '@x-nurse/ui';

/** The named tab, or the first one when the address names none or an unknown one (029/FR-071). */
export function partOf<T extends string>(
  asked: string | null,
  parts: readonly T[],
  first: T,
): T {
  return parts.find((id) => id === asked) ?? first;
}

type Asked = Record<string, string> | URLSearchParams;

/**
 * The parameters of the address, and the last ones that were asked for. React draws a change a
 * moment later, and a second tap can come before that: built from what is on the screen, it would
 * undo the first one.
 */
export function useAddress(): {
  params: URLSearchParams;
  live: () => URLSearchParams;
  setParams: (next: Asked, options?: { replace?: boolean }) => void;
} {
  const [params, change] = useSearchParams();
  const latest = useRef(params);
  useEffect(() => { latest.current = params; }, [params]);
  return {
    params,
    live: () => new URLSearchParams(latest.current),
    setParams: (next, options) => {
      latest.current = new URLSearchParams(next);
      change(latest.current, options);
    },
  };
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

import type { ReactNode } from 'react';
import { cn } from '../../cn';

/** A failed action and a succeeded one. Color is never the only signal. */
export function Feedback({ tone, title, children }: {
  tone: 'failure' | 'success';
  title: string;
  children?: ReactNode;
}) {
  const failure = tone === 'failure';
  return (
    <div
      role={failure ? 'alert' : 'status'}
      className={cn('rounded-lg border p-4 text-sm', failure ? 'border-danger/30 bg-danger/10' : 'border-success/30 bg-success/10')}
    >
      <p className={cn('font-medium', failure ? 'text-danger' : 'text-success')}>{title}</p>
      {children ? <p className="mt-1 text-muted">{children}</p> : null}
    </div>
  );
}

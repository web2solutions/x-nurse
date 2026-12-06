import type { ReactNode } from 'react';
import { EmptyArt, type EmptyArtVariant } from './art';

/**
 * Designed empty state for lists (009/FR-008): spot illustration, guidance copy,
 * and an optional action. Rendered from the real data arrays whenever they are empty.
 */
export function ListEmpty({
  variant,
  title,
  description,
  action,
  testId,
}: {
  variant: EmptyArtVariant;
  title: string;
  description: string;
  action?: ReactNode;
  testId?: string;
}) {
  return (
    <div data-testid={testId} className="flex flex-col items-center rounded-xl border border-dashed border-border px-6 py-10 text-center">
      <EmptyArt variant={variant} className="max-w-44" />
      <h3 className="mt-4 font-semibold">{title}</h3>
      <p className="mt-1 max-w-sm text-sm text-muted">{description}</p>
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

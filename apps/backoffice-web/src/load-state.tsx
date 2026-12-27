import './load-state.css';

/** Pulse block. It carries no name, number, or state (009/FR-029). */
export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      aria-hidden
      className={`office-load-pulse animate-pulse rounded-md bg-elevated ${className ?? ''}`}
    />
  );
}

/** Indeterminate bar. The read does not report a percent (009/FR-029). */
export function LoadBar({ label }: { label: string }) {
  return (
    <div className="space-y-1" data-testid="load-bar">
      <p className="text-sm text-muted">{label}</p>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        className="h-1.5 w-full overflow-hidden rounded-full bg-elevated"
      >
        <div className="office-load-bar h-full w-1/3 rounded-full bg-primary" />
      </div>
    </div>
  );
}

/** Skeleton of a desk list while the first read has not arrived. */
export function DeskSkeleton({
  label, rows = 8, bar = true,
}: { label: string; rows?: number; bar?: boolean }) {
  return (
    <div className="space-y-3" aria-busy="true" aria-label={label} data-testid="desk-skeleton">
      {bar ? <LoadBar label={label} /> : null}
      <div className="flex flex-wrap gap-2">
        <Skeleton className="h-8 w-28" />
        <Skeleton className="h-8 w-32" />
        <Skeleton className="h-8 w-36" />
      </div>
      <Skeleton className="h-9 w-full max-w-md" />
      <div className="space-y-2 rounded-xl border border-border p-3">
        {Array.from({ length: rows }, (_, index) => (
          <Skeleton key={index} className="h-10 w-full" />
        ))}
      </div>
    </div>
  );
}

/** Skeleton of one fact panel or one sheet while that read has not arrived. */
export function PanelSkeleton({ label }: { label: string }) {
  return (
    <div
      className="space-y-3 rounded-xl border border-border bg-card p-4"
      aria-busy="true"
      aria-label={label}
      data-testid="panel-skeleton"
    >
      <LoadBar label={label} />
      <Skeleton className="h-6 w-64" />
      <Skeleton className="h-4 w-40" />
      <Skeleton className="h-16 w-full" />
      <Skeleton className="h-16 w-full" />
    </div>
  );
}

/** Skeleton of the signed-in shell while the session renews. */
export function SessionSkeleton({ label }: { label: string }) {
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[16rem_1fr]" aria-busy="true" aria-label={label} data-testid="session-skeleton">
      <aside aria-hidden className="hidden h-dvh flex-col gap-3 border-r border-border bg-surface p-4 lg:flex">
        <Skeleton className="h-8 w-28" />
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-9 w-full" />
      </aside>
      <div className="space-y-4 p-4 lg:p-8">
        <LoadBar label={label} />
        <Skeleton className="h-8 w-48" />
        <DeskSkeleton label={label} rows={6} bar={false} />
      </div>
    </div>
  );
}

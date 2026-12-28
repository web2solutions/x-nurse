import { cn } from '@x-nurse/ui';
import { say } from './say';

/** Pulse block used to compose loading skeletons that mirror the page layout (009/FR-008). */
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn('animate-pulse rounded-md bg-elevated', className)} />;
}

/**
 * Full-screen skeleton shown while the session is being renewed. It mirrors the
 * signed-in layout (sidebar on desktop, header, stat cards, two content columns)
 * so the real page replaces it without layout shift.
 */
export function PageSkeleton() {
  return (
    <div role="status" aria-label={say('Carregando…')} className="min-h-dvh lg:grid lg:grid-cols-[260px_1fr]">
      <span className="sr-only">{say('Carregando…')}</span>
      <aside aria-hidden className="hidden h-dvh flex-col gap-4 border-r border-border bg-surface p-5 lg:flex">
        <Skeleton className="h-8 w-32" />
        <div className="mt-4 space-y-3">
          {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-9 w-full" />)}
        </div>
        <div className="mt-2 space-y-3">
          <Skeleton className="h-3 w-20" />
          {[0, 1, 2].map((i) => <Skeleton key={i} className="h-9 w-full" />)}
        </div>
        <Skeleton className="mt-auto h-12 w-full" />
      </aside>
      <div className="flex min-w-0 flex-col">
        <header aria-hidden className="flex h-16 items-center gap-3 border-b border-border px-4 lg:px-8">
          <Skeleton className="h-9 w-9 lg:hidden" />
          <Skeleton className="h-5 w-36" />
          <Skeleton className="ml-auto hidden h-5 w-44 lg:block" />
        </header>
        <main aria-hidden className="mx-auto w-full max-w-6xl flex-1 space-y-8 px-4 py-6 lg:px-8 lg:py-8">
          <div className="space-y-3">
            <Skeleton className="h-3 w-40" />
            <Skeleton className="h-8 w-56" />
            <Skeleton className="h-4 w-64" />
          </div>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
            {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-24 rounded-xl" />)}
          </div>
          <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
            <Skeleton className="h-80 rounded-xl" />
            <div className="space-y-6">
              <Skeleton className="h-44 rounded-xl" />
              <Skeleton className="h-44 rounded-xl" />
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}

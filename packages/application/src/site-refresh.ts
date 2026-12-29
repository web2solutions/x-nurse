/**
 * Signed site refresh before the publish confirmation (002/FR-024, 003/FR-029, AC-024.1).
 *
 * A publish or archive of public content calls the public site and only then confirms. When the
 * site does not answer, the content stays published, the refresh waits in the queue, and the
 * backoffice reads it as pending until a retry succeeds. One pending row per scope: a repeated
 * failure re-arms the same row instead of stacking duplicates.
 */

export type SiteRefreshState = 'confirmed' | 'pending';

export type SiteRefreshQueueItem = {
  scope: string;
  status: 'pending' | 'succeeded';
  attempts: number;
  lastError: string | null;
  updatedAt: Date;
  succeededAt: Date | null;
};

/** The queue table; adapters implement it, tests use the real Postgres one or a fake. */
export interface SiteRefreshQueueStore {
  /** Inserts a pending row for the scope, or re-arms the existing one with the failure. */
  enqueue(scope: string, error: string, at: Date): Promise<void>;
  pending(): Promise<SiteRefreshQueueItem[]>;
  /** Closes every pending row of the scope as succeeded. */
  markSucceeded(scope: string, at: Date): Promise<void>;
  /** Counts one failed attempt on every pending row of the scope. */
  markAttemptFailed(scope: string, error: string, at: Date): Promise<void>;
  /** The newest row of any scope, for the backoffice status read. */
  latest(): Promise<SiteRefreshQueueItem | null>;
}

/** The signed call to the public site; it throws when the site does not confirm. */
export interface SiteCaller {
  call(scope: string): Promise<void>;
}

/** Tells that a scheduled news item became visible, which no write announces (039/AC-002.3). */
export interface ScheduledNews {
  appeared(now: Date): Promise<boolean>;
}

export default class SiteRefresh {
  readonly #queue: SiteRefreshQueueStore;

  readonly #caller: SiteCaller;

  readonly #clock: { now(): Date };

  readonly #news: ScheduledNews | null;

  constructor(
    queue: SiteRefreshQueueStore,
    caller: SiteCaller,
    clock: { now(): Date },
    news: ScheduledNews | null = null,
  ) {
    this.#news = news;
    this.#queue = queue;
    this.#caller = caller;
    this.#clock = clock;
  }

  /**
   * The publish path: one signed call, awaited up to the caller's own timeout. A failure never
   * rolls the publish back; it arms the queue and the publish reads as pending.
   */
  async confirm(scope: string): Promise<SiteRefreshState> {
    try {
      await this.#caller.call(scope);
    } catch (error) {
      // Expected: the queue repeats it, and the backoffice shows it as pending.
      await this.#queue.enqueue(scope, SiteRefresh.#message(error), this.#clock.now());
      return 'pending';
    }
    await this.#queue.markSucceeded(scope, this.#clock.now());
    return 'confirmed';
  }

  /**
   * The sweep behind the 'site-refresh' job: it announces news whose time came, and then repeats
   * what is pending. A run with nothing to do affects nothing.
   */
  async sweep(): Promise<{ affected: number; failures: number }> {
    if (await this.#news?.appeared(this.#clock.now())) {
      await this.#queue.enqueue('editorial:news', 'scheduled', this.#clock.now());
    }
    const items = await this.#queue.pending();
    // Sequential on purpose: the sweep retries one scope at a time, never in parallel against
    // the public site.
    return items.reduce<Promise<{ affected: number; failures: number }>>(
      async (accumulated, item) => {
        const totals = await accumulated;
        try {
          await this.#caller.call(item.scope);
          await this.#queue.markSucceeded(item.scope, this.#clock.now());
          return { ...totals, affected: totals.affected + 1 };
        } catch (error) {
          // Expected: the queue counts it and repeats it.
          await this.#queue.markAttemptFailed(
            item.scope,
            SiteRefresh.#message(error),
            this.#clock.now(),
          );
          return { ...totals, failures: totals.failures + 1 };
        }
      },
      Promise.resolve({ affected: 0, failures: 0 }),
    );
  }

  /** The backoffice status read (003/FR-029). */
  status(): Promise<SiteRefreshQueueItem | null> {
    return this.#queue.latest();
  }

  /** The pending scopes with the newest row, for the backoffice status endpoint. */
  async overview(): Promise<{
    pending: SiteRefreshQueueItem[];
    latest: SiteRefreshQueueItem | null;
  }> {
    const [pending, latest] = await Promise.all([this.#queue.pending(), this.#queue.latest()]);
    return { pending, latest };
  }

  static #message(error: unknown): string {
    return (error instanceof Error ? error.message : 'unknown error').slice(0, 500);
  }
}

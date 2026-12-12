import { describe, expect, it } from 'bun:test';
import SiteRefresh, { type SiteRefreshQueueItem, type SiteRefreshQueueStore } from './site-refresh';

class QueueStub implements SiteRefreshQueueStore {
  items: SiteRefreshQueueItem[] = [];

  async enqueue(scope: string, error: string, at: Date): Promise<void> {
    const existing = this.items.find((item) => item.scope === scope && item.status === 'pending');
    if (existing) {
      this.#replace(existing, {
        ...existing, attempts: existing.attempts + 1, lastError: error, updatedAt: at,
      });
      return;
    }
    this.items = [...this.items, {
      scope, status: 'pending', attempts: 1, lastError: error, updatedAt: at, succeededAt: null,
    }];
  }

  pending(): Promise<SiteRefreshQueueItem[]> {
    return Promise.resolve(this.items.filter((item) => item.status === 'pending'));
  }

  async markSucceeded(scope: string, at: Date): Promise<void> {
    this.items = this.items.map((item) => (item.scope === scope && item.status === 'pending'
      ? {
        ...item, status: 'succeeded', succeededAt: at, updatedAt: at, lastError: null,
      }
      : item));
  }

  async markAttemptFailed(scope: string, error: string, at: Date): Promise<void> {
    this.items = this.items.map((item) => (item.scope === scope && item.status === 'pending'
      ? {
        ...item, attempts: item.attempts + 1, lastError: error, updatedAt: at,
      }
      : item));
  }

  latest(): Promise<SiteRefreshQueueItem | null> {
    // Ties (the test clock is fixed) go to the row touched last.
    const newest = [...this.items]
      .reverse()
      .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())[0];
    return Promise.resolve(newest ?? null);
  }

  #replace(previous: SiteRefreshQueueItem, next: SiteRefreshQueueItem): void {
    this.items = this.items.map((item) => (item === previous ? next : item));
  }
}

type CallerStub = {
  calls: string[];
  error: Error | null;
  call(scope: string): Promise<void>;
};

function callerStub(): CallerStub {
  return {
    calls: [],
    error: null,
    async call(scope: string): Promise<void> {
      this.calls.push(scope);
      if (this.error) {
        throw this.error;
      }
    },
  };
}

const at = new Date('2026-12-12T10:00:00Z');

// 002/FR-024, 003/FR-029: a confirmed site makes the write confirmed; a failing site never
// rolls the write back — it arms one pending row per scope, and the retry sweep clears the
// row only when a retry succeeds.
describe('site refresh confirmation', () => {
  it('confirms without queueing when the site answers', async () => {
    const queue = new QueueStub();
    const caller = callerStub();
    const site = new SiteRefresh(queue, caller, { now: () => at });

    await expect(site.confirm('catalog')).resolves.toBe('confirmed');
    expect(caller.calls).toEqual(['catalog']);
    expect(queue.items).toEqual([]);
  });

  it('arms one pending row per scope when the site does not answer', async () => {
    const queue = new QueueStub();
    const caller = callerStub();
    caller.error = new Error('connect ECONNREFUSED');
    const site = new SiteRefresh(queue, caller, { now: () => at });

    await expect(site.confirm('catalog')).resolves.toBe('pending');
    await expect(site.confirm('catalog')).resolves.toBe('pending');
    expect(queue.items).toHaveLength(1);
    expect(queue.items[0]).toMatchObject({
      scope: 'catalog', status: 'pending', attempts: 2, lastError: 'connect ECONNREFUSED',
    });
  });

  it('sweep retries every pending scope and reports failures', async () => {
    const queue = new QueueStub();
    const caller = callerStub();
    caller.error = new Error('down');
    const site = new SiteRefresh(queue, caller, { now: () => at });
    await site.confirm('catalog');
    await site.confirm('editorial:glossary');

    caller.error = null;
    await expect(site.sweep()).resolves.toEqual({ affected: 2, failures: 0 });
    expect(queue.items.every((item) => item.status === 'succeeded')).toBe(true);
    expect(queue.items.map((item) => item.succeededAt)).toEqual([at, at]);

    // A run with nothing pending affects nothing.
    await expect(site.sweep()).resolves.toEqual({ affected: 0, failures: 0 });
  });

  it('sweep re-arms the row and counts the failure when the retry also fails', async () => {
    const queue = new QueueStub();
    const caller = callerStub();
    caller.error = new Error('still down');
    const site = new SiteRefresh(queue, caller, { now: () => at });
    await site.confirm('catalog');

    await expect(site.sweep()).resolves.toEqual({ affected: 0, failures: 1 });
    expect(queue.items[0]).toMatchObject({ status: 'pending', attempts: 2, lastError: 'still down' });
  });

  it('stores a generic message when the failure is not an Error', async () => {
    const queue = new QueueStub();
    // The site can fail with anything a fetch layer raises; the queue stores a generic message
    // for a non-Error rejection.
    // eslint-disable-next-line prefer-promise-reject-errors
    const rejecting = { call: (scope: string): Promise<void> => Promise.reject(`down:${scope}`) };
    const site = new SiteRefresh(queue, rejecting, { now: () => at });

    await expect(site.confirm('catalog')).resolves.toBe('pending');
    expect(queue.items[0]).toMatchObject({ scope: 'catalog', lastError: 'unknown error' });
  });

  it('reads the newest queue row as the backoffice status', async () => {
    const queue = new QueueStub();
    const caller = callerStub();
    const site = new SiteRefresh(queue, caller, { now: () => at });
    expect(await site.status()).toBeNull();

    caller.error = new Error('down');
    await site.confirm('catalog');
    expect(await site.status()).toMatchObject({ scope: 'catalog', status: 'pending' });

    caller.error = null;
    await site.sweep();
    expect(await site.status()).toMatchObject({ scope: 'catalog', status: 'succeeded' });

    // The backoffice overview lists pending scopes and the newest row.
    caller.error = new Error('down again');
    await site.confirm('editorial:term');
    const overview = await site.overview();
    expect(overview.pending.map((item) => item.scope)).toEqual(['editorial:term']);
    expect(overview.latest).toMatchObject({ scope: 'editorial:term', status: 'pending' });
  });
});

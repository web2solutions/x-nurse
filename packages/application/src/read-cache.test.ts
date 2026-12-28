import { describe, expect, it } from 'bun:test';
import ContentEvents from './content-events';
import ReadCache, { type CacheStore } from './read-cache';

/** A store in memory with the contract of the port. */
class MemoryStore implements CacheStore {
  readonly entries = new Map<string, { value: string; seconds: number }>();

  readonly groups = new Map<string, string>();

  failing = false;

  silent = false;

  calls = 0;

  #next = 0;

  async versions(groups: readonly string[]): Promise<string[]> {
    await this.#answer();
    return groups.map((group) => {
      const known = this.groups.get(group);
      if (known) return known;
      this.#next += 1;
      this.groups.set(group, `v${this.#next}`);
      return `v${this.#next}`;
    });
  }

  async renew(groups: readonly string[]): Promise<void> {
    await this.#answer();
    groups.forEach((group) => {
      this.#next += 1;
      this.groups.set(group, `v${this.#next}`);
    });
  }

  async get(key: string): Promise<string | null> {
    await this.#answer();
    return this.entries.get(key)?.value ?? null;
  }

  async set(key: string, value: string, seconds: number): Promise<void> {
    await this.#answer();
    this.entries.set(key, { value, seconds });
  }

  async #answer(): Promise<void> {
    this.calls += 1;
    if (this.failing) throw new Error('down');
    if (this.silent) await new Promise(() => {});
  }
}

const kept = (text: string) => async () => ({ text, keep: true });

describe('ReadCache (039/FR-006 to FR-008, T-001)', () => {
  it('AC-006.1 — answers the second read without the database, with the default time to live', async () => {
    const store = new MemoryStore();
    const cache = new ReadCache(store, { seconds: 300 });
    let loads = 0;
    const load = async () => { loads += 1; return { text: 'one', keep: true }; };
    expect(await cache.read(['catalog'], '/a', load)).toBe('one');
    expect(await cache.read(['catalog'], '/a', load)).toBe('one');
    expect(loads).toBe(1);
    expect([...store.entries.values()].map(({ seconds }) => seconds)).toEqual([300]);
  });

  it('AC-007.1 — clears one group and leaves the others', async () => {
    const cache = new ReadCache(new MemoryStore(), { seconds: 300 });
    await cache.read(['nutrition'], '/foods', kept('old'));
    await cache.read(['training'], '/programs', kept('old'));
    await cache.clear(['nutrition']);
    expect(await cache.read(['nutrition'], '/foods', kept('new'))).toBe('new');
    expect(await cache.read(['training'], '/programs', kept('new'))).toBe('old');
  });

  it('AC-007.2 — does not serve an answer read before a write that ended after it', async () => {
    const cache = new ReadCache(new MemoryStore(), { seconds: 300 });
    let release = () => {};
    const slow = cache.read(['catalog'], '/a', () => new Promise((resolve) => {
      release = () => resolve({ text: 'before the write', keep: true });
    }));
    await Bun.sleep(5);
    await cache.clear(['catalog']);
    const during = cache.read(['catalog'], '/a', kept('after the write'));
    expect(await during).toBe('after the write');
    release();
    expect(await slow).toBe('before the write');
    expect(await cache.read(['catalog'], '/a', kept('unused'))).toBe('after the write');
  });

  it('asks the database once for readers that arrive together', async () => {
    const cache = new ReadCache(new MemoryStore(), { seconds: 300 });
    let loads = 0;
    const load = async () => {
      loads += 1;
      await Bun.sleep(5);
      return { text: 'one', keep: true };
    };
    const answers = await Promise.all([1, 2, 3].map(() => cache.read(['catalog'], '/a', load)));
    expect(answers).toEqual(['one', 'one', 'one']);
    expect(loads).toBe(1);
  });

  it('does not keep a refused answer, and does not keep a failure for the next reader', async () => {
    const store = new MemoryStore();
    const cache = new ReadCache(store, { seconds: 300 });
    await cache.read(['catalog'], '/no', async () => ({ text: 'missing', keep: false }));
    expect(store.entries.size).toBe(0);
    await expect(cache.read(['catalog'], '/a', async () => { throw new Error('database'); }))
      .rejects.toThrow('database');
    expect(await cache.read(['catalog'], '/a', kept('one'))).toBe('one');
  });

  it('AC-008.1 — reads from the database while the store fails, and leaves it alone for a while', async () => {
    const store = new MemoryStore();
    let now = 0;
    const cache = new ReadCache(store, { seconds: 300, clock: { now: () => new Date(now) } });
    store.failing = true;
    expect(await cache.read(['catalog'], '/a', kept('one'))).toBe('one');
    const { calls } = store;
    expect(await cache.read(['catalog'], '/a', kept('two'))).toBe('two');
    expect(store.calls).toBe(calls);
    await expect(cache.clear(['catalog'])).rejects.toThrow('down');
    store.failing = false;
    now = 5_000;
    await cache.read(['catalog'], '/a', kept('three'));
    expect(await cache.read(['catalog'], '/a', kept('four'))).toBe('three');
  });

  it('AC-006.1 — a large answer that is slow to keep does not stop the next reads', async () => {
    const store = new MemoryStore();
    const cache = new ReadCache(store, { seconds: 300, waitMs: 5 });
    const keep = store.set.bind(store);
    store.set = async (key, value, seconds) => {
      await Bun.sleep(20);
      await keep(key, value, seconds);
    };
    await cache.read(['catalog'], '/large', kept('one'));
    await Bun.sleep(40);
    expect(await cache.read(['catalog'], '/large', kept('two'))).toBe('one');
  });

  it('NFR-003 — waits at most 50 ms for a store that does not answer', async () => {
    const store = new MemoryStore();
    store.silent = true;
    const cache = new ReadCache(store, { seconds: 300 });
    const start = performance.now();
    expect(await cache.read(['catalog'], '/a', kept('one'))).toBe('one');
    expect(performance.now() - start).toBeLessThan(150);
  });

  it('keeps the answers of two releases apart, and clears both', async () => {
    const store = new MemoryStore();
    const old = new ReadCache(store, { seconds: 300, namespace: 'old' });
    const next = new ReadCache(store, { seconds: 300, namespace: 'next' });
    await old.read(['catalog'], '/a', kept('old shape'));
    expect(await next.read(['catalog'], '/a', kept('new shape'))).toBe('new shape');
    await old.clear(['catalog']);
    expect(await next.read(['catalog'], '/a', kept('changed'))).toBe('changed');
  });
});

describe('ContentEvents (039/FR-007, T-002)', () => {
  it('tells the listeners in order, and stops at the first that fails', async () => {
    const told: string[] = [];
    const listener = (name: string, fails = false) => ({
      contentChanged: async (scope: string) => {
        told.push(`${name} ${scope}`);
        if (fails) throw new Error(name);
      },
    });
    await new ContentEvents([listener('cache'), listener('site')]).call('catalog');
    await expect(new ContentEvents([listener('cache', true), listener('site')]).call('harm'))
      .rejects.toThrow('cache');
    expect(told).toEqual(['cache catalog', 'site catalog', 'cache harm']);
  });
});

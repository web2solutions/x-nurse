import { BackendError } from '@x-nurse/domain';

/**
 * The cache of the public reads (039/FR-006 to FR-008, decision 0067).
 *
 * A key carries the version of every content group its answer depends on. Clearing a group gives it
 * a new version, so no old entry can be found again. A read takes the versions before it asks the
 * database: when a write happens in between, its old answer is kept under a key nobody asks for
 * (AC-007.2). A version is a unique value, never a counter, because a counter that the store forgot
 * would begin again and bring old entries back.
 */
export interface CacheStore {
  /** The version of each group, in order. A group without one receives a new unique value. */
  versions(groups: readonly string[]): Promise<string[]>;
  /** Gives each group a new unique version. */
  renew(groups: readonly string[]): Promise<void>;
  get(key: string): Promise<string | null>;
  set(key: string, value: string, seconds: number): Promise<void>;
}

export type ReadCacheOptions = {
  /** The default time to live. */
  readonly seconds: number;
  /** Set apart per release: two versions of the API may write the same answer in two shapes. */
  readonly namespace?: string;
  /** How long a read waits for the store (NFR-003). */
  readonly waitMs?: number;
  /** How long a clearing, or the keeping of an answer, waits for the store. */
  readonly clearWaitMs?: number;
  /** How long the reads leave a store alone after it failed. */
  readonly restMs?: number;
  readonly clock?: { now(): Date };
};

export type CachedText = {
  /** The answer as text. */
  readonly text: string;
  /** False for an answer that must not be kept, such as a not-found. */
  readonly keep: boolean;
};

export default class ReadCache {
  static readonly defaultSeconds = 300;

  readonly #store: CacheStore;

  readonly #seconds: number;

  readonly #namespace: string;

  readonly #waitMs: number;

  readonly #clearWaitMs: number;

  readonly #restMs: number;

  readonly #clock: { now(): Date };

  /** One load for each key at a time: the others wait for the same answer. */
  readonly #loading = new Map<string, Promise<CachedText>>();

  #restUntil = 0;

  constructor(store: CacheStore, options: ReadCacheOptions) {
    this.#store = store;
    this.#seconds = options.seconds;
    this.#namespace = options.namespace ?? 'local';
    this.#waitMs = options.waitMs ?? 50;
    this.#clearWaitMs = options.clearWaitMs ?? 2_000;
    this.#restMs = options.restMs ?? 5_000;
    this.#clock = options.clock ?? { now: () => new Date() };
  }

  /** The kept answer, or the one `load` gives. A store that fails or is slow changes nothing. */
  async read(
    groups: readonly string[],
    name: string,
    load: () => Promise<CachedText>,
    seconds = this.#seconds,
  ): Promise<string> {
    const found = await this.#find(groups, name);
    if (found === null) return (await load()).text;
    if (found.text !== null) return found.text;
    const { key } = found;
    const running = this.#loading.get(key);
    if (running) return (await running).text;
    const loading = load();
    this.#loading.set(key, loading);
    try {
      const { text, keep } = await loading;
      // Not awaited: the visitor does not wait for the store to keep the answer. A large answer may
      // take longer than a read, and that says nothing about the store, so the reads go on. It has
      // the time of a clearing, and no more.
      if (keep) {
        // Expected: the next visitor asks the database. The panel watches Redis (040/FR-005).
        ReadCache.#limited(this.#store.set(key, text, seconds), this.#clearWaitMs).catch(() => {});
      }
      return text;
    } finally {
      this.#loading.delete(key);
    }
  }

  /** Forgets every answer of these groups. It throws, so the caller can repeat it (AC-008.1). */
  async clear(groups: readonly string[]): Promise<void> {
    await ReadCache.#limited(this.#store.renew(groups), this.#clearWaitMs);
  }

  async #find(
    groups: readonly string[],
    name: string,
  ): Promise<{ key: string; text: string | null } | null> {
    if (this.#clock.now().getTime() < this.#restUntil) return null;
    try {
      return await this.#attempt(async () => {
        const versions = await this.#store.versions(groups);
        const key = `${this.#namespace}:${versions.join('.')}:${name}`;
        return { key, text: await this.#store.get(key) };
      });
    } catch {
      // Expected: the database answers. The panel watches Redis itself (040/FR-005).
      return null;
    }
  }

  async #attempt<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await ReadCache.#limited(work(), this.#waitMs);
    } catch (error) {
      this.#restUntil = this.#clock.now().getTime() + this.#restMs;
      throw error;
    }
  }

  static async #limited<T>(work: Promise<T>, ms: number): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([work, new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new BackendError('dependency', 'cache.slow', `the cache did not answer in ${ms} ms`)), ms);
      })]);
    } finally {
      clearTimeout(timer);
    }
  }
}

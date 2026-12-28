import { randomUUID } from 'node:crypto';
import { RedisClient } from 'bun';
import type { CacheStore } from '@x-nurse/application';

/** The part of the Redis client of Bun that the store uses. */
export type RedisCommands = {
  readonly connected: boolean;
  connect(): Promise<void>;
  send(command: string, args: string[]): Promise<unknown>;
  close(): void;
};

/** The cache of the public reads on Redis (decision 0067). The client is the one of Bun. */
export default class RedisCacheStore implements CacheStore {
  readonly #redis: RedisCommands;

  readonly #newVersion: () => string;

  readonly #deadlineMs: number;

  #connecting: Promise<void> | undefined;

  constructor(
    redis: RedisCommands,
    newVersion: () => string = randomUUID,
    deadlineMs = 2_000,
  ) {
    this.#deadlineMs = deadlineMs;
    this.#redis = redis;
    this.#newVersion = newVersion;
  }

  /** `redis://127.0.0.1:6379` or `redis+unix:///run/redis/redis-server.sock`. */
  static open(url: string): RedisCacheStore {
    return new RedisCacheStore(new RedisClient(url, {
      connectionTimeout: 2_000,
      // A command must fail at once while Redis is down: the read then asks the database.
      enableOfflineQueue: false,
      // The client gives up for good after its retries, so this class opens the connection.
      autoReconnect: false,
    }));
  }

  async versions(groups: readonly string[]): Promise<string[]> {
    const found = await this.#send('MGET', groups.map(RedisCacheStore.#versionKey)) as (string | null)[];
    return Promise.all(groups.map(async (group, index) => {
      const known = found[index];
      if (known) return known;
      const fresh = this.#newVersion();
      const first = await this.#send(
        'SET',
        [RedisCacheStore.#versionKey(group), fresh, 'NX', 'GET'],
      ) as string | null;
      return first ?? fresh;
    }));
  }

  async renew(groups: readonly string[]): Promise<void> {
    if (groups.length === 0) return;
    await this.#send('MSET', groups.flatMap((group) => (
      [RedisCacheStore.#versionKey(group), this.#newVersion()]
    )));
  }

  async get(key: string): Promise<string | null> {
    return await this.#send('GET', [RedisCacheStore.#entryKey(key)]) as string | null;
  }

  async set(key: string, value: string, seconds: number): Promise<void> {
    await this.#send('SET', [RedisCacheStore.#entryKey(key), value, 'EX', String(seconds)]);
  }

  close(): void {
    this.#redis.close();
  }

  async #send(command: string, args: string[]): Promise<unknown> {
    if (!this.#redis.connected) {
      this.#connecting ??= this.#redis.connect().finally(() => { this.#connecting = undefined; });
      await this.#connecting;
    }
    // The commands share one connection, so one without an answer holds every one after it. Closing
    // it refuses them all, and the next command opens another.
    const deadline = setTimeout(() => this.#redis.close(), this.#deadlineMs);
    try {
      return await this.#redis.send(command, args);
    } finally {
      clearTimeout(deadline);
    }
  }

  static #versionKey(group: string): string {
    return `xn:version:${group}`;
  }

  static #entryKey(key: string): string {
    return `xn:read:${key}`;
  }
}

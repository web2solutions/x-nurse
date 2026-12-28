import { describe, expect, it } from 'bun:test';
import RedisCacheStore, { type RedisCommands } from './redis-cache-store';

/** Answers as Redis does for the commands of the store, and records them. */
class FakeRedis implements RedisCommands {
  readonly sent: string[][] = [];

  readonly values = new Map<string, string>();

  connected = false;

  connections = 0;

  async connect(): Promise<void> {
    await Bun.sleep(1);
    this.connections += 1;
    this.connected = true;
  }

  async send(command: string, args: string[]): Promise<unknown> {
    this.sent.push([command, ...args]);
    if (command === 'MGET') return args.map((key) => this.values.get(key) ?? null);
    if (command === 'GET') return this.values.get(args[0]!) ?? null;
    if (command === 'MSET') {
      args.forEach((key, index) => {
        if (index % 2 === 0) this.values.set(key, args[index + 1]!);
      });
      return 'OK';
    }
    const [key, value] = args as [string, string];
    const former = this.values.get(key) ?? null;
    if (!args.includes('NX') || former === null) this.values.set(key, value);
    return args.includes('GET') ? former : 'OK';
  }

  close(): void {
    this.connected = false;
  }
}

function numbered(): () => string {
  let next = 0;
  return () => { next += 1; return `v${next}`; };
}

describe('RedisCacheStore (039/FR-006, T-001)', () => {
  it('gives a group a version once, and a new one when it is renewed', async () => {
    const store = new RedisCacheStore(new FakeRedis(), numbered());
    expect(await store.versions(['catalog', 'harm'])).toEqual(['v1', 'v2']);
    expect(await store.versions(['catalog'])).toEqual(['v1']);
    await store.renew(['catalog']);
    expect(await store.versions(['catalog', 'harm'])).toEqual(['v3', 'v2']);
    await store.renew([]);
  });

  it('takes the version of another instance that was faster', async () => {
    const redis = new FakeRedis();
    const store = new RedisCacheStore(redis, numbered());
    redis.send = async (command) => (command === 'MGET' ? [null] : 'theirs');
    expect(await store.versions(['catalog'])).toEqual(['theirs']);
  });

  it('keeps an answer with its time to live, and opens one connection for all', async () => {
    const redis = new FakeRedis();
    const store = new RedisCacheStore(redis);
    await Promise.all([store.set('a', 'one', 300), store.get('b')]);
    expect(redis.connections).toBe(1);
    expect(await store.get('a')).toBe('one');
    expect(redis.sent[0]).toEqual(['SET', 'xn:read:a', 'one', 'EX', '300']);
    store.close();
    expect(await store.get('a')).toBe('one');
    expect(redis.connections).toBe(2);
  });

  it('NFR-003 — leaves a connection that does not answer, and the next command opens another', async () => {
    const redis = new FakeRedis();
    const store = new RedisCacheStore(redis, numbered(), 10);
    const answer = redis.send.bind(redis);
    let refuse: ((error: Error) => void)[] = [];
    redis.send = () => new Promise((_resolve, reject) => { refuse.push(reject); });
    redis.close = () => {
      redis.connected = false;
      refuse.forEach((reject) => reject(new Error('Connection closed')));
      refuse = [];
    };
    const answers = await Promise.allSettled([store.set('a', 'one', 300), store.get('a')]);
    expect(answers.map(({ status }) => status)).toEqual(['rejected', 'rejected']);
    redis.send = answer;
    await store.set('a', 'two', 300);
    expect(await store.get('a')).toBe('two');
    expect(redis.connections).toBe(2);
  });

  it('opens the address without a connection until the first command', () => {
    expect(() => RedisCacheStore.open('redis://127.0.0.1:1').close()).not.toThrow();
  });
});

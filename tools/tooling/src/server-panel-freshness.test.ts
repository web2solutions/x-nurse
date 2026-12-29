import { describe, expect, it } from 'bun:test';
import Hub from '../../../infra/server/panel/hub.ts';
import Topics from '../../../infra/server/panel/topics.ts';

describe('040/FR-017 source freshness (XNU-536, T-018)', () => {
  it('does not publish an unavailable sentinel as a fresh measurement (AC-017.1)', async () => {
    let value: number | null = 12;
    const topics = new Topics({
      cache: {
        everyMs: 1,
        quietMs: 1,
        available: (reading) => reading !== null,
        read: async () => value,
      },
      backup: { everyMs: 1, quietMs: 1, read: async () => null },
    });
    await Promise.all(topics.tick(10));
    value = null;
    await Promise.all(topics.tick(20));
    expect(topics.value('cache')).toBe(12);
    expect(topics.sources(['cache'], {}).cache?.state).toBe('stale');
    expect(topics.sources(['backup'], {}).backup?.state).toBe('current');
  });

  it('does not make a derived topic newer than its dependency (AC-017.1)', async () => {
    const topics = new Topics({
      units: { everyMs: 100, quietMs: 100, read: async () => 42 },
      services: {
        everyMs: 10, quietMs: 10, dependsOn: ['units'], read: async () => 42,
      },
    });
    await Promise.all(topics.tick(0));
    expect(topics.sources(['services'], {}).services?.state).toBe('unavailable');
    await Promise.all(topics.tick(10));
    expect(topics.sources(['services'], {}).services).toMatchObject({
      state: 'current', lastValidAt: 0, attemptedAt: 10, everyMs: 100,
    });
  });

  it('keeps the last value while reporting failure and recovery independently (AC-017.1)', async () => {
    let fails = false;
    const topics = new Topics({
      host: {
        everyMs: 10,
        quietMs: 10,
        read: async () => {
          if (fails) throw new Error('token=do-not-expose');
          return { cpu: 12 };
        },
      },
    });
    await Promise.all(topics.tick(10));
    expect(topics.changed(['host'], {}, 10).host?.version).toBe(1);
    const first = topics.sources(['host'], {});
    expect(first.host).toMatchObject({
      state: 'current', lastValidAt: 10, attemptedAt: 10, everyMs: 10, error: null,
    });
    fails = true;
    await Promise.all(topics.tick(20));
    expect(topics.value('host')).toEqual({ cpu: 12 });
    expect(topics.changed(['host'], { host: 1 }, 20)).toEqual({});
    expect(topics.sources(['host'], {}).host).toMatchObject({
      state: 'stale', lastValidAt: 10, attemptedAt: 20,
    });
    expect(JSON.stringify(topics.sources(['host'], {}))).not.toContain('do-not-expose');
    fails = false;
    await Promise.all(topics.tick(30));
    expect(topics.changed(['host'], { host: 1 }, 30)).toEqual({});
    const recovered = topics.sources(['host'], {});
    expect(recovered.host).toMatchObject({ state: 'current', lastValidAt: 30, error: null });
    expect(topics.sources(['host'], { [Topics.sourceKey('host')]: recovered.host?.version ?? 0 }))
      .toEqual({});
  });

  it('reports an initial unavailable source without inventing a measurement (AC-017.1)', async () => {
    const topics = new Topics({
      host: { everyMs: 10, quietMs: 10, read: async () => { throw new Error('failed'); } },
      database: { everyMs: 10, quietMs: 10, read: async () => 42 },
    });
    await Promise.all(topics.tick(10));
    expect(topics.changed(['host'], {}, 10)).toEqual({});
    expect(topics.sources(['host'], {}).host).toMatchObject({
      state: 'unavailable', lastValidAt: null, attemptedAt: 10,
    });
    expect(topics.changed(['database'], {}, 10).database?.value).toBe(42);
    expect(topics.sources(['database'], {}).database?.state).toBe('current');
  });

  it('sends freshness changes without retransmitting unchanged values (AC-017.1)', async () => {
    const topics = new Topics({
      host: { everyMs: 1, quietMs: 1, read: async () => 42 },
    });
    let at = 10;
    await Promise.all(topics.tick(at));
    const messages: Array<{
      topics: Record<string, unknown>; sources?: Record<string, unknown>;
    }> = [];
    const hub = new Hub(async (follow, seen) => ({
      at,
      changed: topics.changed(follow, seen, at),
      sources: topics.sources(follow, seen),
    }));
    const page = { send: (text: string) => { messages.push(JSON.parse(text)); } };
    try {
      hub.follow(page, ['host']);
      await Bun.sleep(30);
      expect(messages[0]?.topics).toEqual({ host: 42 });
      expect(messages[0]?.sources?.host).toMatchObject({ lastValidAt: 10 });
      at = 20;
      await Promise.all(topics.tick(at));
      await Bun.sleep(1100);
      expect(messages.at(-1)?.topics).toEqual({});
      expect(messages.at(-1)?.sources?.host).toMatchObject({ lastValidAt: 20 });
    } finally {
      hub.leave(page);
    }
  });

  it('keeps a hidden page silent when another page sees a collection failure (AC-001.3)', async () => {
    const hidden: string[] = [];
    const visible: string[] = [];
    const hub = new Hub(async () => { throw new Error('source unavailable'); });
    const hiddenPage = { send: (text: string) => { hidden.push(text); } };
    const visiblePage = { send: (text: string) => { visible.push(text); } };
    try {
      hub.follow(hiddenPage, []);
      hub.follow(visiblePage, ['host']);
      await Bun.sleep(30);
      expect(hidden).toEqual([]);
      expect(visible).toEqual(['{"type":"unavailable"}']);
    } finally {
      hub.leave(hiddenPage);
      hub.leave(visiblePage);
    }
  });
});

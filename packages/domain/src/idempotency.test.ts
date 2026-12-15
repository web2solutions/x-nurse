import { describe, expect, it } from 'bun:test';
import {
  runOnce,
  type IdempotencyDeps,
  type IdempotencyRecord,
  type IdempotencyStore,
} from './idempotency';

const groupA = '11111111-1111-4111-8111-111111111111';
const groupB = '22222222-2222-4222-8222-222222222222';

class MemoryKeys implements IdempotencyStore {
  records: IdempotencyRecord[] = [];

  async find(groupId: string, key: string): Promise<IdempotencyRecord | null> {
    return this.records.find((record) => record.groupId === groupId && record.key === key) ?? null;
  }

  async save(record: IdempotencyRecord): Promise<void> {
    const kept = this.records.filter((current) => (
      current.groupId !== record.groupId || current.key !== record.key
    ));
    this.records = [...kept, record];
  }
}

function createDeps(now: Date): IdempotencyDeps & { store: MemoryKeys } {
  return {
    store: new MemoryKeys(),
    clock: { now: () => now },
    ttlMs: 60_000,
  };
}

describe('idempotency', () => {
  it('does not deduct stock twice when the same confirmation is resent', async () => {
    const deps = createDeps(new Date('2026-11-29T12:00:00.000Z'));
    let stock = 8;
    const confirm = () => runOnce(deps, {
      groupId: groupA,
      key: 'confirm-dose-1',
      requestHash: 'hash-of-the-confirm',
      run: async () => {
        stock -= 1;
        return { status: 'confirmed', stock };
      },
    });

    const first = await confirm();
    const second = await confirm();

    expect(stock).toBe(7);
    expect(first).toEqual({ status: 'ran', value: { status: 'confirmed', stock: 7 } });
    expect(second).toEqual({ status: 'replayed', value: { status: 'confirmed', stock: 7 } });
  });

  it('refuses the same key carrying a different request, and the refusal runs nothing', async () => {
    const deps = createDeps(new Date('2026-11-29T12:00:00.000Z'));
    let stock = 8;
    const confirm = (requestHash: string) => runOnce(deps, {
      groupId: groupA,
      key: 'confirm-dose-1',
      requestHash,
      run: async () => {
        stock -= 1;
        return { stock };
      },
    });

    await confirm('hash-of-the-confirm');
    const conflict = await confirm('hash-of-another-request');

    expect(conflict).toEqual({ status: 'conflict' });
    expect(stock).toBe(7);
    // The stored record is untouched: the original request still replays afterwards.
    const replay = await confirm('hash-of-the-confirm');
    expect(replay.status).toBe('replayed');
    expect(stock).toBe(7);
  });

  it('runs again after the stored result expires, and a different group does not reuse it', async () => {
    let now = new Date('2026-11-29T12:00:00.000Z');
    const deps = createDeps(now);
    deps.clock = { now: () => now };
    let stock = 8;
    const confirm = (groupId: string, requestHash = 'hash-of-the-confirm') => runOnce(deps, {
      groupId,
      key: 'confirm-dose-1',
      requestHash,
      run: async () => {
        stock -= 1;
        return { stock };
      },
    });

    await confirm(groupA);
    now = new Date(now.getTime() + 60_001);
    await confirm(groupA);
    await confirm(groupB);

    expect(stock).toBe(5);
  });

  it('rejects an empty key', async () => {
    const deps = createDeps(new Date('2026-11-29T12:00:00.000Z'));
    await expect(runOnce(deps, {
      groupId: groupA,
      key: '   ',
      requestHash: 'hash',
      run: async () => ({ stock: 1 }),
    })).rejects.toThrow('Idempotency key is required');
    deps.ttlMs = 0;
    await expect(runOnce(deps, {
      groupId: groupA,
      key: 'confirm-dose-1',
      requestHash: 'hash',
      run: async () => ({ stock: 1 }),
    })).rejects.toThrow('Idempotency window must be bounded');
  });
});

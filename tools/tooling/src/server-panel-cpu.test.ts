import { Database } from 'bun:sqlite';
import { describe, expect, it } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import Cpus, { type CpuSample, type CpuSource } from '../../../infra/server/panel/cpus.ts';
import LinuxCpuSource from '../../../infra/server/panel/cpu-source.ts';
import History from '../../../infra/server/panel/history.ts';

const minute = 60_000;
const start = Date.parse('2026-12-29T01:00:00Z');
const counters = (id: string, busy: number, idle: number, topology = id) => ({
  id, busy, idle, topology,
});

class Source implements CpuSource {
  sample: CpuSample = { boot: 'boot-a', cpus: [] };

  async read(): Promise<CpuSample> {
    return this.sample;
  }
}

const world = () => {
  const file = new Database(':memory:', { strict: true });
  const history = new History(file);
  const source = new Source();
  const cpus = new Cpus(file, history, source);
  return {
    file, history, source, cpus,
  };
};

describe('040/FR-018, T-016: identified logical CPU readings and SQLite history', () => {
  it('keeps two CPU series and the separate average; the first reading is unknown (AC-018.1)', async () => {
    const { cpus, source, history } = world();
    source.sample.cpus = [counters('cpu0', 10, 10), counters('cpu1', 10, 10)];
    const first = await cpus.read(start);
    expect(first.average).toBeNull();
    expect(first.cpus.map(({ percent }) => percent)).toEqual([null, null]);
    source.sample.cpus = [counters('cpu0', 10, 110), counters('cpu1', 110, 10)];
    const next = await cpus.read(start + 2000);
    expect(next.average).toBe(50);
    expect(next.cpus.map(({ id, percent, state }) => ({ id, percent, state }))).toEqual([
      { id: 'cpu0', percent: 0, state: 'current' },
      { id: 'cpu1', percent: 100, state: 'current' },
    ]);
    expect(new Set(next.cpus.map(({ historyKey }) => historyKey)).size).toBe(2);
    history.flush();
    next.cpus.forEach(({ historyKey, percent }) => {
      if (percent === null) throw new Error('The second reading must have a measurement.');
      expect(history.read([historyKey], start, start + minute).lines[historyKey]).toEqual([
        [start, percent, percent],
      ]);
    });
  });

  it('reuses the same identity and retained measurements after the agent restarts (AC-018.2)', async () => {
    const {
      cpus, source, history, file,
    } = world();
    source.sample.cpus = [counters('cpu0', 10, 10)];
    await cpus.read(start);
    source.sample.cpus = [counters('cpu0', 60, 60)];
    const before = await cpus.read(start + 2000);
    history.flush();
    const resumed = new Cpus(file, new History(file), source);
    const next = await resumed.read(start + minute);
    expect(next.cpus[0]?.historyKey).toBe(before.cpus[0]?.historyKey);
    expect(next.cpus[0]?.since).toBe(start);
    expect(next.cpus[0]?.percent).toBeNull();
    const key = next.cpus[0]?.historyKey ?? '';
    expect(history.read([key], start, start + minute).lines[key]).toEqual([[start, 50, 50]]);
  });

  it('recovers the identity and history after reopening the actual SQLite file (AC-018.2)', async () => {
    const directory = mkdtempSync(path.join(tmpdir(), 'panel-cpu-'));
    const filename = path.join(directory, 'panel.db');
    try {
      const source = new Source();
      const before = new Database(filename, { strict: true });
      const history = new History(before);
      const first = new Cpus(before, history, source);
      source.sample.cpus = [counters('cpu3', 0, 0)];
      await first.read(start);
      source.sample.cpus = [counters('cpu3', 25, 75)];
      const measured = await first.read(start + 2000);
      history.flush();
      before.close();
      const after = new Database(filename, { strict: true });
      const recovered = new History(after);
      const next = await new Cpus(after, recovered, source).read(start + minute);
      const key = next.cpus[0]?.historyKey ?? '';
      expect(key).toBe(measured.cpus[0]?.historyKey ?? '');
      expect(recovered.read([key], start, start + minute).lines[key]).toEqual([[start, 25, 25]]);
      after.close();
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it('starts a distinct unknown epoch on a reset instead of inventing zero or mixing history (AC-018.2)', async () => {
    const { cpus, source } = world();
    source.sample.cpus = [counters('cpu0', 100, 100)];
    const first = await cpus.read(start);
    source.sample.cpus = [counters('cpu0', 1, 1)];
    const reset = await cpus.read(start + 2000);
    const current = reset.cpus.find(({ endedAt }) => endedAt === null);
    expect(current?.historyKey).not.toBe(first.cpus[0]?.historyKey);
    expect(current?.percent).toBeNull();
    expect(current?.state).toBe('reset');
    expect(reset.average).toBeNull();
    expect(reset.cpus.filter(({ endedAt }) => endedAt !== null)).toHaveLength(1);
  });

  it('keeps old epochs separate on host reboot, CPU removal and verified topology change (AC-018.2)', async () => {
    const { cpus, source } = world();
    source.sample.cpus = [counters('cpu0', 10, 10), counters('cpu2', 10, 10)];
    const first = await cpus.read(start);
    source.sample.cpus = [counters('cpu0', 20, 20)];
    const removed = await cpus.read(start + 2000);
    expect(removed.cpus.find(({ id }) => id === 'cpu2')?.state).toBe('offline');
    source.sample.cpus = [counters('cpu0', 30, 30, 'new topology')];
    const changed = await cpus.read(start + 4000);
    expect(changed.cpus.filter(({ endedAt }) => endedAt === null)).toHaveLength(1);
    expect(changed.cpus.find(({ endedAt }) => endedAt === null)?.historyKey)
      .not.toBe(first.cpus[0]?.historyKey);
    source.sample = { boot: 'boot-b', cpus: [counters('cpu0', 1, 1, 'new topology')] };
    const rebooted = await cpus.read(start + 6000);
    expect(rebooted.cpus.filter(({ endedAt }) => endedAt === null)).toHaveLength(1);
    const distinct = new Set(rebooted.cpus.map(({ historyKey }) => historyKey));
    expect(distinct.size).toBe(rebooted.cpus.length);
    expect(rebooted.average).toBeNull();
  });

  it('keeps every CPU above the query limit and never recycles expired keys (AC-018.2)', async () => {
    const { cpus, source } = world();
    source.sample.cpus = Array.from({ length: 16 }, (_, id) => counters(`cpu${id}`, 10, 10));
    const first = await cpus.read(start);
    expect(first.cpus).toHaveLength(16);
    const firstKeys = first.cpus.map(({ historyKey }) => historyKey);
    source.sample.boot = 'boot-b';
    await cpus.read(start + minute);
    source.sample.boot = 'boot-c';
    const later = await cpus.read(start + 91 * 24 * 60 * minute);
    expect(later.cpus.filter(({ endedAt }) => endedAt === null)).toHaveLength(16);
    expect(later.cpus.every(({ historyKey }) => !firstKeys.includes(historyKey))).toBe(true);
  });

  it('reads actual Linux CPU identifiers and excludes guest counters already included in user time', () => {
    const stat = 'cpu 200 0 10 500 20 2 3 4 100 0\ncpu0 100 0 5 250 10 1 2 3 50 0\ncpu2 100 0 5 250 10 1 1 1 50 0\n';
    const info = 'processor : 0\nphysical id : 0\ncore id : 2\nmodel name : Sample CPU\n\nprocessor : 2\nphysical id : 0\ncore id : 3\nmodel name : Sample CPU\n';
    const parsed = LinuxCpuSource.parse(stat, LinuxCpuSource.topology(info));
    expect(parsed.map(({ id, busy, idle }) => ({ id, busy, idle }))).toEqual([
      { id: 'cpu0', busy: 111, idle: 260 },
      { id: 'cpu2', busy: 108, idle: 260 },
    ]);
    expect(parsed[0]?.topology).not.toBe(parsed[1]?.topology);
    expect(() => LinuxCpuSource.parse('cpu 1 2 3\ncpu0 invalid\n', new Map())).toThrow();
  });
});

import { Database } from 'bun:sqlite';
import {
  afterEach, describe, expect, it,
} from 'bun:test';
import {
  existsSync, mkdtempSync, rmSync, symlinkSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import RequestReplay, {
  type ReplayBatch, type ReplayCheckpoint, type ReplayPort,
} from '../../../infra/server/panel/request-replay.ts';

const directories: string[] = [];
afterEach(() => {
  directories.splice(0).forEach((directory) => rmSync(directory, { recursive: true }));
});
const place = () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'request-replay-'));
  directories.push(directory);
  return directory;
};
const line = (id: number, modern = true) => JSON.stringify({
  at: Date.now() / 1000,
  address: '203.0.113.7',
  host: 'x-coach.app',
  method: 'GET',
  path: '/.env',
  status: 404,
  seconds: 0.01,
  ...(modern ? { v: 2, requestId: id.toString(16).padStart(32, '0') } : {}),
});

class Store implements ReplayPort {
  readonly file = new Database(':memory:', { strict: true });

  readonly gaps: string[] = [];

  legacy = false;

  fail = false;

  constructor() {
    this.file.exec('CREATE TABLE checkpoint (id TEXT PRIMARY KEY, body TEXT); CREATE TABLE recovered (id TEXT PRIMARY KEY, body TEXT)');
  }

  checkpoint(id: string): ReplayCheckpoint | null {
    const row = this.file.query<{ body: string }, [string]>('SELECT body FROM checkpoint WHERE id=?').get(id);
    return row ? JSON.parse(row.body) as ReplayCheckpoint : null;
  }

  legacyExists(): boolean { return this.legacy; }

  reportGap({ reason }: { fileId: string; name: string; reason: string }): void {
    this.gaps.push(reason);
  }

  commitHistorical(batch: ReplayBatch): ReplayCheckpoint {
    if (this.fail) { this.fail = false; throw new Error('Storage temporarily unavailable'); }
    return this.file.transaction(() => {
      const old = this.checkpoint(batch.file.id);
      let imported = 0;
      batch.records.forEach((record) => {
        imported += this.file.query('INSERT OR IGNORE INTO recovered VALUES (?,?)')
          .run(record.requestId ?? `${batch.file.id}:${record.at}`, JSON.stringify(record)).changes;
      });
      const stats = {
        imported: (old?.stats.imported ?? 0) + imported,
        duplicates: (old?.stats.duplicates ?? 0) + batch.records.length - imported,
        ambiguous: (old?.stats.ambiguous ?? 0) + batch.delta.ambiguous,
        malformed: (old?.stats.malformed ?? 0) + batch.delta.malformed,
        gaps: (old?.stats.gaps ?? 0) + batch.delta.gaps,
        expired: (old?.stats.expired ?? 0) + batch.delta.expired,
      };
      const result = {
        fileId: batch.file.id,
        offset: batch.offset,
        stats,
        finished: batch.finished,
        complete: batch.finished && stats.ambiguous + stats.malformed + stats.gaps === 0,
        from: old?.from ?? batch.from,
        to: batch.to ?? old?.to ?? null,
      };
      this.file.query('INSERT OR REPLACE INTO checkpoint VALUES (?,?)').run(batch.file.id, JSON.stringify(result));
      return result;
    })();
  }
}

describe('040/AC-009.3, AC-019.2 T-011: bounded historical log recovery', () => {
  it('resumes a bounded plain-file batch after restart without importing the current log', async () => {
    const directory = place();
    writeFileSync(path.join(directory, 'requests.log.1'), `${line(1)}\n${line(2)}\n${line(3)}\n`);
    writeFileSync(path.join(directory, 'requests.log'), `${line(4)}\n`);
    const store = new Store();
    const first = new RequestReplay(directory, store, { batchLines: 2 });
    expect((await first.step())?.stats.imported).toBe(2);
    first.close();
    const next = new RequestReplay(directory, store, { batchLines: 2 });
    await next.step();
    await next.step();
    expect(store.file.query('SELECT count(*) AS n FROM recovered').get()).toEqual({ n: 3 });
    next.close();
  });

  it('streams gzip and lets real request IDs deduplicate a second retained copy', async () => {
    const directory = place();
    const body = `${line(1)}\n${line(2)}\n`;
    writeFileSync(path.join(directory, 'requests.log.2.gz'), gzipSync(body));
    writeFileSync(path.join(directory, 'requests.log.1'), body);
    const store = new Store();
    const replay = new RequestReplay(directory, store);
    const first = await replay.step();
    const second = await replay.step();
    expect(first?.stats.imported).toBe(2);
    expect(second?.stats.duplicates).toBe(2);
    expect(second?.complete).toBe(true);
    expect(store.file.query('SELECT count(*) AS n FROM recovered').get()).toEqual({ n: 2 });
    replay.close();
  });

  it('retains ambiguous legacy archives and reports incomplete coverage', async () => {
    const directory = place();
    const filename = path.join(directory, 'requests.log.1');
    writeFileSync(filename, `${line(1, false)}\n`);
    const store = new Store();
    store.legacy = true;
    const replay = new RequestReplay(directory, store);
    const result = await replay.step();
    expect(result?.stats.ambiguous).toBe(1);
    expect(result?.complete).toBe(false);
    expect(result?.stats.imported).toBe(0);
    expect(existsSync(filename)).toBe(true);
    replay.close();
  });

  it('resumes gzip by decoded bytes with bounded catch-up after a fresh process', async () => {
    const directory = place();
    writeFileSync(path.join(directory, 'requests.log.1.gz'), gzipSync(`${line(1)}\n${line(2)}\n${line(3)}\n`));
    const store = new Store();
    const before = new RequestReplay(directory, store, { batchLines: 1 });
    const checkpoint = await before.step();
    expect(checkpoint?.offset).toBeGreaterThan(0);
    before.close();
    const after = new RequestReplay(directory, store, { batchLines: 1 });
    const catchingUp = await after.step();
    expect(catchingUp?.offset).toBe(checkpoint?.offset ?? -1);
    expect(catchingUp?.stats.imported).toBe(1);
    await after.step();
    await after.step();
    const finished = await after.step();
    expect(finished?.finished).toBe(true);
    expect(finished?.stats.imported).toBe(3);
    expect(finished?.complete).toBe(true);
    after.close();
  });

  it('keeps corrupt gzip files and malformed records as explicit incomplete recovery', async () => {
    const directory = place();
    writeFileSync(path.join(directory, 'requests.log.2.gz'), 'not gzip');
    writeFileSync(path.join(directory, 'requests.log.1'), 'not json\n');
    const store = new Store();
    const replay = new RequestReplay(directory, store);
    expect((await replay.step())?.stats.gaps).toBe(1);
    const result = await replay.step();
    expect(result?.stats.malformed).toBe(1);
    expect(result?.complete).toBe(false);
    expect(existsSync(path.join(directory, 'requests.log.2.gz'))).toBe(true);
    replay.close();
  });

  it('replays the uncommitted batch after storage fails instead of skipping its advanced iterator', async () => {
    const directory = place();
    writeFileSync(path.join(directory, 'requests.log.1'), `${line(1)}\n${line(2)}\n`);
    const store = new Store();
    store.fail = true;
    const replay = new RequestReplay(directory, store);
    await expect(replay.step()).rejects.toThrow('Storage temporarily unavailable');
    expect((await replay.step())?.stats.imported).toBe(2);
    replay.close();
  });

  it('does not follow symlinks or scan an unbounded oversized record', async () => {
    const directory = place();
    const outside = path.join(directory, 'private.txt');
    writeFileSync(outside, `${line(1)}\n`);
    symlinkSync(outside, path.join(directory, 'requests.log.2'));
    writeFileSync(path.join(directory, 'requests.log.1'), 'x'.repeat(100_000));
    const store = new Store();
    const replay = new RequestReplay(directory, store, { maxLineBytes: 1024 });
    const result = await replay.step();
    expect(result?.stats.imported).toBe(0);
    expect(result?.stats.gaps).toBe(1);
    expect(result?.complete).toBe(false);
    expect(store.gaps).toHaveLength(2);
    expect(existsSync(outside)).toBe(true);
    replay.close();
  });
});

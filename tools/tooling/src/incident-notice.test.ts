import { Database } from 'bun:sqlite';
import { describe, expect, it } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { BackendError } from '@x-nurse/domain';
// eslint-disable-next-line import/no-relative-packages -- The tooling has no package of its own.
import RequestTrace from '../../../packages/adapters/src/request-trace.ts';
import ErrorJournal from '../../../infra/server/panel/error-journal.ts';
import Faults, { recordOf, type ErrorRecord } from '../../../infra/server/panel/faults.ts';
import { openKept } from '../../../infra/server/panel/history.ts';
import IncidentNotice from '../../../infra/server/panel/incident-notice.ts';
import type { Words } from '../../../infra/server/panel/site-notice.ts';

const minute = 60_000;
const start = Date.parse('2026-12-27T12:00:00Z');
const memory = () => new Database(':memory:', { strict: true });

function world() {
  const file = memory();
  const faults = new Faults(file);
  const sent: Words[] = [];
  const mail = { away: false };
  const add = (name: string, at: number) => faults.add({
    v: 1,
    kind: 'error',
    at: new Date(at).toISOString(),
    request: `code-${name}`,
    route: 'GET /v1/foods',
    version: 'abcdef1234',
    process: '1',
    name: 'BackendError',
    code: name,
    status: 503,
    place: `${name}.ts:1`,
    message: 'No answer',
    causes: [],
    origin: 'request',
  });
  // A new object at each call: the agent may restart between two of them.
  const see = (now: number) => new IncidentNotice(file, async (words) => {
    if (mail.away) { throw new Error('no answer'); }
    sent.push(words);
  }).see(faults.view(now, Infinity), now);
  return {
    add, see, sent, mail,
  };
}

describe('the owner is told of an incident (038/FR-007)', () => {
  it('writes one message when it opens and one when it closes', async () => {
    const { add, see, sent } = world();
    add('store.away', start);
    await see(start);
    add('store.away', start + minute);
    await see(start + minute);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.subject).toBe('Erro na API: store.away em GET /v1/foods');
    expect(sent[0]!.text).toContain('code-store.away');
    await see(start + 30 * minute);
    expect(sent).toHaveLength(1);
    await see(start + 31 * minute);
    await see(start + 32 * minute);
    expect(sent.map(({ subject }) => subject)[1]).toBe('O erro acabou: store.away em GET /v1/foods');
    expect(sent).toHaveLength(2);
    add('store.away', start + 90 * minute);
    await see(start + 90 * minute);
    expect(sent).toHaveLength(3);
  });

  it('writes at most ten in an hour, and the last one says how many it stands for (AC-007.1)', async () => {
    const { add, see, sent } = world();
    // A hundred different failures, one each thirty seconds, and a look each ten seconds.
    for (let second = 0; second < 3600; second += 10) {
      const now = start + second * 1000;
      if (second % 30 === 0 && second < 3000) { add(`failure.${second / 30}`, now); }
      // eslint-disable-next-line no-await-in-loop
      await see(now);
    }
    expect(sent).toHaveLength(10);
    expect(sent[9]!.text).toContain('vale por 20 avisos');
  });

  it('puts a hundred failures of one moment in ten messages', async () => {
    const { add, see, sent } = world();
    Array.from({ length: 100 }).forEach((_, index) => add(`failure.${index}`, start));
    await see(start);
    await see(start + 9 * minute);
    expect(sent).toHaveLength(9);
    await see(start + 10 * minute);
    await see(start + 29 * minute);
    expect(sent).toHaveLength(10);
    expect(sent[9]!.subject).toBe('91 avisos de erro da API em uma só mensagem');
    expect(sent[9]!.text).toContain('e mais 71');
  });

  it('tells the end of an incident that a hundred newer errors follow', async () => {
    const { add, see, sent } = world();
    add('first', start);
    await see(start);
    Array.from({ length: 120 }).forEach((_, index) => add(`later.${index}`, start + 20 * minute));
    await see(start + 90 * minute);
    await see(start + 101 * minute);
    expect(sent.map(({ subject }) => subject)).toContain('O erro acabou: first em GET /v1/foods');
  });

  it('tries again what the mail program did not take', async () => {
    const {
      add, see, sent, mail,
    } = world();
    add('store.away', start);
    mail.away = true;
    await expect(see(start)).rejects.toThrow('no answer');
    mail.away = false;
    await see(start + 10_000);
    expect(sent).toHaveLength(1);
  });
});

describe('the count of a storm (038/AC-004.1)', () => {
  it('is exact for a thousand equal errors of two processes, with twenty occurrences', async () => {
    const root = path.resolve(import.meta.dir, '../../..');
    const program = `
      const { default: RequestTrace } = await import('${root}/packages/adapters/src/request-trace.ts');
      const { BackendError } = await import('${root}/packages/domain/src/index.ts');
      const trace = new RequestTrace({ version: 'a', write: (line) => console.log(line) });
      for (let index = 0; index < 500; index += 1) {
        await trace.run({ method: 'GET', route: 'GET /v1/a', correlation: 'c' }, async () => {
          trace.fail(new BackendError('dependency', 'store.away', 'No answer'));
          return new Response('');
        });
      }
      trace.flush();`;
    const texts = await Promise.all([1, 2].map(() => (
      new Response(Bun.spawn([process.execPath, '-e', program], { cwd: root, stdout: 'pipe' }).stdout).text())));
    const lines = texts.flatMap((text) => text.split('\n')).flatMap((line) => recordOf(line) ?? [])
      .filter((line): line is ErrorRecord => line.kind === 'error');
    expect(lines.length).toBeLessThanOrEqual(102);
    const file = memory();
    const faults = new Faults(file);
    lines.forEach((line) => faults.add(line));
    const views = faults.view(Date.now());
    expect(views).toHaveLength(1);
    expect(views[0]).toMatchObject({ count: 1000 });
    expect(views[0]!.requests).toHaveLength(20);
  }, 30_000);
});

/** A journal that keeps its entries in the order of their writing, and answers the agent. */
function journalOf() {
  const entries: { cursor: string; at: number; text: string }[] = [];
  return {
    write: (at: number, text: string) => {
      entries.push({ cursor: `s=1;i=${entries.length}`, at, text });
    },
    read: (asked: readonly string[]) => {
      const valueOf = (name: string) => (
        asked.find((each) => each.startsWith(name))?.slice(name.length));
      const cursor = valueOf('--after-cursor=');
      const since = Number(valueOf('--since=@') ?? 0) * 1000;
      return entries
        .slice(cursor === undefined ? 0 : entries.findIndex((entry) => entry.cursor === cursor) + 1)
        .filter(({ at, text }) => at >= since && text.includes('"kind":"error"'))
        .map((entry) => JSON.stringify({
          __CURSOR: entry.cursor,
          __REALTIME_TIMESTAMP: `${entry.at * 1000}`,
          MESSAGE: entry.text.startsWith('\u001b') ? [...Buffer.from(entry.text)] : entry.text,
        }));
    },
  };
}

describe('the reader of the errors starts again (038/AC-004.1)', () => {
  const second = 1000;
  const storm = (options: { prefix?: string; former?: number } = {}) => {
    const file = memory();
    const journal = journalOf();
    const clock = { at: start };
    const trace = new RequestTrace({
      version: 'a',
      now: () => new Date(clock.at),
      write: (line) => journal.write(clock.at, `${options.prefix ?? ''}${line}`),
    });
    const fail = (code: string, at: number) => {
      clock.at = at;
      trace.fail(new BackendError('dependency', code, 'No answer'));
    };
    // A new reader at each call: the agent started again.
    const read = () => {
      const faults = new Faults(file);
      const reader = new ErrorJournal(file, faults, options.former ?? null);
      journal.read(reader.asked(clock.at)).forEach((line) => reader.take(line));
      return Object.fromEntries(faults.view(clock.at).map(({ code, count }) => [code, count]));
    };
    const flush = (at: number) => {
      clock.at = at;
      trace.flush();
    };
    return {
      fail, read, flush, file,
    };
  };

  it('counts the late line of a storm after a newer error of another kind', () => {
    const { fail, read, flush } = storm();
    Array.from({ length: 51 }).forEach((_, index) => fail('store.away', start + index * 20));
    fail('mail.away', start + 30 * second);
    expect(read()).toEqual({ 'store.away': 50, 'mail.away': 1 });
    flush(start + 60 * second);
    expect(read()).toEqual({ 'store.away': 51, 'mail.away': 1 });
    expect(read()).toEqual({ 'store.away': 51, 'mail.away': 1 });
  });

  it('counts every storm that ends in the same millisecond, with the colors of PM2', () => {
    const { fail, read, flush } = storm({ prefix: '\u001b[32m0|x-nurse | \u001b[39m' });
    ['store.away', 'mail.away'].forEach((code) => (
      Array.from({ length: 80 }).forEach(() => fail(code, start))));
    expect(read()).toEqual({ 'store.away': 50, 'mail.away': 50 });
    flush(start);
    expect(read()).toEqual({ 'store.away': 80, 'mail.away': 80 });
  });

  it('goes on from the time that a former version of the agent kept', () => {
    const { fail, read } = storm({ former: start + second });
    fail('store.away', start + second);
    fail('store.away', start + 2 * second);
    expect(read()).toEqual({ 'store.away': 1 });
    fail('store.away', start + 3 * second);
    expect(read()).toEqual({ 'store.away': 2 });
  });

  it('counts the late line of a storm in the first start after a former version', () => {
    const { fail, read, flush } = storm({ former: start + 30 * second });
    Array.from({ length: 80 }).forEach(() => fail('store.away', start));
    fail('mail.away', start + 30 * second);
    flush(start + 60 * second);
    // The former version counted the fifty lines and the other error. The late line is thirty more.
    expect(read()).toEqual({ 'store.away': 30 });
    expect(read()).toEqual({ 'store.away': 30 });
  });

  it('keeps no place for a line that was not counted', () => {
    const file = memory();
    const faults = new Faults(file);
    const reader = new ErrorJournal(file, faults, null);
    const before = reader.asked(start);
    ['', 'no json', '{}', '{"__CURSOR":"a","MESSAGE":null}', '{"__CURSOR":"a","MESSAGE":"words"}']
      .forEach((line) => reader.take(line));
    expect(reader.asked(start)).toEqual(before);
    expect(faults.view(start)).toEqual([]);
  });
});

describe('the index of the errors (038/AC-005.2)', () => {
  it('is made again from the log when its file is damaged', () => {
    const folder = mkdtempSync(path.join(tmpdir(), 'x-nurse-faults-'));
    try {
      const file = path.join(folder, 'panel.db');
      const log = [0, 1, 2].map((index) => JSON.stringify({
        v: 1,
        kind: 'error',
        at: new Date(start + index).toISOString(),
        request: `code-${index}`,
        route: 'GET /v1/foods',
        version: 'a',
        process: '1',
        name: 'BackendError',
        code: 'store.away',
        status: 503,
        place: 'a.ts:1',
        message: 'No answer',
        causes: [],
        origin: 'request',
      }));
      const view = (moment: number) => {
        const faults = new Faults(openKept(file, moment));
        log.forEach((line) => faults.add(recordOf(line) as ErrorRecord));
        return faults.view(start).map(({ count, requests }) => ({ count, requests }));
      };
      const before = view(1);
      expect(before).toMatchObject([{ count: 3 }]);
      ['', '-wal', '-shm'].forEach((end) => rmSync(`${file}${end}`, { force: true }));
      writeFileSync(file, 'this is no database, and it is long enough to be read'.repeat(40));
      expect(view(2)).toEqual(before);
    } finally {
      rmSync(folder, { recursive: true });
    }
  });
});

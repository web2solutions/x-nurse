import type { Database } from 'bun:sqlite';
import type { Problem } from './problems.ts';

/** One line that the API writes (038/FR-013). The shape is in `packages/domain/src/log-line.ts`. */
export type LogRecord = {
  v: number;
  kind: 'error' | 'log' | 'trace';
  at: string;
  request: string | null;
  route: string | null;
  version: string;
  process: string;
};
export type ErrorRecord = LogRecord & {
  name: string;
  code: string;
  status: number;
  place: string;
  message: string;
  causes: { name: string; code: string; place: string; message: string }[];
  /** `hidden` is how many equal errors this line stands for, beside itself. */
  meta?: { hidden?: number };
  origin: string;
};
export type TraceStep = {
  what: 'query' | 'call' | 'mail' | 'case';
  name: string;
  startMs: number;
  ms: number;
  code: string | null;
};
export type TraceRecord = LogRecord & {
  method: string;
  status: number;
  ms: number;
  steps: TraceStep[];
  more: number;
};
export type FaultView = {
  key: string;
  name: string;
  code: string;
  place: string;
  message: string;
  route: string;
  firstAt: number;
  lastAt: number;
  count: number;
  firstVersion: string;
  lastVersion: string;
  incidentAt: number | null;
  requests: string[];
};

const minute = 60_000;
const day = 24 * 60 * minute;
const quietMs = 30 * minute;

const tables = `
CREATE TABLE IF NOT EXISTS fault (key TEXT PRIMARY KEY, name TEXT, code TEXT, place TEXT, message TEXT, route TEXT,
  firstAt INTEGER, lastAt INTEGER, count INTEGER, firstVersion TEXT, lastVersion TEXT, incidentAt INTEGER) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS occurrence (id INTEGER PRIMARY KEY, key TEXT, at INTEGER, request TEXT, route TEXT);
CREATE INDEX IF NOT EXISTS occurrence_key ON occurrence (key, at);
`;

/** PM2 writes the name of the process before each line. */
export function recordOf(line: string): LogRecord | null {
  const start = line.indexOf('{"v":');
  if (start < 0) {
    return null;
  }
  try {
    const value = JSON.parse(line.slice(start)) as LogRecord;
    return value.v === 1 && Number.isFinite(Date.parse(value.at)) ? value : null;
  } catch {
    return null;
  }
}

/** 038/FR-004, FR-006: equal errors are one entry, and an entry that matters is an incident. */
export default class Faults {
  readonly #file: Database;

  constructor(file: Database) {
    this.#file = file;
    file.exec(tables);
  }

  add(record: ErrorRecord): void {
    const at = Date.parse(record.at);
    const key = `${record.name}|${record.code}|${record.place}`;
    this.#file.transaction(() => {
      const before = this.#file
        .query<{ incidentAt: number | null; lastAt: number }, [string]>(
        'SELECT incidentAt, lastAt FROM fault WHERE key = ?',
      )
        .get(key);
      this.#file
        .query('INSERT INTO occurrence (key, at, request, route) VALUES (?, ?, ?, ?)')
        .run(key, at, record.request, record.route);
      // The first time opens an incident. Thirty quiet minutes close it, and the next time opens
      // another. So an error that is new in a version, or that repeats, always has an open one.
      const open = before !== null && at - before.lastAt < quietMs;
      const incident = (open && before.incidentAt) || at;
      this.#file
        .query(
          `INSERT INTO fault VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7, ?10, ?8, ?8, ?9)
        ON CONFLICT (key) DO UPDATE SET lastAt = max(lastAt, ?7), count = count + ?10, route = ?6,
          message = ?5, lastVersion = ?8, incidentAt = ?9`,
        )
        .run(
          key,
          record.name,
          record.code,
          record.place,
          record.message,
          record.route ?? record.origin,
          at,
          record.version,
          incident,
          1 + (record.meta?.hidden ?? 0),
        );
      this.#file
        .query(
          `DELETE FROM occurrence WHERE key = ? AND at < ? AND id NOT IN
        (SELECT id FROM occurrence WHERE key = ? ORDER BY at DESC LIMIT 20)`,
        )
        .run(key, at - 5 * minute, key);
    })();
  }

  prune(now: number): void {
    this.#file.query('DELETE FROM fault WHERE lastAt < ?').run(now - 180 * day);
    this.#file.query('DELETE FROM occurrence WHERE at < ?').run(now - 30 * day);
  }

  /** The latest entries. Without a limit, all of them: what began must also be seen to end. */
  view(now: number, most = 100): FaultView[] {
    const requests = this.#file.query<{ request: string }, [string]>(
      'SELECT request FROM occurrence WHERE key = ? AND request IS NOT NULL ORDER BY at DESC LIMIT 20',
    );
    return this.#file
      .query<Omit<FaultView, 'requests'>, [number]>('SELECT * FROM fault ORDER BY lastAt DESC LIMIT ?')
      .all(Number.isFinite(most) ? most : -1)
      .map((fault) => ({
        ...fault,
        // An incident ends by itself after thirty minutes without the error.
        incidentAt:
          fault.incidentAt !== null && now - fault.lastAt < quietMs ? fault.incidentAt : null,
        requests: requests.all(fault.key).map(({ request }) => request),
      }));
  }

  incidents(now: number, since: (key: string) => number): Problem[] {
    return this.view(now)
      .filter(
        ({ key, incidentAt, lastAt }) => incidentAt !== null && lastAt > since(`error:${key}`),
      )
      .map((fault) => ({
        key: `error:${fault.key}`,
        text: `Erro novo ou repetido na API: ${fault.name} em ${fault.route}.`,
        fix: 'Abra o erro e siga o pedido passo a passo.',
        screen: 'logs',
        target: fault.requests[0]
          ? { screen: 'logs', kind: 'trace', code: fault.requests[0] }
          : {
            screen: 'logs', kind: 'log', source: 'api', find: fault.code, at: fault.lastAt,
          },
        issue: {
          title: `${fault.name} (${fault.code}) on ${fault.route}`,
          evidence: [
            `${fault.count} times, first in version ${fault.firstVersion.slice(0, 8)}, last in ${fault.lastVersion.slice(0, 8)}`,
            `Message: ${fault.message}`,
            ...(fault.requests[0] ? [`Code of the last request: ${fault.requests[0]}`] : []),
          ],
          where: fault.place || 'apps/api/src',
          check: 'The error does not happen again in the version with the correction',
        },
      }));
  }
}

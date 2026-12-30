import { Database } from 'bun:sqlite';
import { existsSync, renameSync } from 'node:fs';

export type Point = readonly [at: number, average: number, most: number];
export type HistoryView = {
  from: number;
  to: number;
  stepMs: number;
  lines: Record<string, Point[]>;
};
/** A small drawing of one measure, with its average now and in the period before (040/FR-025). */
export type SparkView = {
  points: [at: number, average: number][];
  now: number | null;
  before: number | null
};
export type Mark = { at: number; kind: 'release' | 'return' | 'incident'; text: string };
export type UptimeView = {
  /** When the panel began to count. */
  since: number;
  up: boolean;
  /** Since when it is as it is now. */
  from: number;
  /** Over 1, 7, 30, and 90 days. Null while nothing was measured. */
  percent: Record<'1' | '7' | '30' | '90', number | null>;
  /** The oldest day first. Null for a day that nobody measured. */
  days: { at: number; percent: number | null }[];
  lastFailure: { from: number; to: number } | null;
};

const minute = 60_000;
const hour = 60 * minute;
const day = 24 * hour;
/** The days of the bars are the ones of the owner. Brazil has no summer time. */
const zone = -3 * hour;
const finest = 2 * day;
export const keptDays = 90;
const mostPoints = 360;
const sparkPoints = 40;
/** Without news for longer than this, nobody knows how the service was. */
const silence = 3 * minute;

const tables = `
PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;
CREATE TABLE IF NOT EXISTS minute (key TEXT, at INTEGER, average REAL, most REAL, PRIMARY KEY (key, at)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS hour (key TEXT, at INTEGER, average REAL, most REAL, PRIMARY KEY (key, at)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS period (service TEXT, since INTEGER, until INTEGER, up INTEGER, PRIMARY KEY (service, since)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS mark (at INTEGER, kind TEXT, text TEXT, PRIMARY KEY (at, kind)) WITHOUT ROWID;
`;

/**
 * Opens the file of the panel. A damaged one is kept aside, and a new one begins (040, section
 * 10).
 */
export function openKept(file: string, now: number): Database {
  // The panel uses more than the twenty statements that Bun keeps, so each reading prepared them
  // again. Their number is fixed by the code.
  Database.MAX_QUERY_CACHE_SIZE = 300;
  const open = () => {
    const found = new Database(file, { create: true, strict: true });
    const [check] = found.query<{ quick_check: string }, []>('PRAGMA quick_check').all();
    if (check?.quick_check !== 'ok') {
      throw new Error('damaged');
    }
    return found;
  };
  try {
    return open();
  } catch {
    ['', '-wal', '-shm']
      .filter((end) => existsSync(`${file}${end}`))
      .forEach((end) => renameSync(`${file}${end}`, `${file}.damaged-${now}${end}`));
    return open();
  }
}

type Period = { since: number; until: number; up: number };

/** 040/FR-002, FR-004: what the server measured, and how long each service answered. */
export default class History {
  readonly #file: Database;

  #minute = 0;

  #sums = new Map<string, { sum: number; count: number; most: number }>();

  #rolled = 0;

  constructor(file: Database) {
    this.#file = file;
    file.exec(tables);
  }

  /** Adds one reading. A minute is written once, when the next begins. */
  keep(at: number, measures: Readonly<Record<string, number | null | undefined>>): void {
    const now = Math.floor(at / minute) * minute;
    if (now !== this.#minute) {
      this.flush();
      this.#sums.clear();
      this.#minute = now;
    }
    Object.entries(measures).forEach(([key, value]) => {
      if (typeof value === 'number' && Number.isFinite(value)) {
        const { sum, count, most } = this.#sums.get(key) ?? { sum: 0, count: 0, most: value };
        this.#sums.set(key, { sum: sum + value, count: count + 1, most: Math.max(most, value) });
      }
    });
  }

  /** Writes the minute that goes on too. Its next reading writes it again, whole. */
  flush(): void {
    const write = this.#file.query('INSERT OR REPLACE INTO minute VALUES (?, ?, ?, ?)');
    this.#file.transaction(() => this.#sums.forEach(({ sum, count, most }, key) => {
      write.run(key, this.#minute, sum / count, most);
    }))();
    const now = Math.floor(this.#minute / hour) * hour;
    if (now > this.#rolled) {
      this.#rolled = now;
      this.#roll(now);
    }
  }

  #roll(now: number): void {
    this.#file.transaction(() => {
      this.#file
        .query(
          `INSERT OR REPLACE INTO hour
        SELECT key, at - at % ${hour}, avg(average), max(most) FROM minute
        WHERE at < ?1 AND at >= (SELECT coalesce(max(at), 0) FROM hour) GROUP BY 1, 2`,
        )
        .run(now);
      this.#file.query('DELETE FROM minute WHERE at < ?').run(now - finest);
      ['hour', 'mark'].forEach((name) => this.#file.query(`DELETE FROM ${name} WHERE at < ?`).run(now - keptDays * day));
      this.#file.query('DELETE FROM period WHERE until < ?').run(now - keptDays * day);
    })();
  }

  read(keys: readonly string[], from: number, to: number): HistoryView {
    const fine = to - from <= finest;
    const least = fine ? minute : hour;
    const stepMs = Math.max(least, Math.ceil((to - from) / mostPoints / least) * least);
    const ask = this.#file.query<
    { at: number; average: number; most: number },
    [string, number, number]
    >(
      `SELECT at - at % ${stepMs} AS at, avg(average) AS average, max(most) AS most
       FROM ${fine ? 'minute' : 'hour'} WHERE key = ? AND at >= ? AND at < ? GROUP BY 1 ORDER BY 1`,
    );
    return {
      from,
      to,
      stepMs,
      lines: Object.fromEntries(
        keys.map((key) => [
          key,
          ask.all(key, from, to).map(({ at, average, most }): Point => [at, average, most]),
        ]),
      ),
    };
  }

  /** Many small lines in one question. Each has forty points at most. */
  sparks(keys: readonly string[], from: number, to: number): Record<string, SparkView> {
    const length = to - from;
    const fine = length * 2 <= finest;
    const least = fine ? minute : hour;
    const stepMs = Math.max(least, Math.ceil(length / sparkPoints / least) * least);
    const name = fine ? 'minute' : 'hour';
    const points = this.#file.query<{ at: number; average: number }, [string, number, number]>(
      `SELECT at - at % ${stepMs} AS at, avg(average) AS average FROM ${name}
       WHERE key = ? AND at >= ? AND at < ? GROUP BY 1 ORDER BY 1`,
    );
    const mean = this.#file.query<{ average: number | null }, [string, number, number]>(
      `SELECT avg(average) AS average FROM ${name} WHERE key = ? AND at >= ? AND at < ?`,
    );
    return Object.fromEntries(keys.map((key) => [key, {
      points: points.all(key, from, to).map(({ at, average }): [number, number] => [at, average]),
      now: mean.get(key, from, to)?.average ?? null,
      before: mean.get(key, from - length, from)?.average ?? null,
    }]));
  }

  mark(at: number, kind: Mark['kind'], text: string): void {
    this.#file.query('INSERT OR IGNORE INTO mark VALUES (?, ?, ?)').run(at, kind, text);
  }

  marks(from: number, to: number): Mark[] {
    return this.#file
      .query<Mark, [number, number]>(
      'SELECT at, kind, text FROM mark WHERE at >= ? AND at <= ? ORDER BY at',
    )
      .all(from, to);
  }

  /** One look at a service. `bootedAt` tells a stop of the whole server from one of the panel. */
  state(service: string, up: boolean, at: number, bootedAt: number): void {
    const last = this.#file
      .query<Period, [string]>(
      'SELECT since, until, up FROM period WHERE service = ? ORDER BY since DESC LIMIT 1',
    )
      .get(service);
    const add = (since: number, until: number, value: boolean) => this.#file
      .query('INSERT OR REPLACE INTO period VALUES (?, ?, ?, ?)')
      .run(service, since, until, Number(value));
    if (last === null || at - last.until > silence) {
      if (last !== null && bootedAt > last.until && bootedAt < at) {
        add(last.until + 1, at, false);
      }
      add(at, at, up);
      return;
    }
    if (at <= last.until) {
      return;
    }
    if (Boolean(last.up) === up) {
      this.#file
        .query('UPDATE period SET until = ? WHERE service = ? AND since = ?')
        .run(at, service, last.since);
    } else {
      add(last.until + 1, at, up);
    }
  }

  uptime(service: string, now: number): UptimeView | null {
    const periods = this.#file
      .query<Period, [string]>(
      'SELECT since, until, up FROM period WHERE service = ? ORDER BY since',
    )
      .all(service);
    const last = periods.at(-1);
    if (!last) {
      return null;
    }
    const share = (from: number, to: number): number | null => {
      let up = 0;
      let known = 0;
      periods.forEach((period) => {
        const length = Math.min(period.until, to) - Math.max(period.since, from);
        if (length > 0) {
          known += length;
          up += period.up ? length : 0;
        }
      });
      return known === 0 ? null : (up / known) * 100;
    };
    const today = Math.floor((now + zone) / day) * day - zone;
    const failure = periods.filter(({ up }) => !up).at(-1);
    // Two periods of the same state touch when the panel was silent between them.
    const change = periods.findLastIndex(({ up }) => up !== last.up);
    return {
      since: periods[0]!.since,
      up: Boolean(last.up),
      from: periods[change + 1]!.since,
      percent: {
        1: share(now - day, now),
        7: share(now - 7 * day, now),
        30: share(now - 30 * day, now),
        90: share(now - 90 * day, now),
      },
      days: Array.from({ length: keptDays }, (_, index) => {
        const at = today - (keptDays - 1 - index) * day;
        return { at, percent: share(at, at + day) };
      }),
      lastFailure: failure ? { from: failure.since, to: failure.until } : null,
    };
  }
}

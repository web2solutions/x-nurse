import type { Database } from 'bun:sqlite';
import type { Cause, OriginKind } from './origins.ts';

const hour = 60 * 60_000;
const day = 24 * hour;
/** An hour of the last day still receives countries and kinds. An older one does not change. */
const newMs = 10 * 60_000;
const restMs = 250;
const mostPaths = 200;
const mostSlow = 100;
const mostSpread = 300;
const mostEdges = 24;
/** What failed in a part, without what robots look for and the refused entries. */
const faultsOf = `SELECT host, path, cause, count(*) AS count FROM request INDEXED BY request_errors
  WHERE cause <> 'fine' AND cause NOT IN ('probe', 'entry', 'refused') AND at >= ? AND at < ? AND id <= ?
  GROUP BY 1, 2, 3`;

type Group = {
  kind: OriginKind | null; country: string; host: string; cause: Cause; count: number;
};
export type Fault = { host: string; path: string; cause: Cause; count: number };
export type HourPart = {
  from: number;
  to: number;
  /** The last request that was known when this part was read. */
  last: number;
  groups: readonly Group[];
  networks: readonly { kind: OriginKind; network: string }[];
  /** The paths that failed most in this part, and whether it has others. */
  faults: readonly Fault[];
  moreFaults: boolean;
  /** The ones that got an answer: a connection that stays open is none. */
  answered: number;
  slow: readonly { id: number; ms: number }[];
  /** Some of the answered ones, one after the same number of others. */
  spread: readonly number[];
};

/**
 * 040/FR-032: the numbers of a long period, hour by hour. A month has millions of requests, and one
 * reading of all of them would stop the agent, and every live screen with it. The agent does its
 * other work between two hours, and an hour that ended is read once.
 */
export default class RequestHours {
  readonly #file: Database;

  readonly #clock: () => number;

  readonly #hours = new Map<number, { part: HourPart; until: number }>();

  readonly #edges = new Map<string, { part: HourPart; until: number }>();

  #counts = 0;

  constructor(file: Database, clock: () => number = Date.now) {
    this.#file = file;
    this.#clock = clock;
  }

  /** Every part of a period, the oldest first. */
  async read(from: number, to: number): Promise<HourPart[]> {
    const end = Math.min(to, this.#clock() + hour);
    const [first] = this.#file.query<{ at: number }, [number, number]>(
      'SELECT at FROM request WHERE at >= ? AND at < ? ORDER BY at LIMIT 1',
    ).all(from, end);
    if (!first) return [];
    const parts: HourPart[] = [];
    // Nothing is before the first request, so an empty year costs nothing.
    let at = Math.max(from, Math.floor(first.at / hour) * hour);
    while (at < end) {
      const next = Math.min(end, Math.floor(at / hour) * hour + hour);
      const { part, isNew } = this.#part(at, next);
      parts.push(part);
      // eslint-disable-next-line no-await-in-loop
      if (isNew) await Bun.sleep(0);
      at = next;
    }
    return parts;
  }

  /** The hours of a length, the last one first, with a rest after each that had to be read. */
  async warm(length: number): Promise<void> {
    const last = Math.floor(this.#clock() / hour) * hour;
    for (let at = last - hour; at > last - length; at -= hour) {
      // eslint-disable-next-line no-await-in-loop
      if (this.#part(at, at + hour).isNew) await Bun.sleep(restMs);
    }
  }

  /** Former records came in, so each hour is read again. */
  forget(): void {
    this.#hours.clear();
    this.#edges.clear();
  }

  /**
   * What failed most over all the parts, with exact counts. When a part has more than it keeps, the
   * parts are counted again in a table of the disk: a robot can ask for a million paths, and the
   * memory of the agent is small. The other work goes on between two parts. A request that came
   * after a part was read stays out, as it does in the totals of that part.
   */
  async worst(parts: readonly HourPart[], most: number): Promise<Fault[]> {
    if (!parts.some(({ moreFaults }) => moreFaults)) {
      const found = new Map<string, Fault>();
      parts.forEach((part) => part.faults.forEach((fault) => {
        const name = `${fault.host} ${fault.path} ${fault.cause}`;
        found.set(name, { ...fault, count: (found.get(name)?.count ?? 0) + fault.count });
      }));
      return [...found.values()].sort((one, other) => other.count - one.count).slice(0, most);
    }
    this.#file.exec(`CREATE TEMP TABLE IF NOT EXISTS fault_count (
      run INTEGER, host TEXT, path TEXT, cause TEXT, count INTEGER NOT NULL,
      PRIMARY KEY (run, host, path, cause)) WITHOUT ROWID`);
    this.#counts += 1;
    const run = this.#counts;
    const add = this.#file.query<never, [number, number, number, number]>(
      `INSERT INTO fault_count SELECT ?, * FROM (${faultsOf}) WHERE true
       ON CONFLICT DO UPDATE SET count = count + excluded.count`,
    );
    try {
      await parts.reduce(async (former, { from, to, last }) => {
        await former;
        add.run(run, from, to, last);
        await Bun.sleep(0);
      }, Promise.resolve());
      return this.#file.query<Fault, [number, number]>(
        'SELECT host, path, cause, count FROM fault_count WHERE run = ? ORDER BY count DESC, host, path LIMIT ?',
      ).all(run, most);
    } finally {
      this.#file.query('DELETE FROM fault_count WHERE run = ?').run(run);
    }
  }

  /** Answered requests of all the parts, where a busy hour has more of them. */
  sample(parts: readonly HourPart[], most: number): number[] {
    const total = parts.reduce((sum, { answered }) => sum + answered, 0);
    let passed = 0;
    let given = 0;
    return parts.flatMap((part) => {
      passed += part.answered;
      const share = Math.round((passed / Math.max(1, total)) * most) - given;
      given += share;
      const ids = share > part.spread.length ? this.#spread(part, share) : part.spread;
      return Array.from({ length: Math.min(share, ids.length) }, (_, index) => (
        ids[Math.floor((index * ids.length) / Math.min(share, ids.length))]!));
    });
  }

  #spread({ from, to, answered }: Pick<HourPart, 'from' | 'to' | 'answered'>, most: number): number[] {
    return this.#file.query<{ id: number }, [number, number, number]>(
      `SELECT id FROM (SELECT id, row_number() OVER (ORDER BY at, id) AS place FROM request
         WHERE at >= ? AND at < ? AND status <> 101) WHERE (place - 1) % ? = 0`,
    ).all(from, to, Math.max(1, Math.floor(answered / most))).map(({ id }) => id);
  }

  #part(from: number, to: number): { part: HourPart; isNew: boolean } {
    const now = this.#clock();
    const isWhole = to - from === hour && to <= now;
    const name = `${from}-${to}`;
    const kept = isWhole ? this.#hours.get(from) : undefined;
    if (kept && now < kept.until) return { part: kept.part, isNew: false };
    // The parts of one screen ask for the same period together.
    const edge = isWhole ? undefined : this.#edges.get(name);
    if (edge && to <= now && now < edge.until) return { part: edge.part, isNew: false };
    const part = this.#take(from, to);
    if (isWhole) {
      const until = now - to < day ? now + newMs : Number.POSITIVE_INFINITY;
      this.#hours.set(from, { part, until });
      this.#hours.forEach((_, start) => {
        if (start < now - 181 * day) this.#hours.delete(start);
      });
    } else {
      if (this.#edges.size >= mostEdges) this.#edges.clear();
      this.#edges.set(name, { part, until: now + newMs });
    }
    return { part, isNew: true };
  }

  #take(from: number, to: number): HourPart {
    const answered = this.#file.query<{ count: number }, [number, number]>(
      'SELECT count(*) AS count FROM request WHERE at >= ? AND at < ? AND status <> 101',
    ).get(from, to)?.count ?? 0;
    const last = this.#file.query<{ id: number | null }, []>('SELECT max(id) AS id FROM request').get()?.id ?? 0;
    const faults = this.#file.query<Fault, [number, number, number]>(
      `${faultsOf} ORDER BY 4 DESC LIMIT ${mostPaths + 1}`,
    ).all(from, to, last);
    return {
      from,
      to,
      last,
      groups: this.#file.query<Group, [number, number]>(
        `SELECT kind, coalesce(country, '') AS country, host, cause, count(*) AS count
         FROM request WHERE at >= ? AND at < ? GROUP BY 1, 2, 3, 4`,
      ).all(from, to),
      networks: this.#file.query<HourPart['networks'][number], [number, number]>(
        'SELECT DISTINCT kind, network FROM request WHERE at >= ? AND at < ? AND kind IS NOT NULL',
      ).all(from, to),
      faults: faults.slice(0, mostPaths),
      moreFaults: faults.length > mostPaths,
      answered,
      spread: this.#spread({ from, to, answered }, mostSpread),
      slow: this.#file.query<{ id: number; ms: number }, [number, number]>(
        `SELECT id, ms FROM request WHERE at >= ? AND at < ? AND status <> 101 ORDER BY ms DESC LIMIT ${mostSlow}`,
      ).all(from, to),
    };
  }
}

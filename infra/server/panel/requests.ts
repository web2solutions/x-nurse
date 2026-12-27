import type { Database } from 'bun:sqlite';
import type { Closed } from './guard.ts';
import {
  causeOf,
  engines,
  isRobot,
  limit,
  networkOf,
  Signs,
  type Asked,
  type Cause,
  type OriginKind,
} from './origins.ts';

export type RequestRow = Asked & {
  id: number;
  network: string;
  cause: Cause;
  kind: OriginKind;
  country: string | null;
};
export type OriginRow = {
  network: string;
  country: string | null;
  kind: OriginKind;
  verified: boolean;
  agent: string;
  firstAt: number;
  lastAt: number;
  requests: number;
  errors: number;
  score: number;
  reasons: string[];
  times: number;
  until: number | null;
  owner: boolean;
};
export type RequestAsk = {
  host: string | null;
  /** One cause, or `errors` for every one that is not fine. */
  cause: Cause | 'errors' | null;
  /** The kind of the origin. */
  origin: OriginKind | null;
  network: string | null;
  text: string;
  from: number;
  before: number | null;
};
export type RequestsView = {
  rows: RequestRow[];
  more: boolean;
  causes: { cause: Cause; count: number }[];
  total: number;
};
export type OriginsView = {
  /** Origins and requests of each kind in the last 24 hours. */
  kinds: { kind: OriginKind; origins: number; requests: number }[];
  causes: { cause: Cause; count: number }[];
  countries: { country: string; requests: number }[];
  attacks: OriginRow[];
  closed: (Closed & { country: string | null })[];
  /** False while the rules cannot reach the firewall. */
  guarded: boolean;
};

type Values = (string | number)[];

const day = 24 * 60 * 60_000;
const keptRequests = 30 * day;
const keptOrigins = 90 * day;
const mostRequests = 1_000_000;
const pageRows = 100;
const silentMs = 10 * 60_000;

const tables = `
CREATE TABLE IF NOT EXISTS request (id INTEGER PRIMARY KEY, at INTEGER, network TEXT, address TEXT, host TEXT,
  method TEXT, path TEXT, status INTEGER, bytes INTEGER, ms INTEGER, serviceMs INTEGER, agent TEXT,
  source TEXT, odd INTEGER, code TEXT, cause TEXT);
CREATE INDEX IF NOT EXISTS request_at ON request (at);
CREATE INDEX IF NOT EXISTS request_network ON request (network, at);
CREATE INDEX IF NOT EXISTS request_code ON request (code) WHERE code <> '';
CREATE INDEX IF NOT EXISTS request_errors ON request (at) WHERE cause <> 'fine';
CREATE TABLE IF NOT EXISTS origin (network TEXT PRIMARY KEY, address TEXT, country TEXT, kind TEXT,
  verified INTEGER, agent TEXT, firstAt INTEGER, lastAt INTEGER, requests INTEGER, errors INTEGER,
  score INTEGER, reasons TEXT, times INTEGER, until INTEGER, ownerAt INTEGER) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS origin_last ON origin (lastAt);
CREATE TABLE IF NOT EXISTS place (name TEXT PRIMARY KEY, inode INTEGER, offset INTEGER) WITHOUT ROWID;
`;

type Stored = Omit<OriginRow, 'verified' | 'reasons' | 'owner'> & {
  address: string;
  verified: number | null;
  reasons: string;
  ownerAt: number | null;
};
export type RequestPorts = {
  hosts: readonly string[];
  /** Two letters, or null when the country is not known. */
  country: (address: string) => Promise<string | null>;
  /** The names that an address leads back to, which lead to the address again. */
  names: (address: string) => Promise<string[]>;
  close: (network: string, seconds: number) => Promise<boolean>;
  closedHours: readonly number[];
  /** The addresses of the server itself. */
  own: readonly string[];
};

const isLocal = (address: string) => /^(127\.|::1$)/u.test(address);

/** 040/FR-009 to FR-011: each request with its origin, and what the panel thinks of that origin. */
export default class Requests {
  readonly #file: Database;

  readonly #ports: RequestPorts;

  readonly #signs = new Map<string, { at: number; signs: Signs }>();

  constructor(file: Database, ports: RequestPorts) {
    this.#file = file;
    this.#ports = ports;
    file.exec(tables);
  }

  place(name: string): { inode: number; offset: number } | null {
    return this.#file
      .query<{ inode: number; offset: number }, [string]>(
      'SELECT inode, offset FROM place WHERE name = ?',
    )
      .get(name);
  }

  keepPlace(name: string, offset: number): void {
    this.#file.query('INSERT OR REPLACE INTO place VALUES (?, 0, ?)').run(name, offset);
  }

  /** The requests, and how far the log was read, are written together: none is counted twice. */
  async take(
    asked: readonly Asked[],
    place: { name: string; inode: number; offset: number },
  ): Promise<void> {
    const insert = this.#file.query(`INSERT INTO request
      (at, network, address, host, method, path, status, bytes, ms, serviceMs, agent, source, odd, code, cause)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    const visit = this.#file.query(`INSERT INTO origin
      (network, address, kind, agent, firstAt, lastAt, requests, errors, score, reasons, times)
      VALUES (?1, ?2, ?3, ?4, ?5, ?5, 1, ?6, 0, '[]', 0)
      ON CONFLICT (network) DO UPDATE SET lastAt = max(lastAt, ?5), requests = requests + 1,
        errors = errors + ?6, agent = ?4, address = ?2,
        kind = CASE WHEN kind = 'attack' THEN kind ELSE ?3 END`);
    const touched = new Set<string>();
    this.#file.transaction(() => {
      asked.forEach((each) => {
        const network = networkOf(each.address);
        const cause = causeOf(each, this.#ports.hosts);
        insert.run(
          each.at,
          network,
          each.address,
          each.host,
          each.method,
          each.path,
          each.status,
          each.bytes,
          each.ms,
          each.serviceMs,
          each.agent,
          each.from,
          Number(each.odd),
          each.code,
          cause,
        );
        const own = isLocal(each.address) || this.#ports.own.includes(each.address);
        const kind = (own && 'own') || (isRobot(each.agent) && 'robot') || 'person';
        visit.run(network, each.address, kind, each.agent, each.at, Number(cause !== 'fine'));
        const { signs } = this.#signs.get(network) ?? { signs: new Signs() };
        signs.add(each, cause);
        this.#signs.set(network, { at: each.at, signs });
        touched.add(network);
      });
      this.#file
        .query('INSERT OR REPLACE INTO place VALUES (?, ?, ?)')
        .run(place.name, place.inode, place.offset);
    })();
    await [...touched].reduce(async (former, network) => {
      await former;
      await this.#judge(network);
    }, Promise.resolve());
  }

  async #judge(network: string): Promise<void> {
    const found = this.#signs.get(network);
    const origin = this.#origin(network);
    if (!found || !origin) {
      return;
    }
    // The clock of the log, so that a log that was read late is judged as it happened.
    const { score, reasons } = found.signs.judge(found.at);
    if (score === 0 && origin.score === 0) {
      return;
    }
    const attack = score >= limit && !(await this.#isSafe(origin));
    this.#file
      .query('UPDATE origin SET score = ?, reasons = ?, kind = ? WHERE network = ?')
      .run(
        score,
        JSON.stringify(reasons.length > 0 ? reasons : JSON.parse(origin.reasons)),
        attack ? 'attack' : origin.kind,
        network,
      );
    const old = Date.now() - found.at > silentMs;
    if (attack && !old && (origin.until ?? 0) < Date.now()) {
      await this.shut(network);
      this.#signs.delete(network);
    }
  }

  /** Who no rule closes: the server, the owner, and a search robot whose name was verified. */
  async #isSafe(origin: Stored): Promise<boolean> {
    if (origin.kind === 'own' || Requests.#isOwner(origin)) {
      return true;
    }
    if (origin.verified !== null) {
      return origin.verified === 1;
    }
    const engine = engines.find(([pattern]) => pattern.test(origin.agent));
    if (!engine) {
      return false;
    }
    const names = await this.#ports.names(origin.address);
    const verified = names.some((name) => engine[1].some((end) => name.endsWith(`.${end}`)));
    this.#file
      .query('UPDATE origin SET verified = ? WHERE network = ?')
      .run(Number(verified), origin.network);
    return verified;
  }

  static #isOwner = ({ ownerAt }: Pick<Stored, 'ownerAt'>): boolean => (
    ownerAt !== null && Date.now() - ownerAt < 30 * day);

  #origin(network: string): Stored | null {
    return this.#file
      .query<Stored, [string]>('SELECT * FROM origin WHERE network = ?')
      .get(network);
  }

  /** Closes an origin, for longer each time. By hand the owner says for how long. */
  async shut(network: string, hours?: number): Promise<'closed' | 'safe' | 'failed'> {
    const origin = this.#origin(network);
    const own = this.#ports.own.map(networkOf).includes(network) || isLocal(network);
    if (own || (origin && (origin.kind === 'own' || Requests.#isOwner(origin)))) {
      return 'safe';
    }
    const times = origin?.times ?? 0;
    const { closedHours } = this.#ports;
    const long = hours ?? closedHours[Math.min(times, closedHours.length - 1)]!;
    if (!(await this.#ports.close(network, long * 3600))) {
      return 'failed';
    }
    const now = Date.now();
    this.#file
      .query(
        `INSERT INTO origin
      (network, address, kind, agent, firstAt, lastAt, requests, errors, score, reasons, times, until)
      VALUES (?1, ?1, 'attack', '', ?2, ?2, 0, 0, 0, '["fechado por você"]', 1, ?3)
      ON CONFLICT (network) DO UPDATE SET times = times + 1, until = ?3`,
      )
      .run(network, now, now + long * 3_600_000);
    return 'closed';
  }

  /** The owner opens it: it is not an attack, and what it did is forgotten. */
  reopen(network: string): void {
    this.#signs.delete(network);
    this.#file
      .query(
        "UPDATE origin SET until = NULL, times = 0, score = 0, reasons = '[]', kind = 'person' WHERE network = ?",
      )
      .run(network);
  }

  /** The addresses with an open session of the panel. */
  own(addresses: readonly string[]): void {
    addresses.map(networkOf).forEach((network) => this.#file
      .query(
        `INSERT INTO origin
      (network, address, kind, agent, firstAt, lastAt, requests, errors, score, reasons, times, ownerAt)
      VALUES (?1, ?1, 'person', '', ?2, ?2, 0, 0, 0, '[]', 0, ?2)
      ON CONFLICT (network) DO UPDATE SET ownerAt = ?2`,
      )
      .run(network, Date.now()));
  }

  closed(now: number): Closed[] {
    return this.#file
      .query<{ network: string; until: number }, [number]>(
      'SELECT network, until FROM origin WHERE until > ? ORDER BY until DESC LIMIT 5000',
    )
      .all(now)
      .map((each) => ({ ...each, by: 'painel' }));
  }

  /** Finds the countries that are missing, a few at a time, and forgets what is old. */
  async settle(now: number): Promise<void> {
    const without = this.#file
      .query<{ network: string; address: string }, []>(
      'SELECT network, address FROM origin WHERE country IS NULL ORDER BY lastAt DESC LIMIT 10',
    )
      .all();
    await Promise.all(
      without.map(async ({ network, address }) => {
        const country = await this.#ports.country(address.replace(/::\/64$/u, '::1'));
        this.#file
          .query('UPDATE origin SET country = ? WHERE network = ?')
          .run(country ?? '', network);
      }),
    );
    this.#signs.forEach(({ at }, network) => {
      if (now - at > silentMs) {
        this.#signs.delete(network);
      }
    });
  }

  prune(now: number): void {
    this.#file
      .query('DELETE FROM request WHERE at < ? OR id < (SELECT max(id) FROM request) - ?')
      .run(now - keptRequests, mostRequests);
    this.#file
      .query(
        'DELETE FROM origin WHERE lastAt < ? AND coalesce(until, 0) < ? AND coalesce(ownerAt, 0) < ?',
      )
      .run(now - keptOrigins, now, now - 30 * day);
  }

  find({
    host, cause, origin, network, text, from, before,
  }: RequestAsk): RequestsView {
    const rules: string[] = ['r.at >= ?'];
    const values: (string | number)[] = [from];
    const add = (rule: string, ...more: (string | number)[]) => {
      rules.push(rule);
      values.push(...more);
    };
    if (host !== null) {
      add('r.host = ?', host);
    }
    if (origin !== null) {
      add('o.kind = ?', origin);
    }
    if (network !== null) {
      add('r.network = ?', network);
    }
    if (text.trim() !== '') {
      const like = `%${text.trim().replace(/[\\%_]/gu, '\\$&')}%`;
      add(
        "(r.path LIKE ? ESCAPE '\\' OR r.address LIKE ? ESCAPE '\\' OR r.agent LIKE ? ESCAPE '\\' OR r.code = ?)",
        like,
        like,
        like,
        text.trim(),
      );
    }
    const source = 'FROM request r JOIN origin o ON o.network = r.network WHERE';
    const causes = this.#file
      .query<{ cause: Cause; count: number }, Values>(
      `SELECT r.cause, count(*) AS count ${source} ${rules.join(' AND ')} GROUP BY 1 ORDER BY 2 DESC`,
    )
      .all(...values);
    if (cause !== null) {
      if (cause === 'errors') {
        add("r.cause <> 'fine'");
      } else {
        add('r.cause = ?', cause);
      }
    }
    if (before !== null) {
      add('r.id < ?', before);
    }
    const rows = this.#file
      .query<
    Omit<RequestRow, 'odd' | 'from'> & { odd: number; source: string }, Values
    >(
      `SELECT r.*, o.kind, o.country ${source} ${rules.join(' AND ')} ORDER BY r.id DESC LIMIT ${pageRows + 1}`,
    )
      .all(...values);
    return {
      rows: rows
        .slice(0, pageRows)
        .map(({ source: came, odd, ...row }) => ({ ...row, from: came, odd: odd === 1 })),
      more: rows.length > pageRows,
      causes,
      total: causes
        .filter(
          (each) => cause === null || each.cause === cause || (cause === 'errors' && each.cause !== 'fine'),
        )
        .reduce((sum, { count }) => sum + count, 0),
    };
  }

  origin(network: string): OriginRow | null {
    const found = this.#origin(network);
    return found && Requests.#row(found);
  }

  static #row = ({
    address, verified, reasons, ownerAt, ...rest
  }: Stored): OriginRow => ({
    ...rest,
    country: rest.country || null,
    verified: verified === 1,
    reasons: JSON.parse(reasons) as string[],
    owner: Requests.#isOwner({ ownerAt }),
  });

  view(now: number, banned: readonly Closed[], guarded: boolean): OriginsView {
    const since = now - day;
    const closed = [...this.closed(now), ...banned];
    return {
      kinds: this.#file
        .query<OriginsView['kinds'][number], [number]>(
        `SELECT o.kind, count(DISTINCT r.network) AS origins, count(*) AS requests
         FROM request r JOIN origin o ON o.network = r.network WHERE r.at >= ? GROUP BY 1`,
      )
        .all(since),
      causes: this.#file
        .query<OriginsView['causes'][number], [number]>(
        'SELECT cause, count(*) AS count FROM request WHERE at >= ? GROUP BY 1 ORDER BY 2 DESC',
      )
        .all(since),
      countries: this.#file
        .query<OriginsView['countries'][number], [number]>(
        `SELECT coalesce(o.country, '') AS country, count(*) AS requests
         FROM request r JOIN origin o ON o.network = r.network WHERE r.at >= ? GROUP BY 1 ORDER BY 2 DESC LIMIT 12`,
      )
        .all(since),
      attacks: this.#file
        .query<Stored, []>(
        "SELECT * FROM origin WHERE kind = 'attack' ORDER BY lastAt DESC LIMIT 50",
      )
        .all()
        .map(Requests.#row),
      closed: closed.map((each) => ({
        ...each,
        country: this.#origin(networkOf(each.network.replace(/\/64$/u, '')))?.country || null,
      })),
      guarded,
    };
  }

  /** What the product itself did wrong: its links to nowhere, and its failures (040/FR-012). */
  faults(
    cause: 'broken-link' | 'failed' | 'late',
    since: number,
  ): {
      host: string;
      path: string;
      count: number;
      lastAt: number;
      from: string;
    }[] {
    return this.#file
      .query<
    {
      host: string;
      path: string;
      count: number;
      lastAt: number;
      from: string;
    },
    [string, number]
    >(
      `SELECT host, path, count(*) AS count, max(at) AS lastAt, max(source) AS "from" FROM request
       WHERE cause = ? AND at >= ? GROUP BY 1, 2 HAVING count(*) >= 3 ORDER BY 3 DESC LIMIT 20`,
    )
      .all(cause, since);
  }
}

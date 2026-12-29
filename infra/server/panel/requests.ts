import type { Database } from 'bun:sqlite';
import type { Closed } from './guard.ts';
import RequestArchive from './request-archive.ts';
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
  kind: OriginKind | null;
  country: string | null;
};
export type OriginRow = {
  network: string;
  country: string | null;
  kind: OriginKind | null;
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
  retained: { count: number; from: number | null; to: number | null };
  events: OriginEvent[];
  moreEvents: boolean;
};
export type OriginEvent = {
  id: number; at: number; network: string;
  action: 'classified' | 'closed' | 'reopened' | 'failed';
  kind: OriginKind | null; reasons: string[]; until: number | null; by: string;
};
export type OriginEventsView = { rows: OriginEvent[]; more: boolean; next: number | null };
export type OriginListView = {
  rows: OriginRow[]; more: boolean; total: number; next: string | null;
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
  to?: number;
  path?: string | null;
  country?: string | null;
  snapshot?: string | null;
};
export type RequestsView = {
  rows: RequestRow[];
  more: boolean;
  causes: { cause: Cause; count: number }[];
  total: number;
  snapshot: string;
  coverage: { from: number | null; to: number | null; retained: number };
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
  attacksTotal: number;
  closedTotal: number;
  unknownRequests: number;
};

const day = 24 * 60 * 60_000;
const keptRequests = 180 * day;
const keptOrigins = 90 * day;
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

type Stored = Omit<OriginRow, 'verified' | 'reasons' | 'owner' | 'retained' | 'events' | 'moreEvents' | 'kind'> & {
  kind: OriginKind;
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

  readonly #archive: RequestArchive;

  readonly #signs = new Map<string, { at: number; signs: Signs }>();

  constructor(file: Database, ports: RequestPorts) {
    this.#file = file;
    this.#ports = ports;
    file.exec(tables);
    this.#archive = new RequestArchive(file);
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
    historical = false,
  ): Promise<void> {
    const { touched } = this.#store(asked, place, historical);
    await [...touched].reduce(async (former, [network, ids]) => {
      await former;
      await this.#judge(network);
      const origin = this.#origin(network);
      if (origin) this.#archive.classify(ids, origin.kind);
    }, Promise.resolve());
  }

  #store(
    asked: readonly Asked[],
    place: { name: string; inode: number; offset: number },
    historical: boolean,
  ): { touched: Map<string, number[]>; inserted: number } {
    const insert = this.#file.query(`INSERT OR IGNORE INTO request
      (id, at, network, address, host, method, path, status, bytes, ms, serviceMs, agent, source, odd, code, cause, requestId, kind, country, pathSource)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    const visit = this.#file.query(`INSERT INTO origin
      (network, address, kind, agent, firstAt, lastAt, requests, errors, score, reasons, times)
      VALUES (?1, ?2, ?3, ?4, ?5, ?5, 1, ?6, 0, '[]', 0)
      ON CONFLICT (network) DO UPDATE SET firstAt = min(firstAt, ?5), lastAt = max(lastAt, ?5), requests = requests + 1,
        errors = errors + ?6,
        agent = CASE WHEN ?7 = 0 AND ?5 >= lastAt THEN ?4 ELSE agent END,
        address = CASE WHEN ?7 = 0 THEN ?2 ELSE address END,
        kind = CASE WHEN ?7 = 1 OR kind = 'attack' THEN kind ELSE ?3 END`);
    const touched = new Map<string, number[]>();
    let inserted = 0;
    this.#file.transaction(() => {
      asked.forEach((each) => {
        const network = networkOf(each.address);
        const cause = causeOf(each, this.#ports.hosts);
        const own = isLocal(each.address) || this.#ports.own.includes(each.address);
        const kind = (own && 'own') || (isRobot(each.agent) && 'robot') || 'person';
        const id = this.#archive.allocate();
        const result = insert.run(
          id,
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
          each.requestId ?? null,
          null,
          this.#origin(network)?.country || null,
          each.pathSource ?? 'original',
        );
        if (result.changes === 0) return;
        inserted += 1;
        visit.run(network, each.address, kind, each.agent, each.at, Number(cause !== 'fine'), Number(historical));
        if (historical) return;
        const { signs } = this.#signs.get(network) ?? { signs: new Signs() };
        signs.add(each, cause);
        this.#signs.set(network, { at: each.at, signs });
        touched.set(network, [...(touched.get(network) ?? []), id]);
      });
      this.#file
        .query('INSERT OR REPLACE INTO place VALUES (?, ?, ?)')
        .run(place.name, place.inode, place.offset);
    })();
    return { touched, inserted };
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
    const keptReasons: string[] = reasons.length > 0
      ? reasons : JSON.parse(origin.reasons) as string[];
    const kind = attack ? 'attack' : origin.kind;
    this.#file
      .query('UPDATE origin SET score = ?, reasons = ?, kind = ? WHERE network = ?')
      .run(
        score,
        JSON.stringify(keptReasons),
        kind,
        network,
      );
    if (origin.score !== score || origin.kind !== kind
      || origin.reasons !== JSON.stringify(keptReasons)) {
      this.#archive.record({
        network,
        at: found.at,
        action: 'classified',
        kind,
        reasons: keptReasons,
        until: origin.until,
        by: 'painel',
      });
    }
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
      this.#archive.record({
        network,
        at: Date.now(),
        action: 'failed',
        kind: origin?.kind ?? null,
        reasons: ['O firewall não confirmou o bloqueio.'],
        until: origin?.until ?? null,
        by: 'painel',
      });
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
    this.#archive.record({
      network,
      at: now,
      action: 'closed',
      kind: origin?.kind ?? null,
      reasons: origin ? JSON.parse(origin.reasons) as string[] : ['fechado por você'],
      until: now + long * 3_600_000,
      by: 'painel',
    });
    return 'closed';
  }

  /** Reopening changes enforcement state; its evidence remains in the dated event archive. */
  reopen(network: string): void {
    this.#signs.delete(network);
    this.#file
      .query(
        "UPDATE origin SET until = NULL, times = 0, score = 0, reasons = '[]', kind = 'person' WHERE network = ?",
      )
      .run(network);
    this.#archive.record({
      network,
      at: Date.now(),
      action: 'reopened',
      kind: 'person',
      reasons: ['aberto por você'],
      until: null,
      by: 'painel',
    });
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
      .query<{ network: string; address: string }, [number]>(
      `SELECT o.network, o.address FROM origin o LEFT JOIN country_lookup c ON c.network = o.network
       WHERE (o.country IS NULL OR o.country = '') AND coalesce(c.retryAt, 0) <= ? ORDER BY o.lastAt DESC LIMIT 10`,
    )
      .all(now);
    await Promise.all(
      without.map(async ({ network, address }) => {
        const country = await this.#ports.country(address.replace(/::\/64$/u, '::1'));
        this.#file
          .query('UPDATE origin SET country = ? WHERE network = ?')
          .run(country ?? '', network);
        if (country) this.#archive.enrichCountry(network, country);
        this.#file.query(`INSERT INTO country_lookup (network, retryAt, attempts) VALUES (?, ?, 1)
          ON CONFLICT (network) DO UPDATE SET retryAt = excluded.retryAt, attempts = attempts + 1`)
          .run(network, now + day);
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
      .query('DELETE FROM request WHERE at < ?')
      .run(now - keptRequests);
    this.#file.query('DELETE FROM origin_event WHERE at < ?').run(now - keptRequests);
    this.#file.query('DELETE FROM country_lookup WHERE network NOT IN (SELECT network FROM origin)').run();
    this.#file
      .query(
        'DELETE FROM origin WHERE lastAt < ? AND coalesce(until, 0) < ? AND coalesce(ownerAt, 0) < ?',
      )
      .run(now - keptOrigins, now, now - 30 * day);
  }

  origin(network: string, banned: readonly Closed[] = []): OriginRow | null {
    const found = this.#origin(network);
    if (found) return this.#row(found);
    const blocked = banned.find((each) => each.network === network || networkOf(each.network.replace(/\/64$/u, '')) === network);
    if (!blocked) return null;
    const retained = this.#archive.retained(network);
    const events = this.events(network);
    return {
      network,
      country: null,
      kind: null,
      verified: false,
      agent: '',
      firstAt: retained.from ?? 0,
      lastAt: retained.to ?? 0,
      requests: retained.count,
      errors: 0,
      score: 0,
      reasons: [`Bloqueio de ${blocked.by}; sem classificação HTTP disponível.`],
      times: 0,
      until: blocked.until,
      owner: false,
      retained,
      events: events.rows,
      moreEvents: events.more,
    };
  }

  #row = ({
    address, verified, reasons, ownerAt, ...rest
  }: Stored): OriginRow => ({
    ...rest,
    country: rest.country || null,
    verified: verified === 1,
    reasons: JSON.parse(reasons) as string[],
    owner: Requests.#isOwner({ ownerAt }),
    retained: this.#archive.retained(rest.network),
    events: this.#archive.events(rest.network).rows,
    moreEvents: this.#archive.events(rest.network).more,
  });

  find(ask: RequestAsk): RequestsView { return this.#archive.find(ask); }

  request(id: number): RequestRow | null { return this.#archive.request(id); }

  events(network: string, before: number | null = null): OriginEventsView {
    return this.#archive.events(network, before);
  }

  listOrigins(mode: 'attacks' | 'closed', before: string | null, banned: readonly Closed[] = []): OriginListView {
    let after = '';
    if (before !== null) {
      if (!/^[\w-]{1,200}$/u.test(before)) throw new Error('A posição desta lista é inválida.');
      after = Buffer.from(before, 'base64url').toString('utf8');
      if (!/^[a-f\d.:/]{1,70}$/iu.test(after)) throw new Error('A posição desta lista é inválida.');
    }
    const networks = mode === 'attacks' ? this.#file.query<{ network: string }, []>(
      "SELECT network FROM origin WHERE kind = 'attack' ORDER BY network",
    ).all().map(({ network }) => network)
      : [...new Set([...this.closed(Date.now()), ...banned].map(({ network }) => network))].sort();
    const next = networks.filter((network) => network > after).slice(0, 101);
    const rows = next.slice(0, 100).flatMap((network) => this.origin(network, banned) ?? []);
    return {
      rows,
      more: next.length > 100,
      total: networks.length,
      next: rows.at(-1) ? Buffer.from(rows.at(-1)?.network ?? '').toString('base64url') : null,
    };
  }

  view(now: number, banned: readonly Closed[], guarded: boolean): OriginsView {
    const since = now - day;
    const closed = [...this.closed(now), ...banned];
    return {
      kinds: this.#file
        .query<OriginsView['kinds'][number], [number]>(
        `SELECT r.kind, count(DISTINCT r.network) AS origins, count(*) AS requests
         FROM request r WHERE r.at >= ? AND r.kind IS NOT NULL GROUP BY 1`,
      )
        .all(since),
      causes: this.#file
        .query<OriginsView['causes'][number], [number]>(
        'SELECT cause, count(*) AS count FROM request WHERE at >= ? GROUP BY 1 ORDER BY 2 DESC',
      )
        .all(since),
      countries: this.#file
        .query<OriginsView['countries'][number], [number]>(
        `SELECT coalesce(r.country, '') AS country, count(*) AS requests
         FROM request r WHERE r.at >= ? GROUP BY 1 ORDER BY 2 DESC`,
      )
        .all(since),
      attacks: this.#file
        .query<Stored, []>(
        "SELECT * FROM origin WHERE kind = 'attack' ORDER BY lastAt DESC LIMIT 50",
      )
        .all()
        .map(this.#row),
      closed: closed.map((each) => ({
        ...each,
        country: this.#origin(networkOf(each.network.replace(/\/64$/u, '')))?.country || null,
      })),
      guarded,
      attacksTotal: this.#file.query<{ count: number }, []>("SELECT count(*) AS count FROM origin WHERE kind = 'attack'").get()?.count ?? 0,
      closedTotal: new Set(closed.map(({ network }) => network)).size,
      unknownRequests: this.#file.query<{ count: number }, [number]>(
        'SELECT count(*) AS count FROM request WHERE at >= ? AND kind IS NULL',
      ).get(since)?.count ?? 0,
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

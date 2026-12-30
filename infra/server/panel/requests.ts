import type { Database } from 'bun:sqlite';
import { networkOf } from './guard-address.ts';
import { placeOf, readPlace } from './list-place.ts';
import type { PassingRequest } from './passing.ts';
import { isNetwork, type Closed } from './guard.ts';
import RequestArchive from './request-archive.ts';
import RequestHours from './request-hours.ts';
import RequestPrivacy from './request-privacy.ts';
import type { ReplayBatch, ReplayCheckpoint } from './request-replay.ts';
import PanelSchema from './schema.ts';
import { DelegationPath, safeText } from './safe-text.ts';
import Sparing from './sparing.ts';
import {
  causeOf,
  engines,
  isRobot,
  limit,
  Signs,
  type Asked,
  type Cause,
  type OriginKind, type CauseGroup,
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
  enforcement: Closed[];
  closeTarget: string | null;
  /** Only in a list of a period: when it was blocked the last time. */
  closedAt?: number;
  closedBy?: string;
};
export type OriginInvestigation = OriginRow & {
  enforcementStatus: { state: 'current' | 'unavailable'; at: number | null };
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
  /** One cause, `errors` for all that is not fine, or `ours` for what the product did wrong. */
  cause: Cause | CauseGroup | null;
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
  recovery?: RecoveryView;
};
export type RecoveryView = {
  files: number; finished: number; imported: number; duplicates: number;
  ambiguous: number; malformed: number; gaps: number;
};
export type FlowRow = {
  country: string;
  kind: OriginKind;
  host: string;
  cause: Cause;
  count: number
};
export type PointRow = Pick<RequestRow, 'id' | 'at' | 'ms' | 'host' | 'path' | 'status' | 'cause'>;
export type OriginsView = {
  /** Origins and requests of each kind in the last 24 hours. */
  kinds: { kind: OriginKind; origins: number; requests: number }[];
  causes: { cause: Cause; count: number }[];
  countries: { country: string; requests: number }[];
  attacks: OriginRow[];
  /** Who the rules suspect, and did not close. The highest score first. */
  suspects: OriginRow[];
  closed: (Closed & { country: string | null })[];
  /** False while the rules cannot reach the firewall. */
  guarded: boolean;
  attacksTotal: number;
  closedTotal: number;
  /** The ones that open again within an hour, and the first of them. */
  opening: { total: number; first: { network: string; until: number } | null };
  /** The addresses that failed most in 24 hours, without what robots look for. */
  worst: { host: string; path: string; cause: Cause; count: number }[];
  unknownRequests: number;
  recovery: RecoveryView;
};

type DayTotals = Pick<OriginsView, 'kinds' | 'causes' | 'countries' | 'unknownRequests'>;
/** Who came in one period, from where, and what failed most. */
export type TrafficView = DayTotals & Pick<OriginsView, 'worst'> & { attacked: string[] };

const day = 24 * 60 * 60_000;
const keptRequests = 180 * day;
const keptOrigins = 90 * day;
const silentMs = 10 * 60_000;
const mostPoints = 900;

/** How many requests of each value, over the groups of a count. */
function sumOf<Group extends { count: number }, Key>(
  groups: readonly Group[],
  of: (group: Group) => Key,
): Map<Key, number> {
  const found = new Map<Key, number>();
  groups.forEach((group) => { found.set(of(group), (found.get(of(group)) ?? 0) + group.count); });
  return found;
}
const ranked = <Group extends { count: number }, Key>(
  groups: readonly Group[],
  of: (group: Group) => Key,
): [Key, number][] => [...sumOf(groups, of)].sort(([, one], [, other]) => other - one);
type Bindings = (string | number)[];
type Values = (string | number | null)[];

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

type Stored = Omit<OriginRow, 'verified' | 'reasons' | 'owner' | 'retained' | 'events' | 'moreEvents' | 'kind' | 'enforcement' | 'closeTarget'> & {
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

  readonly #totals = new Sparing<DayTotals>();

  readonly #hours: RequestHours;

  constructor(file: Database, ports: RequestPorts) {
    this.#file = file;
    this.#ports = ports;
    file.exec(tables);
    RequestPrivacy.apply(file);
    this.#archive = new RequestArchive(file);
    this.#hours = new RequestHours(file);
    new PanelSchema(file).migrate('request-replay', 1, () => file.exec(`
      CREATE TABLE IF NOT EXISTS replay_checkpoint (id TEXT PRIMARY KEY, checkpoint TEXT NOT NULL) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS replay_gap (id TEXT PRIMARY KEY, name TEXT NOT NULL, reason TEXT NOT NULL) WITHOUT ROWID;
    `));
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

  checkpoint(fileId: string): ReplayCheckpoint | null {
    const found = this.#file.query<{ checkpoint: string }, [string]>(
      'SELECT checkpoint FROM replay_checkpoint WHERE id = ?',
    ).get(fileId);
    return found ? JSON.parse(found.checkpoint) as ReplayCheckpoint : null;
  }

  legacyExists(record: Asked): boolean {
    return this.#file.query<{ id: number }, Bindings>(
      `SELECT id FROM request WHERE at = ? AND address = ? AND host = ? AND method = ?
       AND path = ? AND status = ? AND bytes = ? AND agent = ? LIMIT 1`,
    ).get(
      record.at,
      record.address,
      record.host,
      record.method,
      DelegationPath.identity(record.path),
      record.status,
      record.bytes,
      record.agent,
    ) !== null;
  }

  commitHistorical(batch: ReplayBatch): ReplayCheckpoint {
    return this.#file.transaction(() => {
      const old = this.checkpoint(batch.file.id);
      if (old && batch.offset <= old.offset && (old.finished || !batch.finished)) return old;
      const { inserted } = this.#store(batch.records, {
        name: `archive:${batch.file.id}`, inode: batch.file.inode, offset: batch.offset,
      }, true);
      const former = old?.stats ?? {
        imported: 0, duplicates: 0, ambiguous: 0, malformed: 0, gaps: 0, expired: 0,
      };
      const stats = {
        imported: former.imported + inserted,
        duplicates: former.duplicates + batch.records.length - inserted,
        ambiguous: former.ambiguous + batch.delta.ambiguous,
        malformed: former.malformed + batch.delta.malformed,
        gaps: former.gaps + batch.delta.gaps,
        expired: former.expired + batch.delta.expired,
      };
      const from = [old?.from, batch.from].filter((at): at is number => at != null);
      const to = [old?.to, batch.to].filter((at): at is number => at != null);
      const checkpoint: ReplayCheckpoint = {
        fileId: batch.file.id,
        offset: batch.offset,
        stats,
        finished: batch.finished,
        complete: batch.finished && stats.ambiguous + stats.malformed + stats.gaps === 0,
        from: from.length ? Math.min(...from) : null,
        to: to.length ? Math.max(...to) : null,
      };
      this.#file.query(`INSERT INTO replay_checkpoint VALUES (?, ?)
        ON CONFLICT (id) DO UPDATE SET checkpoint = excluded.checkpoint`)
        .run(batch.file.id, JSON.stringify(checkpoint));
      return checkpoint;
    })();
  }

  reportGap({ fileId, name, reason }: { fileId: string; name: string; reason: string }): void {
    this.#file.query(`INSERT INTO replay_gap VALUES (?, ?, ?)
      ON CONFLICT (id) DO UPDATE SET reason = excluded.reason`)
      .run(fileId, safeText(name, 100), safeText(reason, 200));
  }

  recovery(): RecoveryView {
    const checkpoints = this.#file.query<{ checkpoint: string }, []>(
      'SELECT checkpoint FROM replay_checkpoint',
    ).all().map(({ checkpoint }) => JSON.parse(checkpoint) as ReplayCheckpoint);
    const fileGaps = new Set(checkpoints.filter(({ stats }) => stats.gaps > 0)
      .map(({ fileId }) => fileId));
    this.#file.query<{ id: string }, []>('SELECT id FROM replay_gap').all()
      .forEach(({ id }) => fileGaps.add(id));
    return checkpoints.reduce<RecoveryView>((view, checkpoint) => ({
      files: view.files + 1,
      finished: view.finished + Number(checkpoint.finished),
      imported: view.imported + checkpoint.stats.imported,
      duplicates: view.duplicates + checkpoint.stats.duplicates,
      ambiguous: view.ambiguous + checkpoint.stats.ambiguous,
      malformed: view.malformed + checkpoint.stats.malformed,
      gaps: fileGaps.size,
    }), {
      files: 0,
      finished: 0,
      imported: 0,
      duplicates: 0,
      ambiguous: 0,
      malformed: 0,
      gaps: fileGaps.size,
    });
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
    const observed: { network: string; each: Asked; cause: Cause }[] = [];
    let inserted = 0;
    this.#file.transaction(() => {
      asked.forEach((record) => {
        const cause = causeOf(record, this.#ports.hosts);
        const each = {
          ...record,
          path: DelegationPath.identity(record.path),
          agent: DelegationPath.redact(record.agent),
          from: DelegationPath.redact(record.from),
        };
        const network = networkOf(each.address);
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
        observed.push({ network, each, cause });
        const ids = touched.get(network) ?? [];
        ids.push(id);
        touched.set(network, ids);
      });
      this.#file
        .query('INSERT OR REPLACE INTO place VALUES (?, ?, ?)')
        .run(place.name, place.inode, place.offset);
    })();
    observed.forEach(({ network, each, cause }) => {
      const { signs } = this.#signs.get(network) ?? { signs: new Signs() };
      signs.add(each, cause);
      this.#signs.set(network, { at: each.at, signs });
    });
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
  async shut(network: string, hours?: number, reason = ''): Promise<'closed' | 'safe' | 'failed'> {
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
    const words = safeText(reason, 200).trim();
    const given = words === '' ? 'fechado por você' : words;
    this.#file
      .query(
        `INSERT INTO origin
      (network, address, kind, agent, firstAt, lastAt, requests, errors, score, reasons, times, until)
      VALUES (?1, ?1, 'attack', '', ?2, ?2, 0, 0, 0, ?4, 1, ?3)
      ON CONFLICT (network) DO UPDATE SET times = times + 1, until = ?3`,
      )
      .run(network, now, now + long * 3_600_000, JSON.stringify([given]));
    this.#archive.record({
      network,
      at: now,
      action: 'closed',
      kind: origin?.kind ?? null,
      reasons: [...(origin ? JSON.parse(origin.reasons) as string[] : []), ...(origin && words === '' ? [] : [given])],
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

  recordReopenFailure(network: string): void {
    const origin = this.#origin(network);
    this.#archive.record({
      network,
      at: Date.now(),
      action: 'failed',
      kind: origin?.kind ?? null,
      reasons: ['A abertura não foi confirmada nas regras atuais do firewall.'],
      until: origin?.until ?? null,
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
      'SELECT network, until FROM origin WHERE until > ? ORDER BY until DESC',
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
    new PanelSchema(this.#file).cleanup(now);
    this.#file
      .query('DELETE FROM request WHERE at < ?')
      .run(now - keptRequests);
    this.#file.query('DELETE FROM origin_event WHERE at < ?').run(now - keptRequests);
    this.#file
      .query(
        'DELETE FROM origin WHERE lastAt < ? AND coalesce(until, 0) < ? AND coalesce(ownerAt, 0) < ?',
      )
      .run(now - keptOrigins, now, now - 30 * day);
    this.#file.query('DELETE FROM country_lookup WHERE network NOT IN (SELECT network FROM origin)').run();
  }

  /** A rule can name an address in another way than the list does. */
  static #covers(rule: Closed, network: string, canonical: string): boolean {
    return rule.network === network
      || (rule.network.endsWith('/64')
        && networkOf(rule.network.replace(/\/64$/u, '')) === canonical)
      || (!rule.network.includes('/') && !network.includes('/')
        && rule.network.includes(':') && network.includes(':')
        && new URL(`http://[${rule.network}]`).hostname === new URL(`http://[${network}]`).hostname);
  }

  /** The addresses that open again within an hour, when the last of their rules ends. */
  static #opening(closed: readonly Closed[], now: number): OriginsView['opening'] {
    const canonicalOf = (network: string) => networkOf(network.replace(/\/64$/u, ''));
    const near = new Map<string, Closed[]>();
    closed.forEach((rule) => {
      const canonical = canonicalOf(rule.network);
      near.set(canonical, [...(near.get(canonical) ?? []), rule]);
    });
    const opening = [...new Set(closed.map(({ network }) => network))].flatMap((network) => {
      const canonical = canonicalOf(network);
      const until = Math.max(0, ...(near.get(canonical) ?? [])
        .filter((rule) => Requests.#covers(rule, network, canonical) || (rule.by === 'painel' && rule.network === canonical))
        .map((rule) => rule.until ?? 0));
      return until > now && until - now <= 60 * 60_000 ? [{ network, until }] : [];
    }).sort((one, other) => one.until - other.until);
    return { total: opening.length, first: opening[0] ?? null };
  }

  origin(network: string, banned: readonly Closed[] = []): OriginRow | null {
    const canonical = networkOf(network.replace(/\/64$/u, ''));
    let closeTarget: string | null = null;
    const supportedTarget = Boolean(isNetwork(network));
    if (supportedTarget) closeTarget = network;
    else if (network.endsWith('/64') && isNetwork(canonical)) closeTarget = canonical;
    const found = this.#origin(network) ?? this.#origin(canonical);
    const enforcement = banned.filter((each) => Requests.#covers(each, network, canonical));
    if (found?.until && found.until > Date.now()) {
      enforcement.push({ network: found.network, until: found.until, by: 'painel' });
    }
    const current = [...new Map(enforcement.map((each) => [`${each.by}:${each.network}`, each])).values()];
    if (found) {
      const events = this.events(network);
      return {
        ...this.#row(found),
        network,
        enforcement: current,
        closeTarget,
        events: events.rows,
        moreEvents: events.more,
      };
    }
    const retained = this.#archive.retained(canonical);
    const events = this.events(network);
    const [decided] = events.rows;
    // An address that never came can be blocked by hand, so its decision is evidence too.
    if (current.length === 0 && retained.count === 0 && !decided) return null;
    const expired = retained.count > 0
      ? ['Estado operacional expirado; os pedidos retidos continuam disponíveis.'] : decided?.reasons ?? [];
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
      reasons: current.length > 0
        ? ['Bloqueio externo; sem classificação HTTP atual disponível.']
        : expired,
      times: 0,
      until: current.find((each) => each.until !== null)?.until ?? null,
      owner: false,
      retained,
      events: events.rows,
      moreEvents: events.more,
      enforcement: current,
      closeTarget,
    };
  }

  #row = ({
    address, verified, reasons, ownerAt, ...rest
  }: Stored): OriginRow => ({
    ...rest,
    agent: DelegationPath.redact(rest.agent),
    country: rest.country || null,
    verified: verified === 1,
    reasons: JSON.parse(DelegationPath.redact(reasons)) as string[],
    owner: Requests.#isOwner({ ownerAt }),
    retained: this.#archive.retained(rest.network),
    events: this.#archive.events(rest.network).rows,
    moreEvents: this.#archive.events(rest.network).more,
    enforcement: rest.until !== null && rest.until > Date.now()
      ? [{ network: rest.network, until: rest.until, by: 'painel' }] : [],
    closeTarget: isNetwork(rest.network) ? rest.network : null,
  });

  find(ask: RequestAsk): RequestsView {
    return {
      ...this.#archive.find({
        ...ask,
        text: DelegationPath.identity(ask.text),
        ...(ask.path == null ? {} : { path: DelegationPath.identity(ask.path) }),
      }, ask),
      recovery: this.recovery(),
    };
  }

  request(id: number): RequestRow | null { return this.#archive.request(id); }

  events(network: string, before: number | null = null): OriginEventsView {
    const exact = RequestArchive.eventTarget(network);
    const canonical = networkOf(network.replace(/\/64$/u, ''));
    return this.#archive.events([...new Set([exact, canonical])], before);
  }

  listOrigins(mode: 'attacks' | 'closed', before: string | null, banned: readonly Closed[] = []): OriginListView {
    let after = '';
    if (before !== null) {
      if (!/^[\w-]{1,200}$/u.test(before)) throw new Error('A posição desta lista é inválida.');
      after = Buffer.from(before, 'base64url').toString('utf8');
      if (!/^[a-f\d.:/]{1,70}$/iu.test(after)) throw new Error('A posição desta lista é inválida.');
    }
    const closed = mode === 'closed'
      ? [...new Set([...this.closed(Date.now()), ...banned].map(({ network }) => network))].sort()
      : [];
    const next = mode === 'attacks' ? this.#file.query<{ network: string }, [string]>(
      "SELECT network FROM origin WHERE kind = 'attack' AND network > ? ORDER BY network LIMIT 101",
    ).all(after).map(({ network }) => network)
      : closed.filter((network) => network > after).slice(0, 101);
    const rows = next.slice(0, 100).flatMap((network) => this.origin(network, banned) ?? []);
    return {
      rows,
      more: next.length > 100,
      total: mode === 'closed' ? closed.length : this.#file.query<{ count: number }, []>(
        "SELECT count(*) AS count FROM origin WHERE kind = 'attack'",
      ).get()?.count ?? 0,
      next: rows.at(-1) ? Buffer.from(rows.at(-1)?.network ?? '').toString('base64url') : null,
    };
  }

  /** Who attacked, or was blocked by the panel, since a time. The last one first. */
  listOriginsSince(
    mode: 'attacks' | 'closed',
    from: number,
    before: string | null,
    banned: readonly Closed[] = [],
  ): OriginListView {
    const all = mode === 'attacks' ? this.#file.query<{ network: string; at: number }, [number]>(
      "SELECT network, lastAt AS at FROM origin WHERE kind = 'attack' AND lastAt >= ? ORDER BY at DESC, network",
    ).all(from) : this.#file.query<{ network: string; at: number }, [number]>(
      "SELECT network, max(at) AS at FROM origin_event WHERE action = 'closed' AND at >= ? GROUP BY network ORDER BY at DESC, network",
    ).all(from);
    const { at, key } = readPlace(before);
    const next = all.filter((each) => each.at < at || (each.at === at && each.network > key));
    const page = next.slice(0, 100);
    return {
      rows: page.flatMap(({ network, at: when }) => {
        const found = this.origin(network, banned);
        if (!found || mode === 'attacks') return found ? [found] : [];
        // The state of now may have lost why it was blocked, and the record of the decision has it.
        const decided = found.events.find((event) => event.action === 'closed' && event.at === when);
        return [{
          ...found,
          closedAt: when,
          reasons: decided?.reasons.length ? decided.reasons : found.reasons,
          ...(decided ? { closedBy: decided.by } : {}),
        }];
      }),
      more: next.length > 100,
      total: all.length,
      next: placeOf(page.at(-1)?.at, page.at(-1)?.network),
    };
  }

  /** Reads the longest period of the header before somebody asks for it, a little at a time. */
  warm(): Promise<void> {
    return this.#hours.warm(90 * day);
  }

  forgetHours(): void {
    this.#hours.forget();
  }

  /** The numbers of any period, as the view has them for the last day. */
  async traffic(from: number, to: number): Promise<TrafficView> {
    const parts = await this.#hours.read(from, to);
    const groups = parts.flatMap((part) => part.groups);
    const kinds = sumOf(groups, ({ kind }) => kind);
    const networks = new Map<OriginKind, Set<string>>();
    const faults = new Map<string, OriginsView['worst'][number]>();
    parts.forEach((part) => {
      part.networks.forEach(({ kind, network }) => {
        networks.set(kind, (networks.get(kind) ?? new Set<string>()).add(network));
      });
      part.faults.forEach((fault) => {
        const name = `${fault.host} ${fault.path} ${fault.cause}`;
        faults.set(name, { ...fault, count: (faults.get(name)?.count ?? 0) + fault.count });
      });
    });
    return {
      kinds: [...networks].map(([kind, found]) => (
        { kind, origins: found.size, requests: kinds.get(kind) ?? 0 })),
      causes: ranked(groups, ({ cause }) => cause).map(([cause, count]) => ({ cause, count })),
      countries: ranked(groups, ({ country }) => country)
        .map(([country, requests]) => ({ country, requests })),
      unknownRequests: kinds.get(null) ?? 0,
      worst: [...faults.values()].sort((one, other) => other.count - one.count).slice(0, 10)
        .map((row) => ({ ...row, path: DelegationPath.identity(row.path) })),
      attacked: [...new Set(groups.flatMap(({ kind, country }) => (kind === 'attack' && country !== '' ? [country] : [])))],
    };
  }

  view(now: number, banned: readonly Closed[], guarded: boolean): OriginsView {
    const since = now - day;
    const closed = [...new Map([...this.closed(now), ...banned]
      .map((each) => [each.network, each])).values()];
    return {
      opening: Requests.#opening([...this.closed(now), ...banned], now),
      ...this.#totals.read(() => this.#sums(since)),
      attacks: this.#file
        .query<Stored, []>(
        "SELECT * FROM origin WHERE kind = 'attack' ORDER BY lastAt DESC LIMIT 50",
      )
        .all()
        .map(this.#row),
      suspects: this.#file
        .query<Stored, [number]>(
        "SELECT * FROM origin WHERE score > 0 AND kind NOT IN ('attack', 'own') AND coalesce(until, 0) < ? ORDER BY score DESC, lastAt DESC LIMIT 50",
      )
        .all(now)
        .map(this.#row),
      closed: closed.slice(0, 50).map((each) => ({
        ...each,
        country: this.#origin(networkOf(each.network.replace(/\/64$/u, '')))?.country || null,
      })),
      guarded,
      attacksTotal: this.#file.query<{ count: number }, []>("SELECT count(*) AS count FROM origin WHERE kind = 'attack'").get()?.count ?? 0,
      closedTotal: new Set(closed.map(({ network }) => network)).size,
      worst: this.#worst(since),
      recovery: this.recovery(),
    };
  }

  /** The totals of a period, from one reading of its requests. */
  #sums(since: number): DayTotals {
    const groups = this.#file.query<{
      kind: OriginKind | null; country: string; cause: Cause; count: number;
    }, [number]>(`SELECT kind, coalesce(country, '') AS country, cause, count(*) AS count
      FROM request WHERE at >= ? GROUP BY 1, 2, 3`).all(since);
    const kinds = sumOf(groups, ({ kind }) => kind);
    return {
      kinds: this.#file.query<{ kind: OriginKind; origins: number }, [number]>(
        `SELECT kind, count(*) AS origins FROM (
          SELECT DISTINCT kind, network FROM request WHERE at >= ? AND kind IS NOT NULL) GROUP BY 1`,
      ).all(since).map((row) => ({ ...row, requests: kinds.get(row.kind) ?? 0 })),
      causes: ranked(groups, ({ cause }) => cause).map(([cause, count]) => ({ cause, count })),
      countries: ranked(groups, ({ country }) => country)
        .map(([country, requests]) => ({ country, requests })),
      unknownRequests: kinds.get(null) ?? 0,
    };
  }

  /** Every origin that visited, the last one first. */
  allOrigins(
    kind: OriginKind | null,
    text: string,
    before: string | null,
    banned: readonly Closed[] = [],
  ): OriginListView {
    const { at, key: after } = readPlace(before);
    const wanted = 'kind <> \'own\' AND (? IS NULL OR kind = ?) AND (? = \'\' OR instr(network, ?) > 0 OR instr(lower(agent), ?) > 0)';
    const words = text.trim().toLowerCase();
    const filter: Bindings = [words, words, words];
    const listed = this.#file.query<{ network: string; lastAt: number }, Values>(`
      SELECT network, lastAt FROM origin
      WHERE ${wanted} AND (lastAt < ? OR (lastAt = ? AND network > ?))
      ORDER BY lastAt DESC, network LIMIT 101`);
    const counted = this.#file.query<{ count: number }, Values>(`
      SELECT count(*) AS count FROM origin WHERE ${wanted}`);
    const found = listed.all(kind, kind, ...filter, at, at, after);
    const last = found.slice(0, 100).at(-1);
    return {
      rows: found.slice(0, 100).flatMap(({ network }) => this.origin(network, banned) ?? []),
      more: found.length > 100,
      total: counted.get(kind, kind, ...filter)?.count ?? 0,
      next: placeOf(last?.lastAt, last?.network),
    };
  }

  /** How many requests of each country and kind went to each host, and what they got. */
  async flows(from: number, to: number): Promise<FlowRow[]> {
    const found = new Map<string, FlowRow>();
    (await this.#hours.read(from, to)).forEach((part) => part.groups.forEach((group) => {
      const row = { ...group, kind: group.kind ?? 'person' };
      const name = [row.country, row.kind, row.host, row.cause].join(' ');
      found.set(name, { ...row, count: (found.get(name)?.count ?? 0) + row.count });
    }));
    return [...found.values()].sort((one, other) => other.count - one.count).slice(0, 400);
  }

  /** What the last minutes held, so that a restart of the agent does not start the count again. */
  passed(from: number): PassingRequest[] {
    return this.#file.query<PassingRequest, [number]>(
      'SELECT at, address, host, path, status, ms, serviceMs FROM request WHERE at >= ?',
    ).all(from);
  }

  /**
   * Some requests of a period, spread over it, and every one of the slowest. A connection that
   * stays open is no answer.
   */
  async points(from: number, to: number): Promise<PointRow[]> {
    const parts = await this.#hours.read(from, to);
    const total = parts.reduce((sum, { answered }) => sum + answered, 0);
    const fields = 'id, at, ms, host, path, status, cause';
    const one = this.#file.query<PointRow, [number]>(`SELECT ${fields} FROM request WHERE id = ?`);
    const rows = total <= mostPoints ? this.#file.query<PointRow, [number, number]>(
      `SELECT ${fields} FROM request WHERE at >= ? AND at < ? AND status <> 101`,
    ).all(from, to) : this.#hours.sample(parts, mostPoints).flatMap((id) => one.get(id) ?? []);
    const slow = total <= mostPoints ? [] : parts.flatMap((part) => part.slow)
      .sort((first, other) => other.ms - first.ms).slice(0, 100)
      .flatMap(({ id }) => one.get(id) ?? []);
    return [...new Map([...rows, ...slow].map((row) => [row.id, row])).values()]
      .map((row) => ({ ...row, path: DelegationPath.identity(row.path) }));
  }

  #worst(since: number): OriginsView['worst'] {
    return this.#file.query<OriginsView['worst'][number], [number]>(
      `SELECT host, path, cause, count(*) AS count FROM request INDEXED BY request_errors
       WHERE cause <> 'fine' AND cause NOT IN ('probe', 'entry', 'refused') AND at >= ?
       GROUP BY 1, 2, 3 ORDER BY 4 DESC LIMIT 10`,
    ).all(since).map((row) => ({ ...row, path: DelegationPath.identity(row.path) }));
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
      `SELECT host, path, count(*) AS count, max(at) AS lastAt, max(source) AS "from"
       FROM request INDEXED BY request_errors
       WHERE cause = ? AND cause <> 'fine' AND at >= ?
       GROUP BY 1, 2 HAVING count(*) >= 3 ORDER BY 3 DESC LIMIT 20`,
    )
      .all(cause, since)
      .map((row) => ({
        ...row, path: DelegationPath.identity(row.path), from: DelegationPath.redact(row.from),
      }));
  }
}

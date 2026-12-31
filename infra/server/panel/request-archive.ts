import { createHash } from 'node:crypto';
import type { Database } from 'bun:sqlite';
import { networkOf } from './guard-address.ts';
import { ours, type Cause, type OriginKind } from './origins.ts';
import type {
  OriginEvent, OriginEventsView, RequestAsk, RequestRow, RequestsView,
} from './requests.ts';
import PanelSchema from './schema.ts';
import { DelegationPath } from './safe-text.ts';

type Bindings = (string | number)[];
type StoredRequest = Omit<RequestRow, 'from' | 'odd' | 'requestId' | 'pathSource'> & {
  source: string; odd: number; requestId: string | null; pathSource: RequestRow['pathSource'] | null;
  countryVersion: number; snapshotCountry?: string | null;
  kindVersion: number; snapshotKind?: OriginKind | null;
};
type EventRecord = Omit<OriginEvent, 'reasons'> & { reasons: string };
type Snapshot = { v: 1; max: number; filter: string };
type Coverage = RequestsView['coverage'];

/** Immutable request evidence and snapshot queries, independent of current enforcement state. */
export default class RequestArchive {
  readonly #file: Database;

  constructor(file: Database) {
    this.#file = file;
    new PanelSchema(file).migrate('request-evidence', 2, () => {
      const columns = file.query<{ name: string }, []>('PRAGMA table_info(request)').all();
      const additions = {
        requestId: 'TEXT',
        kind: 'TEXT',
        country: 'TEXT',
        pathSource: 'TEXT',
        countryVersion: 'INTEGER NOT NULL DEFAULT 0',
        kindVersion: 'INTEGER NOT NULL DEFAULT 0',
      };
      Object.entries(additions).forEach(([name, type]) => {
        if (!columns.some((column) => column.name === name)) file.exec(`ALTER TABLE request ADD COLUMN ${name} ${type}`);
      });
      file.exec(`
        CREATE UNIQUE INDEX IF NOT EXISTS request_identity ON request (requestId) WHERE requestId IS NOT NULL;
        CREATE INDEX IF NOT EXISTS request_window ON request (at DESC, id DESC);
        CREATE INDEX IF NOT EXISTS request_exact_path ON request (host, path, at DESC, id DESC);
        CREATE TABLE IF NOT EXISTS origin_event (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL,
          network TEXT NOT NULL, action TEXT NOT NULL, kind TEXT, reasons TEXT NOT NULL, until INTEGER, by TEXT NOT NULL);
        CREATE INDEX IF NOT EXISTS origin_event_network ON origin_event (network, id DESC);
        CREATE TABLE IF NOT EXISTS request_recovery (source TEXT PRIMARY KEY, ambiguous INTEGER NOT NULL DEFAULT 0,
          imported INTEGER NOT NULL DEFAULT 0, oldest INTEGER, complete INTEGER NOT NULL DEFAULT 0) WITHOUT ROWID;
        CREATE TABLE IF NOT EXISTS request_clock (singleton INTEGER PRIMARY KEY CHECK (singleton = 1), last INTEGER NOT NULL);
        INSERT OR IGNORE INTO request_clock SELECT 1, coalesce(max(id), 0) FROM request;
        CREATE TABLE IF NOT EXISTS country_lookup (network TEXT PRIMARY KEY, retryAt INTEGER NOT NULL, attempts INTEGER NOT NULL) WITHOUT ROWID;
      `);
    });
  }

  static #filter(ask: RequestAsk): string {
    return createHash('sha256').update(JSON.stringify([
      ask.host, ask.cause, ask.origin, ask.network, ask.text.trim(), ask.path ?? null,
      ask.from, ask.to ?? Number.MAX_SAFE_INTEGER, ask.country ?? null,
    ])).digest('hex');
  }

  #snapshot(ask: RequestAsk, legacyAsk?: RequestAsk): { value: Snapshot; token: string } {
    const filter = RequestArchive.#filter(ask);
    // A retained pre-repair deep link may still carry its old scope hash. Accept it only when
    // applying the deterministic privacy transform produces precisely the current scope.
    let legacy: string | null = null;
    if (legacyAsk) {
      const equivalent = RequestArchive.#filter({
        ...legacyAsk,
        text: DelegationPath.identity(legacyAsk.text),
        ...(legacyAsk.path == null ? {} : { path: DelegationPath.identity(legacyAsk.path) }),
      });
      if (equivalent === filter) legacy = RequestArchive.#filter(legacyAsk);
    }
    if (ask.snapshot) {
      if (ask.snapshot.length > 400 || !/^[\w-]+$/u.test(ask.snapshot)) throw new Error('Este recorte expirou ou é inválido. Busque novamente.');
      let parsed: unknown;
      try { parsed = JSON.parse(Buffer.from(ask.snapshot, 'base64url').toString('utf8')); } catch {
        throw new Error('Este recorte expirou ou é inválido. Busque novamente.');
      }
      if (parsed === null || typeof parsed !== 'object' || !('v' in parsed) || parsed.v !== 1
        || !('max' in parsed) || typeof parsed.max !== 'number' || !Number.isSafeInteger(parsed.max) || parsed.max < 0
        || !('filter' in parsed) || typeof parsed.filter !== 'string'
        || (parsed.filter !== filter && parsed.filter !== legacy)) {
        throw new Error('Os filtros mudaram. Busque os registros novamente.');
      }
      return { value: { v: 1, max: parsed.max, filter }, token: ask.snapshot };
    }
    const max = this.#file.query<{ id: number }, []>(
      'SELECT max(last, coalesce((SELECT max(id) FROM request), 0)) AS id FROM request_clock WHERE singleton = 1',
    ).get()?.id ?? 0;
    const value: Snapshot = { v: 1, max, filter };
    return { value, token: Buffer.from(JSON.stringify(value)).toString('base64url') };
  }

  static #row({
    source, odd, requestId, pathSource, countryVersion, snapshotCountry,
    kindVersion, snapshotKind, ...row
  }: StoredRequest): RequestRow {
    return {
      ...row,
      path: DelegationPath.identity(row.path),
      agent: DelegationPath.redact(row.agent),
      from: DelegationPath.redact(source),
      odd: odd === 1,
      ...(snapshotCountry === undefined ? {} : { country: snapshotCountry }),
      ...(snapshotKind === undefined ? {} : { kind: snapshotKind }),
      ...(requestId === null ? {} : { requestId }),
      ...(pathSource == null ? {} : { pathSource }),
    };
  }

  allocate(): number {
    const row = this.#file.query<{ last: number }, []>(
      'UPDATE request_clock SET last = max(last, coalesce((SELECT max(id) FROM request), 0)) + 1 WHERE singleton = 1 RETURNING last',
    ).get();
    if (!row) throw new Error('The request sequence is unavailable.');
    return row.last;
  }

  /** Enrichment is a new observation; earlier investigation snapshots keep unknown location. */
  enrichCountry(network: string, country: string): void {
    this.#file.transaction(() => {
      const revision = this.allocate();
      this.#file.query('UPDATE request SET country = ?, countryVersion = ? WHERE network = ? AND country IS NULL')
        .run(country, revision, network);
    })();
  }

  request(id: number): RequestRow | null {
    const row = this.#file.query<StoredRequest, [number]>('SELECT * FROM request WHERE id = ?').get(id);
    return row ? RequestArchive.#row(row) : null;
  }

  /** A temporal index cannot narrow this aggregate when its window covers every retained time. */
  #coversRetained(ask: RequestAsk, to: number): boolean {
    if (ask.host !== null || ask.network !== null || ask.origin !== null
      || ask.path != null || ask.country != null) return false;
    const oldest = this.#file.query<{ at: number }, []>(
      'SELECT at FROM request WHERE at IS NOT NULL ORDER BY at ASC LIMIT 1',
    ).get();
    if (!oldest || ask.from > oldest.at) return false;
    const newest = this.#file.query<{ at: number }, []>(
      'SELECT at FROM request WHERE at IS NOT NULL ORDER BY at DESC LIMIT 1',
    ).get();
    return newest !== null && to > newest.at;
  }

  find(ask: RequestAsk, legacyAsk?: RequestAsk): RequestsView {
    const to = ask.to ?? Number.MAX_SAFE_INTEGER;
    if (!Number.isSafeInteger(ask.from) || !Number.isSafeInteger(to)
      || ask.from < 0 || to <= ask.from) {
      throw new Error('Escolha um intervalo válido.');
    }
    const snapshot = this.#snapshot(ask, legacyAsk);
    const rules = ['r.at >= ?', 'r.at < ?', 'r.id <= ?'];
    const values: Bindings = [
      snapshot.value.max, snapshot.value.max, ask.from, to, snapshot.value.max,
    ];
    const add = (rule: string, ...bindings: Bindings) => {
      rules.push(rule);
      values.push(...bindings);
    };
    if (ask.host !== null) add('r.host = ?', ask.host);
    if (ask.network !== null) add('r.network = ?', ask.network);
    if (ask.origin !== null) add('r.snapshotKind = ?', ask.origin);
    if (ask.path != null) add('r.path = ?', ask.path);
    if (ask.country != null) add('r.snapshotCountry = ?', ask.country);
    if (ask.text.trim() !== '') {
      const text = `%${ask.text.trim().replace(/[\\%_]/gu, '\\$&')}%`;
      add(
        "(r.path LIKE ? ESCAPE '\\' OR r.address LIKE ? ESCAPE '\\' OR r.agent LIKE ? ESCAPE '\\' OR r.code = ?)",
        text,
        text,
        text,
        ask.text.trim(),
      );
    }
    const projection = `FROM (SELECT request.*,
      CASE WHEN countryVersion <= ? THEN country ELSE NULL END AS snapshotCountry,
      CASE WHEN kindVersion <= ? THEN kind ELSE NULL END AS snapshotKind FROM request`;
    const source = `${projection}) r WHERE`;
    // Keep the temporal/equality planner for row/cursor reads and selective windows.
    const aggregateSource = `${projection}${this.#coversRetained(ask, to) ? ' NOT INDEXED' : ''}) r WHERE`;
    const groups = this.#file.query<{
      cause: Cause; count: number; from: number | null; to: number | null;
    }, Bindings>(
      `SELECT r.cause, count(*) AS count, min(r.at) AS "from", max(r.at) AS "to"
       ${aggregateSource} ${rules.join(' AND ')} GROUP BY r.cause ORDER BY count(*) DESC`,
    ).all(...values);
    const causes = groups.map(({ cause, count }) => ({ cause, count }));
    const selected = groups.filter(({ cause }) => {
      if (ask.cause === null) return true;
      if (ask.cause === 'errors') return cause !== null && cause !== 'fine';
      if (ask.cause === 'ours') return ours.includes(cause);
      return cause === ask.cause;
    });
    const starts = selected.flatMap((group) => (group.from === null ? [] : [group.from]));
    const ends = selected.flatMap((group) => (group.to === null ? [] : [group.to]));
    const coverage: Coverage = {
      retained: selected.reduce((sum, group) => sum + group.count, 0),
      from: starts.length ? Math.min(...starts) : null,
      to: ends.length ? Math.max(...ends) : null,
    };
    if (ask.cause === 'errors') add("r.cause <> 'fine'");
    else if (ask.cause === 'ours') add(`r.cause IN (${ours.map(() => '?').join(', ')})`, ...ours);
    else if (ask.cause !== null) add('r.cause = ?', ask.cause);
    if (ask.before !== null) {
      const cursor = this.#file.query<{ at: number; id: number }, Bindings>(
        `SELECT r.at, r.id ${source} ${rules.join(' AND ')} AND r.id = ?`,
      ).get(...values, ask.before);
      if (!cursor) throw new Error('A posição desta lista expirou. Busque novamente.');
      add('(r.at < ? OR (r.at = ? AND r.id < ?))', cursor.at, cursor.at, cursor.id);
    }
    const rows = this.#file.query<StoredRequest, Bindings>(
      `SELECT r.* ${source} ${rules.join(' AND ')} ORDER BY r.at DESC, r.id DESC LIMIT 101`,
    ).all(...values);
    return {
      rows: rows.slice(0, 100).map(RequestArchive.#row),
      more: rows.length > 100,
      causes,
      total: coverage.retained,
      snapshot: snapshot.token,
      coverage,
    };
  }

  retained(network: string): { count: number; from: number | null; to: number | null } {
    return this.#file.query<{ count: number; from: number | null; to: number | null }, [string]>(
      'SELECT count(*) AS count, min(at) AS "from", max(at) AS "to" FROM request WHERE network = ?',
    ).get(network) ?? { count: 0, from: null, to: null };
  }

  record(event: Omit<OriginEvent, 'id'>): void {
    this.#file.query('INSERT INTO origin_event (at, network, action, kind, reasons, until, by) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(
        event.at,
        RequestArchive.eventTarget(event.network),
        event.action,
        event.kind,
        JSON.stringify(event.reasons),
        event.until,
        event.by,
      );
  }

  /** Equivalent spellings keep the same evidence target; an individual address stays individual. */
  static eventTarget(network: string): string {
    if (network.endsWith('/64')) return networkOf(network.slice(0, -3));
    return network.includes(':') ? new URL(`http://[${network}]`).hostname.slice(1, -1) : network;
  }

  events(network: string | readonly string[], before: number | null = null): OriginEventsView {
    const scopes = typeof network === 'string' ? [network] : [...new Set(network)];
    if (scopes.length === 0 || scopes.length > 2) throw new Error('Invalid origin event scope.');
    const rows = this.#file.query<EventRecord, Bindings>(
      `SELECT * FROM origin_event WHERE network IN (${scopes.map(() => '?').join(',')})
       AND id < ? ORDER BY id DESC LIMIT 101`,
    ).all(...scopes, before ?? Number.MAX_SAFE_INTEGER);
    const found = rows.slice(0, 100).map(({ reasons, ...row }) => ({
      ...row,
      by: DelegationPath.redact(row.by),
      reasons: JSON.parse(DelegationPath.redact(reasons)) as string[],
    }));
    return { rows: found, more: rows.length > 100, next: found.at(-1)?.id ?? null };
  }

  classify(ids: readonly number[], kind: OriginKind): void {
    this.#file.transaction(() => {
      const revision = this.allocate();
      const update = this.#file.query(
        'UPDATE request SET kind = ?, kindVersion = ? WHERE id = ? AND kind IS NULL AND kindVersion = 0',
      );
      ids.forEach((id) => update.run(kind, revision, id));
    })();
  }
}

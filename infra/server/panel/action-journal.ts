import type { Database } from 'bun:sqlite';
import {
  closeSync, copyFileSync, existsSync, fsyncSync, openSync, readFileSync, renameSync, rmSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { networkOf } from './guard-address.ts';
import { placeOf, readPlace } from './list-place.ts';
import { safeText } from './safe-text.ts';
import type { ActionName } from './actions.ts';

/** One thing that happened in the server, for one line of time (040/FR-027). */
export type EventRow = {
  id: string;
  at: number;
  kind: 'action' | 'release' | 'return' | 'incident' | 'closed' | 'reopened' | 'backup';
  /** The name of the action, the commit, the service, or the network. */
  what: string;
  /** What the action was given, or why it happened. */
  detail: string;
  ok: boolean;
  by: string | null;
  /** The file of the panel refused the record, which waits beside it. */
  waiting?: true;
};

/** An action that ended, as the record keeps it. */
type Ended = {
  at: number;
  action: string;
  detail: string;
  ok: number;
  message: string;
  by: string | null;
};

/** What the owner can ask of the history, each with the sources that have it. */
export const eventGroups = ['all', 'guard', 'actions', 'releases', 'incidents', 'backups'] as const;
export type EventGroup = (typeof eventGroups)[number];
export type EventPage = { rows: EventRow[]; more: boolean; total: number; next: string | null };

const day = 86_400_000;
const kept = 90 * day;
const shown = 60;
const page = 100;

const closings = "action IN ('closed', 'reopened')";
/** The rule of each source for one group. An absent one has nothing of it. */
const sourcesOf: Readonly<Record<EventGroup, {
  actions?: string; marks?: string; origins?: true; copies?: true;
}>> = {
  all: {
    actions: '1', marks: '1', origins: true, copies: true,
  },
  guard: { actions: "action LIKE 'origin-%'", origins: true },
  actions: { actions: '1' },
  releases: { marks: "kind IN ('release', 'return')" },
  incidents: { marks: "kind = 'incident'" },
  backups: { copies: true },
};
const has = (group: EventGroup, action: string): boolean => (
  group === 'all' || group === 'actions' || (group === 'guard' && action.startsWith('origin-')));

/** The record in a value of the waiting file, with its own fields only, or nothing. */
const endedOf = (value: unknown): Ended[] => {
  if (value === null || typeof value !== 'object') return [];
  const {
    at, action, detail, ok, message, by,
  } = value as Partial<Record<keyof Ended, unknown>>;
  return typeof at === 'number' && Number.isSafeInteger(at) && (ok === 0 || ok === 1)
    && typeof action === 'string' && typeof detail === 'string' && typeof message === 'string'
    && (by === null || typeof by === 'string')
    ? [{
      at, action, detail, ok, message, by,
    }]
    : [];
};

const failure = (error: unknown): string => safeText(error instanceof Error ? error.message : 'failed');

/**
 * 040/FR-027: every action of the owner, with its time, address, values, and result. When the
 * database refuses a record, the record waits in a file beside it and in memory. It is shown while
 * it waits, and `recover` stores it later as it was.
 */
export default class ActionJournal {
  readonly #file: Database;

  /** Null for a database without a file. */
  readonly #beside: string | null;

  #waiting: Ended[] = [];

  /** How many of them the log has told, and how many are in the file. */
  #told = 0;

  #saved = 0;

  constructor(file: Database) {
    this.#file = file;
    file.exec(`CREATE TABLE IF NOT EXISTS action_event (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL,
      action TEXT NOT NULL, detail TEXT NOT NULL, ok INTEGER NOT NULL, message TEXT NOT NULL, by TEXT);
      CREATE INDEX IF NOT EXISTS action_event_at ON action_event (at DESC);
      CREATE INDEX IF NOT EXISTS origin_event_at ON origin_event (at DESC);`);
    this.#beside = path.isAbsolute(file.filename)
      ? path.join(path.dirname(file.filename), 'action-waiting.json')
      : null;
    this.#load();
    this.recover();
  }

  /** The action has ended, so this never throws: a failure here must not deny the action. */
  record(
    action: ActionName,
    settings: unknown,
    reply: { ok: boolean; message: string },
    by: string | null,
    at: number,
  ): void {
    this.#waiting.push({
      at,
      action,
      detail: safeText(ActionJournal.#words(settings), 400),
      ok: Number(reply.ok),
      message: safeText(reply.message, 300),
      by: by === null || by === '' ? null : networkOf(by),
    });
    this.recover();
  }

  /** Stores what waits, all or nothing. A record that is already there is not stored again. */
  recover(): void {
    if (this.#waiting.length === 0) return;
    try {
      const insert = this.#file.query(`INSERT INTO action_event (at, action, detail, ok, message, by)
        SELECT $at, $action, $detail, $ok, $message, $by WHERE NOT EXISTS (SELECT 1 FROM action_event
          WHERE at = $at AND action = $action AND detail = $detail AND by IS $by)`);
      this.#file.transaction(() => { this.#waiting.forEach((ended) => insert.run(ended)); })();
    } catch (error) {
      const isNews = this.#told !== this.#waiting.length;
      this.#told = this.#waiting.length;
      if (isNews) process.stderr.write(`action record: ${this.#told} waiting: ${failure(error)}\n`);
      if (this.#saved !== this.#waiting.length) this.#save(isNews);
      return;
    }
    this.#waiting = [];
    this.#told = 0;
    this.#saved = 0;
    try {
      if (this.#beside) rmSync(this.#beside, { force: true });
    } catch (error) {
      process.stderr.write(`action record: the waiting file stays: ${failure(error)}\n`);
    }
  }

  /** Replaces the file whole, so a full disk never leaves half of it. */
  #save(isNews: boolean): void {
    if (!this.#beside) return;
    const next = `${this.#beside}.new`;
    try {
      const target = openSync(next, 'w', 0o600);
      try {
        writeFileSync(target, JSON.stringify(this.#waiting));
        fsyncSync(target);
      } finally {
        closeSync(target);
      }
      renameSync(next, this.#beside);
      this.#saved = this.#waiting.length;
    } catch (error) {
      // The last place that can keep it over a restart is the log of the system.
      if (isNews) process.stderr.write(`action record: only in memory: ${failure(error)}: ${JSON.stringify(this.#waiting)}\n`);
    }
  }

  /**
   * A file with anything else than whole records is kept aside, and its whole records go on. While
   * it has any, the file itself also stays until they are stored or written again.
   */
  #load(): void {
    if (!this.#beside || !existsSync(this.#beside)) return;
    let found: unknown = null;
    try {
      found = JSON.parse(readFileSync(this.#beside, 'utf8'));
    } catch { /* Not JSON: nothing of it can be read. */ }
    const whole = Array.isArray(found) ? found.flatMap(endedOf) : [];
    this.#waiting = whole;
    if (Array.isArray(found) && whole.length === found.length) {
      this.#saved = whole.length;
      return;
    }
    process.stderr.write(`action record: the waiting file is damaged and was kept aside; ${whole.length} records go on\n`);
    try {
      (whole.length > 0 ? copyFileSync : renameSync)(this.#beside, `${this.#beside}.damaged`);
    } catch (error) {
      process.stderr.write(`action record: the damaged file stays: ${failure(error)}\n`);
    }
  }

  /** Only plain values, each beside its name. */
  static #words(settings: unknown): string {
    if (settings === null || typeof settings !== 'object') return '';
    return Object.entries(settings).map(([name, value]) => (
      `${name}: ${Array.isArray(value) ? value.join(', ') : String(value)}`)).join(' · ');
  }

  /** The newest first, from every source that dates what it does. */
  events(backups: readonly { at: number }[]): EventRow[] {
    return this.#read('all', 0, Number.MAX_SAFE_INTEGER, backups, shown).slice(0, shown);
  }

  /** What happened in a period, a page at a time. */
  happened(
    asked: { group: EventGroup; from: number; to: number; before: string | null },
    backups: readonly { at: number }[],
  ): EventPage {
    const {
      group, from, to, before,
    } = asked;
    const { at, key } = readPlace(before);
    // The rest of the moment where the last page ended, and then what is older than it.
    const rest = before === null ? []
      : this.#read(group, Math.max(from, at), Math.min(to, at + 1), backups);
    const found = [
      ...rest.filter(({ id }) => id.localeCompare(key) > 0),
      ...this.#read(group, from, Math.min(to, at), backups),
    ];
    const rows = found.slice(0, page);
    return {
      rows,
      more: found.length > page,
      total: this.#count(group, from, to, backups),
      next: placeOf(rows.at(-1)?.at, rows.at(-1)?.id),
    };
  }

  #count(group: EventGroup, from: number, to: number, backups: readonly { at: number }[]): number {
    const count = (table: string, rule = '1') => this.#file.query<{ count: number }, [number, number]>(
      `SELECT count(*) AS count FROM ${table} WHERE at >= ? AND at < ? AND ${rule}`,
    ).get(from, to)?.count ?? 0;
    const inside = ({ at }: { at: number }) => at >= from && at < to;
    const {
      actions, marks, origins, copies,
    } = sourcesOf[group];
    return (actions ? count('action_event', actions) : 0) + (marks ? count('mark', marks) : 0)
      + (origins ? count('origin_event', closings) : 0) + (copies ? backups.filter(inside).length : 0)
      + this.#waiting.filter((ended) => inside(ended) && has(group, ended.action)).length;
  }

  /** One more than asked of each source, with every row of the moment where each source ends. */
  #read(
    group: EventGroup,
    from: number,
    to: number,
    backups: readonly { at: number }[],
    most = page,
  ): EventRow[] {
    const {
      actions, marks, origins, copies,
    } = sourcesOf[group];
    const rows = <Row>(fields: string, table: string, rule: string) => {
      const inside = `FROM ${table} WHERE ${rule} AND at >= ? AND at < ? ORDER BY at DESC`;
      const last = this.#file.query<{ at: number }, [number, number]>(
        `SELECT at ${inside} LIMIT 1 OFFSET ${most}`,
      ).get(from, to)?.at ?? from;
      return this.#file.query<Row, [number, number]>(`SELECT ${fields} ${inside}`).all(last, to);
    };
    return [
      ...this.#waiting.filter(({ at, action }) => (
        at >= from && at < to && has(group, action))).map((ended): EventRow => ({
        id: `action-waiting-${ended.at}-${ended.action}`,
        at: ended.at,
        kind: 'action',
        what: ended.action,
        detail: ended.ok === 1 ? ended.detail : ended.message,
        ok: ended.ok === 1,
        by: ended.by,
        waiting: true,
      })),
      ...(actions ? rows<Ended & { id: number }>('*', 'action_event', actions) : []).map((row): EventRow => ({
        id: `action-${row.id}`,
        at: row.at,
        kind: 'action',
        what: row.action,
        detail: row.ok === 1 ? row.detail : row.message,
        ok: row.ok === 1,
        by: row.by,
      })),
      ...(marks ? rows<{ at: number; kind: 'release' | 'return' | 'incident'; text: string }>(
        'at, kind, text',
        'mark',
        marks,
      ) : []).map((row): EventRow => ({
        id: `mark-${row.kind}-${row.at}`, at: row.at, kind: row.kind, what: row.text, detail: '', ok: row.kind !== 'incident', by: null,
      })),
      ...(origins ? rows<{
        id: number; at: number; network: string; action: 'closed' | 'reopened'; reasons: string;
      }>(
        'id, at, network, action, reasons',
        'origin_event',
        closings,
      ) : []).map((row): EventRow => ({
        id: `origin-${row.id}`,
        at: row.at,
        kind: row.action,
        what: row.network,
        detail: (JSON.parse(row.reasons) as string[]).join(', '),
        ok: true,
        by: null,
      })),
      ...(copies ? backups : []).filter(({ at }) => (
        at >= from && at < to)).map(({ at }): EventRow => ({
        id: `backup-${at}`, at, kind: 'backup', what: 'backup', detail: '', ok: true, by: null,
      })),
    ].sort((one, other) => other.at - one.at || one.id.localeCompare(other.id));
  }

  prune(now: number): void {
    this.#file.query('DELETE FROM action_event WHERE at < ?').run(now - kept);
  }
}

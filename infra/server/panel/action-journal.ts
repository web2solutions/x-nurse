import type { Database } from 'bun:sqlite';
import { networkOf } from './guard-address.ts';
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
};

const day = 86_400_000;
const kept = 90 * day;
const shown = 60;

/** 040/FR-027: every action of the owner, with its time, address, values, and result. */
export default class ActionJournal {
  readonly #file: Database;

  constructor(file: Database) {
    this.#file = file;
    file.exec(`CREATE TABLE IF NOT EXISTS action_event (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL,
      action TEXT NOT NULL, detail TEXT NOT NULL, ok INTEGER NOT NULL, message TEXT NOT NULL, by TEXT);
      CREATE INDEX IF NOT EXISTS action_event_at ON action_event (at DESC);
      CREATE INDEX IF NOT EXISTS origin_event_at ON origin_event (at DESC);`);
  }

  record(
    action: ActionName,
    settings: unknown,
    reply: { ok: boolean; message: string },
    by: string | null,
    at: number,
  ): void {
    this.#file.query('INSERT INTO action_event (at, action, detail, ok, message, by) VALUES (?, ?, ?, ?, ?, ?)').run(
      at,
      action,
      safeText(ActionJournal.#words(settings), 400),
      Number(reply.ok),
      safeText(reply.message, 300),
      by === null || by === '' ? null : networkOf(by),
    );
  }

  /** Only plain values, each beside its name. */
  static #words(settings: unknown): string {
    if (settings === null || typeof settings !== 'object') return '';
    return Object.entries(settings).map(([name, value]) => (
      `${name}: ${Array.isArray(value) ? value.join(', ') : String(value)}`)).join(' · ');
  }

  /** The newest first, from every source that dates what it does. */
  events(backups: readonly { at: number }[]): EventRow[] {
    const actions = this.#file.query<{
      id: number;
      at: number;
      action: string;
      detail: string;
      ok: number;
      message: string;
      by: string | null;
    }, [number]>('SELECT * FROM action_event ORDER BY at DESC LIMIT ?').all(shown).map((row): EventRow => ({
      id: `action-${row.id}`,
      at: row.at,
      kind: 'action',
      what: row.action,
      detail: row.ok === 1 ? row.detail : row.message,
      ok: row.ok === 1,
      by: row.by,
    }));
    const marks = this.#file.query<{ at: number; kind: 'release' | 'return' | 'incident'; text: string }, [number]>(
      'SELECT at, kind, text FROM mark ORDER BY at DESC LIMIT ?',
    ).all(shown).map((row): EventRow => ({
      id: `mark-${row.kind}-${row.at}`, at: row.at, kind: row.kind, what: row.text, detail: '', ok: row.kind !== 'incident', by: null,
    }));
    const origins = this.#file.query<{
      id: number; at: number; network: string; action: 'closed' | 'reopened'; reasons: string;
    }, [number]>(
      "SELECT id, at, network, action, reasons FROM origin_event WHERE action IN ('closed', 'reopened') ORDER BY at DESC LIMIT ?",
    ).all(shown).map((row): EventRow => ({
      id: `origin-${row.id}`, at: row.at, kind: row.action, what: row.network, detail: (JSON.parse(row.reasons) as string[]).join(', '), ok: true, by: null,
    }));
    const copies = backups.slice(0, shown).map(({ at }): EventRow => ({
      id: `backup-${at}`, at, kind: 'backup', what: 'backup', detail: '', ok: true, by: null,
    }));
    return [...actions, ...marks, ...origins, ...copies]
      .sort((one, other) => other.at - one.at || one.id.localeCompare(other.id)).slice(0, shown);
  }

  prune(now: number): void {
    this.#file.query('DELETE FROM action_event WHERE at < ?').run(now - kept);
  }
}

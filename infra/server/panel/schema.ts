import type { Database } from 'bun:sqlite';
import SchemaBackup from './schema-backup.ts';

/** Versioned additive panel migrations, with a consistent private pre-migration copy. */
export default class PanelSchema {
  readonly #file: Database;

  readonly #backup: SchemaBackup;

  constructor(file: Database, now: () => number = Date.now) {
    this.#file = file;
    this.#backup = new SchemaBackup(file, now);
    this.#backup.cleanup(now());
  }

  cleanup(now = Date.now()): void { this.#backup.cleanup(now); }

  beginRecovery(component: string, version: number): void {
    const table = this.#file.query("SELECT name FROM sqlite_master WHERE type='table' AND name='panel_schema'").get();
    const applied = table ? this.#file.query<{ version: number }, [string]>(
      'SELECT version FROM panel_schema WHERE component=?',
    ).get(component)?.version ?? 0 : 0;
    if (applied >= version) throw new Error('This migration is already applied.');
    this.#backup.beginRecovery(component, version);
  }

  migrate(component: string, version: number, change: () => void): void {
    const file = this.#file;
    const registered = file.query<{ name: string }, []>(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'panel_schema'",
    ).get();
    const before = registered ? file.query<{ version: number }, [string]>(
      'SELECT version FROM panel_schema WHERE component = ?',
    ).get(component)?.version ?? 0 : 0;
    if (before > version) throw new Error('This panel database needs a newer application version.');
    if (before === version) return;
    const populated = file.query<{ name: string }, []>(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' LIMIT 1",
    ).get();
    if (populated) this.#backup.prepare(component, version);
    file.transaction(() => {
      file.exec('CREATE TABLE IF NOT EXISTS panel_schema (component TEXT PRIMARY KEY, version INTEGER NOT NULL) WITHOUT ROWID');
      change();
      file.query('INSERT INTO panel_schema VALUES (?, ?) ON CONFLICT (component) DO UPDATE SET version = excluded.version')
        .run(component, version);
    })();
  }
}

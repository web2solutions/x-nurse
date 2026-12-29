import { chmodSync, existsSync } from 'node:fs';
import type { Database } from 'bun:sqlite';

/** Versioned additive panel migrations, with a consistent private pre-migration copy. */
export default class PanelSchema {
  readonly #file: Database;

  constructor(file: Database) {
    this.#file = file;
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
    if (populated && file.filename !== ':memory:' && file.filename !== '') {
      const base = `${file.filename}.before-${component}-${version}-${Date.now()}`;
      let target = base;
      let suffix = 0;
      while (existsSync(target)) { suffix += 1; target = `${base}-${suffix}`; }
      file.query('VACUUM main INTO ?').run(target);
      chmodSync(target, 0o600);
    }
    file.transaction(() => {
      file.exec('CREATE TABLE IF NOT EXISTS panel_schema (component TEXT PRIMARY KEY, version INTEGER NOT NULL) WITHOUT ROWID');
      change();
      file.query('INSERT INTO panel_schema VALUES (?, ?) ON CONFLICT (component) DO UPDATE SET version = excluded.version')
        .run(component, version);
    })();
  }
}

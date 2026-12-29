import type { Database } from 'bun:sqlite';
import { DelegationPath } from './safe-text.ts';
import LegacyTicketPrivacy from './legacy-ticket-privacy.ts';

type Row = {
  key: string | number; first: string | null; second: string | null; third: string | null;
};

/** Remove old capability segments in bounded batches without rewriting request identities. */
export default class RequestPrivacy {
  static apply(file: Database): void {
    // This data-only credential scrub must precede schema backups, which would otherwise copy
    // the raw bearer again. Schema/DDL migrations retain their normal backup requirement.
    file.transaction(() => {
      file.exec('CREATE TABLE IF NOT EXISTS panel_schema (component TEXT PRIMARY KEY, version INTEGER NOT NULL) WITHOUT ROWID');
      const applied = file.query<{ version: number }, [string]>(
        'SELECT version FROM panel_schema WHERE component=?',
      ).get('request-private-paths')?.version ?? 0;
      if (applied > 1) throw new Error('This privacy repair needs a newer application version.');
      if (applied === 1) return;
      const tables = [
        {
          table: 'request', key: 'id', fields: ['path', 'agent', 'source'], start: 0,
        },
        {
          table: 'origin', key: 'network', fields: ['reasons', 'agent'], start: '',
        },
        {
          table: 'origin_event', key: 'id', fields: ['reasons', 'by'], start: 0,
        },
      ] as const;
      tables.forEach(({
        table, key, fields, start,
      }) => {
        if (!file.query("SELECT name FROM sqlite_master WHERE type='table' AND name=?").get(table)) return;
        const aliases = ['first', 'second', 'third'];
        const select = file.query<Row, [string | number]>(
          `SELECT ${key} AS key, ${aliases.map((alias, index) => (
            `${fields[index] ?? 'NULL'} AS ${alias}`)).join(', ')}
           FROM ${table} WHERE ${key}>?
             AND (${fields.map((field) => `${field} LIKE '%/dados/%'`).join(' OR ')})
           ORDER BY ${key} LIMIT 250`,
        );
        const assignments = fields.map((field) => `${field}=?`).join(', ');
        const update = file.query(`UPDATE ${table} SET ${assignments} WHERE ${key}=?`);
        let cursor: string | number = start;
        let rows = select.all(cursor);
        while (rows.length > 0) {
          rows.forEach((row) => {
            const before = [row.first, row.second, row.third].slice(0, fields.length);
            const after = before.map((value, index) => {
              if (value === null) return null;
              return table === 'request' && index === 0
                ? DelegationPath.identity(value) : DelegationPath.redact(value);
            });
            if (before.some((value, index) => value !== after[index])) {
              update.run(...after, row.key);
            }
          });
          cursor = rows.at(-1)!.key;
          rows = select.all(cursor);
        }
      });
      LegacyTicketPrivacy.apply(file);
      file.query('INSERT INTO panel_schema VALUES (?, ?) ON CONFLICT (component) DO UPDATE SET version=excluded.version')
        .run('request-private-paths', 1);
    })();
  }
}

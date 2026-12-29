import type { Database } from 'bun:sqlite';
import { DelegationPath } from './safe-text.ts';

type TicketRow = {
  key: string; body: string; note: string | null; issue: string | null;
  identifier: string | null; url: string | null;
};
type Repair = { before: string; after: string; body: string; row: TicketRow };
type CleanBody = { text: string; references: readonly string[] };

/**
 * 040/AC-015.1: data-only repair inside the request privacy coordinator's transaction.
 * Keys retain separate historical identities; narrative redaction never becomes a primary key.
 */
export default class LegacyTicketPrivacy {
  static #table(file: Database, name: string): boolean {
    return file.query("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name) !== null;
  }

  static #record(value: unknown): value is Record<string, unknown> {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
  }

  static #clean(value: unknown, mode: 'identity' | 'narrative' = 'narrative'): unknown {
    if (typeof value === 'string') {
      return mode === 'identity' ? DelegationPath.identity(value) : DelegationPath.redact(value);
    }
    if (Array.isArray(value)) return value.map((item) => this.#clean(item, mode));
    if (!this.#record(value)) return value;
    const entries = Object.entries(value).map(([name, item]) => [
      DelegationPath.redact(name), this.#clean(
        item,
        ['key', 'path', 'members'].includes(name) ? 'identity' : 'narrative',
      ),
    ] as const);
    if (new Set(entries.map(([name]) => name)).size !== entries.length) {
      throw new Error('Legacy ticket privacy repair found a property collision.');
    }
    return Object.fromEntries(entries);
  }

  static #body(row: TicketRow): CleanBody {
    let body: unknown;
    try { body = JSON.parse(row.body); } catch {
      throw new Error('Legacy ticket privacy evidence is malformed.');
    }
    if (!this.#record(body) || body.key !== row.key) {
      throw new Error('Legacy ticket privacy evidence is malformed.');
    }
    const references: string[] = [];
    if (body.aggregate !== undefined) {
      const { aggregate } = body;
      if (!this.#record(aggregate) || aggregate.complete !== true
        || !Array.isArray(aggregate.members)) {
        throw new Error('Legacy ticket privacy aggregate evidence is malformed.');
      }
      aggregate.members.forEach((member) => {
        if (typeof member !== 'string' || member.length === 0) {
          throw new Error('Legacy ticket privacy aggregate evidence is malformed.');
        }
        references.push(member);
      });
    }
    return { text: JSON.stringify(this.#clean(body)), references };
  }

  static #keys(keys: readonly string[]): Map<string, string> {
    if (keys.some((key) => typeof key !== 'string')) {
      throw new Error('Legacy ticket privacy key evidence is malformed.');
    }
    const mapped = new Map(keys.map((key) => [key, DelegationPath.identity(key)]));
    if (new Set(mapped.values()).size !== mapped.size) {
      throw new Error('Legacy ticket privacy repair found an identity collision.');
    }
    return mapped;
  }

  static apply(file: Database): void {
    if (!file.inTransaction) {
      throw new Error('Legacy ticket privacy repair requires an active coordinator transaction.');
    }
    const rows = this.#table(file, 'ticket')
      ? file.query<TicketRow, []>('SELECT key,body,note,issue,identifier,url FROM ticket').all() : [];
    const observations = this.#table(file, 'ticket_observation')
      ? file.query<{ key: string }, []>('SELECT key FROM ticket_observation').all() : [];
    // Preflight every row and reference before the first write, even if the caller
    // has already transformed request rows: any error rolls back its outer transaction.
    const prepared = rows.map((row) => ({ row, cleaned: this.#body(row) }));
    const keys = this.#keys([
      ...rows.map((row) => row.key), ...observations.map((row) => row.key),
      ...prepared.flatMap(({ cleaned }) => cleaned.references),
    ]);
    const repairs: Repair[] = prepared.map(({ row, cleaned }) => ({
      before: row.key, after: keys.get(row.key) ?? row.key, body: cleaned.text, row,
    }));
    if (rows.some((row) => row.issue !== null && DelegationPath.redact(row.issue) !== row.issue)) {
      // Provider identity cannot be redacted into another remote identity.
      throw new Error('Legacy ticket privacy provider identity is malformed.');
    }
    const redact = (value: string | null): string | null => (
      value === null ? null : DelegationPath.redact(value));
    repairs.forEach(({
      before, after, body, row,
    }) => {
      const note = redact(row.note);
      const identifier = redact(row.identifier);
      const url = redact(row.url);
      if (before === after && body === row.body && note === row.note
        && identifier === row.identifier && url === row.url) return;
      file.query('UPDATE ticket SET key=?,body=?,note=?,identifier=?,url=? WHERE key=?')
        .run(after, body, note, identifier, url, before);
    });
    observations.forEach(({ key: before }) => {
      const after = keys.get(before) ?? before;
      if (before !== after) file.query('UPDATE ticket_observation SET key=? WHERE key=?').run(after, before);
    });
  }
}

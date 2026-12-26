import { EventEmitter } from 'node:events';
// PGlite is a test database. It stays a devDependency.
// eslint-disable-next-line import/no-extraneous-dependencies
import { PGlite } from '@electric-sql/pglite';
import pg from 'pg';
import { Sequelize } from 'sequelize';

export const dryRunDatabaseUrl = 'postgres://pglite:pglite@127.0.0.1:5432/pglite';

export function splitSql(text: string): string[] {
  const statements: string[] = [];
  let current = '';
  let index = 0;
  let dollar: string | null = null;
  // A semicolon inside a single-quoted literal (a doubled quote toggles twice) is text.
  let quoted = false;
  while (index < text.length) {
    let tag: string | undefined;
    if (!dollar && text[index] === "'") {
      quoted = !quoted;
    }
    if (!dollar && !quoted) {
      const match = text.slice(index).match(/^\$[A-Za-z0-9_]*\$/u);
      tag = match === null ? undefined : match[0];
    }
    if (tag) {
      dollar = tag;
      current += tag;
      index += tag.length;
    } else if (dollar && text.startsWith(dollar, index)) {
      current += dollar;
      index += dollar.length;
      dollar = null;
    } else if (!dollar && !quoted && text[index] === ';') {
      const statement = current.trim();
      if (statement.length > 0) {
        statements.push(statement);
      }
      current = '';
      index += 1;
    } else {
      current += text[index] ?? '';
      index += 1;
    }
  }
  const tail = current.trim();
  if (tail.length > 0) {
    statements.push(tail);
  }
  return statements;
}

export async function dryRunDatabase(): Promise<Sequelize> {
  const database = new PGlite();

  class Client extends EventEmitter {
    connection: EventEmitter;

    constructor() {
      super();
      this.connection = new EventEmitter();
    }

    connect(callback: (error?: unknown) => void): void {
      this.connection.emit('connect');
      callback();
    }

    query(
      queryText: string | { text: string },
      valuesOrCallback?: unknown[] | ((error: unknown, result?: unknown) => void),
      callback?: (error: unknown, result?: unknown) => void,
    ): Promise<unknown> {
      if (!this.connection) {
        throw new Error('Client is closed');
      }
      const text = typeof queryText === 'string' ? queryText : queryText.text;
      const values = typeof valuesOrCallback === 'function' ? undefined : valuesOrCallback;
      const done = typeof valuesOrCallback === 'function' ? valuesOrCallback : callback;
      const bound = Array.isArray(values) ? values : [];
      const statements = bound.length === 0 ? splitSql(text) : [text];
      const asPg = (value: unknown): unknown => {
        if (!Array.isArray(value)) {
          return value;
        }
        const inner = value.map((item) => {
          if (item === null) {
            return 'NULL';
          }
          const written = String(asPg(item));
          // PostgreSQL quotes an element that the literal could not hold as it is.
          return Array.isArray(item) || !/^$|^null$|[\s,"{}\\]/iu.test(written)
            ? written
            : `"${written.replace(/["\\]/gu, '\\$&')}"`;
        }).join(',');
        return `{${inner}}`;
      };
      const promise = statements.reduce(async (previous, statement) => {
        await previous;
        const result = await database.query(statement, bound.length === 0 ? [] : bound);
        const rawRows = result.rows as Record<string, unknown>[];
        const rows = rawRows.map((row) => Object.fromEntries(
          Object.entries(row).map(([key, value]) => [key, asPg(value)]),
        ));
        return {
          rows,
          rowCount: result.affectedRows ?? rows.length,
          command: 'SELECT',
          fields: result.fields ?? [],
          oid: null,
        };
      }, Promise.resolve({
        rows: [] as Record<string, unknown>[],
        rowCount: 0,
        command: 'SELECT',
        fields: [] as unknown[],
        oid: null as null,
      }));
      if (typeof done === 'function') {
        promise.then((result) => done(null, result), (error: unknown) => done(error));
      }
      return promise;
    }

    end(callback?: () => void): void {
      this.connection.removeAllListeners();
      if (callback) {
        callback();
      }
    }
  }

  return new Sequelize(dryRunDatabaseUrl, {
    dialect: 'postgres',
    dialectModule: { ...pg, Client, Pool: Client },
    logging: false,
  });
}

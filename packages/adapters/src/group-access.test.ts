import { EventEmitter } from 'node:events';
import { PGlite } from '@electric-sql/pglite';
import pg from 'pg';
import { Sequelize } from 'sequelize';
import {
  describe, expect, it,
} from 'vitest';
import { findInventoryItem, withGroup } from './group-access';
import { migrateDown, migrateUp } from './migrate';

const migrationsDirectory = new URL('../migrations/', import.meta.url);
const groupA = '11111111-1111-4111-8111-111111111111';
const groupB = '22222222-2222-4222-8222-222222222222';
const itemA = '33333333-3333-4333-8333-333333333333';

async function dryRunDatabase(): Promise<Sequelize> {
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
      const statements = bound.length === 0
        ? text.split(';').map((statement) => statement.trim()).filter(Boolean)
        : [text];
      const asPg = (value: unknown): unknown => {
        if (!Array.isArray(value)) {
          return value;
        }
        const inner = value.map((item) => {
          if (item === null) {
            return 'NULL';
          }
          return String(asPg(item));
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

  return new Sequelize('postgres://pglite:pglite@127.0.0.1:5432/pglite', {
    dialect: 'postgres',
    dialectModule: { ...pg, Client, Pool: Client },
    logging: false,
  });
}

describe('group row-level security', () => {
  it('returns not found when another group asks for the item', async () => {
    const sequelize = await dryRunDatabase();
    try {
      await migrateUp(sequelize, migrationsDirectory);
      await withGroup(sequelize, groupA, (transaction) => sequelize.query(
        'INSERT INTO inventory_items (id, group_id) VALUES (:id, :groupId)',
        { replacements: { id: itemA, groupId: groupA }, transaction },
      ));

      await expect(findInventoryItem(sequelize, groupB, itemA)).resolves.toEqual({
        status: 'not found',
      });
      const hiddenWithoutDomainFilter = await withGroup(sequelize, groupB, async (transaction) => {
        const [rows] = await sequelize.query(
          'SELECT id FROM inventory_items WHERE id = :id',
          { replacements: { id: itemA }, transaction },
        );
        return rows;
      });
      expect(hiddenWithoutDomainFilter).toEqual([]);
      await expect(findInventoryItem(sequelize, groupA, itemA)).resolves.toEqual({
        status: 'found',
        value: { id: itemA },
      });

      await migrateDown(sequelize, migrationsDirectory);
    } finally {
      await sequelize.close();
    }
  });
});

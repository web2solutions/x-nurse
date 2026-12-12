import { AuditQuery, type OperatorContext } from '@x-nurse/application';
import type { Sequelize } from 'sequelize';
import {
  afterEach, beforeEach, describe, expect, it,
} from 'bun:test';
import { dryRunDatabase } from './dry-run-database';
import { migrateUp, migrationsDirectory } from './migrate';
import PostgresAuditStore from './postgres-audit-store';

const adminId = '00000000-0000-4000-8000-0000000000a1';
const editorId = '00000000-0000-4000-8000-0000000000a2';

const admin: OperatorContext = { operatorId: adminId, roles: ['super admin'], origin: 'test' };
const editor: OperatorContext = { operatorId: editorId, roles: ['catalog editor'], origin: 'test' };

const now = new Date('2026-12-07T12:00:00Z');

/** Seeds two operators and one audit row per (operator, day), straight as the migration owner. */
async function seed(database: Sequelize): Promise<void> {
  await database.query(
    `INSERT INTO operators (id, email, password_hash, roles) VALUES
     ('${adminId}', 'root@example.com', 'hash', ARRAY['super admin']),
     ('${editorId}', 'editor@example.com', 'hash', ARRAY['catalog editor'])`,
  );
  const rows = [
    ['10000000-0000-4000-8000-000000000001', adminId, 'operator_sign_in', adminId, '2026-12-05T09:00:00Z'],
    ['10000000-0000-4000-8000-000000000002', editorId, 'operator_sign_in', editorId, '2026-12-06T10:00:00Z'],
    ['10000000-0000-4000-8000-000000000003', editorId, 'catalog:read', 'products', '2026-12-06T10:01:00Z'],
    ['10000000-0000-4000-8000-000000000004', editorId, 'catalog:write', 'product:bpc-157:publish', '2026-12-07T11:00:00Z'],
  ];
  await rows.reduce(async (previous, [id, operator, action, target, at]) => {
    await previous;
    await database.query(
      `INSERT INTO audit_events (id, operator_id, roles, action, target, before_values, after_values,
         occurred_at, origin, result, correlation_id)
       VALUES (:id, :operator, '["catalog editor"]', :action, :target, NULL, NULL, :at, 'test',
         'allowed', :id)`,
      {
        replacements: {
          id, operator, action, target, at,
        },
      },
    );
  }, Promise.resolve());
}

describe('audit query on Postgres (003/FR-018, AC-018.1)', () => {
  let database: Sequelize;
  let query: AuditQuery;

  beforeEach(async () => {
    database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    await seed(database);
    query = new AuditQuery(new PostgresAuditStore(database), { now: () => now });
  }, 60_000);

  afterEach(async () => {
    await database.close();
  });

  it('filters by operator, so only that operator appears (AC-018.1), and resolves its email', async () => {
    const result = await query.entries(admin, { page: 1, pageSize: 25, operator: 'editor@' });
    if (result.status !== 'ok') throw new Error('expected rows');
    expect(result.value.total).toBe(3);
    expect(result.value.entries.every((row) => row.operatorId === editorId)).toBe(true);
    expect(result.value.entries[0]).toMatchObject({
      operatorEmail: 'editor@example.com',
      action: 'catalog:write',
      target: 'product:bpc-157:publish',
      result: 'allowed',
      roles: ['catalog editor'],
    });
    // Newest first.
    expect(result.value.entries.map((row) => row.action)).toEqual([
      'catalog:write', 'catalog:read', 'operator_sign_in',
    ]);
  });

  it('filters by action, target, and period', async () => {
    const byAction = await query.entries(admin, { page: 1, pageSize: 25, action: 'catalog:' });
    if (byAction.status !== 'ok') throw new Error('expected rows');
    expect(byAction.value.entries.map((row) => row.action)).toEqual(['catalog:write', 'catalog:read']);

    const byTarget = await query.entries(admin, { page: 1, pageSize: 25, target: 'bpc-157' });
    if (byTarget.status !== 'ok') throw new Error('expected rows');
    expect(byTarget.value.entries).toHaveLength(1);

    const byPeriod = await query.entries(admin, {
      page: 1,
      pageSize: 25,
      from: new Date('2026-12-06T00:00:00Z'),
      to: new Date('2026-12-07T00:00:00Z'),
    });
    if (byPeriod.status !== 'ok') throw new Error('expected rows');
    expect(byPeriod.value.entries.map((row) => row.action)).toEqual(['catalog:read', 'operator_sign_in']);
  });

  it('leaves out allowed reads but keeps changes and refused reads when asked for changes only', async () => {
    await database.query(
      `INSERT INTO audit_events (id, operator_id, roles, action, target, before_values, after_values,
         occurred_at, origin, result, correlation_id)
       VALUES ('10000000-0000-4000-8000-000000000005', '${editorId}', '["catalog editor"]',
         'audit:read-all', 'audit', NULL, NULL, '2026-12-07T11:30:00Z', 'test', 'rejected',
         '10000000-0000-4000-8000-000000000005')`,
    );
    const result = await query.entries(admin, {
      page: 1, pageSize: 25, changesOnly: true,
    });
    if (result.status !== 'ok') throw new Error('expected rows');
    expect(result.value.entries.map((row) => `${row.action} ${row.result}`)).toEqual([
      'audit:read-all rejected',
      'catalog:write allowed',
      'operator_sign_in allowed',
      'operator_sign_in allowed',
    ]);
    expect(result.value.total).toBe(4);
  });

  it('treats LIKE wildcards of a typed filter literally', async () => {
    const result = await query.entries(admin, { page: 1, pageSize: 25, target: '100%' });
    if (result.status !== 'ok') throw new Error('expected rows');
    expect(result.value.total).toBe(0);
  });

  it('paginates with a total for the whole filter', async () => {
    const store = new PostgresAuditStore(database);
    const first = await store.search({ limit: 3, offset: 0 });
    expect(first.total).toBe(4);
    expect(first.entries).toHaveLength(3);
    const second = await store.search({ limit: 3, offset: 3 });
    expect(second.entries.map((row) => row.action)).toEqual(['operator_sign_in']);
  });

  it('shows a non-admin only its own rows, and audits the query itself', async () => {
    const result = await query.entries(editor, { page: 1, pageSize: 25 });
    if (result.status !== 'ok') throw new Error('expected rows');
    expect(result.value.entries.every((row) => row.operatorId === editorId)).toBe(true);
    const [rows] = await database.query(
      "SELECT action, result FROM audit_events WHERE action LIKE 'audit:read%' ORDER BY action",
    );
    expect(rows).toEqual([{ action: 'audit:read-own', result: 'allowed' }]);
  });
});

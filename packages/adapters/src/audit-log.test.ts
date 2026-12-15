import { describe, expect, it } from 'bun:test';
import { dryRunDatabase } from './dry-run-database';
import { insertAuditEvent } from './audit-log';
import { migrateDown, migrateUp } from './migrate';

const migrationsDirectory = new URL('../migrations/', import.meta.url);
const eventId = '99999999-9999-4999-8999-999999999999';
const auditColumns = [
  'action',
  'after_values',
  'before_values',
  'correlation_id',
  'id',
  'justification',
  'occurred_at',
  'operator_id',
  'origin',
  'result',
  'roles',
  'target',
];

describe('audit events', () => {
  it('rejects an update and stores no health, password, or token', async () => {
    const sequelize = await dryRunDatabase();
    try {
      await migrateUp(sequelize, migrationsDirectory);
      await insertAuditEvent(sequelize, {
        id: eventId,
        operatorId: 'operator-1',
        roles: ['support'],
        action: 'catalog:write',
        target: 'product-1',
        before: { halfLife: '2 h', healthNotes: 'private note' },
        after: { halfLife: '3 h', password: 'secret-value', token: 'raw-token' },
        at: new Date('2026-11-29T12:00:00.000Z'),
        from: '203.0.113.5',
        result: 'rejected',
        correlationId: 'corr-1',
      });
      await insertAuditEvent(sequelize, {
        id: '88888888-8888-4888-8888-888888888888',
        operatorId: 'operator-1',
        roles: ['support'],
        action: 'catalog:read',
        target: 'product-1',
        before: null,
        after: null,
        at: new Date('2026-11-29T12:00:00.000Z'),
        from: '203.0.113.5',
        result: 'allowed',
        correlationId: 'corr-2',
      });

      await expect(sequelize.query(
        'UPDATE audit_events SET result = :result WHERE id = :id',
        { replacements: { result: 'tampered', id: eventId } },
      )).rejects.toThrow('audit rows are append-only');
      await expect(sequelize.query(
        'DELETE FROM audit_events WHERE id = :id',
        { replacements: { id: eventId } },
      )).rejects.toThrow('audit rows are append-only');

      const [stored] = await sequelize.query(
        `SELECT result, before_values, after_values, correlation_id
         FROM audit_events WHERE id = :id`,
        { replacements: { id: eventId } },
      );
      expect(stored).toEqual([{
        result: 'rejected',
        before_values: '{"halfLife":"2 h"}',
        after_values: '{"halfLife":"3 h"}',
        correlation_id: 'corr-1',
      }]);
      const [columns] = await sequelize.query(
        `SELECT column_name FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'audit_events'`,
      );
      expect((columns as { column_name: string }[]).map((column) => column.column_name).sort())
        .toEqual(auditColumns);
      await migrateDown(sequelize, migrationsDirectory);
    } finally {
      await sequelize.close();
    }
  });
});

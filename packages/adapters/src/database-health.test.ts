import { describe, expect, it } from 'vitest';
import DatabaseHealth from './database-health';
import { dryRunDatabase } from './dry-run-database';
import { migrateDown, migrateUp } from './migrate';

const migrationsDirectory = new URL('../migrations/', import.meta.url);

describe('database health', { timeout: 120_000 }, () => {
  it('reports unmigrated until a migration is applied, then ok', async () => {
    const sequelize = await dryRunDatabase();
    try {
      await expect(new DatabaseHealth(sequelize).check()).resolves.toEqual({ database: 'unmigrated' });
      await migrateUp(sequelize, migrationsDirectory);
      await expect(new DatabaseHealth(sequelize).check()).resolves.toEqual({ database: 'ok' });
      await migrateDown(sequelize, migrationsDirectory);
      await expect(new DatabaseHealth(sequelize).check()).resolves.toEqual({ database: 'unmigrated' });
    } finally {
      await sequelize.close();
    }
  });

  it('reports the database as unavailable when the query fails', async () => {
    const sequelize = await dryRunDatabase();
    await sequelize.close();
    await expect(new DatabaseHealth(sequelize).check()).resolves.toEqual({
      database: 'unavailable',
    });
  });
});

describe('audit privileges', { timeout: 120_000 }, () => {
  it('keeps operator audit rows away from the customer role', async () => {
    const sequelize = await dryRunDatabase();
    try {
      await migrateUp(sequelize, migrationsDirectory);
      const [rows] = await sequelize.query(`
        SELECT
          has_table_privilege('app_customer', 'audit_events', 'SELECT') AS customer_reads,
          has_table_privilege('app_customer', 'audit_events', 'INSERT') AS customer_writes,
          has_table_privilege('app_operator', 'audit_events', 'SELECT') AS operator_reads,
          has_table_privilege('app_operator', 'audit_events', 'INSERT') AS operator_writes
      `);
      expect(rows).toEqual([{
        customer_reads: false,
        customer_writes: true,
        operator_reads: true,
        operator_writes: true,
      }]);
      await migrateDown(sequelize, migrationsDirectory);
    } finally {
      await sequelize.close();
    }
  });
});

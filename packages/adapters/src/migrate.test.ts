import {
  describe, expect, it,
} from 'bun:test';
import { dryRunDatabase as pgliteDatabase } from './dry-run-database';
import { createSequelize, migrateDown, migrateUp } from './migrate';
import { runMigrateCli } from './migrate-cli';

const sampleDirectory = new URL('../migrations-sample/', import.meta.url);

describe('migration pipeline', () => {
  it('uses Postgres when the pipeline is given a database url', async () => {
    const sequelize = createSequelize('postgres://pipeline:pipeline@127.0.0.1:1/x_nurse');
    expect(sequelize.getDialect()).toBe('postgres');
    await sequelize.close();
  });

  it('caps the pool of a server that stays up (035/T-035)', async () => {
    const url = 'postgres://pipeline:pipeline@127.0.0.1:1/x_nurse';
    [0, -1, 1.5].forEach((max) => {
      expect(() => createSequelize(url, { max })).toThrow('pool max');
    });
    const sequelize = createSequelize(url, { max: 3 });
    const { pool } = sequelize.connectionManager as unknown as { pool: { maxSize: number } };
    expect(pool.maxSize).toBe(3);
    await sequelize.close();
  });

  it('applies and rolls back the sample migration', async () => {
    const sequelize = await pgliteDatabase();
    const probe = 'migration_probe';
    try {
      await migrateUp(sequelize, sampleDirectory);
      const afterUp = await sequelize.getQueryInterface().showAllTables();
      expect(afterUp).toContain(probe);

      await migrateDown(sequelize, sampleDirectory);
      const afterDown = await sequelize.getQueryInterface().showAllTables();
      expect(afterDown).not.toContain(probe);
    } finally {
      await sequelize.close();
    }
  });

  it('refuses to migrate without a database url and applies the folder the pipeline owns', async () => {
    await expect(runMigrateCli({}, undefined, () => {
      throw new Error('must not open');
    })).rejects.toThrow('MIGRATION_DATABASE_URL is required');

    const owner = { MIGRATION_DATABASE_URL: 'postgres://pipeline/x-nurse' };
    await expect(runMigrateCli(owner, undefined, () => {
      throw new Error('must not open');
    })).rejects.toThrow('DATABASE_URL is required to migrate up');
    const up = await pgliteDatabase();
    await runMigrateCli(
      { ...owner, DATABASE_URL: 'postgres://xnurse_api:api-password-long@h/x-nurse' },
      undefined,
      () => up,
    );
    const down = await pgliteDatabase();
    await migrateUp(down, new URL('../migrations/', import.meta.url));
    await runMigrateCli(owner, 'down', () => down);
  });
});

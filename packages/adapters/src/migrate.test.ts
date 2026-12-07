import { newDb } from 'pg-mem';
import { Sequelize } from 'sequelize';
import {
  describe, expect, it,
} from 'vitest';
import { dryRunDatabase as pgliteDatabase } from './dry-run-database';
import { createSequelize, migrateDown, migrateUp } from './migrate';
import { runMigrateCli } from './migrate-cli';

const sampleDirectory = new URL('../migrations-sample/', import.meta.url);

function dryRunDatabase(): Sequelize {
  const database = newDb();
  return new Sequelize('postgres://dry-run:dry-run@127.0.0.1:5432/dry_run', {
    dialect: 'postgres',
    dialectModule: database.adapters.createPg(),
    logging: false,
  });
}

describe('migration pipeline', { timeout: 120_000 }, () => {
  it('uses Postgres when the pipeline is given a database url', async () => {
    const sequelize = createSequelize('postgres://pipeline:pipeline@127.0.0.1:1/x_nurse');
    expect(sequelize.getDialect()).toBe('postgres');
    await sequelize.close();
  });

  it('applies and rolls back the sample migration', async () => {
    const sequelize = dryRunDatabase();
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

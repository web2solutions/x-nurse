import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'bun:test';
import { randomUUID } from 'node:crypto';
import type { QueryInterface, Sequelize } from 'sequelize';
import { SequelizeStorage, Umzug } from 'umzug';
import { dryRunDatabase } from './dry-run-database';
import HealthFieldVault from './health-field-vault';
import { migrateUp, migrationsDirectory } from './migrate';
import PostgresAttendanceStore from './postgres-attendance-store';

const groupId = '11111111-1111-4111-8111-111111111111';
const patientId = '33333333-3333-4333-8333-333333333333';
const operatorId = '77777777-7777-4777-8777-777777777777';
const approvedMigration = '20261229100000-approved-023.cjs';

function migrator(sequelize: Sequelize): Umzug<QueryInterface> {
  return new Umzug({
    migrations: {
      glob: ['*.cjs', { cwd: fileURLToPath(migrationsDirectory) }],
    },
    context: sequelize.getQueryInterface(),
    storage: new SequelizeStorage({ sequelize }),
    logger: undefined,
  });
}

async function columnExists(database: Sequelize, column: string): Promise<boolean> {
  const [rows] = await database.query(
    `SELECT column_name FROM information_schema.columns
     WHERE table_name = 'attendance_signals' AND column_name = :column`,
    { replacements: { column } },
  );
  return (rows as { column_name: string }[]).length > 0;
}

async function migrationApplied(database: Sequelize, name: string): Promise<boolean> {
  const [rows] = await database.query(
    'SELECT name FROM "SequelizeMeta" WHERE name = :name',
    { replacements: { name } },
  );
  return (rows as { name: string }[]).length === 1;
}

async function rollbackMigrationsAfter(
  database: Sequelize,
  migrationName: string,
): Promise<void> {
  const steps = migrator(database);
  const executed = await steps.executed();
  const index = executed.findIndex((migration) => migration.name === migrationName);
  if (index < 0) {
    throw new Error(`migration ${migrationName} is not applied`);
  }
  const laterCount = executed.length - 1 - index;
  if (laterCount === 0) {
    return;
  }
  await steps.down({ step: laterCount });
}

describe('approved-023 rollback (002/NFR-008, XNU-282)', () => {
  it('rolls a database with no operator attendance back and forward', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    try {
      const steps = migrator(database);
      await rollbackMigrationsAfter(database, approvedMigration);
      await steps.down({ step: 1 });
      expect(await columnExists(database, 'sender_operator_id')).toBe(false);
      expect(await migrationApplied(database, approvedMigration)).toBe(false);
      await steps.up();
      expect(await columnExists(database, 'sender_operator_id')).toBe(true);
      expect(await migrationApplied(database, approvedMigration)).toBe(true);
    } finally {
      await database.close();
    }
  });

  it('refuses rollback before dropping operator attendance history', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    const attendanceId = randomUUID();
    const foodId = randomUUID();
    try {
      await database.query(
        'INSERT INTO groups (id, group_id) VALUES (:groupId, :groupId)',
        { replacements: { groupId } },
      );
      await database.query(
        `INSERT INTO accounts (id, group_id, email, time_zone, email_confirmed_at)
         VALUES (:patientId, :groupId, 'pac@example.com', 'America/Sao_Paulo', now())`,
        { replacements: { patientId, groupId } },
      );
      await database.query(
        `INSERT INTO operators (id, email, password_hash, roles)
         VALUES (:operatorId, 'op@example.com', 'hash', ARRAY['support']::text[])`,
        { replacements: { operatorId } },
      );
      await database.query(
        "INSERT INTO foods (id, name_pt, category) VALUES (:foodId, 'Arroz', 'Grãos')",
        { replacements: { foodId } },
      );
      await database.query(
        `INSERT INTO food_ingredient_scientific_names
           (food_id, ingredient, scientific_name, source)
         VALUES (:foodId, 'arroz', 'Oryza sativa', 'Kew Plants of the World')`,
        { replacements: { foodId } },
      );
      const vault = new HealthFieldVault({ k1: Buffer.alloc(32, 7) });
      const store = new PostgresAttendanceStore(database, vault);
      expect(await store.createForOperator(operatorId, patientId, 'kyc', attendanceId))
        .toBe(true);
      await store.consentForOperator(operatorId, attendanceId);
      await store.consent(patientId, attendanceId);
      await store.addSignalForOperator(operatorId, attendanceId, {
        id: randomUUID(),
        senderAccountId: operatorId,
        kind: 'offer',
        payload: '{"type":"offer"}',
      });
      expect(await store.saveRecordingForOperator(operatorId, attendanceId, 'dGVzdGU='))
        .toBe(true);

      const steps = migrator(database);
      await rollbackMigrationsAfter(database, approvedMigration);
      await expect(steps.down({ step: 1 })).rejects.toThrow(
        'approved-023 rollback refused: operator attendance history cannot be represented by the previous schema',
      );

      expect(await columnExists(database, 'sender_operator_id')).toBe(true);
      expect(await migrationApplied(database, approvedMigration)).toBe(true);
      const [recordings] = await database.query(
        'SELECT recording_sealed FROM attendances WHERE id = :attendanceId',
        { replacements: { attendanceId } },
      ) as [{ recording_sealed: string | null }[], unknown];
      expect(recordings[0]?.recording_sealed).toBeTruthy();
      const [names] = await database.query(
        `SELECT scientific_name FROM food_ingredient_scientific_names
         WHERE food_id = :foodId`,
        { replacements: { foodId } },
      ) as [{ scientific_name: string }[], unknown];
      expect(names[0]?.scientific_name).toBe('Oryza sativa');
      const [policies] = await database.query(
        "SELECT policyname FROM pg_policies WHERE policyname = 'attendances_operator'",
      ) as [{ policyname: string }[], unknown];
      expect(policies).toHaveLength(1);
    } finally {
      await database.close();
    }
  });
});

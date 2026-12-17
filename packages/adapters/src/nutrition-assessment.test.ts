import { createRequire } from 'node:module';
import {
  afterEach, beforeEach, describe, expect, it,
} from 'bun:test';
import type { QueryInterface, Sequelize } from 'sequelize';
import { dryRunDatabase } from './dry-run-database';
import { withAccount } from './group-access';
import HealthFieldVault from './health-field-vault';
import { migrateUp, migrationsDirectory } from './migrate';
import PostgresAssessmentStore from './postgres-assessment-store';

type Migration = {
  up(input: { context: QueryInterface }): Promise<void>;
  down(input: { context: QueryInterface }): Promise<void>;
};

const migration = createRequire(import.meta.url)(
  '../migrations/20261218110000-nutrition-assessment.cjs',
) as Migration;

const group = '11111111-1111-4111-8111-111111111111';
const memberA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const memberB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const answers = {
  history: 'Gastrite tratada', allergies: 'Amendoim', restrictions: '', routine: 'Treino às 18h', reason: 'Mais energia',
};

describe('nutrition assessment (014/FR-040, FR-048)', () => {
  let database: Sequelize;
  let store: PostgresAssessmentStore;

  beforeEach(async () => {
    database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    await database.query(`INSERT INTO groups (id, group_id) VALUES ('${group}', '${group}')`);
    await database.query(
      `INSERT INTO accounts (id, group_id, email, time_zone, email_confirmed_at) VALUES
         ('${memberA}', '${group}', 'a@example.com', 'UTC', now()),
         ('${memberB}', '${group}', 'b@example.com', 'UTC', now())`,
    );
    const vault = new HealthFieldVault({ k1: Buffer.alloc(32, 7) });
    store = new PostgresAssessmentStore(database, vault);
  }, 60_000);

  afterEach(async () => {
    await database.close();
  });

  it('keeps one sealed assessment for each account and deletes it on request', async () => {
    expect(await store.read(memberA)).toBeNull();
    await store.save(memberA, answers, '2026-12-16');
    await store.save(memberA, { ...answers, restrictions: 'Sem lactose' }, '2026-12-17');
    expect(await store.read(memberA)).toEqual({
      ...answers, restrictions: 'Sem lactose', updatedOn: '2026-12-17',
    });
    const [rows] = await database.query('SELECT answers_sealed FROM nutrition_assessments');
    expect(rows).toHaveLength(1);
    expect((rows as { answers_sealed: string }[])[0]!.answers_sealed).toMatch(/^v1\./u);
    expect(JSON.stringify(rows)).not.toMatch(/Gastrite|Amendoim|lactose/u);

    expect(await store.read(memberB)).toBeNull();
    await store.purge(memberB);
    expect(await store.read(memberA)).not.toBeNull();
    await store.purge(memberA);
    expect(await store.read(memberA)).toBeNull();
  });

  it('refuses a row of another account and every operator', async () => {
    await expect(withAccount(database, memberB, (transaction) => database.query(
      `INSERT INTO nutrition_assessments (account_id, answers_sealed, updated_on)
       VALUES ('${memberA}', 'v1.x', '2026-12-17')`,
      { transaction },
    ))).rejects.toThrow(/row-level security/u);
    await expect(database.transaction(async (transaction) => {
      await database.query('SET LOCAL ROLE app_operator', { transaction });
      await database.query('SELECT account_id FROM nutrition_assessments', { transaction });
    })).rejects.toThrow(/permission denied/u);
  });

  it('undoes and applies itself again', async () => {
    const context = database.getQueryInterface();
    await migration.down({ context });
    await expect(database.query('SELECT 1 FROM nutrition_assessments')).rejects.toThrow(/does not exist/u);
    await migration.up({ context });
    expect(await store.read(memberA)).toBeNull();
  });
});

import type { Sequelize, Transaction } from 'sequelize';
import {
  afterEach, beforeEach, describe, expect, it,
} from 'vitest';
import { dryRunDatabase } from './dry-run-database';
import { withAccount } from './group-access';
import { migrateDown, migrateUp, migrationsDirectory } from './migrate';

const groupA = '11111111-1111-4111-8111-111111111111';
const groupB = '22222222-2222-4222-8222-222222222222';
const memberA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const memberB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const memberC = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const foodId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

async function seedAccounts(sequelize: Sequelize): Promise<void> {
  await sequelize.query(
    'INSERT INTO groups (id, group_id) VALUES (:groupA, :groupA), (:groupB, :groupB)',
    { replacements: { groupA, groupB } },
  );
  await sequelize.query(
    `INSERT INTO accounts (id, group_id, email, time_zone, email_confirmed_at)
     VALUES
       (:memberA, :groupA, 'a@example.com', 'America/Sao_Paulo', now()),
       (:memberB, :groupA, 'b@example.com', 'America/Sao_Paulo', now()),
       (:memberC, :groupB, 'c@example.com', 'UTC', now())`,
    {
      replacements: {
        memberA, memberB, memberC, groupA, groupB,
      },
    },
  );
  await sequelize.query(
    'INSERT INTO foods (id, name_pt, category) VALUES (:foodId, \'Arroz\', \'Grãos\')',
    { replacements: { foodId } },
  );
}

async function rows(
  sequelize: Sequelize,
  transaction: Transaction,
  sql: string,
): Promise<unknown[]> {
  const [found] = await sequelize.query(sql, { transaction });
  return found as unknown[];
}

async function seedMemberRows(database: Sequelize): Promise<void> {
  await withAccount(database, memberA, async (transaction) => {
    await database.query(
      `INSERT INTO diary_entries (id, account_id, local_day, food_id, grams, nutrients)
       VALUES (:id, :account, '2026-12-07', :foodId, 150, '{"calories": 195}')`,
      {
        replacements: {
          id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', account: memberA, foodId,
        },
        transaction,
      },
    );
    await database.query(
      `INSERT INTO nutrition_settings
         (account_id, factor, factor_edited, goal, adjustment_kcal, protein_rate_per_kg,
          fat_share)
       VALUES (:account, 1.2, false, 'maintain', 0, 1.8, 0.3)`,
      { replacements: { account: memberA }, transaction },
    );
    await database.query(
      `INSERT INTO measurements (account_id, local_day, waist_cm)
       VALUES (:account, '2026-12-07', 84.5)`,
      { replacements: { account: memberA }, transaction },
    );
    await database.query(
      `INSERT INTO member_profiles (account_id, biological_sex, birth_day, height_cm, activity)
       VALUES (:account, 'male', '1996-01-15', 180, 'sedentary')`,
      { replacements: { account: memberA }, transaction },
    );
  });
}

describe('nutrition migration (008/T-101, FR-015, NFR-001)', () => {
  let database: Sequelize;

  beforeEach(async () => {
    database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    await seedAccounts(database);
  }, 60_000);

  afterEach(async () => {
    await database.close();
  });

  it('hides member A rows from member B under the account policy', async () => {
    await seedMemberRows(database);
    const tables = ['diary_entries', 'nutrition_settings', 'measurements', 'member_profiles'];
    await tables.reduce(async (previous, table) => {
      await previous;
      const visibleToA = await withAccount(database, memberA, (transaction) => rows(database, transaction, `SELECT account_id FROM ${table}`));
      expect(visibleToA).toHaveLength(1);
      const hiddenFromB = await withAccount(database, memberB, (transaction) => rows(database, transaction, `SELECT account_id FROM ${table}`));
      expect(hiddenFromB).toEqual([]);
      const hiddenFromOtherGroup = await withAccount(database, memberC, (transaction) => rows(database, transaction, `SELECT account_id FROM ${table}`));
      expect(hiddenFromOtherGroup).toEqual([]);
    }, Promise.resolve());
  });

  it('never leaks a diary row to the group member, even with the share flag on', async () => {
    await seedMemberRows(database);
    // The owner read goes through the route's share-flag check (007/FR-011 pattern);
    // raw access as the other member stays empty either way, so the database never
    // leaks on its own (008/NFR-001).
    await withAccount(database, memberA, (transaction) => database.query(
      'INSERT INTO training_preferences (account_id, share_with_owner) VALUES (:account, true)',
      { replacements: { account: memberA }, transaction },
    ));
    const hiddenFromB = await withAccount(database, memberB, (transaction) => rows(database, transaction, 'SELECT id FROM diary_entries'));
    expect(hiddenFromB).toEqual([]);
  });

  it('gives the operator no privilege on the member tables (008/AC-016.2)', async () => {
    await seedMemberRows(database);
    await expect(database.transaction(async (transaction) => {
      await database.query('SET LOCAL ROLE app_operator', { transaction });
      await rows(database, transaction, 'SELECT id FROM diary_entries');
    })).rejects.toThrow(/permission denied/u);
    await expect(database.transaction(async (transaction) => {
      await database.query('SET LOCAL ROLE app_operator', { transaction });
      await rows(database, transaction, 'SELECT account_id FROM measurements');
    })).rejects.toThrow(/permission denied/u);
  });

  it('hides retired foods from members and the public, but not from the operator', async () => {
    await database.query('UPDATE foods SET retired = true WHERE id = :foodId', { replacements: { foodId } });
    await database.transaction(async (transaction) => {
      await database.query('SET LOCAL ROLE app_customer', { transaction });
      expect(await rows(database, transaction, 'SELECT id FROM foods')).toEqual([]);
    });
    await database.transaction(async (transaction) => {
      await database.query('SET LOCAL ROLE app_public', { transaction });
      expect(await rows(database, transaction, 'SELECT id FROM foods')).toEqual([]);
    });
    await database.transaction(async (transaction) => {
      await database.query('SET LOCAL ROLE app_operator', { transaction });
      expect(await rows(database, transaction, 'SELECT id FROM foods')).toHaveLength(1);
    });
  });

  it('undoes the migration', async () => {
    await migrateDown(database, migrationsDirectory);
    const [found] = await database.query(
      `SELECT tablename FROM pg_tables
       WHERE tablename IN ('foods', 'diary_entries', 'nutrition_settings', 'measurements')`,
    );
    expect(found).toEqual([]);
  });
});

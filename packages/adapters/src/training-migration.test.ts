import type { Sequelize, Transaction } from 'sequelize';
import {
  afterEach, beforeEach, describe, expect, it,
} from 'bun:test';
import { dryRunDatabase } from './dry-run-database';
import { withAccount } from './group-access';
import { migrateDown, migrateUp, migrationsDirectory } from './migrate';

const groupA = '11111111-1111-4111-8111-111111111111';
const groupB = '22222222-2222-4222-8222-222222222222';
const memberA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const memberB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const memberC = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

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
       (:memberC, :groupB, 'c@example.com', 'America/Sao_Paulo', now())`,
    {
      replacements: {
        memberA, memberB, memberC, groupA, groupB,
      },
    },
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

describe('training migration (007/T-101, FR-011, NFR-001)', () => {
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
    await withAccount(database, memberA, async (transaction) => {
      await database.query(
        'INSERT INTO routines (id, account_id, title) VALUES (:id, :account, \'Base\')',
        { replacements: { id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', account: memberA }, transaction },
      );
      await database.query(
        `INSERT INTO weight_records (account_id, local_day, weight_kg)
         VALUES (:account, '2026-12-07', 82.5)`,
        { replacements: { account: memberA }, transaction },
      );
    });

    const visibleToA = await withAccount(database, memberA, (transaction) => rows(database, transaction, 'SELECT id FROM routines'));
    expect(visibleToA).toHaveLength(1);

    const hiddenFromB = await withAccount(database, memberB, (transaction) => rows(database, transaction, 'SELECT id FROM routines'));
    expect(hiddenFromB).toEqual([]);
    const weightsHiddenFromB = await withAccount(database, memberB, (transaction) => rows(database, transaction, 'SELECT account_id FROM weight_records'));
    expect(weightsHiddenFromB).toEqual([]);
    const hiddenFromOtherGroup = await withAccount(database, memberC, (transaction) => rows(database, transaction, 'SELECT id FROM routines'));
    expect(hiddenFromOtherGroup).toEqual([]);
  });

  it('shows a post to an accepted follower and to nobody else', async () => {
    const sessionId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
    await withAccount(database, memberA, async (transaction) => {
      await database.query(
        `INSERT INTO session_posts (id, author_id, session_id, local_day, lines)
         VALUES (:id, :author, :session, '2026-12-07', '[]')`,
        { replacements: { id: sessionId, author: memberA, session: sessionId }, transaction },
      );
    });
    const hiddenFromB = await withAccount(database, memberB, (transaction) => rows(database, transaction, 'SELECT id FROM session_posts'));
    expect(hiddenFromB).toEqual([]);

    await withAccount(database, memberB, (transaction) => database.query(
      `INSERT INTO follows (id, author_id, follower_id, status)
       VALUES (:id, :author, :follower, 'accepted')`,
      {
        replacements: {
          id: 'ffffffff-ffff-4fff-8fff-ffffffffffff', author: memberA, follower: memberB,
        },
        transaction,
      },
    ));
    const visibleToB = await withAccount(database, memberB, (transaction) => rows(database, transaction, 'SELECT id FROM session_posts'));
    expect(visibleToB).toHaveLength(1);
  });

  it('lets the draft job delete stale drafts while operators have no session privilege', async () => {
    await withAccount(database, memberA, (transaction) => database.query(
      `INSERT INTO training_sessions (id, account_id, status, local_day, updated_at)
       VALUES
         ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeee01', :account, 'draft', '2026-12-05',
          '2026-12-05T10:00:00Z'),
         ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeee02', :account, 'completed', '2026-12-05',
          '2026-12-05T10:00:00Z')`,
      { replacements: { account: memberA }, transaction },
    ));
    await expect(database.transaction(async (transaction) => {
      await database.query('SET LOCAL ROLE app_operator', { transaction });
      await rows(database, transaction, 'SELECT id FROM training_sessions');
    })).rejects.toThrow(/permission denied/u);
    const swept = await database.transaction(async (transaction) => {
      await database.query('SET LOCAL ROLE app_job', { transaction });
      const [, metadata] = await database.query(
        `DELETE FROM training_sessions
         WHERE status = 'draft' AND updated_at < now() - interval '24 hours'`,
        { transaction },
      );
      return (metadata as { rowCount: number }).rowCount;
    });
    expect(swept).toBe(1);
    const remaining = await withAccount(database, memberA, (transaction) => rows(database, transaction, 'SELECT id FROM training_sessions'));
    expect(remaining).toHaveLength(1);
  });

  it('undoes the migration', async () => {
    await migrateDown(database, migrationsDirectory);
    const [found] = await database.query(
      'SELECT tablename FROM pg_tables WHERE tablename IN (\'routines\', \'training_sessions\')',
    );
    expect(found).toEqual([]);
  });
});

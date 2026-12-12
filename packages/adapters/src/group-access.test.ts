import { describe, expect, it } from 'bun:test';
import { dryRunDatabase } from './dry-run-database';
import { accountTimeZone, findInventoryItem, withGroup } from './group-access';
import { migrateDown, migrateUp } from './migrate';

const migrationsDirectory = new URL('../migrations/', import.meta.url);
const groupA = '11111111-1111-4111-8111-111111111111';
const groupB = '22222222-2222-4222-8222-222222222222';
const itemA = '33333333-3333-4333-8333-333333333333';
const memberA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

describe('group row-level security', () => {
  it('returns not found when another group asks for the item', async () => {
    const sequelize = await dryRunDatabase();
    try {
      await migrateUp(sequelize, migrationsDirectory);
      // XNU-96: the group row exists before its items (the trigger refuses otherwise).
      await sequelize.query(
        'INSERT INTO groups (id, group_id, time_zone) VALUES (:groupA, :groupA, \'UTC\')',
        { replacements: { groupA } },
      );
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

      await expect(withGroup(sequelize, 'not-a-uuid', async () => undefined))
        .rejects.toThrow('Group id must be a UUID');
      await migrateDown(sequelize, migrationsDirectory);
    } finally {
      await sequelize.close();
    }
  });
});

describe('accountTimeZone (007/FR-012, 001/NFR-003)', () => {
  it('resolves the group time zone, not the account sign-up device zone', async () => {
    const sequelize = await dryRunDatabase();
    try {
      await migrateUp(sequelize, migrationsDirectory);
      await sequelize.query(
        'INSERT INTO groups (id, group_id, time_zone) VALUES (:groupA, :groupA, :groupZone)',
        { replacements: { groupA, groupZone: 'America/New_York' } },
      );
      await sequelize.query(
        `INSERT INTO accounts (id, group_id, email, time_zone, email_confirmed_at)
         VALUES (:memberA, :groupA, 'a@example.com', 'America/Sao_Paulo', now())`,
        { replacements: { memberA, groupA } },
      );

      await expect(accountTimeZone(sequelize, memberA)).resolves.toBe('America/New_York');
      await expect(
        accountTimeZone(sequelize, '99999999-9999-4999-8999-999999999999'),
      ).resolves.toBe('UTC');
      await expect(accountTimeZone(sequelize, 'not-a-uuid')).rejects.toThrow('Account id must be a UUID');
      await migrateDown(sequelize, migrationsDirectory);
    } finally {
      await sequelize.close();
    }
  });
});

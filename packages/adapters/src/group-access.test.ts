import { describe, expect, it } from 'vitest';
import { dryRunDatabase } from './dry-run-database';
import { findInventoryItem, withGroup } from './group-access';
import { migrateDown, migrateUp } from './migrate';

const migrationsDirectory = new URL('../migrations/', import.meta.url);
const groupA = '11111111-1111-4111-8111-111111111111';
const groupB = '22222222-2222-4222-8222-222222222222';
const itemA = '33333333-3333-4333-8333-333333333333';

describe('group row-level security', () => {
  it('returns not found when another group asks for the item', async () => {
    const sequelize = await dryRunDatabase();
    try {
      await migrateUp(sequelize, migrationsDirectory);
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

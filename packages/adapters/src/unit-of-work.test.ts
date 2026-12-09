import { Sequelize } from 'sequelize';
import {
  addItemWithAdHocCycle,
  confirmDose,
  deleteAccountAndGroup,
  receiveOrder,
  reconstituteItem,
  type GroupWrites,
  type UnitOfWork,
} from '@x-nurse/domain';
import { describe, expect, it } from 'vitest';
import { dryRunDatabase } from './dry-run-database';
import { withGroup } from './group-access';
import { migrateDown, migrateUp } from './migrate';
import {
  adHocCycleKind,
  createUnitOfWork,
  inTransitOrderState,
  inUseState,
  pendingDoseState,
  receivedOrderState,
  sealedItemState,
  takenDoseState,
} from './unit-of-work';

const migrationsDirectory = new URL('../migrations/', import.meta.url);
const groupId = '11111111-1111-4111-8111-111111111111';

function failOn(unit: UnitOfWork, method: keyof GroupWrites): UnitOfWork {
  return {
    run(scope, work) {
      return unit.run(scope, (writes) => work({
        ...writes,
        [method]: () => Promise.reject(new Error('injected')),
      } as GroupWrites));
    },
  };
}

async function exec(
  sequelize: Sequelize,
  statement: string,
  replacements: Record<string, string>,
): Promise<void> {
  await withGroup(sequelize, groupId, (transaction) => sequelize.query(statement, {
    replacements,
    transaction,
  }));
}

async function rows(
  sequelize: Sequelize,
  statement: string,
  replacements: Record<string, string>,
): Promise<Record<string, unknown>[]> {
  return withGroup(sequelize, groupId, async (transaction) => {
    const [found] = await sequelize.query(statement, { replacements, transaction });
    return found as Record<string, unknown>[];
  });
}

// XNU-96: a groups row must exist before any group-owned insert; the lock_group_for_insert
// trigger refuses otherwise, as sign-up (the only group creator) always creates it first.
async function seedGroup(sequelize: Sequelize): Promise<void> {
  await sequelize.query(
    'INSERT INTO groups (id, group_id, time_zone) VALUES (:groupId, :groupId, \'UTC\')',
    { replacements: { groupId } },
  );
}

describe('unit of work', { timeout: 120_000 }, () => {
  it('rolls back a dose confirmation when the dose update fails', async () => {
    const sequelize = await dryRunDatabase();
    try {
      await migrateUp(sequelize, migrationsDirectory);
      const unit = createUnitOfWork(sequelize);
      const keptDose = '44444444-4444-4444-8444-444444444441';
      const lostDose = '44444444-4444-4444-8444-444444444442';
      const keptUsage = '55555555-5555-4555-8555-555555555551';
      const lostUsage = '55555555-5555-4555-8555-555555555552';
      const itemId = '33333333-3333-4333-8333-333333333331';
      await exec(
        sequelize,
        `INSERT INTO scheduled_doses (id, group_id, state) VALUES
         (:keptDose, :groupId, :pending), (:lostDose, :groupId, :pending)`,
        {
          keptDose, lostDose, groupId, pending: pendingDoseState,
        },
      );

      await confirmDose(unit, {
        groupId, doseId: keptDose, usageId: keptUsage, itemId, quantity: 1,
      });
      await expect(confirmDose(failOn(unit, 'markDoseTaken'), {
        groupId, doseId: lostDose, usageId: lostUsage, itemId, quantity: 1,
      })).rejects.toThrow('injected');

      expect(await rows(sequelize, 'SELECT id FROM usage_logs WHERE id = :id', { id: keptUsage }))
        .toEqual([{ id: keptUsage }]);
      expect(await rows(sequelize, 'SELECT id FROM usage_logs WHERE id = :id', { id: lostUsage }))
        .toEqual([]);
      expect(await rows(
        sequelize,
        'SELECT state FROM scheduled_doses WHERE id = :id',
        { id: keptDose },
      )).toEqual([{ state: takenDoseState }]);
      expect(await rows(
        sequelize,
        'SELECT state FROM scheduled_doses WHERE id = :id',
        { id: lostDose },
      )).toEqual([{ state: pendingDoseState }]);
      await migrateDown(sequelize, migrationsDirectory);
    } finally {
      await sequelize.close();
    }
  });

  it('rolls back reconstitution when the history entry fails', async () => {
    const sequelize = await dryRunDatabase();
    try {
      await migrateUp(sequelize, migrationsDirectory);
      await seedGroup(sequelize);
      const unit = createUnitOfWork(sequelize);
      const keptItem = '33333333-3333-4333-8333-333333333331';
      const lostItem = '33333333-3333-4333-8333-333333333332';
      await exec(
        sequelize,
        `INSERT INTO inventory_items (id, group_id) VALUES
         (:keptItem, :groupId), (:lostItem, :groupId)`,
        { keptItem, lostItem, groupId },
      );

      await reconstituteItem(unit, {
        groupId, itemId: keptItem, usageId: '55555555-5555-4555-8555-555555555551',
      });
      await expect(reconstituteItem(failOn(unit, 'addUsageLog'), {
        groupId, itemId: lostItem, usageId: '55555555-5555-4555-8555-555555555552',
      })).rejects.toThrow('injected');

      expect(await rows(
        sequelize,
        'SELECT state FROM inventory_items WHERE id = :id',
        { id: keptItem },
      )).toEqual([{ state: inUseState }]);
      expect(await rows(
        sequelize,
        'SELECT state FROM inventory_items WHERE id = :id',
        { id: lostItem },
      )).toEqual([{ state: sealedItemState }]);
      await migrateDown(sequelize, migrationsDirectory);
    } finally {
      await sequelize.close();
    }
  });

  it('rolls back a received order when the item insert fails', async () => {
    const sequelize = await dryRunDatabase();
    try {
      await migrateUp(sequelize, migrationsDirectory);
      await seedGroup(sequelize);
      const unit = createUnitOfWork(sequelize);
      const keptOrder = '66666666-6666-4666-8666-666666666661';
      const lostOrder = '66666666-6666-4666-8666-666666666662';
      const keptItem = '33333333-3333-4333-8333-333333333331';
      const lostItem = '33333333-3333-4333-8333-333333333332';
      await exec(
        sequelize,
        `INSERT INTO orders (id, group_id, state) VALUES
         (:keptOrder, :groupId, :state), (:lostOrder, :groupId, :state)`,
        {
          keptOrder,
          lostOrder,
          groupId,
          state: inTransitOrderState,
        },
      );

      await receiveOrder(unit, { groupId, orderId: keptOrder, itemId: keptItem });
      await expect(receiveOrder(failOn(unit, 'addInventoryItem'), {
        groupId, orderId: lostOrder, itemId: lostItem,
      })).rejects.toThrow('injected');

      expect(await rows(sequelize, 'SELECT state FROM orders WHERE id = :id', { id: keptOrder }))
        .toEqual([{ state: receivedOrderState }]);
      expect(await rows(sequelize, 'SELECT state FROM orders WHERE id = :id', { id: lostOrder }))
        .toEqual([{ state: inTransitOrderState }]);
      expect(await rows(sequelize, 'SELECT id FROM inventory_items WHERE id = :id', { id: lostItem }))
        .toEqual([]);
      await migrateDown(sequelize, migrationsDirectory);
    } finally {
      await sequelize.close();
    }
  });

  it('rolls back an ad-hoc cycle when the protocol insert fails', async () => {
    const sequelize = await dryRunDatabase();
    try {
      await migrateUp(sequelize, migrationsDirectory);
      await seedGroup(sequelize);
      const unit = createUnitOfWork(sequelize);
      const keptItem = '33333333-3333-4333-8333-333333333331';
      const lostItem = '33333333-3333-4333-8333-333333333332';
      const keptProtocol = '77777777-7777-4777-8777-777777777771';
      const lostProtocol = '77777777-7777-4777-8777-777777777772';

      await addItemWithAdHocCycle(unit, { groupId, itemId: keptItem, protocolId: keptProtocol });
      await expect(addItemWithAdHocCycle(failOn(unit, 'addProtocol'), {
        groupId, itemId: lostItem, protocolId: lostProtocol,
      })).rejects.toThrow('injected');

      expect(await rows(sequelize, 'SELECT id FROM inventory_items WHERE id = :id', { id: keptItem }))
        .toEqual([{ id: keptItem }]);
      expect(await rows(sequelize, 'SELECT id FROM inventory_items WHERE id = :id', { id: lostItem }))
        .toEqual([]);
      expect(await rows(sequelize, 'SELECT kind FROM protocols WHERE id = :id', { id: keptProtocol }))
        .toEqual([{ kind: adHocCycleKind }]);
      expect(await rows(sequelize, 'SELECT id FROM protocols WHERE id = :id', { id: lostProtocol }))
        .toEqual([]);
      await migrateDown(sequelize, migrationsDirectory);
    } finally {
      await sequelize.close();
    }
  });

  it('rolls back account deletion when the group delete fails', async () => {
    const sequelize = await dryRunDatabase();
    try {
      await migrateUp(sequelize, migrationsDirectory);
      const unit = createUnitOfWork(sequelize);
      const accountId = '88888888-8888-4888-8888-888888888881';
      // Accounts are created by app_auth at sign-up; the customer role may only delete them.
      await sequelize.query(
        `INSERT INTO accounts (id, group_id, email, time_zone)
         VALUES (:accountId, :groupId, :accountId || '@example.test', 'UTC')`,
        { replacements: { accountId, groupId } },
      );
      await exec(
        sequelize,
        'INSERT INTO groups (id, group_id) VALUES (:groupId, :groupId)',
        { groupId },
      );

      await deleteAccountAndGroup(unit, { groupId, accountId });
      expect(await rows(sequelize, 'SELECT id FROM accounts WHERE id = :id', { id: accountId }))
        .toEqual([]);
      expect(await rows(sequelize, 'SELECT id FROM groups WHERE id = :id', { id: groupId }))
        .toEqual([]);

      // Accounts are created by app_auth at sign-up; the customer role may only delete them.
      await sequelize.query(
        `INSERT INTO accounts (id, group_id, email, time_zone)
         VALUES (:accountId, :groupId, :accountId || '@example.test', 'UTC')`,
        { replacements: { accountId, groupId } },
      );
      await exec(
        sequelize,
        'INSERT INTO groups (id, group_id) VALUES (:groupId, :groupId)',
        { groupId },
      );
      await expect(deleteAccountAndGroup(failOn(unit, 'deleteGroup'), { groupId, accountId }))
        .rejects.toThrow('injected');

      expect(await rows(sequelize, 'SELECT id FROM accounts WHERE id = :id', { id: accountId }))
        .toEqual([{ id: accountId }]);
      expect(await rows(sequelize, 'SELECT id FROM groups WHERE id = :id', { id: groupId }))
        .toEqual([{ id: groupId }]);
      await migrateDown(sequelize, migrationsDirectory);
    } finally {
      await sequelize.close();
    }
  });
});

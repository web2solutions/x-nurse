import { Sequelize, type Transaction } from 'sequelize';
import type { GroupWrites, UnitOfWork, UsageLogDraft } from '@x-nurse/domain';
import { withGroup } from './group-access';

export const pendingDoseState = 'pending';
export const takenDoseState = 'taken';
export const sealedItemState = 'sealed';
export const inUseState = 'in_use';
export const inTransitOrderState = 'in transit';
export const receivedOrderState = 'received';
export const adHocCycleKind = 'ad-hoc';

type Sql = {
  sequelize: Sequelize;
  groupId: string;
  transaction: Transaction;
};

function run(
  sql: Sql,
  statement: string,
  replacements: Record<string, string | number>,
): Promise<unknown> {
  return sql.sequelize.query(statement, {
    replacements: { ...replacements, groupId: sql.groupId },
    transaction: sql.transaction,
  });
}

function writesFor(sql: Sql): GroupWrites {
  return {
    addUsageLog(entry: UsageLogDraft) {
      return run(
        sql,
        `INSERT INTO usage_logs (id, group_id, item_id, quantity)
         VALUES (:id, :groupId, :itemId, :quantity)`,
        { id: entry.id, itemId: entry.itemId, quantity: entry.quantity },
      ).then(() => undefined);
    },
    markDoseTaken(doseId) {
      return run(
        sql,
        `UPDATE scheduled_doses SET state = :state
         WHERE id = :doseId AND group_id = :groupId`,
        { state: takenDoseState, doseId },
      ).then(() => undefined);
    },
    markItemInUse(itemId) {
      return run(
        sql,
        `UPDATE inventory_items SET state = :state
         WHERE id = :itemId AND group_id = :groupId`,
        { state: inUseState, itemId },
      ).then(() => undefined);
    },
    markOrderReceived(orderId) {
      return run(
        sql,
        `UPDATE orders SET state = :state
         WHERE id = :orderId AND group_id = :groupId`,
        { state: receivedOrderState, orderId },
      ).then(() => undefined);
    },
    addInventoryItem(itemId) {
      return run(
        sql,
        'INSERT INTO inventory_items (id, group_id) VALUES (:itemId, :groupId)',
        { itemId },
      ).then(() => undefined);
    },
    addProtocol(protocolId) {
      return run(
        sql,
        `INSERT INTO protocols (id, group_id, kind)
         VALUES (:protocolId, :groupId, :kind)`,
        { protocolId, kind: adHocCycleKind },
      ).then(() => undefined);
    },
    deleteAccount(accountId) {
      return run(
        sql,
        'DELETE FROM accounts WHERE id = :accountId AND group_id = :groupId',
        { accountId },
      ).then(() => undefined);
    },
    deleteGroup() {
      return run(sql, 'DELETE FROM groups WHERE group_id = :groupId', {}).then(() => undefined);
    },
  };
}

export function createUnitOfWork(sequelize: Sequelize): UnitOfWork {
  return {
    run(groupId, work) {
      return withGroup(sequelize, groupId, (transaction) => (
        work(writesFor({ sequelize, groupId, transaction }))
      ));
    },
  };
}

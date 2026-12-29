import { Sequelize, type Transaction } from 'sequelize';
import { BackendError } from '@x-nurse/domain';

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type GroupLookup<T> =
  | { status: 'found'; value: T }
  | { status: 'not found' };

function assertUuid(value: string, label: string): void {
  if (!uuidPattern.test(value)) {
    throw new BackendError('internal', 'group.invalid_id', `${label} must be a UUID`);
  }
}

export async function withGroup<T>(
  sequelize: Sequelize,
  groupId: string,
  work: (transaction: Transaction) => Promise<T>,
): Promise<T> {
  assertUuid(groupId, 'Group id');
  return sequelize.transaction(async (transaction) => {
    await sequelize.query(
      'SELECT set_config(\'app.group_id\', :groupId, true)',
      { replacements: { groupId }, transaction },
    );
    await sequelize.query('SET LOCAL ROLE app_customer', { transaction });
    return work(transaction);
  });
}

/**
 * Runs work as app_customer scoped to one account (007/plan section 6): sets app.account_id
 * and the account's app.group_id in the same transaction, so the account policies and the
 * group-scoped share policy apply together.
 */
export async function withAccount<T>(
  sequelize: Sequelize,
  accountId: string,
  work: (transaction: Transaction) => Promise<T>,
): Promise<T> {
  assertUuid(accountId, 'Account id');
  return sequelize.transaction(async (transaction) => {
    // The app_api login itself has no rights on accounts, so the group lookup runs as
    // app_auth, the one role that reads that table, before the customer role takes over.
    await sequelize.query('SET LOCAL ROLE app_auth', { transaction });
    await sequelize.query(
      `SELECT set_config('app.account_id', :accountId, true),
              set_config('app.group_id',
                (SELECT group_id::text FROM accounts WHERE id = :accountId), true)`,
      { replacements: { accountId }, transaction },
    );
    await sequelize.query('SET LOCAL ROLE app_customer', { transaction });
    return work(transaction);
  });
}

/**
 * The group's time zone for the member's account (007/FR-012, 001/NFR-003), read as
 * app_auth; UTC when the account or its group is gone. The group zone governs the
 * session day and weight row (postgres-schedule-store does the same), never the
 * account's sign-up device zone.
 */
export async function accountTimeZone(sequelize: Sequelize, accountId: string): Promise<string> {
  assertUuid(accountId, 'Account id');
  return sequelize.transaction(async (transaction) => {
    await sequelize.query('SET LOCAL ROLE app_auth', { transaction });
    const [rows] = await sequelize.query(
      `SELECT g.time_zone
         FROM accounts a
         JOIN groups g ON g.id = a.group_id
        WHERE a.id = :accountId`,
      { replacements: { accountId }, transaction },
    );
    const row = (rows as { time_zone: string }[])[0];
    return row?.time_zone ?? 'UTC';
  });
}

export async function findInventoryItem(
  sequelize: Sequelize,
  groupId: string,
  itemId: string,
): Promise<GroupLookup<{ id: string }>> {
  assertUuid(itemId, 'Item id');
  return withGroup(sequelize, groupId, async (transaction) => {
    const [rows] = await sequelize.query(
      'SELECT id FROM inventory_items WHERE id = :itemId AND group_id = :groupId',
      { replacements: { itemId, groupId }, transaction },
    );
    const found = rows as { id: string }[];
    const row = found[0];
    if (!row) {
      return { status: 'not found' };
    }
    return { status: 'found', value: { id: row.id } };
  });
}

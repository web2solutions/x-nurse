import { Sequelize, type Transaction } from 'sequelize';

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type GroupLookup<T> =
  | { status: 'found'; value: T }
  | { status: 'not found' };

function assertUuid(value: string, label: string): void {
  if (!uuidPattern.test(value)) {
    throw new Error(`${label} must be a UUID`);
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

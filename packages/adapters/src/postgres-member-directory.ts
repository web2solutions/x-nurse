import type { MemberCloseDirectory } from '@x-nurse/application';
import type { Sequelize, Transaction } from 'sequelize';
import { withGroup } from './group-access';

/**
 * Member removal on Postgres (002/FR-017; XNU-153). The lookup runs as app_operator, the one
 * role support reads members through; the removal runs as app_customer scoped to the member's
 * group through withGroup, exactly like the account close (CloseAccount): the member's cycles
 * and doses go first, then the member row, whose ON DELETE CASCADE profiles and reveals follow.
 * Usage log entries stay: they are the group's inventory record and ad-hoc entries carry no
 * member link.
 */
export default class PostgresMemberDirectory implements MemberCloseDirectory {
  readonly #sequelize: Sequelize;

  constructor(sequelize: Sequelize) {
    this.#sequelize = sequelize;
  }

  async memberWithGroup(
    memberId: string,
  ): Promise<{ groupId: string; accountId: string | null } | null> {
    return this.#sequelize.transaction(async (transaction) => {
      await this.#sequelize.query('SET LOCAL ROLE app_operator', { transaction });
      const rows = await this.#query(
        transaction,
        'SELECT group_id, account_id FROM members WHERE id = :memberId',
        { memberId },
      );
      const row = rows[0] as { group_id: string; account_id: string | null } | undefined;
      return row ? { groupId: String(row.group_id), accountId: row.account_id } : null;
    });
  }

  async remove(input: {
    groupId: string;
    memberId: string;
    actorId: string;
  }): Promise<'ok' | 'conflict'> {
    return withGroup(this.#sequelize, input.groupId, async (transaction) => {
      await this.#query(
        transaction,
        `DELETE FROM scheduled_doses WHERE protocol_id IN (
           SELECT id FROM protocols WHERE group_id = :groupId AND member_id = :memberId
         )`,
        input,
      );
      await this.#query(
        transaction,
        'DELETE FROM protocols WHERE group_id = :groupId AND member_id = :memberId',
        input,
      );
      const removed = await this.#query(
        transaction,
        'DELETE FROM members WHERE id = :memberId AND group_id = :groupId RETURNING id',
        input,
      );
      return removed.length === 1 ? 'ok' : 'conflict';
    });
  }

  async #query(
    transaction: Transaction,
    sql: string,
    replacements: Record<string, unknown>,
  ): Promise<unknown[]> {
    const [rows] = await this.#sequelize.query(sql, { replacements, transaction });
    return rows as unknown[];
  }
}

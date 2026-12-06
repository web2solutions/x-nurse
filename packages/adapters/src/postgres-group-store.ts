import type { GroupSettings, GroupStore } from '@x-nurse/application';
import type { Sequelize } from 'sequelize';
import { withGroup } from './group-access';

type GroupRow = {
  name: string;
  time_zone: string;
  confirmation_mode: GroupSettings['confirmationMode'];
};

/**
 * The group's settings on Postgres (001/FR-003, decision 0009). Every statement runs as
 * app_customer with the caller's group set, so row-level security limits it to that group.
 */
export default class PostgresGroupStore implements GroupStore {
  readonly #sequelize: Sequelize;

  constructor(sequelize: Sequelize) {
    this.#sequelize = sequelize;
  }

  async settings(groupId: string): Promise<GroupSettings | null> {
    const rows = await withGroup(this.#sequelize, groupId, async (transaction) => {
      const [found] = await this.#sequelize.query(
        'SELECT name, time_zone, confirmation_mode FROM groups WHERE id = :groupId',
        { replacements: { groupId }, transaction },
      );
      return found as GroupRow[];
    });
    const row = rows[0];
    return row
      ? { name: row.name, timeZone: row.time_zone, confirmationMode: row.confirmation_mode }
      : null;
  }

  async save(groupId: string, settings: GroupSettings): Promise<void> {
    await withGroup(this.#sequelize, groupId, (transaction) => this.#sequelize.query(
      `UPDATE groups SET name = :name, time_zone = :timeZone, confirmation_mode = :confirmationMode
       WHERE id = :groupId`,
      { replacements: { ...settings, groupId }, transaction },
    ));
  }
}

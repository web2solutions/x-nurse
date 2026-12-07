import type { TrainingPreferencesRecord, TrainingPreferencesStore } from '@x-nurse/application';
import type { Sequelize, Transaction } from 'sequelize';
import { withAccount } from './group-access';

type PreferencesRow = {
  account_id: string;
  bar_kg: string;
  load_step_kg: string;
  share_with_owner: boolean;
  follow_code: string | null;
};

/** The member's training preferences, one row per account. */
export default class PostgresPreferencesStore implements TrainingPreferencesStore {
  readonly #sequelize: Sequelize;

  constructor(sequelize: Sequelize) {
    this.#sequelize = sequelize;
  }

  async read(memberId: string): Promise<TrainingPreferencesRecord | null> {
    const rows = await withAccount(this.#sequelize, memberId, (transaction) => this.#query(
      transaction,
      `SELECT account_id, bar_kg, load_step_kg, share_with_owner, follow_code
       FROM training_preferences WHERE account_id = :memberId`,
      { memberId },
    )) as unknown as PreferencesRow[];
    const row = rows[0];
    return row ? PostgresPreferencesStore.#record(row) : null;
  }

  async save(record: TrainingPreferencesRecord): Promise<void> {
    await withAccount(this.#sequelize, record.memberId, (transaction) => this.#query(
      transaction,
      `INSERT INTO training_preferences (account_id, bar_kg, load_step_kg, share_with_owner,
         follow_code)
       VALUES (:memberId, :barKg, :loadStepKg, :shareWithOwner, :followCode)
       ON CONFLICT (account_id) DO UPDATE SET bar_kg = EXCLUDED.bar_kg,
         load_step_kg = EXCLUDED.load_step_kg,
         share_with_owner = EXCLUDED.share_with_owner,
         follow_code = EXCLUDED.follow_code`,
      {
        memberId: record.memberId,
        barKg: record.barKg,
        loadStepKg: record.loadStepKg,
        shareWithOwner: record.shareWithOwner,
        followCode: record.followCode,
      },
    ));
  }

  async memberByFollowCode(code: string): Promise<string | null> {
    const rows = await this.#sequelize.transaction(async (transaction) => {
      await this.#sequelize.query('SET LOCAL ROLE app_customer', { transaction });
      const [found] = await this.#sequelize.query(
        'SELECT member_by_follow_code(:code) AS member_id',
        { replacements: { code }, transaction },
      );
      return found as { member_id: string | null }[];
    });
    return rows[0]?.member_id ?? null;
  }

  async delete(memberId: string): Promise<void> {
    await withAccount(this.#sequelize, memberId, (transaction) => this.#query(
      transaction,
      'DELETE FROM training_preferences WHERE account_id = :memberId',
      { memberId },
    ));
  }

  async #query(
    transaction: Transaction,
    sql: string,
    replacements: Record<string, unknown>,
  ): Promise<unknown[]> {
    const [rows] = await this.#sequelize.query(sql, { replacements, transaction });
    return rows as unknown[];
  }

  static #record(row: PreferencesRow): TrainingPreferencesRecord {
    return {
      memberId: row.account_id,
      barKg: Number(row.bar_kg),
      loadStepKg: Number(row.load_step_kg),
      shareWithOwner: row.share_with_owner,
      followCode: row.follow_code,
    };
  }
}

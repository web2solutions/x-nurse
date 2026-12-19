import type { MealPhotoStore } from '@x-nurse/application';
import type { Sequelize } from 'sequelize';
import { withAccount } from './group-access';

type Row = { accepted: boolean; used: number };

/** The notice and the daily count of the meal photo (021/FR-013, FR-015). Never the photo. */
export default class PostgresMealPhotoStore implements MealPhotoStore {
  readonly #sequelize: Sequelize;

  constructor(sequelize: Sequelize) {
    this.#sequelize = sequelize;
  }

  async read(memberId: string, localDay: string): Promise<Row> {
    const [row] = await this.#query(
      memberId,
      `SELECT accepted_at IS NOT NULL AS accepted,
              CASE WHEN used_day = :localDay THEN used ELSE 0 END AS used
         FROM meal_photo_access WHERE account_id = :memberId`,
      { localDay },
    );
    return row ?? { accepted: false, used: 0 };
  }

  async setAccepted(memberId: string, accepted: boolean): Promise<void> {
    await this.#query(
      memberId,
      `INSERT INTO meal_photo_access (account_id, accepted_at)
       VALUES (:memberId, CASE WHEN :accepted THEN now() END)
       ON CONFLICT (account_id) DO UPDATE SET accepted_at = EXCLUDED.accepted_at`,
      { accepted },
    );
  }

  /** The notice and the limit are in the one update, so two photos at once cannot pass it. */
  async take(
    memberId: string,
    localDay: string,
    limit: number,
  ): Promise<'taken' | 'not_accepted' | 'limit'> {
    const taken = await this.#query(
      memberId,
      `UPDATE meal_photo_access
          SET used = CASE WHEN used_day = :localDay THEN used + 1 ELSE 1 END, used_day = :localDay
        WHERE account_id = :memberId AND accepted_at IS NOT NULL
          AND (used_day IS DISTINCT FROM :localDay OR used < :limit)
        RETURNING true AS accepted, used`,
      { localDay, limit },
    );
    if (taken.length > 0) {
      return 'taken';
    }
    return (await this.read(memberId, localDay)).accepted ? 'limit' : 'not_accepted';
  }

  /** Withdraws the notice. The count of the day stays, so a deletion does not renew the limit. */
  async purge(memberId: string): Promise<void> {
    await this.#query(
      memberId,
      'UPDATE meal_photo_access SET accepted_at = NULL WHERE account_id = :memberId',
    );
  }

  async #query(
    memberId: string,
    sql: string,
    replacements: Record<string, unknown> = {},
  ): Promise<Row[]> {
    return withAccount(this.#sequelize, memberId, async (transaction) => {
      const [rows] = await this.#sequelize.query(sql, {
        replacements: { ...replacements, memberId }, transaction,
      });
      return rows as Row[];
    });
  }
}

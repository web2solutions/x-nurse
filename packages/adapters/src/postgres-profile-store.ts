import type { BiologicalSex, ProfileActivity } from '@x-nurse/domain';
import type { Sequelize, Transaction } from 'sequelize';
import { withAccount } from './group-access';

/** The profile inputs the target and the body-fat formulas read (008/FR-005, FR-006). */
export type NutritionProfile = {
  readonly biologicalSex: BiologicalSex | null;
  readonly birthDay: string | null;
  readonly heightCm: number | null;
  readonly activity: ProfileActivity | null;
};

type ProfileRow = {
  biological_sex: string | null;
  birth_day: string | Date | null;
  height_cm: string | null;
  activity: string | null;
};

const dayOf = (value: string | Date | null): string | null => {
  if (value === null) {
    return null;
  }
  return value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10);
};

/**
 * The minimal spec 001 profile slice nutrition needs (008/T-101): sex, birth day,
 * height, and activity, one row per account. Empty fields stay empty — a missing input
 * makes the target absent instead of inventing a number (008/AC-005.2). The later
 * members/profile work (XNU-56, S4) extends or replaces this table.
 */
export default class PostgresProfileStore {
  readonly #sequelize: Sequelize;

  constructor(sequelize: Sequelize) {
    this.#sequelize = sequelize;
  }

  async read(memberId: string): Promise<NutritionProfile> {
    const rows = await withAccount(this.#sequelize, memberId, (transaction) => this.#query(
      transaction,
      `SELECT biological_sex, birth_day, height_cm, activity
       FROM member_profiles WHERE account_id = :memberId`,
      { memberId },
    )) as unknown as ProfileRow[];
    const row = rows[0];
    if (!row) {
      return {
        biologicalSex: null, birthDay: null, heightCm: null, activity: null,
      };
    }
    return {
      biologicalSex: row.biological_sex as BiologicalSex | null,
      birthDay: dayOf(row.birth_day),
      heightCm: row.height_cm === null ? null : Number(row.height_cm),
      activity: row.activity as ProfileActivity | null,
    };
  }

  async save(memberId: string, profile: NutritionProfile): Promise<void> {
    await withAccount(this.#sequelize, memberId, (transaction) => this.#query(
      transaction,
      `INSERT INTO member_profiles (account_id, biological_sex, birth_day, height_cm, activity)
       VALUES (:memberId, :biologicalSex, :birthDay, :heightCm, :activity)
       ON CONFLICT (account_id) DO UPDATE SET
         biological_sex = EXCLUDED.biological_sex,
         birth_day = EXCLUDED.birth_day,
         height_cm = EXCLUDED.height_cm,
         activity = EXCLUDED.activity`,
      {
        memberId,
        biologicalSex: profile.biologicalSex,
        birthDay: profile.birthDay,
        heightCm: profile.heightCm,
        activity: profile.activity,
      },
    ));
  }

  /** Deletes only this member's row; the group survives (008/AC-015.7). */
  async purge(memberId: string): Promise<void> {
    await withAccount(this.#sequelize, memberId, (transaction) => this.#query(
      transaction,
      'DELETE FROM member_profiles WHERE account_id = :memberId',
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
}

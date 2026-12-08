import type { Clock } from '@x-nurse/application';
import type { BiologicalSex, ProfileActivity } from '@x-nurse/domain';
import type { Sequelize, Transaction } from 'sequelize';
import { withAccount } from './group-access';
import type HealthFieldVault from './health-field-vault';
import { emptyProfile, ProfileRows } from './profile-health';

/** The profile inputs the target and the body-fat formulas read (008/FR-005, FR-006). */
export type NutritionProfile = {
  readonly biologicalSex: BiologicalSex | null;
  readonly birthDay: string | null;
  readonly heightCm: number | null;
  readonly activity: ProfileActivity | null;
};

/**
 * The profile inputs nutrition reads (008/T-101, FR-005, FR-006), kept in the member's sealed
 * 001 profile (decision 0012): sex, birth day, and height are health fields sealed with the
 * health-field key ring, and activity is the profile's activity level. The account reads and
 * writes only its own member's profile; an account with no member row reads empty inputs, so a
 * missing input makes the target absent instead of inventing a number (008/AC-005.2).
 */
export default class PostgresProfileStore {
  readonly #sequelize: Sequelize;

  readonly #rows: ProfileRows;

  readonly #clock: Clock;

  constructor(sequelize: Sequelize, vault: HealthFieldVault, clock: Clock) {
    this.#sequelize = sequelize;
    this.#rows = new ProfileRows(sequelize, vault);
    this.#clock = clock;
  }

  async read(memberId: string): Promise<NutritionProfile> {
    return withAccount(this.#sequelize, memberId, async (transaction) => {
      const member = await this.#memberOf(transaction, memberId);
      const stored = member === null ? emptyProfile : await this.#rows.read(transaction, member);
      return {
        biologicalSex: stored.health.biologicalSex,
        birthDay: stored.health.dateOfBirth,
        heightCm: stored.health.heightCm,
        activity: stored.activityLevel,
      };
    });
  }

  /** Changes only the nutrition inputs; the rest of the 001 profile stays as it was. */
  async save(memberId: string, profile: NutritionProfile): Promise<void> {
    await withAccount(this.#sequelize, memberId, async (transaction) => {
      const member = await this.#memberOf(transaction, memberId);
      if (member === null) {
        return;
      }
      const stored = await this.#rows.read(transaction, member);
      await this.#rows.write(transaction, member, {
        ...stored,
        activityLevel: profile.activity,
        health: {
          ...stored.health,
          biologicalSex: profile.biologicalSex,
          dateOfBirth: profile.birthDay,
          heightCm: profile.heightCm,
        },
      }, this.#clock.now());
    });
  }

  /** Deletes only this account's profile; the group survives (008/AC-015.7). */
  async purge(memberId: string): Promise<void> {
    await withAccount(this.#sequelize, memberId, (transaction) => this.#query(
      transaction,
      `DELETE FROM profiles WHERE member_id IN (
         SELECT id FROM members WHERE account_id = :memberId)`,
      { memberId },
    ));
  }

  /** The member row of the account in its current group, or null without one. */
  async #memberOf(transaction: Transaction, accountId: string): Promise<string | null> {
    const rows = await this.#query(
      transaction,
      'SELECT id FROM members WHERE account_id = :accountId',
      { accountId },
    ) as { id: string }[];
    return rows[0]?.id ?? null;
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

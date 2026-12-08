import type { NutritionGoal } from '@x-nurse/domain';
import type { Sequelize, Transaction } from 'sequelize';
import { withAccount } from './group-access';

/** The stored nutrition settings row (008/FR-006, FR-007). */
export type NutritionSettingsRecord = {
  readonly factor: number;
  readonly factorEdited: boolean;
  readonly goal: NutritionGoal;
  readonly adjustmentKcal: number;
  readonly proteinRatePerKg: number;
  readonly fatShare: number;
};

type SettingsRow = {
  factor: string;
  factor_edited: boolean;
  goal: string;
  adjustment_kcal: number;
  protein_rate_per_kg: string;
  fat_share: string;
};

/**
 * The member's nutrition settings on Postgres (008/T-102): one row per account, read and
 * written only through the account-scoped customer role. A goal choice writes its preset;
 * later edits keep the edited values (008/AC-007.3).
 */
export default class PostgresNutritionSettingsStore {
  readonly #sequelize: Sequelize;

  constructor(sequelize: Sequelize) {
    this.#sequelize = sequelize;
  }

  async read(memberId: string): Promise<NutritionSettingsRecord | null> {
    const rows = await withAccount(this.#sequelize, memberId, (transaction) => this.#query(
      transaction,
      `SELECT factor, factor_edited, goal, adjustment_kcal, protein_rate_per_kg, fat_share
       FROM nutrition_settings WHERE account_id = :memberId`,
      { memberId },
    )) as unknown as SettingsRow[];
    const row = rows[0];
    if (!row) {
      return null;
    }
    return {
      factor: Number(row.factor),
      factorEdited: row.factor_edited,
      goal: row.goal as NutritionGoal,
      adjustmentKcal: row.adjustment_kcal,
      proteinRatePerKg: Number(row.protein_rate_per_kg),
      fatShare: Number(row.fat_share),
    };
  }

  async save(memberId: string, settings: NutritionSettingsRecord): Promise<void> {
    await withAccount(this.#sequelize, memberId, (transaction) => this.#query(
      transaction,
      `INSERT INTO nutrition_settings
         (account_id, factor, factor_edited, goal, adjustment_kcal, protein_rate_per_kg,
          fat_share)
       VALUES
         (:memberId, :factor, :factorEdited, :goal, :adjustmentKcal, :proteinRatePerKg,
          :fatShare)
       ON CONFLICT (account_id) DO UPDATE SET
         factor = EXCLUDED.factor,
         factor_edited = EXCLUDED.factor_edited,
         goal = EXCLUDED.goal,
         adjustment_kcal = EXCLUDED.adjustment_kcal,
         protein_rate_per_kg = EXCLUDED.protein_rate_per_kg,
         fat_share = EXCLUDED.fat_share`,
      {
        memberId,
        factor: settings.factor,
        factorEdited: settings.factorEdited,
        goal: settings.goal,
        adjustmentKcal: settings.adjustmentKcal,
        proteinRatePerKg: settings.proteinRatePerKg,
        fatShare: settings.fatShare,
      },
    ));
  }

  /** Deletes only this member's row; the group survives (008/AC-015.7). */
  async purge(memberId: string): Promise<void> {
    await withAccount(this.#sequelize, memberId, (transaction) => this.#query(
      transaction,
      'DELETE FROM nutrition_settings WHERE account_id = :memberId',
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

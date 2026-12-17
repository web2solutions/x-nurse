import type { NutritionAssessment, StoredAssessment } from '@x-nurse/application';
import type { Sequelize } from 'sequelize';
import { withAccount } from './group-access';
import type HealthFieldVault from './health-field-vault';

/** One sealed assessment for each account, under the forced account policy (014/FR-040, FR-048). */
export default class PostgresAssessmentStore {
  readonly #sequelize: Sequelize;

  readonly #vault: HealthFieldVault;

  constructor(sequelize: Sequelize, vault: HealthFieldVault) {
    this.#sequelize = sequelize;
    this.#vault = vault;
  }

  async read(memberId: string): Promise<StoredAssessment | null> {
    const [row] = await this.#query<{ answers_sealed: string; day: string }>(
      memberId,
      `SELECT answers_sealed, to_char(updated_on, 'YYYY-MM-DD') AS day
       FROM nutrition_assessments WHERE account_id = :memberId`,
    );
    return row === undefined ? null : {
      ...JSON.parse(this.#vault.open(row.answers_sealed)) as NutritionAssessment,
      updatedOn: row.day,
    };
  }

  async save(memberId: string, assessment: NutritionAssessment, localDay: string): Promise<void> {
    await this.#query(
      memberId,
      `INSERT INTO nutrition_assessments (account_id, answers_sealed, updated_on)
       VALUES (:memberId, :answers, :localDay)
       ON CONFLICT (account_id) DO UPDATE
         SET answers_sealed = EXCLUDED.answers_sealed, updated_on = EXCLUDED.updated_on`,
      { answers: this.#vault.seal(JSON.stringify(assessment)), localDay },
    );
  }

  async purge(memberId: string): Promise<void> {
    await this.#query(memberId, 'DELETE FROM nutrition_assessments WHERE account_id = :memberId');
  }

  async #query<Row>(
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

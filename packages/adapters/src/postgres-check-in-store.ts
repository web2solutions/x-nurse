import type { DayCheckIn } from '@x-nurse/application';
import type { Sequelize } from 'sequelize';
import { withAccount } from './group-access';
import type HealthFieldVault from './health-field-vault';

type Answers = Omit<DayCheckIn, 'localDay'>;

/** One sealed record for each day, under the forced account policy (014/FR-060, FR-062). */
export default class PostgresCheckInStore {
  readonly #sequelize: Sequelize;

  readonly #vault: HealthFieldVault;

  constructor(sequelize: Sequelize, vault: HealthFieldVault) {
    this.#sequelize = sequelize;
    this.#vault = vault;
  }

  async read(memberId: string, localDay: string): Promise<DayCheckIn | null> {
    return (await this.between(memberId, localDay, localDay))[0] ?? null;
  }

  async between(memberId: string, from: string, to: string): Promise<DayCheckIn[]> {
    return this.#rows(memberId, 'AND local_day BETWEEN :from AND :to', { from, to });
  }

  async exportRows(memberId: string): Promise<DayCheckIn[]> {
    return this.#rows(memberId, '', {});
  }

  async save(memberId: string, { localDay, ...answers }: DayCheckIn): Promise<void> {
    await this.#query(
      memberId,
      `INSERT INTO day_check_ins (account_id, local_day, answers_sealed)
       VALUES (:memberId, :localDay, :answers)
       ON CONFLICT (account_id, local_day) DO UPDATE SET answers_sealed = EXCLUDED.answers_sealed`,
      { localDay, answers: this.#vault.seal(JSON.stringify(answers)) },
    );
  }

  async remove(memberId: string, localDay: string): Promise<void> {
    await this.#query(
      memberId,
      'DELETE FROM day_check_ins WHERE account_id = :memberId AND local_day = :localDay',
      { localDay },
    );
  }

  async purge(memberId: string): Promise<void> {
    await this.#query(memberId, 'DELETE FROM day_check_ins WHERE account_id = :memberId');
  }

  async #rows(
    memberId: string,
    where: string,
    replacements: Record<string, unknown>,
  ): Promise<DayCheckIn[]> {
    const rows = await this.#query<{ day: string; answers_sealed: string }>(
      memberId,
      `SELECT to_char(local_day, 'YYYY-MM-DD') AS day, answers_sealed
       FROM day_check_ins WHERE account_id = :memberId ${where} ORDER BY local_day`,
      replacements,
    );
    return rows.map((row) => ({
      localDay: row.day, ...JSON.parse(this.#vault.open(row.answers_sealed)) as Answers,
    }));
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

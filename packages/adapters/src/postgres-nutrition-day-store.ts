import { randomUUID } from 'node:crypto';
import type {
  EvolutionGoalStore, RecordedTarget, RecordedTargetStore, WaterStore, WeightGoal,
} from '@x-nurse/application';
import type { Sequelize } from 'sequelize';
import { withAccount } from './group-access';

type TargetRow = {
  day: string;
  calories: number;
  protein_grams: string;
  carbohydrate_grams: string;
  fat_grams: string;
};

const targetColumns = `to_char(effective_day, 'YYYY-MM-DD') AS day, calories, protein_grams,
  carbohydrate_grams, fat_grams`;

const target = (row: TargetRow): RecordedTarget => ({
  effectiveDay: row.day,
  calories: row.calories,
  protein: Number(row.protein_grams),
  carbohydrate: Number(row.carbohydrate_grams),
  fat: Number(row.fat_grams),
});

export type WaterRow = {
  readonly id: string; readonly localDay: string; readonly millilitres: number;
};

/**
 * Recorded targets, water, and goals of one account (014/FR-006, FR-013), read and written
 * as app_customer under the forced account policy.
 */
export default class PostgresNutritionDayStore implements
  RecordedTargetStore, WaterStore, EvolutionGoalStore {
  readonly #sequelize: Sequelize;

  constructor(sequelize: Sequelize) {
    this.#sequelize = sequelize;
  }

  async upTo(memberId: string, localDay: string): Promise<RecordedTarget | null> {
    const rows = await this.#query<TargetRow>(
      memberId,
      `SELECT ${targetColumns} FROM recorded_targets
       WHERE account_id = :memberId AND effective_day <= :localDay
       ORDER BY effective_day DESC LIMIT 1`,
      { localDay },
    );
    return rows[0] ? target(rows[0]) : null;
  }

  async between(memberId: string, from: string, to: string): Promise<RecordedTarget[]> {
    const rows = await this.#query<TargetRow>(
      memberId,
      `SELECT ${targetColumns} FROM recorded_targets
       WHERE account_id = :memberId AND effective_day BETWEEN :from AND :to
       ORDER BY recorded_targets.effective_day`,
      { from, to },
    );
    return rows.map(target);
  }

  async record(memberId: string, value: RecordedTarget): Promise<void> {
    await this.#query(
      memberId,
      `INSERT INTO recorded_targets
         (account_id, effective_day, calories, protein_grams, carbohydrate_grams, fat_grams)
       VALUES (:memberId, :effectiveDay, :calories, :protein, :carbohydrate, :fat)
       ON CONFLICT (account_id, effective_day) DO UPDATE SET
         calories = EXCLUDED.calories, protein_grams = EXCLUDED.protein_grams,
         carbohydrate_grams = EXCLUDED.carbohydrate_grams, fat_grams = EXCLUDED.fat_grams`,
      { ...value },
    );
  }

  async day(
    memberId: string,
    localDay: string,
  ): Promise<{ totalMl: number; lastId: string | null }> {
    const rows = await this.#query<{ total: string | number; last_id: string | null }>(
      memberId,
      `SELECT COALESCE(sum(millilitres), 0) AS total,
              (array_agg(id ORDER BY created_at DESC, id))[1] AS last_id
       FROM water_entries WHERE account_id = :memberId AND local_day = :localDay`,
      { localDay },
    );
    return { totalMl: Number(rows[0]!.total), lastId: rows[0]!.last_id };
  }

  async add(memberId: string, localDay: string, millilitres: number): Promise<string> {
    const id = randomUUID();
    await this.#query(
      memberId,
      // Two records of the same instant keep their order, since the last one can be removed.
      `INSERT INTO water_entries (id, account_id, local_day, millilitres, created_at)
       SELECT :id, :memberId, :localDay, :millilitres,
              GREATEST(clock_timestamp(), max(created_at) + interval '1 microsecond')
       FROM water_entries WHERE account_id = :memberId AND local_day = :localDay`,
      { id, localDay, millilitres },
    );
    return id;
  }

  async remove(memberId: string, id: string): Promise<number | null> {
    const rows = await this.#query<{ millilitres: number }>(
      memberId,
      `DELETE FROM water_entries WHERE id = :id AND account_id = :memberId
       RETURNING millilitres`,
      { id },
    );
    return rows[0]?.millilitres ?? null;
  }

  async goal(memberId: string): Promise<number | null> {
    const rows = await this.#query<{ water_ml: number | null }>(
      memberId,
      'SELECT water_ml FROM nutrition_goals WHERE account_id = :memberId',
    );
    return rows[0]?.water_ml ?? null;
  }

  async setGoal(memberId: string, millilitres: number | null): Promise<void> {
    await this.#query(
      memberId,
      `INSERT INTO nutrition_goals (account_id, water_ml) VALUES (:memberId, :millilitres)
       ON CONFLICT (account_id) DO UPDATE SET water_ml = EXCLUDED.water_ml`,
      { millilitres },
    );
  }

  /** The water of each day that has a record (014/FR-023). */
  async waterByDay(memberId: string, from: string, to: string): Promise<Map<string, number>> {
    const rows = await this.#query<{ day: string; total: string }>(
      memberId,
      `SELECT to_char(local_day, 'YYYY-MM-DD') AS day, sum(millilitres) AS total
       FROM water_entries WHERE account_id = :memberId AND local_day BETWEEN :from AND :to
       GROUP BY local_day`,
      { from, to },
    );
    return new Map(rows.map((row) => [row.day, Number(row.total)]));
  }

  async weightGoal(memberId: string): Promise<WeightGoal | null> {
    const rows = await this.#query<{ weight_kg: string; set_on: string }>(
      memberId,
      `SELECT weight_kg, to_char(weight_set_on, 'YYYY-MM-DD') AS set_on
       FROM nutrition_goals WHERE account_id = :memberId AND weight_kg IS NOT NULL`,
    );
    return rows[0] ? { weightKg: Number(rows[0].weight_kg), setOn: rows[0].set_on } : null;
  }

  /** Sets or clears the target weight and the day it was set (014/FR-021). */
  async setWeightGoal(memberId: string, weightKg: number | null, today: string): Promise<void> {
    await this.#query(
      memberId,
      `INSERT INTO nutrition_goals (account_id, weight_kg, weight_set_on)
       VALUES (:memberId, :weightKg, :setOn)
       ON CONFLICT (account_id) DO UPDATE SET
         weight_kg = EXCLUDED.weight_kg, weight_set_on = EXCLUDED.weight_set_on`,
      { weightKg, setOn: weightKg === null ? null : today },
    );
  }

  async exportRows(memberId: string): Promise<{ targets: RecordedTarget[]; water: WaterRow[] }> {
    const targets = await this.#query<TargetRow>(
      memberId,
      `SELECT ${targetColumns} FROM recorded_targets WHERE account_id = :memberId
       ORDER BY recorded_targets.effective_day`,
    );
    const water = await this.#query<{ id: string; day: string; millilitres: number }>(
      memberId,
      `SELECT id, to_char(local_day, 'YYYY-MM-DD') AS day, millilitres FROM water_entries
       WHERE account_id = :memberId ORDER BY local_day, created_at`,
    );
    return {
      targets: targets.map(target),
      water: water.map((row) => ({
        id: row.id, localDay: row.day, millilitres: row.millilitres,
      })),
    };
  }

  async purge(memberId: string): Promise<void> {
    await ['recorded_targets', 'water_entries', 'nutrition_goals'].reduce(
      async (previous, table) => {
        await previous;
        await this.#query(memberId, `DELETE FROM ${table} WHERE account_id = :memberId`);
      },
      Promise.resolve(),
    );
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

import { randomUUID } from 'node:crypto';
import type {
  EvolutionStore, MealEnergy, NutrientSource, TimelineNote, Variety,
} from '@x-nurse/application';
import { blankMineralKeys, type MacroAmounts, type MealSlot } from '@x-nurse/domain';
import type { Sequelize } from 'sequelize';
import { withAccount } from './group-access';
import type HealthFieldVault from './health-field-vault';

const sum = (key: keyof MacroAmounts, places: number): string => (
  `round(sum(COALESCE((nutrients->>'${key}')::numeric, 0)), ${places}) AS ${key}`
);

const inRange = 'account_id = :memberId AND local_day BETWEEN :from AND :to';

/** True for a food whose four minerals the source left at zero (see BlankMinerals). */
const blankMinerals = blankMineralKeys
  .map((key) => `COALESCE((nutrients->>'${key}')::numeric = 0, false)`).join(' AND ');

const blankList = blankMineralKeys.map((key) => `'${key}'`).join(', ');

type MacroRow = { day: string } & Record<keyof MacroAmounts, string>;

/**
 * The sums of a range, made by the database, and the marks of the timeline (014/FR-020 to
 * FR-026). Everything runs as app_customer under the forced account policy.
 */
export default class PostgresEvolutionStore implements EvolutionStore {
  readonly #sequelize: Sequelize;

  readonly #vault: HealthFieldVault;

  constructor(sequelize: Sequelize, vault: HealthFieldVault) {
    this.#sequelize = sequelize;
    this.#vault = vault;
  }

  /** A day with no entry is absent (014/FR-028). */
  async intakeByDay(
    memberId: string,
    from: string,
    to: string,
  ): Promise<Map<string, MacroAmounts>> {
    const rows = await this.#query<MacroRow>(
      memberId,
      `SELECT to_char(local_day, 'YYYY-MM-DD') AS day, ${sum('calories', 0)},
              ${sum('protein', 1)}, ${sum('carbohydrate', 1)}, ${sum('fat', 1)}
       FROM diary_entries WHERE ${inRange} GROUP BY local_day`,
      { from, to },
    );
    return new Map(rows.map((row) => [row.day, {
      calories: Number(row.calories),
      protein: Number(row.protein),
      carbohydrate: Number(row.carbohydrate),
      fat: Number(row.fat),
    }]));
  }

  /** The mean energy of each meal over the days that had that meal (014/FR-023). */
  async mealEnergy(memberId: string, from: string, to: string): Promise<MealEnergy[]> {
    const rows = await this.#query<{ meal_slot: MealSlot | null; days: string; calories: string }>(
      memberId,
      `SELECT meal_slot, count(*) AS days, round(avg(calories)) AS calories FROM (
         SELECT meal_slot, local_day, ${sum('calories', 3)}
         FROM diary_entries WHERE ${inRange} GROUP BY meal_slot, local_day
       ) meals GROUP BY meal_slot`,
      { from, to },
    );
    return rows.map((row) => ({
      mealSlot: row.meal_slot, days: Number(row.days), calories: Number(row.calories),
    }));
  }

  async nutrientSources(memberId: string, from: string, to: string): Promise<NutrientSource[]> {
    const rows = await this.#query<{ key: string; name: string; total: string; known: string }>(
      memberId,
      `SELECT value.key, COALESCE(logged.food_name, '') AS name,
              sum(value.value::numeric) AS total, count(*) AS known
       FROM (
         SELECT food_name, nutrients, ${blankMinerals} AS blank
         FROM diary_entries WHERE ${inRange}
       ) logged, jsonb_each_text(logged.nutrients) AS value
       WHERE value.value IS NOT NULL
         AND NOT (logged.blank AND value.key IN (${blankList}))
       GROUP BY value.key, logged.food_name
       ORDER BY total DESC, name`,
      { from, to },
    );
    return rows.map((row) => ({
      key: row.key, name: row.name, total: Number(row.total), known: Number(row.known),
    }));
  }

  async variety(memberId: string, from: string, to: string): Promise<Variety> {
    const rows = await this.#query<{ category: string | null; entries: string; foods: string }>(
      memberId,
      `SELECT f.category, count(*) AS entries, count(DISTINCT d.food_name) AS foods
       FROM diary_entries d LEFT JOIN foods f ON f.id = d.food_id
       WHERE d.account_id = :memberId AND d.local_day BETWEEN :from AND :to
       GROUP BY f.category ORDER BY entries DESC, f.category`,
      { from, to },
    );
    const total = (key: 'entries' | 'foods') => (
      rows.reduce((count, row) => count + Number(row[key]), 0)
    );
    return {
      entries: total('entries'),
      foods: total('foods'),
      groups: rows.map((row) => ({ category: row.category, entries: Number(row.entries) })),
    };
  }

  async notes(memberId: string, from: string, to: string): Promise<TimelineNote[]> {
    return this.#notes(memberId, inRange, { from, to });
  }

  async addNote(memberId: string, localDay: string, text: string): Promise<string> {
    const id = randomUUID();
    await this.#query(
      memberId,
      `INSERT INTO timeline_marks (id, account_id, local_day, text_sealed)
       VALUES (:id, :memberId, :localDay, :text)`,
      { id, localDay, text: this.#vault.seal(text) },
    );
    return id;
  }

  async removeNote(memberId: string, id: string): Promise<boolean> {
    const rows = await this.#query(
      memberId,
      'DELETE FROM timeline_marks WHERE id = :id AND account_id = :memberId RETURNING id',
      { id },
    );
    return rows.length === 1;
  }

  /** Every mark of the member, for the export (014/FR-015). */
  async exportRows(memberId: string): Promise<TimelineNote[]> {
    return this.#notes(memberId, 'account_id = :memberId', {});
  }

  async purge(memberId: string): Promise<void> {
    await this.#query(memberId, 'DELETE FROM timeline_marks WHERE account_id = :memberId');
  }

  async #notes(
    memberId: string,
    where: string,
    replacements: Record<string, unknown>,
  ): Promise<TimelineNote[]> {
    const rows = await this.#query<{ id: string; day: string; text_sealed: string }>(
      memberId,
      `SELECT id, to_char(local_day, 'YYYY-MM-DD') AS day, text_sealed
       FROM timeline_marks WHERE ${where} ORDER BY local_day, created_at, id`,
      replacements,
    );
    return rows.map((row) => ({
      id: row.id, localDay: row.day, text: this.#vault.open(row.text_sealed),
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

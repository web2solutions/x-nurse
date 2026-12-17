import type { EnabledReminders, ReminderJobStore } from '@x-nurse/application';
import type { MealSlot, NutritionReminderChoices } from '@x-nurse/domain';
import type { Sequelize, Transaction } from 'sequelize';
import { accountTimeZone, withAccount } from './group-access';

type Row = {
  account_id: string;
  meals_enabled: boolean;
  meal_times: NutritionReminderChoices['meals']['times'];
  water_enabled: boolean;
  water_start: string;
  water_end: string;
  water_every_minutes: number;
};

const columns = `account_id, meals_enabled, meal_times, water_enabled, water_start, water_end,
  water_every_minutes`;

/**
 * Meal and water reminders (014/FR-061, FR-062). The member reads and writes their own row; the
 * job methods run as app_job, which sees the rows that are on and which meals have an entry.
 */
export default class PostgresReminderStore implements ReminderJobStore {
  readonly #sequelize: Sequelize;

  constructor(sequelize: Sequelize) {
    this.#sequelize = sequelize;
  }

  async read(memberId: string): Promise<NutritionReminderChoices | null> {
    const [row] = await this.#asMember<Row>(
      memberId,
      `SELECT ${columns} FROM nutrition_reminders WHERE account_id = :memberId`,
    );
    return row === undefined ? null : PostgresReminderStore.#choices(row);
  }

  async save(memberId: string, { meals, water }: NutritionReminderChoices): Promise<void> {
    await this.#asMember(
      memberId,
      `INSERT INTO nutrition_reminders (${columns})
       VALUES (:memberId, :mealsEnabled, CAST(:times AS jsonb), :waterEnabled, :start, :end,
         :everyMinutes)
       ON CONFLICT (account_id) DO UPDATE SET
         meals_enabled = EXCLUDED.meals_enabled, meal_times = EXCLUDED.meal_times,
         water_enabled = EXCLUDED.water_enabled, water_start = EXCLUDED.water_start,
         water_end = EXCLUDED.water_end, water_every_minutes = EXCLUDED.water_every_minutes`,
      {
        mealsEnabled: meals.enabled,
        times: JSON.stringify(meals.times),
        waterEnabled: water.enabled,
        start: water.start,
        end: water.end,
        everyMinutes: water.everyMinutes,
      },
    );
  }

  async purge(memberId: string): Promise<void> {
    await this.#asMember(memberId, 'DELETE FROM nutrition_reminders WHERE account_id = :memberId');
  }

  async enabled(): Promise<EnabledReminders[]> {
    const rows = await this.#asJob<Row>(`SELECT ${columns} FROM nutrition_reminders`);
    return rows.reduce<Promise<EnabledReminders[]>>(async (previous, row) => [
      ...await previous,
      {
        accountId: row.account_id,
        timeZone: await accountTimeZone(this.#sequelize, row.account_id),
        choices: PostgresReminderStore.#choices(row),
      },
    ], Promise.resolve([]));
  }

  async loggedMeals(accountId: string, localDay: string): Promise<MealSlot[]> {
    const rows = await this.#asJob<{ meal_slot: MealSlot }>(
      `SELECT DISTINCT meal_slot FROM diary_entries
       WHERE account_id = :accountId AND local_day = :localDay AND meal_slot IS NOT NULL`,
      { accountId, localDay },
    );
    return rows.map((row) => row.meal_slot);
  }

  async sentKeys(accountId: string, localDay: string): Promise<string[]> {
    const rows = await this.#asJob<{ reminder_key: string }>(
      `SELECT reminder_key FROM nutrition_reminder_sends
       WHERE account_id = :accountId AND local_day = :localDay`,
      { accountId, localDay },
    );
    return rows.map((row) => row.reminder_key);
  }

  async recordSent(accountId: string, localDay: string, key: string): Promise<void> {
    await this.#asJob(
      `INSERT INTO nutrition_reminder_sends (account_id, local_day, reminder_key)
       VALUES (:accountId, :localDay, :key) ON CONFLICT DO NOTHING`,
      { accountId, localDay, key },
    );
  }

  async sweepSent(before: string): Promise<void> {
    await this.#asJob('DELETE FROM nutrition_reminder_sends WHERE local_day < :before', { before });
  }

  static #choices(row: Row): NutritionReminderChoices {
    return {
      meals: { enabled: row.meals_enabled, times: row.meal_times },
      water: {
        enabled: row.water_enabled,
        start: row.water_start,
        end: row.water_end,
        everyMinutes: row.water_every_minutes,
      },
    };
  }

  async #asMember<Result>(
    memberId: string,
    sql: string,
    replacements: Record<string, unknown> = {},
  ): Promise<Result[]> {
    return withAccount(this.#sequelize, memberId, (transaction) => (
      this.#query<Result>(transaction, sql, { ...replacements, memberId })
    ));
  }

  async #asJob<Result>(
    sql: string,
    replacements: Record<string, unknown> = {},
  ): Promise<Result[]> {
    return this.#sequelize.transaction(async (transaction) => {
      await this.#sequelize.query('SET LOCAL ROLE app_job', { transaction });
      return this.#query<Result>(transaction, sql, replacements);
    });
  }

  async #query<Result>(
    transaction: Transaction,
    sql: string,
    replacements: Record<string, unknown>,
  ): Promise<Result[]> {
    const [rows] = await this.#sequelize.query(sql, { replacements, transaction });
    return rows as Result[];
  }
}

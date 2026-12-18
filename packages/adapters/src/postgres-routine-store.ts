import type { RoutinePlan, RoutineRecord, RoutineStore } from '@x-nurse/application';
import type { Sequelize, Transaction } from 'sequelize';
import { withAccount } from './group-access';

type RoutineRow = {
  id: string;
  account_id: string;
  title: string;
  created_at: Date;
  goal: RoutinePlan['goal'] | null;
  days_per_week: number | null;
  session_minutes: number | null;
  equipment_set: RoutinePlan['equipment'] | null;
  level: RoutinePlan['level'] | null;
  replaced_at: Date | null;
};

const routineColumns = `id, account_id, title, created_at, goal, days_per_week, session_minutes,
  equipment_set, level, replaced_at`;

type DayRow = { id: string; routine_id: string; position: number; label: string };

type LineRow = {
  id: string;
  day_id: string;
  position: number;
  exercise_name: string;
  set_count: number;
  rep_low: number;
  rep_high: number;
  rest_seconds: number | null;
  target_load_kg: string | null;
};

/** The member's routines, every call inside the account's row-level security scope. */
export default class PostgresRoutineStore implements RoutineStore {
  readonly #sequelize: Sequelize;

  constructor(sequelize: Sequelize) {
    this.#sequelize = sequelize;
  }

  async list(memberId: string): Promise<RoutineRecord[]> {
    return withAccount(this.#sequelize, memberId, (transaction) => this.#routines(
      transaction,
      'WHERE account_id = :memberId ORDER BY created_at',
      { memberId },
    ));
  }

  async find(memberId: string, id: string): Promise<RoutineRecord | null> {
    const found = await withAccount(this.#sequelize, memberId, (transaction) => this.#routines(
      transaction,
      'WHERE account_id = :memberId AND id = :id',
      { memberId, id },
    ));
    return found[0] ?? null;
  }

  async save(routine: RoutineRecord): Promise<void> {
    await withAccount(this.#sequelize, routine.memberId, (transaction) => (
      this.#write(transaction, routine)
    ));
  }

  async activePlan(memberId: string): Promise<RoutineRecord | null> {
    const found = await withAccount(this.#sequelize, memberId, (transaction) => this.#routines(
      transaction,
      'WHERE account_id = :memberId AND goal IS NOT NULL AND replaced_at IS NULL',
      { memberId },
    ));
    return found[0] ?? null;
  }

  async replacePlan(routine: RoutineRecord, at: Date): Promise<void> {
    await withAccount(this.#sequelize, routine.memberId, async (transaction) => {
      await this.#query(
        transaction,
        `UPDATE routines SET replaced_at = :at
         WHERE account_id = :memberId AND goal IS NOT NULL AND replaced_at IS NULL`,
        { memberId: routine.memberId, at },
      );
      await this.#write(transaction, routine);
    });
  }

  async #write(transaction: Transaction, routine: RoutineRecord): Promise<void> {
    const plan = routine.plan ?? null;
    await this.#query(
      transaction,
      `INSERT INTO routines (id, account_id, title, created_at, goal, days_per_week,
         session_minutes, equipment_set, level, replaced_at)
       VALUES (:id, :accountId, :title, :createdAt, :goal, :daysPerWeek, :sessionMinutes,
         :equipment, :level, :replacedAt)
       ON CONFLICT (id) DO UPDATE SET title = EXCLUDED.title`,
      {
        id: routine.id,
        accountId: routine.memberId,
        title: routine.title,
        createdAt: routine.createdAt,
        goal: plan?.goal ?? null,
        daysPerWeek: plan?.daysPerWeek ?? null,
        sessionMinutes: plan?.sessionMinutes ?? null,
        equipment: plan?.equipment ?? null,
        level: plan?.level ?? null,
        replacedAt: plan?.replacedAt ?? null,
      },
    );
    await this.#query(
      transaction,
      `DELETE FROM routine_exercises WHERE day_id IN
         (SELECT id FROM routine_days WHERE routine_id = :id)`,
      { id: routine.id },
    );
    await this.#query(
      transaction,
      'DELETE FROM routine_days WHERE routine_id = :id',
      { id: routine.id },
    );
    await routine.days.reduce(async (previous, day, dayIndex) => {
      await previous;
      await this.#query(
        transaction,
        'INSERT INTO routine_days (id, routine_id, position, label) VALUES (:id, :routineId, :position, :label)',
        {
          id: day.id, routineId: routine.id, position: dayIndex, label: day.label,
        },
      );
      await day.lines.reduce(async (linePrevious, line, lineIndex) => {
        await linePrevious;
        await this.#query(
          transaction,
          `INSERT INTO routine_exercises (id, day_id, position, exercise_name, set_count,
             rep_low, rep_high, rest_seconds, target_load_kg)
           VALUES (:id, :dayId, :position, :exerciseName, :setCount, :repLow, :repHigh,
             :restSeconds, :targetLoadKg)`,
          {
            id: line.id,
            dayId: day.id,
            position: lineIndex,
            exerciseName: line.exerciseName,
            setCount: line.setCount,
            repLow: line.repLow,
            repHigh: line.repHigh,
            restSeconds: line.restSeconds,
            targetLoadKg: line.targetLoadKg,
          },
        );
      }, Promise.resolve());
    }, Promise.resolve());
  }

  async setTargetLoad(memberId: string, lineId: string, loadKg: number | null): Promise<boolean> {
    const [, metadata] = await withAccount(this.#sequelize, memberId, (transaction) => (
      this.#sequelize.query(
        `UPDATE routine_exercises SET target_load_kg = :loadKg
         WHERE id = :lineId
           AND day_id IN (
             SELECT d.id FROM routine_days d JOIN routines r ON r.id = d.routine_id
             WHERE r.account_id = :memberId
           )`,
        {
          replacements: { memberId, lineId, loadKg },
          transaction,
        },
      )
    ));
    return ((metadata as { rowCount?: number } | undefined)?.rowCount ?? 0) > 0;
  }

  async deleteAll(memberId: string): Promise<void> {
    await withAccount(this.#sequelize, memberId, (transaction) => this.#query(
      transaction,
      'DELETE FROM routines WHERE account_id = :memberId',
      { memberId },
    ));
  }

  async #routines(
    transaction: Transaction,
    clause: string,
    replacements: Record<string, unknown>,
  ): Promise<RoutineRecord[]> {
    const rows = await this.#query(
      transaction,
      `SELECT ${routineColumns} FROM routines ${clause}`,
      replacements,
    ) as unknown as RoutineRow[];
    if (rows.length === 0) {
      return [];
    }
    const days = await this.#query(
      transaction,
      'SELECT id, routine_id, position, label FROM routine_days WHERE routine_id IN (:ids) ORDER BY position',
      { ids: rows.map((row) => row.id) },
    ) as unknown as DayRow[];
    const lines = await this.#query(
      transaction,
      `SELECT id, day_id, position, exercise_name, set_count, rep_low, rep_high, rest_seconds,
         target_load_kg
       FROM routine_exercises
       WHERE day_id IN (:dayIds)
       ORDER BY position`,
      { dayIds: days.map((day) => day.id) },
    ) as unknown as LineRow[];
    return rows.map((row) => PostgresRoutineStore.#record(row, days, lines));
  }

  async #query(
    transaction: Transaction,
    sql: string,
    replacements: Record<string, unknown>,
  ): Promise<unknown[]> {
    const [rows] = await this.#sequelize.query(sql, { replacements, transaction });
    return rows as unknown[];
  }

  static #plan(row: RoutineRow): RoutinePlan | null {
    const {
      goal, days_per_week: daysPerWeek, session_minutes: sessionMinutes, equipment_set: equipment,
      level, replaced_at: replacedAt,
    } = row;
    if (goal === null || daysPerWeek === null || sessionMinutes === null || equipment === null
      || level === null) {
      return null;
    }
    return {
      goal,
      daysPerWeek,
      sessionMinutes: sessionMinutes as RoutinePlan['sessionMinutes'],
      equipment,
      level,
      replacedAt: replacedAt === null ? null : new Date(replacedAt),
    };
  }

  static #record(row: RoutineRow, days: DayRow[], lines: LineRow[]): RoutineRecord {
    return {
      id: row.id,
      memberId: row.account_id,
      title: row.title,
      createdAt: new Date(row.created_at),
      plan: PostgresRoutineStore.#plan(row),
      days: days
        .filter((day) => day.routine_id === row.id)
        .map((day) => ({
          id: day.id,
          label: day.label,
          lines: lines
            .filter((line) => line.day_id === day.id)
            .map((line) => ({
              id: line.id,
              exerciseName: line.exercise_name,
              setCount: line.set_count,
              repLow: line.rep_low,
              repHigh: line.rep_high,
              restSeconds: line.rest_seconds,
              targetLoadKg: line.target_load_kg === null ? null : Number(line.target_load_kg),
            })),
        })),
    };
  }
}

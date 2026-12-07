import type { ExerciseRecord, ExerciseStore } from '@x-nurse/application';
import type { Sequelize, Transaction } from 'sequelize';

type ExerciseRow = {
  id: string;
  name: string;
  normalized_name: string;
  primary_muscle: string | null;
  muscle_confirmed: boolean;
  conflicting_muscle: string | null;
  equipment: string | null;
  retired_at: Date | null;
};

const columns = `id, name, normalized_name, primary_muscle, muscle_confirmed, conflicting_muscle,
  equipment, retired_at`;

/** The exercise library: members and the public pages read it, operators and the import write. */
export default class PostgresExerciseStore implements ExerciseStore {
  readonly #sequelize: Sequelize;

  constructor(sequelize: Sequelize) {
    this.#sequelize = sequelize;
  }

  async listLibrary(): Promise<ExerciseRecord[]> {
    return this.#as('app_customer', async (transaction) => {
      const rows = await this.#query(
        transaction,
        `SELECT ${columns} FROM library_exercises ORDER BY name`,
        {},
      ) as unknown as ExerciseRow[];
      return rows.map(PostgresExerciseStore.#record);
    });
  }

  async find(id: string): Promise<ExerciseRecord | null> {
    return this.#one((transaction) => this.#query(
      transaction,
      `SELECT ${columns} FROM library_exercises WHERE id = :id`,
      { id },
    ), 'app_operator');
  }

  async findByNormalized(normalizedName: string): Promise<ExerciseRecord | null> {
    return this.#one((transaction) => this.#query(
      transaction,
      `SELECT ${columns} FROM library_exercises WHERE normalized_name = :normalizedName`,
      { normalizedName },
    ), 'app_operator');
  }

  async save(exercise: ExerciseRecord): Promise<void> {
    await this.#as('app_operator', (transaction) => this.#query(
      transaction,
      `INSERT INTO library_exercises (id, name, normalized_name, primary_muscle,
         muscle_confirmed, conflicting_muscle, equipment, retired_at)
       VALUES (:id, :name, :normalizedName, :primaryMuscle, :muscleConfirmed,
         :conflictingMuscle, :equipment, :retiredAt)
       ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name,
         normalized_name = EXCLUDED.normalized_name,
         primary_muscle = EXCLUDED.primary_muscle,
         muscle_confirmed = EXCLUDED.muscle_confirmed,
         conflicting_muscle = EXCLUDED.conflicting_muscle,
         equipment = EXCLUDED.equipment,
         retired_at = EXCLUDED.retired_at`,
      {
        id: exercise.id,
        name: exercise.name,
        normalizedName: exercise.normalizedName,
        primaryMuscle: exercise.primaryMuscle,
        muscleConfirmed: exercise.muscleConfirmed,
        conflictingMuscle: exercise.conflictingMuscle,
        equipment: exercise.equipment,
        retiredAt: exercise.retiredAt,
      },
    ));
  }

  async #one(
    select: (transaction: Transaction) => Promise<unknown[]>,
    role: 'app_customer' | 'app_operator',
  ): Promise<ExerciseRecord | null> {
    const rows = await this.#as(role, select) as unknown as ExerciseRow[];
    const row = rows[0];
    return row ? PostgresExerciseStore.#record(row) : null;
  }

  async #query(
    transaction: Transaction,
    sql: string,
    replacements: Record<string, unknown>,
  ): Promise<unknown[]> {
    const [rows] = await this.#sequelize.query(sql, { replacements, transaction });
    return rows as unknown[];
  }

  async #as<T>(
    role: 'app_customer' | 'app_operator',
    work: (transaction: Transaction) => Promise<T>,
  ): Promise<T> {
    return this.#sequelize.transaction(async (transaction) => {
      await this.#sequelize.query(`SET LOCAL ROLE ${role}`, { transaction });
      return work(transaction);
    });
  }

  static #record(row: ExerciseRow): ExerciseRecord {
    return {
      id: row.id,
      name: row.name,
      normalizedName: row.normalized_name,
      primaryMuscle: row.primary_muscle,
      muscleConfirmed: row.muscle_confirmed,
      conflictingMuscle: row.conflicting_muscle,
      equipment: row.equipment,
      retiredAt: row.retired_at ? new Date(row.retired_at) : null,
    };
  }
}

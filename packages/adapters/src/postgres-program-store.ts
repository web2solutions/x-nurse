import type { DayInput, ProgramRecord, ProgramStore } from '@x-nurse/application';
import type { Sequelize, Transaction } from 'sequelize';

type ProgramRow = {
  id: string;
  title: string;
  source_key: string;
  external_id: string;
  retired_at: Date | null;
  operator_edited_at: Date | null;
  confirmed_fields: string[] | string;
};

type DayRow = { id: string; program_id: string; position: number; label: string };

type LineRow = {
  id: string;
  day_id: string;
  position: number;
  exercise_name: string;
  set_count: number;
  rep_low: number;
  rep_high: number;
  rest_seconds: number | null;
};

const programColumns = `id, title, source_key, external_id, retired_at, operator_edited_at,
  confirmed_fields`;

/** The text[] literal both the pg driver and the PGlite test database accept. */
const toTextArray = (fields: string[]): string => (
  `{${fields.map((field) => `"${field.replaceAll('"', '')}"`).join(',')}}`
);

/** Reads a text[] back: the pg driver gives an array, PGlite gives the literal. */
const fromTextArray = (value: string[] | string): string[] => {
  if (Array.isArray(value)) {
    return value;
  }
  const inner = value.replace(/^\{|\}$/gu, '');
  if (inner.trim() === '') {
    return [];
  }
  return inner.split(',').map((field) => field.replace(/^"|"$/gu, ''));
};

/** The shared program catalog: members read it, operators and the import write it. */
export default class PostgresProgramStore implements ProgramStore {
  readonly #sequelize: Sequelize;

  constructor(sequelize: Sequelize) {
    this.#sequelize = sequelize;
  }

  async listCatalog(): Promise<ProgramRecord[]> {
    return this.#as('app_customer', (transaction) => this.#programs(
      transaction,
      'ORDER BY title',
      {},
    ));
  }

  async listForBackoffice(): Promise<ProgramRecord[]> {
    // The backoffice reviews retired programs too, so this reads as the operator role, whose
    // policy sees every row; the member catalog above stays filtered by its own policy.
    return this.#as('app_operator', (transaction) => this.#programs(
      transaction,
      'ORDER BY title',
      {},
    ));
  }

  async find(id: string): Promise<ProgramRecord | null> {
    const found = await this.#as('app_operator', (transaction) => this.#programs(
      transaction,
      'WHERE p.id = :id',
      { id },
    ));
    return found[0] ?? null;
  }

  async findBySource(sourceKey: string, externalId: string): Promise<ProgramRecord | null> {
    const found = await this.#as('app_operator', (transaction) => this.#programs(
      transaction,
      'WHERE p.source_key = :sourceKey AND p.external_id = :externalId',
      { sourceKey, externalId },
    ));
    return found[0] ?? null;
  }

  async save(program: ProgramRecord): Promise<void> {
    await this.#as('app_operator', async (transaction) => {
      await this.#query(
        transaction,
        `INSERT INTO programs (id, title, source_key, external_id, retired_at,
           operator_edited_at, confirmed_fields)
         VALUES (:id, :title, :sourceKey, :externalId, :retiredAt, :operatorEditedAt,
           :confirmedFields)
         ON CONFLICT (id) DO UPDATE SET title = EXCLUDED.title,
           retired_at = EXCLUDED.retired_at,
           operator_edited_at = EXCLUDED.operator_edited_at,
           confirmed_fields = EXCLUDED.confirmed_fields`,
        PostgresProgramStore.#values(program),
      );
      await this.#replaceDays(transaction, program.id, program.days);
    });
  }

  async retire(id: string, at: Date): Promise<void> {
    await this.#as('app_operator', (transaction) => this.#query(
      transaction,
      'UPDATE programs SET retired_at = :at WHERE id = :id',
      { id, at },
    ));
  }

  async edit(id: string, patch: { title?: string; days?: DayInput[] }, at: Date): Promise<void> {
    await this.#as('app_operator', async (transaction) => {
      if (patch.title !== undefined) {
        await this.#query(
          transaction,
          'UPDATE programs SET title = :title WHERE id = :id',
          { id, title: patch.title.trim() },
        );
      }
      if (patch.days !== undefined) {
        const days = patch.days.map((day, dayIndex) => ({
          id: `${id}-d${dayIndex}`,
          label: day.label,
          lines: day.lines.map((line, lineIndex) => ({
            id: `${id}-d${dayIndex}-l${lineIndex}`,
            ...line,
          })),
        }));
        await this.#replaceDays(transaction, id, days);
      }
      await this.#query(
        transaction,
        'UPDATE programs SET operator_edited_at = :at WHERE id = :id',
        { id, at },
      );
    });
  }

  async #replaceDays(
    transaction: Transaction,
    programId: string,
    days: ProgramRecord['days'],
  ): Promise<void> {
    await this.#query(
      transaction,
      `DELETE FROM program_exercises WHERE day_id IN
         (SELECT id FROM program_days WHERE program_id = :programId)`,
      { programId },
    );
    await this.#query(
      transaction,
      'DELETE FROM program_days WHERE program_id = :programId',
      { programId },
    );
    await days.reduce(async (previous, day, dayIndex) => {
      await previous;
      await this.#query(
        transaction,
        'INSERT INTO program_days (id, program_id, position, label) VALUES (:id, :programId, :position, :label)',
        {
          id: day.id, programId, position: dayIndex, label: day.label,
        },
      );
      await day.lines.reduce(async (linePrevious, line, lineIndex) => {
        await linePrevious;
        await this.#query(
          transaction,
          `INSERT INTO program_exercises (id, day_id, position, exercise_name, set_count,
             rep_low, rep_high, rest_seconds)
           VALUES (:id, :dayId, :position, :exerciseName, :setCount, :repLow, :repHigh,
             :restSeconds)`,
          {
            id: line.id,
            dayId: day.id,
            position: lineIndex,
            exerciseName: line.exerciseName,
            setCount: line.setCount,
            repLow: line.repLow,
            repHigh: line.repHigh,
            restSeconds: line.restSeconds,
          },
        );
      }, Promise.resolve());
    }, Promise.resolve());
  }

  async #programs(
    transaction: Transaction,
    clause: string,
    replacements: Record<string, unknown>,
  ): Promise<ProgramRecord[]> {
    const rows = await this.#query(
      transaction,
      `SELECT ${programColumns} FROM programs p ${clause}`,
      replacements,
    ) as unknown as ProgramRow[];
    if (rows.length === 0) {
      return [];
    }
    const days = await this.#query(
      transaction,
      'SELECT id, program_id, position, label FROM program_days WHERE program_id IN (:ids) ORDER BY position',
      { ids: rows.map((row) => row.id) },
    ) as unknown as DayRow[];
    // An empty IN list is invalid SQL; a program without days has no lines either.
    const lines = days.length === 0
      ? []
      : await this.#query(
        transaction,
        `SELECT id, day_id, position, exercise_name, set_count, rep_low, rep_high, rest_seconds
         FROM program_exercises
         WHERE day_id IN (:dayIds)
         ORDER BY position`,
        { dayIds: days.map((day) => day.id) },
      ) as unknown as LineRow[];
    return rows.map((row) => PostgresProgramStore.#record(row, days, lines));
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

  static #values(program: ProgramRecord): Record<string, unknown> {
    return {
      id: program.id,
      title: program.title,
      sourceKey: program.sourceKey,
      externalId: program.externalId,
      retiredAt: program.retiredAt,
      operatorEditedAt: program.operatorEditedAt,
      confirmedFields: toTextArray(program.confirmedFields),
    };
  }

  static #record(row: ProgramRow, days: DayRow[], lines: LineRow[]): ProgramRecord {
    const confirmed = fromTextArray(row.confirmed_fields);
    return {
      id: row.id,
      title: row.title,
      sourceKey: row.source_key,
      externalId: row.external_id,
      retiredAt: row.retired_at ? new Date(row.retired_at) : null,
      operatorEditedAt: row.operator_edited_at ? new Date(row.operator_edited_at) : null,
      confirmedFields: confirmed,
      days: days
        .filter((day) => day.program_id === row.id)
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
            })),
        })),
    };
  }
}

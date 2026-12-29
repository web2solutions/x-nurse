import type {
  SessionStore,
  SetRecord,
  TrainingSessionRecord,
} from '@x-nurse/application';
import type { Sequelize, Transaction } from 'sequelize';
import { BackendError } from '@x-nurse/domain';
import { withAccount } from './group-access';

type SessionRow = {
  id: string;
  account_id: string;
  status: 'draft' | 'completed';
  local_day: string | Date;
  routine_id: string | null;
  routine_day_id: string | null;
  routine_title: string | null;
  updated_at: Date;
  completed_at: Date | null;
};

type SetRow = {
  id: string;
  session_id: string;
  position: number;
  exercise_name: string;
  primary_muscle: string | null;
  load_kg: string;
  reps: number;
  kind: SetRecord['kind'];
  rpe: number | null;
  superset_group: string | null;
  rest_seconds: number | null;
  plates: SetRecord['plates'] | string | null;
};

const sessionColumns = `id, account_id, status, local_day, routine_id, routine_day_id,
  routine_title, updated_at, completed_at`;

const setColumns = `id, session_id, position, exercise_name, primary_muscle, load_kg, reps, kind,
  rpe, superset_group, rest_seconds, plates`;

/**
 * The member's sessions and sets. Reads and writes run in the account scope of the request;
 * the 24-hour draft sweep runs as app_job, the one role that may touch every account's stale
 * drafts (007/plan section 6).
 */
export default class PostgresSessionStore implements SessionStore {
  readonly #sequelize: Sequelize;

  readonly #accountId: string | null;

  constructor(sequelize: Sequelize, accountId: string | null = null) {
    this.#sequelize = sequelize;
    this.#accountId = accountId;
  }

  async create(session: TrainingSessionRecord): Promise<void> {
    await withAccount(this.#sequelize, session.memberId, (transaction) => this.#query(
      transaction,
      `INSERT INTO training_sessions (id, account_id, status, local_day, routine_id,
         routine_day_id, routine_title, updated_at, completed_at)
       VALUES (:id, :accountId, :status, :localDay, :routineId, :routineDayId, :routineTitle,
         :updatedAt, :completedAt)`,
      {
        id: session.id,
        accountId: session.memberId,
        status: session.status,
        localDay: session.localDay,
        routineId: session.routineId,
        routineDayId: session.routineDayId,
        routineTitle: session.routineTitle,
        updatedAt: session.updatedAt,
        completedAt: session.completedAt,
      },
    ));
  }

  async find(memberId: string, id: string): Promise<TrainingSessionRecord | null> {
    const found = await withAccount(this.#sequelize, memberId, (transaction) => this.#sessions(
      transaction,
      'WHERE account_id = :memberId AND id = :id',
      { memberId, id },
    ));
    return found[0] ?? null;
  }

  async addSet(set: SetRecord, updatedAt: Date): Promise<void> {
    const accountId = this.#scopedAccount();
    await withAccount(this.#sequelize, accountId, async (transaction) => {
      await this.#query(
        transaction,
        `INSERT INTO training_sets (id, session_id, position, exercise_name, primary_muscle,
           load_kg, reps, kind, rpe, superset_group, rest_seconds, plates)
         VALUES (:id, :sessionId, :position, :exerciseName, :primaryMuscle, :loadKg, :reps,
           :kind, :rpe, :supersetGroup, :restSeconds, :plates)`,
        {
          id: set.id,
          sessionId: set.sessionId,
          position: set.position,
          exerciseName: set.exerciseName,
          primaryMuscle: set.primaryMuscle,
          loadKg: set.loadKg,
          reps: set.reps,
          kind: set.kind,
          rpe: set.rpe,
          supersetGroup: set.supersetGroup,
          restSeconds: set.restSeconds,
          plates: set.plates === null ? null : JSON.stringify(set.plates),
        },
      );
      await this.#query(
        transaction,
        'UPDATE training_sessions SET updated_at = :updatedAt WHERE id = :sessionId',
        { sessionId: set.sessionId, updatedAt },
      );
    });
  }

  async complete(memberId: string, id: string, at: Date): Promise<void> {
    await withAccount(this.#sequelize, memberId, (transaction) => this.#query(
      transaction,
      `UPDATE training_sessions
       SET status = 'completed', completed_at = :at, updated_at = :at
       WHERE account_id = :memberId AND id = :id`,
      { memberId, id, at },
    ));
  }

  async allSessions(memberId: string): Promise<TrainingSessionRecord[]> {
    return withAccount(this.#sequelize, memberId, (transaction) => this.#sessions(
      transaction,
      'WHERE account_id = :memberId ORDER BY local_day DESC, updated_at DESC',
      { memberId },
    ));
  }

  async completedSessions(memberId: string): Promise<TrainingSessionRecord[]> {
    return withAccount(this.#sequelize, memberId, (transaction) => this.#sessions(
      transaction,
      `WHERE account_id = :memberId AND status = 'completed'
       ORDER BY local_day DESC, updated_at DESC`,
      { memberId },
    ));
  }

  async deleteStaleDrafts(cutoff: Date): Promise<number> {
    const [, metadata] = await this.#sequelize.transaction(async (transaction) => {
      await this.#sequelize.query('SET LOCAL ROLE app_job', { transaction });
      return this.#sequelize.query(
        'DELETE FROM training_sessions WHERE status = \'draft\' AND updated_at < :cutoff',
        { replacements: { cutoff }, transaction },
      );
    });
    return (metadata as { rowCount?: number } | undefined)?.rowCount ?? 0;
  }

  async deleteAll(memberId: string): Promise<void> {
    await withAccount(this.#sequelize, memberId, (transaction) => this.#query(
      transaction,
      'DELETE FROM training_sessions WHERE account_id = :memberId',
      { memberId },
    ));
  }

  #scopedAccount(): string {
    if (this.#accountId === null) {
      throw new BackendError('internal', 'session.no_scope', 'session store without an account scope');
    }
    return this.#accountId;
  }

  async #sessions(
    transaction: Transaction,
    clause: string,
    replacements: Record<string, unknown>,
  ): Promise<TrainingSessionRecord[]> {
    const rows = await this.#query(
      transaction,
      `SELECT ${sessionColumns} FROM training_sessions ${clause}`,
      replacements,
    ) as unknown as SessionRow[];
    if (rows.length === 0) {
      return [];
    }
    const sets = await this.#query(
      transaction,
      `SELECT ${setColumns} FROM training_sets WHERE session_id IN (:ids) ORDER BY position`,
      { ids: rows.map((row) => row.id) },
    ) as unknown as SetRow[];
    return rows.map((row) => PostgresSessionStore.#record(row, sets));
  }

  async #query(
    transaction: Transaction,
    sql: string,
    replacements: Record<string, unknown>,
  ): Promise<unknown[]> {
    const [rows] = await this.#sequelize.query(sql, { replacements, transaction });
    return rows as unknown[];
  }

  static #record(row: SessionRow, sets: SetRow[]): TrainingSessionRecord {
    return {
      id: row.id,
      memberId: row.account_id,
      status: row.status,
      localDay: typeof row.local_day === 'string'
        ? row.local_day.slice(0, 10)
        : row.local_day.toISOString().slice(0, 10),
      routineId: row.routine_id,
      routineDayId: row.routine_day_id,
      routineTitle: row.routine_title,
      updatedAt: new Date(row.updated_at),
      completedAt: row.completed_at ? new Date(row.completed_at) : null,
      sets: sets
        .filter((set) => set.session_id === row.id)
        .map((set) => PostgresSessionStore.#set(set)),
    };
  }

  static #set(row: SetRow): SetRecord {
    const plates = typeof row.plates === 'string'
      ? JSON.parse(row.plates) as SetRecord['plates']
      : row.plates;
    return {
      id: row.id,
      sessionId: row.session_id,
      position: row.position,
      exerciseName: row.exercise_name,
      primaryMuscle: row.primary_muscle,
      loadKg: Number(row.load_kg),
      reps: row.reps,
      kind: row.kind,
      rpe: row.rpe,
      supersetGroup: row.superset_group,
      restSeconds: row.rest_seconds,
      plates,
    };
  }
}

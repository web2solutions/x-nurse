import type { PhotoRow, ProgressStore, WeightRow } from '@x-nurse/application';
import type { Sequelize, Transaction } from 'sequelize';
import { withGroup } from './group-access';
import HealthFieldVault from './health-field-vault';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

/**
 * Member weight records and progress photos on Postgres (012/FR-010, FR-011). Notes are health
 * fields: sealed before they are written, opened after they are read (002/T-114).
 */
export default class PostgresProgressStore implements ProgressStore {
  readonly #sequelize: Sequelize;

  readonly #vault: HealthFieldVault;

  constructor(sequelize: Sequelize, vault: HealthFieldVault) {
    this.#sequelize = sequelize;
    this.#vault = vault;
  }

  async memberExists(groupId: string, memberId: string): Promise<boolean> {
    const rows = await withGroup(this.#sequelize, groupId, (transaction) => this.#query(
      transaction,
      'SELECT id FROM members WHERE id = :memberId AND active = true',
      { memberId },
    ));
    return rows.length === 1;
  }

  async weights(groupId: string, memberId: string): Promise<WeightRow[]> {
    const rows = await withGroup(this.#sequelize, groupId, (transaction) => this.#query(
      transaction,
      `SELECT to_char(local_day, 'YYYY-MM-DD') AS day, weight_kg, note
       FROM member_weights WHERE member_id = :memberId
       ORDER BY local_day`,
      { memberId },
    )) as { day: string; weight_kg: string | number; note: string | null }[];
    return rows.map((row) => ({
      day: row.day,
      weightKg: Number(row.weight_kg),
      note: row.note === null ? null : this.#vault.open(row.note),
    }));
  }

  async upsertWeight(
    groupId: string,
    memberId: string,
    day: string,
    weightKg: number,
    note: string | null,
    at: Date,
  ): Promise<void> {
    await withGroup(this.#sequelize, groupId, (transaction) => this.#query(
      transaction,
      `INSERT INTO member_weights (group_id, member_id, local_day, weight_kg, note, updated_at)
       VALUES (:groupId, :memberId, CAST(:day AS date), :weightKg, :note, :at)
       ON CONFLICT (member_id, local_day) DO UPDATE
       SET weight_kg = EXCLUDED.weight_kg, note = EXCLUDED.note, updated_at = EXCLUDED.updated_at`,
      {
        groupId,
        memberId,
        day,
        weightKg,
        note: note === null ? null : this.#vault.seal(note),
        at,
      },
    ));
  }

  async deleteWeight(groupId: string, memberId: string, day: string): Promise<boolean> {
    return withGroup(this.#sequelize, groupId, async (transaction) => {
      await this.#query(
        transaction,
        'DELETE FROM progress_photos WHERE member_id = :memberId AND local_day = CAST(:day AS date)',
        { memberId, day },
      );
      const removed = await this.#query(
        transaction,
        `DELETE FROM member_weights WHERE member_id = :memberId AND local_day = CAST(:day AS date)
         RETURNING member_id`,
        { memberId, day },
      );
      return removed.length === 1;
    });
  }

  async photos(
    groupId: string,
    memberId: string,
    days: string[],
  ): Promise<(PhotoRow & { day: string })[]> {
    if (days.length === 0) {
      return [];
    }
    const rows = await withGroup(this.#sequelize, groupId, (transaction) => this.#query(
      transaction,
      `SELECT id, to_char(local_day, 'YYYY-MM-DD') AS day, angle, file_id, note, created_at
       FROM progress_photos
       WHERE member_id = :memberId AND local_day IN (:days)
       ORDER BY created_at`,
      { memberId, days },
    )) as {
      id: string; day: string; angle: PhotoRow['angle']; file_id: string;
      note: string | null; created_at: Date;
    }[];
    return rows.map((row) => ({
      id: row.id,
      day: row.day,
      angle: row.angle,
      note: row.note === null ? null : this.#vault.open(row.note),
      fileId: row.file_id,
      createdAt: row.created_at,
    }));
  }

  async upsertPhoto(
    groupId: string,
    row: PhotoRow & { memberId: string; day: string },
  ): Promise<string | null> {
    return withGroup(this.#sequelize, groupId, async (transaction) => {
      const previous = await this.#query(
        transaction,
        `DELETE FROM progress_photos
         WHERE member_id = :memberId AND local_day = CAST(:day AS date) AND angle = :angle
         RETURNING file_id`,
        { memberId: row.memberId, day: row.day, angle: row.angle },
      ) as { file_id: string }[];
      await this.#query(
        transaction,
        `INSERT INTO progress_photos (id, group_id, member_id, local_day, angle, file_id, note, created_at)
         VALUES (:id, :groupId, :memberId, CAST(:day AS date), :angle, :fileId, :note, :createdAt)`,
        {
          id: row.id,
          groupId,
          memberId: row.memberId,
          day: row.day,
          angle: row.angle,
          fileId: row.fileId,
          note: row.note === null ? null : this.#vault.seal(row.note),
          createdAt: row.createdAt,
        },
      );
      return previous[0]?.file_id ?? null;
    });
  }

  async deletePhoto(groupId: string, photoId: string, onlyMember?: string): Promise<string | null> {
    if (!uuid.test(photoId)) {
      return null;
    }
    return withGroup(this.#sequelize, groupId, async (transaction) => {
      const removed = await this.#query(
        transaction,
        `DELETE FROM progress_photos WHERE id = :photoId
           AND (:onlyMember::uuid IS NULL OR member_id = :onlyMember) RETURNING file_id`,
        { photoId, onlyMember: onlyMember ?? null },
      ) as { file_id: string }[];
      return removed[0]?.file_id ?? null;
    });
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

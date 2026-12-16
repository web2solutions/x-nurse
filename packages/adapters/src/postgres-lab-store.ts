import type {
  LabOrigin, LabRow, LabSource, LabStore, LabValue,
} from '@x-nurse/application';
import type { Sequelize, Transaction } from 'sequelize';
import { withGroup } from './group-access';
import HealthFieldVault from './health-field-vault';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

type LabResultRow = {
  id: string; member_id: string; member_name: string; collected_on: string;
  source: LabSource; origin: LabOrigin; file_id: string | null; file_content_type: string | null;
  created_at: Date;
};

/**
 * Lab results on Postgres (012/FR-020, FR-021). The analyte value is a health field: sealed at
 * rest like the dose notes (002/T-114, 001/NFR-001); the analyte name and unit stay readable
 * so the list can group them, the same exposure as a product name on a protocol.
 */
export default class PostgresLabStore implements LabStore {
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

  async insertResult(
    groupId: string,
    row: {
      id: string; memberId: string; collectedOn: string; source: LabSource;
      origin: LabOrigin; fileId: string | null; createdAt: Date;
    },
    values: LabValue[],
  ): Promise<void> {
    await withGroup(this.#sequelize, groupId, async (transaction) => {
      await this.#query(
        transaction,
        `INSERT INTO lab_results (id, group_id, member_id, collected_on, source, origin, file_id, created_at)
         VALUES (:id, :groupId, :memberId, CAST(:collectedOn AS date), :source, :origin, :fileId, :createdAt)`,
        { ...row, groupId },
      );
      await values.reduce(async (previous, value) => {
        await previous;
        await this.#query(
          transaction,
          `INSERT INTO lab_result_values (id, group_id, result_id, position, analyte, value, unit)
           VALUES (gen_random_uuid(), :groupId, :resultId, :position, :analyte, :value, :unit)`,
          {
            groupId,
            resultId: row.id,
            position: value.position,
            analyte: value.analyte,
            value: this.#vault.seal(value.value),
            unit: value.unit,
          },
        );
      }, Promise.resolve());
    });
  }

  async results(groupId: string, memberId: string): Promise<LabRow[]> {
    const rows = await withGroup(this.#sequelize, groupId, (transaction) => this.#query(
      transaction,
      `${PostgresLabStore.#select}
       WHERE r.member_id = :memberId
       ORDER BY r.collected_on DESC, r.created_at DESC`,
      { memberId },
    )) as LabResultRow[];
    return rows.map((row) => PostgresLabStore.#map(row));
  }

  async result(groupId: string, id: string): Promise<LabRow | null> {
    if (!uuid.test(id)) {
      return null;
    }
    const rows = await withGroup(this.#sequelize, groupId, (transaction) => this.#query(
      transaction,
      `${PostgresLabStore.#select} WHERE r.id = :id`,
      { id },
    )) as LabResultRow[];
    return rows[0] ? PostgresLabStore.#map(rows[0]) : null;
  }

  async values(groupId: string, resultIds: string[]): Promise<(LabValue & { resultId: string })[]> {
    if (resultIds.length === 0) {
      return [];
    }
    const rows = await withGroup(this.#sequelize, groupId, (transaction) => this.#query(
      transaction,
      `SELECT result_id, position, analyte, value, unit
       FROM lab_result_values WHERE result_id IN (:resultIds)`,
      { resultIds },
    )) as { result_id: string; position: number; analyte: string; value: string; unit: string }[];
    return rows.map((row) => ({
      resultId: row.result_id,
      position: row.position,
      analyte: row.analyte,
      value: this.#vault.open(row.value),
      unit: row.unit,
    }));
  }

  async replaceValues(groupId: string, resultId: string, values: LabValue[]): Promise<boolean> {
    if (!uuid.test(resultId)) {
      return false;
    }
    return withGroup(this.#sequelize, groupId, async (transaction) => {
      const owned = await this.#query(
        transaction,
        'DELETE FROM lab_result_values WHERE result_id = :resultId RETURNING id',
        { resultId },
      );
      await values.reduce(async (previous, value) => {
        await previous;
        await this.#query(
          transaction,
          `INSERT INTO lab_result_values (id, group_id, result_id, position, analyte, value, unit)
           VALUES (gen_random_uuid(), :groupId, :resultId, :position, :analyte, :value, :unit)`,
          {
            groupId,
            resultId,
            position: value.position,
            analyte: value.analyte,
            value: this.#vault.seal(value.value),
            unit: value.unit,
          },
        );
      }, Promise.resolve());
      return owned.length > 0 || values.length > 0;
    });
  }

  async deleteResult(groupId: string, id: string): Promise<string | null> {
    if (!uuid.test(id)) {
      return null;
    }
    return withGroup(this.#sequelize, groupId, async (transaction) => {
      const removed = await this.#query(
        transaction,
        'DELETE FROM lab_results WHERE id = :id RETURNING file_id',
        { id },
      ) as { file_id: string | null }[];
      return removed[0]?.file_id ?? null;
    });
  }

  static readonly #select = `SELECT r.id, r.member_id, m.name AS member_name,
       to_char(r.collected_on, 'YYYY-MM-DD') AS collected_on, r.source, r.origin, r.file_id,
       f.content_type AS file_content_type, r.created_at
     FROM lab_results r
     JOIN members m ON m.id = r.member_id
     LEFT JOIN group_files f ON f.id = r.file_id`;

  static #map(row: LabResultRow): LabRow {
    return {
      id: row.id,
      memberId: row.member_id,
      memberName: row.member_name,
      collectedOn: row.collected_on,
      source: row.source,
      origin: row.origin,
      fileId: row.file_id,
      fileContentType: row.file_content_type,
      createdAt: row.created_at,
    };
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

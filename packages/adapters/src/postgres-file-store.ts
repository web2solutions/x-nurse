import type { Sequelize, Transaction } from 'sequelize';
import { withGroup } from './group-access';
import HealthFieldVault from './health-field-vault';

export type StoredFile = {
  id: string;
  kind: 'lab_result' | 'progress_photo';
  contentType: string;
  sizeBytes: number;
  bytes: Buffer;
};

/**
 * The sealed group files of decision 0025 (012/T-004): bytes are base64-encoded and sealed with
 * the health-field key ring, so the column never holds readable content. Every statement runs
 * as app_customer inside the caller's group.
 */
export default class PostgresFileStore {
  readonly #sequelize: Sequelize;

  readonly #vault: HealthFieldVault;

  constructor(sequelize: Sequelize, vault: HealthFieldVault) {
    this.#sequelize = sequelize;
    this.#vault = vault;
  }

  async saveFile(
    groupId: string,
    file: { id: string; kind: 'lab_result' | 'progress_photo'; contentType: string; bytes: Buffer },
  ): Promise<void> {
    await withGroup(this.#sequelize, groupId, (transaction) => this.#query(
      transaction,
      `INSERT INTO group_files (id, group_id, kind, content_type, size_bytes, sealed)
       VALUES (:id, :groupId, :kind, :contentType, :sizeBytes, :sealed)`,
      {
        id: file.id,
        groupId,
        kind: file.kind,
        contentType: file.contentType,
        sizeBytes: file.bytes.length,
        sealed: this.#vault.seal(file.bytes.toString('base64')),
      },
    ));
  }

  /** The file of the group, opened; null when the id belongs to another group or nothing. */
  async readFile(groupId: string, id: string): Promise<StoredFile | null> {
    const rows = await withGroup(this.#sequelize, groupId, (transaction) => this.#query(
      transaction,
      'SELECT id, kind, content_type, size_bytes, sealed FROM group_files WHERE id = :id',
      { id },
    )) as {
      id: string; kind: StoredFile['kind']; content_type: string; size_bytes: number; sealed: string;
    }[];
    const row = rows[0];
    if (!row) {
      return null;
    }
    return {
      id: row.id,
      kind: row.kind,
      contentType: row.content_type,
      sizeBytes: row.size_bytes,
      bytes: Buffer.from(this.#vault.open(row.sealed), 'base64'),
    };
  }

  /** Every sealed file of the group, opened, for the group export (002/FR-031). */
  async listFiles(groupId: string): Promise<StoredFile[]> {
    const rows = await withGroup(this.#sequelize, groupId, (transaction) => this.#query(
      transaction,
      `SELECT id, kind, content_type, size_bytes, sealed FROM group_files f
        WHERE NOT EXISTS (
          SELECT 1 FROM lab_result_proposals p WHERE p.file_id = f.id
        )
        ORDER BY id`,
      {},
    )) as {
      id: string; kind: StoredFile['kind']; content_type: string; size_bytes: number; sealed: string;
    }[];
    return rows.map((row) => ({
      id: row.id,
      kind: row.kind,
      contentType: row.content_type,
      sizeBytes: row.size_bytes,
      bytes: Buffer.from(this.#vault.open(row.sealed), 'base64'),
    }));
  }

  async deleteFiles(groupId: string, ids: string[]): Promise<void> {
    if (ids.length === 0) {
      return;
    }
    await withGroup(this.#sequelize, groupId, (transaction) => this.#query(
      transaction,
      'DELETE FROM group_files WHERE id IN (:ids)',
      { ids },
    ));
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

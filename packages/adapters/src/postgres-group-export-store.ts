import { randomUUID } from 'node:crypto';
import type { Sequelize, Transaction } from 'sequelize';
import type {
  GroupExportFile, GroupExportPayload, GroupExportRecord, GroupExportStore,
} from '@x-nurse/application';
import { withGroup } from './group-access';
import PostgresFileStore from './postgres-file-store';

/** Group export rows and the group snapshot of 002/FR-031. */
export default class PostgresGroupExportStore implements GroupExportStore {
  readonly #sequelize: Sequelize;

  readonly #files: PostgresFileStore;

  constructor(sequelize: Sequelize, files: PostgresFileStore) {
    this.#sequelize = sequelize;
    this.#files = files;
  }

  async save(record: GroupExportRecord): Promise<void> {
    await withGroup(this.#sequelize, record.groupId, (transaction) => this.#query(
      transaction,
      `INSERT INTO group_exports
         (id, group_id, account_id, token_hash, payload, expires_at)
       VALUES (:id, :groupId, :accountId, :tokenHash, :payload::jsonb, :expiresAt)`,
      {
        id: record.id,
        groupId: record.groupId,
        accountId: record.accountId,
        tokenHash: record.tokenHash,
        payload: JSON.stringify(record.payload),
        expiresAt: record.expiresAt,
      },
    ));
  }

  async consume(tokenHash: string, now: Date): Promise<GroupExportRecord | null> {
    return this.#sequelize.transaction(async (transaction) => {
      await this.#sequelize.query('SET LOCAL ROLE app_auth', { transaction });
      const rows = await this.#query(
        transaction,
        `UPDATE group_exports
            SET used_at = :now
          WHERE token_hash = :tokenHash
            AND used_at IS NULL
            AND expires_at > :now
          RETURNING id, group_id, account_id, token_hash, payload, expires_at, used_at`,
        { tokenHash, now },
      ) as {
        id: string;
        group_id: string;
        account_id: string;
        token_hash: string;
        payload: GroupExportPayload;
        expires_at: Date;
        used_at: Date | null;
      }[];
      const row = rows[0];
      if (!row) {
        return null;
      }
      return {
        id: row.id,
        groupId: row.group_id,
        accountId: row.account_id,
        tokenHash: row.token_hash,
        payload: row.payload,
        expiresAt: new Date(row.expires_at),
        usedAt: row.used_at ? new Date(row.used_at) : null,
      };
    });
  }

  async members(groupId: string): Promise<{ id: string; name: string; role: string }[]> {
    const rows = await withGroup(this.#sequelize, groupId, (transaction) => this.#query(
      transaction,
      'SELECT id, name, role FROM members WHERE group_id = :groupId ORDER BY name',
      { groupId },
    )) as { id: string; name: string; role: string }[];
    return rows;
  }

  async files(groupId: string): Promise<GroupExportFile[]> {
    const files = await this.#files.listFiles(groupId);
    return files.map((file) => ({
      id: file.id,
      kind: file.kind,
      contentType: file.contentType,
      bytesBase64: file.bytes.toString('base64'),
    }));
  }

  async audit(accountId: string, groupId: string, exportId: string, at: Date): Promise<void> {
    await withGroup(this.#sequelize, groupId, (transaction) => this.#query(
      transaction,
      `INSERT INTO audit_events (
         id, operator_id, roles, action, target, before_values, after_values,
         occurred_at, origin, result, correlation_id
       ) VALUES (
         :id, :accountId, :roles, 'group-export', :exportId, NULL, NULL,
         :at, 'api', 'allowed', :id
       )`,
      {
        id: randomUUID(),
        accountId,
        roles: JSON.stringify(['account']),
        exportId,
        at,
      },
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

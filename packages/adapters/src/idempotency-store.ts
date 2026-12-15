import { Sequelize } from 'sequelize';
import type { IdempotencyRecord, IdempotencyStore } from '@x-nurse/domain';
import { withGroup } from './group-access';

type KeyRow = {
  request_hash: string;
  response: string;
  expires_at: Date | string;
};

export const idempotencyKeysTable = 'idempotency_keys';

export function createIdempotencyStore(sequelize: Sequelize): IdempotencyStore {
  return {
    async find(groupId, key) {
      return withGroup(sequelize, groupId, async (transaction) => {
        const [rows] = await sequelize.query(
          `SELECT request_hash, response, expires_at
           FROM ${idempotencyKeysTable}
           WHERE group_id = :groupId AND idempotency_key = :key`,
          { replacements: { groupId, key }, transaction },
        );
        const row = (rows as KeyRow[])[0];
        if (!row) {
          return null;
        }
        return {
          groupId,
          key,
          requestHash: row.request_hash,
          response: row.response,
          expiresAt: new Date(row.expires_at),
        };
      });
    },
    async save(record: IdempotencyRecord) {
      await withGroup(sequelize, record.groupId, (transaction) => sequelize.query(
        `INSERT INTO ${idempotencyKeysTable}
           (group_id, idempotency_key, request_hash, response, expires_at)
         VALUES (:groupId, :key, :requestHash, :response, :expiresAt)
         ON CONFLICT (group_id, idempotency_key)
         DO UPDATE SET request_hash = EXCLUDED.request_hash,
           response = EXCLUDED.response,
           expires_at = EXCLUDED.expires_at`,
        {
          replacements: {
            groupId: record.groupId,
            key: record.key,
            requestHash: record.requestHash,
            response: record.response,
            expiresAt: record.expiresAt,
          },
          transaction,
        },
      ));
    },
  };
}

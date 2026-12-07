import { randomUUID } from 'node:crypto';
import type { LaunchRecord, LaunchStore } from '@x-nurse/application';
import { sanitizeAuditEvent } from '@x-nurse/domain';
import type { Sequelize, Transaction } from 'sequelize';

/** The single launch-switch row; everyone reads it, only the operator path writes it. */
export default class PostgresLaunchStore implements LaunchStore {
  readonly #sequelize: Sequelize;

  constructor(sequelize: Sequelize) {
    this.#sequelize = sequelize;
  }

  /** The audit record of a launch change: who changed it and when (007/FR-009). */
  async audit(row: {
    operatorId: string;
    roles: string[];
    action: string;
    at: Date;
    origin: string;
  }): Promise<void> {
    const event = sanitizeAuditEvent({
      id: randomUUID(),
      operatorId: row.operatorId,
      roles: row.roles,
      action: row.action,
      target: 'product_launch',
      before: null,
      after: null,
      at: row.at,
      from: row.origin,
      result: 'allowed',
      correlationId: randomUUID(),
    });
    await this.#sequelize.transaction(async (transaction: Transaction) => {
      await this.#sequelize.query('SET LOCAL ROLE app_operator', { transaction });
      await this.#sequelize.query(
        `INSERT INTO audit_events (id, operator_id, roles, action, target, before_values,
           after_values, occurred_at, origin, result, correlation_id)
         VALUES (:id, :operatorId, :roles, :action, :target, NULL, NULL, :at, :from, :result,
           :correlationId)`,
        { replacements: { ...event, roles: JSON.stringify(event.roles) }, transaction },
      );
    });
  }

  async read(): Promise<LaunchRecord | null> {
    const rows = await this.#sequelize.transaction(async (transaction) => {
      await this.#sequelize.query('SET LOCAL ROLE app_public', { transaction });
      const [found] = await this.#sequelize.query(
        'SELECT launched, changed_at FROM product_launch WHERE id = true',
        { transaction },
      );
      return found as { launched: boolean; changed_at: Date }[];
    });
    const row = rows[0];
    return row ? { launched: row.launched, changedAt: new Date(row.changed_at) } : null;
  }

  async write(record: LaunchRecord): Promise<void> {
    await this.#sequelize.transaction(async (transaction: Transaction) => {
      await this.#sequelize.query('SET LOCAL ROLE app_operator', { transaction });
      await this.#sequelize.query(
        `INSERT INTO product_launch (id, launched, changed_at)
         VALUES (true, :launched, :changedAt)
         ON CONFLICT (id) DO UPDATE SET launched = EXCLUDED.launched,
           changed_at = EXCLUDED.changed_at`,
        { replacements: { launched: record.launched, changedAt: record.changedAt }, transaction },
      );
    });
  }
}

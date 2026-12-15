import { randomUUID } from 'node:crypto';
import type {
  AuditEntryRecord, AuditSearch, AuditStore,
} from '@x-nurse/application';
import { sanitizeAuditEvent, type AuditRow } from '@x-nurse/domain';
import type { Sequelize, Transaction } from 'sequelize';

type AuditEventRow = {
  id: string;
  operator_id: string;
  operator_email: string | null;
  roles: string;
  action: string;
  target: string;
  occurred_at: Date;
  origin: string;
  result: 'allowed' | 'rejected';
  correlation_id: string;
  before_values: string | null;
  after_values: string | null;
  justification: string | null;
};

const columns = `a.id, a.operator_id, o.email AS operator_email, a.roles, a.action, a.target,
  a.occurred_at, a.origin, a.result, a.correlation_id, a.before_values, a.after_values,
  a.justification`;

/** Escapes the LIKE wildcards of a user-typed filter, so it matches literally. */
function likeLiteral(value: string): string {
  return `%${value.replace(/[\\%_]/gu, (mark) => `\\${mark}`)}%`;
}

function parsed(text: string | null): Record<string, string> | null {
  if (!text) {
    return null;
  }
  return JSON.parse(text) as Record<string, string>;
}

/**
 * The audit trail on Postgres (003/FR-018), always read as app_operator. The role may read
 * audit_events and only the id and email columns of operators; the role gate in the use case
 * decides which rows a query may see.
 */
export default class PostgresAuditStore implements AuditStore {
  readonly #sequelize: Sequelize;

  constructor(sequelize: Sequelize) {
    this.#sequelize = sequelize;
  }

  async search(query: AuditSearch): Promise<{ entries: AuditEntryRecord[]; total: number }> {
    const where: string[] = [];
    const replacements: Record<string, unknown> = {};
    if (query.operatorId) {
      where.push('a.operator_id = :operatorId');
      replacements.operatorId = query.operatorId;
    }
    if (query.operatorEmail) {
      where.push("o.email ILIKE :operatorEmail ESCAPE '\\'");
      replacements.operatorEmail = likeLiteral(query.operatorEmail);
    }
    if (query.action) {
      where.push("a.action ILIKE :action ESCAPE '\\'");
      replacements.action = likeLiteral(query.action);
    }
    if (query.target) {
      where.push("a.target ILIKE :target ESCAPE '\\'");
      replacements.target = likeLiteral(query.target);
    }
    if (query.from) {
      where.push('a.occurred_at >= :from');
      replacements.from = query.from;
    }
    if (query.to) {
      where.push('a.occurred_at < :to');
      replacements.to = query.to;
    }
    if (query.changesOnly) {
      // A read is an action named `<area>:read`, `:read-all`, or `:read-own`; a refused read
      // stays in, because a refusal is something an auditor looks for.
      where.push("NOT (a.action ~ ':read(-all|-own)?$' AND a.result = 'allowed')");
    }
    const source = `FROM audit_events a LEFT JOIN operators o ON o.id::text = a.operator_id
      ${where.length > 0 ? `WHERE ${where.join(' AND ')}` : ''}`;
    return this.#asOperator(async (transaction) => {
      const rows = await this.#query(
        transaction,
        `SELECT ${columns} ${source} ORDER BY a.occurred_at DESC, a.id LIMIT :limit OFFSET :offset`,
        { ...replacements, limit: query.limit, offset: query.offset },
      ) as AuditEventRow[];
      const count = await this.#query(
        transaction,
        `SELECT count(*)::int AS n ${source}`,
        replacements,
      ) as { n: number }[];
      return {
        entries: rows.map(PostgresAuditStore.#entry),
        total: count[0]?.n ?? 0,
      };
    });
  }

  async audit(row: AuditRow): Promise<void> {
    const event = sanitizeAuditEvent({ ...row, id: randomUUID(), correlationId: randomUUID() });
    await this.#asOperator((transaction) => this.#query(
      transaction,
      `INSERT INTO audit_events (id, operator_id, roles, action, target, before_values,
         after_values, occurred_at, origin, result, correlation_id, justification)
       VALUES (:id, :operatorId, :roles, :action, :target, NULL, NULL, :at, :from, :result,
         :correlationId, :justification)`,
      {
        ...event,
        roles: JSON.stringify(event.roles),
        justification: event.justification ?? null,
      },
    ));
  }

  async #asOperator<T>(work: (transaction: Transaction) => Promise<T>): Promise<T> {
    return this.#sequelize.transaction(async (transaction) => {
      await this.#sequelize.query('SET LOCAL ROLE app_operator', { transaction });
      return work(transaction);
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

  static #entry(row: AuditEventRow): AuditEntryRecord {
    return {
      id: row.id,
      operatorId: row.operator_id,
      operatorEmail: row.operator_email,
      roles: JSON.parse(row.roles) as string[],
      action: row.action,
      target: row.target,
      result: row.result,
      at: new Date(row.occurred_at),
      origin: row.origin,
      correlationId: row.correlation_id,
      before: parsed(row.before_values),
      after: parsed(row.after_values),
      justification: row.justification,
    };
  }
}

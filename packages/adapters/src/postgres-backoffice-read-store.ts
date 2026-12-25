import { randomUUID } from 'node:crypto';
import type {
  AccountSummary, BackofficeReadStore, DashboardNumbers, DayCount, GroupMemberSummary,
} from '@x-nurse/application';
import { sanitizeAuditEvent, type AuditRow } from '@x-nurse/domain';
import type { Sequelize, Transaction } from 'sequelize';

type AccountRow = {
  id: string;
  email: string;
  group_id: string;
  group_time_zone: string | null;
  email_confirmed_at: Date | null;
  created_at: Date;
  members: number;
  items: number;
  protocols: number;
  last_access: Date | null;
};

type CountRow = { n: number };

type DayRow = { day: string; count: number };

/** Escapes the LIKE wildcards of a user-typed filter, so it matches literally. */
function likeLiteral(value: string): string {
  return `%${value.replace(/[!%_]/gu, (mark) => `!${mark}`)}%`;
}

function dayText(value: unknown): string {
  if (value instanceof Date) {
    return value.toISOString().slice(0, 10);
  }
  return String(value).slice(0, 10);
}

/**
 * The support screens on Postgres (003/FR-011, FR-021; XNU-94), always read as app_operator:
 * column-level grants keep password hashes, tokens, and health rows out of the role, and the
 * open per-table policies only mirror what the catalog already grants that role. Aggregates
 * count granted columns, so count(id) — never count(*) — is the idiom here.
 */
export default class PostgresBackofficeReadStore implements BackofficeReadStore {
  readonly #sequelize: Sequelize;

  constructor(sequelize: Sequelize) {
    this.#sequelize = sequelize;
  }

  async searchAccounts(
    query: string,
    limit: number,
  ): Promise<{ accounts: AccountSummary[]; total: number }> {
    return this.#asOperator(async (transaction) => {
      const filter = query === ''
        ? { sql: '', replacements: {} as Record<string, unknown> }
        : {
          sql: `WHERE a.email ILIKE :like ESCAPE '!' OR a.id::text = :query
             OR EXISTS (SELECT 1 FROM members m
                        WHERE m.account_id = a.id AND m.group_id = a.group_id
                          AND m.name ILIKE :like ESCAPE '!')`,
          replacements: { like: likeLiteral(query), query },
        };
      const rows = await this.#query(
        transaction,
        `SELECT a.id, a.email, a.group_id, g.time_zone AS group_time_zone,
           a.email_confirmed_at, a.created_at,
           (SELECT count(m.id)::int FROM accounts m WHERE m.group_id = a.group_id)
             + (SELECT count(d.id)::int FROM members d
                WHERE d.group_id = a.group_id AND d.account_id IS NULL) AS members,
           (SELECT count(i.id)::int FROM inventory_items i WHERE i.group_id = a.group_id) AS items,
           (SELECT count(p.id)::int FROM protocols p WHERE p.group_id = a.group_id) AS protocols,
           (SELECT max(s.last_used_at) FROM sessions s WHERE s.account_id = a.id) AS last_access
         FROM accounts a LEFT JOIN groups g ON g.id = a.group_id
         ${filter.sql}
         ORDER BY a.created_at DESC, a.email
         LIMIT :limit`,
        { ...filter.replacements, limit },
      ) as AccountRow[];
      const count = await this.#query(
        transaction,
        `SELECT count(a.id)::int AS n FROM accounts a ${filter.sql}`,
        filter.replacements,
      ) as CountRow[];
      return {
        accounts: rows.map((row) => PostgresBackofficeReadStore.#account(row)),
        total: count[0]?.n ?? 0,
      };
    });
  }

  async groupMembers(accountId: string): Promise<GroupMemberSummary[] | null> {
    return this.#asOperator(async (transaction) => {
      const accounts = await this.#query(
        transaction,
        'SELECT group_id FROM accounts WHERE id = :accountId',
        { accountId },
      ) as { group_id: string }[];
      if (accounts.length === 0) {
        return null;
      }
      const rows = await this.#query(
        transaction,
        `SELECT m.id AS "memberId", m.name, m.account_id AS "accountId"
         FROM members m
         WHERE m.group_id = :groupId
         ORDER BY m.name, m.id`,
        { groupId: String(accounts[0]!.group_id) },
      ) as GroupMemberSummary[];
      return rows.map((row) => ({
        memberId: String(row.memberId),
        name: row.name,
        accountId: row.accountId === null ? null : String(row.accountId),
      }));
    });
  }

  async dashboard(): Promise<DashboardNumbers> {
    return this.#asOperator(async (transaction) => {
      const one = async (sql: string): Promise<number> => {
        const rows = await this.#query(transaction, sql, {}) as CountRow[];
        return rows[0]?.n ?? 0;
      };
      const [
        accounts, groups, activeAccounts, items, activeProtocols, publishedProducts, failedRuns,
      ] = await Promise.all([
        one('SELECT count(id)::int AS n FROM accounts'),
        one('SELECT count(id)::int AS n FROM groups'),
        one(`SELECT count(DISTINCT account_id)::int AS n FROM sessions
           WHERE last_used_at >= now() - interval '30 days'`),
        one('SELECT count(id)::int AS n FROM inventory_items'),
        one("SELECT count(id)::int AS n FROM protocols WHERE state = 'active'"),
        one("SELECT count(id)::int AS n FROM products WHERE lifecycle = 'published'"),
        // Decision 0019 item 11: a run open for more than an hour counts as failed.
        one(`SELECT count(id)::int AS n FROM scheduled_runs
           WHERE started_at >= now() - interval '7 days'
             AND (status IN ('failed', 'partial')
               OR (status = 'running' AND started_at < now() - interval '1 hour'))`),
      ]);
      const signUpRows = await this.#query(
        transaction,
        `SELECT created_at::date AS day, count(id)::int AS count FROM accounts
         WHERE created_at >= now() - interval '15 days'
         GROUP BY 1 ORDER BY 1`,
        {},
      ) as DayRow[];
      const doseRows = await this.#query(
        transaction,
        `SELECT due_on AS day, count(due_on)::int AS count FROM scheduled_doses
         WHERE state = 'taken' AND due_on >= current_date - 15
         GROUP BY due_on ORDER BY due_on`,
        {},
      ) as DayRow[];
      return {
        accounts,
        groups,
        activeAccounts,
        items,
        activeProtocols,
        publishedProducts,
        failedRuns,
        signUpsPerDay: PostgresBackofficeReadStore.#series(signUpRows, 14),
        confirmedDosesPerDay: PostgresBackofficeReadStore.#series(doseRows, 14),
      };
    });
  }

  async audit(row: AuditRow): Promise<void> {
    const event = sanitizeAuditEvent({ ...row, id: randomUUID(), correlationId: randomUUID() });
    await this.#asOperator((transaction) => this.#query(
      transaction,
      `INSERT INTO audit_events (id, operator_id, roles, action, target, before_values,
         after_values, occurred_at, origin, result, correlation_id)
       VALUES (:id, :operatorId, :roles, :action, :target, NULL, NULL, :at, :from, :result,
         :correlationId)`,
      { ...event, roles: JSON.stringify(event.roles) },
    ));
  }

  /** A complete day series ending today, zero-filling the days the database has no row for. */
  static #series(rows: DayRow[], days: number): DayCount[] {
    const byDay = new Map(rows.map((row) => [dayText(row.day), row.count]));
    const series: DayCount[] = [];
    for (let back = days - 1; back >= 0; back -= 1) {
      const day = new Date(Date.now() - back * 24 * 60 * 60 * 1000)
        .toISOString().slice(0, 10);
      series.push({ day, count: byDay.get(day) ?? 0 });
    }
    return series;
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

  static #account(row: AccountRow): AccountSummary {
    return {
      id: row.id,
      email: row.email,
      groupId: row.group_id,
      groupTimeZone: row.group_time_zone,
      members: row.members,
      items: row.items,
      protocols: row.protocols,
      status: row.email_confirmed_at === null ? 'pending' : 'active',
      createdAt: new Date(row.created_at),
      lastAccess: row.last_access === null ? null : new Date(row.last_access),
    };
  }
}

import type {
  CalendarRow, LinkRow, PublicSharingLookup, SharingStore,
} from '@x-nurse/application';
import type { Sequelize, Transaction } from 'sequelize';
import { withGroup } from './group-access';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

/**
 * Protocol links and calendar tokens (012/FR-040..FR-042). The app side runs group-scoped; the
 * public lookup runs as app_public and only sees active rows, by policy.
 */
export default class PostgresSharingStore implements SharingStore, PublicSharingLookup {
  readonly #sequelize: Sequelize;

  constructor(sequelize: Sequelize) {
    this.#sequelize = sequelize;
  }

  async links(groupId: string): Promise<LinkRow[]> {
    const rows = await withGroup(this.#sequelize, groupId, (transaction) => this.#query(
      transaction,
      `SELECT l.id, l.protocol_id, p.name AS protocol_name, l.token, l.active, l.created_at
       FROM protocol_links l JOIN protocols p ON p.id = l.protocol_id
       ORDER BY l.created_at DESC`,
      {},
    )) as {
      id: string; protocol_id: string; protocol_name: string; token: string;
      active: boolean; created_at: Date;
    }[];
    return rows.map((row) => ({
      id: row.id,
      protocolId: row.protocol_id,
      protocolName: row.protocol_name,
      token: row.token,
      active: row.active,
      createdAt: row.created_at,
    }));
  }

  async ensureLink(
    groupId: string,
    row: { id: string; protocolId: string; token: string; at: Date },
  ): Promise<LinkRow> {
    return withGroup(this.#sequelize, groupId, async (transaction) => {
      const existing = await this.#query(
        transaction,
        `SELECT l.id, l.protocol_id, p.name AS protocol_name, l.token, l.active, l.created_at
         FROM protocol_links l JOIN protocols p ON p.id = l.protocol_id
         WHERE l.protocol_id = :protocolId AND l.active`,
        { protocolId: row.protocolId },
      ) as {
        id: string; protocol_id: string; protocol_name: string; token: string;
        active: boolean; created_at: Date;
      }[];
      const found = existing[0];
      if (found) {
        return {
          id: found.id,
          protocolId: found.protocol_id,
          protocolName: found.protocol_name,
          token: found.token,
          active: found.active,
          createdAt: found.created_at,
        };
      }
      await this.#query(
        transaction,
        `INSERT INTO protocol_links (id, group_id, protocol_id, token, created_at)
         VALUES (:id, :groupId, :protocolId, :token, :at)`,
        { ...row, groupId },
      );
      const name = await this.#query(
        transaction,
        'SELECT name FROM protocols WHERE id = :protocolId',
        { protocolId: row.protocolId },
      ) as { name: string }[];
      return {
        id: row.id,
        protocolId: row.protocolId,
        protocolName: name[0]?.name ?? '',
        token: row.token,
        active: true,
        createdAt: row.at,
      };
    });
  }

  async revokeLink(groupId: string, id: string): Promise<boolean> {
    if (!uuid.test(id)) {
      return false;
    }
    return withGroup(this.#sequelize, groupId, async (transaction) => {
      const updated = await this.#query(
        transaction,
        'UPDATE protocol_links SET active = false WHERE id = :id AND active RETURNING id',
        { id },
      );
      return updated.length === 1;
    });
  }

  async calendar(groupId: string): Promise<CalendarRow | null> {
    const rows = await withGroup(this.#sequelize, groupId, (transaction) => this.#query(
      transaction,
      'SELECT token, active, created_at FROM calendar_tokens WHERE active LIMIT 1',
      {},
    )) as { token: string; active: boolean; created_at: Date }[];
    const row = rows[0];
    return row ? { token: row.token, active: row.active, createdAt: row.created_at } : null;
  }

  async replaceCalendar(
    groupId: string,
    row: { id: string; token: string; at: Date },
  ): Promise<CalendarRow> {
    return withGroup(this.#sequelize, groupId, async (transaction) => {
      await this.#query(
        transaction,
        'UPDATE calendar_tokens SET active = false WHERE active',
        {},
      );
      await this.#query(
        transaction,
        `INSERT INTO calendar_tokens (id, group_id, token, created_at)
         VALUES (:id, :groupId, :token, :at)`,
        { ...row, groupId },
      );
      return { token: row.token, active: true, createdAt: row.at };
    });
  }

  async revokeCalendar(groupId: string): Promise<boolean> {
    return withGroup(this.#sequelize, groupId, async (transaction) => {
      const updated = await this.#query(
        transaction,
        'UPDATE calendar_tokens SET active = false WHERE active RETURNING id',
        {},
      );
      return updated.length === 1;
    });
  }

  async memberName(groupId: string, memberId: string | null): Promise<string | null> {
    if (!memberId) {
      return null;
    }
    const rows = await withGroup(this.#sequelize, groupId, (transaction) => this.#query(
      transaction,
      'SELECT name FROM members WHERE id = :memberId',
      { memberId },
    )) as { name: string }[];
    return rows[0]?.name ?? null;
  }

  /** app_public reads only active rows (012/plan §4); a revoked link answers as missing. */
  async protocolLink(token: string): Promise<{ groupId: string; protocolId: string } | null> {
    const rows = await this.#public(
      'SELECT group_id, protocol_id FROM protocol_links WHERE token = :token',
      { token },
    ) as { group_id: string; protocol_id: string }[];
    const row = rows[0];
    return row ? { groupId: row.group_id, protocolId: row.protocol_id } : null;
  }

  async calendarToken(token: string): Promise<{ groupId: string } | null> {
    const rows = await this.#public(
      'SELECT group_id FROM calendar_tokens WHERE token = :token',
      { token },
    ) as { group_id: string }[];
    const row = rows[0];
    return row ? { groupId: row.group_id } : null;
  }

  async #public(sql: string, replacements: Record<string, unknown>): Promise<unknown[]> {
    return this.#sequelize.transaction(async (transaction) => {
      await this.#sequelize.query('SET LOCAL ROLE app_public', { transaction });
      const [rows] = await this.#sequelize.query(sql, { replacements, transaction });
      return rows as unknown[];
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

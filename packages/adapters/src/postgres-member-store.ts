import type {
  AcceptOutcome, InvitationAcceptor, MemberRecord, MemberStore, NewInvitation,
} from '@x-nurse/application';
import type { Sequelize, Transaction } from 'sequelize';
import { withGroup } from './group-access';

type MemberRow = {
  id: string;
  name: string;
  role: MemberRecord['role'];
  notes: string;
  active: boolean;
  email: string | null;
};

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

const memberSelect = `SELECT m.id, m.name, m.role, m.notes, m.active, a.email
  FROM members m LEFT JOIN accounts a ON a.id = m.account_id`;

/**
 * The group's members and invitations on Postgres (001/FR-004, decision 0011). Member reads and
 * writes run as app_customer under the group policy. Accepting runs as app_auth through
 * accept_invitation, the only path that reads an invitation of another group.
 */
export default class PostgresMemberStore implements MemberStore, InvitationAcceptor {
  readonly #sequelize: Sequelize;

  constructor(sequelize: Sequelize) {
    this.#sequelize = sequelize;
  }

  async members(groupId: string): Promise<MemberRecord[]> {
    const rows = await withGroup(this.#sequelize, groupId, (transaction) => this.#query(
      transaction,
      `${memberSelect} ORDER BY m.role <> 'owner', m.created_at, m.name`,
      {},
    )) as MemberRow[];
    return rows.map((row) => PostgresMemberStore.#member(row));
  }

  async member(groupId: string, id: string): Promise<MemberRecord | null> {
    if (!uuid.test(id)) {
      return null;
    }
    const rows = await withGroup(this.#sequelize, groupId, (transaction) => this.#query(
      transaction,
      `${memberSelect} WHERE m.id = :id`,
      { id },
    )) as MemberRow[];
    return rows[0] ? PostgresMemberStore.#member(rows[0]) : null;
  }

  async insert(groupId: string, row: Omit<MemberRecord, 'email'>): Promise<void> {
    await withGroup(this.#sequelize, groupId, (transaction) => this.#query(
      transaction,
      `INSERT INTO members (id, group_id, name, role, notes, active)
       VALUES (:id, :groupId, :name, :role, :notes, :active)`,
      { ...row, groupId },
    ));
  }

  async update(groupId: string, row: Omit<MemberRecord, 'email'>): Promise<void> {
    await withGroup(this.#sequelize, groupId, (transaction) => this.#query(
      transaction,
      `UPDATE members SET name = :name, notes = :notes, active = :active,
         role = CASE WHEN role = 'owner' THEN role ELSE :role END
       WHERE id = :id`,
      row,
    ));
  }

  async invite(groupId: string, invitation: NewInvitation): Promise<void> {
    await withGroup(this.#sequelize, groupId, async (transaction) => {
      await this.#query(
        transaction,
        `UPDATE invitations SET revoked_at = :createdAt
         WHERE member_id = :memberId AND revoked_at IS NULL AND accepted_at IS NULL`,
        invitation,
      );
      await this.#query(
        transaction,
        `INSERT INTO invitations (id, group_id, member_id, token_hash, created_at, expires_at)
         VALUES (:id, :groupId, :memberId, :tokenHash, :createdAt, :expiresAt)`,
        { ...invitation, groupId },
      );
    });
  }

  async accept(tokenHash: string, accountId: string, at: Date): Promise<AcceptOutcome> {
    return this.#sequelize.transaction(async (transaction) => {
      await this.#sequelize.query('SET LOCAL ROLE app_auth', { transaction });
      const rows = await this.#query(
        transaction,
        'SELECT accept_invitation(:tokenHash, :accountId, :at) AS outcome',
        { tokenHash, accountId, at },
      ) as { outcome: AcceptOutcome }[];
      return rows[0]!.outcome;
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

  static #member(row: MemberRow): MemberRecord {
    return {
      id: row.id,
      name: row.name,
      role: row.role,
      notes: row.notes,
      active: row.active,
      email: row.email,
    };
  }
}

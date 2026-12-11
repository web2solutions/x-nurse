import type {
  NewReveal, OpenReveal, RevealKind, RevealStore, SealedItem,
} from '@x-nurse/application';
import type { Sequelize, Transaction } from 'sequelize';

type ItemRow = {
  member_id: string; member_name: string; kind: RevealKind; item_id: string; on_day: unknown;
};

type OpenRow = { id: string; item_kind: RevealKind; item_id: string; expires_at: Date };

function dayText(value: unknown): string {
  return value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10);
}

/**
 * Health-data reveals on Postgres (003/FR-012). Lists and settings run as app_operator, which
 * sees only the has_health and has_note flags. The sealed value is read as app_reveal, whose
 * policies return a row only while the reveal named in app.reveal_id is open for the operator
 * in app.operator_id at app.at; the database never holds the key ring.
 */
export default class PostgresRevealStore implements RevealStore {
  readonly #sequelize: Sequelize;

  constructor(sequelize: Sequelize) {
    this.#sequelize = sequelize;
  }

  async groupOfAccount(accountId: string): Promise<string | null> {
    const rows = await this.#as('app_operator', (transaction) => this.#query(
      transaction,
      'SELECT group_id FROM accounts WHERE id = :accountId',
      { accountId },
    )) as { group_id: string }[];
    return rows[0]?.group_id ?? null;
  }

  async sealedItems(groupId: string): Promise<SealedItem[]> {
    const rows = await this.#as('app_operator', (transaction) => this.#query(
      transaction,
      `SELECT m.id AS member_id, m.name AS member_name, 'health_profile' AS kind,
              p.member_id AS item_id, p.updated_at AS on_day
         FROM profiles p JOIN members m ON m.id = p.member_id
        WHERE p.group_id = :groupId AND p.has_health
       UNION ALL
       SELECT m.id, m.name, 'dose_note', d.id, d.due_on
         FROM scheduled_doses d
         JOIN protocols pr ON pr.id = d.protocol_id
         JOIN members m ON m.id = pr.member_id
        WHERE d.group_id = :groupId AND d.has_note
        ORDER BY on_day DESC, member_name, item_id`,
      { groupId },
    )) as ItemRow[];
    return rows.map((row) => ({
      memberId: row.member_id,
      memberName: row.member_name,
      kind: row.kind,
      itemId: row.item_id,
      onDay: dayText(row.on_day),
    }));
  }

  async openReveals(operatorId: string, at: Date): Promise<OpenReveal[]> {
    const rows = await this.#as('app_operator', (transaction) => this.#query(
      transaction,
      `SELECT id, item_kind, item_id, expires_at FROM health_reveals
        WHERE operator_id = :operatorId AND revealed_at <= :at AND :at < expires_at`,
      { operatorId, at },
    )) as OpenRow[];
    return rows.map((row) => ({
      id: row.id, kind: row.item_kind, itemId: row.item_id, expiresAt: new Date(row.expires_at),
    }));
  }

  async revealMinutes(): Promise<number> {
    const rows = await this.#as('app_operator', (transaction) => this.#query(
      transaction,
      'SELECT reveal_minutes FROM backoffice_settings WHERE id = 1',
      {},
    )) as { reveal_minutes: number }[];
    return rows[0]?.reveal_minutes ?? 15;
  }

  async setRevealMinutes(minutes: number, operatorId: string, at: Date): Promise<void> {
    await this.#as('app_operator', (transaction) => this.#query(
      transaction,
      `UPDATE backoffice_settings
          SET reveal_minutes = :minutes, updated_by = :operatorId, updated_at = :at
        WHERE id = 1`,
      { minutes, operatorId, at },
    ));
  }

  async save(reveal: NewReveal): Promise<void> {
    await this.#as('app_operator', (transaction) => this.#query(
      transaction,
      `INSERT INTO health_reveals (id, operator_id, member_id, item_kind, item_id, justification,
         revealed_at, expires_at)
       VALUES (:id, :operatorId, :memberId, :kind, :itemId, :justification, :revealedAt,
         :expiresAt)`,
      { ...reveal },
    ));
  }

  async sealedValue(
    revealId: string,
    operatorId: string,
    at: Date,
  ): Promise<{ kind: RevealKind; sealed: string } | null> {
    const rows = await this.#as('app_reveal', async (transaction) => {
      await this.#query(
        transaction,
        `SELECT set_config('app.reveal_id', :revealId, true),
                set_config('app.operator_id', :operatorId, true),
                set_config('app.at', :at, true)`,
        { revealId, operatorId, at: at.toISOString() },
      );
      return this.#query(
        transaction,
        `SELECT r.item_kind AS kind,
                COALESCE(
                  (SELECT p.sealed FROM profiles p
                    WHERE r.item_kind = 'health_profile' AND p.member_id = r.item_id),
                  (SELECT d.note FROM scheduled_doses d JOIN protocols pr ON pr.id = d.protocol_id
                    WHERE r.item_kind = 'dose_note' AND d.id = r.item_id
                      AND pr.member_id = r.member_id)
                ) AS sealed
           FROM health_reveals r
          WHERE r.id = :revealId AND r.operator_id = :operatorId
            AND r.revealed_at <= :at AND :at < r.expires_at`,
        { revealId, operatorId, at },
      );
    }) as { kind: RevealKind; sealed: string | null }[];
    const row = rows[0];
    return row && row.sealed !== null ? { kind: row.kind, sealed: row.sealed } : null;
  }

  async #as<T>(role: 'app_operator' | 'app_reveal', work: (transaction: Transaction) => Promise<T>) {
    return this.#sequelize.transaction(async (transaction) => {
      await this.#sequelize.query(`SET LOCAL ROLE ${role}`, { transaction });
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
}

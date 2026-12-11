import type {
  FeedbackEntry, FeedbackInput, FeedbackNote, FeedbackState, FeedbackStore,
} from '@x-nurse/application';
import type { Sequelize, Transaction } from 'sequelize';
import { withAccount } from './group-access';

type EntryRow = {
  id: string;
  stars: number | null;
  category: FeedbackEntry['category'];
  message: string;
  allow_contact: boolean;
  contact_email: string | null;
  state: FeedbackState;
  sent_at: Date;
  updated_at: Date;
};

type NoteRow = {
  id: string; feedback_id: string; operator_email: string | null; body: string; created_at: Date;
};

/**
 * Feedback on Postgres (003/FR-015). The customer writes as app_customer scoped to its account;
 * support reads and triages as app_operator, which joins the account e-mail only for rows whose
 * author allowed contact.
 */
export default class PostgresFeedbackStore implements FeedbackStore {
  readonly #sequelize: Sequelize;

  constructor(sequelize: Sequelize) {
    this.#sequelize = sequelize;
  }

  async send(accountId: string, entry: FeedbackInput & { id: string; at: Date }): Promise<void> {
    await withAccount(this.#sequelize, accountId, (transaction) => this.#query(
      transaction,
      `INSERT INTO feedback (id, account_id, stars, category, message, allow_contact, sent_at,
         updated_at)
       VALUES (:id, :accountId, :stars, :category, :message, :allowContact, :at, :at)`,
      {
        id: entry.id,
        accountId,
        stars: entry.stars,
        category: entry.category,
        message: entry.message,
        allowContact: entry.allowContact,
        at: entry.at,
      },
    ));
  }

  async list(state: FeedbackState | null): Promise<FeedbackEntry[]> {
    return this.#operator(async (transaction) => {
      const rows = await this.#query(
        transaction,
        `${PostgresFeedbackStore.#select}
          WHERE (:state::text IS NULL OR f.state = :state)
          ORDER BY f.sent_at DESC LIMIT 200`,
        { state },
      ) as EntryRow[];
      return this.#withNotes(transaction, rows);
    });
  }

  async find(id: string): Promise<FeedbackEntry | null> {
    return this.#operator(async (transaction) => {
      const rows = await this.#query(
        transaction,
        `${PostgresFeedbackStore.#select} WHERE f.id = :id`,
        { id },
      ) as EntryRow[];
      return (await this.#withNotes(transaction, rows))[0] ?? null;
    });
  }

  async setState(id: string, state: FeedbackState, operatorId: string, at: Date): Promise<boolean> {
    return this.#operator(async (transaction) => {
      const rows = await this.#query(
        transaction,
        `UPDATE feedback SET state = :state, updated_at = :at, handled_by = :operatorId
          WHERE id = :id RETURNING id`,
        {
          id, state, at, operatorId,
        },
      );
      return rows.length === 1;
    });
  }

  async addNote(note: {
    id: string; feedbackId: string; operatorId: string; body: string; at: Date;
  }): Promise<void> {
    await this.#operator((transaction) => this.#query(
      transaction,
      `INSERT INTO feedback_notes (id, feedback_id, operator_id, body, created_at)
       VALUES (:id, :feedbackId, :operatorId, :body, :at)`,
      { ...note },
    ));
  }

  static readonly #select = `SELECT f.id, f.stars, f.category, f.message, f.allow_contact,
      CASE WHEN f.allow_contact THEN a.email END AS contact_email, f.state, f.sent_at,
      f.updated_at
    FROM feedback f LEFT JOIN accounts a ON a.id = f.account_id`;

  async #withNotes(transaction: Transaction, rows: EntryRow[]): Promise<FeedbackEntry[]> {
    if (rows.length === 0) {
      return [];
    }
    const notes = await this.#query(
      transaction,
      `SELECT n.id, n.feedback_id, o.email AS operator_email, n.body, n.created_at
         FROM feedback_notes n LEFT JOIN operators o ON o.id = n.operator_id
        WHERE n.feedback_id IN (:ids) ORDER BY n.created_at`,
      { ids: rows.map((row) => row.id) },
    ) as NoteRow[];
    return rows.map((row) => ({
      id: row.id,
      stars: row.stars === null ? null : Number(row.stars),
      category: row.category,
      message: row.message,
      allowContact: row.allow_contact,
      contactEmail: row.contact_email,
      state: row.state,
      sentAt: new Date(row.sent_at),
      updatedAt: new Date(row.updated_at),
      notes: notes.filter((note) => note.feedback_id === row.id).map((note): FeedbackNote => ({
        id: note.id,
        operatorEmail: note.operator_email,
        body: note.body,
        createdAt: new Date(note.created_at),
      })),
    }));
  }

  async #operator<T>(work: (transaction: Transaction) => Promise<T>): Promise<T> {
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
}

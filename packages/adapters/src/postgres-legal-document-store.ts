import type {
  LegalDocument, LegalDocumentStore, LegalKind, LegalText,
} from '@x-nurse/application';
import type { Sequelize, Transaction } from 'sequelize';
import { withAccount } from './group-access';

type Row = {
  kind: LegalKind;
  version: number;
  body_pt: string;
  body_en: string;
  change_note: string | null;
  published_at: Date | string;
  published_by_email?: string | null;
  acceptances?: number | string;
};

const view = (row: Row): LegalDocument => ({
  kind: row.kind,
  version: Number(row.version),
  bodyPt: row.body_pt,
  bodyEn: row.body_en,
  changeNote: row.change_note,
  publishedAt: new Date(row.published_at),
  publishedByEmail: row.published_by_email ?? null,
  acceptances: Number(row.acceptances ?? 0),
});

const current = `SELECT DISTINCT ON (kind) kind, version, body_pt, body_en, change_note, published_at
  FROM legal_documents ORDER BY kind, version DESC`;

/**
 * Terms and privacy versions and acceptances on Postgres (003/FR-024): the super admin as
 * app_operator, the site as app_public, and the account as app_customer on its own rows.
 */
export default class PostgresLegalDocumentStore implements LegalDocumentStore {
  readonly #sequelize: Sequelize;

  constructor(sequelize: Sequelize) {
    this.#sequelize = sequelize;
  }

  history(): Promise<LegalDocument[]> {
    return this.#as('app_operator', async (transaction) => {
      const [rows] = await this.#sequelize.query(
        `SELECT d.kind, d.version, d.body_pt, d.body_en, d.change_note, d.published_at,
                o.email AS published_by_email,
                (SELECT count(*)::int FROM legal_acceptances a
                  WHERE a.kind = d.kind AND a.version = d.version) AS acceptances
           FROM legal_documents d LEFT JOIN operators o ON o.id = d.published_by
          ORDER BY d.published_at DESC, d.kind`,
        { transaction },
      );
      return (rows as Row[]).map(view);
    });
  }

  publish(kind: LegalKind, text: LegalText, by: string, at: Date): Promise<number> {
    return this.#as('app_operator', async (transaction) => {
      // One publisher at a time per kind: the advisory lock serializes the version number.
      await this.#sequelize.query(
        'SELECT pg_advisory_xact_lock(hashtext(:key))',
        { replacements: { key: `legal:${kind}` }, transaction },
      );
      const [rows] = await this.#sequelize.query(
        `INSERT INTO legal_documents (kind, version, body_pt, body_en, change_note, published_at,
           published_by)
         SELECT :kind, coalesce(max(version), 0) + 1, :bodyPt, :bodyEn, :changeNote, :at, :by
           FROM legal_documents WHERE kind = :kind
         RETURNING version`,
        {
          replacements: {
            kind, ...text, at, by,
          },
          transaction,
        },
      );
      return Number((rows as { version: number }[])[0]!.version);
    });
  }

  current(): Promise<LegalDocument[]> {
    return this.#as('app_public', async (transaction) => {
      const [rows] = await this.#sequelize.query(current, { transaction });
      return (rows as Row[]).map(view);
    });
  }

  pending(accountId: string): Promise<LegalDocument[]> {
    return withAccount(this.#sequelize, accountId, async (transaction) => {
      const [rows] = await this.#sequelize.query(
        `SELECT c.* FROM (${current}) c
          WHERE NOT EXISTS (SELECT 1 FROM legal_acceptances a
                             WHERE a.account_id = :accountId AND a.kind = c.kind
                               AND a.version = c.version)
          ORDER BY c.kind DESC`,
        { replacements: { accountId }, transaction },
      );
      return (rows as Row[]).map(view);
    });
  }

  accept(accountId: string, kind: LegalKind, version: number, at: Date): Promise<boolean> {
    return withAccount(this.#sequelize, accountId, async (transaction) => {
      const [rows] = await this.#sequelize.query(
        `INSERT INTO legal_acceptances (account_id, kind, version, accepted_at)
         SELECT :accountId, kind, version, :at FROM (${current}) c
          WHERE c.kind = :kind AND c.version = :version
         ON CONFLICT DO NOTHING
         RETURNING version`,
        {
          replacements: {
            accountId, kind, version, at,
          },
          transaction,
        },
      );
      if ((rows as unknown[]).length === 1) {
        return true;
      }
      // Accepting twice is not an error; accepting an old version is.
      const [already] = await this.#sequelize.query(
        `SELECT 1 FROM legal_acceptances a JOIN (${current}) c
            ON c.kind = a.kind AND c.version = a.version
          WHERE a.account_id = :accountId AND a.kind = :kind AND a.version = :version`,
        { replacements: { accountId, kind, version }, transaction },
      );
      return (already as unknown[]).length === 1;
    });
  }

  async #as<T>(
    role: 'app_operator' | 'app_public',
    work: (transaction: Transaction) => Promise<T>,
  ): Promise<T> {
    return this.#sequelize.transaction(async (transaction) => {
      await this.#sequelize.query(`SET LOCAL ROLE ${role}`, { transaction });
      return work(transaction);
    });
  }
}

import type {
  CategoryFields, CategoryKind, ContentCategory, ContentCategoryStore,
} from '@x-nurse/application';
import type { Sequelize, Transaction } from 'sequelize';

type Row = {
  id: string; slug: string; name_en: string; name_pt: string; color: string | null; usage: number;
};

// Fixed per kind: the table name and the usage count are never built from input.
const tables: Record<CategoryKind, { table: string; usage: string; color: string }> = {
  product: {
    table: 'product_categories',
    usage: '(SELECT count(*)::int FROM products p WHERE p.category_id = c.id)',
    color: 'c.color',
  },
  guide: {
    table: 'guide_categories',
    usage: `((SELECT count(*)::int FROM glossary_terms t WHERE t.category_id = c.id)
      + (SELECT count(*)::int FROM guide_articles a WHERE a.category_id = c.id))`,
    color: 'NULL::text',
  },
};

/** Product and guide categories on Postgres as app_operator (003/FR-027). */
export default class PostgresContentCategoryStore implements ContentCategoryStore {
  readonly #sequelize: Sequelize;

  constructor(sequelize: Sequelize) {
    this.#sequelize = sequelize;
  }

  async list(kind: CategoryKind): Promise<ContentCategory[]> {
    return this.#operator(async (transaction) => (
      this.#select(transaction, kind, 'ORDER BY c.name_pt')
    ));
  }

  async find(kind: CategoryKind, id: string): Promise<ContentCategory | null> {
    return this.#operator(async (transaction) => (
      await this.#select(transaction, kind, 'WHERE c.id = :id', { id })
    )[0] ?? null);
  }

  async create(
    kind: CategoryKind,
    id: string,
    fields: CategoryFields,
  ): Promise<'created' | 'slug_taken'> {
    const { table } = tables[kind];
    const columns = kind === 'product' ? ', color' : '';
    const values = kind === 'product' ? ', :color' : '';
    return this.#operator(async (transaction) => {
      const [rows] = await this.#sequelize.query(
        `INSERT INTO ${table} (id, slug, name_en, name_pt${columns})
         VALUES (:id, :slug, :nameEn, :namePt${values})
         ON CONFLICT (slug) DO NOTHING RETURNING id`,
        { replacements: { id, ...fields }, transaction },
      );
      return (rows as unknown[]).length === 1 ? 'created' : 'slug_taken';
    });
  }

  async update(
    kind: CategoryKind,
    id: string,
    fields: CategoryFields,
  ): Promise<'saved' | 'slug_taken' | 'not_found'> {
    const { table } = tables[kind];
    const color = kind === 'product' ? ', color = :color' : '';
    return this.#operator(async (transaction) => {
      const [taken] = await this.#sequelize.query(
        `SELECT 1 FROM ${table} WHERE slug = :slug AND id <> :id`,
        { replacements: { id, slug: fields.slug }, transaction },
      );
      if ((taken as unknown[]).length > 0) {
        return 'slug_taken';
      }
      const [rows] = await this.#sequelize.query(
        `UPDATE ${table} SET slug = :slug, name_en = :nameEn, name_pt = :namePt${color}
          WHERE id = :id RETURNING id`,
        { replacements: { id, ...fields }, transaction },
      );
      return (rows as unknown[]).length === 1 ? 'saved' : 'not_found';
    });
  }

  async remove(kind: CategoryKind, id: string): Promise<'deleted' | 'in_use' | 'not_found'> {
    const { table, usage } = tables[kind];
    return this.#operator(async (transaction) => {
      // Lock the row first, so a product saved meanwhile waits and the count stays true.
      const [rows] = await this.#sequelize.query(
        `SELECT ${usage} AS usage FROM ${table} c WHERE c.id = :id FOR UPDATE`,
        { replacements: { id }, transaction },
      );
      const found = (rows as { usage: number }[])[0];
      if (!found) {
        return 'not_found';
      }
      if (Number(found.usage) > 0) {
        return 'in_use';
      }
      await this.#sequelize.query(`DELETE FROM ${table} WHERE id = :id`, {
        replacements: { id }, transaction,
      });
      return 'deleted';
    });
  }

  async #select(
    transaction: Transaction,
    kind: CategoryKind,
    where: string,
    replacements: Record<string, unknown> = {},
  ): Promise<ContentCategory[]> {
    const { table, usage, color } = tables[kind];
    const [rows] = await this.#sequelize.query(
      `SELECT c.id, c.slug, c.name_en, c.name_pt, ${color} AS color, ${usage} AS usage
         FROM ${table} c ${where}`,
      { replacements, transaction },
    );
    return (rows as Row[]).map((row) => ({
      id: row.id,
      kind,
      slug: row.slug,
      nameEn: row.name_en,
      namePt: row.name_pt,
      color: row.color,
      usage: Number(row.usage),
    }));
  }

  async #operator<T>(work: (transaction: Transaction) => Promise<T>): Promise<T> {
    return this.#sequelize.transaction(async (transaction) => {
      await this.#sequelize.query('SET LOCAL ROLE app_operator', { transaction });
      return work(transaction);
    });
  }
}

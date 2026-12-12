import type {
  ComparisonPair, ComparisonPairStore, PairOutcome,
} from '@x-nurse/application';
import type { Sequelize, Transaction } from 'sequelize';

type Row = {
  id: string; category_id: string; created_at: Date | string;
  first_id: string; first_slug: string; first_name: string;
  second_id: string; second_slug: string; second_name: string;
};

const select = `SELECT p.id, p.category_id, p.created_at,
    a.id AS first_id, a.slug AS first_slug, a.name AS first_name,
    b.id AS second_id, b.slug AS second_slug, b.name AS second_name
  FROM comparison_pairs p
  JOIN products a ON a.id = p.first_product
  JOIN products b ON b.id = p.second_product`;

const view = (row: Row): ComparisonPair => ({
  id: row.id,
  categoryId: row.category_id,
  first: { id: row.first_id, slug: row.first_slug, name: row.first_name },
  second: { id: row.second_id, slug: row.second_slug, name: row.second_name },
  createdAt: new Date(row.created_at),
});

/** Comparison pairs on Postgres (003/FR-028): editors as app_operator, the site as app_public. */
export default class PostgresComparisonPairStore implements ComparisonPairStore {
  readonly #sequelize: Sequelize;

  constructor(sequelize: Sequelize) {
    this.#sequelize = sequelize;
  }

  list(categoryId: string): Promise<ComparisonPair[]> {
    return this.#as('app_operator', async (transaction) => {
      const [rows] = await this.#sequelize.query(
        `${select} WHERE p.category_id = :categoryId ORDER BY p.created_at, p.id`,
        { replacements: { categoryId }, transaction },
      );
      return (rows as Row[]).map(view);
    });
  }

  add(pair: {
    id: string; categoryId: string; first: string; second: string; by: string; at: Date;
  }, limit: number): Promise<PairOutcome> {
    return this.#as('app_operator', async (transaction) => {
      const [category] = await this.#sequelize.query(
        'SELECT id FROM product_categories WHERE id = :categoryId FOR UPDATE',
        { replacements: pair, transaction },
      );
      if ((category as unknown[]).length === 0) {
        return 'not_found';
      }
      const [eligible] = await this.#sequelize.query(
        `SELECT count(*)::int AS total FROM products
          WHERE id IN (:first, :second) AND category_id = :categoryId AND lifecycle = 'published'`,
        { replacements: pair, transaction },
      );
      if (Number((eligible as { total: number }[])[0]?.total) !== 2) {
        return 'not_eligible';
      }
      const [counts] = await this.#sequelize.query(
        `SELECT count(*)::int AS total,
                count(*) FILTER (WHERE first_product = :first AND second_product = :second)::int AS same
           FROM comparison_pairs WHERE category_id = :categoryId`,
        { replacements: pair, transaction },
      );
      const { total, same } = (counts as { total: number; same: number }[])[0]!;
      if (Number(same) > 0) {
        return 'pair_exists';
      }
      if (Number(total) >= limit) {
        return 'pair_limit';
      }
      await this.#sequelize.query(
        `INSERT INTO comparison_pairs (id, category_id, first_product, second_product, created_by,
           created_at)
         VALUES (:id, :categoryId, :first, :second, :by, :at)`,
        { replacements: pair, transaction },
      );
      return 'added';
    });
  }

  remove(id: string): Promise<boolean> {
    return this.#as('app_operator', async (transaction) => {
      const [rows] = await this.#sequelize.query(
        'DELETE FROM comparison_pairs WHERE id = :id RETURNING id',
        { replacements: { id }, transaction },
      );
      return (rows as unknown[]).length === 1;
    });
  }

  visible(categorySlug: string): Promise<ComparisonPair[]> {
    return this.#as('app_public', async (transaction) => {
      // app_public sees only published products, so a pair with an archived product drops out.
      const [rows] = await this.#sequelize.query(
        `${select} JOIN product_categories c ON c.id = p.category_id
          WHERE c.slug = :categorySlug ORDER BY p.created_at, p.id LIMIT 6`,
        { replacements: { categorySlug }, transaction },
      );
      return (rows as Row[]).map(view);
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

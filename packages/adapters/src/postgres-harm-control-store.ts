import { randomUUID } from 'node:crypto';
import type { Sequelize, Transaction } from 'sequelize';

export type HarmControlContext = {
  id: string;
  productSlug: string;
  collateral: string;
  cycle: string | null;
  complaint: string | null;
  sex: 'female' | 'male' | null;
  mitigation: string | null;
};

export type HarmControlContextInput = Omit<HarmControlContext, 'id'>;

/** A context of the committed catalog, with the stored fact it came from. */
export type SourcedHarmControlContext = Omit<HarmControlContextInput, 'mitigation'> & {
  source: string;
};

type ContextRow = {
  id: string;
  product_slug: string;
  collateral: string;
  cycle: string | null;
  complaint: string | null;
  sex: 'female' | 'male' | null;
  mitigation: string | null;
};

const selectContexts = `SELECT id, product_slug, collateral, cycle, complaint, sex, mitigation
  FROM harm_control_contexts
  ORDER BY collateral, product_slug, id`;

function rowOf(row: ContextRow): HarmControlContext {
  return {
    id: row.id,
    productSlug: row.product_slug,
    collateral: row.collateral,
    cycle: row.cycle,
    complaint: row.complaint,
    sex: row.sex,
    mitigation: row.mitigation,
  };
}

/** Stored harm-control contexts. The public read invents no row. */
export default class PostgresHarmControlStore {
  readonly #sequelize: Sequelize;

  constructor(sequelize: Sequelize) {
    this.#sequelize = sequelize;
  }

  published(): Promise<HarmControlContext[]> {
    return this.#as('app_public', async (transaction) => {
      const [rows] = await this.#sequelize.query(selectContexts, { transaction });
      return (rows as ContextRow[]).map(rowOf);
    });
  }

  list(): Promise<HarmControlContext[]> {
    return this.#as('app_operator', async (transaction) => {
      const [rows] = await this.#sequelize.query(selectContexts, { transaction });
      return (rows as ContextRow[]).map(rowOf);
    });
  }

  add(input: HarmControlContextInput): Promise<HarmControlContext> {
    const id = randomUUID();
    return this.#as('app_operator', async (transaction) => {
      await this.#sequelize.query(
        `INSERT INTO harm_control_contexts
           (id, product_slug, collateral, cycle, complaint, sex, mitigation)
         VALUES
           (:id, :productSlug, :collateral, :cycle, :complaint, :sex, :mitigation)`,
        { replacements: { id, ...input }, transaction },
      );
      return { id, ...input };
    });
  }

  /** Stores each sourced context once. A second run, or an equal one of an operator, adds none. */
  seed(rows: readonly SourcedHarmControlContext[]): Promise<number> {
    return this.#as('app_operator', async (transaction) => {
      const [added] = await this.#sequelize.query(
        `INSERT INTO harm_control_contexts
           (id, product_slug, collateral, cycle, complaint, sex, source)
         SELECT gen_random_uuid(), v.slug, v.collateral, v.cycle, v.complaint, v.sex, v.source
           FROM jsonb_to_recordset(CAST(:rows AS jsonb)) AS v(
             slug text, collateral text, cycle text, complaint text, sex text, source text)
          WHERE NOT EXISTS (
            SELECT 1 FROM harm_control_contexts AS h
             WHERE h.product_slug = v.slug AND h.collateral = v.collateral
               AND h.cycle IS NOT DISTINCT FROM v.cycle
               AND h.complaint IS NOT DISTINCT FROM v.complaint
               AND h.sex IS NOT DISTINCT FROM v.sex)
         RETURNING id`,
        {
          replacements: {
            rows: JSON.stringify(rows.map(({ productSlug, ...row }) => ({
              slug: productSlug, ...row,
            }))),
          },
          transaction,
        },
      );
      return added.length;
    });
  }

  async #as<T>(
    role: 'app_public' | 'app_operator',
    work: (transaction: Transaction) => Promise<T>,
  ): Promise<T> {
    return this.#sequelize.transaction(async (transaction) => {
      await this.#sequelize.query(`SET LOCAL ROLE ${role}`, { transaction });
      return work(transaction);
    });
  }
}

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

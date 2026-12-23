import type { Sequelize, Transaction } from 'sequelize';
import type {
  ImportRun, ProductFieldValue, ProductProvenanceStore,
} from '@x-nurse/application';

/** Product contributing values and catalog import runs (003/FR-030, FR-031). */
export default class PostgresProductProvenanceStore implements ProductProvenanceStore {
  readonly #sequelize: Sequelize;

  constructor(sequelize: Sequelize) {
    this.#sequelize = sequelize;
  }

  async values(productId: string): Promise<ProductFieldValue[]> {
    const rows = await this.#as((transaction) => this.#query(
      transaction,
      `SELECT id, product_id, field, value, class, source_key, imported_at, chosen, confirmed
         FROM product_field_values WHERE product_id = :productId
         ORDER BY field, imported_at`,
      { productId },
    )) as {
      id: string;
      product_id: string;
      field: string;
      value: string;
      class: string;
      source_key: string;
      imported_at: Date;
      chosen: boolean;
      confirmed: boolean;
    }[];
    return rows.map((row) => ({
      id: row.id,
      productId: row.product_id,
      field: row.field,
      value: row.value,
      class: row.class,
      sourceKey: row.source_key,
      importedAt: new Date(row.imported_at),
      chosen: row.chosen,
      confirmed: row.confirmed,
    }));
  }

  async confirm(productId: string, field: string, valueId: string): Promise<boolean> {
    return this.#as(async (transaction) => {
      await this.#query(
        transaction,
        `UPDATE product_field_values SET chosen = false, confirmed = false
          WHERE product_id = :productId AND field = :field`,
        { productId, field },
      );
      const rows = await this.#query(
        transaction,
        `UPDATE product_field_values SET chosen = true, confirmed = true
          WHERE id = :valueId AND product_id = :productId AND field = :field
          RETURNING id`,
        { valueId, productId, field },
      );
      return rows.length === 1;
    });
  }

  async importRuns(): Promise<ImportRun[]> {
    const rows = await this.#as((transaction) => this.#query(
      transaction,
      `SELECT id, started_at, finished_at, status, created_count, updated_count,
              skipped_count, failed_count
         FROM catalog_import_runs ORDER BY started_at DESC`,
      {},
    )) as {
      id: string;
      started_at: Date;
      finished_at: Date | null;
      status: ImportRun['status'];
      created_count: number;
      updated_count: number;
      skipped_count: number;
      failed_count: number;
    }[];
    return rows.map((row) => ({
      id: row.id,
      startedAt: new Date(row.started_at),
      finishedAt: row.finished_at ? new Date(row.finished_at) : null,
      status: row.status,
      createdCount: row.created_count,
      updatedCount: row.updated_count,
      skippedCount: row.skipped_count,
      failedCount: row.failed_count,
    }));
  }

  async recordImportRun(run: ImportRun): Promise<void> {
    await this.#as((transaction) => this.#query(
      transaction,
      `INSERT INTO catalog_import_runs
         (id, started_at, finished_at, status, created_count, updated_count,
          skipped_count, failed_count)
       VALUES (:id, :startedAt, :finishedAt, :status, :createdCount, :updatedCount,
         :skippedCount, :failedCount)`,
      { ...run },
    ));
  }

  async #as<T>(work: (transaction: Transaction) => Promise<T>): Promise<T> {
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

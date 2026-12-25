import type { Sequelize, Transaction } from 'sequelize';
import { FieldConsistency, type PeptideGuideDocument } from '@x-nurse/domain';
import type {
  Clock, IdentityPair, ImportedProduct, ImportRun, ProductFieldValue, ProductProvenanceStore,
} from '@x-nurse/application';
import SystemClock from './system-clock';
import saveWorkingHalfLife from './postgres-product-half-life';

type ValueRow = {
  id: string;
  product_id: string;
  field: string;
  value: string;
  class: string;
  source_key: string;
  imported_at: Date;
  chosen: boolean;
  confirmed: boolean;
  fact_kind: string;
  citation_cid: string | null;
  citation_title: string | null;
  citation_journal: string | null;
  citation_year: number | null;
  citation_public_id: string | null;
  revision: number;
};

/** Product contributing values and catalog import runs (003/FR-030, FR-031). */
export default class PostgresProductProvenanceStore implements ProductProvenanceStore {
  readonly #sequelize: Sequelize;

  readonly #clock: Clock;

  constructor(sequelize: Sequelize, clock: Clock = new SystemClock()) {
    this.#sequelize = sequelize;
    this.#clock = clock;
  }

  async values(productId: string): Promise<ProductFieldValue[]> {
    const rows = await this.#as((transaction) => this.#query(
      transaction,
      `SELECT id, product_id, field, value, class, source_key, imported_at, chosen, confirmed,
              fact_kind, citation_cid, citation_title, citation_journal, citation_year,
              citation_public_id, revision
         FROM product_field_values WHERE product_id = :productId
         ORDER BY field, imported_at`,
      { productId },
    )) as ValueRow[];
    return rows.map((row) => PostgresProductProvenanceStore.#value(row));
  }

  async valuesFor(productIds: readonly string[]): Promise<ProductFieldValue[]> {
    if (productIds.length === 0) {
      return [];
    }
    const rows = await this.#as((transaction) => this.#query(
      transaction,
      `SELECT id, product_id, field, value, class, source_key, imported_at, chosen, confirmed,
              fact_kind, citation_cid, citation_title, citation_journal, citation_year,
              citation_public_id, revision
         FROM product_field_values WHERE product_id IN (:productIds)
         ORDER BY product_id, field, imported_at`,
      { productIds },
    )) as ValueRow[];
    return rows.map((row) => PostgresProductProvenanceStore.#value(row));
  }

  async confirm(
    productId: string,
    field: string,
    valueId: string,
    revision: number,
  ): Promise<'ok' | 'missing' | 'stale' | 'invalid'> {
    return this.#as(async (transaction) => {
      await this.#query(
        transaction,
        'SELECT id FROM products WHERE id = :productId FOR UPDATE',
        { productId },
      );
      const found = await this.#query(
        transaction,
        `SELECT id, value, revision FROM product_field_values
          WHERE id = :valueId AND product_id = :productId AND field = :field
          FOR UPDATE`,
        { valueId, productId, field },
      ) as { id: string; value: string; revision: number }[];
      const chosen = found[0];
      if (!chosen || !FieldConsistency.importedField(field)) {
        return 'missing';
      }
      if (chosen.revision !== revision) {
        return 'stale';
      }
      if (!FieldConsistency.importedTextFits(field, chosen.value)) {
        return 'invalid';
      }
      await this.#query(
        transaction,
        `UPDATE product_field_values SET chosen = false, confirmed = false
          WHERE product_id = :productId AND field = :field`,
        { productId, field },
      );
      const working = FieldConsistency.workingText(chosen.value);
      await this.#query(
        transaction,
        `UPDATE product_field_values SET chosen = true, confirmed = true, value = :working
          WHERE id = :valueId AND product_id = :productId AND field = :field`,
        {
          valueId, productId, field, working,
        },
      );
      await this.#applyWorkingValue(
        transaction,
        productId,
        field,
        working,
      );
      await this.#syncGuideWorkingTexts(transaction, productId);
      await this.#query(
        transaction,
        'UPDATE products SET updated_at = :at WHERE id = :productId',
        { productId, at: this.#clock.now() },
      );
      return 'ok';
    });
  }

  /** Confirming a value sets the working catalog field (003/FR-031, AC-031.2). */
  async #syncGuideWorkingTexts(transaction: Transaction, productId: string): Promise<void> {
    const stored = await this.#query(
      transaction,
      'SELECT CAST(guide AS text) AS guide FROM products WHERE id = :productId',
      { productId },
    ) as { guide: PeptideGuideDocument | string | null }[];
    const raw = stored[0]?.guide ?? null;
    const document = PostgresProductProvenanceStore.#guideDocument(raw);
    if (document === null) {
      return;
    }
    const texts = await this.#query(
      transaction,
      `SELECT kind, language, body FROM product_texts
        WHERE product_id = :productId AND kind IN ('summary', 'description')`,
      { productId },
    ) as { kind: string; language: string; body: string }[];
    const bodyOf = (kind: string, language: string): string | null => (
      texts.find((row) => row.kind === kind && row.language === language)?.body ?? null
    );
    const next = {
      ...document,
      texts: {
        ...document.texts,
        summary: { pt: bodyOf('summary', 'pt'), en: bodyOf('summary', 'en') },
        description: { pt: bodyOf('description', 'pt'), en: bodyOf('description', 'en') },
      },
    };
    await this.#query(
      transaction,
      'UPDATE products SET guide = CAST(:guide AS jsonb) WHERE id = :productId',
      { productId, guide: JSON.stringify(next) },
    );
  }

  static #guideDocument(raw: PeptideGuideDocument | string | null): PeptideGuideDocument | null {
    if (raw === null) {
      return null;
    }
    if (typeof raw !== 'string') {
      return raw;
    }
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || !('texts' in parsed)) {
      return null;
    }
    return parsed as PeptideGuideDocument;
  }

  async #applyWorkingValue(
    transaction: Transaction,
    productId: string,
    field: string,
    value: string,
  ): Promise<void> {
    if (field === 'name') {
      await this.#query(
        transaction,
        'UPDATE products SET name = :value WHERE id = :productId',
        { productId, value },
      );
      return;
    }
    if (field === 'halfLife') {
      await this.#query(transaction, saveWorkingHalfLife, {
        id: productId, halfLife: value, editedAt: this.#clock.now(),
      });
      return;
    }
    if (field === 'primaryRoute') {
      await this.#query(
        transaction,
        'UPDATE products SET primary_route = :value WHERE id = :productId',
        { productId, value },
      );
      return;
    }
    const [kind, language] = field.split('.');
    if ((kind === 'summary' || kind === 'description') && (language === 'pt' || language === 'en')) {
      await this.#query(
        transaction,
        `INSERT INTO product_texts (product_id, kind, language, body)
         VALUES (:productId, :kind, :language, :value)
         ON CONFLICT (product_id, kind, language) DO UPDATE SET body = EXCLUDED.body`,
        {
          productId, kind, language, value,
        },
      );
    }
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

  async importedProducts(): Promise<ImportedProduct[]> {
    const rows = await this.#as((transaction) => this.#query(
      transaction,
      `SELECT id, slug, name FROM products
        WHERE content_origin IN ('import', 'x-synth') AND lifecycle <> 'archived'
        ORDER BY name`,
      {},
    )) as ImportedProduct[];
    return rows;
  }

  async identityPairs(slug?: string): Promise<IdentityPair[]> {
    const rows = await this.#as((transaction) => this.#query(
      transaction,
      slug
        ? `SELECT id, left_slug, right_slug, reason, status, recorded_at
             FROM catalog_identity_pairs
            WHERE status = 'open' AND (left_slug = :slug OR right_slug = :slug)
            ORDER BY recorded_at`
        : `SELECT id, left_slug, right_slug, reason, status, recorded_at
             FROM catalog_identity_pairs
            WHERE status = 'open'
            ORDER BY recorded_at`,
      slug ? { slug } : {},
    )) as {
      id: string;
      left_slug: string;
      right_slug: string;
      reason: string;
      status: IdentityPair['status'];
      recorded_at: Date;
    }[];
    return rows.map((row) => ({
      id: row.id,
      leftSlug: row.left_slug,
      rightSlug: row.right_slug,
      reason: row.reason,
      status: row.status,
      recordedAt: new Date(row.recorded_at),
    }));
  }

  static #value(row: ValueRow): ProductFieldValue {
    const citations = PostgresProductProvenanceStore.#citations(row);
    return {
      id: row.id,
      productId: row.product_id,
      field: row.field,
      value: row.value,
      class: row.class,
      sourceKey: row.source_key,
      importedAt: new Date(row.imported_at),
      chosen: row.chosen,
      confirmed: row.confirmed,
      factKind: row.fact_kind,
      citationCid: citations.citationCid,
      citationTitle: citations.citationTitle,
      citationJournal: citations.citationJournal,
      citationYear: citations.citationYear,
      citationPublicId: citations.citationPublicId,
      revision: row.revision,
    };
  }

  static #citations(row: ValueRow): {
    citationCid: string | null;
    citationTitle: string | null;
    citationJournal: string | null;
    citationYear: number | null;
    citationPublicId: string | null;
  } {
    if (row.class === 'pubchem') {
      return {
        citationCid: row.citation_cid,
        citationTitle: null,
        citationJournal: null,
        citationYear: null,
        citationPublicId: null,
      };
    }
    if (row.class === 'publication') {
      return {
        citationCid: null,
        citationTitle: row.citation_title,
        citationJournal: row.citation_journal,
        citationYear: row.citation_year,
        citationPublicId: row.citation_public_id,
      };
    }
    return {
      citationCid: null,
      citationTitle: null,
      citationJournal: null,
      citationYear: null,
      citationPublicId: null,
    };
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

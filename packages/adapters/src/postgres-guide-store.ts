import type { GuideApplyStatus, GuideSeedStore, GuideWrite } from '@x-nurse/application';
import { catalogLanguages } from '@x-nurse/domain';
import type { Sequelize, Transaction } from 'sequelize';

const maxTextLength = 20_000;

function idOf(row: unknown): string | null {
  if (typeof row !== 'object' || row === null || !('id' in row)) {
    return null;
  }
  return typeof row.id === 'string' ? row.id : null;
}

/**
 * Writes quoted guide peptides as app_operator. An operator edit (content_origin operator and
 * last_operator_edit_at set) is left as the operator saved it (006/FR-010).
 */
export default class PostgresGuideStore implements GuideSeedStore {
  readonly #sequelize: Sequelize;

  constructor(sequelize: Sequelize) {
    this.#sequelize = sequelize;
  }

  apply(record: GuideWrite, at: Date, id: string): Promise<GuideApplyStatus> {
    return this.#sequelize.transaction(async (transaction) => {
      await this.#sequelize.query('SET LOCAL ROLE app_operator', { transaction });
      const categoryId = await this.#category(transaction, record, id);
      const rows = await this.#query(transaction, `INSERT INTO products (
           id, slug, name, type, category_id, lifecycle, evidence_grade, safety_grade,
           regulatory_status, half_life, vial_size, common_dose, primary_route,
           storage_temperature, needs_refrigeration, sealed_shelf_days, reconstituted_shelf_days,
           guide, content_origin, published_at, updated_at)
         VALUES (
           $id, $slug, $name, 'peptide', $categoryId, $lifecycle, $evidenceGrade, $safetyGrade,
           $regulatoryStatus, $halfLife, $vialSize, $commonDose, $primaryRoute,
           $storageTemperature, $needsRefrigeration, $sealedShelfDays, $reconstitutedShelfDays,
           CAST($guide AS jsonb), 'x-synth', $publishedAt, $at)
         ON CONFLICT (slug) DO UPDATE SET
           name = EXCLUDED.name, category_id = EXCLUDED.category_id, lifecycle = EXCLUDED.lifecycle,
           evidence_grade = EXCLUDED.evidence_grade, safety_grade = EXCLUDED.safety_grade,
           regulatory_status = EXCLUDED.regulatory_status, half_life = EXCLUDED.half_life,
           vial_size = EXCLUDED.vial_size, common_dose = EXCLUDED.common_dose,
           primary_route = EXCLUDED.primary_route, storage_temperature = EXCLUDED.storage_temperature,
           needs_refrigeration = EXCLUDED.needs_refrigeration, sealed_shelf_days = EXCLUDED.sealed_shelf_days,
           reconstituted_shelf_days = EXCLUDED.reconstituted_shelf_days, guide = EXCLUDED.guide,
           content_origin = EXCLUDED.content_origin,
           published_at = COALESCE(products.published_at, EXCLUDED.published_at), updated_at = EXCLUDED.updated_at
         WHERE products.last_operator_edit_at IS NULL
            OR products.content_origin IS DISTINCT FROM 'operator'
         RETURNING id`, {
        id,
        slug: record.slug,
        name: record.name,
        categoryId,
        lifecycle: record.published ? 'published' : 'draft',
        ...record.facts,
        guide: JSON.stringify(record.document),
        publishedAt: record.published ? at.toISOString() : null,
        at: at.toISOString(),
      });
      const saved = idOf(rows[0]);
      if (!saved) {
        return 'kept';
      }
      await this.#texts(transaction, saved, record);
      return 'applied';
    });
  }

  async #category(
    transaction: Transaction,
    record: GuideWrite,
    id: string,
  ): Promise<string | null> {
    if (record.category.slug === '') {
      return null;
    }
    const rows = await this.#query(transaction, `INSERT INTO product_categories
         (id, slug, name_en, name_pt, color)
       VALUES ($id, $slug, $nameEn, $namePt, $color)
       ON CONFLICT (slug) DO UPDATE SET
         name_en = EXCLUDED.name_en, name_pt = EXCLUDED.name_pt, color = EXCLUDED.color
       RETURNING id`, { id, ...record.category });
    const saved = idOf(rows[0]);
    if (!saved) {
      throw new Error('guide seed: the category was not stored');
    }
    return saved;
  }

  async #texts(transaction: Transaction, productId: string, record: GuideWrite): Promise<void> {
    await this.#query(transaction, `DELETE FROM product_texts
       WHERE product_id = $productId AND kind IN ('summary', 'description')`, { productId });
    const { summary, description } = record.document.texts;
    const rows = [
      ...PostgresGuideStore.#bodies('summary', summary?.en ?? null, summary?.pt ?? null),
      ...PostgresGuideStore.#bodies('description', description?.en ?? null, description?.pt ?? null),
    ];
    await rows.reduce(async (previous, text) => {
      await previous;
      await this.#query(transaction, `INSERT INTO product_texts (product_id, kind, language, body)
         VALUES ($productId, $kind, $language, $body)`, { productId, ...text });
    }, Promise.resolve());
  }

  static #bodies(kind: 'summary' | 'description', en: string | null, pt: string | null) {
    return catalogLanguages.flatMap((language) => {
      const body = language === 'en' ? en : pt;
      if (body === null || body.trim() === '' || body.length > maxTextLength) {
        return [];
      }
      return [{ kind, language, body }];
    });
  }

  async #query(
    transaction: Transaction,
    sql: string,
    bind: Record<string, unknown>,
  ): Promise<unknown[]> {
    const [rows] = await this.#sequelize.query(sql, { bind, transaction });
    return Array.isArray(rows) ? rows : [];
  }
}

import { randomUUID } from 'node:crypto';
import type { GuideApplyStatus, GuideSeedStore, GuideWrite } from '@x-nurse/application';
import {
  BackendError,
  catalogLanguages, FieldConsistency, type PeptideGuideDocument,
} from '@x-nurse/domain';
import type { Sequelize, Transaction } from 'sequelize';

const maxTextLength = FieldConsistency.maxImportedTextLength;
const guideSourceKey = 'imported-guide';

function idOf(row: unknown): string | null {
  if (typeof row !== 'object' || row === null || !('id' in row)) {
    return null;
  }
  return typeof row.id === 'string' ? row.id : null;
}

/**
 * Writes quoted guide peptides as app_operator. An operator edit (last_operator_edit_at set)
 * is left as the operator saved it (006/FR-010).
 */
export default class PostgresGuideStore implements GuideSeedStore {
  readonly #sequelize: Sequelize;

  constructor(sequelize: Sequelize) {
    this.#sequelize = sequelize;
  }

  apply(record: GuideWrite, at: Date, id: string): Promise<GuideApplyStatus> {
    return this.#sequelize.transaction(async (transaction) => {
      await this.#sequelize.query('SET LOCAL ROLE app_operator', { transaction });
      await this.#query(
        transaction,
        'SELECT pg_advisory_xact_lock(hashtext($slug))',
        { slug: record.slug },
      );
      if (record.attach) {
        return this.#attach(transaction, record, at);
      }
      await this.#query(
        transaction,
        'SELECT id FROM products WHERE slug = $slug FOR UPDATE',
        { slug: record.slug },
      );
      const categoryId = await this.#category(transaction, record, id);
      const previous = await this.#working(transaction, record.slug);
      const previousFitting = await this.#previousFitting(transaction, record.slug, previous);
      const rows = await this.#query(transaction, `INSERT INTO products (
           id, slug, name, type, category_id, lifecycle, evidence_grade, safety_grade,
           regulatory_status, half_life, vial_size, common_dose, primary_route,
           storage_temperature, needs_refrigeration, sealed_shelf_days, reconstituted_shelf_days,
           guide, content_origin, published_at, updated_at,
           reference_unit_price_usd, second_reference_unit_price_usd)
         VALUES (
           $id, $slug, $name, 'peptide', $categoryId, $lifecycle, $evidenceGrade, $safetyGrade,
           $regulatoryStatus, $halfLife, $vialSize, $commonDose, $primaryRoute,
           $storageTemperature, $needsRefrigeration, $sealedShelfDays, $reconstitutedShelfDays,
           CAST($guide AS jsonb), 'x-synth', $publishedAt, $at,
           $referenceUnitPriceUsd, $secondReferenceUnitPriceUsd)
         ON CONFLICT (slug) DO UPDATE SET
           name = EXCLUDED.name, category_id = EXCLUDED.category_id, lifecycle = EXCLUDED.lifecycle,
           evidence_grade = EXCLUDED.evidence_grade, safety_grade = EXCLUDED.safety_grade,
           regulatory_status = EXCLUDED.regulatory_status, half_life = EXCLUDED.half_life,
           vial_size = EXCLUDED.vial_size, common_dose = EXCLUDED.common_dose,
           primary_route = EXCLUDED.primary_route, storage_temperature = EXCLUDED.storage_temperature,
           needs_refrigeration = EXCLUDED.needs_refrigeration, sealed_shelf_days = EXCLUDED.sealed_shelf_days,
           reconstituted_shelf_days = EXCLUDED.reconstituted_shelf_days, guide = EXCLUDED.guide,
           reference_unit_price_usd = EXCLUDED.reference_unit_price_usd,
           second_reference_unit_price_usd = EXCLUDED.second_reference_unit_price_usd,
           content_origin = EXCLUDED.content_origin,
           published_at = COALESCE(products.published_at, EXCLUDED.published_at), updated_at = EXCLUDED.updated_at
         WHERE products.last_operator_edit_at IS NULL
         RETURNING id`, {
        id,
        slug: record.slug,
        name: FieldConsistency.workingText(record.name),
        categoryId,
        lifecycle: record.published ? 'published' : 'draft',
        ...record.facts,
        halfLife: PostgresGuideStore.#scalar(record.facts.halfLife),
        primaryRoute: PostgresGuideStore.#scalar(record.facts.primaryRoute),
        guide: JSON.stringify(PostgresGuideStore.#fittedDocument(
          record.document,
          previousFitting,
        )),
        publishedAt: record.published ? at.toISOString() : null,
        at: at.toISOString(),
        referenceUnitPriceUsd: record.referenceUnitPriceUsd,
        secondReferenceUnitPriceUsd: record.secondReferenceUnitPriceUsd,
      });
      const saved = idOf(rows[0]);
      if (!saved) {
        return 'kept';
      }
      await this.#texts(transaction, saved, record);
      await this.#writeProvenance(transaction, saved, record, at);
      await this.#restoreConfirmed(transaction, saved);
      await this.#holdOpenConflicts(transaction, saved, previous);
      await this.#adoptAgreement(transaction, saved);
      await this.#syncGuideWorkingTexts(transaction, saved);
      await this.#markChosen(transaction, saved);
      return 'applied';
    });
  }

  /**
   * Writes the guide onto a steroid, SARM, or supply the snapshot already stored.
   * A missing slug, or a slug of another type, is refused. Nothing is inserted.
   */
  async #attach(
    transaction: Transaction,
    record: GuideWrite,
    at: Date,
  ): Promise<GuideApplyStatus> {
    const found = await this.#query(
      transaction,
      `SELECT id, type, content_origin, last_operator_edit_at
         FROM products WHERE slug = $slug
         FOR UPDATE`,
      { slug: record.slug },
    );
    const existing = found[0];
    if (!PostgresGuideStore.#row(existing) || existing.type !== record.attach) {
      return 'refused';
    }
    const locked = existing.last_operator_edit_at !== null;
    if (locked) {
      return 'kept';
    }
    const previous = await this.#working(transaction, record.slug);
    const previousFitting = await this.#previousFitting(transaction, record.slug, previous);
    const written = await this.#query(
      transaction,
      `UPDATE products SET guide = CAST($guide AS jsonb), updated_at = $at,
           half_life = $halfLife, primary_route = $primaryRoute,
           reference_unit_price_usd = $referenceUnitPriceUsd,
           second_reference_unit_price_usd = $secondReferenceUnitPriceUsd
         WHERE id = $id AND last_operator_edit_at IS NULL
         RETURNING id`,
      {
        id: existing.id,
        guide: JSON.stringify(PostgresGuideStore.#fittedDocument(
          record.document,
          previousFitting,
        )),
        at: at.toISOString(),
        halfLife: PostgresGuideStore.#scalar(record.facts.halfLife),
        primaryRoute: PostgresGuideStore.#scalar(record.facts.primaryRoute),
        referenceUnitPriceUsd: record.referenceUnitPriceUsd,
        secondReferenceUnitPriceUsd: record.secondReferenceUnitPriceUsd,
      },
    );
    if (!idOf(written[0])) {
      return 'kept';
    }
    await this.#texts(transaction, existing.id, record);
    await this.#writeProvenance(transaction, existing.id, record, at);
    await this.#restoreConfirmed(transaction, existing.id);
    await this.#holdOpenConflicts(transaction, existing.id, previous);
    await this.#adoptAgreement(transaction, existing.id);
    await this.#syncGuideWorkingTexts(transaction, existing.id);
    await this.#markChosen(transaction, existing.id);
    return 'applied';
  }

  static #row(value: unknown): value is {
    id: string;
    type: string;
    content_origin: string | null;
    last_operator_edit_at: string | null;
  } {
    return typeof value === 'object' && value !== null && 'id' in value
      && typeof value.id === 'string' && 'type' in value && typeof value.type === 'string';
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
      throw new BackendError('internal', 'guides.no_category', 'guide seed: the category was not stored');
    }
    return saved;
  }

  async #texts(transaction: Transaction, productId: string, record: GuideWrite): Promise<void> {
    const previousRows = await this.#query(
      transaction,
      `SELECT kind, language, body FROM product_texts
        WHERE product_id = $productId AND kind IN ('summary', 'description')`,
      { productId },
    ) as { kind: string; language: string; body: string }[];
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
    const restore: { kind: string; language: string; body: string }[] = [];
    (['summary', 'description'] as const).forEach((kind) => {
      catalogLanguages.forEach((language) => {
        const raw = record.document.texts[kind]?.[language] ?? null;
        const incoming = raw === null ? '' : FieldConsistency.workingText(raw);
        const kept = previousRows.find((row) => (
          row.kind === kind && row.language === language
        ))?.body ?? '';
        if (
          kept !== ''
          && (
            incoming === ''
            || !FieldConsistency.importedTextFits(`${kind}.${language}`, incoming)
          )
        ) {
          restore.push({ kind, language, body: kept });
        }
      });
    });
    await restore.reduce(async (previous, text) => {
      await previous;
      await this.#query(transaction, `INSERT INTO product_texts (product_id, kind, language, body)
         VALUES ($productId, $kind, $language, $body)`, { productId, ...text });
    }, Promise.resolve());
  }

  static #bodies(kind: 'summary' | 'description', en: string | null, pt: string | null) {
    return catalogLanguages.flatMap((language) => {
      const raw = language === 'en' ? en : pt;
      const body = raw === null ? '' : FieldConsistency.workingText(raw);
      if (body === '' || body.length > maxTextLength) {
        return [];
      }
      return [{ kind, language, body }];
    });
  }

  async #writeProvenance(
    transaction: Transaction,
    productId: string,
    record: GuideWrite,
    at: Date,
  ): Promise<void> {
    const { summary, description } = record.document.texts;
    const values = [
      { field: 'name', value: record.name },
      { field: 'halfLife', value: record.facts.halfLife ?? '' },
      { field: 'primaryRoute', value: record.facts.primaryRoute ?? '' },
      { field: 'summary.pt', value: summary?.pt ?? '' },
      { field: 'summary.en', value: summary?.en ?? '' },
      { field: 'description.pt', value: description?.pt ?? '' },
      { field: 'description.en', value: description?.en ?? '' },
    ];
    await values.reduce(async (previous, entry) => {
      await previous;
      const value = FieldConsistency.workingText(entry.value);
      if (!FieldConsistency.importedTextFits(entry.field, value)) {
        if (value === '') {
          await this.#query(
            transaction,
            `DELETE FROM product_field_values
              WHERE product_id = $productId AND field = $field
                AND source_key = $sourceKey AND confirmed = false`,
            { productId, field: entry.field, sourceKey: guideSourceKey },
          );
        }
        return;
      }
      await this.#query(
        transaction,
        `INSERT INTO product_field_values
           (id, product_id, field, value, class, source_key, imported_at, chosen, confirmed,
            fact_kind, citation_cid, citation_title, citation_journal, citation_year,
            citation_public_id, revision)
         VALUES ($id, $productId, $field, $value, 'x-synth', $sourceKey, $at, false, false,
           $factKind, NULL, NULL, NULL, NULL, NULL, 1)
         ON CONFLICT (product_id, field, source_key) DO UPDATE SET
           value = CASE WHEN product_field_values.confirmed
             THEN product_field_values.value ELSE EXCLUDED.value END,
           class = CASE WHEN product_field_values.confirmed
             THEN product_field_values.class ELSE EXCLUDED.class END,
           imported_at = EXCLUDED.imported_at,
           fact_kind = CASE WHEN product_field_values.confirmed
             THEN product_field_values.fact_kind ELSE EXCLUDED.fact_kind END,
           revision = CASE
             WHEN product_field_values.confirmed THEN product_field_values.revision
             WHEN product_field_values.value IS DISTINCT FROM EXCLUDED.value
               OR product_field_values.class IS DISTINCT FROM EXCLUDED.class
             THEN product_field_values.revision + 1
             ELSE product_field_values.revision
           END`,
        {
          id: randomUUID(),
          productId,
          field: entry.field,
          value,
          at: at.toISOString(),
          factKind: FieldConsistency.factKind(entry.field, value),
          sourceKey: guideSourceKey,
        },
      );
    }, Promise.resolve());
  }

  async #adoptAgreement(transaction: Transaction, productId: string): Promise<void> {
    const rows = await this.#query(
      transaction,
      `SELECT field, value, confirmed, fact_kind FROM product_field_values
        WHERE product_id = $productId`,
      { productId },
    ) as { field: string; value: string; confirmed: boolean; fact_kind: string }[];
    await FieldConsistency.expectedFields.reduce(async (wait, field) => {
      await wait;
      const fieldRows = rows.filter((row) => row.field === field);
      if (fieldRows.some((row) => row.confirmed)) {
        return;
      }
      const outcome = FieldConsistency.outcome(
        field,
        fieldRows.map((row) => ({ value: row.value, factKind: row.fact_kind })),
      );
      if (outcome === 'agreement') {
        const value = fieldRows[0]?.value;
        if (value === undefined || value.trim() === '') {
          return;
        }
        await this.#writeWorking(transaction, productId, field, value);
        return;
      }
      if (outcome !== 'distinct' || field !== 'halfLife') {
        return;
      }
      const current = await this.#query(
        transaction,
        'SELECT half_life FROM products WHERE id = $productId',
        { productId },
      ) as { half_life: string | null }[];
      if ((current[0]?.half_life ?? '').trim() !== '') {
        return;
      }
      const value = FieldConsistency.distinctWorkingValue(
        field,
        fieldRows.map((row) => ({ value: row.value, factKind: row.fact_kind })),
      );
      if (value === null) {
        return;
      }
      await this.#writeWorking(transaction, productId, field, value);
    }, Promise.resolve());
  }

  async #syncGuideWorkingTexts(transaction: Transaction, productId: string): Promise<void> {
    const stored = await this.#query(
      transaction,
      'SELECT guide::text AS guide FROM products WHERE id = $productId',
      { productId },
    ) as { guide: PeptideGuideDocument | string | null }[];
    const document = PostgresGuideStore.#guideDocument(stored[0]?.guide ?? null);
    if (document === null) {
      return;
    }
    const texts = await this.#query(
      transaction,
      `SELECT kind, language, body FROM product_texts
        WHERE product_id = $productId AND kind IN ('summary', 'description')`,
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
      'UPDATE products SET guide = CAST($guide AS jsonb) WHERE id = $productId',
      { productId, guide: JSON.stringify(next) },
    );
  }

  async #markChosen(transaction: Transaction, productId: string): Promise<void> {
    const product = await this.#query(
      transaction,
      'SELECT name, half_life, primary_route FROM products WHERE id = $productId',
      { productId },
    ) as { name: string; half_life: string | null; primary_route: string | null }[];
    const texts = await this.#query(
      transaction,
      `SELECT kind, language, body FROM product_texts
        WHERE product_id = $productId AND kind IN ('summary', 'description')`,
      { productId },
    ) as { kind: string; language: string; body: string }[];
    const textOf = (kind: string, language: string): string | null => (
      texts.find((row) => row.kind === kind && row.language === language)?.body ?? null
    );
    const working: Record<string, string | null> = {
      name: product[0]?.name ?? null,
      halfLife: product[0]?.half_life ?? null,
      primaryRoute: product[0]?.primary_route ?? null,
      'summary.pt': textOf('summary', 'pt'),
      'summary.en': textOf('summary', 'en'),
      'description.pt': textOf('description', 'pt'),
      'description.en': textOf('description', 'en'),
    };
    await FieldConsistency.expectedFields.reduce(async (wait, field) => {
      await wait;
      const value = working[field] ?? '';
      await this.#query(
        transaction,
        `UPDATE product_field_values
            SET chosen = CASE
              WHEN confirmed THEN true
              WHEN EXISTS (
                SELECT 1 FROM product_field_values confirmed_row
                 WHERE confirmed_row.product_id = product_field_values.product_id
                   AND confirmed_row.field = product_field_values.field
                   AND confirmed_row.confirmed
              ) THEN false
              WHEN $value <> '' AND value = $value THEN true
              ELSE false
            END
          WHERE product_id = $productId AND field = $field`,
        { productId, field, value },
      );
    }, Promise.resolve());
  }

  async #previousFitting(
    transaction: Transaction,
    slug: string,
    working: Record<string, string | null>,
  ): Promise<Record<string, string | null>> {
    const stored = await this.#query(
      transaction,
      'SELECT guide::text AS guide FROM products WHERE slug = $slug',
      { slug },
    ) as { guide: PeptideGuideDocument | string | null }[];
    const document = PostgresGuideStore.#guideDocument(stored[0]?.guide ?? null);
    const pick = (field: string, kind: 'summary' | 'description', language: 'pt' | 'en') => {
      const fromTexts = working[field] ?? null;
      if (fromTexts !== null && FieldConsistency.importedTextFits(field, fromTexts)) {
        return FieldConsistency.workingText(fromTexts);
      }
      const fromGuide = document?.texts[kind]?.[language] ?? null;
      if (fromGuide !== null && FieldConsistency.importedTextFits(field, fromGuide)) {
        return FieldConsistency.workingText(fromGuide);
      }
      return null;
    };
    return {
      'summary.pt': pick('summary.pt', 'summary', 'pt'),
      'summary.en': pick('summary.en', 'summary', 'en'),
      'description.pt': pick('description.pt', 'description', 'pt'),
      'description.en': pick('description.en', 'description', 'en'),
    };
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

  static #fittedDocument(
    document: PeptideGuideDocument,
    previous: Record<string, string | null>,
  ): PeptideGuideDocument {
    const texts = { ...document.texts };
    (['summary', 'description'] as const).forEach((kind) => {
      const current = texts[kind] ?? { en: null, pt: null };
      texts[kind] = {
        en: PostgresGuideStore.#keptGuideText(
          `${kind}.en`,
          current.en,
          previous[`${kind}.en`] ?? null,
        ),
        pt: PostgresGuideStore.#keptGuideText(
          `${kind}.pt`,
          current.pt,
          previous[`${kind}.pt`] ?? null,
        ),
      };
    });
    return { ...document, texts };
  }

  static #keptGuideText(
    field: string,
    incoming: string | null,
    previous: string | null,
  ): string | null {
    if (incoming === null || FieldConsistency.workingText(incoming) === '') {
      return previous;
    }
    const text = FieldConsistency.workingText(incoming);
    if (FieldConsistency.importedTextFits(field, text)) {
      return incoming;
    }
    return previous;
  }

  async #working(
    transaction: Transaction,
    slug: string,
  ): Promise<Record<string, string | null>> {
    const products = await this.#query(
      transaction,
      'SELECT id, name, half_life, primary_route FROM products WHERE slug = $slug',
      { slug },
    ) as {
      id: string; name: string; half_life: string | null; primary_route: string | null;
    }[];
    const product = products[0];
    if (product === undefined) {
      return {};
    }
    const texts = await this.#query(
      transaction,
      `SELECT kind, language, body FROM product_texts
        WHERE product_id = $productId AND kind IN ('summary', 'description')`,
      { productId: product.id },
    ) as { kind: string; language: string; body: string }[];
    const textOf = (kind: string, language: string): string | null => (
      texts.find((row) => row.kind === kind && row.language === language)?.body ?? null
    );
    return {
      name: product.name,
      halfLife: product.half_life,
      primaryRoute: product.primary_route,
      'summary.pt': textOf('summary', 'pt'),
      'summary.en': textOf('summary', 'en'),
      'description.pt': textOf('description', 'pt'),
      'description.en': textOf('description', 'en'),
    };
  }

  async #holdOpenConflicts(
    transaction: Transaction,
    productId: string,
    previous: Record<string, string | null>,
  ): Promise<void> {
    const rows = await this.#query(
      transaction,
      `SELECT field, value, confirmed, fact_kind FROM product_field_values
        WHERE product_id = $productId`,
      { productId },
    ) as { field: string; value: string; confirmed: boolean; fact_kind: string }[];
    await FieldConsistency.expectedFields.reduce(async (wait, field) => {
      await wait;
      const fieldRows = rows.filter((row) => row.field === field);
      if (fieldRows.some((row) => row.confirmed)) {
        return;
      }
      const outcome = FieldConsistency.outcome(
        field,
        fieldRows.map((row) => ({ value: row.value, factKind: row.fact_kind })),
      );
      if (outcome !== 'conflict' && outcome !== 'distinct') {
        return;
      }
      const held = previous[field];
      if (held !== null && held !== undefined && held.trim() !== '') {
        await this.#writeWorking(transaction, productId, field, held);
        return;
      }
      if (outcome === 'conflict' && FieldConsistency.optionalField(field)) {
        await this.#clearWorking(transaction, productId, field);
      }
    }, Promise.resolve());
  }

  async #writeWorking(
    transaction: Transaction,
    productId: string,
    field: string,
    value: string,
  ): Promise<void> {
    if (field === 'name') {
      await this.#query(
        transaction,
        'UPDATE products SET name = $value WHERE id = $productId',
        { productId, value },
      );
      return;
    }
    if (field === 'halfLife') {
      await this.#query(
        transaction,
        'UPDATE products SET half_life = $value WHERE id = $productId',
        { productId, value },
      );
      return;
    }
    if (field === 'primaryRoute') {
      await this.#query(
        transaction,
        'UPDATE products SET primary_route = $value WHERE id = $productId',
        { productId, value },
      );
      return;
    }
    const [kind, language] = field.split('.');
    if ((kind === 'summary' || kind === 'description') && (language === 'pt' || language === 'en')) {
      await this.#query(
        transaction,
        `INSERT INTO product_texts (product_id, kind, language, body)
         VALUES ($productId, $kind, $language, $value)
         ON CONFLICT (product_id, kind, language) DO UPDATE SET body = EXCLUDED.body`,
        {
          productId, kind, language, value,
        },
      );
    }
  }

  async #clearWorking(
    transaction: Transaction,
    productId: string,
    field: string,
  ): Promise<void> {
    if (field === 'halfLife') {
      await this.#query(
        transaction,
        'UPDATE products SET half_life = NULL WHERE id = $productId',
        { productId },
      );
      return;
    }
    if (field === 'primaryRoute') {
      await this.#query(
        transaction,
        'UPDATE products SET primary_route = NULL WHERE id = $productId',
        { productId },
      );
      return;
    }
    const [kind, language] = field.split('.');
    if ((kind === 'summary' || kind === 'description') && (language === 'pt' || language === 'en')) {
      await this.#query(
        transaction,
        `DELETE FROM product_texts
          WHERE product_id = $productId AND kind = $kind AND language = $language`,
        { productId, kind, language },
      );
    }
  }

  async #restoreConfirmed(transaction: Transaction, productId: string): Promise<void> {
    const rows = await this.#query(
      transaction,
      `SELECT field, value FROM product_field_values
        WHERE product_id = $productId AND confirmed = true
        FOR UPDATE`,
      { productId },
    ) as { field: string; value: string }[];
    await rows.reduce(async (previous, row) => {
      await previous;
      const value = FieldConsistency.workingText(row.value);
      if (!FieldConsistency.importedTextFits(row.field, value)) {
        return;
      }
      if (row.field === 'name') {
        await this.#query(
          transaction,
          'UPDATE products SET name = $value WHERE id = $productId',
          { productId, value },
        );
        return;
      }
      if (row.field === 'halfLife') {
        await this.#query(
          transaction,
          'UPDATE products SET half_life = $value WHERE id = $productId',
          { productId, value },
        );
        return;
      }
      if (row.field === 'primaryRoute') {
        await this.#query(
          transaction,
          'UPDATE products SET primary_route = $value WHERE id = $productId',
          { productId, value },
        );
        return;
      }
      const [kind, language] = row.field.split('.');
      if ((kind === 'summary' || kind === 'description') && (language === 'pt' || language === 'en')) {
        await this.#query(
          transaction,
          `INSERT INTO product_texts (product_id, kind, language, body)
           VALUES ($productId, $kind, $language, $value)
           ON CONFLICT (product_id, kind, language) DO UPDATE SET body = EXCLUDED.body`,
          {
            productId, kind, language, value,
          },
        );
      }
    }, Promise.resolve());
  }

  async #query(
    transaction: Transaction,
    sql: string,
    bind: Record<string, unknown>,
  ): Promise<unknown[]> {
    const [rows] = await this.#sequelize.query(sql, { bind, transaction });
    return Array.isArray(rows) ? rows : [];
  }

  static #scalar(value: string | null | undefined): string | null {
    if (value === undefined || value === null) {
      return null;
    }
    const text = FieldConsistency.workingText(value);
    return text === '' ? null : text;
  }
}

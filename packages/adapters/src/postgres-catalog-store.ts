import { randomUUID } from 'node:crypto';
import {
  CatalogProfile,
  type CatalogStore, type CategoryRecord, type FormulaComponent, type GroupCatalogStore,
  type Lifecycle, type ProductDraft, type ProductProfile, type ProductTransition,
  type ProductPublication, type ProductRecord, type ProductType, type ProductVisibility,
  type PublicCatalogStore, type SaveOutcome,
} from '@x-nurse/application';
import {
  BackendError,
  catalogLanguages, FieldConsistency, productTextKinds, type AuditRow,
  type ProductTexts,
} from '@x-nurse/domain';
import type { Sequelize, Transaction } from 'sequelize';
import { insertAuditEvent } from './audit-log';
import { withGroup } from './group-access';
import saveWorkingHalfLife from './postgres-product-half-life';
import TextArray from './text-array';

type ProductRow = {
  id: string;
  slug: string;
  name: string;
  type: ProductType;
  category_id: string;
  lifecycle: Lifecycle;
  evidence_grade: 'A' | 'B' | 'C' | 'D' | null;
  safety_grade: 'A' | 'B' | 'C' | 'D' | null;
  regulatory_status: string | null;
  half_life: string | null;
  vial_size: string | null;
  common_dose: string | null;
  primary_route: string | null;
  storage_temperature: string | null;
  needs_refrigeration: boolean;
  sealed_shelf_days: number | null;
  reconstituted_shelf_days: number | null;
  content_origin: string;
  imported_at: Date | null;
  updated_at: Date;
  published_at: Date | null;
  compounded: boolean;
  creator_group_id: string | null;
  visibility: ProductVisibility;
  reviewed_by: string | null;
  reviewed_at: Date | null;
  scientific_name: string | null;
  guide?: unknown;
  has_guide?: boolean;
  search_index?: Record<string, unknown> | null;
};

type ProfileRow = {
  product_id: string;
  synonyms: string[] | string;
  product_class: string | null;
  external_id: string | null;
  dose_frequency: string | null;
  cycle_min_weeks: number | null;
  cycle_max_weeks: number | null;
  pct_required: boolean;
  ancillary_required: boolean;
  weekly_decay_factor: string | number | null;
  max_efficacy_weeks: number | null;
  muscle_growth_score: number | null;
  fat_loss_score: number | null;
  strength_score: number | null;
  endurance_score: number | null;
  recovery_score: number | null;
  cognition_score: number | null;
  lean_mass_gain_male_lb: string | number | null;
  lean_mass_gain_female_lb: string | number | null;
  fat_loss_male_lb: string | number | null;
  fat_loss_female_lb: string | number | null;
  source_notes?: string | null;
};

type TextRow = { product_id: string; kind: string; language: string; body: string };

type ComponentRow = {
  product_id: string; name: string; quantity: string | number; unit: string;
};

type CategoryRow = {
  id: string; slug: string; name_en: string; name_pt: string; color: string | null;
};

// Short published guide fields for the public list (search, sort, card facts). Long prose and
// the structure file stay on the product read; the mechanism is cut to its opening. An
// operator-edited mechanism (product_texts) prevails over the imported guide (003/FR-007).
const operatorMechanismPt = `(SELECT body FROM product_texts WHERE product_texts.product_id = products.id
    AND kind = 'mechanism' AND language = 'pt' LIMIT 1)`;
const operatorMechanismEn = `(SELECT body FROM product_texts WHERE product_texts.product_id = products.id
    AND kind = 'mechanism' AND language = 'en' LIMIT 1)`;
// Each `->` on a stored guide opens the whole document again, so a row opens it once. Reading it
// sixteen times took a second for the list of the site. `OFFSET 0` stops the planner undoing it.
// A product without a guide gets the JSON value `null` from the object, so NULLIF makes it NULL.
const sheetJoin = `CROSS JOIN LATERAL (
  SELECT NULLIF(jsonb_build_object('guide', products.guide)->'guide', 'null'::jsonb) AS guide
  OFFSET 0) sheet`;
// has_guide must come from the sheet whenever the sheet is joined: reading
// jsonb_typeof(products.guide) on top of the sheet opens the toasted document a
// second time per row, and XNU-527 caught the public list there. The sheet NULLIF
// already turns both SQL NULL and the JSON value null into NULL, so the meaning is
// identical (039/NFR-001: a row opens its guide once).
const hasGuideColumn = (sheet: boolean) => (sheet
  ? 'sheet.guide IS NOT NULL AS has_guide'
  : "jsonb_typeof(products.guide) <> 'null' IS TRUE AS has_guide");
const searchIndexColumn = `CASE WHEN sheet.guide IS NULL AND NOT EXISTS
    (SELECT 1 FROM product_texts WHERE product_texts.product_id = products.id AND kind = 'mechanism')
    THEN NULL ELSE jsonb_build_object(
    'synonyms', sheet.guide->'scalars'->'synonyms',
    'casNumber', sheet.guide->'scalars'->'casNumber',
    'peptideClass', sheet.guide->'scalars'->'peptideClass',
    'molarMass', sheet.guide->'scalars'->'molarMass',
    'sequence', left(sheet.guide->'scalars'->>'aminoAcidSequence', 200),
    'mechanism', left(coalesce(
      ${operatorMechanismPt},
      ${operatorMechanismEn},
      sheet.guide->'texts'->'mechanism'->>'pt',
      sheet.guide->'texts'->'mechanism'->>'en'), 400),
    'hasChemistry', coalesce(sheet.guide->'scalars'->>'pubChemCid', '') ~ '^[0-9]+$',
    'hasTrial', coalesce(jsonb_typeof(sheet.guide->'insights'->'trials') = 'array'
      AND jsonb_array_length(sheet.guide->'insights'->'trials') > 0, false),
    'drawsStructure', position('CONECT' in coalesce(
      sheet.guide->'scalars'->>'moleculeStructure', '')) > 0,
    'hasStructure', coalesce(sheet.guide->'scalars'->>'moleculeStructure', '') <> ''
  ) END AS search_index`;

const draftJoin = 'LEFT JOIN product_half_life_drafts draft ON draft.product_id = products.id';
// The presence of the row distinguishes an explicit removal from an untouched value.
const workingHalfLife = 'CASE WHEN draft.product_id IS NULL THEN half_life ELSE draft.value END AS half_life';
const workingFacts = `SELECT name, ${workingHalfLife}, primary_route
  FROM products ${draftJoin} WHERE id = :productId`;

const productColumns = (operator: boolean) => `id, slug, name, type, category_id, lifecycle, evidence_grade, safety_grade,
  regulatory_status, ${operator ? workingHalfLife : 'half_life'}, vial_size, common_dose, primary_route, storage_temperature,
  needs_refrigeration, sealed_shelf_days, reconstituted_shelf_days, content_origin, imported_at,
  updated_at, published_at, compounded, creator_group_id, visibility, reviewed_by, reviewed_at,
  scientific_name`;

const asNumber = (value: string | number | null): number | null => (
  value === null ? null : Number(value)
);

type Role = 'app_operator' | 'app_public';

/**
 * The catalog on Postgres. Operator calls run as app_operator; public calls run as app_public,
 * whose row-level security shows only published products and their texts.
 */
export default class PostgresCatalogStore implements CatalogStore {
  readonly #sequelize: Sequelize;

  constructor(sequelize: Sequelize) {
    this.#sequelize = sequelize;
  }

  /** The read-only view the public site uses. */
  publicView(): PublicCatalogStore {
    return {
      publishedProducts: (type) => this.#as('app_public', (transaction) => this.#products(
        transaction,
        type ? 'WHERE type = :type' : '',
        { type },
        false,
        false,
        true,
      )),
      publishedProduct: async (slug) => (await this.#as('app_public', (transaction) => this.#products(
        transaction,
        'WHERE slug = :slug',
        { slug },
        true,
        false,
      )))[0] ?? null,
      categories: () => this.#as('app_public', (transaction) => this.#categories(transaction)),
    };
  }

  /**
   * The household catalog of one group (001/FR-006, decision 0019 item 17). Every call runs
   * as app_customer with the group set, so row-level security scopes the reads to the public
   * published catalog plus the group's own products and refuses a write for another group.
   */
  groupView(): GroupCatalogStore {
    return {
      householdProducts: (groupId) => withGroup(this.#sequelize, groupId, (transaction) => (
        this.#products(
          transaction,
          `WHERE (lifecycle = 'published' AND visibility = 'public')
             OR (compounded AND creator_group_id = :groupId AND lifecycle <> 'archived')`,
          { groupId },
          false,
          false,
        )
      )),
      createCompounded: (groupId, product, components) => withGroup(
        this.#sequelize,
        groupId,
        async (transaction) => {
          // The category join turns a missing seed category into an empty insert, which the
          // use case reads as category_missing; a slug collision surfaces as 23505.
          const written = await this.#query(
            transaction,
            `INSERT INTO products (id, slug, name, type, category_id, compounded,
               creator_group_id, visibility, created_at, updated_at)
             SELECT :id, :slug, :name, 'supplement', c.id, true, :groupId, 'group', :at, :at
             FROM product_categories c WHERE c.slug = 'compounded'
             RETURNING id`,
            { ...product, at: product.createdAt, groupId },
          );
          if (written.length === 0) {
            return 'category_missing';
          }
          await components.reduce(async (previous, component, position) => {
            await previous;
            await this.#query(
              transaction,
              `INSERT INTO product_formula_components (product_id, position, name, quantity, unit)
               VALUES (:id, :position, :name, :quantity, :unit)`,
              { id: product.id, position, ...component },
            );
          }, Promise.resolve());
          return 'created';
        },
      ).catch((error: unknown) => {
        if ((error as { parent?: { code?: string } }).parent?.code === '23505') {
          return 'slug_taken' as const;
        }
        throw error;
      }),
    };
  }

  categories(): Promise<CategoryRecord[]> {
    return this.#as('app_operator', (transaction) => this.#categories(transaction));
  }

  createCategory(category: CategoryRecord): Promise<'created' | 'slug_taken'> {
    return this.#as('app_operator', async (transaction) => {
      const rows = await this.#query(
        transaction,
        `INSERT INTO product_categories (id, slug, name_en, name_pt, color)
         VALUES (:id, :slug, :nameEn, :namePt, :color)
         ON CONFLICT (slug) DO NOTHING RETURNING id`,
        { ...category },
      );
      return rows.length === 1 ? 'created' : 'slug_taken';
    });
  }

  products(filter: { type?: ProductType; lifecycle?: Lifecycle }): Promise<ProductRecord[]> {
    const where = [
      filter.type ? 'type = :type' : '',
      filter.lifecycle ? 'lifecycle = :lifecycle' : '',
    ].filter(Boolean);
    return this.#as('app_operator', (transaction) => this.#products(
      transaction,
      where.length > 0 ? `WHERE ${where.join(' AND ')}` : '',
      { ...filter },
      true,
      true,
    ));
  }

  async product(id: string): Promise<ProductRecord | null> {
    if (!/^[0-9a-f-]{36}$/u.test(id)) {
      return null;
    }
    const rows = await this.#as('app_operator', (transaction) => this.#products(
      transaction,
      'WHERE id = :id',
      { id },
      true,
      true,
    ));
    return rows[0] ?? null;
  }

  saveProduct(
    id: string,
    draft: ProductDraft,
    editedAt: Date,
    create: boolean,
  ): Promise<SaveOutcome> {
    return this.#as('app_operator', async (transaction) => {
      const [category, taken] = await Promise.all([
        this.#query(transaction, 'SELECT 1 FROM product_categories WHERE id = :categoryId', {
          categoryId: /^[0-9a-f-]{36}$/u.test(draft.categoryId) ? draft.categoryId : null,
        }),
        this.#query(transaction, 'SELECT 1 FROM products WHERE slug = :slug AND id <> :id', {
          slug: draft.slug, id,
        }),
      ]);
      if (category.length === 0) {
        return 'category_missing';
      }
      if (taken.length > 0) {
        return 'slug_taken';
      }
      const current = create ? [] : await this.#query(
        transaction,
        'SELECT slug FROM products WHERE id = :id FOR UPDATE',
        { id },
      ) as { slug: string }[];
      const previousSlug = current[0]?.slug;
      const values = {
        id,
        slug: draft.slug,
        name: draft.name,
        type: draft.type,
        categoryId: draft.categoryId,
        ...draft.facts,
        editedAt,
      };
      const written = create
        ? await this.#query(
          transaction,
          `INSERT INTO products (id, slug, name, type, category_id, evidence_grade, safety_grade,
             regulatory_status, half_life, vial_size, common_dose, primary_route,
             storage_temperature, needs_refrigeration, sealed_shelf_days, reconstituted_shelf_days,
             last_operator_edit_at, created_at, updated_at)
           VALUES (:id, :slug, :name, :type, :categoryId, :evidenceGrade, :safetyGrade,
             :regulatoryStatus, :halfLife, :vialSize, :commonDose, :primaryRoute,
             :storageTemperature, :needsRefrigeration, :sealedShelfDays, :reconstitutedShelfDays,
             :editedAt, :editedAt, :editedAt)
           RETURNING id`,
          values,
        )
        : await this.#query(
          transaction,
          `UPDATE products SET slug = :slug, name = :name, type = :type, category_id = :categoryId,
             evidence_grade = :evidenceGrade, safety_grade = :safetyGrade,
             regulatory_status = :regulatoryStatus, vial_size = :vialSize,
             common_dose = :commonDose, primary_route = :primaryRoute,
             storage_temperature = :storageTemperature, needs_refrigeration = :needsRefrigeration,
             sealed_shelf_days = :sealedShelfDays,
             reconstituted_shelf_days = :reconstitutedShelfDays,
             last_operator_edit_at = :editedAt, updated_at = :editedAt
           WHERE id = :id RETURNING id`,
          values,
        );
      if (written.length === 0) {
        return 'not_found';
      }
      if (!create) {
        await this.#query(transaction, saveWorkingHalfLife, values);
      }
      if (previousSlug && previousSlug !== draft.slug) {
        await this.#renameIdentityPairs(transaction, previousSlug, draft.slug);
      }
      await this.#query(transaction, 'DELETE FROM product_texts WHERE product_id = :id', { id });
      await PostgresCatalogStore.#textRows(draft.texts).reduce(async (previous, text) => {
        await previous;
        await this.#query(
          transaction,
          `INSERT INTO product_texts (product_id, kind, language, body)
           VALUES (:id, :kind, :language, :body)`,
          { id, ...text },
        );
      }, Promise.resolve());
      await this.#writeMemberUse(transaction, id, draft);
      await this.#reconcileConfirmations(transaction, id);
      await this.#markChosen(transaction, id);
      return 'saved';
    });
  }

  async setLifecycle(id: string, change: ProductTransition, at: Date): Promise<void> {
    await this.#as('app_operator', async (transaction) => {
      if (change.lifecycle === 'published') {
        await this.#activate(transaction, id, change, at);
        return;
      }
      await this.#query(
        transaction,
        'UPDATE products SET lifecycle = :lifecycle, updated_at = :at WHERE id = :id',
        { id, lifecycle: change.lifecycle, at },
      );
    });
  }

  /** AC-006.2: even a seed without version history can have an active half-life. */
  async #activate(
    transaction: Transaction,
    id: string,
    change: Extract<ProductTransition, { lifecycle: 'published' }>,
    at: Date,
  ): Promise<void> {
    const { operator, version } = change;
    // Serialize with recordPublication and take a fresh snapshot of the history
    // after acquiring the lock. A delayed older request must not undo a newer publish.
    await this.#query(transaction, 'SELECT id FROM products WHERE id = :id FOR UPDATE', { id });
    const [delta] = await this.#query(
      transaction,
      `SELECT p.half_life AS previous,
              p.published_at IS NOT NULL OR p.lifecycle = 'published' AS has_publication,
              candidate.snapshot #>> '{facts,halfLife}' AS updated
       FROM products p
       JOIN publications candidate ON candidate.entry_id = p.id AND candidate.kind = 'product'
       WHERE p.id = :id AND candidate.version = :version
         AND NOT EXISTS (
           SELECT 1 FROM publications newer
           WHERE newer.entry_id = p.id AND newer.kind = 'product' AND newer.version > :version
         )`,
      { id, version },
    ) as { previous: string | null; updated: string | null; has_publication: boolean }[];
    if (!delta) throw new BackendError('internal', 'catalog.no_publication', 'Missing product publication');
    await this.#query(
      transaction,
      `UPDATE products SET lifecycle = 'published', updated_at = :at,
         published_at = :at, half_life = :updated WHERE id = :id`,
      { id, at, updated: delta.updated },
    );
    // A newer edit may have been saved after this version was prepared.
    await this.#query(
      transaction,
      `DELETE FROM product_half_life_drafts
       WHERE product_id = :id AND value IS NOT DISTINCT FROM :updated`,
      { id, updated: delta.updated },
    );
    if (!delta.has_publication || delta.previous === delta.updated) return;
    await insertAuditEvent(this.#sequelize, {
      id: randomUUID(),
      operatorId: operator.operatorId,
      roles: operator.roles,
      action: 'catalog:write',
      target: `product:${id}:publication:${version}`,
      before: delta.previous === null ? null : { halfLife: delta.previous },
      after: delta.updated === null ? null : { halfLife: delta.updated },
      at,
      from: operator.origin,
      result: 'allowed',
      correlationId: randomUUID(),
    }, transaction);
  }

  /** The open component links of a blend, by source id (0019 item 12). */
  async unresolvedBlendComponents(id: string): Promise<string[]> {
    const rows = await this.#as('app_operator', (transaction) => this.#query(
      transaction,
      `SELECT component_source_id FROM blend_components
       WHERE blend_id = :id AND component_id IS NULL
       ORDER BY component_source_id`,
      { id },
    ));
    return rows.map((row) => (row as { component_source_id: string }).component_source_id);
  }

  async recordPublication(
    id: string,
    snapshot: ProductDraft,
    publishedBy: string,
    at: Date,
  ): Promise<number> {
    return this.#as('app_operator', async (transaction) => {
      // One version per product, from 1 up; the publications row is immutable history
      // (003/FR-009), so this only ever inserts. The row lock serializes two publishes of
      // one product, so versions never collide, as the editorial store does.
      await this.#query(
        transaction,
        'SELECT id FROM products WHERE id = :id FOR UPDATE',
        { id },
      );
      const versions = await this.#query(
        transaction,
        `SELECT COALESCE(MAX(version), 0) + 1 AS next FROM publications
         WHERE kind = 'product' AND entry_id = :id`,
        { id },
      );
      const version = Number((versions[0] as { next: number }).next);
      await this.#query(
        transaction,
        `INSERT INTO publications
           (id, kind, entry_id, version, snapshot, published_by, published_at, visible_from)
         VALUES (:publicationId, 'product', :id, :version, :snapshot, :publishedBy, :at, :at)`,
        {
          publicationId: randomUUID(),
          id,
          version,
          snapshot: JSON.stringify(snapshot),
          publishedBy,
          at,
        },
      );
      return version;
    });
  }

  async discardPublication(id: string, version: number): Promise<void> {
    await this.#as('app_operator', (transaction) => this.#query(
      transaction,
      `DELETE FROM publications
        WHERE kind = 'product' AND entry_id = :id AND version = :version`,
      { id, version },
    ));
  }

  async publicationHistory(id: string): Promise<ProductPublication[]> {
    const rows = await this.#as('app_operator', (transaction) => this.#query(
      transaction,
      `SELECT version, snapshot, published_by, published_at FROM publications
       WHERE kind = 'product' AND entry_id = :id ORDER BY version DESC`,
      { id },
    ));
    return (rows as {
      version: number; snapshot: ProductDraft; published_by: string | null; published_at: Date;
    }[]).map((row) => ({
      version: row.version,
      snapshot: row.snapshot,
      publishedBy: row.published_by,
      publishedAt: row.published_at,
    }));
  }

  /** Compounded products still without a review record (0019 item 17). */
  groupProductsForReview(): Promise<ProductRecord[]> {
    return this.#as('app_operator', (transaction) => this.#products(
      transaction,
      'WHERE compounded AND reviewed_at IS NULL',
      {},
      false,
      true,
    ));
  }

  /** Records the review: the visibility decided, who decided, and when (0019 item 17). */
  async setReview(
    id: string,
    visibility: ProductVisibility,
    reviewedBy: string,
    at: Date,
  ): Promise<'updated' | 'not_found'> {
    const rows = await this.#as('app_operator', (transaction) => this.#query(
      transaction,
      `UPDATE products SET visibility = :visibility, reviewed_by = :reviewedBy,
         reviewed_at = :at, updated_at = :at
       WHERE id = :id RETURNING id`,
      {
        id, visibility, reviewedBy, at,
      },
    ));
    return rows.length === 1 ? 'updated' : 'not_found';
  }

  async audit(row: AuditRow): Promise<void> {
    await this.#as('app_operator', (transaction) => insertAuditEvent(
      this.#sequelize,
      { ...row, id: randomUUID(), correlationId: randomUUID() },
      transaction,
    ));
  }

  async #categories(transaction: Transaction): Promise<CategoryRecord[]> {
    const rows = await this.#query(
      transaction,
      'SELECT id, slug, name_en, name_pt, color FROM product_categories ORDER BY name_pt',
      {},
    ) as CategoryRow[];
    return rows.map((row) => ({
      id: row.id, slug: row.slug, nameEn: row.name_en, namePt: row.name_pt, color: row.color,
    }));
  }

  async #products(
    transaction: Transaction,
    where: string,
    replacements: Record<string, unknown>,
    includeGuide = false,
    operator = false,
    includeIndex = false,
  ): Promise<ProductRecord[]> {
    const sheet = includeGuide || includeIndex;
    const rows = await this.#query(
      transaction,
      `SELECT ${productColumns(operator)}, ${hasGuideColumn(sheet)}${includeGuide ? ', sheet.guide AS guide' : ''}${includeIndex ? `, ${searchIndexColumn}` : ''}
       FROM products ${operator ? draftJoin : ''} ${sheet ? sheetJoin : ''} ${where} ORDER BY name`,
      replacements,
    ) as ProductRow[];
    if (rows.length === 0) {
      return [];
    }
    const ids = rows.map((row) => row.id);
    const notes = operator ? ', source_notes' : '';
    const [texts, profiles, components] = await Promise.all([
      this.#query(
        transaction,
        'SELECT product_id, kind, language, body FROM product_texts WHERE product_id IN (:ids)',
        { ids },
      ) as Promise<TextRow[]>,
      this.#query(
        transaction,
        `SELECT product_id, synonyms, product_class, external_id, dose_frequency,
           cycle_min_weeks, cycle_max_weeks, pct_required, ancillary_required,
           weekly_decay_factor, max_efficacy_weeks, muscle_growth_score, fat_loss_score,
           strength_score, endurance_score, recovery_score, cognition_score,
           lean_mass_gain_male_lb, lean_mass_gain_female_lb, fat_loss_male_lb,
           fat_loss_female_lb${notes}
         FROM product_import_profiles WHERE product_id IN (:ids)`,
        { ids },
      ) as Promise<ProfileRow[]>,
      this.#query(
        transaction,
        `SELECT product_id, name, quantity, unit FROM product_formula_components
         WHERE product_id IN (:ids) ORDER BY position`,
        { ids },
      ) as Promise<ComponentRow[]>,
    ]);
    return rows.map((row) => PostgresCatalogStore.#record(
      row,
      texts.filter((text) => text.product_id === row.id),
      profiles.find((profile) => profile.product_id === row.id) ?? null,
      components.filter((component) => component.product_id === row.id),
      operator,
    ));
  }

  async #reconcileConfirmations(transaction: Transaction, productId: string): Promise<void> {
    const product = await this.#query(
      transaction,
      workingFacts,
      { productId },
    ) as { name: string; half_life: string | null; primary_route: string | null }[];
    const texts = await this.#query(
      transaction,
      `SELECT kind, language, body FROM product_texts
        WHERE product_id = :productId AND kind IN ('summary', 'description')`,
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
    const confirmed = await this.#query(
      transaction,
      `SELECT field, value FROM product_field_values
        WHERE product_id = :productId AND confirmed = true`,
      { productId },
    ) as { field: string; value: string }[];
    await confirmed.reduce(async (wait, row) => {
      await wait;
      if ((working[row.field] ?? '') === FieldConsistency.workingText(row.value)) {
        return;
      }
      await this.#query(
        transaction,
        `UPDATE product_field_values SET confirmed = false
          WHERE product_id = :productId AND field = :field`,
        { productId, field: row.field },
      );
    }, Promise.resolve());
  }

  async #markChosen(transaction: Transaction, productId: string): Promise<void> {
    const product = await this.#query(
      transaction,
      workingFacts,
      { productId },
    ) as { name: string; half_life: string | null; primary_route: string | null }[];
    const texts = await this.#query(
      transaction,
      `SELECT kind, language, body FROM product_texts
        WHERE product_id = :productId AND kind IN ('summary', 'description')`,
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
              WHEN :value <> '' AND value = :value THEN true
              ELSE false
            END
          WHERE product_id = :productId AND field = :field`,
        { productId, field, value },
      );
    }, Promise.resolve());
  }

  async #renameIdentityPairs(
    transaction: Transaction,
    previousSlug: string,
    nextSlug: string,
  ): Promise<void> {
    const rows = await this.#query(
      transaction,
      `SELECT id, left_slug, right_slug FROM catalog_identity_pairs
        WHERE left_slug = :previousSlug OR right_slug = :previousSlug`,
      { previousSlug },
    ) as { id: string; left_slug: string; right_slug: string }[];
    await rows.reduce(async (previous, row) => {
      await previous;
      const left = row.left_slug === previousSlug ? nextSlug : row.left_slug;
      const right = row.right_slug === previousSlug ? nextSlug : row.right_slug;
      if (left === right) {
        await this.#query(
          transaction,
          'DELETE FROM catalog_identity_pairs WHERE id = :id',
          { id: row.id },
        );
        return;
      }
      const canonicalLeft = left < right ? left : right;
      const canonicalRight = left < right ? right : left;
      const clash = await this.#query(
        transaction,
        `SELECT id FROM catalog_identity_pairs
          WHERE left_slug = :canonicalLeft AND right_slug = :canonicalRight AND id <> :id`,
        { canonicalLeft, canonicalRight, id: row.id },
      );
      if (clash.length > 0) {
        await this.#query(
          transaction,
          'DELETE FROM catalog_identity_pairs WHERE id = :id',
          { id: row.id },
        );
        return;
      }
      await this.#query(
        transaction,
        `UPDATE catalog_identity_pairs
            SET left_slug = :canonicalLeft, right_slug = :canonicalRight
          WHERE id = :id`,
        { canonicalLeft, canonicalRight, id: row.id },
      );
    }, Promise.resolve());
  }

  /** Writes cycle, frequency, reconstitution, and syringe only when the save sent them. */
  async #writeMemberUse(
    transaction: Transaction,
    id: string,
    draft: ProductDraft,
  ): Promise<void> {
    if (
      draft.doseFrequency !== undefined
      || draft.cycleMinWeeks !== undefined
      || draft.cycleMaxWeeks !== undefined
    ) {
      await this.#query(
        transaction,
        `INSERT INTO product_import_profiles
           (product_id, dose_frequency, cycle_min_weeks, cycle_max_weeks)
         VALUES (:id, :doseFrequency, :cycleMinWeeks, :cycleMaxWeeks)
         ON CONFLICT (product_id) DO UPDATE SET
           dose_frequency = CASE WHEN :writeFrequency THEN :doseFrequency
             ELSE product_import_profiles.dose_frequency END,
           cycle_min_weeks = CASE WHEN :writeMin THEN :cycleMinWeeks
             ELSE product_import_profiles.cycle_min_weeks END,
           cycle_max_weeks = CASE WHEN :writeMax THEN :cycleMaxWeeks
             ELSE product_import_profiles.cycle_max_weeks END`,
        {
          id,
          doseFrequency: draft.doseFrequency ?? null,
          cycleMinWeeks: draft.cycleMinWeeks ?? null,
          cycleMaxWeeks: draft.cycleMaxWeeks ?? null,
          writeFrequency: draft.doseFrequency !== undefined,
          writeMin: draft.cycleMinWeeks !== undefined,
          writeMax: draft.cycleMaxWeeks !== undefined,
        },
      );
    }
    if (draft.reconstitution === undefined && draft.syringe === undefined) {
      return;
    }
    const rows = await this.#query(
      transaction,
      'SELECT guide FROM products WHERE id = :id',
      { id },
    ) as { guide: unknown }[];
    const current = rows[0]?.guide;
    // Operator-created preparation needs the same structural envelope as an imported guide.
    // Empty collections/nulls name absent sections; existing facts and source fields survive.
    const guide = {
      scalars: {},
      texts: {},
      reconstitution: null,
      syringe: null,
      protocolTiers: null,
      blendComponents: null,
      gaps: [],
      ...(typeof current === 'object' && current !== null && !Array.isArray(current) ? current : {}),
    };
    if (draft.reconstitution !== undefined) {
      Object.assign(guide, { reconstitution: draft.reconstitution });
    }
    if (draft.syringe !== undefined) {
      const stored = Reflect.get(guide, 'syringe');
      const previous = typeof stored === 'object' && stored !== null && !Array.isArray(stored)
        ? stored
        : {};
      Object.assign(guide, {
        syringe: draft.syringe === null ? null : { ...previous, ...draft.syringe },
      });
    }
    await this.#query(
      transaction,
      'UPDATE products SET guide = CAST(:guide AS jsonb) WHERE id = :id',
      { id, guide: JSON.stringify(guide) },
    );
  }

  async #query(
    transaction: Transaction,
    sql: string,
    replacements: Record<string, unknown>,
  ): Promise<unknown[]> {
    const [rows] = await this.#sequelize.query(sql, { replacements, transaction });
    return rows as unknown[];
  }

  #as<T>(role: Role, work: (transaction: Transaction) => Promise<T>): Promise<T> {
    return this.#sequelize.transaction(async (transaction) => {
      await this.#sequelize.query(`SET LOCAL ROLE ${role}`, { transaction });
      return work(transaction);
    });
  }

  static #textRows(texts: ProductTexts): { kind: string; language: string; body: string }[] {
    return productTextKinds.flatMap((kind) => catalogLanguages.flatMap((language) => {
      const body = (texts[kind]?.[language] ?? '').trim();
      return body === '' ? [] : [{ kind, language, body }];
    }));
  }

  static #profile(row: ProfileRow | null, exposeNotes: boolean): ProductProfile {
    const profile = CatalogProfile.blank();
    if (!row) {
      return profile;
    }
    return {
      ...profile,
      synonyms: TextArray.read(row.synonyms),
      productClass: row.product_class,
      externalId: row.external_id,
      doseFrequency: row.dose_frequency,
      cycleMinWeeks: row.cycle_min_weeks,
      cycleMaxWeeks: row.cycle_max_weeks,
      pctRequired: row.pct_required,
      ancillaryRequired: row.ancillary_required,
      weeklyDecayFactor: asNumber(row.weekly_decay_factor),
      maxEfficacyWeeks: row.max_efficacy_weeks,
      muscleGrowthScore: row.muscle_growth_score,
      fatLossScore: row.fat_loss_score,
      strengthScore: row.strength_score,
      enduranceScore: row.endurance_score,
      recoveryScore: row.recovery_score,
      cognitionScore: row.cognition_score,
      leanMassGainPerWeekMaleLb: asNumber(row.lean_mass_gain_male_lb),
      leanMassGainPerWeekFemaleLb: asNumber(row.lean_mass_gain_female_lb),
      fatLossPerWeekMaleLb: asNumber(row.fat_loss_male_lb),
      fatLossPerWeekFemaleLb: asNumber(row.fat_loss_female_lb),
      sourceNotes: exposeNotes ? row.source_notes ?? null : null,
    };
  }

  static #record(
    row: ProductRow,
    texts: TextRow[],
    profile: ProfileRow | null,
    componentRows: ComponentRow[],
    exposeNotes: boolean,
  ): ProductRecord {
    const grouped: ProductTexts = {};
    texts.forEach((text) => {
      const kind = text.kind as keyof ProductTexts;
      grouped[kind] = { ...grouped[kind], [text.language]: text.body };
    });
    const components: FormulaComponent[] = componentRows.map((component) => ({
      name: component.name,
      quantity: Number(component.quantity),
      unit: component.unit,
    }));
    return {
      id: row.id,
      slug: row.slug,
      name: row.name,
      type: row.type,
      categoryId: row.category_id,
      lifecycle: row.lifecycle,
      facts: {
        evidenceGrade: row.evidence_grade,
        safetyGrade: row.safety_grade,
        regulatoryStatus: row.regulatory_status,
        halfLife: row.half_life,
        vialSize: row.vial_size,
        commonDose: row.common_dose,
        primaryRoute: row.primary_route,
        storageTemperature: row.storage_temperature,
        needsRefrigeration: row.needs_refrigeration,
        sealedShelfDays: row.sealed_shelf_days,
        reconstitutedShelfDays: row.reconstituted_shelf_days,
      },
      texts: grouped,
      contentOrigin: row.content_origin,
      importedAt: row.imported_at ? new Date(row.imported_at) : null,
      profile: PostgresCatalogStore.#profile(profile, exposeNotes),
      updatedAt: new Date(row.updated_at),
      publishedAt: row.published_at ? new Date(row.published_at) : null,
      compounded: row.compounded,
      visibility: row.visibility,
      creatorGroupId: row.creator_group_id,
      reviewedBy: row.reviewed_by,
      reviewedAt: row.reviewed_at ? new Date(row.reviewed_at) : null,
      scientificName: row.scientific_name,
      components,
      ...(row.has_guide === true ? { hasGuide: true } : {}),
      ...(row.guide == null ? {} : { guide: row.guide }),
      ...(row.search_index == null ? {} : { searchIndex: row.search_index }),
    };
  }
}

import { randomUUID } from 'node:crypto';
import { sanitizeAuditEvent } from '@x-nurse/domain';
import type {
  CatalogSnapshotDraft, CatalogSnapshotReport, CatalogSnapshotStore, ProductProfile,
} from '@x-nurse/application';
import type { ProductTexts } from '@x-nurse/domain';
import type { Sequelize, Transaction } from 'sequelize';

type Existing = {
  id: string;
  name: string;
  type: string;
  lifecycle: string;
  content_origin: string;
  last_operator_edit_at: Date | null;
  half_life: string | null;
  primary_route: string | null;
  category_slug: string;
  category_name_en: string;
  category_name_pt: string;
};

type Report = {
  created: string[];
  updated: string[];
  unchanged: string[];
  skipped: string[];
  rejected: { name: string; reason: string }[];
  missingComponents: string[];
};

/** A blend whose product row is written; its links reconcile after every product exists. */
type PendingBlend = {
  row: CatalogSnapshotDraft;
  id: string;
  /** True when the product fields, texts, and profile were already exactly as the snapshot. */
  untouched: boolean;
};

const textArray = (values: readonly string[]): string => `{${values.map((value) => {
  const escaped = value.replace(/\\/gu, '\\\\').replace(/"/gu, '\\"');
  return `"${escaped}"`;
}).join(',')}}`;

const sameProfile = (left: ProductProfile, right: ProductProfile): boolean => (
  JSON.stringify(left) === JSON.stringify(right)
);

/**
 * Applies a steroid and supplement snapshot as app_operator, in one transaction
 * (006/FR-022). An operator edit, an archived row, or a product whose origin is
 * operator is left as it is. A second run of the same snapshot changes nothing.
 */
export default class PostgresCatalogSnapshotStore implements CatalogSnapshotStore {
  readonly #sequelize: Sequelize;

  constructor(sequelize: Sequelize) {
    this.#sequelize = sequelize;
  }

  async apply(rows: readonly CatalogSnapshotDraft[], at: Date): Promise<CatalogSnapshotReport> {
    try {
      const report = await this.#sequelize.transaction(async (transaction) => {
        await this.#sequelize.query('SET LOCAL ROLE app_operator', { transaction });
        const applied: Report = {
          created: [], updated: [], unchanged: [], skipped: [], rejected: [], missingComponents: [],
        };
        const blends: PendingBlend[] = [];
        await rows.reduce(async (previous, row) => {
          await previous;
          const blend = await this.#one(transaction, row, at, applied);
          if (blend) {
            blends.push(blend);
          }
        }, Promise.resolve());
        // The links reconcile after every product of the snapshot exists, so a blend listed
        // before its component in the same file still resolves (decision 0019 item 12).
        await blends.reduce(async (previous, blend) => {
          await previous;
          await this.#links(transaction, blend, at, applied);
        }, Promise.resolve());
        await this.#audit(transaction, applied, at);
        return applied;
      });
      await this.#recordImportRun(at, report, 'succeeded');
      return report;
    } catch (error) {
      await this.#recordImportRun(at, {
        created: [], updated: [], unchanged: [], skipped: [], rejected: [], missingComponents: [],
      }, 'failed');
      throw error;
    }
  }

  async #one(
    transaction: Transaction,
    row: CatalogSnapshotDraft,
    at: Date,
    report: Report,
  ): Promise<PendingBlend | null> {
    const blend = row.type === 'blend';
    const existing = await this.#existing(transaction, row.slug);
    if (existing && (
      existing.last_operator_edit_at
      || existing.content_origin === 'operator'
      || existing.lifecycle === 'archived'
    )) {
      report.skipped.push(row.name);
      return null;
    }
    if (existing) {
      const profile = await this.#profile(transaction, existing.id);
      const texts = await this.#texts(transaction, existing.id);
      // A blend's lifecycle is derived from its links, so the sameness check leaves it out;
      // an open link alone never turns a second run into an update.
      if (PostgresCatalogSnapshotStore.#same(existing, row, profile, texts, !blend)) {
        report.unchanged.push(row.name);
        return blend ? { row, id: existing.id, untouched: true } : null;
      }
    }
    const categoryId = await this.#category(transaction, row);
    // A blend is born a draft; the link reconciliation publishes it once every component
    // resolves (0019 item 12). Every other product imports published as before.
    const lifecycle = blend ? 'draft' : 'published';
    if (!existing) {
      const id = await this.#insert(transaction, row, categoryId, at, lifecycle);
      await this.#writeProvenance(transaction, id, row, at);
      report.created.push(row.name);
      return blend ? { row, id, untouched: false } : null;
    }
    await this.#update(transaction, existing.id, row, categoryId, at, lifecycle);
    await this.#writeProvenance(transaction, existing.id, row, at);
    await this.#restoreConfirmed(transaction, existing.id);
    report.updated.push(row.name);
    return blend ? { row, id: existing.id, untouched: false } : null;
  }

  /**
   * Reconciles one blend's component links (0019 item 12): every link keeps the component's
   * source id, `component_id` points at the imported product when it exists, an open link
   * holds the blend a draft and is named in the report, and a link completed by this run
   * publishes the blend. A blend an operator edited is skipped upstream and keeps its links.
   */
  async #links(
    transaction: Transaction,
    blend: PendingBlend,
    at: Date,
    report: Report,
  ): Promise<void> {
    const { row, id, untouched } = blend;
    const components = row.components ?? [];
    const current = await this.#query(
      transaction,
      `SELECT component_source_id, component_id, amount FROM blend_components
       WHERE blend_id = :id`,
      { id },
    ) as { component_source_id: string; component_id: string | null; amount: string }[];
    const resolved = await components.reduce(async (listPromise, component) => {
      const list = await listPromise;
      const found = await this.#query(
        transaction,
        'SELECT product_id FROM product_import_profiles WHERE external_id = :sourceId',
        { sourceId: component.sourceId },
      ) as { product_id: string }[];
      return [...list, { ...component, componentId: found[0]?.product_id ?? null }];
    }, Promise.resolve([] as { sourceId: string; amount: string; componentId: string | null }[]));
    const sameLinks = current.length === resolved.length && current.every((link) => (
      resolved.some((component) => (
        component.sourceId === link.component_source_id
        && component.amount === link.amount
        && component.componentId === link.component_id
      ))
    ));
    if (!sameLinks) {
      await this.#query(transaction, 'DELETE FROM blend_components WHERE blend_id = :id', { id });
      await resolved.reduce(async (previous, component) => {
        await previous;
        await this.#query(
          transaction,
          `INSERT INTO blend_components (blend_id, component_source_id, component_id, amount)
           VALUES (:id, :sourceId, :componentId, :amount)`,
          {
            id,
            sourceId: component.sourceId,
            componentId: component.componentId,
            amount: component.amount,
          },
        );
      }, Promise.resolve());
    }
    const open = resolved.filter((component) => component.componentId === null);
    open.forEach((component) => {
      report.missingComponents.push(`${row.name}: ${component.sourceId}`);
    });
    const desired = open.length > 0 ? 'draft' : 'published';
    const [{ lifecycle } = { lifecycle: 'draft' }] = await this.#query(
      transaction,
      'SELECT lifecycle FROM products WHERE id = :id',
      { id },
    ) as { lifecycle: string }[];
    if (lifecycle !== desired) {
      await this.#query(
        transaction,
        `UPDATE products SET lifecycle = :desired, updated_at = :at,
           published_at = CASE WHEN :desired = 'published'
             THEN COALESCE(published_at, :at) ELSE published_at END
         WHERE id = :id`,
        { id, desired, at },
      );
    }
    // The product fields did not change but the links did: that is an update, not an unchanged.
    if (untouched && (!sameLinks || lifecycle !== desired)) {
      report.unchanged.splice(report.unchanged.indexOf(row.name), 1);
      report.updated.push(row.name);
    }
  }

  async #category(transaction: Transaction, row: CatalogSnapshotDraft): Promise<string> {
    const found = await this.#query(
      transaction,
      'SELECT id FROM product_categories WHERE slug = :slug',
      { slug: row.categorySlug },
    ) as { id: string }[];
    if (found[0]) {
      await this.#query(
        transaction,
        'UPDATE product_categories SET name_en = :nameEn, name_pt = :namePt WHERE slug = :slug',
        { slug: row.categorySlug, nameEn: row.categoryNameEn, namePt: row.categoryNamePt },
      );
      return found[0].id;
    }
    const id = randomUUID();
    await this.#query(
      transaction,
      `INSERT INTO product_categories (id, slug, name_en, name_pt)
       VALUES (:id, :slug, :nameEn, :namePt)`,
      {
        id, slug: row.categorySlug, nameEn: row.categoryNameEn, namePt: row.categoryNamePt,
      },
    );
    return id;
  }

  async #existing(transaction: Transaction, slug: string): Promise<Existing | null> {
    const rows = await this.#query(
      transaction,
      `SELECT p.id, p.name, p.type, p.lifecycle, p.content_origin, p.last_operator_edit_at,
         p.half_life, p.primary_route, c.slug AS category_slug, c.name_en AS category_name_en,
         c.name_pt AS category_name_pt
       FROM products p JOIN product_categories c ON c.id = p.category_id
       WHERE p.slug = :slug`,
      { slug },
    ) as Existing[];
    return rows[0] ?? null;
  }

  async #insert(
    transaction: Transaction,
    row: CatalogSnapshotDraft,
    categoryId: string,
    at: Date,
    lifecycle: 'draft' | 'published',
  ): Promise<string> {
    const id = randomUUID();
    await this.#query(
      transaction,
      `INSERT INTO products (id, slug, name, type, category_id, lifecycle, half_life, primary_route,
         content_origin, imported_at, published_at, created_at, updated_at)
       VALUES (:id, :slug, :name, :type, :categoryId, :lifecycle, :halfLife, :primaryRoute,
         'import', :at, :publishedAt, :at, :at)`,
      {
        id,
        slug: row.slug,
        name: row.name,
        type: row.type,
        categoryId,
        lifecycle,
        halfLife: row.halfLife ?? null,
        primaryRoute: row.primaryRoute ?? null,
        at,
        publishedAt: lifecycle === 'published' ? at : null,
      },
    );
    await this.#writeTexts(transaction, id, row);
    await this.#writeProfile(transaction, id, row.profile);
    return id;
  }

  async #update(
    transaction: Transaction,
    id: string,
    row: CatalogSnapshotDraft,
    categoryId: string,
    at: Date,
    lifecycle: 'draft' | 'published',
  ): Promise<void> {
    await this.#query(
      transaction,
      `UPDATE products SET name = :name, type = :type, category_id = :categoryId,
         half_life = :halfLife, primary_route = :primaryRoute, lifecycle = :lifecycle,
         content_origin = 'import', imported_at = :at, updated_at = :at,
         published_at = CASE WHEN :lifecycle = 'published'
           THEN COALESCE(published_at, :at) ELSE published_at END
       WHERE id = :id`,
      {
        id,
        name: row.name,
        type: row.type,
        categoryId,
        lifecycle,
        halfLife: row.halfLife ?? null,
        primaryRoute: row.primaryRoute ?? null,
        at,
      },
    );
    await this.#query(transaction, 'DELETE FROM product_texts WHERE product_id = :id', { id });
    await this.#writeTexts(transaction, id, row);
    await this.#writeProfile(transaction, id, row.profile);
  }

  async #writeTexts(
    transaction: Transaction,
    id: string,
    row: CatalogSnapshotDraft,
  ): Promise<void> {
    const entries: { kind: string; language: string; body: string }[] = [];
    (['summary', 'description'] as const).forEach((kind) => {
      (['pt', 'en'] as const).forEach((language) => {
        const body = (row.texts[kind]?.[language] ?? '').trim();
        if (body !== '') {
          entries.push({ kind, language, body });
        }
      });
    });
    await entries.reduce(async (previous, entry) => {
      await previous;
      await this.#query(
        transaction,
        `INSERT INTO product_texts (product_id, kind, language, body)
         VALUES (:id, :kind, :language, :body)`,
        { id, ...entry },
      );
    }, Promise.resolve());
  }

  async #writeProfile(
    transaction: Transaction,
    id: string,
    profile: ProductProfile,
  ): Promise<void> {
    await this.#query(
      transaction,
      `INSERT INTO product_import_profiles (
         product_id, synonyms, product_class, external_id, dose_frequency, cycle_min_weeks,
         cycle_max_weeks, pct_required, ancillary_required, weekly_decay_factor,
         max_efficacy_weeks, muscle_growth_score, fat_loss_score, strength_score,
         endurance_score, recovery_score, cognition_score, lean_mass_gain_male_lb,
         lean_mass_gain_female_lb, fat_loss_male_lb, fat_loss_female_lb, source_notes
       ) VALUES (
         :id, :synonyms, :productClass, :externalId, :doseFrequency, :cycleMinWeeks,
         :cycleMaxWeeks, :pctRequired, :ancillaryRequired, :weeklyDecayFactor,
         :maxEfficacyWeeks, :muscleGrowthScore, :fatLossScore, :strengthScore,
         :enduranceScore, :recoveryScore, :cognitionScore, :leanMassGainMale,
         :leanMassGainFemale, :fatLossMale, :fatLossFemale, :sourceNotes
       )
       ON CONFLICT (product_id) DO UPDATE SET
         synonyms = EXCLUDED.synonyms, product_class = EXCLUDED.product_class,
         external_id = EXCLUDED.external_id, dose_frequency = EXCLUDED.dose_frequency,
         cycle_min_weeks = EXCLUDED.cycle_min_weeks, cycle_max_weeks = EXCLUDED.cycle_max_weeks,
         pct_required = EXCLUDED.pct_required, ancillary_required = EXCLUDED.ancillary_required,
         weekly_decay_factor = EXCLUDED.weekly_decay_factor,
         max_efficacy_weeks = EXCLUDED.max_efficacy_weeks,
         muscle_growth_score = EXCLUDED.muscle_growth_score,
         fat_loss_score = EXCLUDED.fat_loss_score, strength_score = EXCLUDED.strength_score,
         endurance_score = EXCLUDED.endurance_score, recovery_score = EXCLUDED.recovery_score,
         cognition_score = EXCLUDED.cognition_score,
         lean_mass_gain_male_lb = EXCLUDED.lean_mass_gain_male_lb,
         lean_mass_gain_female_lb = EXCLUDED.lean_mass_gain_female_lb,
         fat_loss_male_lb = EXCLUDED.fat_loss_male_lb,
         fat_loss_female_lb = EXCLUDED.fat_loss_female_lb,
         source_notes = EXCLUDED.source_notes`,
      {
        id,
        synonyms: textArray(profile.synonyms),
        productClass: profile.productClass,
        externalId: profile.externalId,
        doseFrequency: profile.doseFrequency,
        cycleMinWeeks: profile.cycleMinWeeks,
        cycleMaxWeeks: profile.cycleMaxWeeks,
        pctRequired: profile.pctRequired,
        ancillaryRequired: profile.ancillaryRequired,
        weeklyDecayFactor: profile.weeklyDecayFactor,
        maxEfficacyWeeks: profile.maxEfficacyWeeks,
        muscleGrowthScore: profile.muscleGrowthScore,
        fatLossScore: profile.fatLossScore,
        strengthScore: profile.strengthScore,
        enduranceScore: profile.enduranceScore,
        recoveryScore: profile.recoveryScore,
        cognitionScore: profile.cognitionScore,
        leanMassGainMale: profile.leanMassGainPerWeekMaleLb,
        leanMassGainFemale: profile.leanMassGainPerWeekFemaleLb,
        fatLossMale: profile.fatLossPerWeekMaleLb,
        fatLossFemale: profile.fatLossPerWeekFemaleLb,
        sourceNotes: profile.sourceNotes,
      },
    );
  }

  async #profile(transaction: Transaction, id: string): Promise<ProductProfile> {
    const rows = await this.#query(
      transaction,
      `SELECT synonyms, product_class, external_id, dose_frequency, cycle_min_weeks,
         cycle_max_weeks, pct_required, ancillary_required, weekly_decay_factor,
         max_efficacy_weeks, muscle_growth_score, fat_loss_score, strength_score,
         endurance_score, recovery_score, cognition_score, lean_mass_gain_male_lb,
         lean_mass_gain_female_lb, fat_loss_male_lb, fat_loss_female_lb, source_notes
       FROM product_import_profiles WHERE product_id = :id`,
      { id },
    ) as Record<string, unknown>[];
    const row = rows[0];
    if (!row) {
      return {
        synonyms: [],
        productClass: null,
        externalId: null,
        doseFrequency: null,
        cycleMinWeeks: null,
        cycleMaxWeeks: null,
        pctRequired: false,
        ancillaryRequired: false,
        weeklyDecayFactor: null,
        maxEfficacyWeeks: null,
        muscleGrowthScore: null,
        fatLossScore: null,
        strengthScore: null,
        enduranceScore: null,
        recoveryScore: null,
        cognitionScore: null,
        leanMassGainPerWeekMaleLb: null,
        leanMassGainPerWeekFemaleLb: null,
        fatLossPerWeekMaleLb: null,
        fatLossPerWeekFemaleLb: null,
        sourceNotes: null,
      };
    }
    const number = (value: unknown): number | null => (
      value === null || value === undefined ? null : Number(value)
    );
    const { synonyms } = row;
    const list = Array.isArray(synonyms)
      ? synonyms.map(String)
      : String(synonyms ?? '')
        .replace(/^\{|\}$/gu, '')
        .split(',')
        .filter((item) => item !== '')
        .map((item) => item.replace(/^"|"$/gu, ''));
    return {
      synonyms: list,
      productClass: (row.product_class as string | null) ?? null,
      externalId: (row.external_id as string | null) ?? null,
      doseFrequency: (row.dose_frequency as string | null) ?? null,
      cycleMinWeeks: number(row.cycle_min_weeks),
      cycleMaxWeeks: number(row.cycle_max_weeks),
      pctRequired: Boolean(row.pct_required),
      ancillaryRequired: Boolean(row.ancillary_required),
      weeklyDecayFactor: number(row.weekly_decay_factor),
      maxEfficacyWeeks: number(row.max_efficacy_weeks),
      muscleGrowthScore: number(row.muscle_growth_score),
      fatLossScore: number(row.fat_loss_score),
      strengthScore: number(row.strength_score),
      enduranceScore: number(row.endurance_score),
      recoveryScore: number(row.recovery_score),
      cognitionScore: number(row.cognition_score),
      leanMassGainPerWeekMaleLb: number(row.lean_mass_gain_male_lb),
      leanMassGainPerWeekFemaleLb: number(row.lean_mass_gain_female_lb),
      fatLossPerWeekMaleLb: number(row.fat_loss_male_lb),
      fatLossPerWeekFemaleLb: number(row.fat_loss_female_lb),
      sourceNotes: (row.source_notes as string | null) ?? null,
    };
  }

  async #texts(transaction: Transaction, id: string): Promise<ProductTexts> {
    const rows = await this.#query(
      transaction,
      'SELECT kind, language, body FROM product_texts WHERE product_id = :id',
      { id },
    ) as { kind: string; language: string; body: string }[];
    const texts: ProductTexts = {};
    rows.forEach((row) => {
      const kind = row.kind as keyof ProductTexts;
      texts[kind] = { ...texts[kind], [row.language]: row.body };
    });
    return texts;
  }

  async #audit(transaction: Transaction, report: Report, at: Date): Promise<void> {
    const event = sanitizeAuditEvent({
      id: randomUUID(),
      operatorId: 'seed',
      roles: ['catalog editor'],
      action: 'catalog:import',
      target: 'compounds',
      before: null,
      after: {
        created: String(report.created.length),
        updated: String(report.updated.length),
        unchanged: String(report.unchanged.length),
        skipped: String(report.skipped.length),
        rejected: String(report.rejected.length),
        missingComponents: String(report.missingComponents.length),
      },
      at,
      from: 'seed',
      result: 'allowed',
      correlationId: randomUUID(),
    });
    await this.#query(
      transaction,
      `INSERT INTO audit_events (id, operator_id, roles, action, target, before_values,
         after_values, occurred_at, origin, result, correlation_id)
       VALUES (:id, :operatorId, :roles, :action, :target, NULL, :after, :at, :from, :result,
         :correlationId)`,
      { ...event, roles: JSON.stringify(event.roles), after: JSON.stringify(event.after) },
    );
  }

  async #writeProvenance(
    transaction: Transaction,
    productId: string,
    row: CatalogSnapshotDraft,
    at: Date,
  ): Promise<void> {
    const values: { field: string; value: string }[] = [
      { field: 'name', value: row.name },
      { field: 'halfLife', value: row.halfLife ?? '' },
      { field: 'primaryRoute', value: row.primaryRoute ?? '' },
      { field: 'summary.pt', value: row.texts.summary?.pt ?? '' },
      { field: 'summary.en', value: row.texts.summary?.en ?? '' },
    ];
    await values.reduce(async (previous, entry) => {
      await previous;
      if (entry.value.trim() === '') {
        return;
      }
      await this.#query(
        transaction,
        `INSERT INTO product_field_values
           (id, product_id, field, value, class, source_key, imported_at, chosen, confirmed)
         VALUES (:id, :productId, :field, :value, 'import', :sourceKey, :at, true, false)
         ON CONFLICT (product_id, field, source_key) DO UPDATE SET
           value = CASE WHEN product_field_values.confirmed
             THEN product_field_values.value ELSE EXCLUDED.value END,
           imported_at = EXCLUDED.imported_at`,
        {
          id: randomUUID(),
          productId,
          field: entry.field,
          value: entry.value,
          sourceKey: row.sourceKey ?? 'imported-snapshot',
          at,
        },
      );
    }, Promise.resolve());
  }

  async #restoreConfirmed(transaction: Transaction, productId: string): Promise<void> {
    const rows = await this.#query(
      transaction,
      `SELECT field, value FROM product_field_values
        WHERE product_id = :productId AND confirmed = true`,
      { productId },
    ) as { field: string; value: string }[];
    await rows.reduce(async (previous, row) => {
      await previous;
      if (row.field === 'name') {
        await this.#query(
          transaction,
          'UPDATE products SET name = :value WHERE id = :productId',
          { productId, value: row.value },
        );
        return;
      }
      if (row.field === 'halfLife') {
        await this.#query(
          transaction,
          'UPDATE products SET half_life = :value WHERE id = :productId',
          { productId, value: row.value },
        );
        return;
      }
      if (row.field === 'primaryRoute') {
        await this.#query(
          transaction,
          'UPDATE products SET primary_route = :value WHERE id = :productId',
          { productId, value: row.value },
        );
        return;
      }
      const [kind, language] = row.field.split('.');
      if ((kind === 'summary' || kind === 'description') && (language === 'pt' || language === 'en')) {
        await this.#query(
          transaction,
          `INSERT INTO product_texts (product_id, kind, language, body)
           VALUES (:productId, :kind, :language, :value)
           ON CONFLICT (product_id, kind, language) DO UPDATE SET body = EXCLUDED.body`,
          {
            productId, kind, language, value: row.value,
          },
        );
      }
    }, Promise.resolve());
  }

  async #recordImportRun(
    at: Date,
    report: Report,
    status: 'succeeded' | 'failed',
  ): Promise<void> {
    await this.#sequelize.transaction(async (transaction) => {
      await this.#sequelize.query('SET LOCAL ROLE app_operator', { transaction });
      await this.#query(
        transaction,
        `INSERT INTO catalog_import_runs
           (id, started_at, finished_at, status, created_count, updated_count,
            skipped_count, failed_count)
         VALUES (:id, :at, :at, :status, :createdCount, :updatedCount,
           :skippedCount, :failedCount)`,
        {
          id: randomUUID(),
          at,
          status,
          createdCount: report.created.length,
          updatedCount: report.updated.length,
          skippedCount: report.skipped.length,
          failedCount: report.rejected.length,
        },
      );
    });
  }

  async #query(
    transaction: Transaction,
    sql: string,
    values: Record<string, unknown>,
  ): Promise<unknown[]> {
    // Bind parameters, not inlined replacements. Half-lives and notes contain
    // semicolons, and an inlined semicolon is treated as the end of the statement.
    const bound = sql.replace(
      /:([A-Za-z_][A-Za-z0-9_]*)/g,
      (_match, name: string) => `$${name}`,
    );
    const [rows] = await this.#sequelize.query(bound, { bind: values, transaction });
    return rows as unknown[];
  }

  static #same(
    existing: Existing,
    row: CatalogSnapshotDraft,
    profile: ProductProfile,
    texts: ProductTexts,
    requirePublished: boolean,
  ): boolean {
    const text = (kind: 'summary' | 'description', language: 'pt' | 'en'): string => (
      texts[kind]?.[language] ?? ''
    );
    const next = (kind: 'summary' | 'description', language: 'pt' | 'en'): string => (
      row.texts[kind]?.[language] ?? ''
    );
    return existing.name === row.name
      && existing.type === row.type
      && existing.half_life === (row.halfLife ?? null)
      && existing.primary_route === (row.primaryRoute ?? null)
      && existing.category_slug === row.categorySlug
      && existing.category_name_en === row.categoryNameEn
      && existing.category_name_pt === row.categoryNamePt
      && (!requirePublished || existing.lifecycle === 'published')
      && text('summary', 'pt') === next('summary', 'pt')
      && text('summary', 'en') === next('summary', 'en')
      && text('description', 'pt') === next('description', 'pt')
      && text('description', 'en') === next('description', 'en')
      && sameProfile(profile, row.profile);
  }
}

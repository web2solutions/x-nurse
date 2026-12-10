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

  apply(rows: readonly CatalogSnapshotDraft[], at: Date): Promise<CatalogSnapshotReport> {
    return this.#sequelize.transaction(async (transaction) => {
      await this.#sequelize.query('SET LOCAL ROLE app_operator', { transaction });
      const report: Report = {
        created: [], updated: [], unchanged: [], skipped: [], rejected: [],
      };
      await rows.reduce(async (previous, row) => {
        await previous;
        await this.#one(transaction, row, at, report);
      }, Promise.resolve());
      await this.#audit(transaction, report, at);
      return report;
    });
  }

  async #one(
    transaction: Transaction,
    row: CatalogSnapshotDraft,
    at: Date,
    report: Report,
  ): Promise<void> {
    const existing = await this.#existing(transaction, row.slug);
    if (existing && (
      existing.last_operator_edit_at
      || existing.content_origin === 'operator'
      || existing.lifecycle === 'archived'
    )) {
      report.skipped.push(row.name);
      return;
    }
    if (existing) {
      const profile = await this.#profile(transaction, existing.id);
      const texts = await this.#texts(transaction, existing.id);
      if (PostgresCatalogSnapshotStore.#same(existing, row, profile, texts)) {
        report.unchanged.push(row.name);
        return;
      }
    }
    const categoryId = await this.#category(transaction, row);
    if (!existing) {
      await this.#insert(transaction, row, categoryId, at);
      report.created.push(row.name);
      return;
    }
    await this.#update(transaction, existing.id, row, categoryId, at);
    report.updated.push(row.name);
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
  ): Promise<void> {
    const id = randomUUID();
    await this.#query(
      transaction,
      `INSERT INTO products (id, slug, name, type, category_id, lifecycle, half_life, primary_route,
         content_origin, imported_at, published_at, created_at, updated_at)
       VALUES (:id, :slug, :name, :type, :categoryId, 'published', :halfLife, :primaryRoute,
         'import', :at, :at, :at, :at)`,
      {
        id,
        slug: row.slug,
        name: row.name,
        type: row.type,
        categoryId,
        halfLife: row.halfLife,
        primaryRoute: row.primaryRoute,
        at,
      },
    );
    await this.#writeTexts(transaction, id, row);
    await this.#writeProfile(transaction, id, row.profile);
  }

  async #update(
    transaction: Transaction,
    id: string,
    row: CatalogSnapshotDraft,
    categoryId: string,
    at: Date,
  ): Promise<void> {
    await this.#query(
      transaction,
      `UPDATE products SET name = :name, type = :type, category_id = :categoryId,
         half_life = :halfLife, primary_route = :primaryRoute, lifecycle = 'published',
         content_origin = 'import', imported_at = :at, updated_at = :at,
         published_at = COALESCE(published_at, :at)
       WHERE id = :id`,
      {
        id,
        name: row.name,
        type: row.type,
        categoryId,
        halfLife: row.halfLife,
        primaryRoute: row.primaryRoute,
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
  ): boolean {
    const text = (kind: 'summary' | 'description', language: 'pt' | 'en'): string => (
      texts[kind]?.[language] ?? ''
    );
    const next = (kind: 'summary' | 'description', language: 'pt' | 'en'): string => (
      row.texts[kind]?.[language] ?? ''
    );
    return existing.name === row.name
      && existing.type === row.type
      && existing.half_life === row.halfLife
      && existing.primary_route === row.primaryRoute
      && existing.category_slug === row.categorySlug
      && existing.category_name_en === row.categoryNameEn
      && existing.category_name_pt === row.categoryNamePt
      && existing.lifecycle === 'published'
      && text('summary', 'pt') === next('summary', 'pt')
      && text('summary', 'en') === next('summary', 'en')
      && text('description', 'pt') === next('description', 'pt')
      && text('description', 'en') === next('description', 'en')
      && sameProfile(profile, row.profile);
  }
}

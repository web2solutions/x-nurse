import { randomUUID } from 'node:crypto';
import {
  FieldConsistency, sanitizeAuditEvent, type PeptideGuideDocument, type ProductTexts,
} from '@x-nurse/domain';
import type {
  CatalogContribution, CatalogIdentityPairDraft, CatalogSnapshotDraft, CatalogSnapshotReport,
  CatalogSnapshotStore, ProductProfile,
} from '@x-nurse/application';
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
    if (!PostgresCatalogSnapshotStore.#keysOk(row)) {
      report.rejected.push({ name: row.name, reason: 'the source key is not opaque' });
      return null;
    }
    if ((row.sourceKey ?? 'imported-snapshot') === 'imported-guide') {
      report.rejected.push({ name: row.name, reason: 'the source key is reserved' });
      return null;
    }
    if (!PostgresCatalogSnapshotStore.#citationsOk(row)) {
      report.rejected.push({ name: row.name, reason: 'a contribution is incomplete' });
      return null;
    }
    if (!PostgresCatalogSnapshotStore.#keysUnique(row)) {
      report.rejected.push({ name: row.name, reason: 'a source key is repeated' });
      return null;
    }
    await this.#query(
      transaction,
      'SELECT pg_advisory_xact_lock(hashtext(:slug))',
      { slug: row.slug },
    );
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
      if (
        PostgresCatalogSnapshotStore.#same(existing, row, profile, texts, !blend)
        || await this.#sameContribution(transaction, existing, row, profile, !blend)
      ) {
        await this.#writeProvenance(transaction, existing.id, row, at);
        await this.#restoreConfirmed(transaction, existing.id);
        await this.#holdOpenConflicts(transaction, existing, texts);
        await this.#adoptAgreement(transaction, existing.id);
        await this.#syncGuideWorkingTexts(transaction, existing.id);
        await this.#markChosen(transaction, existing.id);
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
      await this.#holdOpenConflicts(transaction, {
        id,
        name: FieldConsistency.workingText(row.name),
        half_life: null,
        primary_route: null,
      }, {});
      await this.#adoptAgreement(transaction, id);
      await this.#syncGuideWorkingTexts(transaction, id);
      await this.#markChosen(transaction, id);
      report.created.push(row.name);
      return blend ? { row, id, untouched: false } : null;
    }
    const previousTexts = await this.#texts(transaction, existing.id);
    await this.#update(transaction, existing.id, row, categoryId, at, lifecycle, previousTexts);
    await this.#writeProvenance(transaction, existing.id, row, at);
    await this.#restoreConfirmed(transaction, existing.id);
    await this.#holdOpenConflicts(transaction, existing, previousTexts);
    await this.#adoptAgreement(transaction, existing.id);
    await this.#syncGuideWorkingTexts(transaction, existing.id);
    await this.#markChosen(transaction, existing.id);
    report.updated.push(row.name);
    return blend ? { row, id: existing.id, untouched: false } : null;
  }

  /** Records uncertain identity pairs the import left unmerged (003/FR-031, decision 0007). */
  async recordIdentityPairs(
    pairs: readonly CatalogIdentityPairDraft[],
    at: Date,
  ): Promise<void> {
    await this.#sequelize.transaction(async (transaction) => {
      await this.#sequelize.query('SET LOCAL ROLE app_operator', { transaction });
      await pairs.reduce(async (previous, pair) => {
        await previous;
        const left = pair.leftSlug < pair.rightSlug ? pair.leftSlug : pair.rightSlug;
        const right = pair.leftSlug < pair.rightSlug ? pair.rightSlug : pair.leftSlug;
        await this.#query(
          transaction,
          `INSERT INTO catalog_identity_pairs
             (id, left_slug, right_slug, reason, status, recorded_at)
           VALUES (:id, :left, :right, :reason, 'open', :at)
           ON CONFLICT (left_slug, right_slug) DO UPDATE SET
             reason = EXCLUDED.reason,
             status = 'open',
             recorded_at = EXCLUDED.recorded_at`,
          {
            id: randomUUID(), left, right, reason: pair.reason, at,
          },
        );
      }, Promise.resolve());
    });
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
       WHERE p.slug = :slug
       FOR UPDATE OF p`,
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
        name: FieldConsistency.workingText(row.name),
        type: row.type,
        categoryId,
        lifecycle,
        halfLife: PostgresCatalogSnapshotStore.#scalar(row.halfLife),
        primaryRoute: PostgresCatalogSnapshotStore.#scalar(row.primaryRoute),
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
    previousTexts: ProductTexts,
  ): Promise<void> {
    await this.#query(
      transaction,
      `UPDATE products SET name = :name, type = :type, category_id = :categoryId,
         half_life = COALESCE(:halfLife, half_life),
         primary_route = COALESCE(:primaryRoute, primary_route), lifecycle = :lifecycle,
         content_origin = 'import', imported_at = :at, updated_at = :at,
         published_at = CASE WHEN :lifecycle = 'published'
           THEN COALESCE(published_at, :at) ELSE published_at END
       WHERE id = :id`,
      {
        id,
        name: FieldConsistency.workingText(row.name),
        type: row.type,
        categoryId,
        lifecycle,
        halfLife: PostgresCatalogSnapshotStore.#scalar(row.halfLife),
        primaryRoute: PostgresCatalogSnapshotStore.#scalar(row.primaryRoute),
        at,
      },
    );
    await this.#query(
      transaction,
      `DELETE FROM product_texts
        WHERE product_id = :id AND kind IN ('summary', 'description')`,
      { id },
    );
    await this.#writeTexts(transaction, id, row);
    await this.#restoreUnfitTexts(transaction, id, row, previousTexts);
    await this.#writeProfile(transaction, id, row.profile);
  }

  async #restoreUnfitTexts(
    transaction: Transaction,
    id: string,
    row: CatalogSnapshotDraft,
    previousTexts: ProductTexts,
  ): Promise<void> {
    const entries: { kind: string; language: string; body: string }[] = [];
    (['summary', 'description'] as const).forEach((kind) => {
      (['pt', 'en'] as const).forEach((language) => {
        const incoming = FieldConsistency.workingText(row.texts[kind]?.[language] ?? '');
        const previous = previousTexts[kind]?.[language] ?? '';
        if (
          previous !== ''
          && (
            incoming === ''
            || !FieldConsistency.importedTextFits(`${kind}.${language}`, incoming)
          )
        ) {
          entries.push({ kind, language, body: previous });
        }
      });
    });
    await entries.reduce(async (wait, entry) => {
      await wait;
      await this.#query(
        transaction,
        `INSERT INTO product_texts (product_id, kind, language, body)
         VALUES (:id, :kind, :language, :body)`,
        { id, ...entry },
      );
    }, Promise.resolve());
  }

  async #writeTexts(
    transaction: Transaction,
    id: string,
    row: CatalogSnapshotDraft,
  ): Promise<void> {
    const entries: { kind: string; language: string; body: string }[] = [];
    (['summary', 'description'] as const).forEach((kind) => {
      (['pt', 'en'] as const).forEach((language) => {
        const body = FieldConsistency.workingText(row.texts[kind]?.[language] ?? '');
        if (body !== '' && FieldConsistency.importedTextFits(`${kind}.${language}`, body)) {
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
    const values: CatalogContribution[] = [
      {
        field: 'name', value: row.name, class: 'import', sourceKey: row.sourceKey ?? 'imported-snapshot',
      },
      {
        field: 'halfLife',
        value: row.halfLife ?? '',
        class: 'import',
        sourceKey: row.sourceKey ?? 'imported-snapshot',
      },
      {
        field: 'primaryRoute',
        value: row.primaryRoute ?? '',
        class: 'import',
        sourceKey: row.sourceKey ?? 'imported-snapshot',
      },
      {
        field: 'summary.pt',
        value: row.texts.summary?.pt ?? '',
        class: 'import',
        sourceKey: row.sourceKey ?? 'imported-snapshot',
      },
      {
        field: 'summary.en',
        value: row.texts.summary?.en ?? '',
        class: 'import',
        sourceKey: row.sourceKey ?? 'imported-snapshot',
      },
      {
        field: 'description.pt',
        value: row.texts.description?.pt ?? '',
        class: 'import',
        sourceKey: row.sourceKey ?? 'imported-snapshot',
      },
      {
        field: 'description.en',
        value: row.texts.description?.en ?? '',
        class: 'import',
        sourceKey: row.sourceKey ?? 'imported-snapshot',
      },
      ...(row.contributions ?? []),
    ];
    await values.reduce(async (previous, entry) => {
      await previous;
      const value = FieldConsistency.workingText(entry.value);
      const sourceKey = entry.sourceKey ?? row.sourceKey ?? 'imported-snapshot';
      if (value === '' && sourceKey === (row.sourceKey ?? 'imported-snapshot')) {
        await this.#query(
          transaction,
          `DELETE FROM product_field_values
            WHERE product_id = :productId AND field = :field
              AND source_key = :sourceKey AND confirmed = false`,
          { productId, field: entry.field, sourceKey },
        );
        return;
      }
      if (
        !FieldConsistency.importedTextFits(entry.field, value)
        || !FieldConsistency.importedField(entry.field)
        || !FieldConsistency.sourceClass(entry.class)
        || !FieldConsistency.citationsComplete(entry)
        || !FieldConsistency.citationsAllowed(entry)
      ) {
        return;
      }
      await this.#query(
        transaction,
        `INSERT INTO product_field_values
           (id, product_id, field, value, class, source_key, imported_at, chosen, confirmed,
            fact_kind, citation_cid, citation_title, citation_journal, citation_year,
            citation_public_id, revision)
         VALUES (:id, :productId, :field, :value, :class, :sourceKey, :at, false, false,
           :factKind, :citationCid, :citationTitle, :citationJournal, :citationYear,
           :citationPublicId, 1)
         ON CONFLICT (product_id, field, source_key) DO UPDATE SET
           value = CASE WHEN product_field_values.confirmed
             THEN product_field_values.value ELSE EXCLUDED.value END,
           class = CASE WHEN product_field_values.confirmed
             THEN product_field_values.class ELSE EXCLUDED.class END,
           imported_at = EXCLUDED.imported_at,
           fact_kind = CASE WHEN product_field_values.confirmed
             THEN product_field_values.fact_kind ELSE EXCLUDED.fact_kind END,
           citation_cid = CASE WHEN product_field_values.confirmed
             THEN product_field_values.citation_cid ELSE EXCLUDED.citation_cid END,
           citation_title = CASE WHEN product_field_values.confirmed
             THEN product_field_values.citation_title ELSE EXCLUDED.citation_title END,
           citation_journal = CASE WHEN product_field_values.confirmed
             THEN product_field_values.citation_journal ELSE EXCLUDED.citation_journal END,
           citation_year = CASE WHEN product_field_values.confirmed
             THEN product_field_values.citation_year ELSE EXCLUDED.citation_year END,
           citation_public_id = CASE WHEN product_field_values.confirmed
             THEN product_field_values.citation_public_id ELSE EXCLUDED.citation_public_id END,
           revision = CASE
             WHEN product_field_values.confirmed THEN product_field_values.revision
             WHEN product_field_values.value IS DISTINCT FROM EXCLUDED.value
               OR product_field_values.class IS DISTINCT FROM EXCLUDED.class
               OR product_field_values.citation_cid IS DISTINCT FROM EXCLUDED.citation_cid
               OR product_field_values.citation_title IS DISTINCT FROM EXCLUDED.citation_title
               OR product_field_values.citation_journal IS DISTINCT FROM EXCLUDED.citation_journal
               OR product_field_values.citation_year IS DISTINCT FROM EXCLUDED.citation_year
               OR product_field_values.citation_public_id
                 IS DISTINCT FROM EXCLUDED.citation_public_id
             THEN product_field_values.revision + 1
             ELSE product_field_values.revision
           END`,
        {
          id: randomUUID(),
          productId,
          field: entry.field,
          value,
          class: entry.class,
          sourceKey: entry.sourceKey ?? row.sourceKey ?? 'imported-snapshot',
          at,
          factKind: FieldConsistency.factKind(entry.field, value),
          citationCid: entry.citationCid ?? null,
          citationTitle: entry.citationTitle ?? null,
          citationJournal: entry.citationJournal ?? null,
          citationYear: entry.citationYear ?? null,
          citationPublicId: entry.citationPublicId ?? null,
        },
      );
    }, Promise.resolve());
  }

  /** A later import does not replace a working value while the field is still in conflict. */
  async #holdOpenConflicts(
    transaction: Transaction,
    existing: { id: string; name: string; half_life: string | null; primary_route: string | null },
    texts: ProductTexts,
  ): Promise<void> {
    const rows = await this.#query(
      transaction,
      `SELECT field, value, confirmed, fact_kind FROM product_field_values
        WHERE product_id = :productId`,
      { productId: existing.id },
    ) as { field: string; value: string; confirmed: boolean; fact_kind: string }[];
    const previous: Record<string, string | null> = {
      name: existing.name,
      halfLife: existing.half_life,
      primaryRoute: existing.primary_route,
      'summary.pt': texts.summary?.pt ?? null,
      'summary.en': texts.summary?.en ?? null,
      'description.pt': texts.description?.pt ?? null,
      'description.en': texts.description?.en ?? null,
    };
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
        await this.#writeWorking(transaction, existing.id, field, held);
        return;
      }
      if (outcome === 'conflict' && FieldConsistency.optionalField(field)) {
        await this.#clearWorking(transaction, existing.id, field);
      }
    }, Promise.resolve());
  }

  async #adoptAgreement(transaction: Transaction, productId: string): Promise<void> {
    const rows = await this.#query(
      transaction,
      `SELECT field, value, confirmed, fact_kind FROM product_field_values
        WHERE product_id = :productId`,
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
        'SELECT half_life FROM products WHERE id = :productId',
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
      'SELECT CAST(guide AS text) AS guide FROM products WHERE id = :productId',
      { productId },
    ) as { guide: PeptideGuideDocument | string | null }[];
    const document = PostgresCatalogSnapshotStore.#guideDocument(stored[0]?.guide ?? null);
    if (document === null) {
      return;
    }
    const texts = await this.#texts(transaction, productId);
    const next = {
      ...document,
      texts: {
        ...document.texts,
        summary: {
          pt: texts.summary?.pt ?? null,
          en: texts.summary?.en ?? null,
        },
        description: {
          pt: texts.description?.pt ?? null,
          en: texts.description?.en ?? null,
        },
      },
    };
    await this.#query(
      transaction,
      'UPDATE products SET guide = CAST(:guide AS jsonb) WHERE id = :productId',
      { productId, guide: JSON.stringify(next) },
    );
  }

  async #markChosen(transaction: Transaction, productId: string): Promise<void> {
    const product = await this.#query(
      transaction,
      'SELECT name, half_life, primary_route FROM products WHERE id = :productId',
      { productId },
    ) as { name: string; half_life: string | null; primary_route: string | null }[];
    const texts = await this.#texts(transaction, productId);
    const working: Record<string, string | null> = {
      name: product[0]?.name ?? null,
      halfLife: product[0]?.half_life ?? null,
      primaryRoute: product[0]?.primary_route ?? null,
      'summary.pt': texts.summary?.pt ?? null,
      'summary.en': texts.summary?.en ?? null,
    };
    const nextWorking: Record<string, string | null> = {
      ...working,
      'description.pt': texts.description?.pt ?? null,
      'description.en': texts.description?.en ?? null,
    };
    await FieldConsistency.expectedFields.reduce(async (wait, field) => {
      await wait;
      const value = nextWorking[field] ?? '';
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

  async #clearWorking(
    transaction: Transaction,
    productId: string,
    field: string,
  ): Promise<void> {
    if (field === 'halfLife') {
      await this.#query(
        transaction,
        'UPDATE products SET half_life = NULL WHERE id = :productId',
        { productId },
      );
      return;
    }
    if (field === 'primaryRoute') {
      await this.#query(
        transaction,
        'UPDATE products SET primary_route = NULL WHERE id = :productId',
        { productId },
      );
      return;
    }
    const [kind, language] = field.split('.');
    if ((kind === 'summary' || kind === 'description') && (language === 'pt' || language === 'en')) {
      await this.#query(
        transaction,
        `DELETE FROM product_texts
          WHERE product_id = :productId AND kind = :kind AND language = :language`,
        { productId, kind, language },
      );
    }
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
        'UPDATE products SET name = :value WHERE id = :productId',
        { productId, value },
      );
      return;
    }
    if (field === 'halfLife') {
      await this.#query(
        transaction,
        'UPDATE products SET half_life = :value WHERE id = :productId',
        { productId, value },
      );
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

  async #restoreConfirmed(transaction: Transaction, productId: string): Promise<void> {
    const rows = await this.#query(
      transaction,
      `SELECT field, value FROM product_field_values
        WHERE product_id = :productId AND confirmed = true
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
          'UPDATE products SET name = :value WHERE id = :productId',
          { productId, value },
        );
        return;
      }
      if (row.field === 'halfLife') {
        await this.#query(
          transaction,
          'UPDATE products SET half_life = :value WHERE id = :productId',
          { productId, value },
        );
        return;
      }
      if (row.field === 'primaryRoute') {
        await this.#query(
          transaction,
          'UPDATE products SET primary_route = :value WHERE id = :productId',
          { productId, value },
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
            productId, kind, language, value,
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

  static #keysOk(row: CatalogSnapshotDraft): boolean {
    const keys = [
      row.sourceKey ?? 'imported-snapshot',
      ...(row.contributions ?? []).map((entry) => entry.sourceKey),
    ];
    return keys.every((key) => FieldConsistency.opaqueSourceKey(key));
  }

  static #citationsOk(row: CatalogSnapshotDraft): boolean {
    return (row.contributions ?? []).every((entry) => (
      FieldConsistency.importedField(entry.field)
      && FieldConsistency.sourceClass(entry.class)
      && FieldConsistency.citationsComplete(entry)
      && FieldConsistency.citationsAllowed(entry)
    ));
  }

  static #keysUnique(row: CatalogSnapshotDraft): boolean {
    const base = row.sourceKey ?? 'imported-snapshot';
    const seen = new Set<string>();
    return (row.contributions ?? []).every((entry) => {
      if (
        entry.sourceKey === base
        || entry.sourceKey === 'imported-snapshot'
        || entry.sourceKey === 'imported-guide'
      ) {
        return false;
      }
      const key = `${entry.field}\0${entry.sourceKey}`;
      if (seen.has(key)) {
        return false;
      }
      seen.add(key);
      return true;
    });
  }

  async #sameContribution(
    transaction: Transaction,
    existing: Existing,
    row: CatalogSnapshotDraft,
    profile: ProductProfile,
    requirePublished: boolean,
  ): Promise<boolean> {
    if (
      existing.type !== row.type
      || existing.category_slug !== row.categorySlug
      || existing.category_name_en !== row.categoryNameEn
      || existing.category_name_pt !== row.categoryNamePt
      || (requirePublished && existing.lifecycle !== 'published')
      || !sameProfile(profile, row.profile)
    ) {
      return false;
    }
    const sourceKey = row.sourceKey ?? 'imported-snapshot';
    const stored = await this.#query(
      transaction,
      `SELECT field, value FROM product_field_values
        WHERE product_id = :productId AND source_key = :sourceKey`,
      { productId: existing.id, sourceKey },
    ) as { field: string; value: string }[];
    if (stored.length === 0) {
      return false;
    }
    const incoming = new Map<string, string>([
      ['name', PostgresCatalogSnapshotStore.#storedText('name', row.name)],
      ['halfLife', PostgresCatalogSnapshotStore.#storedText('halfLife', row.halfLife ?? '')],
      ['primaryRoute', PostgresCatalogSnapshotStore.#storedText('primaryRoute', row.primaryRoute ?? '')],
      ['summary.pt', PostgresCatalogSnapshotStore.#storedText('summary.pt', row.texts.summary?.pt ?? '')],
      ['summary.en', PostgresCatalogSnapshotStore.#storedText('summary.en', row.texts.summary?.en ?? '')],
      ['description.pt', PostgresCatalogSnapshotStore.#storedText('description.pt', row.texts.description?.pt ?? '')],
      ['description.en', PostgresCatalogSnapshotStore.#storedText('description.en', row.texts.description?.en ?? '')],
    ]);
    const omitted = new Set(
      [...incoming.entries()]
        .filter(([field, value]) => (
          value === ''
          && FieldConsistency.workingText(
            PostgresCatalogSnapshotStore.#incomingField(row, field),
          ) !== ''
        ))
        .map(([field]) => field),
    );
    const kept = stored.filter((entry) => incoming.has(entry.field) && !omitted.has(entry.field));
    if (kept.length !== stored.filter((entry) => !omitted.has(entry.field)).length) {
      return false;
    }
    if (!kept.every((entry) => incoming.get(entry.field) === entry.value)
      || ![...incoming.entries()].every(([field, value]) => (
        omitted.has(field)
        || value === ''
        || stored.some((entry) => entry.field === field && entry.value === value)
      ))) {
      return false;
    }
    const extras = await this.#query(
      transaction,
      `SELECT field, value, source_key FROM product_field_values
        WHERE product_id = :productId`,
      { productId: existing.id },
    ) as { field: string; value: string; source_key: string }[];
    return (row.contributions ?? []).every((entry) => {
      const value = FieldConsistency.workingText(entry.value);
      if (
        !FieldConsistency.importedTextFits(entry.field, value)
        || !FieldConsistency.importedField(entry.field)
        || !FieldConsistency.sourceClass(entry.class)
        || !FieldConsistency.citationsComplete(entry)
        || !FieldConsistency.citationsAllowed(entry)
      ) {
        return true;
      }
      return extras.some((storedRow) => (
        storedRow.field === entry.field
        && storedRow.source_key === entry.sourceKey
        && storedRow.value === value
      ));
    });
  }

  static #storedText(field: string, value: string): string {
    const text = FieldConsistency.workingText(value);
    return FieldConsistency.importedTextFits(field, text) ? text : '';
  }

  static #incomingField(row: CatalogSnapshotDraft, field: string): string {
    if (field === 'name') {
      return row.name;
    }
    if (field === 'halfLife') {
      return row.halfLife ?? '';
    }
    if (field === 'primaryRoute') {
      return row.primaryRoute ?? '';
    }
    const [kind, language] = field.split('.');
    if ((kind === 'summary' || kind === 'description') && (language === 'pt' || language === 'en')) {
      return row.texts[kind]?.[language] ?? '';
    }
    return '';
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
    const next = (kind: 'summary' | 'description', language: 'pt' | 'en'): string => {
      const incoming = FieldConsistency.workingText(row.texts[kind]?.[language] ?? '');
      if (
        incoming === ''
        || !FieldConsistency.importedTextFits(`${kind}.${language}`, incoming)
      ) {
        return texts[kind]?.[language] ?? '';
      }
      return PostgresCatalogSnapshotStore.#storedText(
        `${kind}.${language}`,
        row.texts[kind]?.[language] ?? '',
      );
    };
    return existing.name === FieldConsistency.workingText(row.name)
      && existing.type === row.type
      && existing.half_life === PostgresCatalogSnapshotStore.#scalar(row.halfLife)
      && existing.primary_route === PostgresCatalogSnapshotStore.#scalar(row.primaryRoute)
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

  static #scalar(value: string | null | undefined): string | null {
    if (value === undefined || value === null) {
      return null;
    }
    const text = FieldConsistency.workingText(value);
    return text === '' ? null : text;
  }
}

import { randomUUID } from 'node:crypto';
import type {
  BackofficeFoodStore, DiaryFoodReader, FoodCatalogStore, PublicFoodReader, PublishedSource,
  GlycemicChoice, GlycemicOption,
} from '@x-nurse/application';
import {
  Food,
  LeftoverPharmacopoeiaFood,
  nutrientKeys,
  type FoodConfirmation,
  type NutrientEstimateRecord,
  type NutrientKey,
  type NutrientValues,
} from '@x-nurse/domain';
import type { Sequelize, Transaction } from 'sequelize';
import { withAccount } from './group-access';
import TextArray from './text-array';

type FoodRow = {
  id: string;
  name_pt: string | null;
  name_en: string | null;
  category: string;
  retired: boolean;
  flags: string[] | string;
  serving_unit: string | null;
  serving_size_grams: string | null;
  serving_marked_default: boolean;
  snapshot_serving_unit: string | null;
  snapshot_serving_size_grams: string | null;
  catalog_product_id: string | null;
  scientific_name: string | null;
  glycemic_index: string | number | null;
  glycemic_rank: string | null;
  diets: string[] | string | null;
};

type NutrientRow = {
  food_id: string;
  nutrient: string;
  snapshot: string | null;
  working: string | null;
};

type EstimateRow = {
  id: string;
  food_id: string;
  nutrient: string;
  value: string;
  minimum: string;
  maximum: string;
  state: string;
};

type ConfirmationRow = {
  food_id: string;
  field: string;
  confirmed_by: string | null;
  confirmed_at: Date;
  confirmer_email: string | null;
};

const foodColumns = `id, name_pt, name_en, category, retired, flags, serving_unit,
  serving_size_grams, serving_marked_default, snapshot_serving_unit,
  snapshot_serving_size_grams, catalog_product_id, scientific_name, glycemic_index, glycemic_rank,
  diets`;

/** Lower case with the Portuguese accents removed, on either side of a comparison. */
const plain = (expression: string): string => (
  `translate(lower(${expression}), 'áàâãäéèêëíìîïóòôõöúùûüçñ', 'aaaaaeeeeiiiiooooouuuucn')`
);

/** The text[] literal both the pg driver and the PGlite test database accept. */
const toTextArray = (fields: readonly string[]): string => (
  `{${fields.map((field) => `"${field.replaceAll('"', '')}"`).join(',')}}`
);

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;

/** Public and diary food search omit leftover pharmacopoeia food rows by stored source id. */
const leftoverPrefix = LeftoverPharmacopoeiaFood.sourceIdPrefix;

const leftoverFoodSql = (foodAlias: string): string => (
  `NOT EXISTS (
     SELECT 1 FROM food_source_ids leftover
     WHERE leftover.food_id = ${foodAlias}.id
       AND (starts_with(leftover.source_id, :leftoverPrefix)
            OR leftover.source_id IN (SELECT source_id FROM supplement_source_ids))
   )`
);

const nullableNumber = (value: string | null): number | null => (
  value === null ? null : Number(value)
);

/**
 * The shared food catalog on Postgres (008/T-102): the operator writes, members search,
 * and the public page reads non-retired rows. Every role reads through the RLS policies
 * of 008/T-101, so a member never sees a retired food and the operator sees everything.
 */
export default class PostgresFoodStore implements FoodCatalogStore, BackofficeFoodStore {
  readonly #sequelize: Sequelize;

  readonly #mintId: () => string;

  constructor(sequelize: Sequelize) {
    this.#sequelize = sequelize;
    this.#mintId = randomUUID;
  }

  /** The catalog editor mints the id (008/FR-013); the import keeps its own (008/FR-011). */
  nextId(): string {
    return this.#mintId();
  }

  /** The diary reader: the member role, so a retired food does not resolve (008/FR-010). */
  memberReader(): DiaryFoodReader {
    return { findByIds: (ids) => this.#findMany(ids, 'app_customer') };
  }

  /** The public-page reader: the public role of the site routes (008/FR-014). */
  publicReader(): PublicFoodReader {
    return {
      findById: (id) => this.#find(id, 'app_public'),
      pendingEstimates: (foodId) => this.#estimates(foodId, 'app_public'),
    };
  }

  async findById(id: string): Promise<Food | null> {
    return this.#find(id, 'app_operator');
  }

  async pendingEstimates(foodId: string): Promise<NutrientEstimateRecord[]> {
    return this.#estimates(foodId, 'app_operator');
  }

  /** The import source ids of a food; empty when an operator created it by hand (XNU-123). */
  async sourceIds(foodId: string): Promise<readonly string[]> {
    return this.#as('app_operator', async (transaction) => {
      const rows = await this.#query(
        transaction,
        'SELECT source_id FROM food_source_ids WHERE food_id = :foodId',
        { foodId },
      ) as unknown as { source_id: string }[];
      return rows.map((row) => row.source_id);
    });
  }

  /** 008/T-124. Offered choices are private provenance, never part of a public food. */
  async glycemicOptions(foodId: string): Promise<readonly GlycemicOption[]> {
    return this.#as('app_operator', (transaction) => this.#options(transaction, foodId));
  }

  async #options(transaction: Transaction, foodId: string) {
    const rows = await this.#query(
      transaction,
      `WITH history AS (
         SELECT s.source_key AS "sourceKey", s.value, s.rank, s.source, s.published,
                s.imported_at AS "importedAt",
                c.food_id IS NOT NULL AS locked,
                f.glycemic_hold AS held,
                f.glycemic_choices AS choices,
                s.value IS NOT DISTINCT FROM f.glycemic_index AND s.rank = f.glycemic_rank
                  AND s.source IS NOT DISTINCT FROM f.glycemic_source
                  AND s.published IS NOT DISTINCT FROM f.glycemic_publication AS active
         FROM foods f JOIN food_index_sources s ON s.food_id = f.id
         LEFT JOIN food_confirmations c ON c.food_id = f.id AND c.field = 'glycemicIndex'
         WHERE f.id = :foodId AND NOT f.retired
       )
       SELECT "sourceKey", value, rank, source, published, "importedAt",
              locked AND active AS confirmed,
              NOT locked AND CASE WHEN held THEN
                choices @> jsonb_build_array(jsonb_build_object(
                  'value', value, 'rank', rank, 'source', source, 'published', published
                ))
              ELSE active END AS selectable
       FROM history ORDER BY value, rank, source, published, "sourceKey"`,
      { foodId },
    ) as (Omit<GlycemicOption, 'value' | 'importedAt'> & {
      value: string; published: string | null; importedAt: Date | null;
    })[];
    return rows.map((row) => ({
      ...row,
      value: Number(row.value),
      importedAt: row.importedAt?.toISOString() ?? null,
    }));
  }

  async confirmGlycemic(
    foodId: string,
    choice: GlycemicChoice,
    operatorId: string,
  ): Promise<boolean> {
    return this.#as('app_operator', async (transaction) => {
      const lock = 'SELECT id FROM foods WHERE id = :foodId FOR UPDATE';
      await this.#query(transaction, lock, { foodId });
      const options = await this.#options(transaction, foodId);
      const candidates = options.filter((option) => option.selectable
        && option.value === choice.value && option.rank === choice.rank
        && (choice.sourceKey === undefined || option.sourceKey === choice.sourceKey));
      const [match] = candidates;
      if (candidates.length !== 1 || !match) return false;
      await this.#query(
        transaction,
        `UPDATE foods SET glycemic_index = :value, glycemic_rank = :rank,
           glycemic_source = :source, glycemic_publication = :published,
           glycemic_hold = false, glycemic_choices = '[]'
           WHERE id = :foodId`,
        { ...match, foodId },
      );
      await this.#query(
        transaction,
        `INSERT INTO food_confirmations (food_id, field, confirmed_by)
           VALUES (:foodId, 'glycemicIndex', :operatorId)`,
        { foodId, operatorId },
      );
      return true;
    });
  }

  async publishedSources(foodId: string): Promise<readonly PublishedSource[]> {
    return this.#as('app_operator', async (transaction) => {
      const rows = await this.#query(
        transaction,
        `SELECT DISTINCT ON (p.nutrient) p.nutrient, p.value, p.source, p.reference, p.closest, p.note
         FROM published_nutrients p JOIN food_source_ids s ON s.source_id = p.source_id
         WHERE s.food_id = :foodId AND NOT p.closest
         ORDER BY p.nutrient, p.source_id`,
        { foodId },
      ) as unknown as {
        nutrient: string; value: string; source: string; reference: string;
        closest: boolean; note: string | null;
      }[];
      return rows.map((row) => ({
        field: row.nutrient,
        value: Number(row.value),
        source: row.source,
        reference: row.reference,
        closest: row.closest,
        note: row.note,
      }));
    });
  }

  /** The backoffice list, retired rows included (008/FR-016). */
  async listForBackoffice(): Promise<Food[]> {
    return this.#as('app_operator', async (transaction) => {
      const rows = await this.#query(
        transaction,
        `SELECT ${foodColumns} FROM foods ORDER BY name_pt, name_en`,
        {},
      ) as unknown as FoodRow[];
      return this.#hydrate(transaction, rows, true);
    });
  }

  /**
   * Member food search: names and aliases, non-retired only (008/FR-013, T-104), in one
   * category or in all. Accents and case do not matter, and a name that starts with the
   * text comes first (014/FR-011). Leftover pharmacopoeia food rows stay off this search
   * (008/FR-010).
   */
  async search(query: string, category: string | null = null): Promise<Food[]> {
    const text = query.trim().replaceAll(/[%_\\]/gu, '');
    return this.#as('app_customer', async (transaction) => {
      const rows = await this.#query(
        transaction,
        `SELECT ${foodColumns} FROM foods f
         WHERE (CAST(:category AS text) IS NULL OR category = :category)
           AND ${leftoverFoodSql('f')}
           AND (${plain('name_pt')} LIKE ${plain(':needle')}
             OR ${plain('name_en')} LIKE ${plain(':needle')}
             OR EXISTS (
               SELECT 1 FROM food_aliases a
               WHERE a.food_id = f.id AND ${plain('a.name')} LIKE ${plain(':needle')}
             ))
         ORDER BY ${plain("COALESCE(name_pt, name_en, '')")} LIKE ${plain(':prefix')} DESC,
                  name_pt, name_en
         LIMIT :limit`,
        {
          category,
          needle: `%${text}%`,
          prefix: `${text}%`,
          limit: category === null ? 20 : 120,
          leftoverPrefix,
        },
      ) as unknown as FoodRow[];
      return this.#hydrate(transaction, rows);
    });
  }

  /**
   * The public food bank. Names and category only, so a source key never leaves the store.
   * Retired rows stay hidden by the public policy.
   *
   * The statement is set-based end to end: macros, aliases, the launch qualification, and
   * the leftover-source exclusion are each computed once over the whole catalog and hash-
   * joined by food id. A per-row shape (correlated lateral subqueries, per-row EXISTS)
   * made Postgres plan millions of cost units, fire JIT on every call, and read about ten
   * thousand buffers for a few hundred rows (XNU-528, 008/FR-014 behavior unchanged).
   */
  async listPublic(query = '', launched = false): Promise<{
    id: string;
    namePt: string | null;
    nameEn: string | null;
    category: Food['category'];
    macros: Record<'calories' | 'protein' | 'carbohydrate' | 'fat', number> | null;
    scientificName: string | null;
    glycemicIndex: number | null;
    glycemicCommunity: boolean;
    duplicateName: boolean;
    aliases: string[];
    /** Null without a review of the food (023/FR-004). */
    diets: string[] | null;
  }[]> {
    const text = query.trim().replaceAll('%', '').replaceAll('_', '');
    const needle = `%${text}%`;
    const named = text === ''
      ? ''
      : `AND (name_pt ILIKE :needle OR name_en ILIKE :needle
            OR EXISTS (
              SELECT 1 FROM food_aliases a
              WHERE a.food_id = f.id AND a.name ILIKE :needle
            ))`;
    return this.#as('app_public', async (transaction) => {
      const rows = await this.#query(
        transaction,
        `SELECT f.id, f.name_pt, f.name_en, f.category, f.scientific_name, m.macros,
           CASE WHEN :launched = false OR gi.food_id IS NOT NULL THEN f.glycemic_index END
             AS glycemic_index,
           f.glycemic_rank, 'duplicate-name' = ANY(f.flags) AS duplicate_name,
           f.diets, a.aliases
         FROM foods f
         LEFT JOIN food_confirmations gi
           ON gi.food_id = f.id AND gi.field = 'glycemicIndex'
         LEFT JOIN (
           SELECT n.food_id, jsonb_object_agg(n.nutrient, n.working) AS macros
           FROM food_nutrients n
           LEFT JOIN food_confirmations c
             ON c.food_id = n.food_id AND c.field = n.nutrient
           WHERE n.working IS NOT NULL
             AND n.nutrient IN ('calories', 'protein', 'carbohydrate', 'fat')
             AND CASE WHEN :launched THEN c.field IS NOT NULL
                      ELSE n.snapshot IS NULL OR n.snapshot = n.working END
           GROUP BY n.food_id
           HAVING count(*) = 4
         ) m ON m.food_id = f.id
         LEFT JOIN (
           SELECT x.food_id, array_agg(x.name ORDER BY x.name) AS aliases
           FROM food_aliases x
           GROUP BY x.food_id
         ) a ON a.food_id = f.id
         LEFT JOIN (
           SELECT DISTINCT c.food_id
           FROM food_confirmations c
           JOIN food_nutrients n
             ON n.food_id = c.food_id AND n.nutrient = c.field
           WHERE n.working IS NOT NULL
         ) confirmed_nutrient ON confirmed_nutrient.food_id = f.id
         LEFT JOIN (
           SELECT DISTINCT leftover.food_id
           FROM food_source_ids leftover
           WHERE starts_with(leftover.source_id, :leftoverPrefix)
              OR leftover.source_id IN (SELECT source_id FROM supplement_source_ids)
         ) leftover_ids ON leftover_ids.food_id = f.id
         WHERE TRUE ${named}
           AND leftover_ids.food_id IS NULL
           AND (
             :launched = false
             OR (gi.food_id IS NOT NULL AND f.glycemic_index IS NOT NULL)
             OR confirmed_nutrient.food_id IS NOT NULL
           )
         ORDER BY f.name_pt, f.name_en`,
        { needle, launched, leftoverPrefix },
      ) as unknown as {
        id: string;
        name_pt: string | null;
        name_en: string | null;
        category: Food['category'];
        macros: Record<'calories' | 'protein' | 'carbohydrate' | 'fat', number> | null;
        scientific_name: string | null;
        glycemic_index: string | number | null;
        glycemic_rank: string | null;
        duplicate_name: boolean;
        aliases: string[] | string | null;
        diets: string[] | string | null;
      }[];
      return rows.map((row) => ({
        id: row.id,
        namePt: row.name_pt,
        nameEn: row.name_en,
        category: row.category,
        macros: row.macros,
        scientificName: row.scientific_name,
        glycemicIndex: row.glycemic_index === null ? null : Number(row.glycemic_index),
        glycemicCommunity: row.glycemic_index !== null && row.glycemic_rank === 'community',
        duplicateName: row.duplicate_name,
        aliases: row.aliases === null ? [] : TextArray.read(row.aliases),
        diets: row.diets === null ? null : TextArray.read(row.diets),
      }));
    });
  }

  /** Foods listed in the public sitemap: non-retired with a confirmed field (008/FR-014). */
  async listedFoodIds(): Promise<string[]> {
    return this.#as('app_public', async (transaction) => {
      const rows = await this.#query(
        transaction,
        `SELECT id FROM foods f
         WHERE EXISTS (SELECT 1 FROM food_confirmations c WHERE c.food_id = f.id)
           AND ${leftoverFoodSql('f')}
         ORDER BY id`,
        { leftoverPrefix },
      ) as unknown as { id: string }[];
      return rows.map((row) => row.id);
    });
  }

  async linkCatalog(input: { memberId: string; foodId: string; productId: string }): Promise<void> {
    await withAccount(this.#sequelize, input.memberId, (transaction) => this.#query(
      transaction,
      `INSERT INTO food_catalog_links (id, account_id, food_id, product_id)
       VALUES (:id, :memberId, :foodId, :productId)
       ON CONFLICT (account_id, food_id, product_id) DO NOTHING`,
      {
        id: randomUUID(),
        memberId: input.memberId,
        foodId: input.foodId,
        productId: input.productId,
      },
    ));
  }

  async save(food: Food): Promise<void> {
    await this.#as('app_operator', async (transaction) => {
      await this.#query(
        transaction,
        `INSERT INTO foods (id, name_pt, name_en, category, retired, flags, serving_unit,
           serving_size_grams, serving_marked_default, snapshot_serving_unit,
           snapshot_serving_size_grams, catalog_product_id)
         VALUES (:id, :namePt, :nameEn, :category, :retired, :flags, :servingUnit,
           :servingSizeGrams, :servingMarkedDefault, :snapshotServingUnit,
           :snapshotServingSizeGrams, :catalogProductId)
         ON CONFLICT (id) DO UPDATE SET
           name_pt = EXCLUDED.name_pt,
           name_en = EXCLUDED.name_en,
           category = EXCLUDED.category,
           retired = EXCLUDED.retired,
           flags = EXCLUDED.flags,
           serving_unit = EXCLUDED.serving_unit,
           serving_size_grams = EXCLUDED.serving_size_grams,
           serving_marked_default = EXCLUDED.serving_marked_default,
           snapshot_serving_unit = EXCLUDED.snapshot_serving_unit,
           snapshot_serving_size_grams = EXCLUDED.snapshot_serving_size_grams,
           catalog_product_id = EXCLUDED.catalog_product_id`,
        PostgresFoodStore.#values(food),
      );
      await this.#saveNutrients(transaction, food);
      await this.#saveConfirmations(transaction, food);
    });
  }

  /**
   * Writes the confirmed fields without touching rows that already exist, so the first
   * confirmer and moment survive later saves (decision 0019 item 14; XNU-172).
   */
  async #saveConfirmations(transaction: Transaction, food: Food): Promise<void> {
    const props = food.props();
    await this.#query(
      transaction,
      `DELETE FROM food_confirmations
       WHERE food_id = :id AND field <> 'glycemicIndex' AND NOT (field = ANY (:fields::text[]))`,
      { id: food.id, fields: toTextArray(props.confirmedFields) },
    );
    const confirmations = props.confirmations ?? [];
    await props.confirmedFields.reduce(async (previous, field) => {
      await previous;
      if (field === 'glycemicIndex') return;
      const meta = confirmations.find((entry) => entry.field === field);
      await this.#query(
        transaction,
        `INSERT INTO food_confirmations (food_id, field, confirmed_by)
         VALUES (:id, :field, :confirmedBy)
         ON CONFLICT (food_id, field) DO NOTHING`,
        { id: food.id, field, confirmedBy: meta?.confirmedBy ?? null },
      );
    }, Promise.resolve());
  }

  async saveEstimate(foodId: string, estimate: NutrientEstimateRecord): Promise<void> {
    await this.#as('app_operator', (transaction) => this.#query(
      transaction,
      `INSERT INTO nutrient_estimates
         (id, food_id, nutrient, value, minimum, maximum, state)
       VALUES (:id, :foodId, :nutrient, :value, :minimum, :maximum, :state)
       ON CONFLICT (food_id, nutrient) DO UPDATE SET
         value = EXCLUDED.value, minimum = EXCLUDED.minimum, maximum = EXCLUDED.maximum,
         state = EXCLUDED.state`,
      {
        id: randomUUID(),
        foodId,
        nutrient: estimate.nutrient,
        value: estimate.value,
        minimum: estimate.minimum,
        maximum: estimate.maximum,
        state: estimate.state,
      },
    ));
  }

  async #find(id: string, role: 'app_customer' | 'app_operator' | 'app_public'): Promise<Food | null> {
    return (await this.#findMany([id], role))[0] ?? null;
  }

  async #findMany(
    ids: readonly string[],
    role: 'app_customer' | 'app_operator' | 'app_public',
  ): Promise<Food[]> {
    const known = ids.filter((id) => uuidPattern.test(id));
    if (known.length === 0) {
      return [];
    }
    const publicOnly = role === 'app_public' ? `AND ${leftoverFoodSql('foods')}` : '';
    return this.#as(role, async (transaction) => {
      const rows = await this.#query(
        transaction,
        `SELECT ${foodColumns} FROM foods WHERE id IN (:ids) ${publicOnly}`,
        role === 'app_public' ? { ids: known, leftoverPrefix } : { ids: known },
      ) as unknown as FoodRow[];
      return this.#hydrate(transaction, rows, role === 'app_operator');
    });
  }

  async #estimates(
    foodId: string,
    role: 'app_operator' | 'app_public',
  ): Promise<NutrientEstimateRecord[]> {
    const rows = await this.#as(role, (transaction) => this.#query(
      transaction,
      'SELECT id, food_id, nutrient, value, minimum, maximum, state FROM nutrient_estimates WHERE food_id = :foodId',
      { foodId },
    )) as unknown as EstimateRow[];
    return rows.map((row) => ({
      nutrient: row.nutrient as NutrientKey,
      value: Number(row.value),
      minimum: Number(row.minimum),
      maximum: Number(row.maximum),
      state: row.state === 'accepted' ? 'accepted' : 'pending',
      label: 'estimate',
    }));
  }

  /**
   * Hydrates foods with nutrients and confirmations. The confirmer e-mail joins operators,
   * a table only app_operator reads, so it is fetched only under that role (XNU-172).
   */
  async #hydrate(
    transaction: Transaction,
    rows: FoodRow[],
    withConfirmer = false,
  ): Promise<Food[]> {
    if (rows.length === 0) {
      return [];
    }
    const nutrients = await this.#query(
      transaction,
      'SELECT food_id, nutrient, snapshot, working FROM food_nutrients WHERE food_id IN (:ids)',
      { ids: rows.map((row) => row.id) },
    ) as unknown as NutrientRow[];
    const columns = withConfirmer
      ? `c.food_id, c.field, c.confirmed_by, c.confirmed_at, o.email AS confirmer_email
         FROM food_confirmations c LEFT JOIN operators o ON o.id = c.confirmed_by`
      : `c.food_id, c.field, c.confirmed_at, NULL AS confirmed_by, NULL AS confirmer_email
         FROM food_confirmations c`;
    const confirmations = await this.#query(
      transaction,
      `SELECT ${columns} WHERE c.food_id IN (:ids)`,
      { ids: rows.map((row) => row.id) },
    ) as unknown as ConfirmationRow[];
    const ingredients = await this.#query(
      transaction,
      `SELECT food_id, scientific_name
       FROM food_ingredient_scientific_names
       WHERE food_id IN (:ids)
       ORDER BY ingredient`,
      { ids: rows.map((row) => row.id) },
    ) as unknown as { food_id: string; scientific_name: string }[];
    const sourceIds = await this.#query(
      transaction,
      `SELECT food_id, source_id, source_id IN (SELECT source_id FROM supplement_source_ids) AS supplement
         FROM food_source_ids WHERE food_id IN (:ids)`,
      { ids: rows.map((row) => row.id) },
    ) as unknown as { food_id: string; source_id: string; supplement: boolean }[];
    return rows.map((row) => PostgresFoodStore.#food(
      row,
      nutrients,
      confirmations,
      ingredients.filter((entry) => entry.food_id === row.id)
        .map((entry) => entry.scientific_name),
      sourceIds.filter((entry) => entry.food_id === row.id).map((entry) => entry.source_id),
      sourceIds.some((entry) => entry.food_id === row.id && entry.supplement),
    ));
  }

  async #saveNutrients(transaction: Transaction, food: Food): Promise<void> {
    await this.#query(
      transaction,
      'DELETE FROM food_nutrients WHERE food_id = :id',
      { id: food.id },
    );
    const snapshot = food.snapshot();
    const working = food.working();
    await nutrientKeys.filter((key) => snapshot[key] !== undefined || working[key] !== undefined)
      .reduce(async (previous, key) => {
        await previous;
        await this.#query(
          transaction,
          `INSERT INTO food_nutrients (food_id, nutrient, snapshot, working)
           VALUES (:id, :nutrient, :snapshot, :working)`,
          {
            id: food.id,
            nutrient: key,
            snapshot: snapshot[key] ?? null,
            working: working[key] ?? null,
          },
        );
      }, Promise.resolve());
  }

  async #query(
    transaction: Transaction,
    sql: string,
    replacements: Record<string, unknown>,
  ): Promise<unknown[]> {
    const [rows] = await this.#sequelize.query(sql, { replacements, transaction });
    return rows as unknown[];
  }

  async #as<T>(
    role: 'app_customer' | 'app_operator' | 'app_public',
    work: (transaction: Transaction) => Promise<T>,
  ): Promise<T> {
    return this.#sequelize.transaction(async (transaction) => {
      await this.#sequelize.query(`SET LOCAL ROLE ${role}`, { transaction });
      return work(transaction);
    });
  }

  static #values(food: Food): Record<string, unknown> {
    const props = food.props();
    return {
      id: props.id,
      namePt: props.namePt,
      nameEn: props.nameEn,
      category: props.category,
      retired: props.retired,
      flags: toTextArray(props.flags),
      servingUnit: props.servingUnit,
      servingSizeGrams: props.servingSizeGrams,
      servingMarkedDefault: props.servingMarkedDefault,
      snapshotServingUnit: props.snapshotServingUnit,
      snapshotServingSizeGrams: props.snapshotServingSizeGrams,
      catalogProductId: props.catalogProductId ?? null,
    };
  }

  static #food(
    row: FoodRow,
    nutrients: NutrientRow[],
    confirmations: ConfirmationRow[],
    ingredientScientificNames: readonly string[] = [],
    sourceIds: readonly string[] = [],
    supplement = false,
  ): Food {
    const snapshot: Record<string, number | null> = {};
    const working: Record<string, number | null> = {};
    nutrients.filter((entry) => entry.food_id === row.id).forEach((entry) => {
      snapshot[entry.nutrient] = nullableNumber(entry.snapshot);
      working[entry.nutrient] = nullableNumber(entry.working);
    });
    const own = confirmations.filter((entry) => entry.food_id === row.id);
    return new Food({
      id: row.id,
      namePt: row.name_pt,
      nameEn: row.name_en,
      category: row.category as Food['category'],
      retired: row.retired,
      flags: TextArray.read(row.flags) as Food['flags'][number][],
      servingUnit: row.serving_unit as Food['servingUnit'],
      servingSizeGrams: nullableNumber(row.serving_size_grams),
      servingMarkedDefault: row.serving_marked_default,
      snapshotServingUnit: row.snapshot_serving_unit as Food['snapshotServingUnit'],
      snapshotServingSizeGrams: nullableNumber(row.snapshot_serving_size_grams),
      confirmedFields: own.map((entry) => entry.field),
      confirmations: own.map((entry): FoodConfirmation => ({
        field: entry.field,
        confirmedBy: entry.confirmed_by,
        confirmedByEmail: entry.confirmer_email,
        confirmedAt: entry.confirmed_at === null ? null : new Date(entry.confirmed_at),
      })),
      snapshot: snapshot as NutrientValues,
      working: working as NutrientValues,
      catalogProductId: row.catalog_product_id,
      scientificName: row.scientific_name,
      glycemicIndex: row.glycemic_index === null ? null : Number(row.glycemic_index),
      glycemicCommunity: row.glycemic_rank === 'community',
      ingredientScientificNames,
      diets: row.diets === null ? null : TextArray.read(row.diets),
      leftoverPharmacopoeia: supplement || LeftoverPharmacopoeiaFood.matches(sourceIds),
    });
  }
}

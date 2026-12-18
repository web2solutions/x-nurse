import { randomUUID } from 'node:crypto';
import type { FoodImportStore } from '@x-nurse/application';
import type {
  ExistingFoodState,
  FoodCategory,
  FoodFlag,
  ImportedFoodDraft,
  ImportPlan,
  NutrientKey,
  NutrientValues,
  PublishedValues,
  ServingUnit,
} from '@x-nurse/domain';
import type { Sequelize, Transaction } from 'sequelize';

type FoodRow = {
  id: string;
  name_pt: string | null;
  name_en: string | null;
  category: string;
  flags: string[] | string;
  serving_unit: string | null;
  serving_size_grams: string | null;
  serving_marked_default: boolean;
  snapshot_serving_unit: string | null;
  snapshot_serving_size_grams: string | null;
};

type NutrientRow = {
  food_id: string;
  nutrient: string;
  snapshot: string | null;
  working: string | null;
};

/** Reads a text[] back: the pg driver gives an array, PGlite gives the literal. */
const fromTextArray = (value: string[] | string): string[] => {
  if (Array.isArray(value)) {
    return value;
  }
  const inner = value.replace(/^\{|\}$/gu, '');
  if (inner.trim() === '') {
    return [];
  }
  return inner.split(',').map((field) => field.replace(/^"|"$/gu, ''));
};

const nullableNumber = (value: string | null): number | null => (
  value === null ? null : Number(value)
);

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;

/**
 * The import side of the food catalog (008/T-102, FR-011): reads the existing rows so
 * the planner can match source ids, then applies the whole plan in one transaction —
 * the all-or-nothing write 006/FR-021 requires. A confirmed value is never touched:
 * the planner already kept it inside the draft's working map.
 */
export default class PostgresFoodImportStore implements FoodImportStore {
  readonly #sequelize: Sequelize;

  constructor(sequelize: Sequelize) {
    this.#sequelize = sequelize;
  }

  async existingFoods(): Promise<ExistingFoodState[]> {
    return this.#sequelize.transaction(async (transaction) => {
      await this.#sequelize.query('SET LOCAL ROLE app_operator', { transaction });
      const foods = await this.#query(
        transaction,
        `SELECT id, name_pt, name_en, category, flags, serving_unit, serving_size_grams,
           serving_marked_default, snapshot_serving_unit, snapshot_serving_size_grams
         FROM foods`,
        {},
      ) as unknown as FoodRow[];
      if (foods.length === 0) {
        return [];
      }
      const ids = foods.map((row) => row.id);
      const [nutrients, sourceIds, aliases, confirmations] = await Promise.all([
        this.#query(
          transaction,
          'SELECT food_id, nutrient, snapshot, working FROM food_nutrients WHERE food_id IN (:ids)',
          { ids },
        ),
        this.#query(
          transaction,
          'SELECT source_id, food_id FROM food_source_ids WHERE food_id IN (:ids)',
          { ids },
        ),
        this.#query(
          transaction,
          'SELECT food_id, name FROM food_aliases WHERE food_id IN (:ids)',
          { ids },
        ),
        this.#query(
          transaction,
          'SELECT food_id, field FROM food_confirmations WHERE food_id IN (:ids)',
          { ids },
        ),
      ]);
      return foods.map((row) => PostgresFoodImportStore.#state(
        row,
        nutrients as unknown as NutrientRow[],
        sourceIds as unknown as { source_id: string; food_id: string }[],
        aliases as unknown as { food_id: string; name: string }[],
        confirmations as unknown as { food_id: string; field: string }[],
      ));
    });
  }

  /** Applies the whole plan or nothing (006/FR-021, 008/FR-011). */
  async publishedValues(): Promise<PublishedValues> {
    const rows = await this.#sequelize.transaction(async (transaction) => {
      await this.#sequelize.query('SET LOCAL ROLE app_operator', { transaction });
      const [found] = await this.#sequelize.query(
        'SELECT source_id, nutrient, value FROM published_nutrients',
        { transaction },
      );
      return found as { source_id: string; nutrient: NutrientKey; value: string }[];
    });
    const published = new Map<string, Partial<Record<NutrientKey, number>>>();
    rows.forEach((row) => {
      published.set(row.source_id, {
        ...published.get(row.source_id),
        [row.nutrient]: Number(row.value),
      });
    });
    return published;
  }

  async apply(plan: ImportPlan): Promise<void> {
    await this.#sequelize.transaction(async (transaction) => {
      await this.#sequelize.query('SET LOCAL ROLE app_operator', { transaction });
      await plan.upserts.reduce(async (previous, draft) => {
        await previous;
        await this.#upsert(transaction, draft);
      }, Promise.resolve());
    });
  }

  async #upsert(transaction: Transaction, draft: ImportedFoodDraft): Promise<void> {
    // Matched rows carry their existing food id as the key; a created row carries the
    // source id, and the database id is minted here.
    const id = uuidPattern.test(draft.key) ? draft.key : randomUUID();
    await this.#query(
      transaction,
      `INSERT INTO foods (id, name_pt, name_en, category, flags, serving_unit,
         serving_size_grams, serving_marked_default, snapshot_serving_unit,
         snapshot_serving_size_grams)
       VALUES (:id, :namePt, :nameEn, :category, :flags, :servingUnit, :servingSizeGrams,
         :servingMarkedDefault, :snapshotServingUnit, :snapshotServingSizeGrams)
       ON CONFLICT (id) DO UPDATE SET
         name_pt = EXCLUDED.name_pt,
         name_en = EXCLUDED.name_en,
         category = EXCLUDED.category,
         flags = EXCLUDED.flags,
         serving_unit = EXCLUDED.serving_unit,
         serving_size_grams = EXCLUDED.serving_size_grams,
         serving_marked_default = EXCLUDED.serving_marked_default,
         snapshot_serving_unit = EXCLUDED.snapshot_serving_unit,
         snapshot_serving_size_grams = EXCLUDED.snapshot_serving_size_grams`,
      {
        id,
        namePt: draft.namePt,
        nameEn: draft.nameEn,
        category: draft.category,
        flags: `{${draft.flags.map((flag) => `"${flag}"`).join(',')}}`,
        servingUnit: draft.servingUnit,
        servingSizeGrams: draft.servingSizeGrams,
        servingMarkedDefault: draft.servingMarkedDefault,
        snapshotServingUnit: draft.snapshotServingUnit,
        snapshotServingSizeGrams: draft.snapshotServingSizeGrams,
      },
    );
    await this.#query(
      transaction,
      'DELETE FROM food_source_ids WHERE food_id = :id',
      { id },
    );
    await draft.sourceIds.reduce(async (previous, sourceId) => {
      await previous;
      await this.#query(
        transaction,
        'INSERT INTO food_source_ids (source_id, food_id) VALUES (:sourceId, :id)',
        { sourceId, id },
      );
    }, Promise.resolve());
    await this.#query(
      transaction,
      'DELETE FROM food_aliases WHERE food_id = :id',
      { id },
    );
    await draft.aliases.reduce(async (previous, name) => {
      await previous;
      await this.#query(
        transaction,
        'INSERT INTO food_aliases (id, food_id, name) VALUES (:aliasId, :id, :name)',
        { aliasId: randomUUID(), id, name },
      );
    }, Promise.resolve());
    await this.#query(
      transaction,
      'DELETE FROM food_nutrients WHERE food_id = :id',
      { id },
    );
    const keys = Object.keys({ ...draft.snapshot, ...draft.working }) as NutrientKey[];
    await keys.reduce(async (previous, key) => {
      await previous;
      await this.#query(
        transaction,
        `INSERT INTO food_nutrients (food_id, nutrient, snapshot, working)
         VALUES (:id, :nutrient, :snapshot, :working)`,
        {
          id,
          nutrient: key,
          snapshot: draft.snapshot[key] ?? null,
          working: draft.working[key] ?? null,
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

  static #state(
    row: FoodRow,
    nutrients: NutrientRow[],
    sourceIds: { source_id: string; food_id: string }[],
    aliases: { food_id: string; name: string }[],
    confirmations: { food_id: string; field: string }[],
  ): ExistingFoodState {
    const snapshot: Record<string, number | null> = {};
    const working: Record<string, number | null> = {};
    nutrients.filter((entry) => entry.food_id === row.id).forEach((entry) => {
      snapshot[entry.nutrient] = nullableNumber(entry.snapshot);
      working[entry.nutrient] = nullableNumber(entry.working);
    });
    const gaps = Object.entries(snapshot)
      .filter(([, value]) => value !== null && value < 0)
      .map(([key]) => key as NutrientKey);
    return {
      key: row.id,
      sourceIds: sourceIds.filter((entry) => entry.food_id === row.id)
        .map((entry) => entry.source_id),
      namePt: row.name_pt,
      nameEn: row.name_en,
      aliases: aliases.filter((entry) => entry.food_id === row.id).map((entry) => entry.name),
      category: row.category as FoodCategory,
      flags: fromTextArray(row.flags) as FoodFlag[],
      servingUnit: row.serving_unit as ServingUnit | null,
      servingSizeGrams: nullableNumber(row.serving_size_grams),
      servingMarkedDefault: row.serving_marked_default,
      snapshotServingUnit: row.snapshot_serving_unit as ServingUnit | null,
      snapshotServingSizeGrams: nullableNumber(row.snapshot_serving_size_grams),
      snapshot: snapshot as NutrientValues,
      working: working as NutrientValues,
      gaps,
      confirmedFields: confirmations
        .filter((entry) => entry.food_id === row.id)
        .map((entry) => entry.field),
    };
  }
}

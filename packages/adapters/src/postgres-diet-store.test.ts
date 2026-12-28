import { createRequire } from 'node:module';
import {
  afterEach, beforeEach, describe, expect, it,
} from 'bun:test';
import type { QueryInterface, Sequelize } from 'sequelize';
import { dryRunDatabase } from './dry-run-database';
import { migrateUp, migrationsDirectory } from './migrate';
import PostgresDietStore from './postgres-diet-store';

const group = '11111111-1111-4111-8111-111111111111';
const memberA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const memberB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const foodId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const load = createRequire(import.meta.url);
const hardening = load('../migrations/20261228100000-harden-catalog-food-functions.cjs') as {
  down(input: { context: QueryInterface }): Promise<void>;
};
const recipeId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';

describe('diet store (020)', () => {
  let database: Sequelize;
  let store: PostgresDietStore;

  beforeEach(async () => {
    database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    await database.query(`INSERT INTO groups (id, group_id) VALUES ('${group}', '${group}')`);
    await database.query(
      `INSERT INTO accounts (id, group_id, email, time_zone, email_confirmed_at) VALUES
         ('${memberA}', '${group}', 'a@example.com', 'UTC', now()),
         ('${memberB}', '${group}', 'b@example.com', 'UTC', now())`,
    );
    await database.query(
      `INSERT INTO foods (id, name_pt, category) VALUES ('${foodId}', 'Tofu', 'Outros')`,
    );
    await database.query(
      `INSERT INTO food_nutrients (food_id, nutrient, snapshot, working) VALUES
         ('${foodId}', 'calories', 100, 100),
         ('${foodId}', 'protein', 10, 10),
         ('${foodId}', 'carbohydrate', 4, 4),
         ('${foodId}', 'fat', 5, 5)`,
    );
    await database.query(
      `INSERT INTO diet_pages (slug, name, summary, body, sort)
       VALUES ('vegana', 'Vegana', 'Sem animal.', 'Sem carne.', 1)`,
    );
    await database.query(
      `INSERT INTO catalog_recipes (id, slug, name, occasion, yield_portions, steps)
       VALUES ('${recipeId}', 'vegana-meal-1', 'Tofu grelhado', 'meal', 2, '["Grelhe."]')`,
    );
    await database.query(
      `INSERT INTO catalog_recipe_diets (recipe_id, diet_slug) VALUES ('${recipeId}', 'vegana')`,
    );
    await database.query(
      `INSERT INTO catalog_recipe_items (recipe_id, position, food_id, food_name, grams)
       VALUES ('${recipeId}', 1, '${foodId}', 'Tofu', 200)`,
    );
    await database.query(
      `INSERT INTO diet_menus (diet_slug, day_kind, occasion, recipe_id)
       VALUES ('vegana', 'rest', 'meal', '${recipeId}')`,
    );
    store = new PostgresDietStore(database);
  }, 60_000);

  afterEach(async () => {
    await database.close();
  });

  it('reads the catalog, copies a recipe, and keeps the choice on the account', async () => {
    expect(await store.listPublic()).toEqual([{
      slug: 'vegana', name: 'Vegana', summary: 'Sem animal.',
    }]);
    expect((await store.listPages(memberA)).map((page) => page.slug)).toEqual(['vegana']);
    expect(await store.readPage(memberA, 'vegana')).toMatchObject({ name: 'Vegana' });
    expect(await store.readPage(memberA, 'dash')).toBeNull();
    // 029/FR-047: no game until the limits of the diet are imported.
    expect(await store.tray(memberA, 'vegana')).toBeNull();
    expect(await store.tray(memberA, 'dash')).toBeNull();
    const excludes = { categories: ['Outros'], foods: [], except: [] };
    await database.query(
      `UPDATE diet_pages SET limits = '${JSON.stringify({ excludes, maxCarbohydrate: 30, maxSodium: null })}'`,
    );
    expect(await store.tray(memberA, 'vegana')).toMatchObject({
      maxCarbohydrate: 30,
      foods: [{
        foodId,
        foodName: 'Tofu',
        category: 'Outros',
        grams: 100,
        leftOut: true,
        leaveOutReason: 'category',
      }],
    });
    const listed = await store.listRecipes(memberA, { diet: 'vegana', occasion: 'meal', q: 'Tofu' });
    expect(listed).toHaveLength(1);
    expect(listed[0]).toMatchObject({
      calories: 100, protein: 10, carbohydrate: 4, fat: 5,
    });
    expect(await store.listRecipes(memberA, { diet: 'dash' })).toEqual([]);
    // 029/FR-004: a list has what a plate needs, for one portion.
    expect(listed[0]?.plate[0]).toEqual({
      foodName: 'Tofu',
      category: 'Outros',
      grams: 100,
      glycemicIndex: null,
      carbohydrate: 4,
      // 029/AC-009.2: nobody published its fiber, so this is unknown and not 4.
      digestibleCarbohydrate: null,
    });
    await database.query(
      `INSERT INTO food_nutrients (food_id, nutrient, snapshot, working)
       VALUES ('${foodId}', 'fiber', 3.9977, 3.9977)`,
    );
    expect((await store.listRecipes(memberA, { diet: 'vegana' }))[0]?.plate[0])
      .toMatchObject({ carbohydrate: 4, digestibleCarbohydrate: 0.0023 });
    expect((await store.dishesByDiet(memberA)).get('vegana')?.map(({ id }) => id))
      .toEqual([recipeId]);
    const recipe = await store.readRecipe(memberA, recipeId);
    expect(recipe?.items[0]?.foodName).toBe('Tofu');
    expect(recipe?.steps).toEqual([{ text: 'Grelhe.', minutes: null }]);
    expect(await store.readRecipe(memberA, 'ffffffff-ffff-4fff-8fff-ffffffffffff')).toBeNull();
    expect(await store.menus(memberA, 'vegana')).toHaveLength(1);
    expect(await store.choice(memberA)).toMatchObject({ dietSlug: null });
    await store.saveChoice(memberA, { dietSlug: 'vegana', fastingWindow: '16/8' });
    expect(await store.choice(memberA)).toMatchObject({ dietSlug: 'vegana', fastingWindow: null });
    await store.saveChoice(memberA, { dietSlug: 'jejum-intermitente', fastingWindow: '16/8' });
    expect((await store.choice(memberA)).fastingWindow).toBe('16/8');
    expect(await store.goalAndPlan(memberA)).toEqual({ goal: null, hasPlan: false });
    await database.query(
      `INSERT INTO nutrition_settings (
         account_id, factor, factor_edited, goal, adjustment_kcal, protein_rate_per_kg, fat_share
       ) VALUES ('${memberA}', 1.5, false, 'lose-fat', 0, 1.6, 0.3)`,
    );
    expect((await store.goalAndPlan(memberA)).goal).toBe('lose-fat');
    expect(await store.trainingToday(memberA)).toBe(false);
    await database.query(
      `INSERT INTO routines (
         id, account_id, title, goal, days_per_week, session_minutes,
         equipment_set, level, origin, weekdays
       ) VALUES (
         'cccccccc-cccc-4ccc-8ccc-cccccccccccc', '${memberA}', 'Plano', 'strength', 3, 60,
         'gym', 'beginner', 'wizard', '{1,2,3,4,5,6,7}'
       )`,
    );
    await database.query(
      `INSERT INTO routine_activations (id, account_id, routine_id, started_at)
       VALUES (
         'dddddddd-dddd-4ddd-8ddd-dddddddddddd', '${memberA}',
         'cccccccc-cccc-4ccc-8ccc-cccccccccccc', now()
       )`,
    );
    expect(await store.trainingToday(memberA)).toBe(true);
    await database.query(
      `UPDATE routines SET weekdays = NULL, days_per_week = 6
       WHERE id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'`,
    );
    expect(typeof await store.trainingToday(memberA)).toBe('boolean');
    await database.query(
      `UPDATE catalog_recipes SET steps = '"Cozinhe."' WHERE id = '${recipeId}'`,
    );
    expect((await store.readRecipe(memberA, recipeId))?.steps).toEqual([]);
    await database.query(
      `UPDATE catalog_recipes SET steps = '{}' WHERE id = '${recipeId}'`,
    );
    expect((await store.readRecipe(memberA, recipeId))?.steps).toEqual([]);
    await database.query(
      `INSERT INTO catalog_recipes (id, slug, name, occasion, yield_portions, steps)
       VALUES (
         'abababab-abab-4aba-8aba-abababababab', 'outra', 'Outra', 'meal', 1, '["Misture."]'
       )`,
    );
    await database.query(
      `INSERT INTO diet_menus (diet_slug, day_kind, occasion, recipe_id)
       VALUES ('vegana', 'training', 'snack', 'abababab-abab-4aba-8aba-abababababab')`,
    );
    expect(await store.menus(memberA, 'vegana')).toHaveLength(1);
    expect(await store.listRecipes(memberA, {})).toHaveLength(2);
    await store.dismissSuggestion(memberA, 'lose-fat', false);
    expect((await store.choice(memberA)).suggestionDismissed).toBe(true);
    const copied = await store.copyRecipe(memberA, recipeId);
    expect(copied.kind).toBe('copied');
    expect(await store.copyRecipe(memberA, 'ffffffff-ffff-4fff-8fff-ffffffffffff'))
      .toEqual({ kind: 'missing' });
    const copiedId = copied.kind === 'copied' ? copied.id : '';
    expect(await store.tags(memberA)).toEqual([{ id: copiedId, diets: ['vegana'] }]);
    expect(await store.setTags(memberA, copiedId, ['dash'])).toBe(true);
    expect(await store.setTags(memberB, copiedId, ['dash'])).toBe(false);
    expect(await store.tags(memberB)).toEqual([]);
    await store.purge(memberA);
    expect(await store.choice(memberA)).toMatchObject({ dietSlug: null });
    expect(await store.tags(memberA)).toEqual([]);
  });

  it('029/FR-031 serves recipes in pages that neither repeat nor skip a shared name', async () => {
    const ids = ['1', '2', '3'].map((digit) => `${digit.repeat(8)}-1111-4111-8111-111111111111`);
    await database.query(
      `INSERT INTO catalog_recipes (id, slug, name, occasion, yield_portions, steps) VALUES
         ('${ids[2]}', 'c', 'Sopa', 'meal', 1, '["Misture."]'),
         ('${ids[0]}', 'a', 'Sopa', 'meal', 1, '["Misture."]'),
         ('${ids[1]}', 'b', 'Sopa', 'snack', 1, '["Misture."]')`,
    );
    const first = await store.pageRecipes(memberA, {}, { limit: 2 });
    expect(first?.recipes.map(({ id }) => id)).toEqual([ids[0]!, ids[1]!]);
    expect(first).toMatchObject({ total: 4, next: ids[1] });
    const last = await store.pageRecipes(memberA, {}, { limit: 2, after: ids[1]! });
    expect(last?.recipes.map(({ id }) => id)).toEqual([ids[2]!, recipeId]);
    expect(last).toMatchObject({ total: 4, next: null });
    expect(await store.pageRecipes(memberA, { occasion: 'snack' }, { limit: 2 }))
      .toMatchObject({ total: 1, next: null });
    expect(await store.pageRecipes(memberA, { q: 'nada' }, { limit: 2 }))
      .toEqual({ recipes: [], total: 0, next: null });
    expect(await store.pageRecipes(memberA, {}, {
      limit: 2, after: 'ffffffff-ffff-4fff-8fff-ffffffffffff',
    })).toBeNull();
  });

  it('029/T-021 leaves a retired recipe out of every list and still opens it by id', async () => {
    await database.query(`UPDATE catalog_recipes SET retired = true WHERE id = '${recipeId}'`);
    expect(await store.listRecipes(memberA, { diet: 'vegana' })).toEqual([]);
    expect(await store.pageRecipes(memberA, {}, { limit: 24 }))
      .toEqual({ recipes: [], total: 0, next: null });
    expect((await store.dishesByDiet(memberA)).size).toBe(0);
    expect(await store.menus(memberA, 'vegana')).toEqual([]);
    expect((await store.readRecipe(memberA, recipeId))?.name).toBe('Tofu grelhado');
  });

  it('029/T-021 reads a timed step, and a step written as text', async () => {
    await database.query(
      `UPDATE catalog_recipes
       SET steps = '[{"text": "Grelhe.", "minutes": 8}, {"text": "Sirva."}, "Prove."]'
       WHERE id = '${recipeId}'`,
    );
    expect((await store.readRecipe(memberA, recipeId))?.steps).toEqual([
      { text: 'Grelhe.', minutes: 8 },
      { text: 'Sirva.', minutes: null },
      { text: 'Prove.', minutes: null },
    ]);
  });

  it('omits an unpublished nutrient, keeps a retired name, and stores 5:2 days', async () => {
    await database.query(
      `DELETE FROM food_nutrients WHERE food_id = '${foodId}' AND nutrient = 'fat'`,
    );
    const listed = await store.listRecipes(memberA, { diet: 'vegana' });
    expect(listed[0]).toMatchObject({ calories: 100, fat: null });
    await database.query(`UPDATE foods SET retired = true WHERE id = '${foodId}'`);
    const recipe = await store.readRecipe(memberA, recipeId);
    expect(recipe?.items[0]).toMatchObject({ foodName: 'Tofu', retired: true });
    expect(await store.copyRecipe(memberA, recipeId)).toEqual({
      kind: 'retired', foodName: 'Tofu',
    });
    const [meals] = await database.query(
      `SELECT count(*)::text AS n FROM saved_meals WHERE account_id = '${memberA}'`,
    ) as [{ n: string }[], unknown];
    expect(meals[0]?.n).toBe('0');
    await store.saveChoice(memberA, {
      dietSlug: 'jejum-intermitente', fastingWindow: '5/2', fastingLowDays: [2, 5],
    });
    expect(await store.choice(memberA)).toMatchObject({
      fastingWindow: '5/2', fastingLowDays: [2, 5],
    });
    await store.saveChoice(memberA, {
      dietSlug: 'jejum-intermitente', fastingWindow: '16/8',
    });
    expect((await store.choice(memberA)).fastingLowDays).toEqual([]);
    expect((await store.choice(memberA)).windowStart).toBe(12);
    await store.saveChoice(memberA, {
      dietSlug: 'jejum-intermitente', fastingWindow: '16/8', windowStart: 10,
    });
    expect((await store.choice(memberA)).windowStart).toBe(10);
    await database.query(
      `UPDATE diet_pages SET limits = '${JSON.stringify({
        excludes: { categories: [], foods: [], except: [] },
        maxCarbohydrate: null,
        maxSodium: null,
      })}' WHERE slug = 'vegana'`,
    );
    expect(await store.limitsOf(memberA, 'vegana')).toMatchObject({ slug: 'vegana' });
    expect(await store.diaryFoods(memberA, '2026-12-27')).toEqual([]);
    expect(await store.targetOf(memberA, '2026-12-27')).toBeNull();
  });

  it('reads the catalog food when the caller creates a temporary foods relation', async () => {
    await database.transaction(async (transaction) => {
      await database.query('SET LOCAL ROLE app_customer', { transaction });
      await database.query(
        `CREATE TEMP TABLE foods (
           id uuid, name_pt text, retired boolean
         )`,
        { transaction },
      );
      await database.query(
        `INSERT INTO foods (id, name_pt, retired)
         VALUES ('${foodId}', 'Canary', false)`,
        { transaction },
      );
      const [status] = await database.query(
        `SELECT name_pt, retired FROM catalog_food_status('${foodId}')`,
        { transaction },
      ) as [{ name_pt: string; retired: boolean }[], unknown];
      expect(status).toEqual([{ name_pt: 'Tofu', retired: false }]);
      const [locked] = await database.query(
        `SELECT name_pt, retired FROM lock_catalog_foods(ARRAY['${foodId}']::uuid[])`,
        { transaction },
      ) as [{ name_pt: string; retired: boolean }[], unknown];
      expect(locked).toEqual([{ name_pt: 'Tofu', retired: false }]);
    });
  });

  it('keeps the trusted catalog helpers after the hardening migration rolls back', async () => {
    await hardening.down({ context: database.getQueryInterface() });
    await database.transaction(async (transaction) => {
      await database.query('SET LOCAL ROLE app_customer', { transaction });
      await database.query(
        `CREATE TEMP TABLE foods (
           id uuid, name_pt text, retired boolean
         )`,
        { transaction },
      );
      await database.query(
        `INSERT INTO foods (id, name_pt, retired)
         VALUES ('${foodId}', 'Canary', false)`,
        { transaction },
      );
      const [status] = await database.query(
        `SELECT name_pt, retired FROM catalog_food_status('${foodId}')`,
        { transaction },
      ) as [{ name_pt: string; retired: boolean }[], unknown];
      expect(status).toEqual([{ name_pt: 'Tofu', retired: false }]);
    });
  });
});

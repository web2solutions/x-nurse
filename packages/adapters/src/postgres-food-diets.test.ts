import {
  afterEach, beforeEach, describe, expect, it,
} from 'bun:test';
import type { Sequelize } from 'sequelize';
import { dryRunDatabase } from './dry-run-database';
import { migrateUp, migrationsDirectory } from './migrate';
import PostgresFoodStore from './postgres-food-store';

const foodId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const otherId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const recipeId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';

describe('public food diets (023/FR-004)', () => {
  let database: Sequelize;
  let store: PostgresFoodStore;

  beforeEach(async () => {
    database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    await database.query(
      `INSERT INTO foods (id, name_pt, category) VALUES
         ('${foodId}', 'Tofu', 'Outros'),
         ('${otherId}', 'Arroz', 'Grãos')`,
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
    store = new PostgresFoodStore(database);
  }, 60_000);

  afterEach(async () => {
    await database.close();
  });

  it('lists a diet only when a catalog recipe includes the food', async () => {
    const rows = await store.listPublic();
    const tofu = rows.find((row) => row.id === foodId);
    const rice = rows.find((row) => row.id === otherId);
    expect(tofu?.diets).toEqual(['vegana']);
    expect(rice?.diets).toEqual([]);
    // 029/T-021: a recipe that left the catalog says nothing about the food.
    await database.query('UPDATE catalog_recipes SET retired = true');
    expect((await store.listPublic()).find((row) => row.id === foodId)?.diets).toEqual([]);
  });
});

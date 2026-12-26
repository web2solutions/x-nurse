import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'bun:test';
import DietCatalogCli from './diet-catalog-cli';
import { dryRunDatabase } from './dry-run-database';
import { migrateUp, migrationsDirectory } from './migrate';

describe('diet catalog CLI (020/FR-014)', () => {
  it('refuses a missing file before it opens the database', async () => {
    const cli = new DietCatalogCli(() => {
      throw new Error('opened');
    });
    const result = await cli.run({ DATABASE_URL: 'postgres://unused' }, undefined, 'r', 'm');
    expect(result).toEqual({
      code: 2,
      out: 'diet catalog: diets, recipes, menus, and a database URL are required.\n',
    });
    const cliPath = new URL('./diet-catalog-cli.ts', import.meta.url).pathname;
    const child = Bun.spawn(['bun', cliPath], { stderr: 'pipe', stdout: 'pipe' });
    expect(await child.exited).toBe(2);
  });

  it('writes one diet, its recipes, and one menu, and skips what has no food', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    const dir = mkdtempSync(path.join(tmpdir(), 'diet-catalog-'));
    const diets = path.join(dir, 'diets.json');
    const recipes = path.join(dir, 'recipes.json');
    const menus = path.join(dir, 'menus.json');
    writeFileSync(diets, JSON.stringify([{
      slug: 'vegana',
      name: 'Vegana',
      summary: 'Sem animal.',
      body: 'Sem carne.',
      sort: 1,
      limits: {
        excludes: { categories: [], foods: [], except: [] }, maxCarbohydrate: null, maxSodium: null,
      },
    }]));
    const recipe = (digit: number, occasion: string, change: object = {}) => ({
      id: `${String(digit).repeat(8)}-1111-4111-8111-111111111111`,
      slug: `vegana-${occasion}-${digit}`,
      name: `Prato ${digit}`,
      occasion,
      yieldPortions: 1,
      diets: ['vegana'],
      items: [{ namePt: 'Tofu', grams: 300 }, { namePt: 'Espinafre', grams: digit * 100 }],
      steps: [{ text: 'Grelhe o tofu com o espinafre.', minutes: 5 }],
      reviewedBy: 'Maria Souza',
      reviewedOn: '2026-12-24',
      ...change,
    });
    writeFileSync(recipes, JSON.stringify({
      format: 2,
      recipes: [
        recipe(1, 'breakfast'),
        recipe(2, 'meal'),
        recipe(3, 'snack'),
        recipe(4, 'meal', { items: [{ namePt: 'Alimento inexistente', grams: 50 }] }),
        recipe(5, 'snack', { items: [] }),
      ],
    }));
    writeFileSync(menus, JSON.stringify([
      ['rest', 'breakfast', 1], ['rest', 'meal', 2], ['rest', 'snack', 3], ['training', 'meal', 4],
    ].map(([dayKind, occasion, digit]) => ({
      diet: 'vegana', dayKind, occasion, recipeSlug: `vegana-${occasion}-${digit}`,
    }))));
    try {
      await database.query(
        `INSERT INTO foods (id, name_pt, category) VALUES
         ('22222222-2222-4222-8222-222222222222', 'Tofu', 'Outros'),
         ('33333333-3333-4333-8333-333333333333', 'Espinafre', 'Vegetais')`,
      );
      await database.query(
        `INSERT INTO food_nutrients (food_id, nutrient, snapshot, working)
         SELECT f.id, n.nutrient, n.value, n.value FROM foods f
         CROSS JOIN (VALUES ('calories', 100), ('carbohydrate', 2), ('sodium', 10))
           AS n (nutrient, value)`,
      );
      const cli = new DietCatalogCli(() => database, async () => {});
      const result = await cli.run({ DATABASE_URL: 'postgres://unused' }, diets, recipes, menus);
      expect(result.code, result.out).toBe(0);
      expect(JSON.parse(result.out)).toMatchObject({
        diets: 1, recipes: 3, menus: 3, skipped: 2,
      });
      const again = await cli.run({ MIGRATION_DATABASE_URL: 'postgres://unused' }, diets, recipes, menus);
      expect(again.code, again.out).toBe(0);
    } finally {
      rmSync(dir, { recursive: true, force: true });
      await database.close();
    }
  });
});

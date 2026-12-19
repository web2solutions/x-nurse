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
  });

  it('writes one diet, one recipe, and one menu', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    const dir = mkdtempSync(path.join(tmpdir(), 'diet-catalog-'));
    const diets = path.join(dir, 'diets.json');
    const recipes = path.join(dir, 'recipes.json');
    const menus = path.join(dir, 'menus.json');
    writeFileSync(diets, JSON.stringify([{
      slug: 'vegana', name: 'Vegana', summary: 'Sem animal.', body: 'Sem carne.', sort: 1,
    }]));
    writeFileSync(recipes, JSON.stringify([{
      id: '11111111-1111-4111-8111-111111111111',
      slug: 'vegana-meal-1',
      name: 'Tofu',
      occasion: 'meal',
      yieldPortions: 2,
      diets: ['vegana'],
      items: [{ namePt: 'Tofu', grams: 100 }],
      steps: ['Cozinhe.'],
    }]));
    writeFileSync(menus, JSON.stringify([{
      diet: 'vegana', dayKind: 'rest', occasion: 'meal', recipeSlug: 'vegana-meal-1',
    }]));
    try {
      await database.query(
        `INSERT INTO foods (id, name_pt, category) VALUES
         ('22222222-2222-4222-8222-222222222222', 'Tofu', 'Outros')`,
      );
      const cli = new DietCatalogCli(() => database, async () => {});
      const result = await cli.run({ DATABASE_URL: 'postgres://unused' }, diets, recipes, menus);
      expect(result.code, result.out).toBe(0);
      expect(JSON.parse(result.out)).toMatchObject({
        diets: 1, recipes: 1, menus: 1, skipped: 0,
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
      await database.close();
    }
  });
});

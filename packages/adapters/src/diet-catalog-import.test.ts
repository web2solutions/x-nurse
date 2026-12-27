import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  afterEach, beforeEach, describe, expect, it,
} from 'bun:test';
import type { Sequelize } from 'sequelize';
import DietCatalogImport, { type DietCatalogReport } from './diet-catalog-import';
import { dryRunDatabase } from './dry-run-database';
import { migrateUp, migrationsDirectory } from './migrate';

const free = {
  excludes: { categories: [], foods: [], except: [] }, maxCarbohydrate: null, maxSodium: null,
};
const page = (slug: string, sort: number): object => ({
  slug, name: slug, summary: 'Resumo.', body: 'Texto.', sort, limits: free,
});
const diets = [page('vegana', 1), page('dash', 2)];

const dish = (digit: string, change: object = {}) => ({
  id: `${digit.repeat(8)}-1111-4111-8111-111111111111`,
  slug: `prato-${digit}`,
  name: `Prato ${digit}`,
  occasion: 'meal',
  yieldPortions: 1,
  diets: ['vegana', 'dash'],
  items: [
    { namePt: 'Tofu', grams: 300 },
    { namePt: 'Espinafre', grams: Number(digit) * 100 },
  ],
  steps: [{ text: 'Grelhe o tofu.', minutes: 8 }, { text: 'Junte o espinafre.', minutes: null }],
  reviewedBy: 'Maria Souza',
  reviewedOn: '2026-12-24',
  ...change,
});

const menu = (slug: string, occasion = 'meal'): object => ({
  diet: 'vegana', dayKind: 'rest', occasion, recipeSlug: slug,
});

describe('diet catalog import (029/T-022)', () => {
  let database: Sequelize;
  let dir: string;

  const run = async (
    recipes: unknown,
    menus: object[] = [],
    pages: object[] = diets,
  ): Promise<DietCatalogReport> => {
    const files = {
      diets: path.join(dir, 'diets.json'),
      recipes: path.join(dir, 'recipes.json'),
      menus: path.join(dir, 'menus.json'),
    };
    writeFileSync(files.diets, JSON.stringify(pages));
    writeFileSync(files.recipes, JSON.stringify(recipes));
    writeFileSync(files.menus, JSON.stringify(menus));
    return new DietCatalogImport(database).apply(files);
  };

  const reviewed = (...recipes: object[]): object => ({ format: 2, recipes });

  /** Everything the importer writes. */
  const stored = async (): Promise<unknown> => {
    const [rows] = await database.query(
      `SELECT (SELECT json_agg(p ORDER BY slug) FROM diet_pages p) AS pages,
              (SELECT json_agg(r ORDER BY slug) FROM catalog_recipes r) AS recipes,
              (SELECT json_agg(i ORDER BY recipe_id, position) FROM catalog_recipe_items i) AS items,
              (SELECT json_agg(d ORDER BY recipe_id, diet_slug) FROM catalog_recipe_diets d) AS tags,
              (SELECT json_agg(m ORDER BY diet_slug, day_kind, occasion) FROM diet_menus m) AS menus`,
    );
    return rows[0];
  };

  const listed = async (): Promise<string[]> => {
    const [rows] = await database.query(
      'SELECT slug FROM catalog_recipes WHERE retired = false ORDER BY slug',
    );
    return (rows as { slug: string }[]).map(({ slug }) => slug);
  };

  beforeEach(async () => {
    dir = mkdtempSync(path.join(tmpdir(), 'diet-import-'));
    database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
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
  }, 60_000);

  afterEach(async () => {
    rmSync(dir, { recursive: true, force: true });
    await database.close();
  });

  it('029/AC-033.1 stores who reviewed a recipe and its timed steps', async () => {
    expect(await run(reviewed(dish('1')))).toEqual({
      diets: 2,
      recipes: 1,
      menus: 0,
      skipped: 0,
      retired: 0,
      refused: [],
      refusedMenus: [],
      differences: [],
    });
    const [rows] = await database.query(
      'SELECT reviewed_by, reviewed_on::text AS reviewed_on, steps::text FROM catalog_recipes',
    );
    const [row] = rows as { reviewed_by: string; reviewed_on: string; steps: string }[];
    expect(row).toMatchObject({ reviewed_by: 'Maria Souza', reviewed_on: '2026-12-24' });
    expect(JSON.parse(row!.steps)).toEqual(dish('1').steps);
  });

  it('retires a recipe that left the file, and lists it again when it returns', async () => {
    await run(reviewed(dish('1'), dish('2')), [menu('prato-2')]);
    expect(await run(reviewed(dish('1')))).toMatchObject({ recipes: 1, retired: 1 });
    expect(await listed()).toEqual(['prato-1']);
    const [kept] = await database.query('SELECT count(*)::int AS n FROM catalog_recipe_items');
    expect(kept).toEqual([{ n: 4 }]);
    expect(await run(reviewed(dish('1'), dish('2')))).toMatchObject({ recipes: 2, retired: 0 });
    expect(await listed()).toEqual(['prato-1', 'prato-2']);
  });

  it('changes nothing on a second run', async () => {
    await run(reviewed(dish('1'), dish('2')));
    const before = await stored();
    expect(await run(reviewed(dish('1'), dish('2')))).toMatchObject({ recipes: 2, retired: 0 });
    expect(await stored()).toEqual(before);
  });

  it('029/AC-034.1 does not publish a recipe below the minimum, and names it', async () => {
    const small = dish('2', { yieldPortions: 4 });
    expect(await run(reviewed(dish('1'), small))).toMatchObject({
      recipes: 1,
      skipped: 1,
      refused: [{ slug: 'prato-2', reason: 'energy', detail: '125 of 250 kcal' }],
    });
    expect(await listed()).toEqual(['prato-1']);
  });

  it('029/AC-033.1 never publishes a draft, even one published before', async () => {
    await run(reviewed(dish('1'), dish('2')));
    const draft = dish('2', { reviewedBy: null, reviewedOn: null });
    expect(await run(reviewed(dish('1'), draft))).toMatchObject({
      recipes: 1, retired: 1, refused: [{ slug: 'prato-2', reason: 'review' }],
    });
    expect(await listed()).toEqual(['prato-1']);
  });

  it('refuses a file that leaves a diet with no recipe, and writes nothing', async () => {
    await run(reviewed(dish('1')));
    const before = await stored();
    const draft = dish('1', { reviewedBy: null, reviewedOn: null });
    await expect(run(reviewed(draft))).rejects.toThrow(
      'no recipe left for vegana, dash.\nprato-1: review (no person reviewed it)',
    );
    await expect(run(reviewed(dish('2', { diets: ['dash'] })))).rejects.toThrow('vegana');
    await expect(run(reviewed())).rejects.toThrow('vegana, dash');
    // A dish that was never published. One that members see stays (037, section 10).
    await expect(run(reviewed(dish('3')), [], [{ ...page('vegana', 1), limits: undefined }]))
      .rejects.toThrow('vegana: no limits');
    expect(await stored()).toEqual(before);
  });

  it('writes nothing when a later write fails', async () => {
    await run(reviewed(dish('1')));
    const before = await stored();
    // The day kind is refused by the last table, after every other write.
    const day = ['breakfast', 'meal', 'snack'].map((occasion, index) => dish(`${index + 1}`, {
      occasion, slug: `prato-${occasion}`,
    }));
    const late = day.map(({ slug, occasion }) => ({
      ...menu(slug, occasion as string), dayKind: 'feriado',
    }));
    await expect(run(
      reviewed(...day),
      late,
      [{ ...page('vegana', 1), name: 'Outro nome' }, page('dash', 2)],
    )).rejects.toThrow();
    expect(await stored()).toEqual(before);
  });

  it('029/AC-042.1 publishes only the menu days that pass', async () => {
    const day = ['breakfast', 'meal', 'snack'].map((occasion, index) => dish(`${index + 1}`, {
      occasion, slug: `prato-${occasion}`,
    }));
    const rows = day.map(({ slug, occasion }) => menu(slug, occasion as string));
    const low = { ...menu('prato-meal'), dayKind: 'training' };
    expect(await run(reviewed(...day), [...rows, low])).toMatchObject({
      menus: 3, refusedMenus: [{ diet: 'vegana', dayKind: 'training', reason: 'energy' }],
    });
    const [kinds] = await database.query('SELECT DISTINCT day_kind FROM diet_menus');
    expect(kinds).toEqual([{ day_kind: 'rest' }]);
  });

  it('refuses a plain list, which carries no review', async () => {
    await run(reviewed(dish('1')));
    const before = await stored();
    await expect(run([dish('1')])).rejects.toThrow('not format 2');
    expect(await stored()).toEqual(before);
  });

  it('does not publish a recipe without food, and names it', async () => {
    expect(await run(reviewed(dish('1'), dish('2', { items: [] })))).toMatchObject({
      recipes: 1, skipped: 1, refused: [{ slug: 'prato-2', reason: 'food' }],
    });
  });
});

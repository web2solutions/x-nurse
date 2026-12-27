import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  afterAll, beforeAll, beforeEach, describe, expect, it,
} from 'bun:test';
import { RecipeReview, type RecipeReviewDetail, type RecipeReviewOutcome } from '@x-nurse/application';
import type { QueryInterface, Sequelize } from 'sequelize';
import DietCatalogImport, { type DietCatalogReport } from './diet-catalog-import';
import { dryRunDatabase } from './dry-run-database';
import { migrateUp, migrationsDirectory } from './migrate';
import PostgresDietStore from './postgres-diet-store';
import PostgresRecipeReviewStore from './postgres-recipe-review-store';

const editor = '44444444-4444-4444-8444-444444444444';
const other = '55555555-5555-4555-8555-555555555555';
const occasions = ['breakfast', 'meal', 'snack', 'dessert', 'pre-training', 'post-training'];
const idOf = (digit: string) => `${digit.repeat(8)}-1111-4111-8111-111111111111`;

const free = {
  excludes: { categories: [], foods: [], except: [] }, maxCarbohydrate: null, maxSodium: null,
};
const diets = [['vegana', 1], ['dash', 2]].map(([slug, sort]) => ({
  slug, name: slug, summary: 'Resumo.', body: 'Texto.', sort, limits: free,
}));

/** Each digit is another proportion, so no dish repeats another one. */
const dish = (digit: string, change: object = {}) => ({
  id: idOf(digit),
  slug: `prato-${digit}`,
  name: `Prato ${digit}`,
  occasion: 'meal',
  yieldPortions: 1,
  diets: ['vegana'],
  items: [
    { namePt: 'Tofu', grams: 300 },
    { namePt: 'Espinafre', grams: Number(digit) * 40 },
  ],
  steps: [{ text: 'Grelhe o tofu.', minutes: 8 }, { text: 'Junte o espinafre.', minutes: null }],
  reviewedBy: 'Maria Souza',
  reviewedOn: '2026-12-24',
  review: 'bulk',
  ...change,
});

const day = occasions.map((occasion, index) => dish(String(index + 1), { occasion }));
const menu = occasions.map((occasion, index) => ({
  diet: 'vegana', dayKind: 'rest', occasion, recipeSlug: `prato-${index + 1}`,
}));
const spare = dish('7');
const dash = dish('8', { diets: ['dash'] });
const catalog = [...day, spare, dash];

describe('the recipe review on Postgres (037)', () => {
  let database: Sequelize;
  let dir: string;
  let review: RecipeReview;
  let refreshed: string[];
  let later: number;

  const run = async (
    recipes: object[] = catalog,
    menus: object[] = menu,
    pages: object[] = diets,
  ): Promise<DietCatalogReport> => {
    const files = {
      diets: path.join(dir, 'diets.json'),
      recipes: path.join(dir, 'recipes.json'),
      menus: path.join(dir, 'menus.json'),
    };
    writeFileSync(files.diets, JSON.stringify(pages));
    writeFileSync(files.recipes, JSON.stringify({ format: 2, recipes }));
    writeFileSync(files.menus, JSON.stringify(menus));
    return new DietCatalogImport(database).apply(files);
  };

  const as = (operatorId = editor, roles = ['catalog editor']) => (
    { operatorId, roles, origin: 'test' }
  );

  const value = <T>(outcome: RecipeReviewOutcome<T>): T => {
    expect(outcome.status).toBe('ok');
    return (outcome as Extract<typeof outcome, { status: 'ok' }>).value;
  };

  const read = async (digit: string): Promise<RecipeReviewDetail> => (
    value(await review.read(as(), idOf(digit)))
  );

  const decide = async (
    digit: string,
    decision: 'approve' | 'correct' | 'refuse',
    replacements: { diet: string; dayKind: string; recipeId: string }[] = [],
  ) => review.decide(as(), idOf(digit), {
    revision: (await read(digit)).revision,
    decision,
    note: decision === 'approve' ? undefined : 'Falta dizer o tempo.',
    replacements,
  });

  const rows = async <T>(sql: string): Promise<T[]> => (await database.query(sql))[0] as T[];

  const listed = async (): Promise<string[]> => (
    await rows<{ slug: string }>('SELECT slug FROM catalog_recipes WHERE NOT retired ORDER BY slug')
  ).map(({ slug }) => slug);

  const mealOfMenu = async (): Promise<string | undefined> => (await rows<{ slug: string }>(
    `SELECT r.slug FROM diet_menus m JOIN catalog_recipes r ON r.id = m.recipe_id
     WHERE m.occasion = 'meal'`,
  ))[0]?.slug;

  beforeAll(async () => {
    dir = mkdtempSync(path.join(tmpdir(), 'recipe-review-'));
    database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
  }, 120_000);

  beforeEach(async () => {
    await database.query(
      `TRUNCATE operators, foods, diet_pages, catalog_recipes, recipe_versions, recipe_reviews,
         audit_events CASCADE`,
    );
    await database.query(
      `INSERT INTO operators (id, email, password_hash, roles) VALUES
         ('${editor}', 'editor@example.com', 'x', ARRAY['catalog editor']),
         ('${other}', 'other@example.com', 'x', ARRAY['super admin'])`,
    );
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
    refreshed = [];
    later = 0;
    review = new RecipeReview(
      new PostgresRecipeReviewStore(database),
      { now: () => new Date(Date.now() + later) },
      { next: () => crypto.randomUUID() },
      {
        confirm: async (scope) => {
          refreshed.push(scope);
          return 'confirmed';
        },
      },
    );
  });

  afterAll(async () => {
    rmSync(dir, { recursive: true, force: true });
    await database.close();
  });

  it('037/AC-018.1 follows the file, and a second run changes nothing', async () => {
    const files = [...catalog.slice(0, 7), { ...dash, review: 'one-by-one' }];
    expect(await run(files)).toMatchObject({ recipes: 8, menus: 6, differences: [] });
    const { counts } = value(await review.list(as(), {}));
    expect(counts.filter(({ count }) => count > 0)).toEqual([
      { state: 'reread', count: 7 }, { state: 'approved', count: 1 },
    ]);
    const before = await rows('SELECT * FROM recipe_reviews ORDER BY slug');
    await run(files);
    expect(await rows('SELECT * FROM recipe_reviews ORDER BY slug')).toEqual(before);
  });

  it('037/AC-002.2 keeps a recipe that breaks a rule, with the rule', async () => {
    const report = await run([
      ...catalog,
      dish('9', { yieldPortions: 9 }),
      dish('0', { items: [{ namePt: 'Quiabo', grams: 900 }], notes: ['Olhe o quiabo.'] }),
    ]);
    expect(report.refused).toHaveLength(2);
    expect(await read('9')).toMatchObject({
      state: 'blocked', published: false, broken: { reason: 'energy' },
    });
    expect(await read('0')).toMatchObject({
      state: 'blocked', broken: { reason: 'food', detail: 'Quiabo' }, notes: ['Olhe o quiabo.'],
    });
    expect(await decide('9', 'approve')).toMatchObject({ status: 'refused', code: 'rule' });
    expect(await listed()).not.toContain('prato-9');
    // The food arrives in the catalog, and the recipe is published by the file.
    await database.query(
      `INSERT INTO foods (id, name_pt, category)
       VALUES ('66666666-6666-4666-8666-666666666666', 'Quiabo', 'Vegetais')`,
    );
    await database.query(
      `INSERT INTO food_nutrients (food_id, nutrient, snapshot, working)
       VALUES ('66666666-6666-4666-8666-666666666666', 'calories', 100, 100)`,
    );
    await run([...catalog, dish('0', {
      items: [{ namePt: 'Quiabo', grams: 900 }],
      steps: [{ text: 'Asse o quiabo.', minutes: 5 }],
    })]);
    expect((await read('0')).state).toBe('reread');
    // The food leaves the catalog again. The recipe stays, as a point to look at (section 10).
    await database.query("UPDATE foods SET retired = true WHERE name_pt = 'Quiabo'");
    await run([...catalog, dish('0', {
      items: [{ namePt: 'Quiabo', grams: 900 }],
      steps: [{ text: 'Asse o quiabo.', minutes: 5 }],
    })]);
    expect(await read('0')).toMatchObject({
      state: 'reread', published: true, broken: { reason: 'food', detail: 'Quiabo' },
    });
    expect(await listed()).toContain('prato-0');
    expect(await decide('0', 'approve')).toMatchObject({ status: 'refused', code: 'rule' });
  });

  it('037/AC-016.1 saves a decision only for what was on the screen', async () => {
    await run();
    const { revision } = await read('7');
    expect((await decide('7', 'refuse')).status).toBe('ok');
    expect(await review.decide(as(other), idOf('7'), { revision, decision: 'approve' }))
      .toEqual({ status: 'conflict', code: 'changed' });
    expect(await listed()).not.toContain('prato-7');
    expect(refreshed).toEqual(['catalog']);
  });

  it('037/AC-009.1 undoes the last decision, once, in time, for who took it', async () => {
    await run();
    const saved = value(await decide('7', 'correct'));
    expect((await review.undo(as(other), idOf('7'), saved.revision)).status).toBe('conflict');
    later = 16_000;
    expect((await review.undo(as(), idOf('7'), saved.revision)).status).toBe('conflict');
    later = 14_000;
    const undone = value(await review.undo(as(), idOf('7'), saved.revision));
    later = 0;
    expect(undone.state).toBe('reread');
    expect(await listed()).toContain('prato-7');
    expect((await review.undo(as(), idOf('7'), undone.revision)).status).toBe('conflict');
    const { history } = await read('7');
    expect(history.map(({ kind, undone: gone, operator }) => [kind, gone, operator])).toEqual([
      ['undo', false, 'editor@example.com'],
      ['correct', true, 'editor@example.com'],
      ['arrived', false, null],
    ]);
    // An undone decision does not count for the import.
    expect(await run([...day, dash])).toMatchObject({ retired: 1 });
  });

  it('037/FR-009 a refusal is not undone, and an approval of it is', async () => {
    await run();
    // A refusal asked for a confirmation. Approving brings the recipe back.
    const refused = value(await decide('7', 'refuse'));
    expect((await review.undo(as(), idOf('7'), refused.revision)).status).toBe('conflict');
    value(await decide('7', 'approve'));
    const taken = value(await review.undo(as(), idOf('7'), refused.revision + 1));
    expect(taken.state).toBe('refused');
  });

  it('037/AC-011.1 puts another dish in the menu, keeps it, and gives the place back', async () => {
    await run();
    const impact = value(await review.impact(as(), idOf('2')));
    expect(impact.days.map(({ occasion, options }) => [occasion, options.map(({ id }) => id)]))
      .toEqual([['meal', [idOf('7')]]]);
    const wrong = { diet: 'vegana', dayKind: 'rest', recipeId: idOf('8') };
    expect(await decide('2', 'refuse', [wrong]))
      .toMatchObject({ status: 'refused', code: 'replacement' });
    value(await decide('2', 'refuse', [{ ...wrong, recipeId: idOf('7') }]));
    expect(await mealOfMenu()).toBe('prato-7');
    await run();
    expect(await mealOfMenu()).toBe('prato-7');
    const back = value(await decide('2', 'approve'));
    expect(await mealOfMenu()).toBe('prato-2');
    expect(await rows('SELECT 1 FROM diet_menu_replacements')).toHaveLength(0);
    // Undoing that approval gives the place to the other dish again.
    value(await review.undo(as(), idOf('2'), back.revision));
    expect(await mealOfMenu()).toBe('prato-7');
    await decide('2', 'approve');
    expect(await mealOfMenu()).toBe('prato-2');
    // Without a choice, the place waits for the dish.
    await decide('2', 'refuse');
    expect(await run()).toMatchObject({ menus: 6, refusedMenus: [] });
    expect(await mealOfMenu()).toBe('prato-2');
    expect(await listed()).not.toContain('prato-2');
  });

  it('037/FR-011 keeps the chosen dish while its day cannot be offered', async () => {
    const broken = [...menu.slice(0, -1), { ...menu.at(-1)!, recipeSlug: 'prato-que-saiu' }];
    await run();
    value(await decide('2', 'refuse', [{ diet: 'vegana', dayKind: 'rest', recipeId: idOf('7') }]));
    expect(await run(catalog, broken)).toMatchObject({ menus: 0 });
    expect(await mealOfMenu()).toBeUndefined();
    await run();
    expect(await mealOfMenu()).toBe('prato-7');
    // The chosen dish leaves for a time, and the refused one keeps the place meanwhile.
    await run([...day, dash]);
    expect(await mealOfMenu()).toBe('prato-2');
    await run();
    expect(await mealOfMenu()).toBe('prato-7');
    // The choice ends with the refusal.
    await run(catalog, broken);
    value(await decide('2', 'approve'));
    await run();
    expect(await mealOfMenu()).toBe('prato-2');
    expect(await rows('SELECT 1 FROM diet_menu_replacements')).toHaveLength(0);
  });

  it('037/FR-009 undoes to a version whose food left the catalog', async () => {
    await database.query(
      `INSERT INTO foods (id, name_pt, category)
       VALUES ('66666666-6666-4666-8666-666666666666', 'Quiabo', 'Vegetais')`,
    );
    await database.query(
      `INSERT INTO food_nutrients (food_id, nutrient, snapshot, working)
       VALUES ('66666666-6666-4666-8666-666666666666', 'calories', 100, 100)`,
    );
    const first = dish('0', {
      items: [{ namePt: 'Quiabo', grams: 900 }],
      steps: [{ text: 'Asse o quiabo.', minutes: 5 }],
    });
    await run([...catalog, first]);
    value(await decide('0', 'approve'));
    await database.query("UPDATE foods SET retired = true WHERE name_pt = 'Quiabo'");
    const foodOf = async () => (await rows<{ food_name: string }>(
      `SELECT food_name FROM catalog_recipe_items WHERE recipe_id = '${idOf('0')}'`,
    )).map((row) => row.food_name);
    await run([...catalog, dish('0', { items: [{ namePt: 'Tofu', grams: 500 }], steps: [{ text: 'Asse o tofu.', minutes: 5 }] })]);
    expect(await foodOf()).toEqual(['Quiabo']);
    const saved = value(await decide('0', 'approve'));
    expect(await foodOf()).toEqual(['Tofu']);
    expect(value(await review.undo(as(), idOf('0'), saved.revision)).state).toBe('waiting');
    expect(await foodOf()).toEqual(['Quiabo']);
    expect(await listed()).toContain('prato-0');
  });

  it('037 section 10 keeps a menu day when a food of it leaves the catalog', async () => {
    await run();
    await database.query("UPDATE foods SET retired = true WHERE name_pt = 'Espinafre'");
    expect(await run()).toMatchObject({ recipes: 8, menus: 6, refusedMenus: [] });
    expect(await mealOfMenu()).toBe('prato-2');
    // What a member reads still has its energy, so the day is served.
    const seen = await new PostgresDietStore(database).menus(randomUUID(), 'vegana');
    expect(seen).toHaveLength(6);
    expect(seen.every(({ recipe }) => recipe.calories !== null)).toBe(true);
    expect(await read('2')).toMatchObject({
      state: 'reread', published: true, broken: { reason: 'food', detail: 'Espinafre' },
    });
    // The refusal of a dish of that day still offers another one.
    const impact = value(await review.impact(as(), idOf('2')));
    expect(impact.days[0]?.options.map(({ id }) => id)).toEqual([idOf('7')]);
  });

  it('037 section 10 keeps a published recipe when the limits of its diet change', async () => {
    await run();
    const strict = diets.map((one) => ({ ...one, limits: { ...free, maxCarbohydrate: 1 } }));
    expect(await run([...catalog, dish('9')], menu, strict)).toMatchObject({ recipes: 8, menus: 6 });
    expect(await read('7')).toMatchObject({
      state: 'reread', published: true, broken: { reason: 'diet' },
    });
    expect(await decide('7', 'approve')).toMatchObject({ status: 'refused', code: 'rule' });
    // One that members never saw waits.
    expect(await read('9')).toMatchObject({ state: 'blocked', published: false });
    expect(await listed()).toContain('prato-7');
    expect(await listed()).not.toContain('prato-9');
  });

  it('037 section 10 shows the old version while the new one of the file breaks a rule', async () => {
    await run();
    const tofu = async () => (await rows<{ grams: string }>(
      `SELECT grams FROM catalog_recipe_items WHERE recipe_id = '${idOf('7')}' AND position = 1`,
    )).map(({ grams }) => Number(grams));
    const strict = diets.map((one) => ({ ...one, limits: { ...free, maxCarbohydrate: 1 } }));
    const changed = dish('7', {
      items: [{ namePt: 'Tofu', grams: 320 }, { namePt: 'Espinafre', grams: 280 }],
    });
    const files = [...day, dash, changed];
    expect(await run(files, menu, strict)).toMatchObject({ recipes: 8, menus: 6, retired: 0 });
    expect(await read('7')).toMatchObject({ state: 'blocked', published: true });
    expect(await listed()).toContain('prato-7');
    expect(await tofu()).toEqual([300]);
    // The rule lets the new version in again.
    await run(files);
    expect(await read('7')).toMatchObject({ state: 'reread', published: true });
    expect(await tofu()).toEqual([320]);
  });

  it('037/AC-012.1 does not leave a diet without a recipe', async () => {
    await run();
    expect(await decide('8', 'refuse'))
      .toEqual({ status: 'refused', code: 'last_of_diet', details: ['dash'] });
    expect(await listed()).toContain('prato-8');
  });

  it('037/AC-017.2 shows members the approved grams until the new ones are approved', async () => {
    await run();
    await decide('7', 'approve');
    const grams = async () => (await rows<{ grams: string }>(
      `SELECT grams FROM catalog_recipe_items WHERE recipe_id = '${idOf('7')}' AND position = 1`,
    )).map((row) => Number(row.grams));
    const changed = dish('7', {
      items: [{ namePt: 'Tofu', grams: 320 }, { namePt: 'Espinafre', grams: 280 }],
    });
    const report = await run([...day, dash, changed]);
    expect(report.differences).toEqual([{ slug: 'prato-7', state: 'waiting', asked: 'reread' }]);
    expect(await grams()).toEqual([300]);
    expect((await read('7')).differences).toEqual([
      {
        part: 'food', of: 'Tofu', before: '300', after: '320',
      },
    ]);
    await decide('7', 'approve');
    expect(await grams()).toEqual([320]);
    expect((await read('7')).differences).toEqual([]);
  });

  it('037/AC-019.1 keeps what an operator approved after it left the file', async () => {
    await run();
    await decide('7', 'approve');
    expect(await run([...day, dash])).toMatchObject({
      recipes: 8, retired: 0, differences: [{ slug: 'prato-7', state: 'approved', asked: 'retired' }],
    });
    expect(await listed()).toContain('prato-7');
  });

  it('037/AC-027.1 and 037/AC-027.2 keep an edited preparation through the import', async () => {
    await run();
    const steps = [{ text: 'Asse o tofu com o espinafre.', minutes: 20 }];
    const memberSteps = async () => (await rows<{ steps: string }>(
      `SELECT steps::text AS steps FROM catalog_recipes WHERE id = '${idOf('7')}'`,
    ))[0]!.steps;
    const first = await read('7');
    expect((await review.prepare(as(), idOf('7'), {
      revision: first.revision, steps: first.content.steps, approve: false,
    })).status).toBe('invalid');
    const waiting = value(await review.prepare(as(), idOf('7'), {
      revision: first.revision, steps, approve: false,
    }));
    expect(waiting.state).toBe('waiting');
    expect(await memberSteps()).toContain('Grelhe');
    expect(await read('7')).toMatchObject({ writtenBy: 'editor@example.com', published: true });
    // Nothing was decided, so there is nothing to undo.
    expect((await review.undo(as(), idOf('7'), waiting.revision)).status).toBe('conflict');
    expect(await review.prepare(as(), idOf('7'), {
      revision: waiting.revision, steps: [{ text: 'Asse o tofu.', minutes: null }], approve: true,
    })).toMatchObject({ status: 'refused', code: 'rule', details: ['steps', 'Espinafre'] });
    value(await review.prepare(as(), idOf('7'), {
      revision: waiting.revision, steps, approve: true,
    }));
    expect(await memberSteps()).toContain('Asse');
    await run();
    expect(await memberSteps()).toContain('Asse');
    expect((await read('7')).state).toBe('approved');
  });

  it('037/AC-015.1 audits the decision and the menu dish, before and after', async () => {
    await run();
    await decide('2', 'refuse', [{ diet: 'vegana', dayKind: 'rest', recipeId: idOf('7') }]);
    const audit = await rows<{ target: string; before_values: unknown; after_values: unknown }>(
      `SELECT target, before_values, after_values FROM audit_events
       WHERE after_values IS NOT NULL ORDER BY target`,
    );
    expect(audit.map(({ target }) => target))
      .toEqual(['menu:vegana:rest:meal', 'recipe:prato-2:refuse']);
    const text = JSON.stringify(audit);
    ['prato-7', 'refused', 'reread'].forEach((word) => expect(text).toContain(word));
  });

  it('037/FR-001 and 037/FR-022 give no one else the review', async () => {
    await run();
    expect(await review.list(as(editor, ['support']), {})).toEqual({ status: 'denied' });
    const tables = ['recipe_versions', 'recipe_reviews', 'recipe_decisions', 'diet_menu_replacements'];
    const open = await rows(
      `SELECT r, t FROM unnest(ARRAY['app_customer', 'app_public']) r,
              unnest(ARRAY['${tables.join("', '")}']) t WHERE has_table_privilege(r, t, 'SELECT')`,
    );
    expect(open).toEqual([]);
    // The values of the foods in a dish are for members, and for nobody without a role.
    expect(await rows(
      `SELECT r FROM unnest(ARRAY['app_customer', 'app_public', 'app_operator']) r
       WHERE has_function_privilege(r, 'catalog_dish_foods(uuid[])', 'EXECUTE')`,
    )).toEqual([{ r: 'app_customer' }]);
  });

  it('037/T-003 fills the review from the stored recipes, and goes back', async () => {
    await run();
    const context = { context: database.getQueryInterface() };
    const migration = createRequire(import.meta.url)('../migrations/20270106100000-recipe-review.cjs') as {
      up(input: { context: QueryInterface }): Promise<void>;
      down(input: { context: QueryInterface }): Promise<void>;
    };
    const versions = () => rows('SELECT id, fingerprint FROM recipe_versions ORDER BY id');
    const before = await versions();
    await database.query(`UPDATE catalog_recipes SET retired = true WHERE id = '${idOf('7')}'`);
    value(await decide('7', 'approve'));
    await expect(migration.down(context)).rejects.toThrow('Operators already reviewed recipes.');
    await database.query('TRUNCATE recipe_decisions');
    await migration.down(context);
    await migration.up(context);
    expect(await versions()).toEqual(before);
    expect((await read('7')).state).toBe('retired');
    expect(await read('8')).toMatchObject({ state: 'reread', published: true });
  });
});

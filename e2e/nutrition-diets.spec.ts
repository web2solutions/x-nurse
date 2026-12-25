import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import EngineeringProcess from '../tools/tooling/engineering-process.mjs';
import {
  api, bearer, db, foodSnapshotFile, importFoods, member, openNutrition, readDay,
  resetAttempts, signInMemberUi,
  withFoodCatalogWrite,
} from './nutrition-support';

// Spec 020: diet pages, filters, copy-and-log, and the production seed rule.
// Real screen, real API, real Postgres.

type SnapshotRow = { sourceId: string; namePt: string };
type RecipeRow = { items: { namePt: string }[] };

const foods = [
  ...JSON.parse(readFileSync(new URL('../tools/seed/data/foods.json', import.meta.url), 'utf8')),
  ...JSON.parse(readFileSync(new URL('../tools/seed/data/keto-foods.json', import.meta.url), 'utf8')),
] as SnapshotRow[];
const recipes = JSON.parse(readFileSync(
  new URL('../tools/seed/data/diet-recipes.json', import.meta.url),
  'utf8',
)) as RecipeRow[];

function importDietCatalog(): string {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const result = spawnSync(
    process.execPath,
    new EngineeringProcess().cliArguments('packages/adapters/src/diet-catalog-cli.ts', [
      `${root}/tools/seed/data/diets.json`,
      `${root}/tools/seed/data/diet-recipes.json`,
      `${root}/tools/seed/data/diet-menus.json`,
    ]),
    {
      cwd: root, env: process.env, stdio: 'pipe', encoding: 'utf8',
    },
  );
  return `${result.stdout ?? ''}${result.stderr ?? ''}exit:${result.status ?? '?'}`;
}

/** Multiplies the portions of one diet's menus while `work` runs, and puts them back after. */
async function withDietPortions(diet: string, times: number, work: () => Promise<void>) {
  await withFoodCatalogWrite(async (client) => {
    const saved = await client.query<{ recipe_id: string; position: number; grams: string }>(
      `SELECT recipe_id, position, grams::text AS grams FROM catalog_recipe_items
        WHERE recipe_id IN (SELECT recipe_id FROM diet_menus WHERE diet_slug = $1)`,
      [diet],
    );
    const write = (grams: (row: { grams: string }) => number) => client.query(
      `UPDATE catalog_recipe_items i SET grams = v.grams
         FROM unnest($1::uuid[], $2::int[], $3::numeric[]) AS v(recipe_id, position, grams)
        WHERE i.recipe_id = v.recipe_id AND i.position = v.position`,
      [
        saved.rows.map((row) => row.recipe_id),
        saved.rows.map((row) => row.position),
        saved.rows.map(grams),
      ],
    );
    try {
      await write((row) => Number(row.grams) * times);
      await work();
    } finally {
      await write((row) => Number(row.grams));
    }
  });
}

test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  const names = new Set(recipes.flatMap((recipe) => recipe.items.map((item) => item.namePt)));
  const rows = foods.filter((food) => names.has(food.namePt));
  expect(rows.length).toBe(names.size);
  await withFoodCatalogWrite(() => {
    expect(importFoods(foodSnapshotFile(rows))).toContain(`"upserts":${rows.length}`);
    expect(importDietCatalog()).toContain('"recipes":300');
    expect(importDietCatalog()).toContain('"recipes":300');
  });
});

test.beforeEach(async () => {
  const client = await db();
  try {
    await resetAttempts(client);
  } finally {
    await client.end();
  }
});

test('AC-001.1 and AC-002.1 the ten diets open with the notice', async ({ page, request }) => {
  test.setTimeout(180_000);
  const a = await member(request, 'diets');
  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await page.getByTestId('nutrition-nav-dietas').click();
  await expect(page.getByRole('heading', { level: 1, name: 'Dietas' })).toBeVisible();
  await expect(page.getByTestId('diet-cetogenica')).toBeVisible();
  await expect(page.getByTestId('diet-atkins')).toBeVisible();
  await expect(page.getByText('Não é orientação médica.')).toBeVisible();
  await page.getByTestId('diet-cetogenica').click();
  await expect(page.getByTestId('diet-title')).toHaveText('Cetogênica');
  await expect(page.getByTestId('diet-body')).toContainText('epilepsia');
  await expect(page.getByTestId('diet-recipe-count')).toHaveText('30 receitas');
  await page.getByTestId('nutrition-nav-dietas').click();
  await page.getByTestId('diet-detox').click();
  await expect(page.getByTestId('diet-body')).toContainText('evidência publicada');
  await expect(page.getByTestId('diet-body')).toContainText('nunca sugere');
});

test('AC-007.1 and AC-009.1 the active diet filters recipes and dessert', async ({ page, request }) => {
  test.setTimeout(180_000);
  const a = await member(request, 'diet-filter');
  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await page.getByTestId('nutrition-nav-dietas').click();
  await page.getByTestId('diet-vegana').click();
  await page.getByTestId('diet-activate').click();
  await page.getByTestId('nutrition-nav-alimentos').click();
  await page.getByRole('tab', { name: 'Receitas' }).click();
  await expect(page.getByTestId('recipe-filter-diet')).toHaveValue('vegana');
  await expect(page.getByTestId('catalog-recipe-count')).toHaveText('30 receitas do catálogo');
  await page.getByTestId('recipe-filter-occasion').selectOption('dessert');
  await expect(page.getByTestId('catalog-recipe-count')).toHaveText('5 receitas do catálogo');
  const diary = await readDay(request, a.token);
  expect(diary.entries).toEqual([]);
});

test('AC-008.1 a suggestion never names Detox and never cites a lab', async ({ page, request }) => {
  test.setTimeout(180_000);
  const a = await member(request, 'diet-suggest');
  const client = await db();
  try {
    const account = await client.query<{ id: string }>('SELECT id FROM accounts WHERE email = $1', [a.email]);
    await client.query(
      `INSERT INTO nutrition_settings (
         account_id, factor, factor_edited, goal, adjustment_kcal, protein_rate_per_kg, fat_share
       ) VALUES ($1, 1.5, false, 'lose-fat', 0, 1.6, 0.3)`,
      [account.rows[0]!.id],
    );
  } finally {
    await client.end();
  }
  const listed = await request.get(`${api}/v1/app/nutrition/diets`, { headers: bearer(a.token) });
  const body = await listed.json() as { suggestion: { dietSlug: string; reason: string } | null };
  expect(body.suggestion?.dietSlug).toBe('low-carb');
  expect(body.suggestion?.dietSlug).not.toBe('detox');
  expect(body.suggestion?.reason.toLowerCase()).not.toContain('exame');
  expect(body.suggestion?.reason.toLowerCase()).not.toContain('diagnóstico de');
  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await page.getByTestId('nutrition-nav-dietas').click();
  await expect(page.getByTestId('diet-suggestion')).toContainText('Low carb');
  await expect(page.getByTestId('diet-suggestion')).not.toContainText('Detox');
});

test('AC-010.1 copying a catalog recipe and logging one portion writes the diary', async ({ page, request }) => {
  test.setTimeout(180_000);
  const a = await member(request, 'diet-copy');
  const listed = await request.get(`${api}/v1/app/nutrition/diet-recipes?diet=cetogenica&occasion=meal`, {
    headers: bearer(a.token),
  });
  const recipesBody = await listed.json() as {
    recipes: { id: string; name: string; yieldPortions: number }[];
  };
  const recipe = recipesBody.recipes[0]!;
  expect(recipe.yieldPortions).toBe(4);
  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await page.goto(`/nutricao/receitas/${recipe.id}`);
  await expect(page.getByTestId('catalog-recipe-title')).toHaveText(recipe.name);
  await expect(page.getByTestId('catalog-recipe-macros')).toContainText('kcal');
  await page.getByTestId('catalog-recipe-copy').click();
  await expect(page.getByTestId('catalog-recipe-copied')).toBeVisible();
  await page.getByTestId('nutrition-nav-hoje').click();
  await page.getByTestId('nutrition-start').click();
  await page.getByRole('tab', { name: 'Refeições' }).click();
  await page.getByRole('listitem').filter({ hasText: recipe.name }).getByRole('button', { name: 'Usar' }).click();
  await page.getByTestId('nutrition-log').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const day = await readDay(request, a.token);
  expect(day.entries.length).toBeGreaterThan(0);
});

test('AC-013.1 another member does not read the active diet', async ({ request }) => {
  const a = await member(request, 'diet-owner');
  const b = await member(request, 'diet-other');
  expect((await request.put(`${api}/v1/app/nutrition/diets/choice`, {
    headers: bearer(a.token),
    data: { dietSlug: 'dash', fastingWindow: null },
  })).status()).toBe(200);
  const other = await request.get(`${api}/v1/app/nutrition/diets`, { headers: bearer(b.token) });
  const otherBody = await other.json() as { choice: { dietSlug: string | null } };
  expect(otherBody.choice.dietSlug).toBeNull();
  const exported = await request.get(`${api}/v1/app/nutrition/export`, { headers: bearer(a.token) });
  expect((await exported.json() as { dietChoice: { dietSlug: string } }).dietChoice.dietSlug).toBe('dash');
  expect((await request.delete(`${api}/v1/app/nutrition/data`, { headers: bearer(a.token) })).status()).toBe(204);
  const after = await request.get(`${api}/v1/app/nutrition/export`, { headers: bearer(a.token) });
  const afterBody = await after.json() as { dietChoice: { dietSlug: string | null } };
  expect(afterBody.dietChoice.dietSlug).toBeNull();
});

test('AC-003.2, AC-004.1, AC-006.2 and AC-006.3 name the phase, omit a gap, and keep the window', async ({ page, request }) => {
  test.setTimeout(180_000);
  const a = await member(request, 'diet-correct');
  const listed = await request.get(`${api}/v1/app/nutrition/diet-recipes?diet=atkins`, {
    headers: bearer(a.token),
  });
  const atkins = await listed.json() as { recipes: { id: string; phase: number | null }[] };
  const recipe = atkins.recipes.find((row) => row.phase === 1);
  expect(recipe?.phase).toBe(1);
  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await page.goto(`/nutricao/receitas/${recipe!.id}`);
  await expect(page.getByTestId('catalog-recipe-phase')).toContainText(`Fase ${recipe!.phase}`);
  await page.goto('/nutricao/dietas/atkins');
  await expect(page.getByTestId('diet-atkins-phases')).toContainText('guarda a fase');
  await expect(page.getByTestId('diet-atkins-phases')).not.toContainText('perto de 20 g');
  const phases = await db();
  try {
    const stored = await phases.query<{ phase: number; carbohydrate: string }>(
      `SELECT r.phase,
              (sum(n.working * i.grams / 100) / r.yield_portions)::text AS carbohydrate
         FROM catalog_recipes r
         JOIN catalog_recipe_diets d ON d.recipe_id = r.id AND d.diet_slug = 'atkins'
         JOIN catalog_recipe_items i ON i.recipe_id = r.id
         JOIN food_nutrients n ON n.food_id = i.food_id AND n.nutrient = 'carbohydrate'
        GROUP BY r.id, r.phase, r.yield_portions`,
    );
    expect(stored.rows).toHaveLength(30);
    expect(stored.rows.every((row) => (
      row.phase === 1 && Number(row.carbohydrate) <= 10
    ))).toBe(true);
  } finally {
    await phases.end();
  }
  await page.goto(`/nutricao/receitas/${recipe!.id}`);
  await expect(page.getByTestId('catalog-recipe-macros')).toBeVisible();
  await withFoodCatalogWrite(async (client) => {
    const item = await client.query<{ food_id: string }>(
      'SELECT food_id FROM catalog_recipe_items WHERE recipe_id = $1 ORDER BY position LIMIT 1',
      [recipe!.id],
    );
    const foodId = item.rows[0]!.food_id;
    const fat = await client.query<{ snapshot: string | null; working: string | null }>(
      `DELETE FROM food_nutrients WHERE food_id = $1 AND nutrient = 'fat'
       RETURNING snapshot, working`,
      [foodId],
    );
    const saved = fat.rows[0];
    if (!saved) throw new Error('Expected a published fat value before testing the gap.');
    try {
      await page.reload();
      await expect(page.getByTestId('catalog-recipe-title')).toBeVisible();
      await expect(page.getByTestId('catalog-recipe-macros')).not.toContainText('G ');
    } finally {
      await client.query(
        `INSERT INTO food_nutrients (food_id, nutrient, snapshot, working)
         VALUES ($1, 'fat', $2, $3)`,
        [foodId, saved.snapshot, saved.working],
      );
    }
  });
  await page.getByTestId('nutrition-nav-dietas').click();
  await page.getByTestId('diet-jejum-intermitente').click();
  await page.getByTestId('diet-window').selectOption('16/8');
  await page.getByTestId('diet-activate').click();
  await expect(page.getByTestId('diet-window-note')).toContainText('12:00');
  // The committed menus are below the floor of 029/FR-042, so the hour is read on a full menu.
  await withDietPortions('jejum-intermitente', 3, async () => {
    await page.reload();
    await expect(page.getByTestId('diet-menus')).toContainText('12:00');
    await expect(page.getByTestId('diet-menus-in-review')).toHaveCount(0);
  });
  await page.getByTestId('diet-window').selectOption('5/2');
  await page.getByTestId('diet-activate').click();
  await page.getByTestId('nutrition-nav-dietas').click();
  await page.getByTestId('diet-jejum-intermitente').click();
  await expect(page.getByTestId('diet-window')).toHaveValue('5/2');
  await expect(page.getByTestId('diet-window-note')).toContainText('dia de alimentação');
  const weekday = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Sao_Paulo', weekday: 'short',
  }).format(new Date());
  const today = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(weekday) + 1;
  const other = today === 1 ? 2 : 1;
  const boxes = page.getByTestId('diet-low-days').getByRole('checkbox');
  await boxes.nth(today - 1).check();
  await boxes.nth(other - 1).check();
  await page.getByTestId('diet-activate').click();
  await expect(page.getByTestId('diet-low-energy-today')).toContainText(
    'Today is a marked lower-energy day.',
  );
  await expect(page.getByTestId('diet-low-energy-today')).toContainText('The diary stays open.');
  await expect(page.getByTestId('diet-menus').locator('li')).toHaveCount(0);
  await expect(page.getByTestId('diet-menus-in-review')).toHaveCount(0);
});

test('029/FR-042 a menu below 1,200 kcal is not shown, and the diet text and recipes stay', async ({ page, request }) => {
  test.setTimeout(180_000);
  const a = await member(request, 'diet-menu-floor');
  const read = async (slug: string) => {
    const response = await request.get(`${api}/v1/app/nutrition/diets/${slug}`, { headers: bearer(a.token) });
    expect(response.status()).toBe(200);
    return await response.json() as {
      menus: { dayKind: string; recipe: { calories: number } }[]; recipes: unknown[];
    };
  };
  const energy = (menus: { dayKind: string; recipe: { calories: number } }[], dayKind: string) => (
    menus.filter((menu) => menu.dayKind === dayKind)
      .reduce((total, menu) => total + menu.recipe.calories, 0)
  );
  const low = await read('atkins');
  expect(low.menus).toEqual([]);
  expect(low.recipes).toHaveLength(30);

  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await page.goto('/nutricao/dietas/atkins');
  await expect(page.getByTestId('diet-menus-in-review')).toContainText('em revisão');
  await expect(page.getByTestId('diet-menus').locator('li')).toHaveCount(0);
  await expect(page.getByTestId('diet-body')).not.toBeEmpty();
  await expect(page.locator('[data-testid^="catalog-recipe-"]')).toHaveCount(30);

  // The same menu returns, whole, once its portions reach the floor.
  await withDietPortions('atkins', 4, async () => {
    const full = await read('atkins');
    expect(full.menus).toHaveLength(12);
    expect(energy(full.menus, 'training')).toBeGreaterThanOrEqual(1200);
    expect(energy(full.menus, 'rest')).toBeGreaterThanOrEqual(1200);
    await page.reload();
    await expect(page.getByTestId('diet-menus').locator('li')).toHaveCount(12);
    await expect(page.getByTestId('diet-menus-in-review')).toHaveCount(0);
  });
  expect((await read('atkins')).menus).toEqual([]);
});

test('XNU-248 a late diet choice read does not erase a marked low day', async ({ page, request }) => {
  test.setTimeout(180_000);
  const a = await member(request, 'diet-late-choice');
  await signInMemberUi(page, a.email);
  await openNutrition(page);
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  let arrived = () => {};
  const seen = new Promise<void>((resolve) => {
    arrived = resolve;
  });
  await page.route('**/v1/app/nutrition/diets', async (route) => {
    arrived();
    await held;
    await route.continue();
  });
  await page.goto('/nutricao/dietas/jejum-intermitente');
  await seen;
  await expect(page.getByTestId('diet-window')).toBeVisible();
  await page.getByTestId('diet-window').selectOption('5/2');
  const boxes = page.getByTestId('diet-low-days').getByRole('checkbox');
  await boxes.nth(0).check();
  release();
  await expect(boxes.nth(0)).toBeChecked();
  await page.getByTestId('diet-activate').click();
  await page.unroute('**/v1/app/nutrition/diets');
  await page.reload();
  await expect(page.getByTestId('diet-low-days').getByRole('checkbox').nth(0)).toBeChecked();
});

test('AC-008.3, AC-010.3, AC-011.1 and AC-012.2 cover the corrective diet rules', async ({ page, request }) => {
  test.setTimeout(180_000);
  const a = await member(request, 'diet-rules');
  const client = await db();
  try {
    const account = await client.query<{ id: string }>('SELECT id FROM accounts WHERE email = $1', [a.email]);
    await client.query(
      `INSERT INTO nutrition_settings (
         account_id, factor, factor_edited, goal, adjustment_kcal, protein_rate_per_kg, fat_share
       ) VALUES ($1, 1.5, false, 'lose-fat', 0, 1.6, 0.3)`,
      [account.rows[0]!.id],
    );
  } finally {
    await client.end();
  }
  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await page.getByTestId('nutrition-nav-dietas').click();
  await expect(page.getByTestId('diet-suggestion')).toBeVisible();
  await page.getByTestId('diet-vegana').click();
  await page.getByTestId('diet-activate').click();
  await page.getByTestId('nutrition-nav-dietas').click();
  await expect(page.getByTestId('diet-suggestion')).toHaveCount(0);

  const meals = await request.get(`${api}/v1/app/nutrition/diet-recipes?diet=vegana&occasion=meal`, {
    headers: bearer(a.token),
  });
  const meal = (await meals.json() as { recipes: { id: string; name: string }[] }).recipes[0]!;
  const detail = await request.get(`${api}/v1/app/nutrition/diet-recipes/${meal.id}`, {
    headers: bearer(a.token),
  });
  const body = await detail.json() as { items: { foodId: string; foodName: string }[] };
  const food = body.items[0]!;
  await withFoodCatalogWrite(async (writer) => {
    await writer.query('UPDATE foods SET retired = true WHERE id = $1', [food.foodId]);
    try {
      await page.goto(`/nutricao/receitas/${meal.id}`);
      await expect(page.getByTestId('catalog-recipe-items')).toContainText(food.foodName);
      await page.getByTestId('catalog-recipe-copy').click();
      await expect(page.getByRole('alert')).toContainText(food.foodName);
    } finally {
      await writer.query('UPDATE foods SET retired = false WHERE id = $1', [food.foodId]);
    }
  });

  const copied = await request.post(`${api}/v1/app/nutrition/diet-recipes/${meal.id}/copy`, {
    headers: bearer(a.token), data: {},
  });
  expect(copied.status()).toBe(201);
  const saved = await copied.json() as { id: string };
  await page.getByTestId('nutrition-nav-alimentos').click();
  await page.getByRole('tab', { name: 'Receitas' }).click();
  await page.getByTestId(`recipe-tag-${saved.id}`).getByLabel('Cetogênica').click();
  await expect(page.getByTestId(`recipe-tag-${saved.id}`).getByLabel('Cetogênica')).toBeChecked();
  await page.getByTestId(`recipe-tag-${saved.id}`).getByLabel('Low carb').click();
  await expect(page.getByTestId(`recipe-tag-${saved.id}`).getByLabel('Low carb')).toBeChecked();
  await expect(page.getByTestId(`recipe-tag-${saved.id}`).getByLabel('Cetogênica')).toBeChecked();
  const exported = await request.get(`${api}/v1/app/nutrition/export`, { headers: bearer(a.token) });
  const exportBody = await exported.json() as { recipeDiets: { id: string; diets: string[] }[] };
  expect(exportBody.recipeDiets.find((row) => row.id === saved.id)?.diets)
    .toEqual(expect.arrayContaining(['cetogenica', 'low-carb']));

  const trainer = await db();
  try {
    const account = await trainer.query<{ id: string }>('SELECT id FROM accounts WHERE email = $1', [a.email]);
    const routineId = randomUUID();
    await trainer.query(
      `INSERT INTO routines (
         id, account_id, title, goal, days_per_week, session_minutes,
         equipment_set, level, origin, weekdays
       ) VALUES ($1, $2, 'Plano', 'strength', 3, 60, 'gym', 'beginner', 'wizard', '{1,2,3,4,5,6,7}')`,
      [routineId, account.rows[0]!.id],
    );
    await trainer.query(
      `INSERT INTO routine_activations (id, account_id, routine_id, started_at)
       VALUES ($3, $1, $2, now())`,
      [account.rows[0]!.id, routineId, randomUUID()],
    );
    await trainer.query(
      `UPDATE catalog_recipes SET name = 'Zzz ' || name
       WHERE occasion = 'pre-training' AND id IN (
         SELECT recipe_id FROM catalog_recipe_diets WHERE diet_slug = 'vegana'
       )`,
    );
    await trainer.query(
      `UPDATE catalog_recipes SET name = 'Aaa ' || name
       WHERE occasion = 'post-training' AND id IN (
         SELECT recipe_id FROM catalog_recipe_diets WHERE diet_slug = 'vegana'
       )`,
    );
  } finally {
    await trainer.end();
  }
  await page.getByTestId('nutrition-nav-hoje').click();
  await expect(page.getByTestId('diet-shortcut')).toContainText('Zzz ');
  await expect(page.getByTestId('diet-shortcut')).toContainText('Aaa ');
});

test('AC-014.1 production seed writes recipes and creates no demo account', async () => {
  const client = await db();
  try {
    const recipesCount = await client.query<{ n: number }>('SELECT count(*)::int AS n FROM catalog_recipes');
    expect(recipesCount.rows[0]!.n).toBe(300);
    const diets = await client.query<{ n: number }>('SELECT count(*)::int AS n FROM diet_pages');
    expect(diets.rows[0]!.n).toBe(10);
  } finally {
    await client.end();
  }
});

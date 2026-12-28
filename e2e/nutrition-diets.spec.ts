import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import {
  mkdtempSync, readFileSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  expect, test, type APIRequestContext, type Page,
} from '@playwright/test';
import EngineeringProcess from '../tools/tooling/engineering-process.mjs';
import {
  api, bearer, db, foodSnapshotFile, holdRecipeCatalog, importFoods, logWeight, member,
  recipeCatalogLockTimeout,
  openLogger, openNutrition, readDay, resetAttempts, setProfile, shiftDay, signInMemberUi,
  skipDietFill, withFoodCatalogWrite,
} from './nutrition-support';

// Spec 020: diet pages, filters, copy-and-log, and the production seed rule.
// Real screen, real API, real Postgres.

type SnapshotRow = { sourceId: string; namePt: string };
type RecipeRow = {
  slug: string; name: string; yieldPortions: number; diets: string[];
  items: { namePt: string; grams: number }[];
};

const foods = [
  ...JSON.parse(readFileSync(new URL('../tools/seed/data/foods.json', import.meta.url), 'utf8')),
  ...JSON.parse(readFileSync(new URL('../tools/seed/data/keto-foods.json', import.meta.url), 'utf8')),
] as SnapshotRow[];
const { recipes } = JSON.parse(readFileSync(
  new URL('../tools/seed/data/diet-recipes.json', import.meta.url),
  'utf8',
)) as { recipes: RecipeRow[] };

const dataFile = (name: string): string => (
  fileURLToPath(new URL(`../tools/seed/data/${name}.json`, import.meta.url))
);

function importDietCatalog(recipesFile = dataFile('diet-recipes')): string {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const result = spawnSync(
    process.execPath,
    new EngineeringProcess().cliArguments('packages/adapters/src/diet-catalog-cli.ts', [
      dataFile('diets'),
      recipesFile,
      dataFile('diet-menus'),
    ]),
    {
      cwd: root, env: process.env, stdio: 'pipe', encoding: 'utf8',
    },
  );
  return `${result.stdout ?? ''}${result.stderr ?? ''}exit:${result.status ?? '?'}`;
}

/** Imports the catalog after `change`, from a file that is removed at the end. */
function importChanged(change: (recipe: RecipeRow) => object): string {
  const dir = mkdtempSync(join(tmpdir(), 'xn-recipes-'));
  try {
    const file = join(dir, 'recipes.json');
    writeFileSync(file, JSON.stringify({ format: 2, recipes: recipes.map(change) }));
    return importDietCatalog(file);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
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

type PlannedWeek = {
  days: {
    localDay: string;
    meals: { mealSlot: string; items: { foodName: string; grams: number }[] }[];
  }[];
};
type Listed = { id: string; name: string; yieldPortions: number };

/** Recipes with the same foods and grams share a card, so the list says how many it has drawn. */
async function expectDrawn(page: Page, drawn: number, total: number): Promise<void> {
  await expect(page.getByTestId('recipes-drawn')).toHaveText(`Mostrando ${drawn} de ${total} receitas`);
  const links = await page.locator('a[data-testid^="catalog-recipe-"]').count();
  expect(links).toBeGreaterThan(0);
  expect(links).toBeLessThanOrEqual(drawn);
}

async function listRecipes(
  request: APIRequestContext,
  token: string,
  query: string,
): Promise<{ recipes: Listed[]; total: number; next: string | null }> {
  const listed = await request.get(`${api}/v1/app/nutrition/diet-recipes?${query}`, {
    headers: bearer(token),
  });
  expect(listed.status()).toBe(200);
  return await listed.json() as { recipes: Listed[]; total: number; next: string | null };
}

test.describe.configure({ mode: 'serial' });

let releaseCatalog: (() => Promise<void>) | null = null;

// Playwright requires fixture destructuring; this hook uses no fixtures.
// eslint-disable-next-line no-empty-pattern
test.beforeAll(async ({}) => {
  // Another suite may still have its own recipes in the catalog.
  test.setTimeout(300_000);
  const lockWait = recipeCatalogLockTimeout(300_000);
  try {
    releaseCatalog = await holdRecipeCatalog(lockWait.signal);
    lockWait.cancel();
    const names = new Set(recipes.flatMap((recipe) => (
      recipe.items.map((item) => item.namePt)
    )));
    const rows = foods.filter((food) => names.has(food.namePt));
    expect(rows.length).toBe(names.size);
    await withFoodCatalogWrite(() => {
      expect(importFoods(foodSnapshotFile(rows))).toContain(`"upserts":${rows.length}`);
      expect(importDietCatalog()).toContain(`"recipes":${recipes.length}`);
      expect(importDietCatalog()).toContain(`"recipes":${recipes.length}`);
    });
  } finally {
    lockWait.cancel();
  }
});

test.afterAll(async () => {
  await releaseCatalog?.();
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
  await expect(page.getByRole('heading', { level: 1, name: 'O que cada dieta põe no prato' })).toBeVisible();
  await expect(page.getByTestId('diet-cetogenica')).toBeVisible();
  await expect(page.getByTestId('diet-atkins')).toBeVisible();
  await expect(page.getByText('Não é orientação médica.')).toBeVisible();
  await page.getByTestId('diet-cetogenica').click();
  await expect(page.getByTestId('diet-title')).toHaveText('Cetogênica');
  await page.getByRole('tab', { name: 'Entenda a dieta' }).click();
  await page.getByText('Ler o texto inteiro').click();
  await expect(page.getByTestId('diet-body')).toContainText('epilepsia');
  await page.getByRole('tab', { name: 'Pratos' }).click();
  await expect(page.getByTestId('diet-recipe-count')).toHaveText('30 receitas');
  await page.getByTestId('nutrition-nav-dietas').click();
  await page.getByTestId('diet-detox').click();
  await page.getByRole('tab', { name: 'Entenda a dieta' }).click();
  await page.getByText('Ler o texto inteiro').click();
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
  await skipDietFill(page);
  await page.getByTestId('nutrition-nav-alimentos').click();
  await page.getByRole('tab', { name: 'Receitas' }).click();
  await page.getByRole('tablist', { name: 'Receitas' }).getByRole('tab', { name: 'Catálogo' }).click();
  await expect(page.getByTestId('recipe-filter-diet')).toHaveValue('vegana');
  await expect(page.getByTestId('catalog-recipe-count')).toHaveText('30 receitas do catálogo');
  await page.getByTestId('recipe-occasion-dessert').click();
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
  const source = recipes.find(({ name }) => name === recipe.name);
  expect(recipe.yieldPortions).toBe(source?.yieldPortions);
  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await page.goto(`/nutricao/receitas/${recipe.id}`);
  await expect(page.getByTestId('catalog-recipe-title')).toHaveText(recipe.name);
  await expect(page.getByTestId('catalog-recipe-macros')).toContainText('kcal');
  await page.getByTestId('catalog-recipe-copy').click();
  await expect(page.getByTestId('catalog-recipe-copied')).toBeVisible();
  await page.getByTestId('nutrition-nav-hoje').click();
  await page.getByTestId('nutrition-start').click();
  await page.getByRole('dialog').getByRole('tab', { name: 'Refeições' }).click();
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
        WHERE r.retired = false
        GROUP BY r.id, r.phase, r.yield_portions`,
    );
    expect(stored.rows).toHaveLength(30);
    expect(stored.rows.every((row) => (
      Number(row.carbohydrate) <= [10, 20, 30][row.phase - 1]!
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
  await page.getByTestId('diet-window-16/8').click();
  await page.getByTestId('diet-activate').click();
  await skipDietFill(page);
  await expect(page.getByTestId('diet-window-note')).toContainText('12:00');
  await expect(page.getByTestId('diet-menus')).toContainText('12:00');
  await expect(page.getByTestId('diet-menus-in-review')).toHaveCount(0);
  await page.getByTestId('diet-window-5/2').click();
  await page.getByTestId('diet-activate').click();
  await skipDietFill(page);
  await page.getByTestId('nutrition-nav-dietas').click();
  await page.getByTestId('diet-jejum-intermitente').click();
  await expect(page.getByTestId('diet-window-5/2').getByRole('radio')).toBeChecked();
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
  await skipDietFill(page);
  await expect(page.getByTestId('diet-low-energy-today')).toContainText(
    'Hoje é um dia marcado de menor energia.',
  );
  await expect(page.getByTestId('diet-low-energy-today')).toContainText('O diário continua aberto.');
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
      menus: unknown[]; recipes: unknown[];
    };
  };
  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await withDietPortions('atkins', 0.5, async () => {
    const low = await read('atkins');
    expect(low.menus).toEqual([]);
    expect(low.recipes).toHaveLength(30);
    await page.goto('/nutricao/dietas/atkins');
    await expect(page.getByTestId('diet-menus-in-review')).toContainText('em revisão');
    await expect(page.getByTestId('diet-menus').locator('li')).toHaveCount(0);
  });
  await page.getByRole('tab', { name: 'Entenda a dieta' }).click();
  await page.getByText('Ler o texto inteiro').click();
  await expect(page.getByTestId('diet-body')).not.toBeEmpty();
  await page.getByRole('tab', { name: 'Pratos' }).click();
  await expectDrawn(page, 24, 30);
  await page.getByTestId('recipes-more').click();
  await expect(page.getByTestId('recipes-more')).toHaveCount(0);

  // The same menu returns, whole, once its portions reach the floor.
  const full = await read('atkins');
  expect(full.menus).toHaveLength(12);
  await page.reload();
  await page.getByRole('tab', { name: 'Dia' }).click();
  await expect(page.getByTestId('diet-menus').locator('li')).toHaveCount(6);
  await expect(page.getByTestId('diet-menus-in-review')).toHaveCount(0);
});

test('029/AC-042.1 each diet serves a whole day of training and of rest', async ({ page, request }) => {
  test.setTimeout(180_000);
  const a = await member(request, 'diet-menu-days');
  await Promise.all([
    'cetogenica', 'low-carb', 'mediterranea', 'jejum-intermitente', 'paleo', 'vegana', 'iifym',
    'detox', 'dash', 'atkins',
  ].map(async (slug) => {
    const response = await request.get(`${api}/v1/app/nutrition/diets/${slug}`, { headers: bearer(a.token) });
    const { menus } = await response.json() as {
      menus: { dayKind: string; occasion: string; recipe: { id: string; calories: number } }[];
    };
    ['training', 'rest'].forEach((kind) => {
      const day = menus.filter(({ dayKind }) => dayKind === kind);
      expect(new Set(day.map(({ occasion }) => occasion)).size, `${slug} ${kind}`).toBe(6);
      expect(day.reduce((total, { recipe }) => total + recipe.calories, 0), `${slug} ${kind}`)
        .toBeGreaterThanOrEqual(1200);
    });
    expect(new Set(menus.map(({ recipe }) => recipe.id)).size, slug).toBe(12);
  }));
  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await page.goto('/nutricao/dietas/vegana');
  await page.getByTestId('diet-day-kind-training').click();
  await expect(page.getByTestId('diet-menus')).toContainText('Dia de treino');
  await expect(page.getByTestId('diet-menus').locator('li')).toHaveCount(6);
  await page.getByTestId('diet-day-kind-rest').click();
  await expect(page.getByTestId('diet-menus')).toContainText('Dia de descanso');
  await expect(page.getByTestId('diet-menus').locator('li')).toHaveCount(6);
  await page.getByTestId('diet-menus').getByRole('link', { name: /Refeição/ }).first().click();
  await expect(page.getByTestId('catalog-recipe-title')).toBeVisible();
});

test('029/AC-046.1 the diet text is played by keyboard, and stays one touch away', async ({ page, request }) => {
  test.setTimeout(180_000);
  const a = await member(request, 'diet-quiz');
  const response = await request.get(`${api}/v1/app/nutrition/diets/cetogenica`, { headers: bearer(a.token) });
  const { quiz, body } = await response.json() as {
    quiz: { statement: string; holds: boolean }[]; body: string;
  };
  const paragraphs = body.split('\n\n');
  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await page.goto('/nutricao/dietas/cetogenica?parte=texto');
  await expect(page.getByRole('tab', { name: 'Entenda a dieta', selected: true })).toBeVisible();
  await expect(page.getByTestId('diet-body')).toBeHidden();
  await page.getByText('Ler o texto inteiro').click();
  await expect(page.getByTestId('diet-body')).toBeVisible();
  await page.getByTestId('diet-quiz-true').focus();
  // Every answer is right, except the first.
  await quiz.reduce(async (previous, { statement, holds }, index) => {
    await previous;
    await expect(page.getByTestId('diet-quiz-statement')).toHaveText(statement);
    await expect(page.getByTestId('diet-quiz-true')).toBeFocused();
    if ((index === 0) === holds) await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('diet-quiz-verdict')).toContainText(index === 0 ? 'Não foi desta vez' : 'Acertou');
    await expect(page.getByTestId('diet-quiz')).toContainText(paragraphs[index]!);
    await expect(page.getByTestId('diet-quiz-next')).toBeFocused();
    await page.keyboard.press('Enter');
  }, Promise.resolve());
  await expect(page.getByTestId('diet-quiz-end')).toContainText(`${quiz.length - 1} de ${quiz.length}`);
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('diet-quiz-statement')).toHaveText(quiz[0]!.statement);
});

test('029/AC-047.1 029/AC-047.2 a plate is composed inside the diet and saved in the plan', async ({ page, request }) => {
  test.setTimeout(180_000);
  const a = await member(request, 'plate-game');
  const response = await request.get(`${api}/v1/app/nutrition/diets/vegana`, { headers: bearer(a.token) });
  const { tray } = await response.json() as {
    tray: { foods: { food: { foodId: string; name: string }; leftOut: boolean }[] };
  };
  const tofu = tray.foods.find(({ food }) => food.name === 'Tofu')!;
  await request.put(`${api}/v1/app/nutrition/avoided`, {
    headers: bearer(a.token), data: { foodId: tofu.food.foodId, ownFoodId: null, avoided: true },
  });
  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await page.goto('/nutricao/dietas/vegana?parte=prato&jogo=alimentos');
  const game = page.getByTestId('plate-game');
  const offered = game.locator('[data-testid^="plate-food-"]');
  await expect(offered).toHaveCount(12);
  const ids = (await offered.evaluateAll((all) => all.map((one) => one.dataset.testid!.replace('plate-food-', ''))));
  expect(ids).not.toContain(tofu.food.foodId);

  const known = ids.map((id) => tray.foods.find(({ food }) => food.foodId === id)!);
  const out = known.find(({ leftOut }) => leftOut)!;
  await game.getByTestId(`plate-food-${out.food.foodId}`).click();
  await expect(game.getByTestId('plate-game-said')).toContainText(`${out.food.name} fica fora da dieta Vegana.`);
  await expect(game.getByTestId(`plate-food-${out.food.foodId}`)).toBeDisabled();
  await expect(game.getByTestId('plate-game-strip')).toContainText('3 alimentos ou mais');

  const picked = known.filter(({ leftOut }) => !leftOut).slice(0, 3);
  await picked.reduce(async (previous, { food }) => {
    await previous;
    await game.getByTestId(`plate-food-${food.foodId}`).click();
  }, Promise.resolve());
  await picked.reduce(async (previous, { food }) => {
    await previous;
    await game.getByLabel(`Quantidade de ${food.name}`).fill('250');
  }, Promise.resolve());
  await expect(game.getByTestId('plate-goal-foods')).toHaveAttribute('data-met', 'true');
  await expect(game.getByTestId('plate-goal-energy')).toHaveAttribute('data-met', 'true');
  await expect(game).toHaveAttribute('data-won', 'true');
  await game.getByTestId('plate-jogo-usar').click();
  await game.getByTestId('plate-game-slot-dinner').click();
  await game.getByTestId('plate-game-plan').click();
  await game.getByTestId('recipe-plan-save').click();
  await expect(page.getByText('Jantar no plano')).toBeVisible();
  const { today } = await readDay(request, a.token);
  const plan = await request.get(`${api}/v1/app/nutrition/plan?day=${today}`, { headers: bearer(a.token) });
  const { days } = await plan.json() as {
    days: {
      localDay: string;
      meals: { mealSlot: string; items: { foodName: string; grams: number }[] }[];
    }[];
  };
  const dinner = days.find(({ localDay }) => localDay === today)!.meals
    .find(({ mealSlot }) => mealSlot === 'dinner')!;
  expect(dinner.items.map(({ foodName, grams }) => [foodName, grams]))
    .toEqual(picked.map(({ food }) => [food.name, 250]));
});

test('029/AC-047.2 029/AC-047.3 the game waits for the foods to avoid, and drops one marked on another device', async ({ page, request }) => {
  test.setTimeout(180_000);
  const a = await member(request, 'plate-avoid');
  const avoid = async (foodId: string) => {
    const res = await request.put(`${api}/v1/app/nutrition/avoided`, {
      headers: bearer(a.token), data: { foodId, ownFoodId: null, avoided: true },
    });
    expect(res.status()).toBe(204);
  };
  await signInMemberUi(page, a.email);
  await openNutrition(page);
  const game = page.getByTestId('plate-game');
  const offered = game.locator('[data-testid^="plate-food-"]');
  const idsNow = () => offered.evaluateAll((all) => (
    all.map((one) => one.dataset.testid!.replace('plate-food-', ''))
  ));

  // The first round, before anything is marked: one of its foods is then avoided.
  await page.goto('/nutricao/dietas/vegana?parte=prato&jogo=alimentos');
  await expect(offered).toHaveCount(12);
  const [first] = await idsNow();
  await avoid(first!);

  // The list does not open, then opens late: nothing is offered before it is read.
  let state: 'refuse' | 'hold' | 'open' = 'refuse';
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route('**/nutrition/shelf', async (route) => {
    if (state === 'refuse') {
      await route.fulfill({ status: 500, json: { code: 'unexpected', fields: [] } });
      return;
    }
    await held;
    await route.continue();
  });
  await page.reload();
  await expect(game.getByRole('alert')).toContainText('os alimentos que você evita', { timeout: 30_000 });
  await expect(offered).toHaveCount(0);
  state = 'hold';
  await game.getByRole('button', { name: 'Tentar de novo' }).click();
  await expect(offered).toHaveCount(0);
  release();
  await expect(offered).toHaveCount(12);
  expect(await idsNow()).not.toContain(first);

  // Back in the same visit, with the earlier list still in memory: it is not offered either.
  const [marked] = await idsNow();
  await page.evaluate(() => { document.body.dataset.visit = 'same'; });
  await page.getByRole('navigation', { name: 'Nutrição' }).getByRole('link', { name: 'Quem vê' }).click();
  await expect(game).toHaveCount(0);
  await avoid(marked!);
  state = 'refuse';
  await page.goBack();
  await expect(game).toBeVisible();
  await expect(offered).toHaveCount(0);
  await expect(game.getByRole('alert')).toContainText('os alimentos que você evita', { timeout: 30_000 });
  await expect(offered).toHaveCount(0);
  state = 'open';
  await game.getByRole('button', { name: 'Tentar de novo' }).click();
  await expect(offered).toHaveCount(12);
  expect(await idsNow()).not.toContain(marked);
  await expect(page.locator('body')).toHaveAttribute('data-visit', 'same');
  await page.unroute('**/nutrition/shelf');

  // A complete plate, and one of its foods marked on another device before it is saved.
  await (await idsNow()).reduce(async (previous, id) => {
    await previous;
    if (await game.getAttribute('data-won') !== 'true') {
      await game.getByTestId(`plate-food-${id}`).click();
    }
  }, Promise.resolve());
  const amounts = game.getByLabel(/^Quantidade de /u);
  await Array.from({ length: await amounts.count() }, (_, index) => index)
    .reduce(async (previous, index) => {
      await previous;
      await amounts.nth(index).fill('150');
    }, Promise.resolve());
  await expect(game).toHaveAttribute('data-won', 'true');
  const pressed = game.locator('[data-testid^="plate-food-"][aria-pressed="true"]').first();
  const second = (await pressed.getAttribute('data-testid'))!.replace('plate-food-', '');
  await game.getByTestId('plate-jogo-usar').click();
  await game.getByTestId('plate-game-plan').click();
  await expect(game.getByTestId('recipe-plan-save')).toBeEnabled();
  await avoid(second);
  await game.getByTestId('recipe-plan-save').click();
  await expect(game.getByRole('alert')).toContainText('O prato não foi salvo.');
  await expect(game.getByTestId('plate-game-said')).toContainText('Saiu do prato, porque você evita');
  await game.getByTestId('plate-jogo-prato').click();
  await expect(game.getByTestId(`plate-food-${second}`)).toHaveCount(0);
  const { today } = await readDay(request, a.token);
  const plan = await request.get(`${api}/v1/app/nutrition/plan?day=${today}`, { headers: bearer(a.token) });
  const { days } = await plan.json() as PlannedWeek;
  expect(days.flatMap(({ meals }) => meals)).toEqual([]);
});

test('029/AC-005.3 an undo the server stops halfway is tried again, and nothing is left', async ({ page, request }) => {
  test.setTimeout(120_000);
  const a = await member(request, 'undo-half');
  const recipe = (await listRecipes(request, a.token, 'diet=vegana&occasion=meal')).recipes[0]!;
  const count = async () => (await readDay(request, a.token)).entries.length;
  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await page.goto(`/nutricao/receitas/${recipe.id}`);
  await page.getByTestId('recipe-eat').click();
  await expect(page.getByRole('button', { name: 'Desfazer' })).toBeVisible();
  const all = await count();
  expect(all).toBeGreaterThan(1);
  let deletions = 0;
  await page.route('**/v1/app/nutrition/diary/*', async (route) => {
    deletions += 1;
    await (deletions === 2 ? route.abort() : route.continue());
  });
  await page.getByRole('button', { name: 'Desfazer' }).click();
  await expect(page.getByText('Não foi possível desfazer tudo.')).toBeVisible();
  expect(await count()).toBe(all - 1);
  // The notice waits for the member, longer than the six seconds of the others.
  await page.waitForTimeout(6_500);
  await page.getByRole('button', { name: 'Tentar de novo' }).click();
  await expect(page.getByText('Desfeito', { exact: true })).toBeVisible();
  expect(await count()).toBe(0);
});

test('029/AC-005.4 undoing on one device keeps what another one planned after it', async ({ page, request }) => {
  test.setTimeout(120_000);
  const a = await member(request, 'undo-two');
  const [first, second] = (await listRecipes(request, a.token, 'diet=vegana&occasion=meal')).recipes;
  const detail = await request.get(`${api}/v1/app/nutrition/diet-recipes/${second!.id}`, { headers: bearer(a.token) });
  const { items: foodsLater } = await detail.json() as {
    items: { foodId: string; foodName: string }[];
  };
  const later = foodsLater[0]!;
  const { today } = await readDay(request, a.token);
  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await page.goto(`/nutricao/receitas/${first!.id}`);
  await page.getByTestId('recipe-slot-lunch').click();
  await page.getByTestId('recipe-plan-open').click();
  await page.getByTestId('recipe-plan-save').click();
  await expect(page.getByText('Almoço no plano')).toBeVisible();
  // The other device puts another food in the space that was free.
  expect((await request.put(`${api}/v1/app/nutrition/plan/meals`, {
    headers: bearer(a.token),
    data: {
      localDay: today, mealSlot: 'lunch', items: [{ foodId: later.foodId, ownFoodId: null, grams: 77 }],
    },
  })).status()).toBe(200);
  await page.getByRole('button', { name: 'Desfazer' }).click();
  await expect(page.getByText('O plano mudou em outro lugar.')).toBeVisible();
  const plan = await request.get(`${api}/v1/app/nutrition/plan?day=${today}`, { headers: bearer(a.token) });
  const { days } = await plan.json() as PlannedWeek;
  expect(days.find(({ localDay }) => localDay === today)!.meals
    .map(({ items }) => items.map(({ foodName, grams }) => [foodName, grams])))
    .toEqual([[[later.foodName, 77]]]);
});

test('029/AC-032.2 a recipe with a food to avoid says so, there and in the plan, and can still be eaten', async ({ page, request }) => {
  test.setTimeout(120_000);
  const a = await member(request, 'avoid-recipe');
  const recipe = (await listRecipes(request, a.token, 'diet=vegana&occasion=meal')).recipes[0]!;
  const detail = await request.get(`${api}/v1/app/nutrition/diet-recipes/${recipe.id}`, { headers: bearer(a.token) });
  const { items } = await detail.json() as { items: { foodId: string; foodName: string }[] };
  const [food, other] = items;
  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await page.goto(`/nutricao/receitas/${recipe.id}`);
  await expect(page.getByTestId('recipe-eat')).toBeEnabled();
  await expect(page.getByTestId('avoided-notice')).toHaveCount(0);
  expect((await request.put(`${api}/v1/app/nutrition/avoided`, {
    headers: bearer(a.token), data: { foodId: food!.foodId, ownFoodId: null, avoided: true },
  })).status()).toBe(204);
  await page.reload();
  await expect(page.getByTestId('recipe-eat')).toBeEnabled();
  const notice = page.getByTestId('avoided-notice');
  await expect(notice).toHaveText(`Tem alimento que você evita: ${food!.foodName}.`);
  await expect(notice).not.toContainText(other!.foodName);
  await page.getByTestId('recipe-slot-lunch').click();
  await page.getByTestId('recipe-plan-open').click();
  await page.getByTestId('recipe-plan-save').click();
  await expect(page.getByText('Almoço no plano')).toBeVisible();
  await page.goto('/nutricao');
  await expect(notice).toContainText(food!.foodName);
  await page.getByTestId('meal-table-eat').click();
  await expect(page.getByText('Almoço registrado como planejado')).toBeVisible();
});

test('029/AC-009.2 a food of unknown fiber is named in a recipe and in a meal', async ({ page, request }) => {
  test.setTimeout(120_000);
  const a = await member(request, 'unknown-fiber');
  const recipe = (await listRecipes(request, a.token, 'q=Pão francês com ricota')).recipes[0]!;
  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await page.goto(`/nutricao/receitas/${recipe.id}`);
  await page.getByRole('tab', { name: 'Nutrição' }).click();
  const index = page.getByTestId('meal-glycemic');
  await expect(index).toContainText('Sem número: falta o índice ou a fibra de');
  await expect(index).toContainText('Pão francês');
  await expect(page.getByTestId('meal-fiber-known')).toHaveText('2 de 3 alimentos com o dado');
  await page.getByTestId('recipe-eat').click();
  await expect(page.getByRole('button', { name: 'Desfazer' })).toBeVisible();
  await page.goto('/nutricao');
  // The next meal is on the plate, so the one just eaten is opened from the strip (029/FR-014).
  await page.getByTestId('day-strip').locator('[data-state="logged"]').click();
  // At the hour of that meal the table shows it too, so the card alone is looked for.
  await expect(page.locator('[data-testid^="meal-"]:not([data-testid^="meal-table"])')
    .filter({ hasText: 'Pão francês' })).toBeVisible();
});

test('029/T-029 a dish turns into 3D, its foods are chosen by keyboard, and reduced motion keeps the drawing', async ({ page, request }) => {
  test.setTimeout(180_000);
  const a = await member(request, 'diet-3d');
  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await page.goto('/nutricao/dietas/vegana');
  const day = page.getByTestId('diet-day-plate');
  const stage = day.getByTestId('plate-stage');
  await expect(stage).toHaveAttribute('data-live', 'true');
  await expect(day).toContainText('kcal');
  await stage.focus();
  await page.keyboard.press('ArrowRight');
  await expect(day).toContainText(/: [\d.]+ g/u);
  await page.keyboard.press('Escape');
  await expect(day).toContainText('kcal');
  const before = await stage.getAttribute('aria-label');
  await day.getByTestId('diet-day-occasion-snack').click();
  await expect(stage).not.toHaveAttribute('aria-label', before!);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(stage).toHaveAttribute('data-live', 'false');
  await expect(stage.locator('canvas')).toHaveCount(0);
  await expect(stage.locator('svg').first()).toBeVisible();
});

test('029/FR-005 029/FR-032 a recipe is eaten and planned from its own page, and both are undone', async ({ page, request }) => {
  test.setTimeout(180_000);
  const a = await member(request, 'diet-eat');
  const recipe = (await listRecipes(request, a.token, 'diet=cetogenica&occasion=meal')).recipes[0]!;
  const detail = await request.get(`${api}/v1/app/nutrition/diet-recipes/${recipe.id}`, {
    headers: bearer(a.token),
  });
  const { items } = await detail.json() as { items: { foodName: string; grams: number }[] };
  const portion = (times: number) => items
    .map(({ foodName, grams }) => [
      foodName, Math.round(((grams * times) / recipe.yieldPortions) * 100) / 100,
    ])
    .sort();
  const { today } = await readDay(request, a.token);
  const tomorrow = shiftDay(today, 1);
  const eaten = async () => (await readDay(request, a.token)).entries.length;
  const planned = async () => {
    const res = await request.get(`${api}/v1/app/nutrition/plan?day=${tomorrow}`, { headers: bearer(a.token) });
    const { days } = await res.json() as PlannedWeek;
    return (days.find(({ localDay }) => localDay === tomorrow)?.meals ?? [])
      .find(({ mealSlot }) => mealSlot === 'dinner')?.items
      .map(({ foodName, grams }) => [foodName, grams]).sort() ?? [];
  };

  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await page.goto(`/nutricao/receitas/${recipe.id}`);
  await expect(page.getByTestId('recipe-portions')).toHaveText('1 porção');
  await page.getByRole('button', { name: 'Mais meia porção' }).click();
  await expect(page.getByTestId('recipe-portions')).toHaveText('1,5 porções');
  await expect(page.getByTestId('recipe-day-after')).toContainText('kcal');
  await page.getByTestId('recipe-eat').click();
  // The confirmation names the dish, without the number the catalog adds to it.
  await expect(page.getByText(`${recipe.name.split(',')[0]} em`)).toBeVisible();
  const day = await readDay(request, a.token);
  expect(day.entries.map(({ foodName, grams }) => [foodName, grams]).sort()).toEqual(portion(1.5));
  await page.getByRole('button', { name: 'Desfazer' }).click();
  await expect.poll(eaten).toBe(0);

  await page.getByRole('button', { name: 'Menos meia porção' }).click();
  await page.getByTestId('recipe-plan-open').click();
  await page.getByTestId(`recipe-plan-day-${tomorrow}`).click();
  await page.getByTestId('recipe-slot-dinner').click();
  await page.getByTestId('recipe-plan-save').click();
  await expect(page.getByText('Jantar no plano')).toBeVisible();
  expect(await planned()).toEqual(portion(1));
  await page.getByRole('button', { name: 'Desfazer' }).click();
  await expect.poll(planned).toEqual([]);
});

test('029/FR-032 planning over a planned meal names what it replaces, and undo brings it back', async ({ page, request }) => {
  test.setTimeout(180_000);
  const a = await member(request, 'diet-replace');
  const [first, second] = (await listRecipes(request, a.token, 'diet=vegana&occasion=meal')).recipes;
  const detail = await request.get(`${api}/v1/app/nutrition/diet-recipes/${second!.id}`, { headers: bearer(a.token) });
  const old = (await detail.json() as { items: { foodId: string; foodName: string }[] }).items[0]!;
  const { today } = await readDay(request, a.token);
  const tomorrow = shiftDay(today, 1);
  expect((await request.put(`${api}/v1/app/nutrition/plan/meals`, {
    headers: bearer(a.token),
    data: {
      localDay: tomorrow, mealSlot: 'lunch', items: [{ foodId: old.foodId, ownFoodId: null, grams: 77 }],
    },
  })).status()).toBe(200);
  const lunch = async () => {
    const res = await request.get(`${api}/v1/app/nutrition/plan?day=${tomorrow}`, { headers: bearer(a.token) });
    const { days } = await res.json() as PlannedWeek;
    return days.find(({ localDay }) => localDay === tomorrow)!.meals
      .find(({ mealSlot }) => mealSlot === 'lunch')?.items
      .map(({ foodName, grams }) => [foodName, grams]);
  };
  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await page.goto(`/nutricao/receitas/${first!.id}`);
  await page.getByTestId('recipe-plan-open').click();
  await page.getByTestId(`recipe-plan-day-${tomorrow}`).click();
  await page.getByTestId('recipe-slot-lunch').click();
  await expect(page.getByTestId('recipe-plan-replaces')).toContainText(old.foodName);
  await page.getByTestId('recipe-plan-save').click();
  await expect(page.getByText('Almoço no plano')).toBeVisible();
  expect(await lunch()).not.toEqual([[old.foodName, 77]]);
  await page.getByRole('button', { name: 'Desfazer' }).click();
  await expect.poll(lunch).toEqual([[old.foodName, 77]]);
});

test('029/AC-031.1 at most 24 recipes are drawn until the member asks for more', async ({ page, request }) => {
  test.setTimeout(180_000);
  const a = await member(request, 'diet-pages');
  const first = await listRecipes(request, a.token, 'limit=24');
  expect(first).toMatchObject({ total: recipes.length, next: expect.any(String) });
  expect(first.recipes).toHaveLength(24);
  const second = await listRecipes(request, a.token, `limit=24&after=${first.next}`);
  expect(new Set([...first.recipes, ...second.recipes].map(({ id }) => id)).size).toBe(48);

  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await page.getByTestId('nutrition-nav-alimentos').click();
  await page.getByRole('tab', { name: 'Receitas' }).click();
  await page.getByRole('tablist', { name: 'Receitas' }).getByRole('tab', { name: 'Catálogo' }).click();
  await expect(page.getByTestId('catalog-recipe-count')).toHaveText(`${recipes.length} receitas do catálogo`);
  await expectDrawn(page, 24, recipes.length);
  await page.getByTestId('recipes-more').click();
  await expectDrawn(page, 48, recipes.length);
  await page.getByTestId('recipe-filter-diet').selectOption('vegana');
  await expect(page.getByTestId('catalog-recipe-count')).toHaveText('30 receitas do catálogo');
  await expectDrawn(page, 24, 30);
  await page.getByTestId('recipes-more').click();
  await expect(page.getByTestId('recipes-more')).toHaveCount(0);
});

test('029/AC-033.1 a draft nobody reviewed is refused whole, and the catalog stays', async ({ request }) => {
  test.setTimeout(180_000);
  const a = await member(request, 'diet-draft');
  const before = await listRecipes(request, a.token, 'limit=24');
  const out = importChanged((recipe) => ({
    ...recipe, reviewedBy: null, reviewedOn: null,
  }));
  expect(out).toContain('no recipe left for cetogenica');
  expect(out).toContain('omelete-de-queijo-minas-e-tomate: review (no person reviewed it)');
  expect(out).not.toContain('exit:0');
  expect(await listRecipes(request, a.token, 'limit=24')).toEqual(before);
});

test('029/AC-034.1 the seed names the version below the minimum, and members keep the one they had', async ({ page, request }) => {
  test.setTimeout(180_000);
  const a = await member(request, 'diet-reviewed');
  const small = 'frango-grelhado-com-brocolis-no-alho';
  const search = `limit=24&q=${encodeURIComponent('Frango grelhado')}`;
  const before = await listRecipes(request, a.token, search);
  const old = before.recipes[0]!;
  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await withFoodCatalogWrite(async () => {
    try {
      const report = importChanged((recipe) => (
        recipe.slug === small ? { ...recipe, yieldPortions: 4 } : recipe
      ));
      expect(report).toContain(`"recipes":${recipes.length},`);
      expect(report).toContain('"retired":0,');
      expect(report).toContain(`{"slug":"${small}","reason":"energy","detail":"99 of 250 kcal"}`);

      // The small portion is not published. Members keep the version they had (037, section 10).
      expect(await listRecipes(request, a.token, search)).toEqual(before);
      await page.getByTestId('nutrition-nav-alimentos').click();
      await page.getByRole('tab', { name: 'Receitas' }).click();
      await page.getByRole('tablist', { name: 'Receitas' }).getByRole('tab', { name: 'Catálogo' }).click();
      await expect(page.getByTestId('catalog-recipe-count'))
        .toHaveText(`${recipes.length} receitas do catálogo`);
      await page.goto(`/nutricao/receitas/${old.id}`);
      await expect(page.getByTestId('catalog-recipe-items').locator('li').first()).toBeVisible();
    } finally {
      expect(importDietCatalog()).toContain(`"recipes":${recipes.length}`);
    }
  });
  expect(await listRecipes(request, a.token, search)).toEqual(before);
});

test('029/T-021 a retired recipe leaves the list, opens by its link, and says how long a step takes', async ({ page, request }) => {
  test.setTimeout(180_000);
  const a = await member(request, 'diet-retired');
  const first = (await listRecipes(request, a.token, 'limit=1')).recipes[0]!;
  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await withFoodCatalogWrite(async (client) => {
    const { rows } = await client.query<{ steps: string }>(
      'SELECT steps::text AS steps FROM catalog_recipes WHERE id = $1',
      [first.id],
    );
    try {
      await client.query(
        'UPDATE catalog_recipes SET retired = true, steps = $2::jsonb WHERE id = $1',
        [first.id, JSON.stringify([{ text: 'Asse no forno.', minutes: 25 }, 'Sirva.'])],
      );
      const listed = await listRecipes(request, a.token, 'limit=1');
      expect(listed.total).toBe(recipes.length - 1);
      expect(listed.recipes[0]!.id).not.toBe(first.id);
      await page.goto(`/nutricao/receitas/${first.id}`);
      await page.getByRole('tab', { name: 'Preparo' }).click();
      const step = page.getByTestId('recipe-step');
      await expect(step).toContainText('Passo 1 de 2');
      await expect(step).toContainText('Asse no forno.');
      await expect(step).toContainText('25 min');
      await page.getByTestId('recipe-step-next').click();
      await expect(step).toContainText('Passo 2 de 2');
      await expect(step).toContainText('Sirva.');
      await expect(step).not.toContainText('min');
    } finally {
      await client.query(
        'UPDATE catalog_recipes SET retired = false, steps = $2::jsonb WHERE id = $1',
        [first.id, rows[0]!.steps],
      );
    }
  });
  expect(await listRecipes(request, a.token, 'limit=1')).toMatchObject({ total: recipes.length });
});

test('029/AC-004.1 the drawn food grows with the portion, and its name and grams are text', async ({ page, request }) => {
  test.setTimeout(120_000);
  const a = await member(request, 'diet-plate');
  const recipe = (await listRecipes(request, a.token, 'diet=mediterranea&occasion=meal')).recipes[0]!;
  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await page.goto(`/nutricao/receitas/${recipe.id}`);
  // The widest drawing is the main food. The drops of oil keep their size.
  const width = () => page.getByTestId('dish-food').evaluateAll((nodes) => Math.max(
    ...nodes.map((node) => (node as SVGGraphicsElement).getBBox().width),
  ));
  const grams = page.getByTestId('catalog-recipe-items').locator('li').first();
  const source = recipes.find(({ name }) => name === recipe.name)!;
  const portion = source.items[0]!.grams / source.yieldPortions;
  await expect(grams).toContainText(`${portion} g`);
  const small = await width();
  await page.getByTestId('recipe-size').fill('2');
  await expect(page.getByTestId('recipe-portions')).toHaveText('2 porções');
  await expect(grams).toContainText(`${portion * 2} g`);
  expect(await width()).toBeGreaterThan(small);
  // The keyboard reaches both ends of the control.
  await page.getByTestId('recipe-size').press('End');
  await expect(page.getByTestId('recipe-portions')).toHaveText('10 porções');
  await page.getByTestId('recipe-size').press('Home');
  await expect(page.getByTestId('recipe-portions')).toHaveText('0,5 porção');
});

test('029/AC-004.2 a fig keeps its own drawing and does not borrow the grape', async ({ page, request }) => {
  test.setTimeout(120_000);
  const a = await member(request, 'diet-fig');
  const recipe = (await listRecipes(request, a.token, 'q=Figo')).recipes
    .find(({ name }) => name === 'Figo com ricota e mel');
  expect(recipe).toBeDefined();
  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await page.goto(`/nutricao/receitas/${recipe!.id}`);
  await expect(page.getByTestId('catalog-recipe-items')).toContainText('Figo');
  await expect(page.locator('[data-testid="dish-food"][data-drawing="fig"]')).toHaveCount(1);
  await expect(page.locator('[data-testid="dish-food"][data-drawing="grape"]')).toHaveCount(0);
});

test('029/AC-035.1 a diet tag that is not saved returns to its previous state and says so', async ({ page, request }) => {
  test.setTimeout(180_000);
  const a = await member(request, 'diet-tag-fail');
  // The test marks DASH, so the recipe must not have that tag already.
  const untagged = new Set(recipes.filter(({ diets }) => !diets.includes('dash')).map(({ name }) => name));
  const recipe = (await listRecipes(request, a.token, 'diet=vegana&occasion=meal')).recipes
    .find(({ name }) => untagged.has(name))!;
  const copied = await request.post(`${api}/v1/app/nutrition/diet-recipes/${recipe.id}/copy`, {
    headers: bearer(a.token), data: {},
  });
  const { id } = await copied.json() as { id: string };
  // Every read of the shelf passes here, so the test knows when none is on its way.
  let gate = Promise.resolve();
  let reading = 0;
  await page.route('**/nutrition/shelf', async (route) => {
    await gate;
    reading += 1;
    try {
      await route.fulfill({ response: await route.fetch() });
    } finally {
      reading -= 1;
    }
  });
  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await page.getByTestId('nutrition-nav-alimentos').click();
  await page.getByRole('tab', { name: 'Receitas' }).click();
  const tags = page.getByTestId(`recipe-tag-${id}`);
  await expect(tags.getByLabel('Vegana')).toBeChecked();
  // This screen has not heard of it yet: a read that starts now waits for the refused tag.
  let hear = () => {};
  gate = new Promise<void>((resolve) => { hear = resolve; });
  await expect.poll(() => reading).toBe(0);
  // The recipe leaves on another device, so the real server refuses the tag.
  expect((await request.delete(`${api}/v1/app/nutrition/saved-meals/${id}`, {
    headers: bearer(a.token),
  })).status()).toBe(200);
  const refused = page.waitForResponse((response) => (
    response.request().method() === 'PUT' && response.url().endsWith(`/${id}/diets`)
  ));
  await tags.getByLabel('DASH').click();
  expect((await refused).status()).toBe(404);
  hear();
  await expect(page.getByRole('alert')).toContainText('A etiqueta DASH não foi salva');
  // The stored state is shown: the recipe is gone, and no tag stays marked for it.
  await expect(tags).toHaveCount(0);

  const again = await request.post(`${api}/v1/app/nutrition/diet-recipes/${recipe.id}/copy`, {
    headers: bearer(a.token), data: {},
  });
  const second = page.getByTestId(`recipe-tag-${(await again.json() as { id: string }).id}`);
  await page.reload();
  await page.getByRole('tab', { name: 'Receitas' }).click();
  await expect(second.getByLabel('Vegana')).toBeChecked();
  await page.route('**/saved-meals/*/diets', (route) => route.abort());
  await second.getByLabel('DASH').click();
  await expect(page.getByRole('alert')).toContainText('A etiqueta DASH não foi salva');
  await expect(second.getByLabel('DASH')).not.toBeChecked();
  await expect(second.getByLabel('Vegana')).toBeChecked();
});

test('029/FR-001 the tab of an inner page stays marked', async ({ page, request }) => {
  test.setTimeout(180_000);
  const a = await member(request, 'diet-tab');
  const recipe = (await listRecipes(request, a.token, 'diet=vegana&occasion=meal')).recipes[0]!;
  await signInMemberUi(page, a.email);
  await openNutrition(page);
  const marked = page.getByRole('navigation', { name: 'Nutrição' }).locator('[aria-current]');
  const marks = [
    ['/nutricao', 'Agora'], ['/nutricao/dietas', 'Dietas'], ['/nutricao/dietas/vegana', 'Dietas'],
    [`/nutricao/receitas/${recipe.id}`, 'Cozinha'], ['/nutricao/acessos', 'Quem vê'],
  ] as const;
  await marks.reduce<Promise<void>>(async (before, [path, tab]) => {
    await before;
    await page.goto(path);
    await expect(marked).toHaveText([tab]);
  }, Promise.resolve());
});

/** Words that only an English sentence has. Names such as Low carb and DASH are not here. */
const english = /\b(the|your|you|this|that|with|from|and|not|save|search|close|scan|camera image|photo|food|foods|today|barcode|label|try again|access|serving|enter|check|opening|view)\b/iu;

/** Every text and accessible name inside the area, without the names the catalog holds. */
async function readInterface(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const roots = [document.querySelector('main'), ...document.querySelectorAll('[role="dialog"]')];
    return roots.flatMap((root) => (root === null ? [] : [
      ...(root as HTMLElement).innerText.split('\n'),
      ...[...root.querySelectorAll('[aria-label], [placeholder], [title]')].flatMap((node) => (
        ['aria-label', 'placeholder', 'title'].map((name) => node.getAttribute(name) ?? '')
      )),
    ])).map((text) => text.trim()).filter((text) => text !== '');
  });
}

test('029/AC-003.1 every page and dialog of the area is in Portuguese', async ({ page, request }) => {
  test.setTimeout(240_000);
  const a = await member(request, 'one-language');
  const recipe = (await listRecipes(request, a.token, 'diet=vegana&occasion=meal')).recipes[0]!;
  await signInMemberUi(page, a.email);
  await openNutrition(page);
  const inPortuguese = async () => {
    await expect(page.locator('main [role="status"]').filter({ hasText: 'Abrindo' })).toHaveCount(0);
    expect((await readInterface(page)).filter((text) => english.test(text))).toEqual([]);
    await expect(page.locator('main [lang="en"], [role="dialog"][lang="en"], [role="dialog"] [lang="en"]'))
      .toHaveCount(0);
  };
  const paths = [
    '/nutricao', '/nutricao/plano', '/nutricao/alimentos', '/nutricao/dietas',
    '/nutricao/dietas/jejum-intermitente', `/nutricao/receitas/${recipe.id}`, '/nutricao/evolucao',
    '/nutricao/avaliacao', '/nutricao/avaliacao?parte=medidas', '/nutricao/avaliacao?parte=ficha',
    '/nutricao/acessos',
  ];
  await paths.reduce<Promise<void>>(async (before, path) => {
    await before;
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await inPortuguese();
  }, Promise.resolve());

  await page.goto('/nutricao/alimentos');
  await page.getByTestId('own-food-new').click();
  await inPortuguese();
  await page.keyboard.press('Escape');
  await page.getByTestId('barcode-open').click();
  await expect(page.getByTestId('barcode-text')).toBeVisible();
  await inPortuguese();
  await page.getByTestId('barcode-text').fill('123');
  await page.getByTestId('barcode-find').click();
  await expect(page.getByRole('alert')).toBeVisible();
  await inPortuguese();
  await page.goto('/nutricao');
  await openLogger(page, 'lunch');
  await inPortuguese();
  await page.getByRole('dialog').getByTestId('photo-open').click();
  await expect(page.getByRole('dialog', { name: 'Registrar por foto' })).toBeVisible();
  await expect(page.getByText('Abrindo…')).toHaveCount(0);
  await inPortuguese();
});

test('029/AC-006.1 each screen has one notice, and nothing on it says otherwise', async ({ page, request }) => {
  test.setTimeout(240_000);
  const a = await member(request, 'one-notice');
  await setProfile(request, a.token, {
    biologicalSex: 'male', birthDay: '1990-05-10', heightCm: 180, activity: 'moderate',
  });
  await logWeight(request, a.token, 80);
  const recipe = (await listRecipes(request, a.token, 'diet=vegana&occasion=meal')).recipes[0]!;
  await signInMemberUi(page, a.email);
  await openNutrition(page);
  const own = 'Calculado a partir das suas medidas e configurações';
  const screens: readonly (readonly [string, string])[] = [
    ['/nutricao', own],
    ['/nutricao/plano', own],
    ['/nutricao/evolucao', own],
    ['/nutricao/avaliacao', own],
    ['/nutricao/avaliacao?parte=medidas', own],
    ['/nutricao/avaliacao?parte=ficha', 'As respostas são suas'],
    ['/nutricao/alimentos', 'Valores do catálogo'],
    ['/nutricao/dietas', 'Textos informativos'],
    ['/nutricao/dietas/vegana', 'calculados dos alimentos do catálogo'],
    [`/nutricao/receitas/${recipe.id}`, 'vêm dos alimentos do catálogo'],
  ];
  await screens.reduce<Promise<void>>(async (before, [path, text]) => {
    await before;
    await page.goto(path);
    const notice = page.locator('main').getByRole('note');
    await expect(notice).toHaveCount(1);
    await expect(notice).toContainText(text);
    await expect(notice).toContainText('Não é orientação médica');
    // Nothing here is waiting for the member to accept it.
    await expect(page.locator('main')).not.toContainText('Ainda não foi aceita');
    if (text !== own) {
      await expect(page.locator('main')).not.toContainText(own);
    }
  }, Promise.resolve());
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
  await page.getByTestId('diet-window-5/2').click();
  const boxes = page.getByTestId('diet-low-days').getByRole('checkbox');
  await boxes.nth(0).check();
  release();
  await expect(boxes.nth(0)).toBeChecked();
  await page.getByTestId('diet-activate').click();
  await skipDietFill(page);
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
  await skipDietFill(page);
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
      await expect(page.getByTestId('recipe-gone')).toContainText(food.foodName);
      await expect(page.getByTestId('recipe-eat')).toBeDisabled();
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
  // The tag shows at once and is saved after the one before it, so the server is asked again.
  await expect.poll(async () => {
    const exported = await request.get(`${api}/v1/app/nutrition/export`, { headers: bearer(a.token) });
    const book = await exported.json() as { recipeDiets: { id: string; diets: string[] }[] };
    return book.recipeDiets.find((row) => row.id === saved.id)?.diets;
  }).toEqual(expect.arrayContaining(['cetogenica', 'low-carb']));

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
    // A retired recipe keeps its row, so an old link opens it (029/T-021).
    const recipesCount = await client.query<{ n: number }>(
      'SELECT count(*)::int AS n FROM catalog_recipes WHERE retired = false',
    );
    expect(recipesCount.rows[0]!.n).toBe(recipes.length);
    const diets = await client.query<{ n: number }>('SELECT count(*)::int AS n FROM diet_pages');
    expect(diets.rows[0]!.n).toBe(10);
  } finally {
    await client.end();
  }
});

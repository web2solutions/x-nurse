import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import {
  createOperator, db, foodSnapshotFile, importFoods, member, openLogger, openNutrition, pickFood,
  readDay, resetAttempts, signInCatalogEditorUi, signInMemberUi,
  withFoodCatalogWrite,
} from './nutrition-support';
import choose from './choice';

// Spec 015 (XNU-187): catalog values corrected from USDA SR Legacy. The real rows of the
// catalog go through the real import command, which applies the published values; then the
// real screens read them through the real API and Postgres.

type SnapshotRow = { sourceId: string; namePt: string };

const catalog = JSON.parse(readFileSync(
  new URL('../tools/seed/data/foods.json', import.meta.url),
  'utf8',
)) as SnapshotRow[];

const names = ['Alface', 'Fígado de Frango', 'Queijo coalho', 'Ovo de Galinha'] as const;
type Name = (typeof names)[number];

const rows = names.map((name) => {
  const row = catalog.find((food) => food.namePt === name);
  if (row === undefined) {
    throw new Error(`${name} is not in the catalog`);
  }
  return row;
});

const ids = new Map<Name, string>();

test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  // The import is the path a new database takes, and a later import must keep the values.
  expect(await withFoodCatalogWrite(() => importFoods(foodSnapshotFile(rows)))).toContain('"upserts":4');
  const client = await db();
  try {
    const found = await client.query<{ source_id: string; food_id: string }>(
      'SELECT source_id, food_id FROM food_source_ids WHERE source_id = ANY($1)',
      [rows.map((row) => row.sourceId)],
    );
    names.forEach((name, index) => {
      const match = found.rows.find((row) => row.source_id === rows[index]!.sourceId);
      ids.set(name, match!.food_id);
    });
  } finally {
    await client.end();
  }
});

test.beforeEach(async () => {
  const client = await db();
  try {
    await resetAttempts(client);
  } finally {
    await client.end();
  }
});

const idOf = (name: Name): string => ids.get(name)!;

async function openSheet(page: Page, name: Name): Promise<void> {
  await page.getByTestId('nutrition-nav-alimentos').click();
  await page.getByRole('tab', { name: 'Catálogo' }).click();
  await page.getByTestId('foods-search').fill(name);
  await page.getByTestId(`nutrition-food-${idOf(name)}`).click();
}

test('AC-001.1 and AC-004.1 lettuce adds published vitamin A and fiber to the day', async ({ page, request }) => {
  test.setTimeout(150_000);
  const a = await member(request, 'lettuce');
  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await openLogger(page, 'lunch');
  await pickFood(page, idOf('Alface'), 'Alface');
  await page.getByLabel('Quantidade de Alface').fill('100');
  await page.getByTestId('nutrition-log').click();
  const [entry] = (await readDay(request, a.token)).entries;
  expect(entry!.grams).toBe(100);
  await page.getByTestId(`diary-open-${entry!.id}`).click();
  const detail = page.getByTestId(`diary-detail-${entry!.id}`);
  await expect(detail).toContainText('Vitamina A 370,0 µg');
  await expect(detail).not.toContainText('7405');

  await page.getByTestId('nutrition-nav-evolucao').click();
  await expect(page.getByTestId('chosen-day')).toBeVisible();
  await page.getByRole('tab', { name: 'Qualidade da dieta' }).click();
  // Today is still open, so it has no part in the mean. The chosen day shows it.
  await expect(page.getByTestId('evolution-nutrients')).toContainText('O dia de hoje entra na média amanhã');
  await page.locator('label', { has: page.getByTestId('scope-day') }).click();
  await expect(page.getByTestId('nutrient-fiber')).toContainText('1,3 g');
});

// 024/AC-001.1 preserves the original title. Current acceptance follows.
// AC-002.1 and AC-003.1 the sheets show own-row liver values and no borrowed cheese values.
test('AC-002.1 and AC-003.1 the sheets show published liver and cheese values', async ({ page, request }) => {
  test.setTimeout(150_000);
  const a = await member(request, 'sheets');
  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await openSheet(page, 'Fígado de Frango');
  await expect(page.getByTestId('food-sheet-vitaminB9')).toContainText('588');
  await expect(page.getByTestId('food-sheet-copper')).toContainText('0,49 mg');
  await page.keyboard.press('Escape');

  await openSheet(page, 'Queijo coalho');
  await expect(page.getByTestId('food-sheet-calcium')).toContainText('sem dado');
  await expect(page.getByTestId('food-sheet-phosphorus')).toContainText('sem dado');
  await expect(page.getByTestId('food-sheet-potassium')).toContainText('sem dado');
  await expect(page.getByTestId('food-sheet-sodium')).toContainText('sem dado');
});

test('AC-005.1 an egg is logged by its USDA household measure', async ({ page, request }) => {
  test.setTimeout(150_000);
  const a = await member(request, 'egg');
  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await openLogger(page, 'breakfast');
  await pickFood(page, idOf('Ovo de Galinha'), 'Ovo de Galinha');
  await choose(page.getByLabel('Unidade de Ovo de Galinha'), { label: 'unidade grande (50 g)' });
  await page.getByLabel('Quantidade de Ovo de Galinha').fill('2');
  await page.getByTestId('nutrition-log').click();
  await expect.poll(async () => (await readDay(request, a.token)).entries[0]?.grams).toBe(100);

  await openSheet(page, 'Ovo de Galinha');
  await expect(page.getByTestId('measure-source')).toContainText('USDA FoodData Central');
});

// 024/AC-001.1 preserves the original title. Current acceptance follows.
// AC-006.1 the editor sees only the own-row source.
test('AC-006.1 the catalog editor sees the table, the row, and the closest mark', async ({ page }) => {
  test.setTimeout(150_000);
  await signInCatalogEditorUi(page, createOperator('catalog editor'));
  await page.getByRole('searchbox').fill('Queijo coalho');
  await page.getByTestId(`provenance-${idOf('Queijo coalho')}`).click();
  await expect(page.getByTestId('prov-field-calcium')).not.toContainText('linha mais próxima');
  await expect(page.getByTestId('prov-source-calcium')).toHaveCount(0);
  await page.getByRole('searchbox').fill('Alface');
  await page.getByTestId(`provenance-${idOf('Alface')}`).click();
  await expect(page.getByTestId('prov-source-vitaminA')).toContainText('USDA FoodData Central');
});

test('AC-007.1 a later import keeps every corrected value', async () => {
  test.setTimeout(120_000);
  expect(await withFoodCatalogWrite(() => importFoods(foodSnapshotFile(rows)))).toContain('"upserts":4');
  const client = await db();
  try {
    const values = await client.query<{ nutrient: string; working: string }>(
      `SELECT nutrient, working::text FROM food_nutrients
       WHERE food_id = $1 AND nutrient IN ('vitaminA', 'fiber')`,
      [idOf('Alface')],
    );
    expect(Object.fromEntries(values.rows.map((row) => [row.nutrient, Number(row.working)])))
      .toEqual({ vitaminA: 370, fiber: 1.3 });
  } finally {
    await client.end();
  }
});

test('015/T-007 AC-003.2 and AC-004.2 alligator has no copied fiber in the diet report', async ({
  page, request,
}) => {
  test.setTimeout(150_000);
  const account = await member(request, 'missing-fiber');
  const name = 'Carne de Jacaré';
  const row = catalog.find((food) => food.namePt === name)!;
  const id = await withFoodCatalogWrite(async (client) => {
    expect(importFoods(foodSnapshotFile([row]))).toContain('"upserts":1');
    const result = await client.query<{ food_id: string }>(
      'SELECT food_id FROM food_source_ids WHERE source_id = $1',
      [row.sourceId],
    );
    return result.rows[0]!.food_id;
  });
  await signInMemberUi(page, account.email);
  await openNutrition(page);
  await openLogger(page, 'lunch');
  await pickFood(page, id, name);
  await page.getByLabel(`Quantidade de ${name}`).fill('100');
  await page.getByTestId('nutrition-log').click();
  await expect(page.getByTestId('nutrition-nav-evolucao')).toBeVisible();
  await page.getByTestId('nutrition-nav-evolucao').click();
  await page.getByRole('tab', { name: 'Qualidade da dieta' }).click();
  // 014 omits fiber if no food in this period provided it. A false zero
  // would produce a visible line, as a measured zero does for Truta.
  // Today enters no mean, so the chosen day shows it, and another line proves the report.
  await page.locator('label', { has: page.getByTestId('scope-day') }).click();
  await expect(page.getByTestId('nutrient-vitaminE')).toBeVisible();
  await expect(page.getByTestId('nutrient-fiber')).toHaveCount(0);
  await page.getByTestId('nutrition-nav-alimentos').click();
  await page.getByRole('tab', { name: 'Catálogo' }).click();
  await page.getByTestId('foods-search').fill(name);
  await page.getByTestId(`nutrition-food-${id}`).click();
  await expect(page.getByTestId('food-sheet-fiber')).toContainText('sem dado');
});

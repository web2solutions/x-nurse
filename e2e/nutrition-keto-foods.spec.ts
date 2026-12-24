import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import {
  db, foodSnapshotFile, importFoods, member, openLogger, openNutrition, pickFood,
  readDay, resetAttempts, signInMemberUi,
  withFoodCatalogWrite,
} from './nutrition-support';

// Spec 017 (XNU-207): one Brazilian food and one American food from the ketogenic batch
// go through the real import. The member sheet and the diary then read the published
// carbohydrate and fiber from the real API and Postgres.

type SnapshotRow = {
  sourceId: string;
  namePt: string;
  nutrients: {
    carbohydrate: number | null;
    fiber: number | null;
    protein: number | null;
  };
};

const batch = JSON.parse(readFileSync(
  new URL('../tools/seed/data/keto-foods.json', import.meta.url),
  'utf8',
)) as SnapshotRow[];

const names = ['Limão', 'Truta'] as const;
type Name = (typeof names)[number];

const rowOf = (name: Name): SnapshotRow => {
  const row = batch.find((food) => food.namePt === name);
  if (row === undefined) {
    throw new Error(`${name} is not in the keto batch`);
  }
  return row;
};

const rows = names.map(rowOf);
const ids = new Map<Name, string>();

test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  expect(await withFoodCatalogWrite(() => importFoods(foodSnapshotFile(rows)))).toContain('"upserts":2');
  const client = await db();
  try {
    const found = await client.query<{ source_id: string; food_id: string }>(
      'SELECT source_id, food_id FROM food_source_ids WHERE source_id = ANY($1)',
      [rows.map((row) => row.sourceId)],
    );
    names.forEach((name, index) => {
      const sourceId = rows[index]?.sourceId;
      const match = found.rows.find((row) => row.source_id === sourceId);
      if (match === undefined) {
        throw new Error(`${name} was not imported`);
      }
      ids.set(name, match.food_id);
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

const idOf = (name: Name): string => {
  const id = ids.get(name);
  if (id === undefined) {
    throw new Error(`${name} has no imported id`);
  }
  return id;
};

async function openSheet(page: Page, name: Name): Promise<void> {
  await page.getByTestId('nutrition-nav-alimentos').click();
  await page.getByTestId('foods-search').fill(name);
  await page.getByTestId(`nutrition-food-${idOf(name)}`).click();
  await expect(page.getByTestId(`food-sheet-${idOf(name)}`)).toBeVisible();
}

async function expectMacro(page: Page, label: string, text: string): Promise<void> {
  const term = page.locator('dt').filter({ hasText: new RegExp(`^${label}$`, 'u') });
  await expect(term.locator('xpath=following-sibling::dd[1]')).toHaveText(text);
}

test('scenario 1: Limão and Truta show published carbohydrate and fiber', async ({ page, request }) => {
  test.setTimeout(150_000);
  const lemon = rowOf('Limão');
  const trout = rowOf('Truta');
  expect(lemon.nutrients.carbohydrate).toBe(9.32);
  expect(lemon.nutrients.fiber).toBe(2.8);
  expect(trout.nutrients.carbohydrate).toBe(0);
  expect(trout.nutrients.fiber).toBe(0);
  expect(trout.nutrients.protein).toBe(19.94);

  const a = await member(request, 'keto-sheet');
  await signInMemberUi(page, a.email);
  await openNutrition(page);

  await openSheet(page, 'Limão');
  await expectMacro(page, 'Carboidrato', '9,3 g');
  await expect(page.getByTestId('food-sheet-fiber')).toContainText('2,8 g');
  await page.keyboard.press('Escape');

  await openSheet(page, 'Truta');
  await expectMacro(page, 'Carboidrato', '0,0 g');
  await expectMacro(page, 'Proteína', '19,9 g');
  await expect(page.getByTestId('food-sheet-fiber')).toContainText('0,0 g');
});

test('scenario 1: the diary records Limão with the published fiber and carbohydrate', async ({ page, request }) => {
  test.setTimeout(150_000);
  const a = await member(request, 'keto-diary');
  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await openLogger(page, 'lunch');
  await pickFood(page, idOf('Limão'), 'Limão');
  await page.getByLabel('Quantidade de Limão').fill('100');
  await page.getByTestId('nutrition-log').click();
  const [entry] = (await readDay(request, a.token)).entries;
  expect(entry?.grams).toBe(100);
  expect(entry?.nutrients.carbohydrate).toBe(9.32);
  expect(entry?.nutrients.fiber).toBe(2.8);
  if (entry === undefined) {
    throw new Error('Limão was not logged');
  }
  await page.getByTestId(`diary-open-${entry.id}`).click();
  await expect(page.getByTestId(`diary-detail-${entry.id}`)).toContainText('Fibra 2,8 g');
});

test('AC-009.1: a later import keeps the published fiber of Limão', async ({ page, request }) => {
  test.setTimeout(150_000);
  expect(await withFoodCatalogWrite(() => importFoods(foodSnapshotFile(rows)))).toContain('"upserts":2');
  const client = await db();
  try {
    const values = await client.query<{ working: string }>(
      `SELECT working::text FROM food_nutrients
       WHERE food_id = $1 AND nutrient = 'fiber'`,
      [idOf('Limão')],
    );
    expect(Number(values.rows[0]?.working)).toBe(2.8);
  } finally {
    await client.end();
  }

  const a = await member(request, 'keto-reimport');
  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await openSheet(page, 'Limão');
  await expect(page.getByTestId('food-sheet-fiber')).toContainText('2,8 g');
  await expectMacro(page, 'Carboidrato', '9,3 g');
});

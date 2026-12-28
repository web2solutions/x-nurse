import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import {
  db, foodSnapshotFile, importFoods, member, openLogger, openNutrition, pickFood,
  readDay, resetAttempts, seedFood, signInMemberUi,
  site, withFoodCatalogWrite,
} from './nutrition-support';
import { ptPublicPath, ptSite } from './origins';
import { withLaunchState } from './training-support';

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
  // Another suite may hold the food catalog for the length of one of its tests.
  test.setTimeout(300_000);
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
  await page.getByRole('tab', { name: 'Catálogo' }).click();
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
  await expect(page.getByRole('dialog')).toHaveCount(0);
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

test('017/T-006 AC-005.2 removing both rejected IDs keeps a saved meal readable', async ({
  page, request,
}) => {
  test.setTimeout(150_000);
  const account = await member(request, 'legacy-keto');
  const name = 'Robalo do catálogo anterior';
  await withFoodCatalogWrite(async (client) => {
    const id = await seedFood(client, {
      namePt: name,
      category: 'Outros',
      nutrients: {
        calories: 100, protein: 19, carbohydrate: 0, fiber: 0, fat: 2, sodium: 55,
      },
    });
    await client.query(
      `INSERT INTO food_source_ids (food_id, source_id)
       VALUES ($1, 'usda-sr-legacy-175142'), ($1, 'usda-sr-legacy-174186')`,
      [id],
    );
    await signInMemberUi(page, account.email);
    await openNutrition(page);
    await openLogger(page, 'lunch');
    await pickFood(page, id, name);
    await page.getByLabel(`Quantidade de ${name}`).fill('100');
    await page.getByTestId('nutrition-log').click();
    const [entry] = (await readDay(request, account.token)).entries;
    expect(entry?.grams).toBe(100);
    await client.query('SELECT detach_ineligible_keto_sources()');
    const state = await client.query('SELECT retired FROM foods WHERE id = $1', [id]);
    expect(state.rows).toEqual([{ retired: true }]);
    await page.reload();
    await page.getByRole('tab', { name: 'Refeições' }).click();
    await page.getByTestId(`diary-open-${entry!.id}`).click();
    await expect(page.getByTestId(`diary-detail-${entry!.id}`)).toContainText('Sódio 55,0 mg');
    const [saved] = (await readDay(request, account.token)).entries;
    expect(saved?.nutrients.fiber).toBe(0);
  });
});

test('008/T-123 a later keto import collapses an existing twin, keeping its source', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const oldId = idOf('Truta');
  const alternate = randomUUID();
  await withLaunchState(false, async () => {
    await withFoodCatalogWrite(async (client) => {
      const duplicate = await seedFood(client, { namePt: ' TRUTA ', sourceId: alternate });
      try {
        await client.query(
          `INSERT INTO food_nutrients (food_id, nutrient, working, snapshot)
           SELECT $1, nutrient, working, snapshot FROM food_nutrients
            WHERE food_id = $2 AND working IS NOT NULL`,
          [duplicate, oldId],
        );
        expect(importFoods(foodSnapshotFile([rowOf('Truta')]))).toContain('"upserts":1');
        const mapped = await client.query(
          'SELECT food_id FROM food_source_ids WHERE source_id = ANY($1)',
          [[alternate, rowOf('Truta').sourceId]],
        );
        expect(mapped.rows).toEqual([{ food_id: oldId }, { food_id: oldId }]);
        await page.goto(`${ptSite(site, '/alimentos')}?q=Truta`);
        await expect(page.locator(`[href="${ptPublicPath(`/alimentos/${oldId}`)}"]`).first()).toBeVisible();
        await expect(page.locator(`[href="${ptPublicPath(`/alimentos/${duplicate}`)}"]`)).toHaveCount(0);
      } finally {
        await client.query('DELETE FROM food_source_ids WHERE source_id = $1', [alternate]);
        await client.query(
          'DELETE FROM foods WHERE id = $1 AND NOT EXISTS (SELECT 1 FROM food_source_ids WHERE food_id = $1)',
          [duplicate],
        );
      }
    });
  });
});

(['AB', 'BA'] as const).forEach((order) => {
  test(`008/AC-014.10 two merged sources diverge and stay separate on replay (${order})`, async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const tag = randomUUID().slice(0, 8);
    const namePt = `Truta ${tag}`;
    const a = {
      ...rowOf('Truta'), namePt, nameEn: 'Trout', sourceId: `a-${tag}`,
    };
    const b = { ...a, nameEn: 'River trout', sourceId: `b-${tag}` };
    const pair = order === 'AB' ? [a, b] : [b, a];
    const changed = pair.map((food) => (food === b
      ? { ...food, nutrients: { ...food.nutrients, protein: 31 } } : food));
    await withLaunchState(false, async () => {
      await withFoodCatalogWrite(async (client) => {
        const read = async () => (await client.query<{
          source_id: string; id: string; name_en: string; protein: number; aliases: string[];
        }>(
          `SELECT s.source_id, f.id, f.name_en, n.working::float AS protein,
               ARRAY(SELECT name FROM food_aliases WHERE food_id = f.id) AS aliases
             FROM food_source_ids s JOIN foods f ON s.food_id = f.id
             JOIN food_nutrients n ON n.food_id = f.id AND n.nutrient = 'protein'
            WHERE s.source_id = ANY($1) ORDER BY s.source_id`,
          [[a.sourceId, b.sourceId]],
        )).rows;
        try {
          importFoods(foodSnapshotFile(pair));
          const merged = await read();
          expect(merged).toHaveLength(2);
          expect(merged[0]!.id).toBe(merged[1]!.id);
          expect(merged[0]!.name_en).toBe(a.nameEn);
          expect(merged[0]!.aliases).toEqual([b.nameEn]);
          importFoods(foodSnapshotFile([...pair].reverse()));
          expect(await read()).toEqual(merged);
          const cards = page.locator('[data-design="food-card"]').filter({ hasText: namePt });
          await page.goto(`${ptSite(site, '/alimentos')}?q=${tag}`);
          await expect(cards).toHaveCount(1);
          importFoods(foodSnapshotFile(changed));
          const split = await read();
          expect(split).toEqual([
            { ...merged[0], aliases: [] },
            {
              source_id: b.sourceId,
              id: expect.any(String),
              aliases: [],
              name_en: b.nameEn,
              protein: 31,
            },
          ]);
          expect(split[1]!.id).not.toBe(split[0]!.id);
          importFoods(foodSnapshotFile([...changed].reverse()));
          expect(await read()).toEqual(split);
          await page.reload();
          await expect(cards).toHaveCount(2);
          await expect(cards.getByText('Mesmo nome, composição diferente')).toHaveCount(2);
        } finally {
          await client.query('DELETE FROM foods WHERE name_pt = $1', [namePt]);
        }
      });
    });
  });
});

async function verifyPartialSplit(page: Page, confirmFiber: boolean): Promise<void> {
  test.setTimeout(120_000);
  const tag = randomUUID().slice(0, 8);
  const namePt = `Limão ${tag}`;
  const lemon = rowOf('Limão');
  const a = {
    ...lemon,
    namePt,
    nameEn: 'Lemon',
    sourceId: `a-${tag}`,
    nutrients: { ...lemon.nutrients, fiber: null },
  };
  const b = {
    ...a, nameEn: 'Lemon, raw', sourceId: `b-${tag}`, nutrients: { ...a.nutrients, fiber: 2 },
  };
  await withLaunchState(false, async () => {
    await withFoodCatalogWrite(async (client) => {
      try {
        await client.query(
          `INSERT INTO published_nutrients (source_id, nutrient, value, source, reference, closest)
           VALUES ($1, 'fiber', 2, '008/FR-011', 'partial import', false)`,
          [a.sourceId],
        );
        expect(importFoods(foodSnapshotFile([a, b]))).toContain('"upserts":1');
        if (confirmFiber) {
          await client.query(
            `UPDATE food_nutrients SET working = 3 WHERE nutrient = 'fiber'
               AND food_id = (SELECT food_id FROM food_source_ids WHERE source_id = $1)`,
            [b.sourceId],
          );
          await client.query(
            `INSERT INTO food_confirmations (food_id, field)
             SELECT food_id, 'fiber' FROM food_source_ids WHERE source_id = $1`,
            [b.sourceId],
          );
        }
        const changed = { ...a, nutrients: { ...a.nutrients, protein: 4 } };
        expect(importFoods(foodSnapshotFile([changed]))).toContain('"upserts":2');
        expect(importFoods(foodSnapshotFile([changed]))).toContain('"upserts":1');
        const { rows: split } = await client.query<{
          food_id: string; snapshot: number | null; working: number;
        }>(
          `SELECT s.food_id, n.snapshot::float, n.working::float
             FROM food_source_ids s JOIN food_nutrients n USING (food_id)
            WHERE s.source_id = ANY($1) AND n.nutrient = 'fiber' ORDER BY s.source_id`,
          [[a.sourceId, b.sourceId]],
        );
        expect(split).toHaveLength(2);
        expect(split[0]!.food_id).not.toBe(split[1]!.food_id);
        expect(split[0]).toMatchObject({ snapshot: null, working: 2 });
        const retained = confirmFiber ? 3 : 2;
        expect(split[1]).toMatchObject({ snapshot: 2, working: retained });
        const chart = page.getByTestId('nutrient-compare').getByTestId('compare-fiber');
        await page.goto(`${ptSite(site, '/alimentos')}/${split[0]!.food_id}`);
        await expect(chart).toContainText('2 g');
        await page.goto(`${ptSite(site, '/alimentos')}/${split[1]!.food_id}`);
        await expect(chart).toContainText(`${retained} g`);
      } finally {
        await client.query('DELETE FROM published_nutrients WHERE source_id = $1', [a.sourceId]);
        await client.query('DELETE FROM foods WHERE name_pt = $1', [namePt]);
      }
    });
  });
}

test('008/FR-011 a partial split retains fiber on both public sheets', async ({ page }) => {
  await verifyPartialSplit(page, false);
});

test('008/T-123 a split keeps a confirmed fiber value separate from its snapshot', async ({ page }) => {
  await verifyPartialSplit(page, true);
});

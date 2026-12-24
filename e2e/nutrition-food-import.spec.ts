import { execFile } from 'node:child_process';
import { rmSync } from 'node:fs';
import { dirname } from 'node:path';
import { promisify } from 'node:util';
import { expect, test } from '@playwright/test';
import EngineeringProcess from '../tools/tooling/engineering-process.mjs';
import {
  api, bearer, db, foodSnapshotFile, importFoods, member, resetAttempts, site,
} from './nutrition-support';
import { withLaunchState } from './training-support';

// 008/T-113: the food import against the real database — twins, flags, gaps, defaults,
// confirmed values, unknown categories, and the missing-file stop. Real CLI, real Postgres.

test.beforeEach(async () => {
  const client = await db();
  try {
    await resetAttempts(client);
  } finally {
    await client.end();
  }
});

const tag = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

async function foodBySource(client: import('./nutrition-support').Db, sourceId: string) {
  const { rows } = await client.query<{
    id: string; name_pt: string | null; category: string; flags: string[];
    serving_unit: string | null; serving_size_grams: string | null;
    serving_marked_default: boolean;
    snapshot_serving_unit: string | null; snapshot_serving_size_grams: string | null;
  }>(
    `SELECT f.id, f.name_pt, f.category, f.flags, f.serving_unit, f.serving_size_grams,
            f.serving_marked_default, f.snapshot_serving_unit, f.snapshot_serving_size_grams
     FROM food_source_ids s JOIN foods f ON f.id = s.food_id WHERE s.source_id = $1`,
    [sourceId],
  );
  return rows;
}

test('AC-001.1 to AC-001.3 a member searches, picks, and logs an imported food', async ({ request }) => {
  test.setTimeout(120_000);
  const sourceId = `ac001-${tag()}`;
  const name = `Batata e2e ${tag()}`;
  expect(importFoods(foodSnapshotFile([{
    sourceId,
    namePt: name,
    nameEn: null,
    category: 'Vegetais',
    servingUnit: 'g',
    servingSizeGrams: 100,
    nutrients: {
      calories: 77, protein: 2, carbohydrate: 17, fat: 0.1,
    },
  }]))).toContain('"upserts":1');

  const a = await member(request, 'ac001');
  const search = await request.get(`${api}/v1/app/nutrition/foods?q=${encodeURIComponent(name)}`, {
    headers: bearer(a.token),
  });
  const { foods } = await search.json() as { foods: { id: string; namePt: string }[] };
  expect(foods).toHaveLength(1);

  const log = await request.post(`${api}/v1/app/nutrition/diary`, {
    headers: bearer(a.token),
    data: { foodId: foods[0]!.id, quantity: 100, unit: 'g' },
  });
  expect(log.status()).toBe(201);
  const entry = await log.json() as { grams: number; nutrients: Record<string, number> };
  expect(entry.grams).toBe(100);
  expect(entry.nutrients.protein).toBe(2);
});

test('AC-011.1 exact twins collapse to one food with both source ids and both English names', async () => {
  test.setTimeout(120_000);
  const name = `Gêmeo ${tag()}`;
  const out = importFoods(foodSnapshotFile([
    {
      sourceId: `twin-a-${tag()}`,
      namePt: name,
      nameEn: 'Twin one',
      category: 'Frutas',
      servingUnit: 'g',
      servingSizeGrams: 100,
      nutrients: { calories: 50, protein: 1 },
    },
    {
      sourceId: `twin-b-${tag()}`,
      namePt: name,
      nameEn: 'Twin two',
      category: 'Frutas',
      servingUnit: 'g',
      servingSizeGrams: 100,
      nutrients: { calories: 50, protein: 1 },
    },
  ]));
  expect(out).toContain('"collapsedTwins":1');

  const client = await db();
  try {
    const { rows } = await client.query<{ id: string }>(
      'SELECT id FROM foods WHERE name_pt = $1',
      [name],
    );
    expect(rows).toHaveLength(1);
    const ids = await client.query<{ source_id: string }>(
      'SELECT source_id FROM food_source_ids WHERE food_id = $1',
      [rows[0]!.id],
    );
    expect(ids.rows).toHaveLength(2);
    const aliases = await client.query<{ name: string }>(
      'SELECT name FROM food_aliases WHERE food_id = $1',
      [rows[0]!.id],
    );
    const food = await client.query<{ name_en: string | null }>(
      'SELECT name_en FROM foods WHERE id = $1',
      [rows[0]!.id],
    );
    // Both English names survive: one as the display name, the other as an alias.
    const allNames = [food.rows[0]!.name_en, ...aliases.rows.map((row) => row.name)];
    expect(allNames).toEqual(expect.arrayContaining(['Twin one', 'Twin two']));
  } finally {
    await client.end();
  }
});

test('AC-011.2 twins with different protein stay two foods and the pair is flagged', async () => {
  test.setTimeout(120_000);
  const name = `Par ${tag()}`;
  const out = importFoods(foodSnapshotFile([
    {
      sourceId: `pair-a-${tag()}`,
      namePt: name,
      nameEn: null,
      category: 'Frutas',
      servingUnit: 'g',
      servingSizeGrams: 100,
      nutrients: { calories: 50, protein: 1 },
    },
    {
      sourceId: `pair-b-${tag()}`,
      namePt: name,
      nameEn: null,
      category: 'Frutas',
      servingUnit: 'g',
      servingSizeGrams: 100,
      nutrients: { calories: 50, protein: 9 },
    },
  ]));
  expect(out).toContain('"nameConflicts":1');

  const client = await db();
  try {
    const { rows } = await client.query<{ flags: string[] }>(
      'SELECT flags FROM foods WHERE name_pt = $1',
      [name],
    );
    expect(rows).toHaveLength(2);
    expect(rows[0]!.flags.length + rows[1]!.flags.length).toBeGreaterThan(0);
  } finally {
    await client.end();
  }
});

test('AC-011.3 an empty serving defaults to 100 g marked default and keeps the snapshot empty', async () => {
  test.setTimeout(120_000);
  const sourceId = `serving-${tag()}`;
  expect(importFoods(foodSnapshotFile([{
    sourceId,
    namePt: `Porção ${tag()}`,
    nameEn: null,
    category: 'Outros',
    servingUnit: null,
    servingSizeGrams: null,
    nutrients: { calories: 10 },
  }]))).toContain('"upserts":1');

  const client = await db();
  try {
    const rows = await foodBySource(client, sourceId);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.serving_unit).toBe('g');
    expect(Number(rows[0]!.serving_size_grams)).toBe(100);
    expect(rows[0]!.serving_marked_default).toBe(true);
    expect(rows[0]!.snapshot_serving_unit).toBeNull();
    expect(rows[0]!.snapshot_serving_size_grams).toBeNull();
  } finally {
    await client.end();
  }
});

test('AC-011.4 a calorie mismatch is stored on the original numbers and flagged, not dropped', async () => {
  test.setTimeout(120_000);
  const sourceId = `mismatch-${tag()}`;
  const out = importFoods(foodSnapshotFile([{
    sourceId,
    namePt: `Mismatch ${tag()}`,
    nameEn: null,
    category: 'Outros',
    servingUnit: 'g',
    servingSizeGrams: 100,
    // 4*10 + 4*10 + 9*10 = 170 kcal of macros against 900 declared.
    nutrients: {
      calories: 900, protein: 10, carbohydrate: 10, fat: 10,
    },
  }]));
  expect(out).toContain('"calorieMismatches":1');
  expect(out).toContain('"upserts":1');

  const client = await db();
  try {
    const rows = await foodBySource(client, sourceId);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.flags).toContain('calorie-mismatch');
    const nutrients = await client.query<{ snapshot: string }>(
      "SELECT snapshot::text FROM food_nutrients WHERE food_id = $1 AND nutrient = 'calories'",
      [rows[0]!.id],
    );
    expect(Number(nutrients.rows[0]!.snapshot)).toBe(900);
  } finally {
    await client.end();
  }
});

test('AC-011.5 a negative iron clears the working value as a gap and keeps the snapshot', async () => {
  test.setTimeout(120_000);
  const sourceId = `negative-${tag()}`;
  const out = importFoods(foodSnapshotFile([{
    sourceId,
    namePt: `Negativo ${tag()}`,
    nameEn: null,
    category: 'Outros',
    servingUnit: 'g',
    servingSizeGrams: 100,
    nutrients: { calories: 100, iron: -5 },
  }]));
  expect(out).toContain('"negativeGaps":1');

  const client = await db();
  try {
    const rows = await foodBySource(client, sourceId);
    expect(rows).toHaveLength(1);
    const nutrient = await client.query<{ snapshot: string | null; working: string | null }>(
      "SELECT snapshot::text, working::text FROM food_nutrients WHERE food_id = $1 AND nutrient = 'iron'",
      [rows[0]!.id],
    );
    expect(Number(nutrient.rows[0]!.snapshot)).toBe(-5);
    expect(nutrient.rows[0]!.working).toBeNull();
  } finally {
    await client.end();
  }
});

// XNU-304. Hold one existing food so both real processes reach a lock together.
// No table lock, sleep or dependency on other suites' source IDs.
async function overlappingImports(foodId: string, snapshots: unknown[][]) {
  const label = `food-import-${tag()}`;
  const files = snapshots.map(foodSnapshotFile);
  const blocker = await db();
  let finished: Promise<PromiseSettledResult<string>[]> | undefined;
  try {
    await blocker.query('BEGIN');
    await blocker.query('SELECT id FROM foods WHERE id = $1 FOR UPDATE', [foodId]);
    const runs = files.map(async (file) => {
      const { stdout } = await promisify(execFile)(
        process.execPath,
        new EngineeringProcess().cliArguments('e2e/import-food-process.mjs', [file]),
        { env: { ...process.env, PGAPPNAME: label }, timeout: 60_000 },
      );
      return stdout;
    });
    finished = Promise.allSettled(runs);
    await expect.poll(async () => {
      await blocker.query('SELECT pg_stat_clear_snapshot()');
      const result = await blocker.query(
        `SELECT pid FROM pg_stat_activity
          WHERE application_name = $1 AND wait_event_type = 'Lock'`,
        [label],
      );
      return result.rowCount;
    }, { timeout: 20_000 }).toBe(2);
    // The confirmed protein changes while the imports are waiting. They must read
    // this committed override rather than the old value from a stale plan.
    await blocker.query(
      "UPDATE food_nutrients SET working = 12 WHERE food_id = $1 AND nutrient = 'protein'",
      [foodId],
    );
    await blocker.query('COMMIT');
    return await Promise.all(runs);
  } finally {
    await blocker.end();
    await finished;
    files.forEach((file) => rmSync(dirname(file), { recursive: true, force: true }));
  }
}

test('AC-011.6 an operator-confirmed protein survives a later snapshot change', async ({ page, request }) => {
  test.setTimeout(120_000);
  const sourceId = `confirm-${tag()}`;
  const name = `Confirmado ${tag()}`;
  const row = {
    sourceId,
    namePt: name,
    nameEn: null,
    category: 'Carnes',
    servingUnit: 'g',
    servingSizeGrams: 100,
    nutrients: { calories: 100, protein: 10 },
  };
  expect(importFoods(foodSnapshotFile([row]))).toContain('"upserts":1');

  const client = await db();
  let foodId = '';
  try {
    foodId = (await foodBySource(client, sourceId))[0]!.id;
    // The operator confirmation of 008/FR-016: protein confirmed at the working value.
    await client.query(
      'INSERT INTO food_confirmations (food_id, field) VALUES ($1, $2)',
      [foodId, 'protein'],
    );
  } finally {
    await client.end();
  }

  const changed = {
    ...row,
    nutrients: { calories: 100, protein: 30 },
  };
  const fresh = { ...row, namePt: `Novo ${tag()}`, sourceId: `new-${tag()}` };
  expect(await overlappingImports(foodId, [[changed, fresh], [fresh, changed]]))
    .toEqual(['upserts=2', 'upserts=2']);

  const check = await db();
  try {
    const [owner] = await foodBySource(check, fresh.sourceId);
    if (!owner) {
      throw new Error('Missing imported food');
    }
    expect((await check.query('SELECT id FROM foods WHERE name_pt = $1', [fresh.namePt])).rows)
      .toEqual([{ id: owner.id }]);
    expect(importFoods(foodSnapshotFile([fresh]))).toContain('"upserts":1');
    expect((await foodBySource(check, fresh.sourceId)).map(({ id }) => id)).toEqual([owner.id]);
    expect((await foodBySource(check, sourceId)).map(({ id }) => id)).toEqual([foodId]);
    const nutrient = await check.query<{ snapshot: string; working: string }>(
      "SELECT snapshot::text, working::text FROM food_nutrients WHERE food_id = $1 AND nutrient = 'protein'",
      [foodId],
    );
    expect(Number(nutrient.rows[0]!.working)).toBe(12);
    expect(Number(nutrient.rows[0]!.snapshot)).toBe(30);
    await withLaunchState(false, async () => {
      const confirmed = await request.get(`${api}/v1/public/alimentos/${foodId}`);
      expect(confirmed.status()).toBe(200);
      expect(await confirmed.json()).toMatchObject({
        fields: expect.arrayContaining([expect.objectContaining({
          field: 'protein',
          values: [{ kind: 'working', value: 12 }, { kind: 'snapshot', value: 30 }],
        })]),
      });
      await page.goto(`${site}/alimentos/${foodId}`);
      await expect(page.getByRole('heading', { name })).toBeVisible();
      const protein = page.getByTestId('food-field-protein');
      await expect(protein).toContainText(/12 g\s*valor de trabalho/u);
      await expect(protein).toContainText(/30 g\s*importado/u);
      const response = await request.get(`${api}/v1/public/alimentos/${owner.id}`);
      expect(response.status()).toBe(200);
      expect(await response.json()).toMatchObject({ namePt: fresh.namePt });
      await page.goto(`${site}/alimentos/${owner.id}`);
      await expect(page.getByRole('heading', { name: fresh.namePt })).toBeVisible();
      await expect(page.getByTestId('food-field-protein')).toContainText(/10 g\s*valor de trabalho/u);
    });
  } finally {
    await check.end();
  }
});

test('AC-011.7 an unknown category lands on Outros and the food is flagged', async () => {
  test.setTimeout(120_000);
  const sourceId = `category-${tag()}`;
  const out = importFoods(foodSnapshotFile([{
    sourceId,
    namePt: `Categoria ${tag()}`,
    nameEn: null,
    category: 'Inventada',
    servingUnit: 'g',
    servingSizeGrams: 100,
    nutrients: { calories: 10 },
  }]));
  expect(out).toContain('"unknownCategories":1');

  const client = await db();
  try {
    const rows = await foodBySource(client, sourceId);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.category).toBe('Outros');
    expect(rows[0]!.flags).toContain('unknown-category');
  } finally {
    await client.end();
  }
});

test('AC-018.1 a missing snapshot file stops the run before any write', async () => {
  test.setTimeout(120_000);
  // The CLI must read the snapshot before it touches the database. Pointing it at a
  // database that does not exist turns any premature query or write into a connection
  // error, so the missing-file message proves the stop happened first. A food count on
  // the shared database cannot prove this: parallel suites import foods of their own.
  const missing = '/tmp/e2e-food-snapshot-that-does-not-exist.json';
  const url = new URL(process.env.DATABASE_URL ?? 'postgres://invalid.invalid/');
  url.pathname = '/xnurse_e2e_missing_snapshot_guard';
  const out = importFoods(missing, { DATABASE_URL: url.toString() });
  expect(out).toContain('exit:2');
  expect(out).toContain('nothing written');
  expect(out).toContain(`food snapshot file not found: ${missing}`);
});

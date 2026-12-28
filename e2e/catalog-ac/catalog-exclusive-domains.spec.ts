import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  expect, test, type APIRequestContext, type Page,
} from '@playwright/test';
import EngineeringProcess from '../../tools/tooling/engineering-process.mjs';
import { origins, ptSite } from '../origins';
import {
  accountId, api, bearer, db, foodSnapshotFile, importFoods, logInto, logMeal, member,
  readDay, seedFood, shiftDay,
  signInMemberUi, site,
} from '../nutrition-support';
import { withLaunchState } from '../training-support';

// 023/FR-001, FR-007, FR-010, FR-012 and 008/FR-010, FR-014: pharmacopoeia stays on
// /suplementos, leftover food rows stay off public food surfaces, harm control
// lists supplies only, a newly sourced nutrient is visible, and source keys stay
// off the public response. Real seed, API, screens, and Postgres.

type PharmacopoeiaRow = {
  sourceId: string;
  nameEn: string | null;
  scientificName: string;
  slug: string;
};
type SnapshotRow = {
  sourceId: string;
  namePt: string;
  nutrients: Record<string, number | null>;
};
type PublicFood = { id: string; namePt: string | null; nameEn: string | null };

// 024/T-019. The diary screen and its API must use this isolated catalog database.
test.use({ baseURL: origins.web });

const pharmacopoeia = JSON.parse(readFileSync(
  new URL('../../tools/seed/data/pharmacopoeia-items.json', import.meta.url),
  'utf8',
)) as PharmacopoeiaRow[];
const foods = JSON.parse(readFileSync(
  new URL('../../tools/seed/data/foods.json', import.meta.url),
  'utf8',
)) as SnapshotRow[];

const keto = JSON.parse(readFileSync(
  new URL('../../tools/seed/data/keto-foods.json', import.meta.url),
  'utf8',
)) as SnapshotRow[];

const item = pharmacopoeia[0];
const flax = foods.find((food) => food.namePt === 'Semente de Linhaça');
const salami = keto.find((food) => food.namePt === 'Salame');
const steroidCollateral = 'Acne da sessão exclusiva';
const proteinRanking = 'Mais proteína';
const carbohydrateRanking = 'Mais carboidrato';
const fatRanking = 'Mais gordura';
const calorieRanking = 'Menos kcal';
const otherRankings = [carbohydrateRanking, fatRanking, calorieRanking] as const;
const allRankings = [proteinRanking, carbohydrateRanking, fatRanking, calorieRanking] as const;

function runProductionSeed(): void {
  const root = fileURLToPath(new URL('../..', import.meta.url));
  const seeded = spawnSync(
    process.execPath,
    new EngineeringProcess().cliArguments('tools/seed/src/seed-cli.ts'),
    {
      cwd: root,
      env: { ...process.env, APP_ENV: 'production' },
      encoding: 'utf8',
    },
  );
  expect(seeded.status, `${seeded.stdout}\n${seeded.stderr}`).toBe(0);
}

async function foodIdOf(sourceId: string): Promise<string> {
  const client = await db();
  try {
    const found = await client.query<{ food_id: string }>(
      'SELECT food_id FROM food_source_ids WHERE source_id = $1',
      [sourceId],
    );
    return found.rows[0]?.food_id ?? '';
  } finally {
    await client.end();
  }
}

async function publicFoods(request: APIRequestContext, query = ''): Promise<PublicFood[]> {
  const suffix = query === '' ? '' : `?q=${encodeURIComponent(query)}`;
  const response = await request.get(`${api}/v1/public/alimentos${suffix}`);
  expect(response.status()).toBe(200);
  const body = await response.json() as { foods: PublicFood[] };
  return body.foods;
}

/** Check the rendered count against the isolated API while the page settles. */
async function expectPublicFoodHeading(page: Page, request: APIRequestContext): Promise<void> {
  await expect.poll(async () => {
    const count = (await publicFoods(request)).length;
    await page.goto(`${ptSite(site, '/alimentos')}`);
    const heading = await page.getByRole('heading', { level: 1 }).innerText();
    return heading === `${count} alimentos`;
  }, { timeout: 20_000 }).toBe(true);
}

async function expectHomeFoodCount(
  page: Page,
  request: APIRequestContext,
): Promise<void> {
  await expect.poll(async () => {
    const count = (await publicFoods(request)).length;
    await page.goto(ptSite(site, '/'));
    const label = count === 1 ? 'alimento' : 'alimentos';
    const shown = await page.locator('[data-live-count="food"]').innerText();
    return shown === `${count.toLocaleString('pt-BR')} ${label}`;
  }, { timeout: 20_000 }).toBe(true);
}

test('023 exclusive lists, leftover diary meal, sourced nutrient, and no source key', async ({
  page, request,
}) => {
  test.setTimeout(900_000);
  if (item === undefined || flax === undefined || salami === undefined) {
    throw new Error('the pharmacopoeia item, flax seed, or salami is missing');
  }
  expect(flax.nutrients.vitaminK).toBeNull();
  expect(salami.nutrients.vitaminE).toBeNull();
  runProductionSeed();

  const leftoverName = `Leftover ${item.nameEn ?? item.scientificName}`;
  const ordinaryName = `Creatina lista ${Date.now()}`;
  const linkedName = `Creatina ligada ${Date.now()}`;
  const client = await db();
  let leftoverId = '';
  let ordinaryId = '';
  let linkedId = '';
  let productId = '';
  try {
    const existing = await client.query<{ food_id: string }>(
      'SELECT food_id FROM food_source_ids WHERE source_id = $1',
      [item.sourceId],
    );
    await client.query(
      `DELETE FROM diary_entries
       WHERE food_id IN (
         SELECT id FROM foods
         WHERE name_pt LIKE 'Creatina lista %' OR name_pt LIKE 'Creatina ligada %'
       )`,
    );
    await client.query(
      'DELETE FROM foods WHERE name_pt LIKE \'Creatina lista %\'',
    );
    leftoverId = existing.rows[0]?.food_id ?? await seedFood(client, {
      namePt: leftoverName,
      nameEn: item.nameEn ?? item.scientificName,
      category: 'Suplementos',
      sourceId: item.sourceId,
      nutrients: {
        calories: 10, protein: 99, carbohydrate: 1, fat: 0,
      },
      confirmedFields: ['calories', 'protein', 'carbohydrate', 'fat'],
    });
    await client.query(
      `DELETE FROM foods
       WHERE name_pt = $1
         AND id <> $2
         AND NOT EXISTS (
           SELECT 1 FROM food_source_ids s WHERE s.food_id = foods.id
         )`,
      [leftoverName, leftoverId],
    );
    ordinaryId = await seedFood(client, {
      namePt: ordinaryName,
      category: 'Suplementos',
      nutrients: {
        calories: 40, protein: 99, carbohydrate: 0, fat: 0,
      },
      confirmedFields: ['calories', 'protein', 'carbohydrate', 'fat'],
    });
    const product = await client.query<{ id: string }>(
      "SELECT id FROM products WHERE slug = 'anastrozole'",
    );
    productId = product.rows[0]?.id ?? '';
    expect(productId).not.toBe('');
    linkedId = await seedFood(client, {
      namePt: linkedName,
      category: 'Suplementos',
      nutrients: {
        calories: 0, protein: 0, carbohydrate: 0, fat: 0,
      },
      confirmedFields: ['calories'],
    });
    await client.query(
      'UPDATE foods SET catalog_product_id = $1 WHERE id = $2',
      [productId, linkedId],
    );
    await client.query(
      `UPDATE products
       SET guide = COALESCE(guide, '{}'::jsonb) || $1::jsonb
       WHERE slug = 'proviron'`,
      [JSON.stringify({
        scalars: {},
        texts: {},
        reconstitution: null,
        syringe: null,
        protocolTiers: null,
        blendComponents: null,
        gaps: [],
        insights: {
          sideEffects: [{
            name: steroidCollateral,
            tier: 'common',
            incidencePct: null,
            placeboPct: null,
            mitigation: null,
          }],
        },
      })],
    );
  } finally {
    await client.end();
  }
  runProductionSeed();

  const flaxId = await foodIdOf(flax.sourceId);
  const salamiId = await foodIdOf(salami.sourceId);
  expect(flaxId).not.toBe('');
  expect(salamiId).not.toBe('');
  const confirm = await db();
  try {
    await confirm.query(
      `INSERT INTO food_confirmations (food_id, field)
       SELECT $1, 'vitaminK'
       WHERE NOT EXISTS (
         SELECT 1 FROM food_confirmations WHERE food_id = $1 AND field = 'vitaminK'
       )`,
      [flaxId],
    );
    await confirm.query(
      `INSERT INTO food_confirmations (food_id, field)
       SELECT $1, 'calories'
       WHERE NOT EXISTS (
         SELECT 1 FROM food_confirmations WHERE food_id = $1 AND field = 'calories'
       )`,
      [flaxId],
    );
    await confirm.query(
      `INSERT INTO food_confirmations (food_id, field)
       SELECT $1, 'vitaminE'
       WHERE NOT EXISTS (
         SELECT 1 FROM food_confirmations WHERE food_id = $1 AND field = 'vitaminE'
       )`,
      [salamiId],
    );
    await confirm.query(
      `INSERT INTO food_confirmations (food_id, field)
       SELECT $1, 'calories'
       WHERE NOT EXISTS (
         SELECT 1 FROM food_confirmations WHERE food_id = $1 AND field = 'calories'
       )`,
      [salamiId],
    );
  } finally {
    await confirm.end();
  }

  const listed = await publicFoods(request);
  const census = await db();
  try {
    // 019/T-010: compare IDs, since a missing row and a duplicate can cancel in a count.
    const active = await census.query<{ id: string }>(
      `SELECT id FROM foods f
       WHERE NOT retired AND NOT EXISTS (
         SELECT 1 FROM food_source_ids s
         WHERE s.food_id = f.id AND starts_with(s.source_id, 'api-i-')
       )`,
    );
    expect(listed.map((food) => food.id).sort()).toEqual(active.rows.map((row) => row.id).sort());
  } finally {
    await census.end();
  }
  expect(listed.map((food) => food.id)).not.toContain(leftoverId);
  expect(listed.some((food) => food.namePt === ordinaryName)).toBe(true);
  expect((await publicFoods(request, leftoverName)).map((food) => food.id)).toEqual([]);
  expect((await publicFoods(request, 'Serenoa')).some((food) => (
    (food.namePt ?? '').includes('Serenoa') || (food.nameEn ?? '').includes('Serenoa')
  ))).toBe(false);

  await page.goto(`${ptSite(site, '/alimentos')}?q=${encodeURIComponent(leftoverName)}`);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('0 alimentos');
  await expect(page.locator('[data-design="food-card"]').filter({ hasText: leftoverName })).toHaveCount(0);
  await page.goto(`${ptSite(site, '/alimentos')}?q=${encodeURIComponent(ordinaryName)}`);
  await expect(page.locator('[data-design="food-card"]').filter({ hasText: ordinaryName })).toBeVisible();
  await page.goto(`${ptSite(site, '/alimentos')}?q=${encodeURIComponent(item.scientificName)}`);
  await expect(page.locator('[data-design="food-card"]').filter({ hasText: item.scientificName })).toHaveCount(0);
  await page.goto(`${ptSite(site, '/alimentos')}?q=Serenoa`);
  await expect(page.locator('[data-design="food-card"]').filter({ hasText: 'Serenoa' })).toHaveCount(0);
  await page.goto(`${ptSite(site, '/alimentos')}?categoria=${encodeURIComponent('Suplementos')}`);
  await page.getByRole('button', { name: proteinRanking }).click();
  await expect(page.getByRole('list', { name: proteinRanking })).toContainText(ordinaryName);
  await expect(page.getByRole('list', { name: proteinRanking })).not.toContainText(leftoverName);
  // A macronutrient that no remaining food has leads nothing, so that ranking is absent.
  await otherRankings.reduce(async (previous, ranking) => {
    await previous;
    const button = page.getByRole('button', { name: ranking });
    if (await button.count() > 0) {
      // The first ranking is pressed from the start, so its click does not prove that the page
      // answers. A click before React starts is lost, so this one repeats until it takes effect.
      await expect(async () => {
        await button.click();
        await expect(button).toHaveAttribute('aria-pressed', 'true', { timeout: 1_000 });
      }).toPass({ timeout: 15_000 });
      await expect(page.getByRole('list', { name: ranking })).not.toContainText(leftoverName);
    }
  }, Promise.resolve());
  await expectPublicFoodHeading(page, request);
  await expect(page.locator('[data-design="food-card"]').filter({ hasText: leftoverName })).toHaveCount(0);
  await allRankings.reduce(async (previous, ranking) => {
    await previous;
    await page.getByRole('button', { name: ranking }).click();
    await expect(page.getByRole('list', { name: ranking })).not.toContainText(leftoverName);
  }, Promise.resolve());

  await expectHomeFoodCount(page, request);

  await page.goto(`${ptSite(site, '/suplementos')}?q=${encodeURIComponent(item.scientificName)}`);
  await expect(page.getByRole('link', { name: item.scientificName })).toBeVisible();
  await page.goto(`${ptSite(site, '/suplementos')}/serenoa`);
  await expect(page.getByText('Serenoa repens', { exact: true })).toBeVisible();

  const leftoverPage = await request.get(`${ptSite(site, '/alimentos')}/${leftoverId}`);
  expect(leftoverPage.status()).toBe(404);
  const leftoverApi = await request.get(`${api}/v1/public/alimentos/${leftoverId}`);
  expect(leftoverApi.status()).toBe(404);

  await withLaunchState(true, async () => {
    await page.goto(`${ptSite(site, '/alimentos')}?q=${encodeURIComponent(leftoverName)}`);
    await expect(page.locator('[data-design="food-card"]').filter({ hasText: leftoverName })).toHaveCount(0);
    const launched = await publicFoods(request);
    expect(launched.map((food) => food.id)).not.toContain(leftoverId);

    const sitemap = await request.get(`${api}/v1/public/nutrition/sitemap`);
    expect(sitemap.status()).toBe(200);
    const body = await sitemap.json() as { entries: string[] };
    expect(body.entries).not.toContain(`/alimentos/${leftoverId}`);
    const siteMap = await request.get(`${site}/sitemap.xml`);
    expect(await siteMap.text()).not.toContain(`/alimentos/${leftoverId}`);

    const flaxApi = await request.get(`${api}/v1/public/alimentos/${flaxId}`);
    expect(flaxApi.status()).toBe(200);
    const flaxBody = await flaxApi.json() as {
      fields: { field: string; values: { value: number }[] }[];
    };
    const vitaminK = flaxBody.fields.find((field) => field.field === 'vitaminK');
    expect(vitaminK?.values[0]?.value).toBe(4.3);
    expect(flaxBody.fields.find((field) => field.field === 'collagen')).toBeUndefined();
    const flaxText = JSON.stringify(flaxBody);
    expect(flaxText).not.toContain('169414');
    expect(flaxText).not.toContain('FoodData');
    expect(flaxText).not.toContain('sourceId');
    expect(flaxText).not.toContain('fdcId');
    expect(Object.keys(flaxBody)).not.toContain('sourceId');

    await page.goto(`${ptSite(site, '/alimentos')}/${flaxId}`);
    await expect(page.getByTestId('food-reading')).toContainText('Vitamina K');
    await expect(page.getByTestId('food-reading')).toContainText('4,3');
    await expect(page.getByText('Colágeno', { exact: true })).toHaveCount(0);
    const flaxHtml = await page.content();
    expect(flaxHtml).not.toContain('169414');
    expect(flaxHtml).not.toContain('FoodData Central');
    expect(flaxHtml).not.toContain('fdcId');
    expect(flaxHtml).not.toContain('sourceId');

    const salamiApi = await request.get(`${api}/v1/public/alimentos/${salamiId}`);
    expect(salamiApi.status()).toBe(200);
    const salamiBody = await salamiApi.json() as {
      fields: { field: string; values: { value: number }[] }[];
    };
    const vitaminE = salamiBody.fields.find((field) => field.field === 'vitaminE');
    expect(vitaminE?.values[0]?.value).toBe(0.22);
    const salamiText = JSON.stringify(salamiBody);
    expect(salamiText).not.toContain('5684');
    expect(salamiText).not.toContain('Canadian Nutrient');
    expect(salamiText).not.toContain('FoodData');
    expect(salamiText).not.toContain('sourceId');
    expect(salamiText).not.toContain('fdcId');
    expect(Object.keys(salamiBody)).not.toContain('sourceId');

    await page.goto(`${ptSite(site, '/alimentos')}/${salamiId}`);
    await expect(page.getByTestId('food-reading')).toContainText('Vitamina E');
    await expect(page.getByTestId('food-reading')).toContainText('0,22');
    const salamiHtml = await page.content();
    expect(salamiHtml).not.toContain('5684');
    expect(salamiHtml).not.toContain('Canadian Nutrient');
    expect(salamiHtml).not.toContain('FoodData Central');
    expect(salamiHtml).not.toContain('fdcId');
    expect(salamiHtml).not.toContain('sourceId');
  });

  await page.goto(`${ptSite(site, '/controle-de-danos')}`);
  await expect(page.getByRole('link', { name: 'Anastrozole' }).first()).toBeVisible();
  await expect(page.getByRole('link', { name: 'Proviron' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'AC-262536' })).toHaveCount(0);
  await expect(page.getByText(steroidCollateral)).toHaveCount(0);
  // XNU-329: the grid holds every item of the domain; a steroid or a SARM is never one of them.
  await page.goto(`${ptSite(site, '/controle-de-danos')}?vista=grade`);
  const cards = page.locator('[data-design="product-card"]');
  await expect(cards.filter({ hasText: 'Anastrozole' }).first()).toBeVisible();
  await expect(cards.filter({ hasText: 'Proviron' })).toHaveCount(0);
  await expect(cards.filter({ hasText: 'AC-262536' })).toHaveCount(0);
  await page.goto(`${ptSite(site, '/esteroides')}`);
  await expect(page.getByRole('link', { name: 'Proviron' })).toBeVisible();
  await page.goto(`${ptSite(site, '/esteroides')}/proviron`);
  await expect(page.getByText(steroidCollateral)).toBeVisible();
  await page.goto(ptSite(site, '/sarms'));
  await expect(page.getByRole('link', { name: 'AC-262536' })).toBeVisible();
  await page.goto(`${ptSite(site, '/peptideos')}`);
  await expect(page.getByRole('link', { name: 'BPC-157' })).toBeVisible();
  await page.goto(`${ptSite(site, '/controle-de-danos')}`);
  await expect(page.getByRole('link', { name: 'BPC-157' })).toHaveCount(0);

  const account = await member(request, 'leftover');
  const before = await db();
  let stockBefore = 0;
  let dosesBefore = 0;
  try {
    stockBefore = (await before.query<{ n: number }>(
      'SELECT count(*)::int AS n FROM inventory_items',
    )).rows[0]?.n ?? 0;
    dosesBefore = (await before.query<{ n: number }>(
      'SELECT count(*)::int AS n FROM scheduled_doses',
    )).rows[0]?.n ?? 0;
  } finally {
    await before.end();
  }
  const diaryDay = await request.get(`${api}/v1/app/nutrition/diary`, {
    headers: bearer(account.token),
  });
  expect(diaryDay.status()).toBe(200);
  const { localDay } = await diaryDay.json() as { localDay: string };
  const history = await db();
  let entryId = '';
  try {
    const memberId = await accountId(history, account.email);
    entryId = randomUUID();
    await history.query(
      `INSERT INTO diary_entries
         (id, account_id, local_day, food_id, food_name, grams, nutrients)
       VALUES ($1, $2, $3, $4, $5, 100, $6::jsonb)`,
      [entryId, memberId, localDay, leftoverId, leftoverName, JSON.stringify({ calories: 10 })],
    );
  } finally {
    await history.end();
  }
  const leftoverRow = await db();
  let leftoverQuery = leftoverName;
  try {
    const named = await leftoverRow.query<{ name_pt: string | null; name_en: string | null }>(
      'SELECT name_pt, name_en FROM foods WHERE id = $1',
      [leftoverId],
    );
    leftoverQuery = named.rows[0]?.name_pt ?? named.rows[0]?.name_en ?? leftoverName;
  } finally {
    await leftoverRow.end();
  }
  const leftoverSearch = await request.get(
    `${api}/v1/app/nutrition/foods?q=${encodeURIComponent(leftoverQuery)}`,
    { headers: bearer(account.token) },
  );
  expect(leftoverSearch.status()).toBe(200);
  const leftoverFound = await leftoverSearch.json() as { foods: { id: string }[] };
  expect(leftoverFound.foods.map((food) => food.id)).not.toContain(leftoverId);
  const refused = await request.post(`${api}/v1/app/nutrition/diary`, {
    headers: bearer(account.token),
    data: { foodId: leftoverId, quantity: 100, unit: 'g' },
  });
  expect(refused.status()).toBe(400);
  expect(await refused.json()).toMatchObject({ code: 'refused', fields: ['food-leftover'] });
  const ordinaryEntry = await logMeal(request, account.token, ordinaryId, 5, 'g');
  const linkedEntry = await logMeal(request, account.token, linkedId, 5, 'g');
  await signInMemberUi(page, account.email);
  await page.goto(`${origins.web}/nutricao?parte=refeicoes`);
  await expect(page.getByTestId(`diary-entry-${entryId}`)).toContainText(leftoverName);
  await expect(page.getByTestId(`diary-entry-${ordinaryEntry}`)).toContainText(ordinaryName);
  await expect(page.getByTestId(`diary-entry-${linkedEntry}`)).toContainText(linkedName);
  await expect(page.getByTestId(`diary-entry-${ordinaryEntry}`).locator('a[href*="/suplementos/"]')).toHaveCount(0);
  await expect(page.getByTestId(`diary-entry-${linkedEntry}`).locator('a[href*="/suplementos/"]')).toHaveCount(0);
  await expect(page.getByTestId(`diary-entry-${linkedEntry}`).locator('a[href*="/controle-de-danos/"]')).toHaveCount(0);

  const yesterday = shiftDay(localDay, -1);
  const yesterdayHistory = await db();
  let yesterdayEntryId = '';
  try {
    const memberId = await accountId(yesterdayHistory, account.email);
    yesterdayEntryId = randomUUID();
    await yesterdayHistory.query(
      `INSERT INTO diary_entries
         (id, account_id, local_day, food_id, food_name, grams, nutrients)
       VALUES ($1, $2, $3, $4, $5, 100, $6::jsonb)`,
      [
        yesterdayEntryId, memberId, yesterday, leftoverId, leftoverName,
        JSON.stringify({ calories: 10 }),
      ],
    );
  } finally {
    await yesterdayHistory.end();
  }
  expect(await logInto(
    request,
    account.token,
    yesterday,
    'breakfast',
    [{ foodId: ordinaryId, grams: 5 }],
  )).toBe(201);
  const beforeCopy = await readDay(request, account.token);
  const leftoverToday = beforeCopy.entries.filter(
    (entry) => entry.foodName === leftoverName,
  ).length;
  const ordinaryToday = beforeCopy.entries.filter(
    (entry) => entry.foodName === ordinaryName,
  ).length;
  await page.goto(`${origins.web}/nutricao`);
  await page.getByTestId('day-copy').click();
  await page.getByTestId('copy-confirm').click();
  await expect(page.getByRole('status').filter({
    hasText: `Fora do catálogo: ${leftoverName}`,
  })).toBeVisible();
  const afterCopy = await readDay(request, account.token);
  expect(afterCopy.entries.filter(
    (entry) => entry.foodName === leftoverName,
  )).toHaveLength(leftoverToday);
  expect(afterCopy.entries.filter(
    (entry) => entry.foodName === ordinaryName,
  )).toHaveLength(ordinaryToday + 1);
  await page.goto(`${origins.web}/nutricao?dia=${yesterday}&parte=refeicoes`);
  await expect(page.getByTestId(`diary-entry-${yesterdayEntryId}`)).toContainText(leftoverName);

  const links = await db();
  try {
    const ordinaryLinks = await links.query<{ n: number }>(
      'SELECT count(*)::int AS n FROM food_catalog_links WHERE food_id = $1',
      [ordinaryId],
    );
    expect(ordinaryLinks.rows[0]?.n).toBe(0);
    const linked = await links.query<{ product_id: string }>(
      'SELECT product_id FROM food_catalog_links WHERE food_id = $1',
      [linkedId],
    );
    expect(linked.rows.map((row) => row.product_id)).toEqual([productId]);
    const stockAfter = (await links.query<{ n: number }>(
      'SELECT count(*)::int AS n FROM inventory_items',
    )).rows[0]?.n ?? 0;
    const dosesAfter = (await links.query<{ n: number }>(
      'SELECT count(*)::int AS n FROM scheduled_doses',
    )).rows[0]?.n ?? 0;
    expect(stockAfter).toBe(stockBefore);
    expect(dosesAfter).toBe(dosesBefore);
    const products = await links.query<{ n: number }>(
      'SELECT count(*)::int AS n FROM products WHERE slug = $1 OR name = $2',
      ['creatina-lista', ordinaryName],
    );
    expect(products.rows[0]?.n).toBe(0);
  } finally {
    await links.end();
  }
});

test('019/T-010 AC-006.2 exact twins merge and namesakes remain distinct', async ({
  request, page,
}) => {
  test.setTimeout(120_000);
  const tag = randomUUID().slice(0, 8);
  const namePt = `Batata da colheita ${tag}`;
  const rows = [77, 77, 83].map((calories, i) => ({
    sourceId: `harvest-${tag}-${i}`,
    namePt,
    nameEn: null,
    category: 'Vegetais',
    servingUnit: 'g',
    servingSizeGrams: 100,
    nutrients: {
      calories, protein: 2, carbohydrate: 17, fat: 0.1,
    },
  }));
  await withLaunchState(false, async () => {
    expect(importFoods(foodSnapshotFile(rows))).toContain('exit:0');
    const ids = await Promise.all(rows.map((row) => foodIdOf(row.sourceId)));
    expect(ids).not.toContain('');
    expect(ids[0]).toBe(ids[1]);
    expect(ids[0]).not.toBe(ids[2]);

    const matches = await publicFoods(request, tag);
    expect(matches.map((food) => food.id).sort()).toEqual([...new Set(ids)].sort());
    expect(JSON.stringify(matches)).not.toContain(`harvest-${tag}`);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${ptSite(site, '/alimentos')}?q=${tag}`);
    const cards = page.locator('[data-design="food-card"]').filter({ hasText: namePt });
    await expect(cards).toHaveCount(2);
    const amounts = await cards.locator('[data-macro="calories"]').allTextContents();
    expect(amounts.sort()).toEqual(['77', '83']);
    await expect(cards.getByText('Mesmo nome, composição diferente')).toHaveCount(2);
    await expect(page.getByText(`harvest-${tag}`)).toHaveCount(0);
    const shortcuts = page.locator('[data-food-strip="itens"]');
    await expect(shortcuts.getByText(`${namePt} · 77 kcal/100 g`)).toBeVisible();
    await expect(shortcuts.getByText(`${namePt} · 83 kcal/100 g`)).toBeVisible();
    await page.getByRole('link', { name: 'Tabela', exact: true }).click();
    const table = page.getByRole('table');
    await expect(table.getByText('Mesmo nome, composição diferente')).toHaveCount(2);
    expect(await table.locator('tbody th, tbody td').evaluateAll((cells) => (
      cells.every((cell) => cell.scrollWidth <= cell.clientWidth + 1)
    ))).toBe(true);
    await table.getByRole('link', { name: namePt }).first().click();
    await expect(page.getByRole('heading', { level: 1, name: namePt })).toBeVisible();
    await expect(page.getByText('Mesmo nome, composição diferente')).toBeVisible();
    expect(await page.evaluate(() => (
      document.documentElement.scrollWidth - window.innerWidth
    ))).toBeLessThanOrEqual(0);
  });
});

type IndexReading = {
  value: number;
  rank: 'community' | 'study' | 'table';
  confirmed: boolean;
};

test('019/T-010 AC-006.3 confirmations and conflicts survive repeated imports', async ({
  request, page,
}) => {
  test.setTimeout(120_000);
  const tag = randomUUID().slice(0, 8);
  const community: IndexReading = { value: 47, rank: 'community', confirmed: true };
  const study: IndexReading = { value: 53, rank: 'study', confirmed: true };
  const table: IndexReading = { value: 59, rank: 'table', confirmed: false };
  const cases = [
    { readings: [table, community], winner: community },
    { readings: [study, table], winner: study },
    { readings: [{ ...community, value: study.value }, study], winner: study },
    { readings: [study, community], winner: null },
    { readings: [table, { ...study, confirmed: false }], winner: table },
  ];
  const profile = {
    nameEn: null,
    category: 'Vegetais',
    servingUnit: 'g' as const,
    servingSizeGrams: 100,
    nutrients: {
      calories: 77, protein: 2, carbohydrate: 17, fat: 0.1,
    },
  };
  const name = (index: number) => `Lavoura ${tag} lote ${index}`;
  const input = foodSnapshotFile([{
    ...profile, namePt: `Amostra ${randomUUID()}`, sourceId: `sample-${tag}`,
  }]);
  const client = await db();
  const add = async (index: number, reading: IndexReading) => {
    const id = await seedFood(client, {
      ...profile,
      sourceId: `crop-${randomUUID()}`,
      namePt: name(index),
      confirmedFields: reading.confirmed ? ['glycemicIndex'] : [],
    });
    await client.query(
      `UPDATE foods SET glycemic_index = $2, glycemic_rank = $3,
         glycemic_source = $4, glycemic_publication = '2020' WHERE id = $1`,
      [id, reading.value, reading.rank, `internal-${tag}-${reading.rank}`],
    );
  };
  try {
    await withLaunchState(false, async () => {
      await cases.reduce(async (chain, { readings }, index) => {
        await chain;
        await readings.reduce(async (previous, reading) => {
          await previous;
          await add(index, reading);
        }, Promise.resolve());
      }, Promise.resolve());
      expect(importFoods(input)).toContain('exit:0');
      // A newly imported, unconfirmed twin must not release a disputed index.
      await add(3, table);
      expect(importFoods(input)).toContain('exit:0');
      const stored = await client.query(
        `SELECT name_pt, glycemic_index::int AS value, glycemic_rank AS rank,
           glycemic_source AS source, glycemic_hold AS held
         FROM foods WHERE name_pt LIKE $1 AND NOT retired ORDER BY name_pt`,
        [`Lavoura ${tag} lote %`],
      );
      expect(stored.rows).toEqual(cases.map(({ winner }, index) => ({
        name_pt: name(index),
        value: winner?.value ?? null,
        rank: winner?.rank ?? null,
        source: winner ? `internal-${tag}-${winner.rank}` : null,
        held: winner === null,
      })));
      const matches = await publicFoods(request, tag);
      expect(matches).toHaveLength(cases.length);
      expect(JSON.stringify(matches)).not.toContain(`internal-${tag}`);
      await page.goto(`${ptSite(site, '/alimentos')}?q=${tag}`);
      const cards = page.locator('[data-design="food-card"]');
      await expect(cards).toHaveCount(cases.length);
      await Promise.all(cases.map(async ({ winner }, index) => {
        const card = cards.filter({ hasText: name(index) });
        await expect(card).toHaveCount(1);
        const value = card.getByTestId('food-glycemic');
        if (winner) await expect(value).toContainText(`Índice glicêmico ${winner.value}`);
        else await expect(value).toHaveCount(0);
        await expect(card.getByText('Comunidade')).toHaveCount(winner?.rank === 'community' ? 1 : 0);
      }));
    });
  } finally {
    await client.end();
  }
});

import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import {
  db, foodSnapshotFile, importFoods, site, ptSite,
  withFoodCatalogWrite,
} from './nutrition-support';
import { publishProduct } from './support';
import { withLaunchState } from './training-support';

// 023/FR-011: a catalog food and a supplement show the scientific name a source stated.
// The public page does not return the source. Real import, API, and Postgres.

type SnapshotRow = { sourceId: string; namePt: string; nutrients: Record<string, number | null> };
type NameRow = { sourceId: string; scientificName: string; source: string };
type SupplementRow = { slug: string; scientificName: string; source: string };

const catalog = JSON.parse(readFileSync(
  new URL('../tools/seed/data/foods.json', import.meta.url),
  'utf8',
)) as SnapshotRow[];
const names = JSON.parse(readFileSync(
  new URL('../tools/seed/data/scientific-names.json', import.meta.url),
  'utf8',
)) as NameRow[];
const supplements = JSON.parse(readFileSync(
  new URL('../tools/seed/data/supplement-names.json', import.meta.url),
  'utf8',
)) as SupplementRow[];

const banana = catalog.find((food) => food.namePt === 'Banana');
const bananaName = names.find((row) => row.sourceId === banana?.sourceId);
const rice = catalog.find((food) => food.namePt === 'Arroz Branco');
const riceName = names.find((row) => row.sourceId === rice?.sourceId);
const vitaminC = supplements.find((row) => row.slug === 'vitamin-c');

async function writeFoodName(
  sourceId: string,
  scientificName: string,
  source: string,
): Promise<string> {
  const client = await db();
  try {
    const found = await client.query<{ food_id: string }>(
      'SELECT food_id FROM food_source_ids WHERE source_id = $1',
      [sourceId],
    );
    const foodId = found.rows[0]?.food_id ?? '';
    await client.query(
      `UPDATE foods
       SET scientific_name = $1, scientific_name_source = $2
       WHERE id = $3`,
      [scientificName, source, foodId],
    );
    return foodId;
  } finally {
    await client.end();
  }
}

test('023/FR-011 the public banana sheet shows the sourced scientific name', async ({
  page, request,
}) => {
  test.setTimeout(120_000);
  if (banana === undefined || bananaName === undefined) {
    throw new Error('Banana has no sourced scientific name');
  }
  expect(await withFoodCatalogWrite(() => importFoods(foodSnapshotFile([banana])))).toContain('"upserts":1');
  const foodId = await writeFoodName(
    banana.sourceId,
    bananaName.scientificName,
    bananaName.source,
  );
  expect(foodId).not.toBe('');

  await withLaunchState(true, async () => {
    const response = await request.get(`${ptSite(site, '/alimentos')}/${foodId}`);
    expect(response.status()).toBe(200);
    const html = await response.text();
    expect(html).toContain('Musa acuminata Colla');
    expect(html).not.toContain(bananaName.source);
    expect(html).not.toContain('FDC 173944');

    await page.goto(`${ptSite(site, '/alimentos')}/${foodId}`);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Banana');
    await expect(page.getByText('Musa acuminata Colla')).toBeVisible();
  });
});

test('023/FR-011 the public rice sheet shows the sourced scientific name', async ({
  page, request,
}) => {
  test.setTimeout(120_000);
  if (rice === undefined || riceName === undefined) {
    throw new Error('Arroz Branco has no sourced scientific name');
  }
  expect(await withFoodCatalogWrite(() => importFoods(foodSnapshotFile([rice])))).toContain('"upserts":1');
  const foodId = await writeFoodName(rice.sourceId, riceName.scientificName, riceName.source);
  expect(foodId).not.toBe('');

  await withLaunchState(true, async () => {
    const response = await request.get(`${ptSite(site, '/alimentos')}/${foodId}`);
    expect(response.status()).toBe(200);
    const html = await response.text();
    expect(html).toContain('Oryza sativa');
    expect(html).not.toContain(riceName.source);
    expect(html).not.toContain('FOODON_00005209');

    await page.goto(`${ptSite(site, '/alimentos')}/${foodId}`);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Arroz Branco');
    await expect(page.getByText('Oryza sativa')).toBeVisible();
  });
});

test('023/FR-011 the public supplement sheet shows the sourced chemical name', async ({
  page, request,
}) => {
  test.setTimeout(120_000);
  if (vitaminC === undefined) {
    throw new Error('vitamin-c has no sourced scientific name');
  }
  const product = await publishProduct(
    request,
    { sealedShelfDays: null, reconstitutedShelfDays: null },
    'supplement',
  );
  const client = await db();
  try {
    await client.query(
      `UPDATE products
       SET scientific_name = $1, scientific_name_source = $2
       WHERE slug = $3`,
      [vitaminC.scientificName, vitaminC.source, product.slug],
    );
  } finally {
    await client.end();
  }

  await withLaunchState(true, async () => {
    const response = await request.get(`${ptSite(site, '/suplementos')}/${product.slug}`);
    expect(response.status()).toBe(200);
    const html = await response.text();
    expect(html).toContain('L-Ascorbic Acid');
    expect(html).not.toContain(vitaminC.source);
    expect(html).not.toContain('CID 54670067');

    await page.goto(`${ptSite(site, '/suplementos')}/${product.slug}`);
    await expect(page.getByText('L-Ascorbic Acid')).toBeVisible();
  });
  await product.archive();
});

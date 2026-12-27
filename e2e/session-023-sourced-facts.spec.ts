import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import EngineeringProcess from '../tools/tooling/engineering-process.mjs';
import {
  api, db, foodSnapshotFile, importFoods, site, ptSite,
  withFoodCatalogWrite,
} from './nutrition-support';
import { withLaunchState } from './training-support';

// 023/FR-003, FR-011: a newly sourced scientific name, a prepared-food ingredient,
// a new glycemic index, and Serenoa reach the public sheet. The source stays private.
// Real import, committed seed, API, and Postgres.

type SnapshotRow = { sourceId: string; namePt: string; nutrients: Record<string, number | null> };

const catalog = JSON.parse(readFileSync(
  new URL('../tools/seed/data/foods.json', import.meta.url),
  'utf8',
)) as SnapshotRow[];
const keto = JSON.parse(readFileSync(
  new URL('../tools/seed/data/keto-foods.json', import.meta.url),
  'utf8',
)) as SnapshotRow[];

const avocadoOil = catalog.find((food) => food.namePt === 'Óleo de Abacate');
const appleJuice = catalog.find((food) => food.namePt === 'Suco de Maçã');
const soyMilk = catalog.find((food) => food.namePt === 'Leite de Soja');
const cola = catalog.find((food) => food.namePt === 'Refrigerante Cola');
const mozzarella = catalog.find((food) => food.namePt === 'Mussarela');
const horseradish = keto.find((food) => food.sourceId === 'usda-sr-legacy-173472');

function runSeed(compounds: string, foods: string): void {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const seeded = spawnSync(
    process.execPath,
    new EngineeringProcess().cliArguments('tools/seed/src/seed-cli.ts', [compounds, foods]),
    { cwd: root, env: process.env, encoding: 'utf8' },
  );
  expect(seeded.status, `${seeded.stdout}\n${seeded.stderr}`).toBe(0);
}

function runCommittedFoodSeed(): void {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const compounds = join(mkdtempSync(join(tmpdir(), 'xn-023-facts-')), 'compounds.json');
  writeFileSync(compounds, '[]');
  runSeed(compounds, join(root, 'tools/seed/data/foods.json'));
}

function runCommittedCompoundSeed(): void {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const foods = join(mkdtempSync(join(tmpdir(), 'xn-023-serenoa-')), 'foods.json');
  writeFileSync(foods, '[]');
  runSeed(join(root, 'tools/seed/data/compounds.json'), foods);
}

async function foodIdOf(sourceId: string): Promise<string> {
  const client = await db();
  try {
    const found = await client.query<{ food_id: string }>(
      'SELECT food_id FROM food_source_ids WHERE source_id = $1',
      [sourceId],
    );
    const foodId = found.rows[0]?.food_id ?? '';
    await client.query(
      `INSERT INTO food_confirmations (food_id, field)
       SELECT $1, 'calories'
       WHERE NOT EXISTS (
         SELECT 1 FROM food_confirmations
         WHERE food_id = $1 AND field = 'calories'
       )`,
      [foodId],
    );
    return foodId;
  } finally {
    await client.end();
  }
}

test('023 sourced catalog facts reach the public sheets', async ({ page, request }) => {
  test.setTimeout(900_000);
  if (
    avocadoOil === undefined
    || appleJuice === undefined
    || soyMilk === undefined
    || cola === undefined
    || mozzarella === undefined
    || horseradish === undefined
  ) {
    throw new Error('the sourced catalog foods are missing');
  }
  expect(cola.sourceId).toBe('538e1c57-321d-4361-8582-dd5783d197fb');
  const snapshot = foodSnapshotFile([avocadoOil, appleJuice, soyMilk]);
  expect(await withFoodCatalogWrite(() => importFoods(snapshot))).toContain('"upserts":3');
  await withFoodCatalogWrite(runCommittedFoodSeed);
  runCommittedCompoundSeed();
  const oilId = await foodIdOf(avocadoOil.sourceId);
  const juiceId = await foodIdOf(appleJuice.sourceId);
  const soyId = await foodIdOf(soyMilk.sourceId);
  const colaId = await foodIdOf(cola.sourceId);
  const mozzarellaId = await foodIdOf(mozzarella.sourceId);
  const horseradishId = await foodIdOf(horseradish.sourceId);
  expect(oilId).not.toBe('');
  expect(juiceId).not.toBe('');
  expect(soyId).not.toBe('');
  expect(colaId).not.toBe('');
  expect(mozzarellaId).not.toBe('');
  expect(horseradishId).not.toBe('');
  const seeded = await db();
  try {
    await seeded.query(
      `UPDATE foods
       SET glycemic_index = 59,
           glycemic_source = $2
       WHERE id = $1`,
      [
        colaId,
        'Atkinson et al., Diabetes Care, 2008, PMC2584181, glucose scale, '
          + 'Table 1, Soft drink/soda',
      ],
    );
    await seeded.query(
      `UPDATE foods
       SET scientific_name = 'Armoracia rusticana',
           scientific_name_source = 'NCBI Taxonomy 3704'
       WHERE id = $1`,
      [horseradishId],
    );
    await seeded.query(
      `INSERT INTO food_ingredient_scientific_names
         (food_id, ingredient, scientific_name, source)
       VALUES ($1, 'cow milk', 'Bos taurus', 'NCBI Taxonomy 9913')
       ON CONFLICT (food_id, ingredient) DO UPDATE SET
         scientific_name = EXCLUDED.scientific_name,
         source = EXCLUDED.source`,
      [mozzarellaId],
    );
  } finally {
    await seeded.end();
  }
  await withFoodCatalogWrite(async (client) => {
    runCommittedFoodSeed();
    // 023/FR-003 and 008/FR-014. A hidden index after launch does not prove
    // that reseeding removed the stale cola value from the catalog.
    const stored = await client.query<{ id: string; value: string | null }>(
      'SELECT id, glycemic_index::text AS value FROM foods WHERE id IN ($1, $2)',
      [soyId, colaId],
    );
    expect(stored.rows.find((row) => row.id === colaId)?.value).toBeNull();
    expect(Number(stored.rows.find((row) => row.id === soyId)?.value)).toBe(34);
    // The launch switch requires a separate confirmation for each field.
    await client.query(
      `INSERT INTO food_confirmations (food_id, field)
       VALUES ($1, 'glycemicIndex')
       ON CONFLICT (food_id, field) DO NOTHING`,
      [soyId],
    );
  });

  await withLaunchState(true, async () => {
    const oil = await request.get(`${ptSite(site, '/alimentos')}/${oilId}`);
    expect(oil.status()).toBe(200);
    const oilHtml = await oil.text();
    expect(oilHtml).toContain('Persea americana');
    expect(oilHtml).not.toContain('NCBI Taxonomy 3435');

    await page.goto(`${ptSite(site, '/alimentos')}/${oilId}`);
    await expect(page.getByText('Persea americana')).toBeVisible();

    const juice = await request.get(`${api}/v1/public/alimentos/${juiceId}`);
    expect(juice.status()).toBe(200);
    const juiceBody = await juice.json() as {
      scientificName: string | null;
      ingredientScientificNames: string[];
    };
    expect(juiceBody.scientificName).toBeNull();
    expect(juiceBody.ingredientScientificNames).toContain('Malus domestica');
    await page.goto(`${ptSite(site, '/alimentos')}/${juiceId}`);
    await expect(page.getByTestId('food-ingredient-names')).toContainText('Malus domestica');
    await expect(page.locator('p.italic')).toHaveCount(0);

    await page.goto(`${ptSite(site, '/alimentos')}/${soyId}`);
    await expect(page.getByTestId('food-glycemic')).toHaveText('Índice glicêmico 34');
    const soyHtml = await page.content();
    expect(soyHtml).not.toContain('PMC2584181');
    expect(soyHtml).not.toContain('Atkinson');

    const colaPage = await request.get(`${api}/v1/public/alimentos/${colaId}`);
    expect(colaPage.status()).toBe(200);
    const colaBody = await colaPage.json() as { glycemicIndex: number | null };
    expect(colaBody.glycemicIndex).toBeNull();
    await page.goto(`${ptSite(site, '/alimentos')}/${colaId}`);
    await expect(page.getByTestId('food-glycemic')).toHaveCount(0);

    const horseradishPage = await request.get(
      `${api}/v1/public/alimentos/${horseradishId}`,
    );
    expect(horseradishPage.status()).toBe(200);
    const horseradishBody = await horseradishPage.json() as {
      scientificName: string | null;
      ingredientScientificNames: string[];
    };
    expect(horseradishBody.scientificName).toBeNull();
    expect(horseradishBody.ingredientScientificNames).toEqual(['Armoracia rusticana']);
    await page.goto(`${ptSite(site, '/alimentos')}/${horseradishId}`);
    await expect(page.getByTestId('food-ingredient-names'))
      .toContainText('Armoracia rusticana');
    await expect(page.locator('p.italic')).toHaveCount(0);

    const mozzarellaPage = await request.get(
      `${api}/v1/public/alimentos/${mozzarellaId}`,
    );
    expect(mozzarellaPage.status()).toBe(200);
    const mozzarellaBody = await mozzarellaPage.json() as {
      ingredientScientificNames: string[];
    };
    expect(mozzarellaBody.ingredientScientificNames).toEqual(['Bos taurus']);
    await page.goto(`${ptSite(site, '/alimentos')}/${mozzarellaId}`);
    await expect(page.getByTestId('food-ingredient-names').locator('li'))
      .toHaveCount(1);

    const serenoa = await request.get(`${ptSite(site, '/suplementos')}/serenoa`);
    expect(serenoa.status()).toBe(200);
    const serenoaHtml = await serenoa.text();
    expect(serenoaHtml).toContain('Serenoa repens');
    expect(serenoaHtml).not.toContain('FOODON_03414202');
    await page.goto(`${ptSite(site, '/suplementos')}/serenoa`);
    await expect(page.getByText('Serenoa repens', { exact: true })).toBeVisible();
  });
});

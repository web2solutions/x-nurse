import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import EngineeringProcess from '../tools/tooling/engineering-process.mjs';
import {
  db, foodSnapshotFile, importFoods, site,
} from './nutrition-support';
import { withLaunchState } from './training-support';

// 023/FR-003: a catalog food shows the published glycemic index. The public page
// does not return the source. Real import, seed, API, and Postgres.

type SnapshotRow = { sourceId: string; namePt: string; nutrients: Record<string, number | null> };
type IndexRow = { sourceId: string; glycemicIndex: number; source: string };
type GlycemicPair = {
  id: string;
  glycemic_index: string | null;
  glycemic_source: string | null;
};

const catalog = JSON.parse(readFileSync(
  new URL('../tools/seed/data/foods.json', import.meta.url),
  'utf8',
)) as SnapshotRow[];
const indices = JSON.parse(readFileSync(
  new URL('../tools/seed/data/glycemic-indices.json', import.meta.url),
  'utf8',
)) as IndexRow[];

const banana = catalog.find((food) => food.namePt === 'Banana');
const bananaIndex = indices.find((row) => row.sourceId === banana?.sourceId);

function runCommittedFoodSeed(): void {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const compounds = join(mkdtempSync(join(tmpdir(), 'xn-023-gi-')), 'compounds.json');
  writeFileSync(compounds, '[]');
  const seeded = spawnSync(
    process.execPath,
    new EngineeringProcess().cliArguments('tools/seed/src/seed-cli.ts', [
      compounds,
      join(root, 'tools/seed/data/foods.json'),
    ]),
    { cwd: root, env: process.env, encoding: 'utf8' },
  );
  expect(seeded.status, `${seeded.stdout}\n${seeded.stderr}`).toBe(0);
}

test('023/FR-003 the public banana sheet shows the published glycemic index', async ({
  page, request,
}) => {
  test.setTimeout(120_000);
  if (banana === undefined || bananaIndex === undefined) {
    throw new Error('Banana has no published glycemic index');
  }
  expect(importFoods(foodSnapshotFile([banana]))).toContain('"upserts":1');
  runCommittedFoodSeed();
  const client = await db();
  let foodId = '';
  try {
    const found = await client.query<{ food_id: string }>(
      'SELECT food_id FROM food_source_ids WHERE source_id = $1',
      [banana.sourceId],
    );
    foodId = found.rows[0]?.food_id ?? '';
    await client.query(
      `INSERT INTO food_confirmations (food_id, field)
       SELECT $1, 'calories'
       WHERE NOT EXISTS (
         SELECT 1 FROM food_confirmations
         WHERE food_id = $1 AND field = 'calories'
       )`,
      [foodId],
    );
  } finally {
    await client.end();
  }
  expect(foodId).not.toBe('');

  await withLaunchState(true, async () => {
    const response = await request.get(`${site}/alimentos/${foodId}`);
    expect(response.status()).toBe(200);
    const html = await response.text();
    expect(html).toContain('data-testid="food-glycemic"');
    expect(html).toContain('Índice glicêmico');
    expect(html).toContain('>51<');
    expect(html).not.toContain(bananaIndex.source);
    expect(html).not.toContain('PMC2584181');
    expect(html).not.toContain('Atkinson');

    await page.goto(`${site}/alimentos/${foodId}`);
    await expect(page.getByTestId('food-glycemic')).toHaveText('Índice glicêmico 51');

    await page.goto(`${site}/alimentos?q=${encodeURIComponent('Banana')}`);
    await expect(page.getByRole('link', { name: 'Baixo índice glicêmico' })).toBeVisible();
    await expect(page.getByTestId('food-glycemic').first()).toContainText('51');
  });
});

test('023/AC-003.1 the glycemic filters stay absent without a published value', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const client = await db();
  let saved: GlycemicPair[] = [];
  try {
    const current = await client.query<GlycemicPair>(
      `SELECT id, glycemic_index, glycemic_source
       FROM foods
       WHERE glycemic_index IS NOT NULL OR glycemic_source IS NOT NULL`,
    );
    saved = current.rows;
    await client.query(
      'UPDATE foods SET glycemic_index = NULL, glycemic_source = NULL',
    );
  } finally {
    await client.end();
  }
  try {
    await withLaunchState(true, async () => {
      await page.goto(`${site}/alimentos`);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(page.getByRole('link', { name: 'Baixo índice glicêmico' })).toHaveCount(0);
      await expect(page.getByRole('link', { name: 'Alto índice glicêmico' })).toHaveCount(0);
    });
  } finally {
    const restore = await db();
    try {
      await saved.reduce(async (chain, row) => {
        await chain;
        await restore.query(
          `UPDATE foods
           SET glycemic_index = $1, glycemic_source = $2
           WHERE id = $3`,
          [row.glycemic_index, row.glycemic_source, row.id],
        );
      }, Promise.resolve());
    } finally {
      await restore.end();
    }
  }
});

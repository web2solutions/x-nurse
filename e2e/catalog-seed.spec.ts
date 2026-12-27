import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import pg from 'pg';
import EngineeringProcess from '../tools/tooling/engineering-process.mjs';
import { bearer, member } from './nutrition-support';
import { origins, ptSite } from './origins';

// 006/FR-022, FR-021, 005/FR-002: the seed publishes a steroid and a supplement the site
// lists, and a food the member can search. Real seed command, real API, real Postgres.

const { site, api } = origins;

const tag = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const steroidSlug = `esteroide-${tag}`;
const supplementSlug = `suplemento-${tag}`;
const steroidName = `Esteroide ${tag}`;
const supplementName = `Suplemento ${tag}`;
const foodName = `Alimento ${tag}`;
const foodSource = `food-${tag}`;

function compound(slug: string, name: string, type: 'steroid' | 'supplement') {
  return {
    externalId: `ext-${slug}`,
    slug,
    name,
    type,
    synonyms: [`sinonimo-${tag}`],
    productClass: 'Classe de teste',
    categorySlug: `cat-${type}-${tag}`,
    categoryNameEn: `Class ${tag}`,
    categoryNamePt: `Classe ${tag}`,
    halfLife: '1D',
    primaryRoute: 'Oral',
    doseFrequency: 'once-daily',
    cycleMinWeeks: 4,
    cycleMaxWeeks: 8,
    pctRequired: false,
    ancillaryRequired: false,
    weeklyDecayFactor: null,
    maxEfficacyWeeks: null,
    muscleGrowthScore: 3,
    fatLossScore: null,
    strengthScore: null,
    enduranceScore: null,
    recoveryScore: null,
    cognitionScore: null,
    leanMassGainPerWeekMaleLb: null,
    leanMassGainPerWeekFemaleLb: null,
    fatLossPerWeekMaleLb: null,
    fatLossPerWeekFemaleLb: null,
    sourceNotes: `PROSE-${tag} do not show`,
  };
}

test('AC-022.1 a seeded steroid, supplement, and food show through the real product', async ({ page, request }) => {
  test.setTimeout(120_000);
  const dir = mkdtempSync(path.join(tmpdir(), 'xn-seed-e2e-'));
  const compounds = path.join(dir, 'compounds.json');
  const foods = path.join(dir, 'foods.json');
  writeFileSync(compounds, JSON.stringify([
    compound(steroidSlug, steroidName, 'steroid'),
    compound(supplementSlug, supplementName, 'supplement'),
  ]));
  writeFileSync(foods, JSON.stringify([{
    sourceId: foodSource,
    namePt: foodName,
    nameEn: null,
    category: 'Grãos',
    servingUnit: 'g',
    servingSizeGrams: 100,
    nutrients: { calories: 100, protein: 3 },
  }]));
  const root = fileURLToPath(new URL('..', import.meta.url));
  const seeded = spawnSync(process.execPath, new EngineeringProcess().cliArguments('tools/seed/src/seed-cli.ts', [compounds, foods]), {
    cwd: root, env: process.env, encoding: 'utf8',
  });
  expect(seeded.status, `${seeded.stdout}\n${seeded.stderr}`).toBe(0);

  try {
    await page.goto(`${ptSite(site, '/esteroides')}?q=${encodeURIComponent(steroidName)}`, {
      waitUntil: 'domcontentloaded',
    });
    await page.getByRole('link', { name: new RegExp(steroidName, 'u') }).click();
    await expect(page.getByTestId('product-summary')).toBeVisible();
    await expect(page.getByTestId('product-summary')).not.toContainText('Não é prescrição');
    await expect(page.getByTestId('product-summary')).not.toContainText(`PROSE-${tag}`);
    await expect(page.getByText(`sinonimo-${tag}`)).toBeVisible();

    await page.goto(`${ptSite(site, '/suplementos')}?q=${encodeURIComponent(supplementName)}`);
    await expect(page.getByRole('link', { name: new RegExp(supplementName, 'u') })).toBeVisible();

    const person = await member(request, tag);
    const search = await request.get(`${api}/v1/app/nutrition/foods?q=${encodeURIComponent(foodName)}`, {
      headers: bearer(person.token),
    });
    expect(search.status()).toBe(200);
    const body = await search.json() as { foods: { namePt: string }[] };
    expect(body.foods.some((food) => food.namePt === foodName)).toBe(true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
    const client = new pg.Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
    await client.connect();
    try {
      await client.query('DELETE FROM products WHERE slug = ANY($1::text[])', [[steroidSlug, supplementSlug]]);
      await client.query(
        'DELETE FROM foods WHERE id IN (SELECT food_id FROM food_source_ids WHERE source_id = $1)',
        [foodSource],
      );
    } finally {
      await client.end();
    }
  }
});

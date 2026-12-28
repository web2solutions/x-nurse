import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { origins, ptSite } from './origins';
import { publishProduct } from './support';
import { db } from './training-support';

// Guide v4 insights: curated structured facts stored in the guide reach the public sheet
// through the real API and Postgres. The fictitious fixture is test data only; the site
// itself never reads it (AGENTS.md section 9).
const fixture = JSON.parse(readFileSync(new URL('../seed/fixtures/guide-insights-demo.json', import.meta.url), 'utf8')) as Record<string, unknown>;

test('009/FR-009 published guide insights render their sections; a guide without them shows none', async ({ page, request }) => {
  const database = new URL(process.env.MIGRATION_DATABASE_URL ?? 'postgres://invalid.invalid/').pathname;
  expect(!!process.env.CI || /^\/xnurse_e2e_\d+$/u.test(database), 'Use the isolated bun run e2e database.').toBe(true);
  const shelf = { sealedShelfDays: null, reconstitutedShelfDays: null };
  const withInsights = await publishProduct(request, shelf);
  const without = await publishProduct(request, shelf);
  const client = await db();
  const guide = (insights: unknown) => ({
    scalars: {},
    texts: {},
    reconstitution: [],
    protocolTiers: [],
    syringe: null,
    blendComponents: null,
    gaps: [],
    ...(insights ? { insights } : {}),
  });
  try {
    await client.query('ALTER TABLE products ADD COLUMN IF NOT EXISTS guide jsonb');
    await client.query('UPDATE products SET guide=$1::jsonb WHERE slug=$2', [JSON.stringify(guide(fixture['composto-demo'])), withInsights.slug]);
    await client.query('UPDATE products SET guide=$1::jsonb WHERE slug=$2', [JSON.stringify(guide(null)), without.slug]);

    await page.goto(`${ptSite(origins.site, '/peptideos')}/${withInsights.slug}`);
    await expect(page.locator('#resultados')).toBeVisible();
    await expect(page.locator('#pesquisa')).toContainText('Ensaio fictício');
    await expect(page.locator('#no-organismo')).toBeVisible();
    await expect(page.getByTestId('demo-insights')).toHaveCount(0);

    await page.goto(`${ptSite(origins.site, '/peptideos')}/${without.slug}`);
    await expect(page.locator('h1')).toHaveText(without.name);
    await expect(page.locator('#resultados')).toHaveCount(0);
    await expect(page.locator('#no-organismo')).toHaveCount(0);
  } finally {
    await client.end();
    await withInsights.archive();
    await without.archive();
  }
});

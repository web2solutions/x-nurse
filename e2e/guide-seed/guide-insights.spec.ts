import { existsSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { api } from '../support';
import { origins, ptSite } from '../origins';

// XNU-148 (guide v4): the curated insights exported to seed/peptide-guide-insights.json
// reach the public sheet through the real import of a release
// (`bun run seed:guides`), the public API, and the rendered product page. Every figure carries a
// reference, and no blocked name survives the projection into the rendered HTML.

const scopedSlugs = [
  'retatrutide', 'tirzepatide', 'semaglutide', 'liraglutide', 'bpc-157',
  'tb500-thymosin-b4-acetate', 'aod9604', 'ipamorelin', 'cjc-1295-without-dac',
  'tesamorelin', 'ghk-cu', 'mots-c',
] as const;

interface PublicGuide {
  insights: {
    pk: { halfLifeHours: number | null; ref: string | null } | null;
    effects: { area: string }[];
    trials: { name: string; ref: string | null }[];
  } | null;
}

function blockedPatterns(): string[] {
  const inline = process.env.NAME_GUARD_PATTERNS;
  const file = process.env.NAME_GUARD_FILE
    ?? path.join(os.homedir(), '.config/x-nurse/name-guard');
  let raw: string[] = [];
  if (inline && inline.trim()) {
    raw = inline.split(/[\n,]/u);
  } else if (existsSync(file)) {
    raw = readFileSync(file, 'utf8').split('\n');
  }
  return raw.map((pattern) => pattern.trim().toLowerCase()).filter(Boolean);
}

test('the seeded guide serves curated insights for the twelve scoped peptides', async ({ request }) => {
  await Promise.all(scopedSlugs.map(async (slug) => {
    const response = await request.get(`${api}/v1/public/catalog/products/${slug}`);
    expect(response.status(), slug).toBe(200);
    const product = await response.json() as { guide: PublicGuide };
    expect(product.guide?.insights, slug).not.toBeNull();
    product.guide?.insights?.trials.forEach((trial) => {
      expect(trial.ref, `${slug}/${trial.name}`).not.toBeNull();
    });
  }));

  const tirzepatide = await request.get(`${api}/v1/public/catalog/products/tirzepatide`);
  const { guide } = await tirzepatide.json() as { guide: PublicGuide };
  expect(guide?.insights?.pk?.halfLifeHours).toBe(120);
  expect(guide?.insights?.trials[0]?.name).toBe('SURMOUNT-1');
});

test('a peptide outside the insights scope serves the guide without insights', async ({ request }) => {
  const response = await request.get(`${api}/v1/public/catalog/products/dsip`);
  expect(response.status()).toBe(200);
  const product = await response.json() as { guide: PublicGuide };
  expect(product.guide?.insights ?? null).toBeNull();
});

test('the tirzepatide page renders the real insights widgets with no blocked name', async ({ page }) => {
  await page.goto(`${ptSite(origins.site, '/peptideos')}/tirzepatide`);
  await expect(page.getByTestId('pk-rail')).toBeVisible();
  await expect(page.getByTestId('effect-profile')).toBeVisible();
  await expect(page.locator('#pesquisa')).toContainText('SURMOUNT-1');
  await expect(page.getByTestId('pathway-flow')).toBeVisible();
  await expect(page.locator('#resultados')).toBeVisible();

  const patterns = blockedPatterns();
  test.skip(patterns.length === 0, 'No blocked-name list available to check against.');
  const html = (await page.content()).toLowerCase();
  patterns.forEach((pattern) => {
    expect(html.includes(pattern), 'rendered page carries a blocked name').toBe(false);
  });
});

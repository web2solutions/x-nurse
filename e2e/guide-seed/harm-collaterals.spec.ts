import { expect, test } from '@playwright/test';
import { origins } from '../origins';

// 023/FR-008: /controle-de-danos opens on published collaterals of supplies.
// A peptide collateral stays on the peptide sheet.

test('023/FR-008 the harm-control page shows supply collaterals and not a peptide collateral', async ({
  page, request,
}) => {
  test.setTimeout(120_000);
  const product = await request.get(`${origins.api}/v1/public/catalog/products/retatrutide`);
  expect(product.status()).toBe(200);
  const body = await product.json() as {
    name: string;
    guide: { insights: { sideEffects: { name: string }[] } | null } | null;
  };
  expect(body.guide?.insights?.sideEffects.some((effect) => effect.name === 'Náusea')).toBe(true);

  await page.goto(`${origins.site}/peptideos/retatrutide`);
  await expect(
    page.locator('li').filter({ hasText: 'Náusea' }),
  ).toBeVisible();

  await page.goto(`${origins.site}/controle-de-danos`);
  await expect(page.getByRole('heading', { name: 'Colaterais publicados' })).toBeVisible();
  await expect(
    page.locator('li').filter({ hasText: 'Náusea' }).filter({ hasText: body.name }),
  ).toHaveCount(0);
  // 023/AC-008.1, XNU-302. Supply records are also owned by the exporter.
  const supply = await request.get(`${origins.api}/v1/public/catalog/products/triptorelin`);
  expect(supply.status()).toBe(200);
  const attached = await supply.json() as typeof body;
  const effects = attached.guide?.insights?.sideEffects ?? [];
  expect(effects).toHaveLength(8);
  await Promise.all(effects.map((effect) => expect(
    page.locator('li').filter({ hasText: effect.name }).filter({ hasText: attached.name }),
  ).toBeVisible()));
  const html = await page.content();
  expect(html).not.toContain('Nenhum colateral estruturado está publicado neste recorte.');
  expect(html).not.toContain('sourceNotes');
});

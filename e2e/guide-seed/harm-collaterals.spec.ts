import { expect, test } from '@playwright/test';
import { origins } from '../origins';

// 023/FR-008: /controle-de-danos opens on published collaterals of every published
// product, including a peptide that is not one of the marked harm-control items.

test('023/FR-008 the harm-control page shows a published peptide collateral', async ({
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

  await page.goto(`${origins.site}/controle-de-danos`);
  await expect(page.getByRole('heading', { name: 'Colaterais publicados' })).toBeVisible();
  await expect(
    page.locator('li').filter({ hasText: 'Náusea' }).filter({ hasText: body.name }),
  ).toBeVisible();
  const html = await page.content();
  expect(html).not.toContain('Nenhum colateral estruturado está publicado neste recorte.');
  expect(html).not.toContain('sourceNotes');
});

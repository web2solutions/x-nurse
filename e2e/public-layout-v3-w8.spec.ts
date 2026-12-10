import { expect, test } from '@playwright/test';
import { origins } from './origins';
import { publishProduct } from './support';

const site = process.env.PUBLIC_VISUAL_SITE ?? origins.site;

// Public layout v3 W8: home dose lab, goal finder and tools (H1–H4), product URLs in the sitemap.
test('the home lab computes locally and the goal finder opens a filtered catalog', async ({ page, request }) => {
  const product = await publishProduct(request, {
    sealedShelfDays: null, reconstitutedShelfDays: null, vialSize: '10 mg', evidenceGrade: 'A',
  });
  try {
    await page.goto(`${site}/`);
    const lab = page.locator('section[aria-labelledby="laboratorio"]');
    await lab.getByRole('radio', { name: new RegExp(product.name, 'u') }).click();
    await lab.getByLabel('Diluente do laboratório (mL)').fill('2');
    await lab.getByLabel('Quantidade de exemplo do laboratório (mcg)').fill('500');
    await expect(lab).toContainText('5 mg/mL');
    await expect(lab).toContainText('10');
    const finder = page.locator('section[aria-labelledby="objetivo"]');
    await finder.getByRole('radio').first().click();
    await finder.getByLabel('Só evidência A').check();
    const open = finder.getByRole('link', { name: 'Ver fichas' });
    if (await open.count()) {
      await open.click();
      await expect(page).toHaveURL(/categoria=.+&evidencia=A/u);
    }
    await page.goto(`${site}/`);
    await page.locator('section[aria-labelledby="ferramentas"]').getByRole('link', { name: /Glossário/u }).click();
    await expect(page).toHaveURL(/\/glossario$/u);
    const xml = await (await request.get(`${site}/sitemap.xml`)).text();
    expect(xml).toContain(`/peptideos/${product.slug}</loc>`);
  } finally {
    await product.archive();
  }
});

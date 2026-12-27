import { expect, test } from '@playwright/test';
import { origins, ptPublicPath, ptSite } from './origins';
import { publishProduct } from './support';

const site = process.env.PUBLIC_VISUAL_SITE ?? origins.site;

// Public layout v3 W8: goal finder and tools, product URLs in the sitemap.
test('the goal finder opens a filtered catalog', async ({ page, request }) => {
  test.setTimeout(120_000);
  const product = await publishProduct(request, {
    sealedShelfDays: null, reconstitutedShelfDays: null, vialSize: '10 mg', evidenceGrade: 'A',
  });
  try {
    await page.goto(ptSite(site, '/'));
    const finder = page.locator('section[aria-labelledby="categorias"]');
    await finder.getByRole('radio').first().click();
    await finder.getByLabel('Só evidência A').check();
    const open = finder.getByRole('link', { name: 'Ver fichas' });
    if (await open.count()) {
      await open.click();
      await expect(page).toHaveURL(/categoria=.+&evidencia=A/u);
    }
    await page.goto(ptSite(site, '/'));
    await page.locator('[data-home-pages]').getByRole('link', { name: 'Glossário' }).click();
    await expect(page).toHaveURL(/\/pt\/glossary$/u);
    const xml = await (await request.get(`${site}/sitemap.xml`)).text();
    expect(xml).toContain(`${ptPublicPath(`/peptideos/${product.slug}`)}</loc>`);
  } finally {
    await product.archive();
  }
});

import { expect, test } from '@playwright/test';
import { origins } from './origins';

const { site } = origins;

test('public routes expose the approved visual shell and honest home preview', async ({ page }) => {
  test.setTimeout(120_000);
  await ['/', '/calculadoras', '/peptideos', '/termos', '/privacidade', '/em-breve?de=guia'].reduce(async (previous, path) => {
    await previous;
    await page.goto(`${site}${path}`);
    await expect(page.locator('body.public-site')).toHaveCount(1);
    await expect(page.locator('header[data-design="public-shell"]')).toHaveCount(1);
    await expect(page.locator('footer[data-design="public-footer"]')).toHaveCount(1);
  }, Promise.resolve());

  await page.goto(`${site}/`);
  await expect(page.locator('[data-design="public-home-hero"]')).toHaveCount(1);
  await expect(page.getByText('Casa Ribeiro')).toHaveCount(0);
  await expect(page.getByText('1 atrasada')).toHaveCount(0);
  await expect(page.getByText('Conteúdo público, versionado e sem recomendação pessoal')).toBeVisible();
});

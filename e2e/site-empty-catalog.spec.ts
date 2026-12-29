import { expect, test } from '@playwright/test';
import { origins, ptSite } from './origins';
import { publishProduct } from './support';

// XNU-99, 005/FR-001: the home shows only real catalog data. The empty-catalog states of
// AC-002.4 need a database where nothing is published, so they run in the isolated suite
// e2e/empty-catalog (`bun run e2e:empty-catalog`, XNU-112), not on this shared database.

const { site } = origins;

test('the home shows no invented doses, stock, or ranking', async ({ page, request }) => {
  const noShelf = { sealedShelfDays: null, reconstitutedShelfDays: null };
  const peptide = await publishProduct(request, noShelf);
  await page.goto(ptSite(site, '/'));
  const main = page.locator('main');
  // The old hero preview named a household, doses, and stock figures that no one recorded.
  await expect(main.getByText('Casa Ribeiro')).toHaveCount(0);
  await expect(main.locator('section').first().getByText(/\d+ mcg/u)).toHaveCount(0);
  await expect(main.getByText('Mais consultados')).toHaveCount(0);
  await expect(main.getByRole('heading', { name: 'Escolha um composto. Veja tudo sobre ele.' })).toBeVisible();
  await expect(main.locator('#apps')).toBeVisible();
  // A real published product is what the catalog section lists.
  await page.goto(`${ptSite(site, '/peptideos')}?q=${encodeURIComponent(peptide.name)}`);
  await expect(page.getByRole('list', { name: 'Peptídeos', exact: true })
    .getByRole('button', { name: new RegExp(peptide.name, 'u') })).toBeVisible();
});

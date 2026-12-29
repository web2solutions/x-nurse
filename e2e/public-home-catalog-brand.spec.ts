import { expect, test } from '@playwright/test';
// eslint-disable-next-line import/no-relative-packages -- isolated browser workspace source
import { legalDocumentListSchema } from '../packages/contracts/src/legal';
import { origins, ptSite } from './origins';
import { publishProduct } from './support';

const site = process.env.PUBLIC_VISUAL_SITE ?? origins.site;

test('005/FR-001, 009/FR-001: public shell uses the approved X-Coach identity', async ({ page }) => {
  await page.goto(ptSite(site, '/'));
  await expect(page.getByRole('link', { name: 'X-Coach, início' })).toBeVisible();
  await expect(page.locator('header[data-design="public-shell"]')).toContainText('X-Coach');
  await expect(page.locator('footer[data-design="public-footer"]')).toContainText('X-Coach');
  await expect(page.locator('header[data-design="public-shell"]')).not.toContainText('x-nurse');
});

test('005/FR-002, 009/FR-009: catalog context exposes real result counts and category exploration', async ({ page, request }) => {
  const product = await publishProduct(request, {
    sealedShelfDays: null, reconstitutedShelfDays: null,
  });
  try {
    const response = await page.goto(`${ptSite(site, '/peptideos')}?q=${encodeURIComponent(product.name)}`);
    expect(response?.status()).toBe(200);
    await expect(page.locator('[data-design="public-catalog"]')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1, name: /\d+ peptídeos?/u })).toBeVisible();
    await expect(page.getByRole('list', { name: 'Peptídeos', exact: true })
      .getByRole('button', { name: new RegExp(product.name, 'u') })).toBeVisible();
    await expect(page.locator('[data-design="product-card"]')).toHaveCount(0);
    await expect(page.getByText(/publicados?$/u).first()).toBeVisible();
    const explorer = page.getByText(/Explore por categoria/u);
    await expect(explorer).toBeVisible();
    await explorer.click();
    await expect(page.getByText(/Quantidade de fichas publicadas/u)).toBeVisible();
  } finally {
    await product.archive();
  }
});

// 005/FR-015, 009/T-051: an official publication replaces the preliminary draft.
test('009/AC-012.1: public utility routes retain recovery and legal hierarchy', async ({ page, request }) => {
  await page.goto(`${ptSite(site, '/')}/pagina-que-nao-existe`);
  await expect(page.locator('[data-design="public-empty"]')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Voltar ao início' })).toBeVisible();
  const response = await request.get(`${site}/v1/public/legal`);
  expect(response.status()).toBe(200);
  const { documents } = legalDocumentListSchema.parse(await response.json());
  const published = documents.find((document) => document.kind === 'terms');
  await page.goto(`${ptSite(site, '/termos')}`);
  const legal = page.locator('[data-design="public-legal"]');
  await expect(legal).toBeVisible();
  if (published) {
    await expect(legal.getByRole('heading', { level: 1, name: 'Termos de uso' })).toBeVisible();
    await expect(legal.getByText(`Versão ${published.version}`, { exact: true })).toBeVisible();
    await expect(legal.locator('article p')).toHaveText(published.bodyPt.split(/\n{2,}/u));
  } else {
    await expect(page.getByRole('navigation', { name: 'Seções do documento' })).toBeVisible();
  }
});

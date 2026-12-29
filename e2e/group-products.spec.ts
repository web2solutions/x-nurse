import { randomUUID } from 'node:crypto';
import {
  expect, test, type APIRequestContext, type Page,
} from '@playwright/test';
import confirmOfficeWrite from './office-write';
import { origins, ptSite } from './origins';
import {
  createOperator, openSheetTab, operatorPassword, signUpCustomer,
} from './support';
import { api, jobSecret } from './training-support';

// 001/FR-006, AC-006.1, 002/AC-019.1, decision 0019 item 17 (XNU-174): a group creates a
// compounded product with its formula components; it joins the household catalog at once and
// only that group sees it; a catalog editor reviews it in the backoffice with who and when
// recorded; a public product reaches the site only after it is published. Real screens, real
// API, real Postgres: create -> review -> publish -> visible.

const { backoffice, site } = origins;

/** Signs in a catalog editor and lands on the catalog screen. */
async function signInOperator(page: Page, email: string) {
  await page.goto(`${backoffice}/entrar`);
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(operatorPassword);
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page).toHaveURL(/\/painel$/u);
  await page.getByRole('link', { name: 'Blends' }).first().click();
  await expect(page).toHaveURL(/\/farmacologia\/blends$/u);
}

/** The public catalog entries right now: name and slug of each. */
async function publicEntries(
  request: APIRequestContext,
): Promise<{ name: string; slug: string }[]> {
  const listing = await request.get(`${api}/v1/public/catalog/products`);
  expect(listing.status()).toBe(200);
  const { products } = await listing.json() as { products: { name: string; slug: string }[] };
  return products;
}

test('AC-006.1 AC-019.1 create, review, publish, and the formula becomes visible', async ({ page, browser, request }) => {
  test.setTimeout(180_000);
  const suffix = randomUUID().slice(0, 8);
  const formula = `Fórmula E2E ${suffix}`;

  // 1. The person creates the compounded product with two components (001/FR-006).
  await signUpCustomer(page, request);
  await page.getByRole('link', { name: 'Estoque' }).first().click();
  await expect(page).toHaveURL(/\/estoque$/u);
  await page.getByTestId('new-formula').click();
  await page.getByLabel('Nome da fórmula').fill(formula);
  await page.getByLabel('Nome 1').fill('BPC-157');
  await page.getByLabel('Quantidade 1').fill('5');
  await page.getByLabel('Unidade 1').fill('mg');
  await page.getByTestId('add-component').click();
  await page.getByLabel('Nome 2').fill('TB-500');
  await page.getByLabel('Quantidade 2').fill('2');
  await page.getByLabel('Unidade 2').fill('mg');
  await page.getByTestId('save-formula').click();
  await expect(page.getByRole('status')).toHaveText(/Fórmula criada no catálogo do grupo/u);

  // It joins the household catalog with its composition (AC-006.1), waiting for review.
  const own = page.getByTestId('group-formulas');
  const created = own.getByTestId('formula-row').filter({ hasText: formula });
  await expect(created).toHaveCount(1);
  await expect(created.getByTestId('formula-composition')).toHaveText('BPC-157 5 mg · TB-500 2 mg');
  await expect(created.getByText('Aguardando revisão')).toBeVisible();

  // Another group's household catalog does not have it (002/AC-019.1).
  const otherContext = await browser.newContext();
  const other = await otherContext.newPage();
  try {
    await signUpCustomer(other, request);
    await other.getByRole('link', { name: 'Estoque' }).first().click();
    await expect(other).toHaveURL(/\/estoque$/u);
    await expect(other.getByTestId('formula-row').filter({ hasText: formula })).toHaveCount(0);

    // 2. The catalog editor reviews it in the backoffice and makes it public.
    await signInOperator(page, createOperator('catalog editor'));
    const review = page.getByTestId('group-product-review');
    await expect(review).toBeVisible();
    const row = review.getByTestId('review-row').filter({ hasText: formula });
    await expect(row.getByTestId('review-composition')).toHaveText('BPC-157 5 mg · TB-500 2 mg');
    await row.getByTestId('review-approve').click();
    await confirmOfficeWrite(page);
    await expect(review.getByTestId('review-row').filter({ hasText: formula })).toHaveCount(0);

    // Public, but not published: the public catalog does not show it yet.
    expect((await publicEntries(request)).map((product) => product.name)).not.toContain(formula);

    // 3. The editor completes the required summaries and publishes, like any other product.
    // The approved formula is stored as a supplement, so it is listed on that desk.
    await page.getByRole('link', { name: 'Suplementos' }).first().click();
    await expect(page).toHaveURL(/\/farmacologia\/suplementos$/u);
    await page.getByLabel('Buscar neste catálogo').fill(formula);
    await page.getByRole('link', { name: formula }).click();
    await openSheetTab(page, 'Textos');
    await page.getByLabel('Resumo (PT)').fill('Fórmula da casa, revisada pelo time.');
    await page.getByLabel('Resumo (EN)').fill('Household formula, reviewed by the team.');
    await page.getByRole('button', { name: 'Salvar rascunho' }).click();
    await confirmOfficeWrite(page);
    await expect(page.getByRole('status')).toHaveText('Rascunho salvo.');
    await page.getByRole('button', { name: 'Publicar' }).click();
    await page.getByRole('button', { name: 'Publicar no site' }).click();
    await expect(page.getByTestId('product-status').first()).toHaveText('Publicado');
    const pendingBanner = page.getByTestId('site-refresh-pending');
    const confirmed = page.getByRole('status').filter({ hasText: /Publicado como versão 1/u });
    await expect(confirmed.or(pendingBanner)).toBeVisible();
    if (await pendingBanner.isVisible()) {
      const sweep = await request.post(`${api}/v1/jobs/site-refresh`, {
        headers: { authorization: `Bearer ${jobSecret}` },
      });
      expect(sweep.status()).toBe(200);
    }

    // 4. Now it is visible: the public API, the public site, and every household catalog.
    const listed = await publicEntries(request);
    expect(listed.map((product) => product.name)).toContain(formula);
    const slug = listed.find((product) => product.name === formula)?.slug ?? '';
    await page.goto(`${ptSite(site, '/suplementos')}`, { waitUntil: 'domcontentloaded' });
    await expect(page.getByText(formula).first()).toBeVisible();
    await page.goto(`${ptSite(site, '/suplementos')}/${slug}`, { waitUntil: 'domcontentloaded' });
    await expect(page.getByText(formula).first()).toBeVisible();

    await other.reload();
    await other.getByRole('button', { name: 'Adicionar item' }).click();
    await other.getByLabel('Produto').click();
    await expect(other.getByRole('option', { name: formula, exact: true })).toHaveCount(1);
    // The catalog is on the screen now, so an absent row is a fact and not a page that still loads.
    await expect(other.getByTestId('formula-row').filter({ hasText: formula })).toHaveCount(0);
  } finally {
    await otherContext.close();
  }
});

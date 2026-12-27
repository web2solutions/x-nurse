import { randomUUID } from 'node:crypto';
import {
  expect, test, type APIRequestContext, type Page,
} from '@playwright/test';
import confirmOfficeWrite from './office-write';
import { origins, ptSite } from './origins';
import { createOperator, openSheetTab, operatorPassword } from './support';
import { api, jobSecret } from './training-support';

// 003/FR-007 (XNU-155): the catalog editor edits every product guide section in Portuguese and
// English with a per-language preview, and publishing refuses a section written in one language
// only, naming the missing text (005/FR-023, AC-007.1). After the pair is completed and
// published, the public product page shows the operator's text instead of the imported guide.
// Real screens, real API, real Postgres.

const { backoffice, site } = origins;

/** Signs in a catalog editor and lands on the catalog screen. */
async function signIn(page: Page, email: string) {
  await page.goto(`${backoffice}/entrar`);
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(operatorPassword);
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page).toHaveURL(/\/painel$/u);
  await page.getByRole('link', { name: 'Peptídeos' }).first().click();
  await expect(page).toHaveURL(/\/farmacologia\/peptideos$/u);
}

/**
 * A publish confirms in one of two visible terminals (003/FR-029): the immediate success
 * status, or the recovered status after the suite clears a pending site refresh.
 */
async function expectPublishConfirmed(page: Page, request: APIRequestContext) {
  await expect(page.getByTestId('product-status').first()).toHaveText('Publicado');
  const confirmed = page.getByRole('status').filter({ hasText: /Publicado como versão/u });
  const pendingBanner = page.getByTestId('site-refresh-pending');
  await expect(confirmed.or(pendingBanner)).toBeVisible();
  if (await pendingBanner.isVisible()) {
    const sweep = await request.post(`${api}/v1/jobs/site-refresh`, {
      headers: { authorization: `Bearer ${jobSecret}` },
    });
    expect(sweep.status()).toBe(200);
  }
  await expect(page.getByRole('status').filter({ hasText: /Publicado como versão|Site atualizado/u }).first())
    .toBeVisible();
}

/** Creates the category and starts a new product up to the summaries. */
async function startProduct(page: Page, suffix: string, slug: string) {
  await page.getByRole('link', { name: 'Categorias', exact: true }).click();
  await page.getByRole('button', { name: 'Nova categoria' }).click();
  await page.getByLabel('Nome em português').fill(`Recuperação ${suffix}`);
  await page.getByLabel('Nome em inglês').fill(`Recovery ${suffix}`);
  await page.getByLabel('Identificador').fill(`recuperacao-${suffix}`);
  await page.getByRole('button', { name: 'Salvar categoria' }).click();
  await confirmOfficeWrite(page);
  await page.getByRole('link', { name: 'Peptídeos', exact: true }).click();
  await page.getByRole('link', { name: 'Novo produto' }).first().click();
  await page.getByLabel('Nome', { exact: true }).fill(`E2E Guia ${suffix}`);
  await page.getByLabel('Slug', { exact: true }).fill(slug);
  await page.getByLabel('Tipo', { exact: true }).selectOption('peptide');
  await page.getByLabel('Categoria').selectOption({ label: `Recuperação ${suffix}` });
  await openSheetTab(page, 'Frasco, reconstituição e dose');
  await page.getByLabel('Meia-vida').fill('4 horas');
}

test('AC-007.1 a guide section in Portuguese only is refused naming the English text; completed, it publishes and the site shows it', async ({ page, browser, request }) => {
  test.setTimeout(120_000);
  const suffix = randomUUID().slice(0, 8);
  const slug = `e2e-guia-${suffix}`;
  await signIn(page, createOperator('catalog editor'));
  await startProduct(page, suffix, slug);

  await openSheetTab(page, 'Textos');
  await page.getByLabel('Resumo (PT)').fill('Resumo do guia publicado pelo teste.');
  await page.getByLabel('Resumo (EN)').fill('Guide summary published by the test.');

  // The guide card: sections as tabs, PT and EN side by side, a preview per language.
  await openSheetTab(page, 'Guia');
  await page.getByRole('tab', { name: 'Mecanismo' }).click();
  await page.getByLabel('Mecanismo (PT)').fill('Atua na recuperação muscular.');
  await page.getByTestId('guide-preview-pt').click();
  await expect(page.getByTestId('guide-preview-panel')).toContainText('Atua na recuperação muscular.');

  await page.getByRole('button', { name: 'Salvar rascunho' }).click();
  await confirmOfficeWrite(page);
  await expect(page.getByRole('status')).toHaveText('Rascunho salvo.');
  // The tab marks the section that holds the publish.
  await expect(page.getByTestId('guide-tab-mechanism')).toHaveAttribute('aria-label', /incompleta/iu);

  await page.getByRole('button', { name: 'Publicar' }).click();
  await page.getByRole('button', { name: 'Publicar no site' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Não publicado' }))
    .toHaveText('Não publicado. Faltam: mecanismo em inglês.');
  await expect(page.getByTestId('product-status')).toHaveText('Rascunho');
  await expect(page.getByLabel('Mecanismo (EN)')).toBeVisible();

  await page.getByLabel('Mecanismo (EN)').fill('Acts on muscle recovery.');
  await expect(page.getByTestId('guide-tab-mechanism')).not.toHaveAttribute('aria-label', /incompleta/iu);
  await page.getByTestId('guide-preview-en').click();
  await expect(page.getByTestId('guide-preview-panel')).toContainText('Acts on muscle recovery.');

  await page.getByRole('button', { name: 'Salvar rascunho' }).click();
  await confirmOfficeWrite(page);
  await expect(page.getByRole('status')).toHaveText('Rascunho salvo.');
  await page.getByRole('button', { name: 'Publicar' }).click();
  await page.getByRole('button', { name: 'Publicar no site' }).click();
  await expectPublishConfirmed(page, request);

  const visitor = await browser.newPage();
  await visitor.goto(`${ptSite(site, '/peptideos')}/${slug}`);
  await expect(visitor.getByRole('heading', { level: 1 })).toHaveText(`E2E Guia ${suffix}`);
  await expect(visitor.getByTestId('product-summary')).toHaveText('Resumo do guia publicado pelo teste.');
  // The operator's mechanism text is the public text (003/FR-007).
  await expect(visitor.locator('#pesquisa')).toContainText('Atua na recuperação muscular.');
  await visitor.close();
});

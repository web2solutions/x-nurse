import { randomUUID } from 'node:crypto';
import {
  expect, test, type APIRequestContext, type Page,
} from '@playwright/test';
import confirmOfficeWrite from './office-write';
import { origins, ptSite } from './origins';
import { createOperator, openSheetTab, operatorPassword } from './support';
import { api, db, jobSecret } from './training-support';

// 005/T-036 (XNU-86): an operator publishes a product in the backoffice and the public site
// shows it on the next load (AC-019.1); a product missing its English summary is refused and
// the refusal names the field (AC-023.1). Real screens, real API, real Postgres. The proof
// lived in catalog-publish.spec.ts (XNU-80); T-036 names this file and these test titles.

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

/** Creates the category the product needs and fills the new-product form up to the summaries. */
async function startProduct(page: Page, suffix: string) {
  await page.getByRole('link', { name: 'Categorias', exact: true }).click();
  await page.getByRole('button', { name: 'Nova categoria' }).click();
  await page.getByLabel('Nome em português').fill(`Recuperação ${suffix}`);
  await page.getByLabel('Nome em inglês').fill(`Recovery ${suffix}`);
  await page.getByLabel('Identificador').fill(`recuperacao-${suffix}`);
  await page.getByRole('button', { name: 'Salvar categoria' }).click();
  await confirmOfficeWrite(page);
  await page.getByRole('link', { name: 'Peptídeos', exact: true }).click();
  // The empty state adds a second "Novo produto" link on a fresh CI database.
  await page.getByRole('link', { name: 'Novo produto' }).first().click();
  await page.getByLabel('Nome', { exact: true }).fill(`E2E Peptide ${suffix}`);
  await page.getByLabel('Slug', { exact: true }).fill(`e2e-peptide-${suffix}`);
  await expect(page.getByLabel('Tipo', { exact: true })).toHaveCount(0);
  await page.getByRole('combobox', { name: 'Categoria' }).selectOption({ label: `Recuperação ${suffix}` });
  await openSheetTab(page, 'Frasco, reconstituição e dose');
  await page.getByLabel('Meia-vida').fill('4 horas');
}

/**
 * A publish confirms in one of two visible terminals (003/FR-029): the immediate success
 * status, or — when the site refresh queue answers pending — the recovered status the screen
 * shows once the retry sweep clears the queue. Production's pg_cron runs that sweep every
 * minute; the suite drives the same route itself so the pending terminal settles now, as
 * site-refresh.spec.ts does. Either way the publish ends confirmed and the badge reads
 * Publicado.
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

test('AC-023.1 publishing refuses a product missing its English summary and names the field', async ({ page }) => {
  test.setTimeout(120_000);
  const suffix = randomUUID().slice(0, 8);
  await signIn(page, createOperator('catalog editor'));
  await startProduct(page, suffix);

  await openSheetTab(page, 'Textos');
  await page.getByLabel('Resumo (PT)').fill('Resumo publicado pelo teste.');
  await page.getByRole('button', { name: 'Salvar rascunho' }).click();
  await confirmOfficeWrite(page);
  await expect(page.getByRole('status')).toHaveText('Rascunho salvo.');
  await expect(page.getByTestId('product-status')).toHaveText('Rascunho');

  // Publishing is a public impact action: it asks for confirmation first (009/FR-008).
  await page.getByRole('button', { name: 'Publicar' }).click();
  await expect(page.getByRole('dialog', { name: 'Publicar no catálogo público?' })).toBeVisible();
  await page.getByRole('button', { name: 'Publicar no site' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Não publicado' }))
    .toHaveText('Não publicado. Faltam: resumo em inglês.');
  await expect(page.getByTestId('product-status')).toHaveText('Rascunho');
});

test('AC-019.1 an operator publishes a product and the site shows it on the next load', async ({ page, browser, request }) => {
  test.setTimeout(120_000);
  const suffix = randomUUID().slice(0, 8);
  const slug = `e2e-peptide-${suffix}`;
  const name = `E2E Peptide ${suffix}`;
  await signIn(page, createOperator('catalog editor'));
  await startProduct(page, suffix);

  await openSheetTab(page, 'Textos');
  await page.getByLabel('Resumo (PT)').fill('Resumo publicado pelo teste.');
  await page.getByLabel('Resumo (EN)').fill('Summary published by the test.');
  await page.getByRole('button', { name: 'Salvar rascunho' }).click();
  await confirmOfficeWrite(page);
  await expect(page.getByRole('status')).toHaveText('Rascunho salvo.');
  await expect(page.getByTestId('product-status')).toHaveText('Rascunho');

  // A draft is not public.
  const visitor = await browser.newPage();
  const draft = await visitor.goto(`${ptSite(site, '/peptideos')}/${slug}`);
  expect(draft?.status()).toBe(404);

  await page.getByRole('button', { name: 'Publicar' }).click();
  await page.getByRole('button', { name: 'Publicar no site' }).click();
  await expectPublishConfirmed(page, request);

  await visitor.goto(`${ptSite(site, '/peptideos')}/${slug}`);
  await expect(visitor.getByRole('heading', { level: 1 })).toHaveText(name);
  await expect(visitor.getByTestId('product-summary')).toHaveText('Resumo publicado pelo teste.');
  await expect(visitor.getByRole('list', { name: 'Fatos do registro' })).toContainText('4 horas');

  // 005/AC-019.1: imported context must never hide a later real editorial update.
  const client = await db();
  const imported = {
    scalars: {},
    texts: {
      summary: { pt: 'Resumo anterior do registro importado.', en: 'Earlier imported summary.' },
      description: {
        pt: '[Descrição editorial atualizada.](https://doi.org/10.0000/record)',
        en: 'Additional record context.',
      },
    },
    reconstitution: null,
    protocolTiers: null,
    syringe: null,
    blendComponents: null,
    gaps: [],
  };
  try {
    await client.query('ALTER TABLE products ADD COLUMN IF NOT EXISTS guide jsonb');
    await client.query('UPDATE products SET guide=$1::jsonb WHERE slug=$2', [JSON.stringify(imported), slug]);
    await openSheetTab(page, 'Textos');
    await page.getByLabel('Resumo (PT)').fill('Resumo revisto pelo editor.');
    await page.getByLabel('Resumo (EN)').fill('Summary revised by the editor.');
    await page.getByLabel('Descrição (PT)').fill('[Descrição editorial atualizada.](https://doi.org/10.0000/editor)');
    await page.getByLabel('Descrição (EN)').fill('Updated editorial description.');
    await page.getByRole('button', { name: 'Salvar rascunho' }).click();
    await confirmOfficeWrite(page);
    await expect(page.getByRole('status')).toHaveText('Rascunho salvo.');
    await page.getByRole('button', { name: 'Publicar' }).click();
    await page.getByRole('button', { name: 'Publicar no site' }).click();
    await expectPublishConfirmed(page, request);
    await visitor.goto(`${ptSite(site, '/peptideos')}/${slug}`);
    await expect(visitor.getByTestId('product-summary')).toHaveText('Resumo revisto pelo editor.');
    await expect(visitor.locator('meta[name="description"]')).toHaveAttribute('content', 'Resumo revisto pelo editor.');
    await expect(visitor.getByRole('dialog')).toHaveCount(0);
    await expect(visitor.getByText('Descrição editorial atualizada.')).toHaveCount(0);
    await expect(visitor.locator('a[href="https://doi.org/10.0000/record"]')).toHaveCount(0);
    await expect(visitor.locator('a[href="https://doi.org/10.0000/editor"]')).toHaveCount(0);
    await expect(visitor.locator('#visao-geral')).toContainText('Resumo anterior do registro importado.');
    const persisted = await client.query<{ guide: unknown }>('SELECT guide FROM products WHERE slug=$1', [slug]);
    expect(persisted.rows[0]?.guide).toEqual(imported);
  } finally { await client.end(); }

  await visitor.goto(`${ptSite(site, '/peptideos')}?q=${encodeURIComponent(name)}`);
  const opening = visitor.locator('[data-board="desktop"]');
  await expect(opening.getByRole('list', { name: 'Peptídeos', exact: true })
    .getByRole('button', { name: new RegExp(name, 'u') })).toBeVisible();
  await opening.getByRole('button', { name: 'Abrir', exact: true }).click();
  await expect(opening.getByTestId('item-panel')).toContainText('Resumo revisto pelo editor.');
  await visitor.close();
});

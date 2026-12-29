import { readFile } from 'node:fs/promises';
import path from 'node:path';
import {
  expect, type APIRequestContext, type Browser, type Page,
} from '@playwright/test';
// eslint-disable-next-line import/no-relative-packages
import PageStore from '../../apps/site/src/lib/pages/page-store';
import confirmOfficeWrite from '../office-write';
import { origins } from '../origins';
import { openSheetTab, operatorPassword } from '../support';
import { api, jobSecret } from '../training-support';

const { backoffice, site } = origins;

/** A publish ends confirmed, or pending until the retry sweep runs (003/FR-029). */
export async function expectPublishConfirmed(page: Page, request: APIRequestContext) {
  await expect(page.getByTestId('product-status').first())
    .toHaveText(/^(Publicado|Published)$/u);
  const confirmed = page.getByRole('status').filter({ hasText: /Publicado como versão|Published as version/u });
  const pendingBanner = page.getByTestId('site-refresh-pending');
  await expect(confirmed.or(pendingBanner)).toBeVisible();
  if (await pendingBanner.isVisible()) {
    const sweep = await request.post(`${api}/v1/jobs/site-refresh`, {
      headers: { authorization: `Bearer ${jobSecret}` },
    });
    expect(sweep.status()).toBe(200);
  }
  await expect(
    page.getByRole('status').filter({ hasText: /Publicado como versão|Published as version|Site atualizado|Site updated/u }).first(),
  ).toBeVisible();
}

export const draftSaved = /^(Rascunho salvo\.|Draft saved\.)$/u;

/** Signs in a catalog editor and lands on the catalog screen. */
export async function signIn(page: Page, email: string) {
  // API setup through page.request can leave another operator's renewal cookie.
  await page.context().clearCookies();
  await page.goto(`${backoffice}/entrar`);
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel(/^(Senha|Password)$/u).fill(operatorPassword);
  await page.getByRole('button', { name: /^(Continuar|Continue)$/u }).click();
  await expect(page).toHaveURL(/\/painel$/u);
  await page.getByRole('link', { name: 'Peptídeos' }).first().click();
  await expect(page).toHaveURL(/\/farmacologia\/peptideos$/u);
}

/** Creates the category the product needs and fills the new-product form up to the summaries. */
export async function startProduct(page: Page, suffix: string) {
  await page.getByRole('link', { name: /^(Categorias|Categories)$/u }).first().click();
  await page.getByRole('button', { name: /^(Nova categoria|New category)$/u }).click();
  const form = page.getByRole('dialog', { name: /^(Nova categoria|New category)$/u });
  await form.getByLabel(/^(Nome em português|Portuguese name)$/u).fill(`Cache ${suffix}`);
  await form.getByLabel(/^(Nome em inglês|English name)$/u).fill(`Cache ${suffix}`);
  await form.getByLabel(/^(Identificador|Identifier)$/u).fill(`cache-${suffix}`);
  await form.getByRole('button', { name: /^(Salvar categoria|Save category)$/u }).click();
  await confirmOfficeWrite(page);
  await expect(page.getByRole('status').filter({ hasText: `Cache ${suffix}` }))
    .toContainText(/criada|created/u);
  await page.getByRole('link', { name: 'Peptídeos' }).first().click();
  await page.getByRole('link', { name: /^(Novo produto|New product)$/u }).first().click();
  await page.getByLabel('Nome', { exact: true }).fill(`E2E Peptide ${suffix}`);
  await page.getByLabel('Slug', { exact: true }).fill(`e2e-peptide-${suffix}`);
  await page.getByRole('combobox', { name: 'Categoria' }).selectOption({ label: `Cache ${suffix}` });
  await openSheetTab(page, 'Frasco, reconstituição e dose');
  await page.getByLabel('Meia-vida').fill('4 horas');
}

/** Saves the summary and publishes it, and waits for the confirmation of the site. */
export async function publishSummary(page: Page, text: string) {
  await openSheetTab(page, 'Textos');
  await page.getByLabel('Resumo (PT)').fill(text);
  await page.getByLabel('Resumo (EN)').fill(`EN ${text}`);
  await page.getByRole('button', { name: 'Salvar rascunho' }).click();
  await confirmOfficeWrite(page);
  await expect(page.getByRole('status')).toHaveText(draftSaved);
  await page.getByRole('button', { name: 'Publicar' }).click();
  await page.getByRole('button', { name: 'Publicar no site' }).click();
  await expectPublishConfirmed(page, page.request);
}

const pages = process.env.SITE_PAGES_DIR ?? '';

/** The generated file of an address, or null. */
export async function pageFile(address: string): Promise<string | null> {
  return readFile(path.join(pages, PageStore.fileOf(address)!), 'utf8').catch(() => null);
}

/**
 * A visitor of a site whose program is stopped (039/AC-001.1): only files answer, in the order in
 * which nginx looks for them. `missing` lists what had no file.
 */
export async function visitorOfFiles(browser: Browser) {
  const context = await browser.newContext();
  const missing: string[] = [];
  await context.route(`${site}/**`, async (route) => {
    const { pathname } = new URL(route.request().url());
    const name = PageStore.fileOf(pathname);
    const [, script] = /^\/_next\/static\/(.+)$/u.exec(pathname) ?? [];
    const places = [
      ...(name ? [path.join(pages, name)] : []),
      path.join('apps/site/public', decodeURIComponent(pathname)),
      ...(script ? [path.join('apps/site/.next/static', decodeURIComponent(script))] : []),
    ];
    const found = await Promise.all(places.map((place) => (
      readFile(place).then(() => place, () => null))));
    const file = found.find((place) => place !== null);
    if (file) await route.fulfill({ path: file });
    else {
      missing.push(pathname);
      await route.abort();
    }
  });
  const page = await context.newPage();
  return { page, missing, close: () => context.close() };
}

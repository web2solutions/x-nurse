import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { expect, type Browser, type Page } from '@playwright/test';
// eslint-disable-next-line import/no-relative-packages
import PageStore from '../../apps/site/src/lib/pages/page-store';
import confirmOfficeWrite from '../office-write';
import { origins } from '../origins';
import { operatorPassword } from '../support';

const { backoffice, site } = origins;

/** Signs in a catalog editor and lands on the catalog screen. */
export async function signIn(page: Page, email: string) {
  await page.goto(`${backoffice}/entrar`);
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(operatorPassword);
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page).toHaveURL(/\/painel$/u);
  await page.getByRole('link', { name: 'Catálogo' }).first().click();
  await expect(page).toHaveURL(/\/catalogo$/u);
}

/** Creates the category the product needs and fills the new-product form up to the summaries. */
export async function startProduct(page: Page, suffix: string) {
  await page.getByLabel('Nome da categoria (PT)').fill(`Cache ${suffix}`);
  await page.getByLabel('Nome da categoria (EN)').fill(`Cache ${suffix}`);
  await page.getByLabel('Slug da categoria').fill(`cache-${suffix}`);
  await page.getByRole('button', { name: 'Criar categoria' }).click();
  await confirmOfficeWrite(page);
  await page.getByRole('link', { name: 'Novo produto' }).first().click();
  await page.getByLabel('Nome', { exact: true }).fill(`E2E Peptide ${suffix}`);
  await page.getByLabel('Slug', { exact: true }).fill(`e2e-peptide-${suffix}`);
  await page.getByLabel('Tipo', { exact: true }).selectOption('peptide');
  await page.getByLabel('Categoria').selectOption({ label: `Cache ${suffix}` });
  await page.getByLabel('Meia-vida').fill('4 horas');
}

/** Saves the summary and publishes it, and waits for the confirmation of the site. */
export async function publishSummary(page: Page, text: string, version: number) {
  await page.getByLabel('Resumo (PT)').fill(text);
  await page.getByLabel('Resumo (EN)').fill(`EN ${text}`);
  await page.getByRole('button', { name: 'Salvar rascunho' }).click();
  await confirmOfficeWrite(page);
  await expect(page.getByRole('status')).toHaveText('Rascunho salvo.');
  await page.getByRole('button', { name: 'Publicar' }).click();
  await page.getByRole('button', { name: 'Publicar no site' }).click();
  await expect(page.getByRole('status'))
    .toHaveText(`Publicado como versão ${version}. O site já mostra esta versão.`);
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

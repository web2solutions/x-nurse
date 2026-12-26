import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import confirmOfficeWrite from '../office-write';
import { origins } from '../origins';
import { createOperator, operatorPassword } from '../support';
import { db } from '../training-support';

// 005/FR-019, T-026 (XNU-165): the production read path of the public site is the tagged data
// cache — a publish revalidates its scope through the signed POST /internal/refresh, so the
// next load shows the change (AC-019.1), and a read a refresh missed self-revalidates after
// at most 60 seconds (AC-019.2). Every other e2e suite turns the cache off because it writes
// beside the publish flow; this suite keeps it on and proves both behaviors on the real
// cache: real backoffice screens, real API, real Postgres, production-mode site.

const { backoffice, site } = origins;

/** Signs in a catalog editor and lands on the catalog screen. */
async function signIn(page: Page, email: string) {
  await page.goto(`${backoffice}/entrar`);
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(operatorPassword);
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page).toHaveURL(/\/painel$/u);
  await page.getByRole('link', { name: 'Catálogo' }).first().click();
  await expect(page).toHaveURL(/\/catalogo$/u);
}

/** Creates the category the product needs and fills the new-product form up to the summaries. */
async function startProduct(page: Page, suffix: string) {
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

test('AC-019.1, AC-019.2 a publish revalidates the cached read and the self-revalidate bound picks up a missed write', async ({ page, browser }) => {
  test.setTimeout(420_000);
  const suffix = randomUUID().slice(0, 8);
  const slug = `e2e-peptide-${suffix}`;
  await signIn(page, createOperator('catalog editor'));
  await startProduct(page, suffix);

  // v1 published; the first visitor load caches the read under the `catalog` scope.
  await page.getByLabel('Resumo (PT)').fill('Primeiro resumo publicado.');
  await page.getByLabel('Resumo (EN)').fill('First published summary.');
  await page.getByRole('button', { name: 'Salvar rascunho' }).click();
  await confirmOfficeWrite(page);
  await expect(page.getByRole('status')).toHaveText('Rascunho salvo.');
  await page.getByRole('button', { name: 'Publicar' }).click();
  await page.getByRole('button', { name: 'Publicar no site' }).click();
  await expect(page.getByRole('status'))
    .toHaveText('Publicado como versão 1. O site já mostra esta versão.');

  const first = await browser.newPage();
  await first.goto(`${site}/peptideos/${slug}`);
  await expect(first.getByTestId('product-summary')).toHaveText('Primeiro resumo publicado.');
  await first.close();

  // v2 republished through the backoffice: the publish confirms the signed refresh, the site
  // revalidates the `catalog` tag, and the next load re-fetches instead of serving cached v1.
  await page.getByLabel('Resumo (PT)').fill('Segundo resumo publicado.');
  await page.getByLabel('Resumo (EN)').fill('Second published summary.');
  await page.getByRole('button', { name: 'Salvar rascunho' }).click();
  await confirmOfficeWrite(page);
  await expect(page.getByRole('status')).toHaveText('Rascunho salvo.');
  await page.getByRole('button', { name: 'Publicar' }).click();
  await page.getByRole('button', { name: 'Publicar no site' }).click();
  await expect(page.getByRole('status'))
    .toHaveText('Publicado como versão 2. O site já mostra esta versão.');

  const second = await browser.newPage();
  await second.goto(`${site}/peptideos/${slug}`);
  await expect(second.getByTestId('product-summary')).toHaveText('Segundo resumo publicado.');
  await second.close();

  // A write beside the publish flow — direct SQL, no signed refresh — is exactly the refresh
  // the site missed. Inside the 60-second bound the cached read still answers v2; this guard
  // fails loudly when the cache is not really on, which would make the last step prove nothing.
  const client = await db();
  try {
    const updated = await client.query(
      `UPDATE product_texts SET body = $1
         WHERE product_id = (SELECT id FROM products WHERE slug = $2)
           AND kind = 'summary' AND language = 'pt'`,
      ['Terceiro resumo gravado direto.', slug],
    );
    expect(updated.rowCount).toBe(1);
  } finally {
    await client.end();
  }

  const still = await browser.newPage();
  await still.goto(`${site}/peptideos/${slug}`);
  await expect(still.getByTestId('product-summary')).toHaveText('Segundo resumo publicado.');
  await still.close();

  // Past the self-revalidate bound the site re-fetches on its own and shows the missed write:
  // FR-019's at-most-60-seconds recovery for a refresh the site never received. The wait is
  // measured from the last cache hit above, since a read can renew the entry it hits, and the
  // first load past the bound may still answer v2 while the re-fetch runs in the background —
  // loading again until v3 lands covers that stale-while-revalidate window.
  await page.waitForTimeout(62_000);
  const recovered = await browser.newPage();
  const deadline = Date.now() + 30_000;
  /** Reloads until the missed write shows or the revalidation window runs out. */
  const loadUntilRecovered = async (): Promise<string> => {
    await recovered.goto(`${site}/peptideos/${slug}`);
    const seen = (await recovered.getByTestId('product-summary').textContent()) ?? '';
    if (seen === 'Terceiro resumo gravado direto.' || Date.now() >= deadline) return seen;
    await recovered.waitForTimeout(2_000);
    return loadUntilRecovered();
  };
  try {
    await expect(await loadUntilRecovered()).toBe('Terceiro resumo gravado direto.');
  } finally {
    await recovered.close();
  }
});

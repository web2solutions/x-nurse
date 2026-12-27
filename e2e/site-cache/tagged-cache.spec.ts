import { randomUUID } from 'node:crypto';
import {
  expect, test, type APIRequestContext, type Page,
} from '@playwright/test';
import confirmOfficeWrite from '../office-write';
import { origins, ptSite } from '../origins';
import { createOperator, openSheetTab, operatorPassword } from '../support';
import { api, db, jobSecret } from '../training-support';

// 005/FR-019, T-026 (XNU-165): the production read path of the public site is the tagged data
// cache — a publish revalidates its scope through the signed POST /internal/refresh, so the
// next load shows the change (AC-019.1), and a read a refresh missed self-revalidates after
// at most 60 seconds (AC-019.2). Every other e2e suite turns the cache off because it writes
// beside the publish flow; this suite keeps it on and proves both behaviors on the real
// cache: real backoffice screens, real API, real Postgres, production-mode site.

const { backoffice, site, secondSite } = origins;

/** A publish ends confirmed, or pending until the retry sweep runs (003/FR-029). */
async function expectPublishConfirmed(page: Page, request: APIRequestContext) {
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

const draftSaved = /^(Rascunho salvo\.|Draft saved\.)$/u;

function peptideProductUrl(origin: string, slug: string): string {
  return ptSite(origin, `/peptideos/${slug}`);
}

/** Signs in a catalog editor and lands on the catalog screen. */
async function signIn(page: Page, email: string) {
  await page.goto(`${backoffice}/entrar`);
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel(/^(Senha|Password)$/u).fill(operatorPassword);
  await page.getByRole('button', { name: /^(Continuar|Continue)$/u }).click();
  await expect(page).toHaveURL(/\/painel$/u);
  await page.getByRole('link', { name: 'Peptídeos' }).first().click();
  await expect(page).toHaveURL(/\/farmacologia\/peptideos$/u);
}

/** Creates the category the product needs and fills the new-product form up to the summaries. */
async function startProduct(page: Page, suffix: string) {
  await page.getByRole('link', { name: 'Categorias', exact: true }).click();
  await page.getByRole('button', { name: 'Nova categoria' }).click();
  await page.getByLabel('Nome em português').fill(`Cache ${suffix}`);
  await page.getByLabel('Nome em inglês').fill(`Cache ${suffix}`);
  await page.getByLabel('Identificador').fill(`cache-${suffix}`);
  await page.getByRole('button', { name: 'Salvar categoria' }).click();
  await confirmOfficeWrite(page);
  await page.getByRole('link', { name: 'Peptídeos', exact: true }).click();
  await page.getByRole('link', { name: 'Novo produto' }).first().click();
  await page.getByLabel('Nome', { exact: true }).fill(`E2E Peptide ${suffix}`);
  await page.getByLabel('Slug', { exact: true }).fill(`e2e-peptide-${suffix}`);
  await page.getByLabel('Tipo', { exact: true }).selectOption('peptide');
  await page.getByLabel('Categoria').selectOption({ label: `Cache ${suffix}` });
  await openSheetTab(page, 'Frasco, reconstituição e dose');
  await page.getByLabel('Meia-vida').fill('4 horas');
}

test('AC-019.1, AC-019.2 a publish revalidates the cached read and the self-revalidate bound picks up a missed write', async ({ page, browser, request }) => {
  test.setTimeout(420_000);
  const suffix = randomUUID().slice(0, 8);
  const slug = `e2e-peptide-${suffix}`;
  await signIn(page, createOperator('catalog editor'));
  await startProduct(page, suffix);

  // v1 published; the first visitor load caches the read under the `catalog` scope.
  await openSheetTab(page, 'Textos');
  await page.getByLabel('Resumo (PT)').fill('Primeiro resumo publicado.');
  await page.getByLabel('Resumo (EN)').fill('First published summary.');
  await page.getByRole('button', { name: 'Salvar rascunho' }).click();
  await confirmOfficeWrite(page);
  await expect(page.getByRole('status')).toHaveText(draftSaved);
  await page.getByRole('button', { name: 'Publicar' }).click();
  await page.getByRole('button', { name: 'Publicar no site' }).click();
  await expectPublishConfirmed(page, request);

  const first = await browser.newPage();
  await first.goto(peptideProductUrl(site, slug));
  await expect(first.getByTestId('product-summary')).toHaveText('Primeiro resumo publicado.');
  await first.close();

  // v2 republished through the backoffice: the publish confirms the signed refresh, the site
  // revalidates the `catalog` tag, and the next load re-fetches instead of serving cached v1.
  await openSheetTab(page, 'Textos');
  await page.getByLabel('Resumo (PT)').fill('Segundo resumo publicado.');
  await page.getByLabel('Resumo (EN)').fill('Second published summary.');
  await page.getByRole('button', { name: 'Salvar rascunho' }).click();
  await confirmOfficeWrite(page);
  await expect(page.getByRole('status')).toHaveText(draftSaved);
  await page.getByRole('button', { name: 'Publicar' }).click();
  await page.getByRole('button', { name: 'Publicar no site' }).click();
  await expectPublishConfirmed(page, request);

  const second = await browser.newPage();
  await second.goto(peptideProductUrl(site, slug));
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
  await still.goto(peptideProductUrl(site, slug));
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
    await recovered.goto(peptideProductUrl(site, slug));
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

test('035/AC-016.3 a published page shows on every instance of the site', async ({ page, browser, request }) => {
  test.skip(process.env.E2E_SITE_PRODUCTION !== '1', 'The development server runs one instance only.');
  test.setTimeout(240_000);
  const suffix = randomUUID().slice(0, 8);
  const publish = async (text: string) => {
    await page.getByLabel('Resumo (PT)').fill(text);
    await page.getByLabel('Resumo (EN)').fill(`EN ${text}`);
    await page.getByRole('button', { name: 'Salvar rascunho' }).click();
    await confirmOfficeWrite(page);
    await expect(page.getByRole('status')).toHaveText(draftSaved);
    await page.getByRole('button', { name: 'Publicar' }).click();
    await page.getByRole('button', { name: 'Publicar no site' }).click();
    await expectPublishConfirmed(page, request);
  };
  const visitor = await browser.newPage();
  const shownBy = async (origin: string) => {
    await visitor.goto(peptideProductUrl(origin, `e2e-peptide-${suffix}`));
    return visitor.getByTestId('product-summary').textContent();
  };
  try {
    await signIn(page, createOperator('catalog editor'));
    await startProduct(page, suffix);
    await publish('Resumo nas duas instâncias.');
    // Each instance keeps the read in its own memory from here on.
    expect(await shownBy(site)).toBe('Resumo nas duas instâncias.');
    expect(await shownBy(secondSite)).toBe('Resumo nas duas instâncias.');
    await publish('Resumo novo nas duas instâncias.');
    // One load each, well inside the 60 seconds in which a page refreshes by itself. The second
    // instance goes first, so it cannot read a copy that the first one renewed on the disk.
    expect(await shownBy(secondSite)).toBe('Resumo novo nas duas instâncias.');
    expect(await shownBy(site)).toBe('Resumo novo nas duas instâncias.');
  } finally {
    await visitor.close();
  }
});

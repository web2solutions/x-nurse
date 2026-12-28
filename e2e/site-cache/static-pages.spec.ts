import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { RedisClient } from 'bun';
// eslint-disable-next-line import/no-relative-packages
import { catalogPaths } from '../../packages/contracts/src/catalog';
// eslint-disable-next-line import/no-relative-packages
import { operationsPaths } from '../../packages/contracts/src/operations';
import { origins } from '../origins';
import { createOperator, operatorSession, publishProduct } from '../support';
import { db } from '../training-support';
import {
  pageFile, publishSummary, signIn, startProduct, visitorOfFiles,
} from './support';

// Spec 039: the public pages are files, the public reads are kept in Redis, and a write clears and
// makes only what it changed. Real screens, real API, real Postgres, real Redis, production site.

const { api, site } = origins;
const redisUrl = process.env.REDIS_URL ?? 'redis://127.0.0.1:6399';
const facts = { sealedShelfDays: null, reconstitutedShelfDays: null };

test.skip(process.env.E2E_SITE_PRODUCTION !== '1', 'Only the production build keeps its pages.');

const productOf = async (page: Page, slug: string) => page.request.get(
  `${api}${catalogPaths.publicProduct.replace(':slug', slug)}`,
);

/** A write beside the product, which announces nothing: only a cleared cache shows it. */
async function changeInSecret(slug: string, text: string) {
  const client = await db();
  try {
    const { rowCount } = await client.query(
      `UPDATE product_texts SET body = $1 WHERE kind = 'summary' AND language = 'pt'
         AND product_id = (SELECT id FROM products WHERE slug = $2)`,
      [text, slug],
    );
    expect(rowCount).toBe(1);
  } finally {
    await client.end();
  }
}

test('AC-001.1, AC-001.3, AC-002.1, AC-004.2, AC-005.1 a publication makes its pages, which work with the site stopped', async ({ page, browser }) => {
  test.setTimeout(300_000);
  const suffix = randomUUID().slice(0, 8);
  const address = `/pt/peptides/e2e-peptide-${suffix}`;
  const name = `E2E Peptide ${suffix}`;
  const other = await publishProduct(page.request, facts);
  await signIn(page, createOperator('catalog editor'));
  await startProduct(page, suffix);
  await publishSummary(page, 'Primeiro resumo em arquivo.');
  // The confirmation waited for the page, its list, and the index of the search.
  expect(await pageFile(address)).toContain('Primeiro resumo em arquivo.');
  expect(await pageFile('/pt/peptides')).toContain(name);
  const reading = `/pt/peptides/texto/e2e-peptide-${suffix}.json`;
  expect(JSON.parse((await pageFile(reading))!)).toMatchObject({
    what: 'Primeiro resumo em arquivo.',
  });
  expect(await pageFile('/pt/busca.json')).toContain(`"${address}"`);
  // 032/FR-004: the other language is another file, with its own index.
  const english = address.replace('/pt/', '/en/');
  expect(await pageFile(english)).toContain('<html lang="en"');
  expect(await pageFile('/en/busca.json')).toContain(`"${english}"`);
  expect(await pageFile('/sitemap.xml')).toContain(address);

  const visitor = await visitorOfFiles(browser);
  await visitor.page.goto(`${site}${address}`);
  await expect(visitor.page.getByTestId('product-summary')).toHaveText('Primeiro resumo em arquivo.');

  // The filters, the views, and their shared addresses are the work of the browser.
  const results = visitor.page.getByRole('region', { name: 'Resultados' });
  const list = visitor.page.locator('[data-board="desktop"]')
    .getByRole('list', { name: 'Peptídeos', exact: true });
  const firstReading = visitor.page.waitForResponse((response) => (
    new URL(response.url()).pathname === reading
  ));
  await visitor.page.goto(`${site}/pt/peptides`);
  await expect(list.getByText(other.name).first()).toBeVisible();
  const search = visitor.page.getByRole('combobox', { name: 'Buscar peptídeo' });
  await search.fill(name);
  await search.press('Enter');
  expect(await (await firstReading).json()).toMatchObject({ what: 'Primeiro resumo em arquivo.' });
  await expect(list.getByText(other.name)).toHaveCount(0);
  await expect(list.getByText(name).first()).toBeVisible();
  expect(new URL(visitor.page.url()).searchParams.get('q')).toBe(name);
  await visitor.page.getByRole('navigation', { name: 'Modo de exibição' })
    .getByRole('link', { name: 'Tabela' }).click();
  await expect(results.getByRole('table')).toBeVisible();
  await visitor.page.reload();
  await expect(results.getByRole('table')).toBeVisible();
  await expect(results.getByText(other.name)).toHaveCount(0);
  await visitor.page.goBack();
  await expect(results.getByRole('table')).toHaveCount(0);

  await visitor.page.goto(`${site}/pt/search?q=${encodeURIComponent(name)}`);
  await visitor.page.getByRole('main').getByRole('link', { name: new RegExp(name, 'u') }).first().click();
  await expect(visitor.page).toHaveURL(`${site}${address}`);
  // The same page in the other language, with the program stopped (AC-001.3).
  await visitor.page.getByTestId('language-selector').getByRole('link', { name: 'EN' }).click();
  await expect(visitor.page).toHaveURL(`${site}${english}`);
  await expect(visitor.page.locator('html')).toHaveAttribute('lang', 'en');
  await visitor.page.getByRole('searchbox', { name: 'Search the catalog' })
    .or(visitor.page.getByRole('combobox', { name: 'Search the catalog' })).first().fill(name);
  await expect(visitor.page.getByRole('option').filter({ hasText: name }).getByRole('link'))
    .toHaveAttribute('href', english);
  const englishReading = visitor.page.waitForResponse((response) => (
    new URL(response.url()).pathname === reading.replace('/pt/', '/en/')
  ));
  await visitor.page.goto(`${site}/en/peptides?q=${encodeURIComponent(name)}`);
  expect(await (await englishReading).json()).toMatchObject({ what: 'EN Primeiro resumo em arquivo.' });
  expect(visitor.missing.filter((asked) => asked !== '/icon.svg')).toEqual([]);

  // A newer version replaces the file, and an archived item leaves no page.
  await publishSummary(page, 'Segundo resumo em arquivo.');
  expect(await pageFile(address)).toContain('Segundo resumo em arquivo.');
  expect(JSON.parse((await pageFile(reading))!)).toMatchObject({
    what: 'Segundo resumo em arquivo.',
  });
  const gone = `/pt/peptides/${other.slug}`;
  expect(await pageFile(gone)).toContain(other.name);
  await other.archive();
  expect(await pageFile(gone)).toBeNull();
  expect(await pageFile(`/pt/peptides/texto/${other.slug}.json`)).toBeNull();
  expect(await pageFile(`/en/peptides/texto/${other.slug}.json`)).toBeNull();
  expect(await pageFile('/pt/peptides')).not.toContain(other.name);
  expect((await page.request.get(`${site}${gone}`)).status()).toBe(404);
  expect((await productOf(page, other.slug)).status()).toBe(404);
  await visitor.close();
});

test('AC-003.1, AC-006.1 the backoffice clears the cache and makes one page or all of them', async ({ page }) => {
  test.setTimeout(300_000);
  const { slug, name } = await publishProduct(page.request, facts);
  const address = `/pt/peptides/${slug}`;
  const summary = async () => JSON.stringify(await (await productOf(page, slug)).json());
  expect(await summary()).toContain('Resumo');
  // A read never waits for a slow store: it answers from the database and leaves the store alone
  // for some seconds (NFR-003). So the test first waits until Redis keeps the answer.
  const redis = new RedisClient(redisUrl);
  try {
    await expect.poll(async () => {
      await summary();
      return (await redis.send('KEYS', [`*${slug}*`]) as string[]).length;
    }, { timeout: 30_000 }).toBeGreaterThan(0);
  } finally {
    redis.close();
  }
  await changeInSecret(slug, 'Gravado sem aviso.');
  // The kept answer comes from Redis, and does not know of the write.
  await expect.poll(summary, { timeout: 30_000 }).not.toContain('Gravado sem aviso.');

  const email = createOperator('catalog editor');
  await signIn(page, email);
  await page.getByRole('link', { name: 'Site', exact: true }).first().click();
  await expect(page.getByRole('heading', { name: 'Site', level: 1 })).toBeVisible();
  await expect(page.getByTestId('site-count')).toHaveText(/^\d+$/u);
  await page.getByRole('button', { name: 'Limpar o cache' }).click();
  await expect(page.getByTestId('site-message')).toContainText('Cache limpo.');
  expect(await summary()).toContain('Gravado sem aviso.');
  expect(await pageFile(address)).not.toContain('Gravado sem aviso.');

  await page.getByLabel('Endereço da página').fill('/nao-existe');
  await page.getByRole('button', { name: 'Gerar página' }).click();
  await expect(page.getByTestId('site-message')).toContainText('Este endereço não tem página.');
  await page.getByLabel('Endereço da página').fill('/pt/peptides');
  await page.getByRole('button', { name: 'Gerar página' }).click();
  await expect(page.getByTestId('site-message')).toHaveText('Página /pt/peptides gerada.');
  expect(await pageFile('/pt/peptides')).toContain(name);

  await page.getByRole('button', { name: 'Gerar tudo' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Gerar tudo' }).click();
  await expect(page.getByTestId('site-message')).toContainText('Geração iniciada.');
  await expect.poll(() => pageFile(address), { timeout: 120_000 }).toContain('Gravado sem aviso.');
  await expect(page.getByTestId('site-last')).toContainText('Última geração', { timeout: 120_000 });
  await expect(page.getByTestId('site-failures')).toContainText('Nenhuma falha');

  // Any other role is refused, on the state and on each action.
  const headers = await operatorSession(page.request, 'affiliate finance');
  const desk = `${api}${operationsPaths.adminSitePages}`;
  expect((await page.request.get(desk, { headers })).status()).toBe(403);
  // eslint-disable-next-line no-restricted-syntax
  for (const data of [{ scope: 'cache' }, { scope: 'all' }, { scope: 'page', path: '/pt/peptides' }]) {
    // eslint-disable-next-line no-await-in-loop
    expect((await page.request.post(desk, { headers, data })).status()).toBe(403);
  }

  const client = await db();
  try {
    // The audit names the operator of each action (AC-003.1).
    const { rows } = await client.query<{ target: string }>(
      `SELECT DISTINCT target FROM audit_events
         WHERE operator_id = (SELECT id::text FROM operators WHERE email = $1) AND result = 'allowed'
           AND (target LIKE 'site-pages:%' OR target = 'read-cache')`,
      [email],
    );
    expect(rows.map(({ target }) => target).sort()).toEqual(
      ['read-cache', 'site-pages:/nao-existe', 'site-pages:/pt/peptides', 'site-pages:all'],
    );
  } finally {
    await client.end();
  }
});

test('AC-006.2, NFR-002 only known public answers enter the cache, and nothing of a person', async ({ page }) => {
  const { slug } = await publishProduct(page.request, facts);
  const email = createOperator('catalog editor');
  await signIn(page, email);
  await productOf(page, slug);
  const list = `${api}${catalogPaths.publicProducts}`;
  await page.request.get(list);
  const redis = new RedisClient(redisUrl);
  try {
    const keys = async () => (await redis.send('KEYS', ['*']) as string[]).sort();
    const before = await keys();
    expect(before.some((key) => key.includes('/v1/public/catalog/products'))).toBe(true);
    await page.request.get(`${list}?invented=${randomUUID()}`);
    await page.request.get(`${list}?type=${randomUUID()}`);
    const after = await keys();
    expect(after.filter((key) => !before.includes(key) && !/^xn:version:/u.test(key))).toEqual([]);
    const values = await Promise.all(after.map((key) => redis.get(key)));
    const kept = `${after.join('\n')}\n${values.join('\n')}`;
    expect(after.every((key) => key.startsWith('xn:'))).toBe(true);
    expect(kept).not.toContain(email);
    expect(kept).not.toMatch(/\/v1\/(?:app|admin|jobs)\//u);
    expect(kept).not.toMatch(/"(?:token|email|password)"/iu);
  } finally {
    redis.close();
  }
});

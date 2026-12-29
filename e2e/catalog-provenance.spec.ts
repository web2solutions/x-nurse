import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import {
  expect, test, type APIRequestContext, type Locator, type Page,
} from '@playwright/test';
import pg from 'pg';
import confirmOfficeWrite from './office-write';
import EngineeringProcess from '../tools/tooling/engineering-process.mjs';
import { db, jobSecret, totp } from './training-support';
import {
  createOperator, operatorPassword, publishProduct, signUpCustomer,
} from './support';
import choose from './choice';
import { origins, ptSite } from './origins';
// eslint-disable-next-line import/no-relative-packages -- isolated browser workspace source
import { productSchema } from '../packages/contracts/src/catalog';

// 003/FR-030, FR-031, AC-006.2, AC-030.1, AC-031.1, AC-031.2: origin, provenance, import runs,
// and the shelf-life publish refusal. Real screens, real API, real Postgres.

const { api, backoffice } = origins;

async function signIn(page: Page, email: string) {
  await page.goto(`${backoffice}/entrar`);
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(operatorPassword);
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page).toHaveURL(/\/painel$/u);
  await page.getByRole('link', { name: 'Peptídeos' }).first().click();
  await expect(page).toHaveURL(/\/farmacologia\/peptideos$/u);
}

async function openFact(page: Page, field: string, label: string) {
  await page.getByTestId(`provenance-fact-${field}`).click();
  await expect(page.getByTestId('product-fact-panel').getByRole('heading')).toContainText(label);
}

class CatalogProductLookup {
  constructor(private readonly page: Page) {}

  async link(slug: string, name: string): Promise<Locator> {
    const client = await db();
    try {
      const { rows } = await client.query<{ id: string }>('SELECT id FROM products WHERE slug = $1', [slug]);
      const [product] = rows;
      if (rows.length !== 1 || !product) {
        throw new Error('Catalog lookup requires exactly one stored product for its slug.');
      }
      const identity = this.page.locator(`a[href="/catalogo/${product.id}"]`);
      return this.page.getByTestId('catalog-table').getByRole('row')
        .filter({ has: identity }).getByRole('link', { name, exact: true });
    } finally {
      await client.end();
    }
  }
}

async function openProduct(page: Page, slug: string, name: string, tab?: string) {
  const search = page.getByLabel('Buscar neste catálogo');
  const listTab = page.getByRole('tab', { name: 'Lista', exact: true });
  if (!await search.isVisible() && await listTab.isVisible()) {
    await listTab.click();
  }
  await expect(search).toBeVisible();
  await search.fill(slug);
  const link = await new CatalogProductLookup(page).link(slug, name);
  await expect(link).toHaveCount(1);
  await link.click();
  await expect(page).toHaveURL(/\/catalogo\/[\w-]+$/u);
  if (tab) {
    await page.getByRole('tab', { name: tab, exact: true }).click();
  }
}

function uncertainPair(left: string, right: string) {
  const [first, second] = left < right ? [left, right] : [right, left];
  return `Par incerto: ${first} e ${second}`;
}

function applySnapshot(
  draft: Record<string, unknown>,
  sourceKey?: string,
  pairs?: { leftSlug: string; rightSlug: string; reason: string }[],
) {
  execFileSync(process.execPath, new EngineeringProcess().cliArguments('e2e/apply-snapshot.mjs'), {
    env: {
      ...process.env,
      SNAPSHOT_DRAFT: JSON.stringify(draft),
      SNAPSHOT_SOURCE: sourceKey ?? '',
      SNAPSHOT_PAIRS: pairs ? JSON.stringify(pairs) : '',
    },
    stdio: 'pipe',
  });
}

function applyGuide(record: Record<string, unknown>) {
  execFileSync(process.execPath, new EngineeringProcess().cliArguments('e2e/guide-attach.mjs'), {
    env: {
      ...process.env,
      GUIDE_ATTACH: JSON.stringify(record),
      GUIDE_ATTACH_ID: randomUUID(),
    },
    stdio: 'pipe',
  });
}

test('AC-006.2 publishing a product with shelf-life text and no days is refused', async ({ page, request }) => {
  test.setTimeout(120_000);
  const product = await publishProduct(request, {
    sealedShelfDays: null, reconstitutedShelfDays: null,
  });
  const headers = {
    'content-type': 'application/json',
    authorization: (await request.post(`${api}/v1/admin/auth/sign-in`, {
      data: { email: createOperator('catalog editor'), password: operatorPassword },
    }).then(async (answer) => `Bearer ${(await answer.json() as { token: string }).token}`)),
  };
  const listed = await request.get(`${api}/v1/admin/catalog/products?type=peptide`, { headers });
  const body = await listed.json() as { products: { id: string; slug: string }[] };
  const row = body.products.find((item) => item.slug === product.slug);
  expect(row).toBeDefined();
  if (row === undefined) {
    throw new Error('published product missing from catalog list');
  }
  const owner = new pg.Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
  await owner.connect();
  try {
    await owner.query(
      `UPDATE products SET guide = $1::jsonb, lifecycle = 'draft', published_at = NULL
        WHERE id = $2`,
      [JSON.stringify({
        scalars: { shelfLife: '2 anos' },
        texts: {},
        reconstitution: [],
        syringe: null,
        protocolTiers: [],
        blendComponents: null,
        gaps: [],
      }), row.id],
    );
  } finally {
    await owner.end();
  }
  const email = createOperator('catalog editor');
  await signIn(page, email);
  await openProduct(page, product.slug, product.name);
  await page.getByRole('button', { name: `Publicar ${product.name}` }).click();
  await page.getByRole('button', { name: 'Publicar no site' }).click();
  // 003/AC-006.2: both the refusal and inline invalid field remain accessible alerts.
  await expect(page.getByRole('alert').filter({ hasText: 'Não publicado. Faltam:' }))
    .toContainText('Validade lacrado (dias)');
  await expect(page.getByLabel('Validade lacrado (dias)', { exact: true }))
    .toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByRole('alert').filter({ hasText: /^Revise este campo\.$/u }))
    .toBeVisible();
  const stored = await db();
  try {
    const refused = await stored.query(
      'SELECT lifecycle, published_at FROM products WHERE id = $1',
      [row.id],
    );
    expect(refused.rows).toEqual([{ lifecycle: 'draft', published_at: null }]);
  } finally {
    await stored.end();
  }
});

test('AC-031.3 a catalog editor cannot open a member account search from the provenance screen', async ({ page, request }) => {
  test.setTimeout(120_000);
  const product = await publishProduct(request, {
    sealedShelfDays: 365, reconstitutedShelfDays: 30,
  });
  const signedIn = page.waitForResponse((response) => (
    new URL(response.url()).pathname === '/v1/admin/auth/sign-in' && response.request().method() === 'POST'
  ));
  await signIn(page, createOperator('catalog editor'));
  const { token } = await (await signedIn).json() as { token: string };
  const headers = { authorization: `Bearer ${token}` };
  const listed = await request.get(`${api}/v1/admin/catalog/products?type=peptide`, { headers });
  const body = await listed.json() as { products: { id: string; slug: string }[] };
  const row = body.products.find((item) => item.slug === product.slug);
  expect(row).toBeDefined();
  if (row === undefined) {
    throw new Error('published product missing from catalog list');
  }
  await openProduct(page, product.slug, product.name, 'Proveniência');
  await expect(page.getByTestId('product-provenance')).toBeVisible();
  // The same credential that can read this product must fail on every member record.
  const provenance = `${api}/v1/admin/catalog/products/${row.id}/provenance`;
  expect((await request.get(provenance, { headers })).status()).toBe(200);
  const records = ['auth/sessions', 'training/history', 'nutrition/diary', 'nutrition/measurements'];
  await Promise.all(records.map(async (path) => {
    const denied = await request.get(`${api}/v1/app/${path}`, { headers });
    expect(denied.status(), path).toBe(401);
  }));
  expect((await request.get(`${api}/v1/admin/accounts`, { headers })).status()).toBe(403);
  const menu = page.getByRole('navigation', { name: 'Principal' });
  await expect(menu.getByRole('link', { name: 'Contas' })).toHaveCount(0);
  // Retain the router index and the in-memory credential while opening a forbidden URL.
  await page.evaluate(() => {
    window.history.replaceState(window.history.state, '', '/contas');
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
  await expect(page.getByTestId('area-denied')).toBeVisible();

  const supportSignIn = await request.post(`${api}/v1/admin/auth/sign-in`, {
    data: { email: createOperator('support'), password: operatorPassword },
  });
  const enroll = await supportSignIn.json() as { status: string; ticket: string; secret: string };
  expect(enroll.status).toBe('enroll');
  const enrolled = await request.post(`${api}/v1/admin/auth/enroll`, {
    data: { ticket: enroll.ticket, code: totp(enroll.secret) },
  });
  expect(enrolled.status()).toBe(200);
  const support = {
    authorization: `Bearer ${(await enrolled.json() as { token: string }).token}`,
  };
  expect((await request.get(provenance, { headers: support })).status()).toBe(403);
  await Promise.all(['import-runs', 'provenance-issues'].map(async (path) => {
    const url = `${api}/v1/admin/catalog/${path}`;
    expect((await request.get(url, { headers })).status(), path).toBe(200);
    expect((await request.get(url, { headers: support })).status(), path).toBe(403);
  }));
});

test('FR-031 support can open a product without a provenance denial', async ({ page, request }) => {
  test.setTimeout(120_000);
  const product = await publishProduct(request, {
    sealedShelfDays: 365, reconstitutedShelfDays: 30,
  });
  const email = createOperator('support');
  await page.goto(`${backoffice}/entrar`);
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(operatorPassword);
  await page.getByRole('button', { name: 'Continuar' }).click();
  // AC-002.2: support has no access to the operator shell before the first enrollment.
  await expect(page.getByRole('heading', { name: 'Ative a verificação em duas etapas' })).toBeVisible();
  await expect(page).toHaveURL(/\/entrar$/u);
  await expect(page.getByTestId('operator-email')).toHaveCount(0);
  await expect(page.getByRole('navigation', { name: 'Principal' })).toHaveCount(0);
  const secret = (await page.getByTestId('totp-secret').textContent())!.trim();
  await page.getByLabel('Código').fill(totp(secret));
  await page.getByRole('button', { name: 'Verificar' }).click();
  await expect(page).toHaveURL(/\/painel$/u);
  await page.getByRole('link', { name: 'Peptídeos' }).first().click();
  await expect(page).toHaveURL(/\/farmacologia\/peptideos$/u);
  await openProduct(page, product.slug, product.name);
  await expect(page.getByRole('heading', { name: product.name })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.getByTestId('product-provenance')).toHaveCount(0);
});

test('AC-031.1 AC-031.2 the editor sees both contributing values and a later confirm keeps the choice', async ({ page }) => {
  test.setTimeout(120_000);
  const suffix = randomUUID().slice(0, 8);
  const slug = `prov-${suffix}`;
  const name = `Provenance ${suffix}`;
  const draft = (productName: string) => ({
    slug,
    name: productName,
    type: 'peptide',
    categorySlug: `prov-cat-${suffix}`,
    categoryNameEn: `Provenance ${suffix}`,
    categoryNamePt: `Proveniência ${suffix}`,
    halfLife: '4.5D',
    primaryRoute: 'IM',
    texts: { summary: { pt: 'Resumo.', en: 'Summary.' } },
  });
  applySnapshot(draft(name));
  applySnapshot(draft('Nome B'), 'src-b');

  const email = createOperator('catalog editor');
  await signIn(page, email);
  await page.getByRole('tab', { name: 'Proveniência', exact: true }).click();
  await expect(page.getByTestId('catalog-open-issues')).toContainText(name);
  await expect(page.getByTestId('catalog-open-issues')).toContainText('Nome');
  await expect(page.getByTestId('catalog-open-issues')).toContainText('em conflito');
  await openProduct(page, slug, name);
  await expect(page.getByTestId('product-origin')).toContainText('cópia importada');
  await expect(page.getByTestId('product-origin')).toContainText(/importado em \d{2}\/\d{2}\/\d{4}/u);
  await page.getByRole('tab', { name: 'Proveniência', exact: true }).click();
  await openFact(page, 'name', 'Nome');
  const values = page.getByTestId('provenance-value');
  await expect(values).toHaveCount(2);
  await expect(page.getByTestId('provenance-open-issues')).toContainText('Dois valores gravados em Nome');
  const original = values.filter({ hasText: name }).filter({ hasText: 'imported-snapshot' });
  const srcBName = values.filter({ hasText: 'Nome B' }).filter({ hasText: 'src-b' });
  await expect(original).toContainText('cópia importada · imported-snapshot ·');
  await expect(srcBName).toContainText('cópia importada · src-b ·');
  await page.getByTestId('language-switch').click();
  await page.getByRole('tab', { name: 'Identity', exact: true }).click();
  await expect(page.getByTestId('product-origin')).toContainText('imported on');
  await page.getByRole('tab', { name: 'Provenance', exact: true }).click();
  await openFact(page, 'name', 'Name');
  await expect(original).toContainText('imported copy · imported-snapshot ·');
  await expect(srcBName).toContainText('imported copy · src-b ·');
  await page.getByTestId('language-switch').click();
  await openFact(page, 'name', 'Nome');
  await expect(srcBName).toContainText('cópia importada · src-b ·');
  await page.getByRole('tab', { name: 'Identidade', exact: true }).click();
  await page.getByLabel('Nome', { exact: true }).fill('Nome rascunho');
  await page.getByRole('tab', { name: 'Proveniência', exact: true }).click();
  await openFact(page, 'name', 'Nome');
  await expect(srcBName.getByRole('button', { name: 'Usar este valor' })).toBeDisabled();
  await page.getByRole('tab', { name: 'Identidade', exact: true }).click();
  await page.getByLabel('Nome', { exact: true }).fill(name);
  await page.getByRole('button', { name: 'Salvar rascunho' }).click();
  await confirmOfficeWrite(page);
  await expect(page.getByText('Tudo salvo.')).toBeVisible();
  await page.getByRole('tab', { name: 'Proveniência', exact: true }).click();
  await openFact(page, 'name', 'Nome');
  await expect(srcBName.getByRole('button', { name: 'Usar este valor' })).toBeEnabled();
  await srcBName.getByRole('button', { name: 'Usar este valor' }).click();
  await page.getByRole('button', { name: 'Confirmar o valor' }).click();
  await expect(srcBName).toContainText('confirmado');
  await expect(values.filter({ hasText: 'imported-snapshot' }).filter({ hasText: 'Nome:' }))
    .toContainText('outra fonte');
  await expect(page.getByRole('heading', { name: 'Nome B', exact: true })).toBeVisible();
  await page.getByRole('tab', { name: 'Identidade', exact: true }).click();
  await expect(page.getByLabel('Nome', { exact: true })).toHaveValue('Nome B');
});

test('AC-031.2 a later import writes new evidence and keeps the confirmed choice', async ({ page }) => {
  test.setTimeout(120_000);
  const suffix = randomUUID().slice(0, 8);
  const slug = `reimp-${suffix}`;
  const name = `Reimport ${suffix}`;
  const draft = (productName: string) => ({
    slug,
    name: productName,
    type: 'peptide',
    categorySlug: `reimp-cat-${suffix}`,
    categoryNameEn: `Reimport ${suffix}`,
    categoryNamePt: `Reimportação ${suffix}`,
    halfLife: '4.5D',
    primaryRoute: 'IM',
    texts: { summary: { pt: 'Resumo.', en: 'Summary.' } },
  });
  applySnapshot(draft(name));
  applySnapshot(draft('Nome B'), 'src-b');

  const email = createOperator('catalog editor');
  await signIn(page, email);
  await openProduct(page, slug, name, 'Proveniência');
  await openFact(page, 'name', 'Nome');
  const srcBName = page.getByTestId('provenance-value')
    .filter({ hasText: 'Nome: Nome B' }).filter({ hasText: 'src-b' });
  await srcBName.getByRole('button', { name: 'Usar este valor' }).click();
  await page.getByRole('button', { name: 'Confirmar o valor' }).click();
  await expect(srcBName).toContainText('confirmado');

  applySnapshot(draft('Nome C'), 'src-c');
  await page.getByRole('link', { name: 'Peptídeos' }).first().click();
  await openProduct(page, slug, 'Nome B', 'Proveniência');
  await openFact(page, 'name', 'Nome');
  await expect(page.getByTestId('provenance-value').filter({ hasText: `Nome: ${name}` })
    .filter({ hasText: 'imported-snapshot' })).toContainText('outra fonte');
  await expect(page.getByTestId('provenance-value').filter({ hasText: 'Nome: Nome B' })
    .filter({ hasText: 'src-b' })).toContainText('confirmado');
  await expect(page.getByTestId('provenance-value').filter({ hasText: 'Nome: Nome C' })
    .filter({ hasText: 'src-c' })).toContainText('outra fonte');
  await page.getByRole('tab', { name: 'Identidade', exact: true }).click();
  await expect(page.getByLabel('Nome', { exact: true })).toHaveValue('Nome B');
});

test('AC-031.1 a missing imported field is listed as a gap', async ({ page }) => {
  test.setTimeout(120_000);
  const suffix = randomUUID().slice(0, 8);
  const slug = `gap-${suffix}`;
  const name = `Gap ${suffix}`;
  applySnapshot({
    slug,
    name,
    type: 'peptide',
    categorySlug: `gap-cat-${suffix}`,
    categoryNameEn: `Gap ${suffix}`,
    categoryNamePt: `Lacuna ${suffix}`,
    primaryRoute: 'IM',
    texts: { summary: { pt: 'Resumo.', en: 'Summary.' } },
  });
  const email = createOperator('catalog editor');
  await signIn(page, email);
  await openProduct(page, slug, name, 'Proveniência');
  await expect(page.getByTestId('provenance-open-issues')).toContainText('Falta a meia-vida');
  await openFact(page, 'halfLife', 'Meia-vida');
  await expect(page.getByTestId('product-fact-panel')).toContainText('sem dado');
});

test('FR-031 the catalog lists an open identity pair and a distinct half-life is not a conflict', async ({ page }) => {
  test.setTimeout(120_000);
  const suffix = randomUUID().slice(0, 8);
  const slug = `pair-${suffix}`;
  const name = `Pair ${suffix}`;
  applySnapshot({
    slug,
    name,
    type: 'peptide',
    categorySlug: `pair-cat-${suffix}`,
    categoryNameEn: `Pair ${suffix}`,
    categoryNamePt: `Par ${suffix}`,
    halfLife: '48–60HR (plasma); ~184D (adipose)',
    primaryRoute: 'IM',
    texts: { summary: { pt: 'Resumo.', en: 'Summary.' } },
    contributions: [{
      field: 'halfLife',
      value: '48–60HR (plasma); ~184D (adipose)',
      class: 'pubchem',
      sourceKey: 'pubchem-cid',
      citationCid: '5994',
    }, {
      field: 'halfLife',
      value: '48–60HR (plasma); ~184D (adipose)',
      class: 'publication',
      sourceKey: 'pmid-1',
      citationTitle: 'Half-life study',
      citationJournal: 'Journal',
      citationYear: 2020,
      citationPublicId: 'pmid-1',
    }],
  }, undefined, [{
    leftSlug: slug,
    rightSlug: `other-${suffix}`,
    reason: 'no shared chemical key',
  }]);
  const email = createOperator('catalog editor');
  await signIn(page, email);
  await page.getByRole('tab', { name: 'Proveniência', exact: true }).click();
  await expect(page.getByTestId('catalog-open-issues'))
    .toContainText(uncertainPair(slug, `other-${suffix}`));
  await openProduct(page, slug, name, 'Proveniência');
  await openFact(page, 'halfLife', 'Meia-vida');
  await expect(page.getByTestId('product-fact-panel')).toContainText('fatos distintos');
  await expect(page.getByTestId('provenance-open-issues')).not.toContainText('Dois valores gravados em Meia-vida');
  await expect(page.getByTestId('product-provenance')).toContainText('CID 5994');
  await expect(page.getByTestId('product-provenance')).toContainText('Half-life study');
  await expect(page.getByTestId('product-provenance')).toContainText('Journal');
  await expect(page.getByTestId('product-provenance')).toContainText('2020');
  await expect(page.getByTestId('product-provenance')).toContainText('pmid-1');
  await expect(page.getByTestId('provenance-open-issues'))
    .toContainText(uncertainPair(slug, `other-${suffix}`));
});

// 009/AC-022.3: preserve this existing browser identity while proving the import-run tab.
test('AC-030.1 FR-030 the catalog lists import runs for a catalog editor', async ({ page }) => {
  test.setTimeout(120_000);
  const suffix = randomUUID().slice(0, 8);
  applySnapshot({
    slug: `run-${suffix}`,
    name: `Run ${suffix}`,
    type: 'peptide',
    categorySlug: `run-cat-${suffix}`,
    categoryNameEn: `Run ${suffix}`,
    categoryNamePt: `Corrida ${suffix}`,
    halfLife: '4.5D',
    primaryRoute: 'IM',
    texts: { summary: { pt: 'Resumo.', en: 'Summary.' } },
  });
  const email = createOperator('catalog editor');
  await signIn(page, email);
  await page.getByRole('tab', { name: 'Importações', exact: true }).click();
  await expect(page.getByTestId('import-runs')).toContainText('Concluída');
  await expect(page.getByTestId('import-runs')).toContainText('1 criados');
});

test('AC-031.1 a description conflict is listed in the catalog queue and on the product', async ({ page }) => {
  test.setTimeout(120_000);
  const suffix = randomUUID().slice(0, 8);
  const slug = `desc-${suffix}`;
  const name = `Description ${suffix}`;
  const draft = (descriptionPt: string) => ({
    slug,
    name,
    type: 'peptide',
    categorySlug: `desc-cat-${suffix}`,
    categoryNameEn: `Description ${suffix}`,
    categoryNamePt: `Descrição ${suffix}`,
    halfLife: '4.5D',
    primaryRoute: 'IM',
    texts: {
      summary: { pt: 'Resumo.', en: 'Summary.' },
      description: { pt: descriptionPt, en: 'Description.' },
    },
  });
  applySnapshot(draft('Descrição A.'));
  applySnapshot(draft('Descrição B.'), 'src-b');
  const email = createOperator('catalog editor');
  await signIn(page, email);
  await page.getByRole('tab', { name: 'Proveniência', exact: true }).click();
  await expect(page.getByTestId('catalog-open-issues')).toContainText(name);
  await expect(page.getByTestId('catalog-open-issues')).toContainText('Descrição em português');
  await openProduct(page, slug, name, 'Proveniência');
  await expect(page.getByTestId('provenance-open-issues')).toContainText('Dois valores gravados em Descrição em português');
  await openFact(page, 'description.pt', 'Descrição em português');
  await expect(page.getByTestId('provenance-value').filter({ hasText: 'Descrição em português:' }))
    .toHaveCount(2);
});

test('AC-031.1 a padded summary is the chosen working text', async ({ page }) => {
  test.setTimeout(120_000);
  const suffix = randomUUID().slice(0, 8);
  const slug = `pad-${suffix}`;
  const name = `Padded ${suffix}`;
  applySnapshot({
    slug,
    name,
    type: 'peptide',
    categorySlug: `pad-cat-${suffix}`,
    categoryNameEn: `Padded ${suffix}`,
    categoryNamePt: `Espaço ${suffix}`,
    halfLife: '  4.5D  ',
    primaryRoute: '  IM  ',
    texts: { summary: { pt: '  Resumo com espaço.  ', en: '  Padded summary.  ' } },
  });
  const email = createOperator('catalog editor');
  await signIn(page, email);
  await openProduct(page, slug, name, 'Proveniência');
  await openFact(page, 'summary.pt', 'Resumo em português');
  const summary = page.getByTestId('provenance-value')
    .filter({ hasText: 'Resumo em português: Resumo com espaço.' });
  await expect(summary).toHaveCount(1);
  await expect(summary.locator('p').first()).toHaveText('Resumo em português: Resumo com espaço.');
  await expect(summary).toContainText('em uso');
  await openFact(page, 'halfLife', 'Meia-vida');
  const halfLife = page.getByTestId('provenance-value')
    .filter({ hasText: 'Meia-vida: 4.5D' });
  await expect(halfLife).toHaveCount(1);
  await expect(halfLife.locator('p').first()).toHaveText('Meia-vida: 4.5D');
  await expect(halfLife).toContainText('em uso');
});

test('FR-031 a reserved guide source key does not create a product', async ({ page }) => {
  test.setTimeout(120_000);
  const suffix = randomUUID().slice(0, 8);
  const slug = `reserved-${suffix}`;
  applySnapshot({
    slug,
    name: `Reserved ${suffix}`,
    type: 'peptide',
    categorySlug: `reserved-cat-${suffix}`,
    categoryNameEn: `Reserved ${suffix}`,
    categoryNamePt: `Reservado ${suffix}`,
    halfLife: '4.5D',
    primaryRoute: 'IM',
    texts: { summary: { pt: 'Resumo.', en: 'Summary.' } },
  }, 'imported-guide');
  const owner = new pg.Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
  await owner.connect();
  try {
    const found = await owner.query('SELECT id FROM products WHERE slug = $1', [slug]);
    expect(found.rowCount).toBe(0);
  } finally {
    await owner.end();
  }
  const email = createOperator('catalog editor');
  await signIn(page, email);
  await page.getByLabel('Buscar neste catálogo').fill(slug);
  await expect(page.getByTestId('catalog-table').getByRole('link', { name: `Reserved ${suffix}` }))
    .toHaveCount(0);
});

test('FR-031 an identity pair stays listed after the product slug changes', async ({ page }) => {
  test.setTimeout(120_000);
  const suffix = randomUUID().slice(0, 8);
  const slug = `rename-${suffix}`;
  const nextSlug = `renamed-${suffix}`;
  const name = `Rename ${suffix}`;
  applySnapshot({
    slug,
    name,
    type: 'peptide',
    categorySlug: `rename-cat-${suffix}`,
    categoryNameEn: `Rename ${suffix}`,
    categoryNamePt: `Renome ${suffix}`,
    halfLife: '4.5D',
    primaryRoute: 'IM',
    texts: { summary: { pt: 'Resumo.', en: 'Summary.' } },
  }, undefined, [{
    leftSlug: slug,
    rightSlug: `other-${suffix}`,
    reason: 'no shared chemical key',
  }]);
  const email = createOperator('catalog editor');
  await signIn(page, email);
  await openProduct(page, slug, name);
  await expect(page.locator('input[name="slug"]')).toHaveValue(slug);
  await page.locator('input[name="slug"]').fill(nextSlug);
  await expect(page.locator('input[name="slug"]')).toHaveValue(nextSlug);
  await page.getByRole('button', { name: 'Salvar rascunho' }).click();
  await confirmOfficeWrite(page);
  await expect(page.getByText('Tudo salvo.')).toBeVisible();
  await expect(page.locator('input[name="slug"]')).toHaveValue(nextSlug);
  await page.getByRole('link', { name: 'Peptídeos' }).first().click();
  await page.getByRole('tab', { name: 'Proveniência', exact: true }).click();
  await expect(page.getByTestId('catalog-open-issues'))
    .toContainText(uncertainPair(nextSlug, `other-${suffix}`));
  await expect(page.getByTestId('catalog-open-issues'))
    .not.toContainText(uncertainPair(slug, `other-${suffix}`));
});

test('AC-031.1 confirming an overlong stored summary is refused on the product screen', async ({ page }) => {
  test.setTimeout(120_000);
  const suffix = randomUUID().slice(0, 8);
  const slug = `long-${suffix}`;
  const name = `Long ${suffix}`;
  applySnapshot({
    slug,
    name,
    type: 'peptide',
    categorySlug: `long-cat-${suffix}`,
    categoryNameEn: `Long ${suffix}`,
    categoryNamePt: `Longo ${suffix}`,
    halfLife: '4.5D',
    primaryRoute: 'IM',
    texts: { summary: { pt: 'Resumo.', en: 'Summary.' } },
  });
  const owner = new pg.Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
  await owner.connect();
  try {
    const found = await owner.query('SELECT id FROM products WHERE slug = $1', [slug]);
    const productId = found.rows[0]?.id as string | undefined;
    if (productId === undefined) {
      throw new Error('imported product missing');
    }
    await owner.query(
      `INSERT INTO product_field_values
         (id, product_id, field, value, class, source_key, imported_at, chosen, confirmed,
          fact_kind, revision)
       VALUES
         ($1, $2, 'summary.pt', $3, 'x-synth', 'imported-guide', now(), false, false,
          'summary.pt', 1)`,
      [randomUUID(), productId, 'a'.repeat(20_001)],
    );
  } finally {
    await owner.end();
  }
  const email = createOperator('catalog editor');
  await signIn(page, email);
  await openProduct(page, slug, name, 'Proveniência');
  await openFact(page, 'summary.pt', 'Resumo em português');
  const overlong = page.getByTestId('provenance-value').filter({ hasText: 'imported-guide' });
  await overlong.getByRole('button', { name: 'Usar este valor' }).click();
  await page.getByRole('button', { name: 'Confirmar o valor' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Revise os campos destacados.' }))
    .toHaveText('Revise os campos destacados.');
  await page.getByRole('tab', { name: 'Textos', exact: true }).click();
  await expect(page.getByLabel('Resumo (PT)')).toHaveValue('Resumo.');
});

test('FR-006 unsaved guide text stays after the interface language changes', async ({ page }) => {
  test.setTimeout(120_000);
  const suffix = randomUUID().slice(0, 8);
  const slug = `lang-${suffix}`;
  const name = `Lang ${suffix}`;
  applySnapshot({
    slug,
    name,
    type: 'peptide',
    categorySlug: `lang-cat-${suffix}`,
    categoryNameEn: `Lang ${suffix}`,
    categoryNamePt: `Idioma ${suffix}`,
    halfLife: '4.5D',
    primaryRoute: 'IM',
    texts: { summary: { pt: 'Resumo.', en: 'Summary.' } },
  });
  const email = createOperator('catalog editor');
  await signIn(page, email);
  await openProduct(page, slug, name, 'Guia');
  await page.getByTestId('guide-tab-risks').click();
  await page.getByLabel('Riscos (PT)').fill('Rascunho de idioma.');
  await expect(page.getByTestId('editor-state')).toContainText('Alterações não salvas.');
  await page.getByTestId('language-switch').click();
  await expect(page.getByTestId('editor-state')).toContainText('Unsaved changes.');
  await expect(page.getByLabel('Risks (PT)')).toHaveValue('Rascunho de idioma.');
});

test('AC-031.1 a later overlong guide summary stays off the public page', async ({ page }) => {
  test.setTimeout(120_000);
  const suffix = randomUUID().slice(0, 8);
  const slug = `over-${suffix}`;
  const name = `Overlong ${suffix}`;
  const kept = 'Resumo guardado.';
  applySnapshot({
    slug,
    name,
    type: 'peptide',
    categorySlug: `over-cat-${suffix}`,
    categoryNameEn: `Overlong ${suffix}`,
    categoryNamePt: `Overlong ${suffix}`,
    halfLife: '4.5D',
    primaryRoute: 'IM',
    texts: { summary: { pt: kept, en: 'Kept summary.' } },
  });
  applyGuide({
    slug,
    name,
    published: true,
    category: {
      slug: `over-cat-${suffix}`,
      nameEn: `Overlong ${suffix}`,
      namePt: `Overlong ${suffix}`,
      color: null,
    },
    document: {
      scalars: { halfLife: '4.5D', primaryRoute: 'IM' },
      texts: {
        summary: { pt: 'a'.repeat(20_001), en: 'Guide summary.' },
        description: { pt: 'Descrição guia.', en: 'Guide description.' },
      },
      reconstitution: null,
      syringe: null,
      protocolTiers: null,
      blendComponents: null,
      gaps: ['protocolTiers'],
    },
    facts: {
      evidenceGrade: null,
      safetyGrade: null,
      regulatoryStatus: null,
      halfLife: '4.5D',
      vialSize: null,
      commonDose: null,
      primaryRoute: 'IM',
      storageTemperature: null,
      needsRefrigeration: false,
      sealedShelfDays: null,
      reconstitutedShelfDays: null,
    },
    referenceUnitPriceUsd: null,
    secondReferenceUnitPriceUsd: null,
  });
  await page.goto(`${ptSite(origins.site, '/peptideos')}/${slug}`);
  await expect(page.getByTestId('product-summary')).toContainText(kept);
  await expect(page.getByTestId('product-summary')).not.toContainText('a'.repeat(40));
  await expect(page.locator('body')).not.toContainText('a'.repeat(80));
});

test('AC-031.1 a later omitted guide summary stays on the public page', async ({ page }) => {
  test.setTimeout(120_000);
  const suffix = randomUUID().slice(0, 8);
  const slug = `omit-${suffix}`;
  const name = `Omit ${suffix}`;
  const kept = 'Resumo guardado.';
  applySnapshot({
    slug,
    name,
    type: 'peptide',
    categorySlug: `omit-cat-${suffix}`,
    categoryNameEn: `Omit ${suffix}`,
    categoryNamePt: `Omit ${suffix}`,
    halfLife: '4.5D',
    primaryRoute: 'IM',
    texts: { summary: { pt: kept, en: 'Kept summary.' } },
  });
  const guide = {
    slug,
    name,
    published: true,
    category: {
      slug: `omit-cat-${suffix}`,
      nameEn: `Omit ${suffix}`,
      namePt: `Omit ${suffix}`,
      color: null,
    },
    document: {
      scalars: { halfLife: '4.5D', primaryRoute: 'IM' },
      texts: {
        summary: { pt: kept, en: 'Kept summary.' },
        description: { pt: 'Descrição guia.', en: 'Guide description.' },
      },
      reconstitution: null,
      syringe: null,
      protocolTiers: null,
      blendComponents: null,
      gaps: ['protocolTiers'],
    },
    facts: {
      evidenceGrade: null,
      safetyGrade: null,
      regulatoryStatus: null,
      halfLife: '4.5D',
      vialSize: null,
      commonDose: null,
      primaryRoute: 'IM',
      storageTemperature: null,
      needsRefrigeration: false,
      sealedShelfDays: null,
      reconstitutedShelfDays: null,
    },
    referenceUnitPriceUsd: null,
    secondReferenceUnitPriceUsd: null,
  };
  applyGuide(guide);
  applyGuide({
    ...guide,
    document: {
      ...guide.document,
      texts: {
        ...guide.document.texts,
        summary: { pt: null, en: 'Kept summary.' },
      },
    },
  });
  await page.goto(`${ptSite(origins.site, '/peptideos')}/${slug}`);
  await expect(page.getByTestId('product-summary')).toContainText(kept);
});

test('AC-031.1 a disputed summary stays off the public page until it is confirmed', async ({ page }) => {
  test.setTimeout(120_000);
  const suffix = randomUUID().slice(0, 8);
  const slug = `hold-${suffix}`;
  const name = `Hold ${suffix}`;
  applySnapshot({
    slug,
    name,
    type: 'peptide',
    categorySlug: `hold-cat-${suffix}`,
    categoryNameEn: `Hold ${suffix}`,
    categoryNamePt: `Hold ${suffix}`,
    halfLife: '4.5D',
    primaryRoute: 'IM',
    texts: {},
    contributions: [{
      field: 'summary.pt',
      value: 'Resumo A.',
      class: 'catalog',
      sourceKey: 'src-summary-a',
    }, {
      field: 'summary.pt',
      value: 'Resumo B.',
      class: 'catalog',
      sourceKey: 'src-summary-b',
    }, {
      field: 'summary.en',
      value: 'Summary A.',
      class: 'catalog',
      sourceKey: 'src-summary-en-a',
    }, {
      field: 'summary.en',
      value: 'Summary B.',
      class: 'catalog',
      sourceKey: 'src-summary-en-b',
    }],
  });
  applyGuide({
    slug,
    name,
    published: true,
    category: {
      slug: `hold-cat-${suffix}`,
      nameEn: `Hold ${suffix}`,
      namePt: `Hold ${suffix}`,
      color: null,
    },
    document: {
      scalars: { halfLife: '4.5D', primaryRoute: 'IM' },
      texts: {
        summary: { pt: 'Resumo guia.', en: 'Guide summary.' },
        description: { pt: 'Descrição guia.', en: 'Guide description.' },
      },
      reconstitution: null,
      syringe: null,
      protocolTiers: null,
      blendComponents: null,
      gaps: ['protocolTiers'],
    },
    facts: {
      evidenceGrade: null,
      safetyGrade: null,
      regulatoryStatus: null,
      halfLife: '4.5D',
      vialSize: null,
      commonDose: null,
      primaryRoute: 'IM',
      storageTemperature: null,
      needsRefrigeration: false,
      sealedShelfDays: null,
      reconstitutedShelfDays: null,
    },
    referenceUnitPriceUsd: null,
    secondReferenceUnitPriceUsd: null,
  });
  await page.goto(`${ptSite(origins.site, '/peptideos')}/${slug}`);
  await expect(page.getByRole('heading', { name })).toBeVisible();
  await expect(page.getByTestId('product-summary')).toHaveCount(0);
  await expect(page.locator('body')).not.toContainText('Resumo A.');
  await expect(page.locator('body')).not.toContainText('Resumo B.');
  await expect(page.locator('body')).not.toContainText('Resumo guia.');
  await expect(page.locator('body')).not.toContainText('Summary A.');
  await expect(page.locator('body')).not.toContainText('Summary B.');
  await expect(page.locator('body')).not.toContainText('Guide summary.');
});

test('AC-031.1 a later omitted guide half-life keeps the distinct working value', async ({ page }) => {
  test.setTimeout(120_000);
  const suffix = randomUUID().slice(0, 8);
  const slug = `omit-hl-${suffix}`;
  const name = `Omit Half ${suffix}`;
  const combined = '48–60HR (plasma); ~184D (adipose)';
  applySnapshot({
    slug,
    name,
    type: 'peptide',
    categorySlug: `omit-hl-cat-${suffix}`,
    categoryNameEn: `Omit Half ${suffix}`,
    categoryNamePt: `Omit Half ${suffix}`,
    halfLife: combined,
    primaryRoute: 'IM',
    texts: { summary: { pt: 'Resumo.', en: 'Summary.' } },
  });
  const guide = {
    slug,
    name,
    published: true,
    category: {
      slug: `omit-hl-cat-${suffix}`,
      nameEn: `Omit Half ${suffix}`,
      namePt: `Omit Half ${suffix}`,
      color: null,
    },
    document: {
      scalars: { halfLife: '9D', primaryRoute: 'IM' },
      texts: {
        summary: { pt: 'Resumo.', en: 'Summary.' },
        description: { pt: 'Descrição guia.', en: 'Guide description.' },
      },
      reconstitution: null,
      syringe: null,
      protocolTiers: null,
      blendComponents: null,
      gaps: ['protocolTiers'],
    },
    facts: {
      evidenceGrade: null,
      safetyGrade: null,
      regulatoryStatus: null,
      halfLife: '9D',
      vialSize: null,
      commonDose: null,
      primaryRoute: 'IM',
      storageTemperature: null,
      needsRefrigeration: false,
      sealedShelfDays: null,
      reconstitutedShelfDays: null,
    },
    referenceUnitPriceUsd: null,
    secondReferenceUnitPriceUsd: null,
  };
  applyGuide(guide);
  applyGuide({
    ...guide,
    document: {
      ...guide.document,
      scalars: { halfLife: null, primaryRoute: 'IM' },
    },
    facts: { ...guide.facts, halfLife: null },
  });
  const email = createOperator('catalog editor');
  await signIn(page, email);
  await openProduct(page, slug, name, 'Proveniência');
  await openFact(page, 'halfLife', 'Meia-vida');
  await expect(page.getByTestId('product-fact-panel')).toContainText('fatos distintos');
  await expect(page.getByTestId('product-fact-panel')).toContainText(combined);
  await page.goto(`${ptSite(origins.site, '/peptideos')}/${slug}`);
  await expect(page.getByRole('heading', { name })).toBeVisible();
  await expect(page.locator('body')).toContainText(combined);
});

test('003/FR-006 a saved operator edit survives a new snapshot of that product', async ({ page }) => {
  const suffix = randomUUID().slice(0, 8);
  const draft = {
    slug: `operator-edit-${suffix}`,
    name: `Imported ${suffix}`,
    type: 'peptide',
    categorySlug: `cat-${suffix}`,
    categoryNameEn: `Category ${suffix}`,
    categoryNamePt: `Categoria ${suffix}`,
    texts: { summary: { pt: 'Resumo.', en: 'Summary.' } },
  };
  applySnapshot(draft);
  await signIn(page, createOperator('catalog editor'));
  await openProduct(page, draft.slug, draft.name);
  const edited = `Revisado ${suffix}`;
  await page.getByLabel('Nome', { exact: true }).fill(edited);
  await page.getByRole('button', { name: 'Salvar rascunho' }).click();
  await confirmOfficeWrite(page);
  await expect(page.getByText('Tudo salvo.')).toBeVisible();
  applySnapshot({ ...draft, name: `Changed ${suffix}` });
  await page.getByRole('link', { name: 'Peptídeos' }).first().click();
  await openProduct(page, draft.slug, edited);
  await expect(page.getByLabel('Nome', { exact: true })).toHaveValue(edited);
});

test('003/AC-008.1 archive keeps existing stock and removes the product from new items', async ({
  browser, page, request,
}) => {
  test.setTimeout(150_000);
  const shelf = { sealedShelfDays: 365, reconstitutedShelfDays: 60 };
  const product = await publishProduct(request, shelf);
  const other = await publishProduct(request, shelf);
  const customer = await browser.newPage();
  try {
    await signUpCustomer(customer, request);
    await customer.getByRole('link', { name: 'Estoque' }).first().click();
    const add = customer.getByRole('button', { name: 'Adicionar item' });
    await add.click();
    await choose(customer.getByLabel('Produto'), { label: product.name });
    await customer.getByLabel('Quantidade total (mg)').fill('10');
    await choose(customer.getByLabel('Protocolo'), 'ad-hoc');
    await customer.getByRole('button', { name: 'Salvar item' }).click();
    const row = customer.getByTestId('inventory-row').filter({ hasText: product.name });
    await expect(row.getByTestId('remaining')).toHaveText('10 mg de 10 mg');

    await signIn(page, createOperator('catalog editor'));
    await openProduct(page, product.slug, product.name);
    await page.getByRole('button', { name: `Arquivar ${product.name}` }).click();
    const dialog = page.getByRole('dialog', { name: 'Arquivar este produto?' });
    const confirm = dialog.getByRole('button', { name: 'Arquivar' });
    await expect(confirm).toBeDisabled();
    await dialog.getByRole('textbox').fill(other.name);
    await expect(confirm).toBeDisabled();
    await dialog.getByRole('textbox').fill(product.name);
    await expect(confirm).toBeEnabled();
    await dialog.getByRole('button', { name: 'Cancelar' }).click();
    await page.getByRole('button', { name: `Arquivar ${product.name}` }).click();
    await expect(dialog.getByRole('textbox')).toHaveValue('');
    await dialog.getByRole('textbox').fill(product.name);
    await confirm.click();
    await expect(page.getByTestId('product-status')).toHaveText('Arquivado');

    await customer.reload();
    await expect(row.getByTestId('remaining')).toHaveText('10 mg de 10 mg');
    await add.click();
    await customer.getByLabel('Produto').click();
    const list = customer.getByRole('listbox');
    await expect(list.getByRole('option', { name: other.name, exact: true })).toBeVisible();
    await expect(list.getByRole('option', { name: product.name, exact: true })).toHaveCount(0);
  } finally {
    await customer.close();
    await other.archive();
  }
});

async function waitForFirstPublication(page: Page, request: APIRequestContext) {
  const notice = page.getByRole('status').filter({ hasText: 'Publicado como versão 1' });
  const pending = page.getByTestId('site-refresh-pending');
  await expect(notice.or(pending)).toBeVisible();
  if (await pending.isVisible()) {
    const sweep = await request.post(`${api}/v1/jobs/site-refresh`, {
      headers: { authorization: `Bearer ${jobSecret}` },
    });
    expect(sweep.status()).toBe(200);
  }
}

test('003/AC-006.2 seed keeps its published half-life until an audited retry', async ({ page, request, browser }) => {
  test.setTimeout(120_000);
  const suffix = randomUUID().slice(0, 8);
  const seed = {
    slug: `half-life-${suffix}`,
    name: `Imported ${suffix}`,
    type: 'peptide',
    halfLife: '4 horas',
    categorySlug: `cat-${suffix}`,
    categoryNameEn: `Category ${suffix}`,
    categoryNamePt: `Categoria ${suffix}`,
    texts: { summary: { pt: 'Resumo.', en: 'Summary.' } },
  };
  applySnapshot(seed);
  await signIn(page, createOperator('catalog editor'));
  await openProduct(page, seed.slug, seed.name);
  const id = new URL(page.url()).pathname.split('/').at(-1);
  const target = `product:${id}:publication:1`;
  const client = await db();
  const visitor = await browser.newPage();
  const checkPublic = async (halfLife: string) => {
    const response = await request.get(`${api}/v1/public/catalog/products/${seed.slug}`);
    expect(response.status()).toBe(200);
    expect(await response.json()).toMatchObject({ facts: { halfLife } });
    await visitor.goto(`${ptSite(origins.site, '/peptideos')}/${seed.slug}`);
    await expect(visitor.getByText(halfLife, { exact: true }).first()).toBeVisible();
  };
  const versions = async () => (await client.query("SELECT version FROM publications WHERE entry_id = $1 AND kind = 'product'", [id])).rows;
  const changes = async () => (await client.query(
    `SELECT before_values::jsonb AS previous, after_values::jsonb AS updated
     FROM audit_events WHERE target = $1 AND action = 'catalog:write' AND result = 'allowed'`,
    [target],
  )).rows;
  const publish = async () => {
    await page.getByRole('button', { name: 'Publicar' }).click();
    const response = page.waitForResponse((r) => (
      new URL(r.url()).pathname === `/v1/admin/catalog/products/${id}/publish` && r.request().method() === 'POST'
    ));
    await page.getByRole('button', { name: 'Publicar no site' }).click();
    return response;
  };
  try {
    expect(await versions()).toEqual([]);
    await checkPublic(seed.halfLife);
    await page.getByRole('tab', { name: 'Frasco, reconstituição e dose', exact: true }).click();
    await page.getByLabel('Meia-vida').fill('8 horas');
    await page.getByRole('button', { name: 'Salvar rascunho' }).click();
    await confirmOfficeWrite(page);
    await expect(page.getByText('Tudo salvo.')).toBeVisible();
    await page.getByRole('link', { name: 'Peptídeos' }).first().click();
    await openProduct(page, seed.slug, seed.name);
    await page.getByRole('tab', { name: 'Frasco, reconstituição e dose', exact: true }).click();
    await expect(page.getByLabel('Meia-vida')).toHaveValue('8 horas');
    await checkPublic(seed.halfLife);

    // Refuse just this seed's change record, leaving the access audit and other tests alone.
    const { rows: [ddl] } = await client.query<{ reject: string; restore: string }>(
      `SELECT format('ALTER TABLE audit_events ADD CONSTRAINT %I CHECK (target <> %L) NOT VALID',
                     $1::text, $2::text) AS reject,
              format('ALTER TABLE audit_events DROP CONSTRAINT %I', $1::text) AS restore`,
      [`block_change_${suffix}`, target],
    );
    await client.query(ddl.reject);
    try {
      expect((await publish()).status()).toBe(500);
    } finally {
      await client.query(ddl.restore);
    }
    expect(await versions()).toEqual([]);
    expect(await changes()).toEqual([]);
    await checkPublic(seed.halfLife);
    await page.getByRole('link', { name: 'Peptídeos' }).first().click();
    await openProduct(page, seed.slug, seed.name);
    await page.getByRole('tab', { name: 'Frasco, reconstituição e dose', exact: true }).click();
    await expect(page.getByLabel('Meia-vida')).toHaveValue('8 horas');
    expect((await publish()).ok()).toBe(true);
    await waitForFirstPublication(page, request);
    await checkPublic('8 horas');
    expect(await versions()).toEqual([{ version: 1 }]);
    expect(await changes()).toEqual([
      { previous: { halfLife: seed.halfLife }, updated: { halfLife: '8 horas' } },
    ]);
  } finally {
    await visitor.close();
    await client.end();
  }
});

test('003/AC-006.2 clearing an imported half-life removes the old chart only after publication', async ({ page, request, browser }) => {
  test.setTimeout(120_000);
  const suffix = randomUUID().slice(0, 8);
  const slug = `guide-half-life-${suffix}`;
  const name = `Guide ${suffix}`;
  applyGuide({
    slug,
    name,
    published: true,
    category: {
      slug: `cat-${suffix}`, nameEn: `Category ${suffix}`, namePt: `Categoria ${suffix}`, color: null,
    },
    document: {
      scalars: { halfLife: '4 horas', molarMass: 240 },
      texts: { summary: { pt: 'Resumo do guia.', en: 'Guide summary.' } },
      reconstitution: null,
      syringe: null,
      protocolTiers: [{ name: 'Registro', frequency: 'uma vez ao dia' }],
      blendComponents: null,
      gaps: [],
    },
    facts: {
      evidenceGrade: null,
      safetyGrade: null,
      regulatoryStatus: null,
      halfLife: '4 horas',
      vialSize: null,
      commonDose: null,
      primaryRoute: null,
      storageTemperature: null,
      needsRefrigeration: false,
      sealedShelfDays: null,
      reconstitutedShelfDays: null,
    },
    referenceUnitPriceUsd: null,
    secondReferenceUnitPriceUsd: null,
  });
  const visitor = await browser.newPage();
  const client = await db();
  const hydrationErrors: string[] = [];
  visitor.on('console', (message) => {
    if (/hydration failed|tree hydrated but/iu.test(message.text())) {
      hydrationErrors.push(message.text());
    }
  });
  const checkPublic = async (halfLife: string | null) => {
    const response = await request.get(`${api}/v1/public/catalog/products/${slug}`);
    expect(response.status()).toBe(200);
    expect(await response.json()).toMatchObject({
      facts: { halfLife },
      guide: {
        scalars: { halfLife, molarMass: 240 },
        protocolTiers: [{ name: 'Registro', frequency: 'uma vez ao dia' }],
      },
    });
    await visitor.goto(`${ptSite(origins.site, '/peptideos')}/${slug}`);
    await expect(visitor.getByRole('heading', { level: 1 })).toHaveText(name);
    const chart = visitor.getByTestId('levels-chart');
    if (halfLife === null) {
      await expect(chart).toHaveCount(0);
      await expect(visitor.locator('body')).not.toContainText(/\b4 horas\b/u);
    } else {
      await expect(chart.getByRole('img', { name: /meia-vida de 4 horas/u })).toBeVisible();
      const repeat = chart.getByRole('button', { name: 'Várias doses' });
      await repeat.click();
      await expect(repeat).toHaveAttribute('aria-pressed', 'true');
    }
  };
  try {
    await checkPublic('4 horas');
    await signIn(page, createOperator('catalog editor'));
    await openProduct(page, slug, name);
    await page.getByRole('tab', { name: 'Frasco, reconstituição e dose', exact: true }).click();
    await page.getByLabel('Meia-vida').clear();
    await page.getByRole('button', { name: 'Salvar rascunho' }).click();
    await confirmOfficeWrite(page);
    await expect(page.getByText('Tudo salvo.')).toBeVisible();
    await checkPublic('4 horas');
    await page.getByRole('button', { name: 'Publicar' }).click();
    await page.getByRole('button', { name: 'Publicar no site' }).click();
    await waitForFirstPublication(page, request);
    await checkPublic(null);
    expect(hydrationErrors).toEqual([]);
    const { rows } = await client.query(`SELECT p.half_life, p.guide #>> '{scalars,halfLife}' AS imported, v.value AS contribution
       FROM products p JOIN product_field_values v ON v.product_id = p.id
       WHERE p.slug = $1 AND v.field = 'halfLife' AND v.source_key = 'imported-guide'`, [slug]);
    expect(rows).toEqual([{ half_life: null, imported: '4 horas', contribution: '4 horas' }]);
  } finally {
    await client.end();
    await visitor.close();
  }
});

test('003/AC-031.2 009/FR-019 catalog lookup binds duplicate names to the stored slug', async ({ page }) => {
  const suffix = randomUUID().slice(0, 8);
  const name = `0 Nome B ${suffix}`;
  const otherSlug = `lookup-other-${suffix}`;
  const targetSlug = `lookup-target-${suffix}`;
  const draft = (slug: string, halfLife: string) => ({
    slug,
    name,
    type: 'peptide',
    categorySlug: `lookup-category-${suffix}`,
    categoryNameEn: `Lookup ${suffix}`,
    categoryNamePt: `Identidade ${suffix}`,
    halfLife,
    primaryRoute: 'IM',
    texts: { summary: { pt: 'Resumo.', en: 'Summary.' } },
  });
  applySnapshot(draft(otherSlug, '3D'));
  applySnapshot(draft(targetSlug, '4.5D'));
  const client = await db();
  try {
    const readRows = () => client.query<{ id: string; slug: string; name: string }>(
      'SELECT id, slug, name FROM products WHERE slug = ANY($1) ORDER BY slug',
      [[otherSlug, targetSlug]],
    );
    const { rows } = await readRows();
    expect(rows).toHaveLength(2);
    const target = rows.find((row) => row.slug === targetSlug);
    if (!target) throw new Error('Owned lookup fixture has no target product.');
    await signIn(page, createOperator('catalog editor'));
    const search = page.getByLabel('Buscar neste catálogo');
    await search.fill(name);
    const table = page.getByTestId('catalog-table');
    await expect(table.getByRole('link', { name, exact: true })).toHaveCount(2);
    const link = await new CatalogProductLookup(page).link(targetSlug, name);
    await expect(link).toHaveCount(1);
    await expect(search).toHaveValue(name);
    const read = page.waitForResponse((response) => (
      response.request().method() === 'GET'
      && new URL(response.url()).pathname === `/v1/admin/catalog/products/${target.id}`
    )).then(async (response) => {
      expect(response.status()).toBe(200);
      return productSchema.parse(await response.json());
    });
    await link.click();
    const loaded = await read;
    await expect(page).toHaveURL(`${backoffice}/catalogo/${target.id}`);
    await expect(page.getByLabel('Slug', { exact: true })).toHaveValue(targetSlug);
    expect(loaded).toMatchObject({
      id: target.id, slug: targetSlug, name, facts: { halfLife: '4.5D', primaryRoute: 'IM' },
    });
    expect((await readRows()).rows).toEqual(rows);
  } finally {
    await client.end();
  }
});

import { randomUUID } from 'node:crypto';
import {
  expect, test, type APIRequestContext, type Page,
} from '@playwright/test';
// eslint-disable-next-line import/no-relative-packages -- isolated browser workspace source
import { peptideGuideSchema, productSchema } from '../packages/contracts/src/catalog';
import confirmOfficeWrite from './office-write';
import { origins, ptSite } from './origins';
import { createOperator, openSheetTab, operatorPassword } from './support';
import { api, db, jobSecret } from './training-support';

// 003/FR-009, AC-009.1 (XNU-171): every publish of a product keeps an immutable version; the
// history lists them newest first; restoring copies a version into the working copy as a draft
// — the product leaves the public catalog until the next publish — and the publications are
// never touched. Real screens, real API, real Postgres.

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
  await page.getByRole('link', { name: 'Novo produto' }).first().click();
  await page.getByLabel('Nome', { exact: true }).fill(`E2E Peptide ${suffix}`);
  await page.getByLabel('Slug', { exact: true }).fill(`e2e-peptide-${suffix}`);
  await page.getByRole('combobox', { name: 'Categoria' }).selectOption({ label: `Recuperação ${suffix}` });
  await openSheetTab(page, 'Frasco, reconstituição e dose');
  await page.getByLabel('Meia-vida').fill('4 horas');
}

/** T-032: controlled preparation fields must follow the accepted stored snapshot. */
async function fillPreparation(page: Page, ml: string, units: string) {
  await page.locator('input[name="reconstitution-0-vial"]').fill('5 mg');
  await page.locator('input[name="reconstitution-0-ml"]').fill(ml);
  await page.locator('input[name="reconstitution-0-concentration"]').fill('2500 mcg/ml');
  await page.getByLabel('Frasco da seringa').fill('5 mg');
  await page.getByLabel('Volume (ml)', { exact: true }).fill(ml);
  await page.getByLabel('Unidades', { exact: true }).fill(units);
  await page.getByLabel('Concentração da seringa').fill('2500 mcg/ml');
  await page.getByLabel('Dose de exemplo (mcg)').fill('250');
}

/** Confirms the dialog and waits for the version notice (or the settled pending refresh). */
async function publish(page: Page, request: APIRequestContext, version: number) {
  await page.getByRole('button', { name: 'Publicar' }).click();
  await page.getByRole('button', { name: 'Publicar no site' }).click();
  await expect(page.getByTestId('product-status').first()).toHaveText('Publicado');
  const confirmed = page.getByRole('status').filter({ hasText: new RegExp(`Publicado como versão ${version}`, 'u') });
  const pendingBanner = page.getByTestId('site-refresh-pending');
  await expect(confirmed.or(pendingBanner)).toBeVisible();
  if (await pendingBanner.isVisible()) {
    const sweep = await request.post(`${api}/v1/jobs/site-refresh`, {
      headers: { authorization: `Bearer ${jobSecret}` },
    });
    expect(sweep.status()).toBe(200);
  }
  await expect(
    page.getByRole('status').filter({ hasText: /Publicado como versão|Site atualizado/u }).first(),
  ).toBeVisible();
}

test('AC-009.1 publish versions, history lists, and restore copies a version back as a draft', async ({ page, browser, request }) => {
  test.setTimeout(120_000);
  const suffix = randomUUID().slice(0, 8);
  const slug = `e2e-peptide-${suffix}`;
  const name = `E2E Peptide ${suffix}`;
  const editor = createOperator('catalog editor');
  await signIn(page, editor);
  await startProduct(page, suffix);
  await openSheetTab(page, 'Textos');
  await page.getByLabel('Resumo (PT)').fill('Resumo publicado pelo teste.');
  await page.getByLabel('Resumo (EN)').fill('Summary published by the test.');
  await page.getByRole('button', { name: 'Salvar rascunho' }).click();
  await confirmOfficeWrite(page);
  await expect(page.getByRole('status')).toHaveText('Rascunho salvo.');

  await openSheetTab(page, 'Proveniência');
  await expect(page.getByTestId('product-history-list')).toHaveCount(0);
  await expect(page.getByText('Ainda não publicado.')).toBeVisible();
  await publish(page, request, 1);
  await expect(page.getByRole('status').filter({ hasText: /Publicado como versão 1|Site atualizado/u }).first())
    .toBeVisible();

  // AC-006.2 (half-life): the public page must reflect the published edit and the restore.
  const visitor = await browser.newPage();
  await visitor.goto(`${ptSite(site, '/peptideos')}/${slug}`);
  await expect(visitor.getByText('4 horas', { exact: true }).first()).toBeVisible();

  // A second publish of an edit keeps version 2; the history lists both, newest first.
  await openSheetTab(page, 'Frasco, reconstituição e dose');
  await page.getByLabel('Meia-vida').fill('8 horas');
  await openSheetTab(page, 'Identidade');
  await page.getByLabel('Nome', { exact: true }).fill(`${name} revisto`);
  await page.getByRole('button', { name: 'Salvar rascunho' }).click();
  await confirmOfficeWrite(page);
  await expect(page.getByRole('status')).toHaveText('Rascunho salvo.');
  await publish(page, request, 2);
  await visitor.reload();
  await expect(visitor.getByText('8 horas', { exact: true }).first()).toBeVisible();
  await expect(visitor.getByText('4 horas', { exact: true })).toHaveCount(0);
  await openSheetTab(page, 'Proveniência');
  const history = page.getByTestId('product-history-list');
  await expect(history.getByText('Versão 2')).toBeVisible();
  await expect(history.getByText('Versão 1')).toBeVisible();
  await expect(history.getByRole('listitem')).toHaveCount(2);

  // Restoring version 1 copies its values into the draft and unpublishes the live copy.
  await page.getByRole('button', { name: 'Restaurar versão 1' }).click();
  await expect(page.getByRole('dialog', { name: 'Restaurar esta versão?' })).toBeVisible();
  await page.getByRole('button', { name: 'Restaurar', exact: true }).click();
  // Restoring unpublishes and confirms the site refresh like a publish (002/FR-024): the
  // version notice, or the pending banner until the sweep clears the queue.
  const restoredNotice = page.getByRole('status').filter({ hasText: 'Versão 1 copiada para o rascunho' });
  const restorePending = page.getByTestId('site-refresh-pending');
  await expect(restoredNotice.or(restorePending)).toBeVisible();
  if (await restorePending.isVisible()) {
    const sweep = await request.post(`${api}/v1/jobs/site-refresh`, {
      headers: { authorization: `Bearer ${jobSecret}` },
    });
    expect(sweep.status()).toBe(200);
    await expect(page.getByTestId('site-refresh-ok')).toBeVisible();
  }
  await expect(page.getByTestId('product-status')).toHaveText('Rascunho');
  await expect(page.getByLabel('Nome', { exact: true })).toHaveValue(name);
  await expect(history.getByRole('listitem')).toHaveCount(2);

  await openSheetTab(page, 'Frasco, reconstituição e dose');
  await expect(page.getByLabel('Meia-vida')).toHaveValue('4 horas');
  const offline = await visitor.goto(`${ptSite(site, '/peptideos')}/${slug}`);
  expect(offline?.status()).toBe(404);

  // Publishing the restored draft keeps version 3; the publications hold all three versions.
  await publish(page, request, 3);
  await openSheetTab(page, 'Proveniência');
  await expect(history.getByRole('listitem')).toHaveCount(3);
  await visitor.goto(`${ptSite(site, '/peptideos')}/${slug}`);
  await expect(visitor.getByRole('heading', { level: 1 })).toHaveText(name);
  await expect(visitor.getByText('4 horas', { exact: true }).first()).toBeVisible();
  await visitor.close();

  const client = await db();
  try {
    const { rows } = await client.query<{ version: number }>(
      `SELECT p.version FROM publications p
       JOIN products pr ON pr.id = p.entry_id
       WHERE p.kind = 'product' AND pr.slug = $1
       ORDER BY p.version`,
      [slug],
    );
    expect(rows).toEqual([{ version: 1 }, { version: 2 }, { version: 3 }]);
    const changes = await client.query(
      `SELECT p.version, a.before_values::jsonb AS previous, a.after_values::jsonb AS updated
       FROM publications p
       JOIN products pr ON pr.id = p.entry_id
       JOIN audit_events a ON a.target = 'product:' || pr.id || ':publication:' || p.version
       JOIN operators o ON a.operator_id = o.id::text
       WHERE p.kind = 'product' AND pr.slug = $1 AND o.email = $2
         AND a.action = 'catalog:write' AND a.result = 'allowed'
       ORDER BY p.version`,
      [slug, editor],
    );
    expect(changes.rows).toEqual([
      { version: 2, previous: { halfLife: '4 horas' }, updated: { halfLife: '8 horas' } },
      { version: 3, previous: { halfLife: '8 horas' }, updated: { halfLife: '4 horas' } },
    ]);
  } finally {
    await client.end();
  }
});

test('003/AC-006.1 the editor requires a product type and saves all six catalog forms', async ({ page }) => {
  test.setTimeout(120_000);
  const suffix = randomUUID().slice(0, 8);
  await signIn(page, createOperator('catalog editor'));
  const category = `Teste ${suffix}`;
  const types = ['peptide', 'steroid', 'SARM', 'supplement', 'supply', 'blend'];
  await types.reduce(async (previous, type) => {
    await previous;
    await page.getByRole('link', { name: 'Categorias', exact: true }).click();
    await page.getByRole('button', { name: 'Nova categoria' }).click();
    await page.getByLabel('Nome em português').fill(`${category} ${type}`);
    await page.getByLabel('Nome em inglês').fill(`Test ${suffix} ${type}`);
    await page.getByLabel('Identificador').fill(`test-${suffix}-${type.toLowerCase()}`);
    await page.getByRole('button', { name: 'Salvar categoria' }).click();
    await confirmOfficeWrite(page);
    await expect(page.getByRole('button', { name: 'Nova categoria' })).toBeVisible();
  }, Promise.resolve());
  await types.reduce(async (previous, type) => {
    await previous;
    await page.goto(`${backoffice}/catalogo/novo`);
    const name = `Product ${type} ${suffix}`;
    await page.getByLabel('Nome', { exact: true }).fill(name);
    await page.getByLabel('Slug', { exact: true }).fill(`product-${type.toLowerCase()}-${suffix}`);
    const field = page.getByLabel('Tipo', { exact: true });
    const save = page.getByRole('button', { name: 'Salvar rascunho' });
    if (type === 'peptide') {
      await save.click();
      await expect(field).toBeFocused();
      await expect(page.getByText('Escolha o tipo do produto.')).toBeVisible();
      await expect(page.getByRole('button', { name: /Publicar/u })).toHaveCount(0);
    }
    await field.selectOption(type);
    // 009/AC-019.13: a valid unused category can be assigned, while a category
    // used only by the earlier peptide remains outside the other domain forms.
    const categoryField = page.getByLabel('Categoria', { exact: true });
    await categoryField.selectOption({ label: `${category} ${type}` });
    if (type === 'peptide') {
      // 003/FR-006, FR-023: translated labels cannot clear an unsaved category.
      const chosenCategory = await categoryField.inputValue();
      const selection = page.locator('select[name="categoryId"]');
      await page.getByTestId('language-switch').click();
      await expect(selection).toHaveValue(chosenCategory);
      await expect(selection.locator('option:checked')).toHaveText(`Test ${suffix} ${type}`);
      await page.getByTestId('language-switch').click();
      await expect(selection).toHaveValue(chosenCategory);
    }
    if (type !== 'peptide') {
      await expect(categoryField.getByRole('option', { name: `${category} peptide`, exact: true })).toHaveCount(0);
    }
    const creation = page.waitForRequest((request) => (
      new URL(request.url()).pathname === '/v1/admin/catalog/products' && request.method() === 'POST'
    ));
    await save.click();
    await confirmOfficeWrite(page);
    const submitted = await creation;
    if (type === 'peptide') {
      const authorization = await submitted.headerValue('authorization');
      if (!authorization) throw new Error('Missing editor session');
      const refused = await page.request.post(submitted.url(), {
        headers: { authorization },
        data: { ...submitted.postDataJSON(), slug: `missing-type-${suffix}`, type: null },
      });
      expect(refused.status()).toBe(400);
      expect((await refused.json() as { fields: string[] }).fields).toContain('type');
    }
    await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
    const typeLabel = {
      peptide: 'Peptídeo',
      steroid: 'Esteroide',
      SARM: 'SARM',
      supplement: 'Suplemento',
      supply: 'Fármaco',
      blend: 'Blend',
    }[type];
    await expect(page.locator('p').filter({ hasText: 'Tipo' }).filter({ hasText: typeLabel })).toBeVisible();
    await expect(page.getByTestId('product-status')).toHaveText('Rascunho');
    await page.getByRole('link', { name: 'Peptídeos' }).first().click();
  }, Promise.resolve());

  // 009/FR-019: each product type has its own catalog, including blends.
  await page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Blends' }).click();
  await expect(page).toHaveURL(/\/farmacologia\/blends$/u);
  await page.getByLabel('Buscar neste catálogo').fill(`Product blend ${suffix}`);
  await expect(page.getByTestId('catalog-table').getByRole('link')).toHaveText([`Product blend ${suffix}`]);
});

test('003/FR-006, 009/FR-019 domain-preset creates retain preparation and cycle values', async ({ page }) => {
  test.setTimeout(120_000);
  const suffix = randomUUID().slice(0, 8);
  const client = await db();
  try {
    await signIn(page, createOperator('catalog editor'));
    await ['peptide', 'steroid', 'SARM'].reduce(async (previous, type) => {
      await previous;
      const categoryId = randomUUID();
      await client.query(
        'INSERT INTO product_categories (id, slug, name_pt, name_en) VALUES ($1, $2, $3, $3)',
        [categoryId, `preset-${type.toLowerCase()}-${suffix}`, `Preset ${type} ${suffix}`],
      );
      const slug = `preset-${type.toLowerCase()}-${suffix}`;
      await page.goto(`${backoffice}/catalogo/novo?tipo=${type}`);
      await page.getByLabel('Nome', { exact: true }).fill(`Preset ${type} ${suffix}`);
      await page.getByLabel('Slug', { exact: true }).fill(slug);
      await page.getByLabel('Categoria', { exact: true }).selectOption(categoryId);
      await openSheetTab(page, type === 'peptide' ? 'Frasco, reconstituição e dose' : 'Simulador');
      if (type === 'peptide') await fillPreparation(page, '2', '10');
      else {
        await page.getByLabel('Ciclo mínimo (semanas)').fill('6');
        await page.getByLabel('Ciclo máximo (semanas)').fill('12');
      }
      await page.getByRole('button', { name: 'Salvar rascunho' }).click();
      await confirmOfficeWrite(page);
      await expect(page).toHaveURL(/\/catalogo\/[0-9a-f-]+$/u);
      // T-054: only the loaded record shows its name as the heading.
      await expect(page.getByRole('heading', { name: `Preset ${type} ${suffix}`, exact: true })).toBeVisible();
      await expect(page.getByLabel('Nome', { exact: true })).toHaveValue(`Preset ${type} ${suffix}`);
      const stored = await client.query<{
        guide: { reconstitution?: { ml: string }[]; syringe?: { units: string } } | null;
        cycle_min_weeks: number | null; cycle_max_weeks: number | null;
      }>(`SELECT p.guide, i.cycle_min_weeks, i.cycle_max_weeks
          FROM products p LEFT JOIN product_import_profiles i ON i.product_id = p.id
         WHERE p.slug = $1`, [slug]);
      if (type === 'peptide') {
        expect(stored.rows[0]?.guide?.reconstitution).toMatchObject([{ ml: '2' }]);
        expect(stored.rows[0]?.guide?.syringe).toMatchObject({ units: '10' });
        // Observe a new request, never an older response still settling across navigation.
        const reloaded = page.waitForRequest((sent) => sent.method() === 'GET'
          && /\/v1\/admin\/catalog\/products\/[^/?]+$/u.test(new URL(sent.url()).pathname))
          .then(async (sent) => {
            const answer = await sent.response();
            if (!answer) throw new Error('The reloaded product request did not receive a response.');
            expect(answer.status()).toBe(200);
            return productSchema.parse(await answer.json());
          });
        await page.reload();
        const read = await reloaded;
        const guide = peptideGuideSchema.parse(read.guide);
        expect(guide.reconstitution).toMatchObject([{ ml: '2' }]);
        expect(guide.syringe).toMatchObject({ units: '10' });
        await openSheetTab(page, 'Frasco, reconstituição e dose');
        await expect(page.locator('input[name="reconstitution-0-ml"]')).toHaveValue('2');
        await expect(page.getByLabel('Unidades', { exact: true })).toHaveValue('10');
      } else expect(stored.rows[0]).toMatchObject({ cycle_min_weeks: 6, cycle_max_weeks: 12 });
    }, Promise.resolve());
  } finally {
    await client.end();
  }
});

test('003/FR-009, 009/FR-019 restored preparation becomes the next saved baseline', async ({ page, request }) => {
  test.setTimeout(120_000);
  const suffix = randomUUID().slice(0, 8);
  const slug = `e2e-peptide-${suffix}`;
  await signIn(page, createOperator('catalog editor'));
  await startProduct(page, suffix);
  await fillPreparation(page, '2', '10');
  await openSheetTab(page, 'Textos');
  await page.getByLabel('Resumo (PT)').fill('Resumo para restaurar.');
  await page.getByLabel('Resumo (EN)').fill('Summary to restore.');
  let releaseInitialRead = () => {};
  const initialRead = new Promise<void>((resolve) => { releaseInitialRead = resolve; });
  await page.route('**/v1/admin/catalog/products/*', async (route) => {
    if (route.request().method() === 'GET') await initialRead;
    await route.continue();
  });
  try {
    await page.getByRole('button', { name: 'Salvar rascunho' }).click();
    await confirmOfficeWrite(page);
    await expect(page).toHaveURL(/\/catalogo\/[0-9a-f-]+$/u);
    await expect(page.getByTestId('panel-skeleton').filter({ hasText: 'Carregando a ficha' })).toBeVisible();
    await expect(page.getByRole('status')).toHaveCount(0);
    await expect(page.getByRole('alert')).toHaveCount(0);
    releaseInitialRead();
    await expect(page.getByLabel('Nome', { exact: true })).toHaveValue(`E2E Peptide ${suffix}`);
    await expect(page.getByRole('status')).toHaveText('Rascunho salvo.');
    await expect.poll(() => page.evaluate(() => window.history.state?.usr ?? null)).toBeNull();
  } finally {
    releaseInitialRead();
  }
  const fixture = await db();
  let originalGuide: unknown;
  try {
    const rich = {
      scalars: { aminoAcidSequence: 'Gly-Pro' },
      syringe: {
        vial: '5 mg',
        ml: '2',
        concentration: '2500 mcg/ml',
        units: '10',
        targetMcg: '250',
        targetUnit: 'mcg',
        dosesPerVial: 20,
      },
      texts: { mechanism: { pt: 'Texto da fonte.', en: 'Source text.' } },
      protocolTiers: [{ name: 'Stored protocol', dose: '250 mcg' }],
      blendComponents: [{ slug: 'stored-component', name: 'Stored component' }],
      gaps: ['Stored gap'],
      source: { importId: `source-${suffix}`, citation: 'Stored source citation' },
    };
    const stored = await fixture.query<{ guide: unknown }>(
      'UPDATE products SET guide = guide || $1::jsonb WHERE slug = $2 RETURNING guide',
      [JSON.stringify(rich), slug],
    );
    originalGuide = stored.rows[0]?.guide;
    expect(originalGuide).toMatchObject(rich);
  } finally {
    await fixture.end();
  }
  await page.reload();
  await expect(page.getByLabel('Nome', { exact: true })).toHaveValue(`E2E Peptide ${suffix}`);
  await expect(page.getByRole('status')).toHaveCount(0);
  await publish(page, request, 1);
  await openSheetTab(page, 'Frasco, reconstituição e dose');
  await fillPreparation(page, '4', '20');
  await page.getByRole('button', { name: 'Salvar rascunho' }).click();
  await confirmOfficeWrite(page);
  await expect(page.getByRole('status')).toHaveText('Rascunho salvo.');
  const editedRead = page.waitForResponse((answer) => answer.request().method() === 'GET'
    && /\/v1\/admin\/catalog\/products\/[^/?]+$/u.test(new URL(answer.url()).pathname));
  await page.reload();
  const editedProduct = productSchema.parse(await (await editedRead).json());
  const editedGuide = peptideGuideSchema.parse(editedProduct.guide);
  expect(editedGuide.syringe).toMatchObject({ units: '20', targetUnit: 'mcg', dosesPerVial: 20 });
  await publish(page, request, 2);
  await openSheetTab(page, 'Proveniência');
  await page.getByRole('button', { name: 'Restaurar versão 1' }).click();
  await page.getByRole('button', { name: 'Restaurar', exact: true }).click();
  await expect(page.getByTestId('product-status')).toHaveText('Rascunho');
  await openSheetTab(page, 'Frasco, reconstituição e dose');
  await expect(page.locator('input[name="reconstitution-0-ml"]')).toHaveValue('2');
  await expect(page.getByLabel('Unidades', { exact: true })).toHaveValue('10');
  await openSheetTab(page, 'Identidade');
  await page.getByLabel('Nome', { exact: true }).fill(`Restored baseline ${suffix}`);
  const writeRequest = page.waitForRequest((sent) => sent.method() === 'PUT'
    && /\/v1\/admin\/catalog\/products\/[^/?]+$/u.test(new URL(sent.url()).pathname));
  await page.getByRole('button', { name: 'Salvar rascunho' }).click();
  await confirmOfficeWrite(page);
  const submitted: unknown = (await writeRequest).postDataJSON();
  expect(submitted).not.toHaveProperty('reconstitution');
  expect(submitted).not.toHaveProperty('syringe');
  await expect(page.getByRole('status')).toHaveText('Rascunho salvo.');
  const client = await db();
  try {
    const stored = await client.query<{ guide: unknown }>('SELECT guide FROM products WHERE slug = $1', [slug]);
    expect(stored.rows[0]?.guide).toEqual(originalGuide);
    const guide = peptideGuideSchema.parse(stored.rows[0]?.guide);
    expect(guide.reconstitution).toMatchObject([{ ml: '2' }]);
    expect(guide.syringe).toMatchObject({ units: '10', targetUnit: 'mcg', dosesPerVial: 20 });
    expect(guide.scalars.aminoAcidSequence).toBe('Gly-Pro');
    expect(guide.protocolTiers).toMatchObject([{ name: 'Stored protocol' }]);
  } finally {
    await client.end();
  }
});

test('003/FR-006, FR-023 edited sheets finish delayed evidence reads after a language switch', async ({ page }) => {
  test.setTimeout(120_000);
  const suffix = randomUUID().slice(0, 8);
  await signIn(page, createOperator('catalog editor'));
  await startProduct(page, suffix);
  await page.getByRole('button', { name: 'Salvar rascunho' }).click();
  await confirmOfficeWrite(page);
  await expect(page).toHaveURL(/\/catalogo\/[0-9a-f-]+$/u);
  const address = page.url();
  let release = () => {};
  const delayed = new Promise<void>((resolve) => { release = resolve; });
  let releaseCitations = () => {};
  const delayedCitations = new Promise<void>((resolve) => { releaseCitations = resolve; });
  const pending = new Set<string>();
  await page.route('**/v1/admin/**/products/*/*', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (/\/(citations|provenance|history)$/u.test(path)) {
      pending.add(path);
      if (path.endsWith('/citations')) await delayedCitations;
      else await delayed;
    }
    await route.continue();
  });
  try {
    await page.goto(address);
    await expect(page.getByLabel('Nome', { exact: true })).toHaveValue(`E2E Peptide ${suffix}`);
    await expect.poll(() => pending.size).toBe(3);
    await page.getByLabel('Nome', { exact: true }).fill(`Unsaved ${suffix}`);
    await page.getByTestId('language-switch').click();
    await expect(page.getByLabel('Name', { exact: true })).toHaveValue(`Unsaved ${suffix}`);
    release();
    await openSheetTab(page, 'Provenance');
    await expect(page.getByTestId('product-provenance').getByTestId('panel-skeleton')).toHaveCount(0);
    await expect(page.getByTestId('product-citations-skeleton')).toHaveCount(1);
    await expect(page.getByTestId('product-history-skeleton')).toHaveCount(0);
    await expect(page.getByText('Not published yet.', { exact: true })).toBeVisible();
    await openSheetTab(page, 'Identity');
    await expect(page.getByLabel('Name', { exact: true })).toHaveValue(`Unsaved ${suffix}`);
    await page.getByRole('button', { name: 'Save draft' }).click();
    await confirmOfficeWrite(page);
    await expect(page.getByRole('status')).toHaveText('Draft saved.');
    releaseCitations();
    await openSheetTab(page, 'Provenance');
    await expect(page.getByTestId('product-citations-skeleton')).toHaveCount(0);
    await expect(page.getByText('No citation for this compound.', { exact: false })).toBeVisible();
    const client = await db();
    try {
      const stored = await client.query<{ name: string }>('SELECT name FROM products WHERE slug = $1', [`e2e-peptide-${suffix}`]);
      expect(stored.rows[0]?.name).toBe(`Unsaved ${suffix}`);
    } finally {
      await client.end();
    }
  } finally {
    release();
    releaseCitations();
  }
});

test('003/FR-006, 009/FR-019 cancelling a record leave preserves the draft and discard loads the destination', async ({ page }) => {
  test.setTimeout(120_000);
  const suffix = randomUUID().slice(0, 8);
  const firstId = randomUUID();
  const secondId = randomUUID();
  const client = await db();
  let release = () => {};
  try {
    await [firstId, secondId].reduce(async (previous, id, index) => {
      await previous;
      const inserted = await client.query(
        `INSERT INTO products SELECT (jsonb_populate_record(NULL::products, to_jsonb(p)
         || jsonb_build_object('id', $1::text, 'slug', $2::text, 'name', $3::text,
            'lifecycle', 'draft', 'published_at', NULL))).*
         FROM products p WHERE p.type = 'peptide' LIMIT 1 RETURNING id`,
        [id, `record-${index}-${suffix}`, `Record ${index} ${suffix}`],
      );
      expect(inserted.rows).toHaveLength(1);
    }, Promise.resolve());
    await signIn(page, createOperator('catalog editor'));
    await page.goto(`${backoffice}/catalogo/${secondId}`);
    await expect(page.getByLabel('Nome', { exact: true })).toHaveValue(`Record 1 ${suffix}`);
    // Establish the native same-document history entry; subsequent back/cancel/discard
    // uses the real router blocker, screen, API and Postgres without replacing a response.
    await page.evaluate((path) => {
      const state = { ...window.history.state, idx: Number(window.history.state?.idx ?? 0) + 1 };
      window.history.pushState(state, '', path);
      window.dispatchEvent(new PopStateEvent('popstate', { state }));
    }, `/catalogo/${firstId}`);
    await expect(page.getByLabel('Nome', { exact: true })).toHaveValue(`Record 0 ${suffix}`);
    await page.getByLabel('Nome', { exact: true }).fill(`Unsaved record ${suffix}`);
    await page.evaluate(() => window.history.back());
    await expect(page.getByRole('dialog', { name: 'Sair sem salvar?' })).toBeVisible();
    await page.getByRole('button', { name: 'Continuar editando' }).click();
    await expect(page.getByLabel('Nome', { exact: true })).toHaveValue(`Unsaved record ${suffix}`);
    const delayed = new Promise<void>((resolve) => { release = resolve; });
    await page.route(`**/v1/admin/catalog/products/${secondId}`, async (route) => {
      if (route.request().method() === 'GET') await delayed;
      await route.continue();
    });
    await page.evaluate(() => window.history.back());
    await expect(page.getByRole('dialog', { name: 'Sair sem salvar?' })).toBeVisible();
    await page.getByRole('button', { name: 'Sair sem salvar', exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/catalogo/${secondId}$`, 'u'));
    await expect(page.getByLabel('Nome', { exact: true })).toHaveCount(0);
    release();
    await expect(page.getByLabel('Nome', { exact: true })).toHaveValue(`Record 1 ${suffix}`);
    await page.getByLabel('Nome', { exact: true }).fill(`Saved destination ${suffix}`);
    await page.getByRole('button', { name: 'Salvar rascunho' }).click();
    await confirmOfficeWrite(page);
    await expect(page.getByRole('status')).toHaveText('Rascunho salvo.');
    const stored = await client.query<{ id: string; name: string }>('SELECT id, name FROM products WHERE id = ANY($1::uuid[])', [[firstId, secondId]]);
    expect(stored.rows).toContainEqual({ id: firstId, name: `Record 0 ${suffix}` });
    expect(stored.rows).toContainEqual({ id: secondId, name: `Saved destination ${suffix}` });
  } finally {
    release();
    await client.end();
  }
});

test('003/FR-006, 009/FR-019 leaving a pending create keeps the destination after the real write finishes', async ({ page }) => {
  test.setTimeout(120_000);
  const suffix = randomUUID().slice(0, 8);
  await signIn(page, createOperator('catalog editor'));
  await startProduct(page, suffix);
  let release = () => {};
  const delayed = new Promise<void>((resolve) => { release = resolve; });
  let submitted = false;
  await page.route('**/v1/admin/catalog/products', async (route) => {
    if (route.request().method() === 'POST') {
      submitted = true;
      await delayed;
    }
    await route.continue();
  });
  try {
    await page.getByRole('button', { name: 'Salvar rascunho' }).click();
    await confirmOfficeWrite(page);
    await expect.poll(() => submitted).toBe(true);
    await openSheetTab(page, 'Identidade');
    await expect(page.getByLabel('Nome', { exact: true })).toBeDisabled();
    await page.getByRole('link', { name: 'Peptídeos', exact: true }).first().click();
    await page.getByRole('button', { name: 'Sair sem salvar', exact: true }).click();
    await expect(page).toHaveURL(/\/farmacologia\/peptideos$/u);
    const accepted = page.waitForResponse((answer) => answer.request().method() === 'POST'
      && new URL(answer.url()).pathname === '/v1/admin/catalog/products');
    release();
    expect((await accepted).status()).toBe(201);
    const client = await db();
    try {
      const stored = await client.query<{ name: string }>('SELECT name FROM products WHERE slug = $1', [`e2e-peptide-${suffix}`]);
      expect(stored.rows[0]?.name).toBe(`E2E Peptide ${suffix}`);
    } finally {
      await client.end();
    }
    await expect(page.getByTestId('catalog-table')).toBeVisible();
    await expect(page).toHaveURL(/\/farmacologia\/peptideos$/u);
  } finally {
    release();
  }
});

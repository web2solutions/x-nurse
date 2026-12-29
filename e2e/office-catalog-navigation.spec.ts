import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
// eslint-disable-next-line import/no-relative-packages -- isolated browser workspace source
import { productSchema } from '../packages/contracts/src/catalog';
import { origins } from './origins';
import { createOperator, operatorPassword, operatorSession } from './support';
import { db } from './training-support';
import confirmOfficeWrite from './office-write';

// 009/FR-019, T-040: delayed real responses belong to the domain that requested them.
test('009/FR-019 a late peptide list cannot replace the selected blend catalog', async ({ page, request }) => {
  const suffix = randomUUID().slice(0, 8);
  const headers = await operatorSession(request, 'catalog editor');
  const category = await request.post(`${origins.api}/v1/admin/catalog/categories`, {
    headers,
    data: {
      slug: `domain-race-${suffix}`, namePt: `Domain race ${suffix}`, nameEn: `Domain race ${suffix}`, color: null,
    },
  });
  expect(category.status()).toBe(201);
  const { id: categoryId } = await category.json() as { id: string };
  const create = async (type: 'peptide' | 'blend') => {
    const created = await request.post(`${origins.api}/v1/admin/catalog/products`, {
      headers,
      data: {
        name: `Domain ${type} ${suffix}`,
        slug: `domain-${type}-${suffix}`,
        type,
        categoryId,
        facts: {
          evidenceGrade: null,
          safetyGrade: null,
          regulatoryStatus: null,
          halfLife: null,
          vialSize: null,
          commonDose: null,
          primaryRoute: null,
          storageTemperature: null,
          needsRefrigeration: false,
          sealedShelfDays: null,
          reconstitutedShelfDays: null,
        },
        texts: {},
      },
    });
    expect(created.status()).toBe(201);
    return productSchema.parse(await created.json());
  };
  const peptide = await create('peptide');
  const blend = await create('blend');
  await page.goto(`${origins.backoffice}/entrar`);
  await page.getByLabel('E-mail').fill(createOperator('catalog editor'));
  await page.getByLabel('Senha').fill(operatorPassword);
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page).toHaveURL(/\/painel$/u);
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  let waiting = 0;
  let delivered = 0;
  await page.route(/\/v1\/admin\/catalog\/products(?:\?|$)/u, async (route) => {
    const url = new URL(route.request().url());
    if (route.request().method() !== 'GET' || url.searchParams.get('type') !== 'peptide') {
      await route.continue();
      return;
    }
    const actual = await route.fetch();
    expect(actual.status()).toBe(200);
    waiting += 1;
    await held;
    await route.fulfill({ response: actual });
    delivered += 1;
  });
  try {
    await page.goto(`${origins.backoffice}/farmacologia/peptideos`);
    await expect.poll(() => waiting).toBeGreaterThan(0);
    await page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Blends', exact: true }).click();
    await expect(page).toHaveURL(/\/farmacologia\/blends$/u);
    await page.getByLabel('Buscar neste catálogo').fill(blend.name);
    const listed = page.getByTestId('catalog-table').getByRole('link', { name: blend.name, exact: true });
    await expect(listed).toBeVisible();
    const late = page.waitForResponse((response) => {
      const url = new URL(response.url());
      return response.request().method() === 'GET'
        && url.pathname === '/v1/admin/catalog/products' && url.searchParams.get('type') === 'peptide';
    });
    release();
    await (await late).finished();
    await expect.poll(() => delivered).toBe(waiting);
    // Let React commit the delivered real response before checking which domain owns the row.
    await page.evaluate(() => new Promise<void>((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    }));
    await expect(listed).toBeVisible();
    await expect(page.getByTestId('catalog-table')).not.toContainText(peptide.name);
    await expect(page.getByRole('alert')).toHaveCount(0);
    // The previous domain must also disappear while the next real response is still pending.
    await page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Peptídeos', exact: true }).click();
    await expect(page.getByLabel('Buscar neste catálogo')).toHaveValue('');
    await expect(page.getByTestId('catalog-table')).toBeVisible();
    await page.getByLabel('Buscar neste catálogo').fill(peptide.name);
    await expect(page.getByTestId('catalog-table').getByRole('link', { name: peptide.name, exact: true })).toBeVisible();
    await page.locator('a[href^="/farmacologia/peptideos?lacuna=via"]').click();
    await expect.poll(() => new URL(page.url()).searchParams.get('lacuna')).toBe('via');
    await expect(page.getByLabel('Buscar neste catálogo')).toHaveValue(peptide.name);
    await page.getByRole('link', { name: 'Limpar filtro', exact: true }).click();
    await expect.poll(() => new URL(page.url()).searchParams.get('lacuna')).toBeNull();
    await expect(page.getByLabel('Buscar neste catálogo')).toHaveValue(peptide.name);
    await expect(page.getByTestId('catalog-table').getByRole('link', { name: peptide.name, exact: true })).toBeVisible();
    let releaseBlend = () => {};
    const blendGate = new Promise<void>((resolve) => { releaseBlend = resolve; });
    let blendWaiting = false;
    await page.route(/\/v1\/admin\/catalog\/products(?:\?|$)/u, async (route) => {
      if (new URL(route.request().url()).searchParams.get('type') !== 'blend') {
        await route.fallback();
        return;
      }
      const actual = await route.fetch();
      expect(actual.status()).toBe(200);
      blendWaiting = true;
      await blendGate;
      await route.fulfill({ response: actual });
    });
    try {
      await page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Blends', exact: true }).click();
      await expect.poll(() => blendWaiting).toBe(true);
      await expect(page.getByTestId('catalog-table')).toHaveCount(0);
      releaseBlend();
      await expect(page.getByLabel('Buscar neste catálogo')).toHaveValue('');
      await expect(page.getByTestId('catalog-table')).toBeVisible();
      await page.getByLabel('Buscar neste catálogo').fill(blend.name);
      await expect(listed).toBeVisible();
    } finally {
      releaseBlend();
    }
    // A same-domain write still owns its refresh when the operator changes language.
    await page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Peptídeos', exact: true }).click();
    await expect(page.getByLabel('Buscar neste catálogo')).toHaveValue('');
    await expect(page.getByTestId('catalog-table')).toBeVisible();
    await page.getByLabel('Buscar neste catálogo').fill(peptide.name);
    await expect(page.getByTestId('catalog-table').getByRole('link', { name: peptide.name, exact: true })).toBeVisible();
    await page.getByTestId('catalog-table').getByRole('button', { name: 'Abrir linha', exact: true }).click();
    await page.getByRole('tab', { name: 'Edição', exact: true }).click();
    const updatedName = `${peptide.name} saved`;
    await page.locator('input[name="name"]').fill(updatedName);
    let releaseWrite = () => {};
    const writeGate = new Promise<void>((resolve) => { releaseWrite = resolve; });
    let writeWaiting = false;
    await page.route(`**/v1/admin/catalog/products/${peptide.id}`, async (route) => {
      if (route.request().method() === 'PUT') {
        writeWaiting = true;
        await writeGate;
      }
      await route.continue();
    });
    try {
      await page.getByRole('button', { name: 'Salvar', exact: true }).click();
      await confirmOfficeWrite(page);
      await expect.poll(() => writeWaiting).toBe(true);
      await page.getByTestId('language-switch').click();
      await expect(page.getByLabel('Search this catalog')).toBeVisible();
      const accepted = page.waitForResponse((response) => response.request().method() === 'PUT'
        && new URL(response.url()).pathname === `/v1/admin/catalog/products/${peptide.id}`);
      releaseWrite();
      expect((await accepted).status()).toBe(200);
      await expect(page.getByTestId('catalog-table').getByRole('link', { name: updatedName, exact: true })).toBeVisible();
      await expect(page.getByRole('alert')).toHaveCount(0);
    } finally {
      releaseWrite();
    }
    const client = await db();
    try {
      const stored = await client.query<{ id: string; type: string }>('SELECT id, type FROM products WHERE id = ANY($1::uuid[])', [[peptide.id, blend.id]]);
      expect(stored.rows).toContainEqual({ id: peptide.id, type: 'peptide' });
      expect(stored.rows).toContainEqual({ id: blend.id, type: 'blend' });
      const updated = await client.query<{ name: string }>('SELECT name FROM products WHERE id = $1', [peptide.id]);
      expect(updated.rows[0]?.name).toBe(updatedName);
    } finally {
      await client.end();
    }
    await page.goBack();
    await expect(page.getByLabel('Search this catalog')).toHaveValue(blend.name);
    await expect(listed).toBeVisible();
    await page.goForward();
    await expect(page.getByLabel('Search this catalog')).toHaveValue(peptide.name);
    await expect(page.getByTestId('catalog-table').getByRole('link', { name: updatedName, exact: true })).toBeVisible();
  } finally {
    release();
  }
});

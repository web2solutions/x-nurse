import { createHmac, randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
// eslint-disable-next-line import/no-relative-packages -- isolated browser workspace source
import { adminSessionSchema } from '../packages/contracts/src/admin-auth';
// eslint-disable-next-line import/no-relative-packages -- isolated browser workspace source
import { productInputSchema, productSchema } from '../packages/contracts/src/catalog';
import { origins } from './origins';
import { createOperator, operatorPassword } from './support';
import confirmOfficeWrite from './office-write';
import { db } from './training-support';

/** Computes the standard authenticator code for this test operator's own enrollment secret. */
function operatorCode(secret: string): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const bits = [...secret].map((char) => alphabet.indexOf(char).toString(2).padStart(5, '0')).join('');
  const bytes = bits.match(/.{8}/gu);
  if (!bytes) throw new Error('Missing enrollment bytes');
  const key = Buffer.from(bytes.map((byte) => Number.parseInt(byte, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const digest = createHmac('sha1', key).update(counter).digest();
  const last = digest.at(-1);
  if (last === undefined) throw new Error('Missing authenticator digest');
  const offset = last % 16;
  return String((digest.readUInt32BE(offset) % 0x80000000) % 1_000_000).padStart(6, '0');
}

test('003/FR-006, 009/FR-029 a saved draft clears only the read channels that actually recover', async ({ page, request }) => {
  test.setTimeout(120_000);
  const id = randomUUID();
  const categoryId = randomUUID();
  const suffix = id.slice(0, 8);
  const name = `Read recovery ${suffix}`;
  const client = await db();
  let releaseProduct = () => {};
  try {
    await client.query(
      'INSERT INTO product_categories (id, slug, name_pt, name_en) VALUES ($1, $2, $3, $3)',
      [categoryId, `read-recovery-${suffix}`, name],
    );
    await client.query(
      `INSERT INTO products (id, slug, name, type, category_id)
       VALUES ($1, $2, $3, 'peptide', $4)`,
      [id, `read-recovery-${suffix}`, name, categoryId],
    );
    const signed = await request.post(`${origins.api}/v1/admin/auth/sign-in`, {
      data: { email: createOperator('affiliate finance'), password: operatorPassword },
    });
    expect(signed.status()).toBe(200);
    const finance = adminSessionSchema.parse(await signed.json());
    let failProduct = true;
    const productGate = new Promise<void>((resolve) => { releaseProduct = resolve; });
    await page.route(`**/v1/admin/catalog/products/${id}`, async (route) => {
      if (route.request().method() === 'GET') {
        if (failProduct) {
          await route.continue({ headers: { ...route.request().headers(), authorization: `Bearer ${finance.token}` } });
          return;
        }
        await productGate;
      }
      await route.continue();
    });
    let failProvenance = true;
    let failCitations = true;
    await page.route(`**/v1/admin/catalog/products/${id}/provenance`, async (route) => {
      await route.continue(failProvenance
        ? { headers: { ...route.request().headers(), authorization: `Bearer ${finance.token}` } }
        : {});
    });
    await page.route(`**/v1/admin/products/${id}/citations`, async (route) => {
      await route.continue(failCitations
        ? { headers: { ...route.request().headers(), authorization: `Bearer ${finance.token}` } }
        : {});
    });
    await page.goto(`${origins.backoffice}/entrar`);
    await page.getByLabel('E-mail').fill(createOperator('catalog editor'));
    await page.getByLabel('Senha').fill(operatorPassword);
    await page.getByRole('button', { name: 'Continuar' }).click();
    await expect(page).toHaveURL(/\/painel$/u);
    const refusedProduct = page.waitForResponse((answer) => new URL(answer.url()).pathname === `/v1/admin/catalog/products/${id}` && answer.status() === 403);
    const refusedProvenance = page.waitForResponse((answer) => answer.url().endsWith(`/products/${id}/provenance`) && answer.status() === 403);
    const refusedCitations = page.waitForResponse((answer) => answer.url().endsWith(`/products/${id}/citations`) && answer.status() === 403);
    await page.goto(`${origins.backoffice}/catalogo/${id}`);
    await Promise.all([refusedProduct, refusedProvenance, refusedCitations]);
    await expect(page.getByRole('alert')).toBeVisible();
    await expect(page.getByLabel('Nome', { exact: true })).toHaveCount(0);
    // T-043: recover the first real product read without leaving this sheet.
    const retry = page.getByRole('button', { name: 'Tentar de novo', exact: true });
    await expect(retry).toBeVisible();
    failProduct = false;
    const recoveredProduct = page.waitForResponse((answer) => new URL(answer.url()).pathname === `/v1/admin/catalog/products/${id}` && answer.status() === 200);
    await retry.click();
    await expect(page.getByTestId('panel-skeleton').filter({ hasText: 'Carregando a ficha' })).toBeVisible();
    await expect(page.getByRole('alert')).toHaveCount(0);
    releaseProduct();
    expect((await recoveredProduct).status()).toBe(200);
    await expect(page.getByLabel('Nome', { exact: true })).toHaveValue(name);
    const provenanceError = page.getByRole('alert').filter({ hasText: 'Proveniência:' });
    const citationError = page.getByRole('alert').filter({ hasText: 'Citações:' });
    await expect(provenanceError).toBeVisible();
    await expect(citationError).toBeVisible();
    failProvenance = false;
    await page.getByLabel('Nome', { exact: true }).fill(`${name} saved`);
    await page.getByRole('button', { name: 'Salvar rascunho' }).click();
    await confirmOfficeWrite(page);
    await expect(page.getByRole('status')).toHaveText('Rascunho salvo.');
    await expect(provenanceError).toHaveCount(0);
    await expect(citationError).toBeVisible();
    const stored = await client.query<{ name: string }>('SELECT name FROM products WHERE id = $1', [id]);
    expect(stored.rows[0]?.name).toBe(`${name} saved`);
    failCitations = false;
    await page.reload();
    await expect(page.getByLabel('Nome', { exact: true })).toHaveValue(`${name} saved`);
    await expect(page.getByRole('alert')).toHaveCount(0);
  } finally {
    releaseProduct();
    await client.end();
  }
});

test('003/FR-009, 009/FR-029 history settles when a later saved-product read fails', async ({ page, request }) => {
  const id = randomUUID();
  const categoryId = randomUUID();
  const suffix = id.slice(0, 8);
  const name = `History lifetime ${suffix}`;
  const owner = await db();
  let releaseHistory = () => {};
  try {
    await owner.query(
      'INSERT INTO product_categories (id, slug, name_pt, name_en) VALUES ($1, $2, $3, $3)',
      [categoryId, `history-lifetime-${suffix}`, name],
    );
    await owner.query(
      `INSERT INTO products (id, slug, name, type, category_id)
       VALUES ($1, $2, $3, 'peptide', $4)`,
      [id, `history-lifetime-${suffix}`, name, categoryId],
    );
    const signed = await request.post(`${origins.api}/v1/admin/auth/sign-in`, {
      data: { email: createOperator('affiliate finance'), password: operatorPassword },
    });
    expect(signed.status()).toBe(200);
    const finance = adminSessionSchema.parse(await signed.json());
    const historyGate = new Promise<void>((resolve) => { releaseHistory = resolve; });
    let historyReads = 0;
    let holdHistory = true;
    await page.route(`**/v1/admin/catalog/products/${id}/history`, async (route) => {
      historyReads += 1;
      const held = holdHistory;
      const response = await route.fetch();
      if (held) await historyGate;
      await route.fulfill({ response });
    });
    let failProduct = false;
    await page.route(`**/v1/admin/catalog/products/${id}`, async (route) => {
      await route.continue(failProduct && route.request().method() === 'GET'
        ? { headers: { ...route.request().headers(), authorization: `Bearer ${finance.token}` } }
        : {});
    });
    await page.goto(`${origins.backoffice}/entrar`);
    await page.getByLabel('E-mail').fill(createOperator('catalog editor'));
    await page.getByLabel('Senha').fill(operatorPassword);
    await page.getByRole('button', { name: 'Continuar' }).click();
    await expect(page).toHaveURL(/\/painel$/u);
    await page.goto(`${origins.backoffice}/catalogo/${id}`);
    await expect(page.getByLabel('Nome', { exact: true })).toHaveValue(name);
    await page.getByRole('tab', { name: 'Proveniência', exact: true }).click();
    const historyLoading = page.getByTestId('product-history-skeleton');
    await expect(historyLoading).toBeVisible();
    const initialHistoryReads = historyReads;
    holdHistory = false;
    await page.getByRole('tab', { name: 'Identidade', exact: true }).click();
    await page.getByLabel('Nome', { exact: true }).fill(`${name} saved`);
    failProduct = true;
    const refusedProduct = page.waitForResponse((answer) => new URL(answer.url()).pathname === `/v1/admin/catalog/products/${id}` && answer.status() === 403);
    await page.getByRole('button', { name: 'Salvar rascunho' }).click();
    await confirmOfficeWrite(page);
    expect((await refusedProduct).status()).toBe(403);
    await expect(page.getByRole('button', { name: 'Tentar de novo', exact: true })).toBeVisible();
    releaseHistory();
    await page.getByRole('tab', { name: 'Proveniência', exact: true }).click();
    await expect(historyLoading).toHaveCount(0);
    await expect(page.getByRole('progressbar', { name: 'Carregando o histórico' })).toHaveCount(0);
    await expect(page.getByText('Ainda não publicado.', { exact: true })).toBeVisible();
    expect(historyReads).toBeGreaterThan(initialHistoryReads);
    const persisted = await owner.query<{ name: string }>('SELECT name FROM products WHERE id = $1', [id]);
    expect(persisted.rows[0]?.name).toBe(`${name} saved`);
    failProduct = false;
    const recoveredProduct = page.waitForResponse((answer) => new URL(answer.url()).pathname === `/v1/admin/catalog/products/${id}` && answer.status() === 200);
    await page.getByRole('button', { name: 'Tentar de novo', exact: true }).click();
    const recovered = productSchema.parse(await (await recoveredProduct).json());
    expect(recovered.name).toBe(`${name} saved`);
    await expect(page.getByRole('status')).toHaveText('A tela foi atualizada.');
    await expect(page.getByRole('button', { name: 'Tentar de novo', exact: true })).toHaveCount(0);
    await page.getByRole('tab', { name: 'Identidade', exact: true }).click();
    await expect(page.getByLabel('Nome', { exact: true })).toHaveValue(`${name} saved`);
  } finally {
    releaseHistory();
    await owner.end();
  }
});

test('003/FR-009, 009/FR-022 support reads stored citations and history without private provenance', async ({ page, request }) => {
  const id = randomUUID();
  const categoryId = randomUUID();
  const suffix = id.slice(0, 8);
  const name = `Support evidence ${suffix}`;
  const title = `Stored citation ${suffix}`;
  const owner = await db();
  try {
    await owner.query(
      'INSERT INTO product_categories (id, slug, name_pt, name_en) VALUES ($1, $2, $3, $3)',
      [categoryId, `support-evidence-${suffix}`, name],
    );
    await owner.query(
      `INSERT INTO products (id, slug, name, type, category_id)
       VALUES ($1, $2, $3, 'peptide', $4)`,
      [id, `support-evidence-${suffix}`, name, categoryId],
    );
    const publisherEmail = createOperator('catalog editor');
    const signed = await request.post(`${origins.api}/v1/admin/auth/sign-in`, {
      data: { email: publisherEmail, password: operatorPassword },
    });
    expect(signed.status()).toBe(200);
    const publisher = adminSessionSchema.parse(await signed.json());
    const stored = await request.get(`${origins.api}/v1/admin/catalog/products/${id}`, {
      headers: { authorization: `Bearer ${publisher.token}` },
    });
    expect(stored.status()).toBe(200);
    const record = productSchema.parse(await stored.json());
    const snapshot = productInputSchema.parse({
      name: record.name,
      slug: record.slug,
      type: record.type,
      categoryId: record.categoryId,
      facts: record.facts,
      texts: record.texts,
    });
    const operator = await owner.query<{ id: string }>('SELECT id FROM operators WHERE email = $1', [publisherEmail]);
    const publisherId = operator.rows[0]?.id;
    if (!publisherId) throw new Error('Missing real publisher');
    await owner.query(
      `INSERT INTO product_citations (id, product_id, chemical_key, citation_class, title, fact)
       VALUES ($1, $2, $3, 'publication', $4, 'Stored editorial fact')`,
      [randomUUID(), id, `support-evidence-${suffix}`, title],
    );
    await owner.query(
      `INSERT INTO publications
       (id, kind, entry_id, version, snapshot, published_by, published_at, visible_from)
       VALUES ($1, 'product', $2, 1, $3::jsonb, $4, now(), now())`,
      [randomUUID(), id, JSON.stringify(snapshot), publisherId],
    );
    await page.goto(`${origins.backoffice}/entrar`);
    await page.getByLabel('E-mail').fill(createOperator('support'));
    await page.getByLabel('Senha').fill(operatorPassword);
    await page.getByRole('button', { name: 'Continuar' }).click();
    await expect(page.getByRole('heading', { name: 'Ative a verificação em duas etapas' })).toBeVisible();
    const secret = (await page.getByTestId('totp-secret').textContent())?.trim();
    if (!secret) throw new Error('Missing real support enrollment');
    await page.getByLabel('Código').fill(operatorCode(secret));
    await page.getByRole('button', { name: 'Verificar', exact: true }).click();
    await expect(page).toHaveURL(/\/painel$/u);
    const privateReads: string[] = [];
    page.on('request', (input) => {
      const path = new URL(input.url()).pathname;
      if (path.endsWith(`/${id}/provenance`)) privateReads.push(path);
    });
    const citations = page.waitForResponse((answer) => new URL(answer.url()).pathname === `/v1/admin/products/${id}/citations` && answer.status() === 200);
    const history = page.waitForResponse((answer) => new URL(answer.url()).pathname === `/v1/admin/catalog/products/${id}/history` && answer.status() === 200);
    await page.goto(`${origins.backoffice}/catalogo/${id}`);
    const citationRead = await citations;
    await history;
    await expect(page.getByRole('tab', { name: 'Proveniência', exact: true })).toHaveCount(0);
    await page.getByRole('tab', { name: 'Guia', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Citações', exact: true })).toBeVisible();
    await expect(page.getByText(title, { exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Histórico de publicações', exact: true })).toBeVisible();
    await expect(page.getByTestId('product-history-list')).toContainText('Versão 1');
    await expect(page.getByRole('button', { name: /Restaurar versão/u })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Salvar rascunho', exact: true })).toHaveCount(0);
    expect(privateReads).toEqual([]);
    const authorization = await citationRead.request().headerValue('authorization');
    if (!authorization) throw new Error('Missing real support authorization');
    const forbidden = await request.get(`${origins.api}/v1/admin/catalog/products/${id}/provenance`, {
      headers: { authorization },
    });
    expect(forbidden.status()).toBe(403);
    const persisted = await owner.query<{ citations: number; versions: number }>(`SELECT (SELECT count(*)::int FROM product_citations WHERE product_id = $1) AS citations,
       (SELECT count(*)::int FROM publications WHERE kind = 'product' AND entry_id = $1) AS versions`, [id]);
    expect(persisted.rows[0]).toEqual({ citations: 1, versions: 1 });
  } finally {
    await owner.end();
  }
});

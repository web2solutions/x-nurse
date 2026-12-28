import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
// eslint-disable-next-line import/no-relative-packages -- isolated browser workspace source
import { adminSessionSchema } from '../packages/contracts/src/admin-auth';
import { origins } from './origins';
import { createOperator, operatorPassword } from './support';
import confirmOfficeWrite from './office-write';
import { db } from './training-support';

test('003/FR-006, 009/FR-029 a saved draft clears only the read channels that actually recover', async ({ page, request }) => {
  test.setTimeout(120_000);
  const id = randomUUID();
  const categoryId = randomUUID();
  const suffix = id.slice(0, 8);
  const name = `Read recovery ${suffix}`;
  const client = await db();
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
    const refusedProvenance = page.waitForResponse((answer) => answer.url().endsWith(`/products/${id}/provenance`) && answer.status() === 403);
    const refusedCitations = page.waitForResponse((answer) => answer.url().endsWith(`/products/${id}/citations`) && answer.status() === 403);
    await page.goto(`${origins.backoffice}/catalogo/${id}`);
    await Promise.all([refusedProvenance, refusedCitations]);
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
    await client.end();
  }
});

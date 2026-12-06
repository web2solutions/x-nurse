import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { expect, test, type Page } from '@playwright/test';
import pg from 'pg';
import { origins } from './origins';

// S2 (XNU-80): an operator edits the catalog in the backoffice, the API writes Postgres, and the
// public site reads the published product from the API at request time. Real screens, real API,
// real Postgres.

const { backoffice, site } = origins;
const password = 'operator long password';

function createOperator(roles: string): string {
  const email = `e2e-catalog-${randomUUID()}@example.test`;
  execFileSync('pnpm', ['--filter', '@x-nurse/adapters', 'operator:create'], {
    env: {
      ...process.env, OPERATOR_EMAIL: email, OPERATOR_PASSWORD: password, OPERATOR_ROLES: roles,
    },
    stdio: 'pipe',
  });
  return email;
}

/** Signs in a role without a second factor. The token lives in memory, so stay in the app. */
async function signIn(page: Page, email: string) {
  await page.goto(`${backoffice}/entrar`);
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(password);
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page).toHaveURL(/\/painel$/u);
  await page.getByRole('link', { name: 'Catálogo' }).first().click();
  await expect(page).toHaveURL(/\/catalogo$/u);
}

test('AC-023.1 AC-019.1 publishing needs both summaries, then the site shows the product on the next load', async ({ page, browser }) => {
  test.setTimeout(120_000);
  const suffix = randomUUID().slice(0, 8);
  const slug = `e2e-peptide-${suffix}`;
  const name = `E2E Peptide ${suffix}`;
  const categoryPt = `Recuperação ${suffix}`;
  await signIn(page, createOperator('catalog editor'));

  await page.getByLabel('Nome da categoria (PT)').fill(categoryPt);
  await page.getByLabel('Nome da categoria (EN)').fill(`Recovery ${suffix}`);
  await page.getByLabel('Slug da categoria').fill(`recuperacao-${suffix}`);
  await page.getByRole('button', { name: 'Criar categoria' }).click();

  // The empty state adds a second "Novo produto" link on a fresh CI database.
  await page.getByRole('link', { name: 'Novo produto' }).first().click();
  await page.getByLabel('Nome', { exact: true }).fill(name);
  await page.getByLabel('Slug', { exact: true }).fill(slug);
  await page.getByLabel('Categoria').selectOption({ label: categoryPt });
  await page.getByLabel('Meia-vida').fill('4 horas');
  await page.getByLabel('Resumo (PT)').fill('Resumo publicado pelo teste.');
  await page.getByRole('button', { name: 'Salvar rascunho' }).click();
  await expect(page.getByRole('status')).toHaveText('Rascunho salvo.');
  await expect(page.getByTestId('product-status')).toHaveText('Rascunho');

  // A draft is not public.
  const visitor = await browser.newPage();
  const draft = await visitor.goto(`${site}/peptideos/${slug}`);
  expect(draft?.status()).toBe(404);

  // Publishing is a public impact action: it asks for confirmation first (009/FR-008).
  await page.getByRole('button', { name: 'Publicar' }).click();
  await expect(page.getByRole('dialog', { name: 'Publicar no catálogo público?' })).toBeVisible();
  await page.getByRole('button', { name: 'Publicar no site' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Não publicado' })).toHaveText('Não publicado. Faltam: resumo em inglês.');
  await expect(page.getByTestId('product-status')).toHaveText('Rascunho');

  await page.getByLabel('Resumo (EN)').fill('Summary published by the test.');
  await page.getByRole('button', { name: 'Salvar rascunho' }).click();
  await expect(page.getByRole('status')).toHaveText('Rascunho salvo.');
  await page.getByRole('button', { name: 'Publicar' }).click();
  await page.getByRole('button', { name: 'Publicar no site' }).click();
  await expect(page.getByRole('status')).toHaveText('Produto publicado. O site já mostra esta versão.');
  await expect(page.getByTestId('product-status')).toHaveText('Publicado');

  await visitor.goto(`${site}/peptideos/${slug}`);
  await expect(visitor.getByRole('heading', { level: 1 })).toHaveText(name);
  await expect(visitor.getByTestId('product-summary')).toHaveText('Resumo publicado pelo teste.');
  await expect(visitor.getByText('4 horas')).toBeVisible();

  await visitor.goto(`${site}/peptideos?q=${encodeURIComponent(name)}`);
  await expect(visitor.getByRole('link', { name: new RegExp(name, 'u') })).toBeVisible();
  await visitor.close();
});

test('AC-003.1 an affiliate finance operator is denied the catalog, and the API audits the attempt', async ({ page }) => {
  test.setTimeout(120_000);
  const email = createOperator('affiliate finance');
  await signIn(page, email);
  await expect(page.getByRole('alert')).toHaveText('Seu papel não permite esta ação no catálogo.');

  const owner = new pg.Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
  await owner.connect();
  try {
    const { rows } = await owner.query<{ action: string; result: string }>(
      `SELECT DISTINCT a.action, a.result FROM audit_events a
       JOIN operators o ON o.id::text = a.operator_id::text
       WHERE o.email = $1 AND a.action LIKE 'catalog:%'`,
      [email],
    );
    expect(rows).toEqual([{ action: 'catalog:read', result: 'rejected' }]);
  } finally {
    await owner.end();
  }
});

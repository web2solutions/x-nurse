import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import confirmOfficeWrite from './office-write';
import { origins, ptSite } from './origins';
import { db } from './nutrition-support';
import { createOperator, operatorPassword, publishProduct } from './support';
import { totp } from './training-support';

// 023: the catalog editor marks a control stack and stores a context. Nothing is seeded.
// The public list shows the marked members and the stored collateral. Real screens, API,
// and Postgres.

const { backoffice, site } = origins;

async function signInEditor(page: Page) {
  const email = createOperator('catalog editor');
  await page.goto(`${backoffice}/entrar`);
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(operatorPassword);
  await page.getByRole('button', { name: 'Continuar' }).click();
  const enroll = page.getByRole('heading', { name: 'Ative a verificação em duas etapas' });
  await expect(enroll.or(page.getByRole('heading', { name: 'Painel' }))).toBeVisible();
  if (await enroll.isVisible()) {
    const secret = (await page.getByTestId('totp-secret').textContent())!.trim();
    await page.getByLabel('Código').fill(totp(secret));
    await page.getByRole('button', { name: 'Verificar' }).click();
  }
  await expect(page).toHaveURL(/\/painel$/u);
}

test('the operator marks a control stack and stores a harm-control context', async ({
  page, request,
}) => {
  test.setTimeout(180_000);
  const suffix = randomUUID().slice(0, 8);
  const stackSlug = `stack-e2e-${suffix}`;
  const stackName = `Stack e2e ${suffix}`;
  const collateral = `Colateral e2e ${suffix}`;
  const product = await publishProduct(request, {
    sealedShelfDays: null, reconstitutedShelfDays: null,
  }, 'supply');
  const stackId = randomUUID();
  const seed = await db();
  try {
    await seed.query(
      'INSERT INTO stacks (id, slug, name, summary) VALUES ($1, $2, $3, $4)',
      [stackId, stackSlug, stackName, 'Resumo.'],
    );
    await seed.query(
      `INSERT INTO collaterals (slug, name, label, summary, position)
       VALUES ($1, $2, $2, 'Colateral do teste.', 90)`,
      [`colateral-e2e-${suffix}`, collateral],
    );
    await seed.query(
      `INSERT INTO stack_members
         (id, stack_id, position, compound_slug, compound_name, week_from, week_to, span,
          dose_min, dose_max, unit)
       VALUES ($1, $2, 0, $3, $4, 1, 4, 'week', 1, 1, 'mg')`,
      [randomUUID(), stackId, product.slug, product.name],
    );
  } finally {
    await seed.end();
  }
  try {
    await signInEditor(page);
    await page.getByRole('link', { name: 'Contextos' }).click();
    await expect(page).toHaveURL(/\/controle-de-danos\/contextos$/u);
    await page.getByRole('tab', { name: 'Stacks', exact: true }).click();
    const row = page.locator('li').filter({ hasText: stackName });
    await row.getByRole('button', { name: 'Marcar controle' }).click();
    await confirmOfficeWrite(page);
    await expect(row.getByRole('button', { name: 'Tirar marca' })).toBeVisible();

    await page.getByRole('tab', { name: 'Contextos', exact: true }).click();
    await page.getByRole('button', { name: 'Gravar contexto' }).click();
    await page.getByLabel('Produto').selectOption(product.slug);
    await page.getByLabel('Colateral').selectOption(collateral);
    await page.getByRole('button', { name: 'Gravar contexto' }).click();
    await confirmOfficeWrite(page);
    await expect(page.getByTestId('harm-context-table').getByRole('cell', { name: collateral }))
      .toBeVisible();

    await page.goto(`${ptSite(site, '/controle-de-danos')}`);
    await expect(page.getByRole('region', { name: collateral })
      .getByRole('link', { name: product.name })).toBeVisible();
  } finally {
    await product.archive();
    const cleanup = await db();
    try {
      await cleanup.query('DELETE FROM harm_control_contexts WHERE collateral = $1', [collateral]);
      await cleanup.query('DELETE FROM collaterals WHERE name = $1', [collateral]);
      await cleanup.query('DELETE FROM stacks WHERE id = $1', [stackId]);
    } finally {
      await cleanup.end();
    }
  }
});

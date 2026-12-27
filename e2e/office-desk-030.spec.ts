import { spawnSync } from 'node:child_process';
import { expect, test, type Page } from '@playwright/test';
import EngineeringProcess from '../tools/tooling/engineering-process.mjs';
import { origins } from './origins';
import { createOperator, operatorPassword } from './support';
import { db } from './training-support';

// 009/FR-030, AC-030.1 to AC-030.10. The desk shows the stored record. Real screen,
// real API, real Postgres.

const { backoffice, api } = origins;

async function ensureCatalog() {
  const client = await db();
  try {
    const { rows } = await client.query<{ slug: string }>(
      "SELECT slug FROM products WHERE slug = 'atorvastatin'",
    );
    if (rows.length > 0) return;
  } finally {
    await client.end();
  }
  const seeded = spawnSync(
    process.execPath,
    new EngineeringProcess().cliArguments('tools/seed/src/seed-cli.ts'),
    { env: process.env, encoding: 'utf8' },
  );
  expect(seeded.status, `${seeded.stdout}\n${seeded.stderr}`).toBe(0);
}

async function signInEditor(page: Page) {
  await page.goto(`${backoffice}/entrar`);
  await page.getByLabel('E-mail').fill(createOperator('catalog editor'));
  await page.getByLabel('Senha').fill(operatorPassword);
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page).toHaveURL(/\/painel$/u);
}

test.beforeAll(async () => {
  await ensureCatalog();
});

test('009/AC-030.1 to AC-030.4 the context desk names the stored harm facts', async ({ page }) => {
  test.setTimeout(180_000);
  await signInEditor(page);
  await page.goto(`${backoffice}/controle-de-danos/contextos?colateral=Colesterol`);
  const atorvastatin = page.getByRole('row').filter({ hasText: 'Atorvastatin' });
  await expect(atorvastatin).toContainText('Sem ciclo gravado');
  await expect(atorvastatin).toContainText('Sem queixa gravada');
  await expect(atorvastatin).toContainText('Sem sexo gravado');
  await expect(atorvastatin).toContainText('Sem mitigação gravada');
  await expect(atorvastatin).not.toContainText('—');

  const coq10 = page.getByRole('row').filter({ hasText: 'Coenzyme Q10' }).filter({ hasText: 'Colesterol' });
  await expect(coq10).toContainText('Durante o ciclo');

  await page.goto(`${backoffice}/controle-de-danos/contextos?colateral=DHT`);
  await expect(page.getByRole('row').filter({ hasText: 'Saw Palmetto' }).filter({ hasText: 'Próstata' })).toBeVisible();
  await expect(
    page.getByRole('row').filter({ hasText: 'Saw Palmetto' }).filter({ hasText: 'Virilização' }),
  ).toContainText('Feminino');

  await page.goto(`${backoffice}/controle-de-danos/contextos?aba=stacks`);
  const stack = page.getByRole('listitem').filter({ hasText: 'Aesthetic Lean Bulk SARM Stack' });
  await expect(stack).toContainText('Moderate');
  await expect(stack).toContainText('Semanas 1 a 12');
  await expect(stack).toContainText('6 compostos');
  await expect(stack).toContainText('Sem marca');
  await stack.getByRole('button', { name: 'Aesthetic Lean Bulk SARM Stack' }).click();
  await expect(stack).toContainText('RAD-140');
  await expect(stack).toContainText('15 mg');
  await expect(stack).toContainText('AM daily');

  await page.goto(`${backoffice}/controle-de-danos/contextos`);
  await page.getByRole('button', { name: 'Gravar contexto' }).click();
  await page.getByLabel('Colateral').selectOption('Colesterol');
  await expect(page.getByText('O HDL cai e o LDL sobe.')).toBeVisible();
  await expect(page.getByText('Medir HDL e LDL periodicamente.')).toBeVisible();
  await expect(page.getByLabel('Mitigação')).toHaveValue('');
});

test('009/AC-030.5 to AC-030.9 the catalog desks show the stored facts and the named gaps', async ({ page }) => {
  test.setTimeout(180_000);
  await signInEditor(page);

  const client = await db();
  let sequence = '';
  let fiber = '';
  try {
    const product = await client.query<{ sequence: string | null }>(
      `SELECT guide->'scalars'->>'aminoAcidSequence' AS sequence
         FROM products WHERE slug = 'bpc-157'`,
    );
    sequence = product.rows[0]?.sequence ?? '';
    const food = await client.query<{ fiber: string | null }>(
      `SELECT n.working::text AS fiber FROM foods f
         JOIN food_nutrients n ON n.food_id = f.id
        WHERE f.name_pt = 'Abacate' AND n.nutrient = 'fiber' LIMIT 1`,
    );
    fiber = food.rows[0]?.fiber ?? '';
  } finally {
    await client.end();
  }
  const storedSequence = sequence;

  await page.goto(`${backoffice}/controle-de-danos/farmacos?aba=proveniencia`);
  await page.getByLabel('Buscar produto').fill('Clascoterone');
  const provenance = page.getByRole('button').filter({ hasText: 'Clascoterone' });
  await expect(provenance).toContainText('Meia-vida');
  await expect(provenance).toContainText('sem dado');
  await provenance.click();
  await expect(page.getByTestId('product-fact-panel')).toContainText('Clascoterone · Meia-vida');
  await expect(page.getByTestId('product-fact-panel')).toContainText('Falta a meia-vida');
  await expect(page.getByTestId('product-fact-panel')).toContainText('Nenhuma fonte trouxe este dado');
  await expect(page.getByTestId('catalog-open-issues')).toHaveCount(0);

  await page.goto(`${backoffice}/nutricao/alimentos`);
  await page.getByLabel('Buscar', { exact: true }).fill('Abacate');
  const foodRow = page.getByTestId('food-row-59ac98bc-cccf-4115-bb81-e96b3a5ca08e');
  await expect(foodRow).toContainText('Sem índice');
  await expect(foodRow).not.toContainText('—');
  await foodRow.getByRole('button', { name: 'Abrir linha' }).click();
  await expect(page.getByText('Falta o índice glicêmico')).toBeVisible();
  await expect(page.getByText('Avocado')).toBeVisible();
  if (fiber) {
    await expect(page.getByTestId('food-detail-59ac98bc-cccf-4115-bb81-e96b3a5ca08e')).toContainText(`${fiber} g`);
  }

  await page.goto(`${backoffice}/farmacologia/peptideos`);
  await page.getByLabel('Buscar neste catálogo').fill('BPC-157');
  await page.getByRole('row').filter({ hasText: 'BPC-157' }).getByRole('button', { name: 'Abrir linha' }).click();
  if (storedSequence) {
    await expect(page.getByText(storedSequence)).toBeVisible();
  } else {
    await expect(page.getByText('Falta a sequência')).toBeVisible();
    await expect(page.getByText('Sem sequência gravada.')).toBeVisible();
    await expect(page.getByText('Sem reconstituição gravada')).toBeVisible();
  }

  await page.getByLabel('Buscar neste catálogo').fill('Ipamorelin');
  const ipamorelin = page.getByRole('row').filter({ hasText: 'Ipamorelin' });
  await expect(ipamorelin).toContainText('Sem meia-vida');
  await expect(ipamorelin).not.toContainText('—');

  await page.goto(`${backoffice}/medicina-esportiva/exercicios`);
  await page.getByLabel('Buscar exercício').fill('Agachamento');
  await page.getByRole('row').filter({ hasText: 'Agachamento' }).first()
    .getByRole('button', { name: 'Abrir linha' })
    .click();
  await expect(page.getByText('legs', { exact: true })).toBeVisible();
  await expect(page.getByText('barbell', { exact: true })).toBeVisible();

  await page.goto(`${backoffice}/medicina-esportiva/programas`);
  await page.getByLabel('Buscar programa').fill('Força base');
  await page.getByRole('row').filter({ hasText: 'Força base 5×5' })
    .getByRole('button', { name: 'Abrir linha' }).click();
  await expect(page.getByText('Dia A')).toBeVisible();
  await expect(page.getByText('Agachamento · 5 séries · 5 repetições').first()).toBeVisible();

  await page.goto(`${backoffice}/auditoria`);
  await page.locator('tbody tr').first().click();
  await expect(page.getByText('Justificativa', { exact: true })).toBeVisible();
  await expect(page.getByText('Sem justificativa gravada')).toBeVisible();
});

test('009/AC-030.10 a reload keeps the signed-in desk', async ({ page }) => {
  test.setTimeout(120_000);
  await signInEditor(page);
  await page.goto(`${backoffice}/controle-de-danos/contextos`);
  await expect(page.getByRole('heading', { name: 'Contextos' })).toBeVisible();
  await page.reload();
  await expect(page).toHaveURL(/\/controle-de-danos\/contextos$/u);
  await expect(page.getByRole('heading', { name: 'Contextos' })).toBeVisible();
  await expect(page.getByLabel('E-mail')).toHaveCount(0);
});

test('009/FR-020 the domain BI reads follow the role matrix', async ({ request }) => {
  const editor = await request.post(`${api}/v1/admin/auth/sign-in`, {
    data: { email: createOperator('catalog editor'), password: operatorPassword },
  });
  const editorToken = (await editor.json() as { token: string }).token;
  const finance = await request.post(`${api}/v1/admin/auth/sign-in`, {
    data: { email: createOperator('affiliate finance'), password: operatorPassword },
  });
  const financeToken = (await finance.json() as { token: string }).token;
  const paths = ['nutrition', 'pharmacology', 'sports', 'harm'] as const;
  await paths.reduce(async (previous, path) => {
    await previous;
    const allowed = await request.get(`${api}/v1/admin/bi/${path}`, {
      headers: { authorization: `Bearer ${editorToken}` },
    });
    expect(allowed.status(), path).toBe(200);
    const denied = await request.get(`${api}/v1/admin/bi/${path}`, {
      headers: { authorization: `Bearer ${financeToken}` },
    });
    expect(denied.status(), path).toBe(403);
  }, Promise.resolve());
});

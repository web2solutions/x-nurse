import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import EngineeringProcess from '../tools/tooling/engineering-process.mjs';
import { origins } from './origins';
import { createOperator, openSheetTab, operatorPassword } from './support';
import confirmOfficeWrite from './office-write';
import { db, totp } from './training-support';

// 009/FR-030, AC-030.1 to AC-030.10. The desk shows the stored record. Real screen,
// real API, real Postgres.

const { backoffice, api } = origins;

const SEED_LOCK = 900_021;

async function ensureCatalog() {
  const client = await db();
  try {
    await client.query('SELECT pg_advisory_lock($1::bigint)', [SEED_LOCK]);
    const ready = await client.query<{ n: string; sequence: string | null }>(
      `SELECT
         (SELECT count(*)::text FROM products
           WHERE slug IN ('atorvastatin', 'acetic-acid-water')) AS n,
         (SELECT guide->'scalars'->>'aminoAcidSequence' FROM products
           WHERE slug = 'bpc-157') AS sequence`,
    );
    if (ready.rows[0]?.n === '2' && ready.rows[0]?.sequence) return;
    const seeded = spawnSync(
      process.execPath,
      new EngineeringProcess().cliArguments('tools/seed/src/seed-cli.ts'),
      { env: process.env, encoding: 'utf8' },
    );
    expect(seeded.status, `${seeded.stdout}\n${seeded.stderr}`).toBe(0);
    const guides = JSON.parse(readFileSync('seed/peptide-guide.json', 'utf8')) as {
      guides: { slug: string }[];
    };
    const wanted = ['bpc-157', 'acetic-acid-water'];
    const rows = guides.guides.filter((row) => wanted.includes(row.slug));
    expect(rows).toHaveLength(wanted.length);
    const dir = mkdtempSync(join(tmpdir(), 'desk-guide-'));
    const file = join(dir, 'guide.json');
    writeFileSync(file, JSON.stringify({ guides: rows }));
    const imported = spawnSync(
      process.execPath,
      new EngineeringProcess().cliArguments('packages/adapters/src/import-guides-cli.ts', [file]),
      { env: process.env, encoding: 'utf8' },
    );
    expect(imported.status, `${imported.stdout}\n${imported.stderr}`).toBe(0);
  } finally {
    await client.query('SELECT pg_advisory_unlock($1::bigint)', [SEED_LOCK]);
    await client.end();
  }
}

async function signInEditor(page: Page) {
  await page.goto(`${backoffice}/entrar`);
  await page.getByLabel('E-mail').fill(createOperator('catalog editor'));
  await page.getByLabel('Senha').fill(operatorPassword);
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page).toHaveURL(/\/painel$/u);
}

test.describe.configure({ timeout: 120_000 });

test.beforeAll(async () => {
  test.setTimeout(360_000);
  await ensureCatalog();
});

test('009/AC-030.1 to AC-030.4 the context desk names the stored harm facts', async ({ page }) => {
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
  await page.getByRole('row').filter({
    has: page.getByRole('link', { name: 'BPC-157', exact: true }),
  }).getByRole('button', { name: 'Abrir linha' }).click();
  expect(storedSequence).toBe('Gly-Glu-Pro-Pro-Pro-Gly-Lys-Pro-Ala-Asp-Asp-Ala-Gly-Leu-Val');
  await expect(page.getByText(storedSequence)).toBeVisible();
  const prep = await db();
  let reconstitution: { vial?: string; ml?: string; concentration?: string }[] = [];
  let syringeUnits: string | null = null;
  try {
    const stored = await prep.query<{
      reconstitution: { vial?: string; ml?: string; concentration?: string }[] | null;
      syringe: string | null;
    }>(
      `SELECT guide->'reconstitution' AS reconstitution,
              guide->'syringe'->>'units' AS syringe
         FROM products WHERE slug = 'bpc-157'`,
    );
    reconstitution = stored.rows[0]?.reconstitution ?? [];
    syringeUnits = stored.rows[0]?.syringe ?? null;
  } finally {
    await prep.end();
  }
  const use = page.getByTestId('catalog-use');
  expect(reconstitution.length).toBe(4);
  await reconstitution.reduce(async (previous, line) => {
    await previous;
    const vial = line.vial ? String(line.vial) : 'Sem frasco';
    const ml = line.ml ? `${String(line.ml)} ml` : 'Sem volume gravado';
    const concentration = line.concentration
      ? String(line.concentration)
      : 'Sem concentração gravada';
    await expect(use.getByText(`Frasco ${vial} · ${ml} · ${concentration}`)).toBeVisible();
  }, Promise.resolve());
  expect(syringeUnits).toBeTruthy();
  await expect(use.getByText(`${syringeUnits} unidades`)).toBeVisible();

  await page.getByLabel('Buscar neste catálogo').fill('Acetic');
  const acetic = page.getByRole('row').filter({ hasText: 'Acetic acid water' });
  await expect(acetic).toContainText('Sem via');
  await expect(acetic).toContainText('Sem meia-vida');

  await page.getByLabel('Buscar neste catálogo').fill('Ipamorelin');
  const ipamorelin = page.getByRole('row').filter({
    has: page.getByRole('link', { name: 'Ipamorelin', exact: true }),
  });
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

test('009/AC-030.9 stored editorial, account, and feedback text stay whole', async ({ page }) => {
  await signInEditor(page);
  await page.goto(`${backoffice}/artigos`);
  await expect(page.getByText('Como reconstituir um peptídeo')).toBeVisible();
  await page.goto(`${backoffice}/auditoria`);
  await page.locator('tbody tr').first().click();
  await expect(page.getByText('Justificativa', { exact: true })).toBeVisible();
  await expect(page.getByText('Sem justificativa gravada')).toBeVisible();

  await page.goto(`${backoffice}/entrar`);
  await page.getByRole('button', { name: 'Sair' }).click();
  await page.getByLabel('E-mail').fill(createOperator('support'));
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

  await page.goto(`${backoffice}/contas`);
  // Contas shows the 25 most recent accounts. The seed account is found by search.
  await page.getByLabel('Buscar contas').fill('cliente@x-nurse.test');
  await page.getByRole('button', { name: 'Buscar' }).click();
  await expect(page.getByTestId('accounts-table').getByText('cliente@x-nurse.test')).toBeVisible();

  await page.goto(`${backoffice}/feedback`);
  await expect(page.getByText('O lembrete da dose das 8h não tocou hoje.')).toBeVisible();
});

test('009/AC-030.10 a reload keeps the signed-in desk', async ({ page }) => {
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

test('009/FR-019, 009/FR-030 unchecking refrigeration persists and an identity edit keeps the stored preparation', async ({ page }) => {
  const id = randomUUID();
  const suffix = id.slice(0, 8);
  const name = `Review peptide ${suffix}`;
  const owner = await db();
  let preparation: unknown;
  try {
    const inserted = await owner.query(
      `INSERT INTO products
       SELECT (jsonb_populate_record(NULL::products,
         to_jsonb(p) || jsonb_build_object(
           'id', $1::text, 'slug', $2::text, 'name', $3::text,
           'lifecycle', 'draft', 'needs_refrigeration', true
         ))).*
         FROM products p WHERE p.slug = 'bpc-157' RETURNING guide`,
      [id, `review-peptide-${suffix}`, name],
    );
    expect(inserted.rows).toHaveLength(1);
    preparation = inserted.rows[0]?.guide;
  } finally {
    await owner.end();
  }
  await signInEditor(page);
  await page.goto(`${backoffice}/catalogo/${id}`);
  await openSheetTab(page, 'Frasco, reconstituição e dose');
  const refrigeration = page.getByRole('checkbox', { name: 'Precisa de refrigeração' });
  await expect(refrigeration).toBeChecked();
  await refrigeration.uncheck();
  await page.getByRole('button', { name: 'Salvar rascunho' }).click();
  await confirmOfficeWrite(page);
  await expect(page.getByRole('status')).toContainText('Rascunho salvo');
  await page.reload();
  await openSheetTab(page, 'Frasco, reconstituição e dose');
  await expect(refrigeration).not.toBeChecked();

  await page.goto(`${backoffice}/farmacologia/peptideos?q=${encodeURIComponent(name)}`);
  const row = page.getByRole('row').filter({ has: page.getByRole('link', { name, exact: true }) });
  await row.getByRole('button', { name: 'Abrir linha' }).click();
  await page.getByRole('tab', { name: 'Edição', exact: true }).click();
  await page.getByLabel('Nome', { exact: true }).fill(`${name} edited`);
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  await confirmOfficeWrite(page);
  const stored = await db();
  try {
    await expect.poll(async () => {
      type Stored = { name: string; needs_refrigeration: boolean; guide: unknown };
      const found = await stored.query<Stored>('SELECT name, needs_refrigeration, guide FROM products WHERE id = $1', [id]);
      return found.rows[0];
    }).toMatchObject({ name: `${name} edited`, needs_refrigeration: false, guide: preparation });
  } finally {
    await stored.end();
  }
});

test('009/AC-028.3 the selected route fact keeps the real catalog list mounted', async ({ page }) => {
  await signInEditor(page);
  await page.goto(`${backoffice}/farmacologia/peptideos?q=BPC-157`);
  const table = page.getByTestId('catalog-table');
  const row = table.getByRole('row').filter({ has: page.getByRole('link', { name: 'BPC-157', exact: true }) });
  await row.getByRole('cell').filter({ hasText: 'Subcutânea' }).getByRole('button').click();
  await expect(page.getByTestId('product-fact-panel')).toContainText('BPC-157 · Via principal');
  await expect(page.getByTestId('product-fact-panel')).toContainText('SubQ');
  await expect(table).toBeVisible();
  await expect(row).toContainText('Subcutânea');
  await expect(page).toHaveURL(/fato=primaryRoute/u);
  await expect(page.getByRole('tab', { name: 'Lista', exact: true })).toHaveAttribute('aria-selected', 'true');
});

test('009/AC-020.15, 009/AC-020.17 outside-use dashboards list stored blends and programs without supplement reconstitution', async ({ page }) => {
  await signInEditor(page);
  await page.goto(`${backoffice}/farmacologia?aba=fora&tipo=blends`);
  await expect(page.getByRole('tab', { name: /^Blends/u })).toHaveAttribute('aria-selected', 'true');
  const owner = await db();
  let blendName = '';
  let programTitle = '';
  try {
    const blends = await owner.query<{ name: string }>(
      `SELECT p.name FROM products p WHERE p.type = 'blend' AND p.lifecycle = 'published'
        AND NOT EXISTS (SELECT 1 FROM inventory_items i WHERE i.product_id = p.id)
        ORDER BY p.name LIMIT 1`,
    );
    blendName = blends.rows[0]?.name ?? '';
    const programs = await owner.query<{ title: string }>('SELECT title FROM programs ORDER BY title LIMIT 1');
    programTitle = programs.rows[0]?.title ?? '';
  } finally {
    await owner.end();
  }
  if (blendName) await expect(page.getByRole('row').filter({ hasText: blendName })).toBeVisible();
  else await expect(page.getByText('Nenhum produto fora do estoque.')).toBeVisible();
  await page.getByRole('tab', { name: /^Suplementos/u }).click();
  await expect(page.getByRole('columnheader', { name: 'Reconstituição' })).toHaveCount(0);
  await page.goto(`${backoffice}/medicina-esportiva?aba=fora`);
  expect(programTitle).not.toBe('');
  await expect(page.getByRole('table', { name: 'Programas da biblioteca' }).getByRole('row').filter({ hasText: programTitle })).toBeVisible();
});

import { execFileSync, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import EngineeringProcess from '../tools/tooling/engineering-process.mjs';
import { origins } from './origins';
import { createOperator, operatorPassword } from './support';
import { db } from './training-support';

// 009/AC-021.1, AC-021.2, AC-022.1 to AC-022.6. Real screen, real API, real Postgres.

const { backoffice } = origins;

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

test.describe.configure({ timeout: 360_000 });

test.beforeEach(async () => {
  await ensureCatalog();
});

test('009/AC-021.1 a missing screen keeps the menu and the rest of the backoffice', async ({ page }) => {
  await signInEditor(page);
  await page.goto(`${backoffice}/catalogo/00000000-0000-4000-8000-000000000099`);
  await expect(page.getByRole('navigation', { name: 'Principal' })).toBeVisible();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.locator('body')).not.toContainText('Bearer ');
  await page.getByRole('link', { name: 'Peptídeos' }).first().click();
  await expect(page).toHaveURL(/\/farmacologia\/peptideos$/u);
  await expect(page.getByRole('heading', { name: 'Peptídeos' })).toBeVisible();
});

test('009/AC-021.2 a failed catalog read names the failure and the next action', async ({ page }) => {
  await signInEditor(page);
  await page.route('**/v1/admin/catalog/products**', (route) => route.fulfill({
    status: 500,
    json: { code: 'unexpected', fields: [] },
  }));
  await page.goto(`${backoffice}/farmacologia/peptideos`);
  const alert = page.getByRole('alert');
  await expect(alert).toContainText('O catálogo não respondeu');
  await expect(alert).toContainText('Tente de novo');
  await expect(alert).toContainText('O menu continua disponível');
  await expect(page.locator('body')).not.toContainText('Bearer ');
  await expect(page.getByRole('navigation', { name: 'Principal' })).toBeVisible();
  await page.getByRole('link', { name: 'Peptídeos' }).first().click();
  await expect(page.getByRole('heading', { name: 'Peptídeos' })).toBeVisible();
});

test('009/AC-022.1 the peptide desk shows the list and not the provenance queue', async ({ page }) => {
  await signInEditor(page);
  await page.goto(`${backoffice}/farmacologia/peptideos`);
  await expect(page.getByTestId('catalog-table')).toBeVisible();
  await expect(page.getByTestId('catalog-open-issues')).toHaveCount(0);
});

test('009/AC-022.2 the provenance tab names each open fact under its product', async ({ page }) => {
  await signInEditor(page);
  await page.goto(`${backoffice}/farmacologia/peptideos?aba=proveniencia`);
  const issues = page.getByTestId('catalog-open-issues');
  await expect(issues).toBeVisible();
  await expect(issues).toContainText(/Meia-vida|Via principal|Nome|sem dado|em conflito/u);
});

test('009/AC-022.3 the import tab shows the recorded run counts', async ({ page }) => {
  const suffix = randomUUID().slice(0, 8);
  execFileSync(process.execPath, new EngineeringProcess().cliArguments('e2e/apply-snapshot.mjs'), {
    env: {
      ...process.env,
      SNAPSHOT_DRAFT: JSON.stringify({
        slug: `run-${suffix}`,
        name: `Run ${suffix}`,
        type: 'peptide',
        categorySlug: `run-cat-${suffix}`,
        categoryNameEn: `Run ${suffix}`,
        categoryNamePt: `Corrida ${suffix}`,
        halfLife: '4.5D',
        primaryRoute: 'IM',
        texts: { summary: { pt: 'Resumo.', en: 'Summary.' } },
      }),
      SNAPSHOT_SOURCE: '',
      SNAPSHOT_PAIRS: '',
    },
    stdio: 'pipe',
  });
  await signInEditor(page);
  await page.goto(`${backoffice}/farmacologia/peptideos?aba=importacoes`);
  await expect(page.getByTestId('import-runs')).toBeVisible();
  await expect(page.getByTestId('import-runs')).toContainText('Concluída');
  await expect(page.getByTestId('import-runs')).toContainText('1 criados');
});

test('009/AC-022.4 the domain dashboard shows records in use and keeps the rest on another tab', async ({ page }) => {
  await signInEditor(page);
  await page.goto(`${backoffice}/farmacologia`);
  await expect(page.getByRole('tab', { name: 'Em uso', exact: true })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Fora do uso', exact: true })).toBeVisible();
  await page.getByRole('tab', { name: 'Fora do uso', exact: true }).click();
  await expect(page.getByRole('tab', { name: 'Fora do uso', exact: true })).toHaveAttribute('aria-selected', 'true');
});

test('009/AC-022.5 the product sheet opens on identity and keeps provenance on its tab', async ({ page }) => {
  await signInEditor(page);
  await page.goto(`${backoffice}/farmacologia/peptideos`);
  await page.getByLabel('Buscar neste catálogo').fill('BPC-157');
  await page.getByTestId('catalog-table').getByRole('link', { name: 'BPC-157', exact: true }).click();
  await expect(page.getByRole('tab', { name: 'Identidade', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByLabel('Nome', { exact: true })).toHaveValue('BPC-157');
  await expect(page.getByTestId('product-provenance')).toBeHidden();
  await page.getByRole('tab', { name: 'Proveniência', exact: true }).click();
  await expect(page.getByTestId('product-provenance')).toBeVisible();
});

test('009/AC-022.6 contexts and control stacks stay on separate tabs', async ({ page }) => {
  await signInEditor(page);
  await page.goto(`${backoffice}/controle-de-danos/contextos`);
  await expect(page.getByRole('heading', { name: 'Contextos gravados' })).toBeVisible();
  await expect(page.getByTestId('harm-stack-list')).toHaveCount(0);
  await page.getByRole('tab', { name: 'Stacks', exact: true }).click();
  await expect(page.getByTestId('harm-stack-list')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Contextos gravados' })).toHaveCount(0);
});

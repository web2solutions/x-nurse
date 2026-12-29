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

test('009/AC-021.1 a rendering failure keeps the menu and recovers the real record', async ({ page }) => {
  await signInEditor(page);
  const owner = await db();
  let id = '';
  try {
    const found = await owner.query<{ id: string }>("SELECT id FROM products WHERE slug = 'bpc-157'");
    id = found.rows[0]?.id ?? '';
  } finally {
    await owner.end();
  }
  expect(id).not.toBe('');
  // Induce a render failure after the real API loads its product. No API reply is mocked.
  await page.addInitScript(() => {
    // eslint-disable-next-line no-extend-native -- browser-only render fault for the boundary proof
    Date.prototype.toLocaleString = function format() {
      throw new Error('Expected rendering failure for 009/AC-021.1');
    };
  });
  const loaded = page.waitForResponse((response) => response.url().endsWith(`/v1/admin/catalog/products/${id}`) && response.ok());
  await page.goto(`${backoffice}/catalogo/${id}`);
  await loaded;
  await expect(page.getByRole('navigation', { name: 'Principal' })).toBeVisible();
  await expect(page.getByTestId('office-error')).toContainText('Esta tela falhou');
  await expect(page.locator('body')).not.toContainText('Expected rendering failure');
  await page.getByRole('link', { name: 'Peptídeos' }).first().click();
  await expect(page).toHaveURL(/\/farmacologia\/peptideos$/u);
  await expect(page.getByTestId('catalog-table')).toBeVisible();
});

test('009/AC-021.2 a real API refusal names the failure and the next action', async ({ page, request }) => {
  await signInEditor(page);
  const signed = await request.post(`${api}/v1/admin/auth/sign-in`, {
    data: { email: createOperator('affiliate finance'), password: operatorPassword },
  });
  expect(signed.status()).toBe(200);
  const { token } = await signed.json() as { token: string };
  // Continue to the real API with a lower-privilege, Postgres-backed session.
  await page.route('**/v1/admin/catalog/products**', (route) => route.continue({
    headers: { ...route.request().headers(), authorization: `Bearer ${token}` },
  }));
  const refused = page.waitForResponse((response) => response.url().includes('/v1/admin/catalog/products') && response.status() === 403);
  await page.goto(`${backoffice}/farmacologia/peptideos`);
  await refused;
  const alert = page.getByRole('alert');
  await expect(alert).toContainText('Seu papel não permite');
  await expect(alert).toContainText('Abra outra mesa ou peça acesso');
  await expect(page.locator('body')).not.toContainText('Bearer ');
  await expect(page.getByRole('navigation', { name: 'Principal' })).toBeVisible();
  await page.unroute('**/v1/admin/catalog/products**');
  await page.getByRole('button', { name: 'Tentar de novo' }).click();
  await expect(page.getByTestId('catalog-table')).toBeVisible();
});

test('009/AC-022.1 the peptide desk shows the list and not the provenance queue', async ({ page }) => {
  await signInEditor(page);
  await page.goto(`${backoffice}/farmacologia/peptideos`);
  await expect(page.getByTestId('catalog-table')).toBeVisible();
  await expect(page.getByTestId('catalog-open-issues')).toHaveCount(0);
});

test('009/AC-022.2 the provenance tab names each open fact under its product', async ({ page }) => {
  const suffix = randomUUID().slice(0, 8);
  const slug = `desk-provenance-${suffix}`;
  const name = `Desk provenance ${suffix}`;
  const category = {
    slug: `desk-provenance-${suffix}`,
    nameEn: `Desk ${suffix}`,
    namePt: `Mesa ${suffix}`,
    color: null,
  };
  // Own both actual source contributions. Other browser files legitimately edit BPC-157.
  execFileSync(process.execPath, new EngineeringProcess().cliArguments('e2e/apply-snapshot.mjs'), {
    env: {
      ...process.env,
      SNAPSHOT_DRAFT: JSON.stringify({
        slug,
        name,
        type: 'peptide',
        categorySlug: category.slug,
        categoryNameEn: category.nameEn,
        categoryNamePt: category.namePt,
        primaryRoute: 'SubQ',
        texts: { summary: { pt: 'Resumo.', en: 'Summary.' } },
      }),
      SNAPSHOT_SOURCE: '',
      SNAPSHOT_PAIRS: '',
    },
    stdio: 'pipe',
  });
  execFileSync(process.execPath, new EngineeringProcess().cliArguments('e2e/guide-attach.mjs'), {
    env: {
      ...process.env,
      GUIDE_ATTACH_ID: randomUUID(),
      GUIDE_ATTACH: JSON.stringify({
        slug,
        name,
        published: true,
        category,
        document: {
          scalars: { primaryRoute: 'subcutaneous' },
          texts: {},
          reconstitution: null,
          syringe: null,
          protocolTiers: null,
          blendComponents: null,
          gaps: [],
        },
        facts: {
          evidenceGrade: null,
          safetyGrade: null,
          regulatoryStatus: null,
          halfLife: null,
          vialSize: null,
          commonDose: null,
          primaryRoute: 'subcutaneous',
          storageTemperature: null,
          needsRefrigeration: false,
          sealedShelfDays: null,
          reconstitutedShelfDays: null,
        },
        referenceUnitPriceUsd: null,
        secondReferenceUnitPriceUsd: null,
      }),
    },
    stdio: 'pipe',
  });
  await signInEditor(page);
  await page.goto(`${backoffice}/farmacologia/peptideos?aba=proveniencia&q=${encodeURIComponent(name)}`);
  const issues = page.getByTestId('catalog-open-issues');
  await expect(issues).toBeVisible();
  const bpc = issues.getByRole('button').filter({ hasText: name });
  await expect(bpc).toContainText('Via principal');
  await expect(bpc).toContainText('em conflito');
  await bpc.click();
  const panel = page.getByTestId('product-fact-panel');
  await expect(panel).toContainText(`${name} · Via principal`);
  await expect(panel).toContainText('SubQ');
  await expect(panel).toContainText('subcutaneous');
  await expect(panel).toContainText('imported-snapshot');
  await expect(panel).toContainText('imported-guide');
});

test('009/AC-022.3 the import tab shows the recorded run counts', async ({ page }) => {
  const suffix = randomUUID().slice(0, 8);
  const snapshotAt = new Date().toISOString();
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
      SNAPSHOT_AT: snapshotAt,
      SNAPSHOT_SOURCE: '',
      SNAPSHOT_PAIRS: '',
    },
    stdio: 'pipe',
  });
  await signInEditor(page);
  await page.goto(`${backoffice}/farmacologia/peptideos?aba=importacoes`);
  await expect(page.getByTestId('import-runs')).toBeVisible();
  const owner = await db();
  let runId = '';
  try {
    const found = await owner.query<{ id: string }>('SELECT id FROM catalog_import_runs WHERE started_at = $1::timestamptz', [snapshotAt]);
    runId = found.rows[0]?.id ?? '';
  } finally {
    await owner.end();
  }
  expect(runId).not.toBe('');
  const run = page.getByTestId(`import-run-${runId}`);
  await expect(run).toContainText('Concluída');
  await expect(run).toContainText('1 criados');
  await expect(run).toContainText('0 falhos');
});

test('009/AC-022.4 the domain dashboard shows records in use and keeps the rest on another tab', async ({ page }) => {
  await signInEditor(page);
  await page.goto(`${backoffice}/farmacologia`);
  await expect(page.getByRole('tab', { name: 'Em uso', exact: true })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Fora do uso', exact: true })).toBeVisible();
  const owner = await db();
  let name = '';
  try {
    const found = await owner.query<{ name: string }>(
      `SELECT p.name FROM inventory_items s JOIN products p ON p.id = s.product_id
        WHERE p.type IN ('peptide', 'steroid', 'SARM', 'supplement', 'blend') LIMIT 1`,
    );
    name = found.rows[0]?.name ?? '';
  } finally {
    await owner.end();
  }
  expect(name).not.toBe('');
  await expect(page.getByRole('row').filter({ hasText: name }).first()).toBeVisible();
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
  const context = page.getByTestId('harm-context-table').getByRole('row').filter({ hasText: 'Atorvastatin' }).first();
  await expect(context).toContainText('Colesterol');
  await expect(context).toContainText('Sem mitigação gravada');
  await expect(page.getByTestId('harm-stack-list')).toHaveCount(0);
  await page.getByRole('tab', { name: 'Stacks', exact: true }).click();
  await expect(page.getByTestId('harm-stack-list')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Contextos gravados' })).toHaveCount(0);
});

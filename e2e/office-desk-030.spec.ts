import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  expect, test, type APIRequestContext, type Page,
} from '@playwright/test';
import { randomUUID } from 'node:crypto';
// eslint-disable-next-line import/no-relative-packages -- isolated browser workspace source
import { peptideGuideSchema, productProvenanceSchema, productSchema } from '../packages/contracts/src/catalog';
// eslint-disable-next-line import/no-relative-packages -- isolated browser workspace source
import { feedbackListSchema, feedbackSentSchema } from '../packages/contracts/src/feedback';
import EngineeringProcess from '../tools/tooling/engineering-process.mjs';
import { origins } from './origins';
import { createOperator, openSheetTab, operatorPassword } from './support';
import confirmOfficeWrite from './office-write';
import { db, totp } from './training-support';
import { member, bearer } from './nutrition-support';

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

/** A complete stored guide, independent of other files that edit the shared seed (009/T-055). */
async function ownedDeskPeptide() {
  const source: unknown = JSON.parse(readFileSync('seed/peptide-guide.json', 'utf8'));
  if (!source || typeof source !== 'object' || !('guides' in source) || !Array.isArray(source.guides)) {
    throw new Error('Expected the committed guide collection.');
  }
  const record = source.guides.find((one: unknown) => (
    one !== null && typeof one === 'object' && 'slug' in one && one.slug === 'bpc-157'
  ));
  const guide = peptideGuideSchema.parse(record);
  const id = randomUUID();
  const slug = `desk-bpc-${id}`;
  const name = `Guia da mesa ${id}`;
  const owner = await db();
  try {
    const inserted = await owner.query(
      `INSERT INTO products
       SELECT (jsonb_populate_record(NULL::products,
         to_jsonb(p) || jsonb_build_object(
           'id', $1::text, 'slug', $2::text, 'name', $4::text,
           'lifecycle', 'draft', 'guide', $3::jsonb
         ))).*
         FROM products p WHERE p.slug = 'bpc-157' RETURNING id, name, guide`,
      [id, slug, JSON.stringify(guide), name],
    );
    expect(inserted.rows).toHaveLength(1);
    expect(inserted.rows[0]?.name).toBe(name);
    expect(peptideGuideSchema.parse(inserted.rows[0]?.guide)).toEqual(guide);
  } finally {
    await owner.end();
  }
  return {
    id,
    slug,
    name,
    guide,
    remove: async () => {
      const cleanup = await db();
      try {
        const removed = await cleanup.query('DELETE FROM products WHERE id = $1 AND slug = $2 RETURNING id', [id, slug]);
        expect(removed.rows).toEqual([{ id }]);
      } finally {
        await cleanup.end();
      }
    },
  };
}

/** Actual source contributions owned by the selected-route criterion (009/T-058). */
async function ownedRouteConflict() {
  const suffix = randomUUID();
  const slug = `desk-route-${suffix}`;
  const name = `Via da mesa ${suffix}`;
  const category = {
    slug, nameEn: name, namePt: name, color: null,
  };
  let id: string | null = null;
  const remove = async () => {
    const client = await db();
    try {
      const removed = await client.query('DELETE FROM products WHERE slug = $1 RETURNING id', [slug]);
      if (id !== null) expect(removed.rows).toEqual([{ id }]);
      const values = await client.query('SELECT id FROM product_field_values WHERE product_id = $1', [id]);
      expect(values.rows).toEqual([]);
      const categories = await client.query('DELETE FROM product_categories WHERE slug = $1 RETURNING slug', [slug]);
      if (id !== null) expect(categories.rows).toEqual([{ slug }]);
    } finally {
      await client.end();
    }
  };
  const apply = (script: string, values: Record<string, string>) => {
    const result = spawnSync(process.execPath, new EngineeringProcess().cliArguments(script), {
      env: { ...process.env, ...values }, encoding: 'utf8',
    });
    expect(result.status).toBe(0);
  };
  try {
    apply('e2e/apply-snapshot.mjs', {
      SNAPSHOT_DRAFT: JSON.stringify({
        slug,
        name,
        type: 'peptide',
        categorySlug: slug,
        categoryNameEn: name,
        categoryNamePt: name,
        primaryRoute: 'SubQ',
        texts: { summary: { pt: 'Conflito de via da mesa.', en: 'Desk route conflict.' } },
      }),
      SNAPSHOT_SOURCE: '',
      SNAPSHOT_PAIRS: '',
    });
    apply('e2e/guide-attach.mjs', {
      GUIDE_ATTACH_ID: suffix,
      GUIDE_ATTACH: JSON.stringify({
        slug,
        name,
        published: false,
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
    });
    const client = await db();
    try {
      const stored = await client.query<{ id: string; primary_route: string }>('SELECT id, primary_route FROM products WHERE slug = $1', [slug]);
      expect(stored.rows).toHaveLength(1);
      const [product] = stored.rows;
      if (!product) throw new Error('Expected the owned route-conflict product.');
      id = product.id;
      expect(product.primary_route).toBe('SubQ');
      const sources = await client.query(`SELECT value, class, source_key, chosen FROM product_field_values
         WHERE product_id = $1 AND field = 'primaryRoute' ORDER BY source_key`, [id]);
      expect(sources.rows).toEqual([
        {
          value: 'subcutaneous', class: 'x-synth', source_key: 'imported-guide', chosen: false,
        },
        {
          value: 'SubQ', class: 'import', source_key: 'imported-snapshot', chosen: true,
        },
      ]);
    } finally {
      await client.end();
    }
    return {
      id, slug, name, remove,
    };
  } catch (error) {
    await remove();
    throw error;
  }
}

/** A new feedback record owned by this criterion, independent of the shared demo (009/T-057). */
async function ownedDeskFeedback(request: APIRequestContext) {
  const customer = await member(request, 'desk-feedback');
  const message = `O lembrete da dose das 8h não tocou hoje. ${randomUUID()}`;
  let id: string | null = null;
  const remove = async () => {
    const client = await db();
    try {
      if (id !== null) {
        const removed = await client.query(
          'DELETE FROM feedback WHERE id = $1 AND account_id IN (SELECT id FROM accounts WHERE email = $2) RETURNING id',
          [id, customer.email],
        );
        expect(removed.rows).toEqual([{ id }]);
      }
      const removed = await client.query('DELETE FROM accounts WHERE email = $1 RETURNING id', [customer.email]);
      expect(removed.rows).toHaveLength(1);
    } finally { await client.end(); }
  };
  try {
    const created = await request.post(`${api}/v1/app/feedback`, {
      headers: bearer(customer.token),
      data: {
        message, stars: 2, category: 'bug', allowContact: true,
      },
    });
    expect(created.status()).toBe(201);
    id = feedbackSentSchema.parse(await created.json()).id;
    const client = await db();
    try {
      const stored = await client.query(
        'SELECT f.id, f.message, f.state FROM feedback f JOIN accounts a ON a.id = f.account_id WHERE f.id = $1 AND a.email = $2',
        [id, customer.email],
      );
      expect(stored.rows).toEqual([{ id, message, state: 'new' }]);
    } finally { await client.end(); }
    return { id, message, remove };
  } catch (error) {
    await remove();
    throw error;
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
  const owned = await ownedDeskPeptide();
  try {
    await signInEditor(page);

    const client = await db();
    let sequence = '';
    let fiber = '';
    try {
      const product = await client.query<{ sequence: string | null }>(
        `SELECT guide->'scalars'->>'aminoAcidSequence' AS sequence
           FROM products WHERE id = $1 AND slug = $2`,
        [owned.id, owned.slug],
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
    await expect(page.getByLabel('Buscar produto')).toHaveValue('Clascoterone');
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
    await expect(page.getByLabel('Buscar', { exact: true })).toHaveValue('Abacate');
    const foodRow = page.getByTestId('food-row-59ac98bc-cccf-4115-bb81-e96b3a5ca08e');
    await expect(foodRow).toContainText('Sem índice');
    await expect(foodRow).not.toContainText('—');
    await foodRow.getByRole('button', { name: 'Abrir linha' }).click();
    await expect(page.getByText('Falta o índice glicêmico')).toBeVisible();
    await expect(page.getByText('Avocado')).toBeVisible();
    if (fiber) {
      await expect(page.getByTestId('food-detail-59ac98bc-cccf-4115-bb81-e96b3a5ca08e')).toContainText(`${fiber} g`);
    }

    const productRead = page.waitForResponse((answer) => {
      const url = new URL(answer.url());
      return url.pathname === '/v1/admin/catalog/products' && url.searchParams.get('type') === 'peptide';
    }).then(async (answer) => {
      expect(answer.status()).toBe(200);
      const payload: unknown = await answer.json();
      if (!payload || typeof payload !== 'object' || !('products' in payload)) {
        throw new Error('Expected the real product collection.');
      }
      return productSchema.array().parse(payload.products).find((one) => one.id === owned.id);
    });
    await page.goto(`${backoffice}/farmacologia/peptideos`);
    const read = await productRead;
    expect(read?.slug).toBe(owned.slug);
    expect(read?.name).toBe(owned.name);
    expect(read?.guide).toEqual(owned.guide);
    await page.getByLabel('Buscar neste catálogo').fill('BPC-157');
    await expect(page.getByLabel('Buscar neste catálogo')).toHaveValue('BPC-157');
    await expect(page.getByTestId('catalog-table').getByRole('link', {
      name: 'BPC-157', exact: true,
    })).toHaveCount(1);
    await page.getByLabel('Buscar neste catálogo').fill(owned.name);
    await expect(page.getByLabel('Buscar neste catálogo')).toHaveValue(owned.name);
    const bpc = page.getByRole('row').filter({
      has: page.locator(`a[href="/catalogo/${owned.id}"]`).filter({ hasText: owned.name }),
    });
    await expect(bpc.getByRole('link', { name: owned.name, exact: true })).toBeVisible();
    await bpc.getByRole('button', { name: 'Abrir linha' }).click();
    await expect(bpc).toHaveCount(1);
    const detail = bpc.locator('xpath=following-sibling::tr[1]');
    const sequenceFact = detail.locator('dl > div').filter({
      has: page.locator('dt').filter({ hasText: /^Sequência$/u }),
    }).locator('dd');
    expect(storedSequence).toBe('Gly-Glu-Pro-Pro-Pro-Gly-Lys-Pro-Ala-Asp-Asp-Ala-Gly-Leu-Val');
    await expect(sequenceFact).toHaveText(storedSequence);
    await expect(sequenceFact).toBeVisible();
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
           FROM products WHERE id = $1 AND slug = $2`,
        [owned.id, owned.slug],
      );
      reconstitution = stored.rows[0]?.reconstitution ?? [];
      syringeUnits = stored.rows[0]?.syringe ?? null;
    } finally {
      await prep.end();
    }
    const use = detail.getByTestId('catalog-use');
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
    await expect(page.getByLabel('Buscar neste catálogo')).toHaveValue('Acetic');
    const acetic = page.getByRole('row').filter({
      has: page.getByRole('link', { name: 'Acetic acid water', exact: true }),
    });
    await expect(acetic).toContainText('Sem via');
    await expect(acetic).toContainText('Sem meia-vida');

    await page.getByLabel('Buscar neste catálogo').fill('Ipamorelin');
    await expect(page.getByLabel('Buscar neste catálogo')).toHaveValue('Ipamorelin');
    const ipamorelin = page.getByRole('row').filter({
      has: page.getByRole('link', { name: 'Ipamorelin', exact: true }),
    });
    await expect(ipamorelin).toContainText('Sem meia-vida');
    await expect(ipamorelin).not.toContainText('—');

    await page.goto(`${backoffice}/medicina-esportiva/exercicios`);
    await page.getByLabel('Buscar exercício').fill('Agachamento');
    await expect(page.getByLabel('Buscar exercício')).toHaveValue('Agachamento');
    await page.getByRole('row').filter({
      has: page.getByRole('cell', { name: 'Agachamento', exact: true }),
    })
      .getByRole('button', { name: 'Abrir linha' })
      .click();
    await expect(page.getByText('legs', { exact: true })).toBeVisible();
    await expect(page.getByText('barbell', { exact: true })).toBeVisible();

    await page.goto(`${backoffice}/medicina-esportiva/programas`);
    await page.getByLabel('Buscar programa').fill('Força base');
    await expect(page.getByLabel('Buscar programa')).toHaveValue('Força base');
    await page.getByRole('row').filter({ has: page.getByText('Força base 5×5', { exact: true }) })
      .getByRole('button', { name: 'Abrir linha' }).click();
    await expect(page.getByText('Dia A')).toBeVisible();
    await expect(page.getByText('Agachamento · 5 séries · 5 repetições').first()).toBeVisible();

    await page.goto(`${backoffice}/auditoria`);
    await page.locator('tbody tr').first().click();
    await expect(page.getByText('Justificativa', { exact: true })).toBeVisible();
    await expect(page.getByText('Sem justificativa gravada')).toBeVisible();
  } finally {
    await owned.remove();
  }
});

test('009/AC-030.9 stored editorial, account, and feedback text stay whole', async ({ page, request }) => {
  const owned = await ownedDeskFeedback(request);
  try {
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

    // 009/FR-022: support reads facts and their state, without a writer-only provenance action.
    await page.goto(`${backoffice}/farmacologia/peptideos?busca=BPC-157`);
    await expect(page.getByLabel('Buscar neste catálogo')).toHaveValue('BPC-157');
    const supportRow = page.getByTestId('catalog-table').getByRole('row').filter({
      has: page.getByRole('link', { name: 'BPC-157', exact: true }),
    });
    const supportRoute = supportRow.getByRole('cell').filter({ hasText: 'Subcutânea' });
    await expect(supportRoute).toContainText('valor em uso');
    await expect(supportRoute.getByRole('button')).toHaveCount(0);
    await expect(page.getByRole('tab', { name: 'Proveniência', exact: true })).toHaveCount(0);

    await page.goto(`${backoffice}/contas`);
    // Contas shows the 25 most recent accounts. The seed account is found by search.
    await page.getByLabel('Buscar contas').fill('cliente@x-nurse.test');
    await expect(page.getByLabel('Buscar contas')).toHaveValue('cliente@x-nurse.test');
    await page.getByRole('button', { name: 'Buscar' }).click();
    await expect(page.getByTestId('accounts-table').getByText('cliente@x-nurse.test', { exact: true })).toBeVisible();

    const reading = page.waitForResponse((response) => {
      const address = new URL(response.url());
      return response.request().method() === 'GET' && address.pathname === '/v1/admin/feedback'
        && address.searchParams.get('state') === 'new';
    });
    await page.goto(`${backoffice}/feedback`);
    const response = await reading;
    expect(response.status()).toBe(200);
    const { entries } = feedbackListSchema.parse(await response.json());
    expect(entries.find((entry) => entry.id === owned.id)).toMatchObject({
      id: owned.id, message: owned.message, state: 'new',
    });
    await expect(page.getByTestId(`feedback-row-${owned.id}`).getByText(owned.message, { exact: true })).toBeVisible();
  } finally {
    await owned.remove();
  }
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

  await page.goto(`${backoffice}/farmacologia/peptideos?busca=${encodeURIComponent(name)}`);
  await page.getByLabel('Buscar neste catálogo').fill(name);
  await expect(page.getByLabel('Buscar neste catálogo')).toHaveValue(name);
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
  const owned = await ownedRouteConflict();
  try {
    await signInEditor(page);
    const products = page.waitForResponse((response) => {
      const address = new URL(response.url());
      return address.pathname === '/v1/admin/catalog/products' && address.searchParams.get('type') === 'peptide';
    });
    await page.goto(`${backoffice}/farmacologia/peptideos?busca=${encodeURIComponent(owned.name)}`);
    await expect(page.getByLabel('Buscar neste catálogo')).toHaveValue(owned.name);
    const productRead = await products;
    expect(productRead.status()).toBe(200);
    const body: unknown = await productRead.json();
    if (!body || typeof body !== 'object' || !('products' in body)) {
      throw new Error('Expected the real product collection.');
    }
    const product = productSchema.array().parse(body.products)
      .find((one) => one.id === owned.id);
    expect(product).toMatchObject({ slug: owned.slug, name: owned.name, facts: { primaryRoute: 'SubQ' } });
    const table = page.getByTestId('catalog-table');
    const row = table.getByRole('row').filter({
      has: page.getByRole('link', { name: owned.name, exact: true }),
    });
    const provenance = page.waitForResponse((response) => (
      new URL(response.url()).pathname === `/v1/admin/catalog/products/${owned.id}/provenance`
    ));
    await row.getByRole('cell').filter({ hasText: 'Subcutânea' }).getByRole('button').click();
    const response = await provenance;
    expect(response.status()).toBe(200);
    const read = productProvenanceSchema.parse(await response.json());
    expect(read.fields).toContainEqual({ field: 'primaryRoute', outcome: 'conflict' });
    const routeValues = read.values.filter((value) => value.field === 'primaryRoute');
    expect(routeValues).toHaveLength(2);
    expect(routeValues).toEqual(expect.arrayContaining([
      expect.objectContaining({
        value: 'SubQ', class: 'import', sourceKey: 'imported-snapshot', chosen: true,
      }),
      expect.objectContaining({
        value: 'subcutaneous', class: 'x-synth', sourceKey: 'imported-guide', chosen: false,
      }),
    ]));
    const panel = page.getByTestId('product-fact-panel');
    await expect(panel).toContainText(`${owned.name} · Via principal`);
    await expect(panel).toContainText('SubQ');
    await expect(panel).toContainText('subcutaneous');
    await expect(panel).toContainText('em conflito');
    await expect(panel).toContainText('cópia importada');
    await expect(panel).toContainText('imported-snapshot');
    await expect(panel).toContainText('imported-guide');
    await expect(panel).toContainText('em uso');
    await expect(panel).toContainText('outra fonte');
    await expect(table).toBeVisible();
    await expect(row).toContainText('Subcutânea');
    await expect(page).toHaveURL(/fato=primaryRoute/u);
    await expect(page.getByRole('tab', { name: 'Lista', exact: true })).toHaveAttribute('aria-selected', 'true');
  } finally {
    await owned.remove();
  }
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

test('009/FR-019, 009/AC-019.13 an edit can assign an unused category and excludes peptide-only categories', async ({ page }) => {
  const suffix = randomUUID().slice(0, 8);
  const id = randomUUID();
  const peptideId = randomUUID();
  const unused = randomUUID();
  const peptideCategory = randomUUID();
  const secondUnused = randomUUID();
  const name = `Categoria revisada ${suffix}`;
  const owner = await db();
  try {
    await owner.query(
      `INSERT INTO product_categories (id, slug, name_pt, name_en)
       VALUES ($1, $2, $3, $3), ($4, $5, $6, $6), ($7, $8, $9, $9)`,
      [unused, `unused-${suffix}`, `Sem produto ${suffix}`,
        peptideCategory, `peptide-only-${suffix}`, `Só peptídeo ${suffix}`,
        secondUnused, `second-unused-${suffix}`, `Outra categoria ${suffix}`],
    );
    await ([
      [id, 'steroid', null], [peptideId, 'peptide', peptideCategory],
    ] as const).reduce(async (previous, [productId, type, categoryId]) => {
      await previous;
      const created = await owner.query(
        `INSERT INTO products
         SELECT (jsonb_populate_record(NULL::products,
           to_jsonb(p) || jsonb_build_object('id', $1::text, 'slug', $2::text,
             'name', $3::text, 'lifecycle', 'draft',
             'category_id', COALESCE($4::text, p.category_id::text)))).*
         FROM products p WHERE p.type = $5 LIMIT 1 RETURNING id`,
        [productId, `category-${type}-${suffix}`, name, categoryId, type],
      );
      expect(created.rows).toHaveLength(1);
    }, Promise.resolve());
    await signInEditor(page);
    await page.goto(`${backoffice}/farmacologia/esteroides?busca=${encodeURIComponent(name)}`);
    await page.getByLabel('Buscar neste catálogo').fill(name);
    await expect(page.getByLabel('Buscar neste catálogo')).toHaveValue(name);
    await page.getByRole('row').filter({ hasText: name }).getByRole('button', { name: 'Abrir linha' }).click();
    await page.getByRole('tab', { name: 'Edição', exact: true }).click();
    const category = page.getByLabel('Categoria', { exact: true });
    await expect(category.getByRole('option', { name: `Só peptídeo ${suffix}`, exact: true })).toHaveCount(0);
    await category.selectOption({ label: `Sem produto ${suffix}` });
    await page.getByRole('button', { name: 'Salvar', exact: true }).click();
    await confirmOfficeWrite(page);
    await expect.poll(async () => (await owner.query<{ category_id: string }>('SELECT category_id FROM products WHERE id = $1', [id])).rows[0]?.category_id).toBe(unused);
    await page.goto(`${backoffice}/catalogo/${id}`);
    await expect(page.getByLabel('Categoria', { exact: true })).toHaveValue(unused);
    const selection = page.locator('select[name="categoryId"]');
    await selection.selectOption(secondUnused);
    await page.getByTestId('language-switch').click();
    await expect(selection).toHaveValue(secondUnused);
    await page.getByTestId('language-switch').click();
    await expect(selection).toHaveValue(secondUnused);
    await page.getByRole('button', { name: 'Salvar rascunho' }).click();
    await confirmOfficeWrite(page);
    await expect.poll(async () => (await owner.query<{ category_id: string }>('SELECT category_id FROM products WHERE id = $1', [id])).rows[0]?.category_id).toBe(secondUnused);
    await expect(page.getByLabel('Categoria', { exact: true }).getByRole('option', {
      name: `Só peptídeo ${suffix}`, exact: true,
    })).toHaveCount(0);
  } finally {
    await owner.query('DELETE FROM products WHERE id = ANY($1::uuid[])', [[id, peptideId]]);
    await owner.query(
      'DELETE FROM product_categories WHERE id = ANY($1::uuid[])',
      [[unused, peptideCategory, secondUnused]],
    );
    await owner.end();
  }
});

test('009/AC-020.3, 009/AC-020.7, 003/FR-023 current dashboard facts retain units and monographs', async ({ page }) => {
  const suffix = randomUUID().slice(0, 8);
  const foodId = randomUUID();
  const supplementId = randomUUID();
  const inventoryId = randomUUID();
  const foodName = `000 Porção revisada ${suffix}`;
  const supplementName = `000 Monografia ${suffix}`;
  const owner = await db();
  try {
    await owner.query(`INSERT INTO foods (id, name_pt, name_en, category, serving_unit, serving_size_grams)
       VALUES ($1, $2, $2, 'Bebidas', 'unit', 120)`, [foodId, foodName]);
    const created = await owner.query(
      `INSERT INTO products
       SELECT (jsonb_populate_record(NULL::products, to_jsonb(p) || jsonb_build_object(
         'id', $1::text, 'slug', $2::text, 'name', $3::text,
         'scientific_name', 'Planta de revisão', 'half_life', NULL, 'primary_route', 'oral',
         'lifecycle', 'published', 'published_at', now()))).*
       FROM products p WHERE p.type = 'supplement' LIMIT 1 RETURNING id`,
      [supplementId, `monograph-review-${suffix}`, supplementName],
    );
    expect(created.rows).toHaveLength(1);
    await signInEditor(page);
    await page.goto(`${backoffice}/nutricao?aba=fora`);
    await expect(page.getByRole('table', { name: 'Alimento fora do diário', exact: true })
      .getByRole('row').filter({ hasText: foodName })).toContainText('120 unit');
    await page.goto(`${backoffice}/farmacologia?aba=fora&tipo=suplementos`);
    const outside = page.getByRole('table', { name: 'Catálogo fora do estoque', exact: true })
      .getByRole('row').filter({ hasText: supplementName });
    await outside.getByRole('button', { name: 'Abrir linha' }).click();
    await expect(page.getByRole('cell', { name: /Planta de revisão.*Oral/u }).last()).not.toContainText('reconstituição');
    await owner.query(
      `INSERT INTO inventory_items (id, group_id, product_id, product_name, total_mg, state)
       SELECT $1, id, $2, $3, 10, 'sealed' FROM groups LIMIT 1`,
      [inventoryId, supplementId, supplementName],
    );
    await page.goto(`${backoffice}/farmacologia`);
    const stock = page.getByTestId('stock-supplement').getByRole('row').filter({ hasText: supplementName });
    await expect(stock).toBeVisible();
    await expect(stock).not.toContainText('Sem meia-vida');
    await expect(stock).toContainText('—');
    await page.getByTestId('language-switch').click();
    await page.goto(`${backoffice}/farmacologia/esteroides?busca=Oxandrolone`);
    await expect(page.getByLabel('Search this catalog')).toHaveValue('Oxandrolone');
    const steroid = page.getByTestId('catalog-table').getByRole('row').filter({
      has: page.getByRole('link', { name: 'Oxandrolone', exact: true }),
    });
    await expect(steroid).toContainText('weeks');
    await expect(steroid).not.toContainText('semanas');
  } finally {
    await owner.query('DELETE FROM inventory_items WHERE id = $1', [inventoryId]);
    await owner.query('DELETE FROM products WHERE id = $1', [supplementId]);
    await owner.query('DELETE FROM foods WHERE id = $1', [foodId]);
    await owner.end();
  }
});

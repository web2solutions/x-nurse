import { expect, test } from '@playwright/test';
import { origins, ptSite } from './origins';
import { publishProduct } from './support';
import { db } from './training-support';

test('005/AC-003.1, 005/NFR-007, 009/AC-008.1, 009/AC-009.1, 009/AC-017.2: guide widgets retain published content, scientific links and safe alternatives', async ({ page, request }) => {
  test.setTimeout(120_000);
  const database = new URL(process.env.MIGRATION_DATABASE_URL ?? 'postgres://invalid.invalid/').pathname;
  expect(!!process.env.CI || /^\/xnurse_e2e_\d+$/u.test(database), 'Use the isolated bun run e2e database.').toBe(true);
  const scenario = await publishProduct(request, {
    evidenceGrade: null,
    safetyGrade: null,
    regulatoryStatus: null,
    halfLife: null,
    primaryRoute: null,
    storageTemperature: null,
    commonDose: '777 mcg',
    vialSize: '5 mg',
    sealedShelfDays: null,
    reconstitutedShelfDays: null,
  });
  const client = await db();
  const forbiddenRequests: string[] = [];
  page.on('request', (outgoing) => {
    if (outgoing.url().includes('guide-sentinel.invalid')) forbiddenRequests.push(outgoing.url());
  });
  const bilingual = (pt: string) => ({ pt, en: pt });
  try {
    await client.query('ALTER TABLE products ADD COLUMN IF NOT EXISTS guide jsonb');
    const guide = {
      scalars: {
        chemicalFormula: 'C35H48N10O15',
        molarMass: 848.8,
        casNumber: '62568-57-4',
        aminoAcidSequence: 'Trp-Ala-Gly-Gly-Asp-Ala-Ser-Gly-Glu',
        evidenceNote: 'Nota de evidência publicada, mesmo sem classificação.',
        shelfLife: '730 dias',
        reconstShelfLife: '30 dias',
        references: '<ol><li>Artigo de teste. Periódico de teste. 2026. <a href="https://doi.org/10.0000/guide-test">DOI 10.0000/guide-test</a></li></ol>',
      },
      texts: {
        summary: bilingual('<p>Resumo <strong>curto</strong> publicado &amp; legível.</p>\n\n[Estudo do registro](https://doi.org/10.0000/summary).'),
        description: bilingual('## Contexto do registro\n\n**Texto preservado** com informação publicada.'),
        risks: bilingual('<p>Cuidado descrito no registro.</p><script id="guide-sentinel">globalThis.guideSentinel = true</script><img src="https://guide-sentinel.invalid/pixel" onerror="globalThis.guideSentinel = true"><a href="javascript:globalThis.guideSentinel=true">Link inválido</a>'),
        reconstitutionSteps: bilingual(JSON.stringify([{ step: 1, text: '<p>Conferir o <strong>rótulo</strong> do registro.</p>' }, { step: 2, text: 'Conferir a informação da segunda etapa.' }])),
        requiredMaterials: bilingual(JSON.stringify(['Material publicado A', 'Material publicado B'])),
        faq: bilingual(JSON.stringify([{ q: 'Como consultar o registro?', a: 'Leia o contexto completo.' }, { q: 'Onde encontrar a bibliografia?', a: 'Na seção de citações.' }])),
      },
      reconstitution: [{ vial: '5 mg', ml: '2', concentration: '2.5 mg/mL' }],
      protocolTiers: [{
        name: 'Registro A', dose: '100 mcg', frequency: 'Diária', sourceType: 'community',
      }, {
        name: 'Registro B', dose: '200 mcg', frequency: 'Semanal', sourceType: 'community',
      }],
      syringe: null,
      blendComponents: null,
      gaps: [],
    };
    await client.query('UPDATE products SET guide=$1::jsonb WHERE slug=$2', [JSON.stringify(guide), scenario.slug]);
    await client.query("UPDATE product_texts SET body=$1 WHERE product_id=(SELECT id FROM products WHERE slug=$2) AND kind='summary'", [guide.texts.summary.pt, scenario.slug]);
    await page.goto(`${ptSite(origins.site, '/peptideos')}/${scenario.slug}`);
    await expect(page.getByTestId('product-summary')).toHaveText('Resumo curto publicado & legível.');
    await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', 'Resumo curto publicado & legível.');
    await expect(page.getByRole('heading', { name: 'Identidade química', exact: true })).toBeVisible();
    await expect(page.getByText('C35H48N10O15', { exact: true })).toBeVisible();
    await expect(page.getByText('848.8 g/mol', { exact: true })).toBeVisible();
    await expect(page.getByTestId('molecular-explorer')).toHaveCount(0);
    await expect(page.locator('#evidencia')).toContainText(guide.scalars.evidenceNote);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Contexto do registro', exact: true })).toHaveCount(0);
    await expect(page.getByText('Texto preservado', { exact: true })).toHaveCount(0);
    await expect(page.getByText('Descrição e contexto', { exact: true })).toHaveCount(0);
    const citations = page.locator('#citacoes');
    await expect(citations.getByRole('link', { name: 'DOI 10.0000/guide-test', exact: true })).toHaveAttribute('href', 'https://doi.org/10.0000/guide-test');
    await expect(page.locator('#evidencia')).toContainText('Cuidado descrito no registro.');
    await expect(page.locator('#guide-sentinel, #evidencia img, #evidencia [onerror], #evidencia a[href^="javascript:"]')).toHaveCount(0);
    expect(await page.evaluate(() => 'guideSentinel' in globalThis)).toBe(false);
    expect(forbiddenRequests).toEqual([]);
    const guideNav = page.getByRole('navigation', { name: 'Nesta ficha' });
    await guideNav.getByRole('link', { name: 'Preparo' }).click();
    const steps = page.getByTestId('guide-stepper');
    await expect(steps).toContainText('Conferir o rótulo do registro.');
    // 009/T-009: the inline vial drawing adds no route or third-party image.
    await expect(steps.locator('svg[aria-label="Frasco do registro"]')).toBeVisible();
    await expect(steps.locator('img, svg image')).toHaveCount(0);
    await steps.getByRole('button', { name: 'Próxima', exact: true }).click();
    await expect(steps).toContainText('Conferir a informação da segunda etapa.');
    await expect(page.getByRole('list', { name: 'Materiais descritos' })).toContainText('Material publicado B');
    await guideNav.getByRole('link', { name: 'Dosagem' }).click();
    // No injection route is published, so the step cites the amount and does not invent a syringe.
    await expect(page.locator('#calculo')).toContainText('777 mcg');
    await expect(page.locator('#calculo')).toContainText('Não há volume de seringa para esta via.');
    const vial = page.getByRole('group', { name: 'Massa do frasco' }).first();
    await expect(vial.getByRole('button', { name: '5 mg', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByText('A dose que você informa não é uma prescrição.')).toBeVisible();
    const ranges = page.locator('#faixas');
    // The phase control is a radio, so a button query would wait until the test clock runs out.
    await ranges.getByRole('radio', { name: /Registro B/u }).click();
    await expect(ranges.locator('dl')).toContainText('Semanal');
    await expect(ranges.getByRole('radio', { name: /Registro A/u })).toContainText('100 mcg');
    await expect(ranges.getByRole('radio', { name: /Registro B/u })).toContainText('200 mcg');
    // The storage clock is mounted only while the first wizard step is open.
    await page.getByTestId('step-wizard').getByRole('button', { name: 'Antes de começar' }).click();
    await page.getByRole('button', { name: 'Reconstituído', exact: true }).click();
    await expect(page.locator('#armazenamento')).toContainText('30 dias');
    await page.getByRole('searchbox', { name: 'Qual é sua dúvida?', exact: true }).fill('bibliografia');
    await expect(page.locator('#perguntas [role="status"]')).toHaveText('1 pergunta');
    await page.getByText('Onde encontrar a bibliografia?', { exact: true }).click();
    await expect(page.locator('#pergunta-2')).toContainText('Na seção de citações.');
    await expect(page.locator('#pergunta-2 a')).toHaveAttribute('href', '#pergunta-2');
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: origins.site });
    await page.getByRole('button', { name: 'Copiar link da pergunta 2', exact: true }).click();
    await expect(page.getByText('Link copiado.', { exact: true })).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText()))
      .toBe(`${ptSite(origins.site, '/peptideos')}/${scenario.slug}#pergunta-2`);
    await page.goto(`${ptSite(origins.site, '/peptideos')}/${scenario.slug}#pergunta-2`);
    await expect(page.locator('#pergunta-2')).toHaveAttribute('open', '');
    await expect(page.locator('#pergunta-2 summary')).toBeFocused();
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    )).toBe(true);
    const persisted = await client.query<{ guide: unknown }>('SELECT guide FROM products WHERE slug=$1', [scenario.slug]);
    expect(persisted.rows[0]?.guide).toEqual(guide);
    const emptyDescription = {
      ...guide,
      texts: { ...guide.texts, description: bilingual('<p><br></p>') },
    };
    await client.query('UPDATE products SET guide=$1::jsonb WHERE slug=$2', [JSON.stringify(emptyDescription), scenario.slug]);
    await page.reload();
    await expect(page.getByText('Descrição e contexto', { exact: true })).toHaveCount(0);
    await expect(page.locator('#visao-geral')).toContainText('Resumo curto publicado');
  } finally {
    await client.end();
    await scenario.archive();
  }
});

test('XNU-262 a modified sequence at the mass floor stays published', async ({ page, request }) => {
  test.setTimeout(120_000);
  const scenario = await publishProduct(request, {
    sealedShelfDays: null, reconstitutedShelfDays: null,
  });
  const client = await db();
  try {
    const guide = {
      scalars: {
        aminoAcidSequence: 'H-D-Arg-Dmt-Lys-Phe-NH2',
        molarMass: 228,
      },
      texts: {},
      reconstitution: [],
      protocolTiers: [],
      syringe: null,
      blendComponents: null,
      gaps: [],
    };
    await client.query(
      'UPDATE products SET guide = $1::jsonb WHERE slug = $2',
      [JSON.stringify(guide), scenario.slug],
    );
    const response = await request.get(`${origins.api}/v1/public/catalog/products/${scenario.slug}`);
    expect(response.status()).toBe(200);
    const body = await response.json() as {
      guide: { scalars: Record<string, string | number | null> } | null;
    };
    expect(body.guide?.scalars.aminoAcidSequence).toBe('H-D-Arg-Dmt-Lys-Phe-NH2');
    expect(body.guide?.scalars.molarMass).toBe(228);
    await page.goto(`${ptSite(origins.site, '/peptideos')}/${scenario.slug}`);
    await expect(page.getByText('228 g/mol').first()).toBeVisible();
    await expect(page.getByText('4 aminoácidos').first()).toBeVisible();
  } finally {
    await client.end();
    await scenario.archive();
  }
});

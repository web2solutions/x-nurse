import { expect, test } from '@playwright/test';
import type { Product } from '@x-nurse/contracts';
import { origins, ptSite } from './origins';
import { publishProduct } from './support';
import { db } from './training-support';

test('005/AC-003.1, 005/AC-003.2, 005/FR-025: optional imported guide reads real Postgres without exposing private keys', async ({ page, request }) => {
  test.setTimeout(120_000);
  const publicNameGuardConfigured = Boolean(
    process.env.NAME_GUARD_PATTERNS?.trim() || process.env.NAME_GUARD_FILE?.trim(),
  );
  const blockedMarker = process.env.E2E_PUBLIC_BLOCKED_NAME?.trim();
  expect(publicNameGuardConfigured, 'The browser proof requires an explicit test deny-list.').toBe(true);
  expect(blockedMarker, 'The harness must provide a fictitious public-copy marker.').toBeTruthy();
  const database = new URL(process.env.MIGRATION_DATABASE_URL ?? 'postgres://invalid.invalid/').pathname;
  expect(!!process.env.CI || /^\/xnurse_e2e_\d+$/u.test(database), 'Use the isolated bun run e2e database.').toBe(true);
  const scenario = await publishProduct(request, {
    sealedShelfDays: null, reconstitutedShelfDays: null,
  });
  const endpoint = `${origins.api}/v1/public/catalog/products/${scenario.slug}`;
  const client = await db();
  try {
    const legacy = await request.get(endpoint);
    expect(legacy.status()).toBe(200);
    expect(await legacy.json()).not.toHaveProperty('guide');
    // Test-only representation of the separately owned import schema. No production migration.
    await client.query('ALTER TABLE products ADD COLUMN IF NOT EXISTS guide jsonb');
    const privateGenerator = `${blockedMarker} generator`;
    const privateComment = `${blockedMarker} export comment`;
    const structure = `Chemical identity\n${privateGenerator}\n${privateComment}\n  1  0 V2000\ngeometry\n`;
    const guide = {
      scalars: {
        molarMass: 0,
        pubChemCid: null,
        references: blockedMarker
          ? `1. Scientific title. Journal. 2001. 2. ${blockedMarker} datasheet. 3. Independent monograph.`
          : 'Scientific title. Journal. 2001.',
        commercialPrice: 500,
        importerIdentity: 'private',
        moleculeStructure: structure,
        aminoAcidSequence: 'Trp-Ala-Gly-Gly-Asp-Ala-Ser-Gly-Glu',
      },
      texts: {
        summary: {
          pt: blockedMarker ? `Resumo científico. ${blockedMarker} official CTA.` : 'Resumo científico publicado.',
          en: 'Published scientific summary.',
        },
        privateMemo: { pt: 'private', en: null },
      },
      reconstitution: [{
        vial: '5 mg', ml: '2', concentration: '2.5 mg/mL', privateCost: 90,
      }],
      syringe: { units: 0, targetMcg: null, privateCost: 90 },
      protocolTiers: [{
        name: 'Published description', dose: null, sourceType: 'community', privateSource: 'private',
      }],
      blendComponents: [],
      gaps: ['private.import.path'],
      privateProvenance: 'private',
    };
    await client.query('UPDATE products SET guide = $1::jsonb WHERE slug = $2', [JSON.stringify(guide), scenario.slug]);
    await page.goto(`${ptSite(origins.site, '/peptideos')}/${scenario.slug}`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(scenario.name);
    // 009/AC-018.1: transported text is not falsely presented as usable molecular geometry.
    const explorer = page.getByTestId('molecular-explorer');
    await expect(explorer).toHaveAttribute('data-render-state', 'invalid');
    await expect(explorer.getByRole('status')).toContainText('Não foi possível ler a estrutura 3D');
    await expect(explorer.getByRole('group', { name: 'Ferramentas da molécula' })).toHaveCount(0);
    await expect(explorer.getByRole('combobox')).toHaveCount(0);
    await expect(explorer.locator('canvas')).toHaveCount(0);
    await expect(explorer.getByText('Desempenho da vista')).toHaveCount(0);
    await expect(explorer.getByRole('region', { name: 'Sequência de aminoácidos' })).toContainText('Glu');
    // Browser-origin request reaches the real public API, rather than a request mock.
    const body = await page.evaluate(async (url) => {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`Public product HTTP ${response.status}`);
      return response.json() as Promise<unknown>;
    }, endpoint);
    const product = body as Product;
    expect(product.guide?.scalars).toEqual({
      molarMass: 0,
      pubChemCid: null,
      references: expect.stringContaining('Scientific title. Journal. 2001.'),
      moleculeStructure: 'Chemical identity\n\n\n  1  0 V2000\ngeometry\n',
      aminoAcidSequence: 'Trp-Ala-Gly-Gly-Asp-Ala-Ser-Gly-Glu',
    });
    expect(product.guide?.texts).toEqual({
      summary: {
        pt: blockedMarker ? 'Resumo científico.' : 'Resumo científico publicado.',
        en: 'Published scientific summary.',
      },
    });
    expect(product.guide?.reconstitution).toEqual([{ vial: '5 mg', ml: '2', concentration: '2.5 mg/mL' }]);
    expect(product.guide?.syringe).toEqual({ units: 0, targetMcg: null });
    expect(product.guide?.protocolTiers).toEqual([{ name: 'Published description', dose: null, sourceType: 'community' }]);
    expect(product.guide?.gaps).toEqual([]);
    expect(JSON.stringify(body)).not.toContain('private');
    expect(JSON.stringify(body)).not.toContain('commercialPrice');
    expect(JSON.stringify(body)).not.toContain(privateGenerator);
    expect(JSON.stringify(body)).not.toContain(privateComment);
    if (blockedMarker) {
      expect(JSON.stringify(body)).not.toContain(blockedMarker);
      expect(product.guide?.scalars.references).toContain('Independent monograph.');
      expect(product.guide?.scalars.references).not.toContain('datasheet');
      expect(product.guide?.texts.summary.pt).toBe('Resumo científico.');
    }
    const persisted = await client.query<{ source: string }>(
      "SELECT guide->'scalars'->>'moleculeStructure' AS source FROM products WHERE slug = $1",
      [scenario.slug],
    );
    expect(persisted.rows[0]?.source).toBe(structure);
    const list = await request.get(`${origins.api}/v1/public/catalog/products`);
    expect(list.status()).toBe(200);
    const listed = await list.json() as { products: { slug: string; guide?: unknown }[] };
    const listedProduct = listed.products.find((row) => row.slug === scenario.slug);
    expect(listedProduct).toMatchObject({ slug: scenario.slug });
    expect(listedProduct).not.toHaveProperty('guide');
    expect(JSON.stringify(listed)).not.toContain(privateGenerator);
    await client.query('UPDATE products SET guide = $1::jsonb WHERE slug = $2', [JSON.stringify({ ...guide, scalars: { molarMass: {} } }), scenario.slug]);
    const malformed = await request.get(endpoint);
    expect(malformed.status()).toBe(200);
    expect(await malformed.json()).not.toHaveProperty('guide');
    await page.reload();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(scenario.name);
    await expect(page.getByTestId('molecular-explorer')).toHaveCount(0);
    await client.query('UPDATE products SET guide = NULL WHERE slug = $1', [scenario.slug]);
    expect(await (await request.get(endpoint)).json()).not.toHaveProperty('guide');
    await scenario.archive();
    expect((await request.get(endpoint)).status()).toBe(404);
  } finally {
    await client.end();
    await scenario.archive();
  }
});

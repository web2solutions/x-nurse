import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  afterAll, beforeAll, describe, expect, it,
} from 'bun:test';
import type { Sequelize } from 'sequelize';
import { dryRunDatabase } from './dry-run-database';
import ImportGuidesCli from './import-guides-cli';
import { migrateUp, migrationsDirectory } from './migrate';
import PostgresCollateralStore, { type CollateralKnowledge } from './postgres-collateral-store';
import PostgresPharmacopoeiaStore from './postgres-pharmacopoeia-store';
import PostgresProductFactStore from './postgres-product-fact-store';

// 026/FR-014: how the product stores what a file brings, proved with rows of this test and never
// with the committed seeds, whose content another pipeline validates.
const source = { sourceTitle: 'A public source', sourceUrl: 'https://example.test/source' };
const environment = { DATABASE_URL: 'postgres://unused', NAME_GUARD_PATTERNS: 'blocked-name' };
const notice = 'Não é prescrição, não é oferta de dose e não substitui avaliação profissional.';
const product = '00000000-0000-4000-8000-000000000712';
const texts = {
  pt: `${notice} Ficha.`, en: 'This is not a prescription. Card.',
};
const guide = {
  slug: 'known-peptide',
  name: 'Known Peptide',
  published: true,
  category: {
    slug: 'group', nameEn: 'Group', namePt: 'Grupo', color: null,
  },
  scalars: { halfLife: '15 minutes', primaryRoute: 'Oral' },
  texts: { summary: texts, description: texts },
  reconstitution: null,
  syringe: null,
  protocolTiers: null,
  blendComponents: null,
  gaps: ['protocolTiers'],
};

describe('imported knowledge on Postgres', () => {
  let database: Sequelize;
  const folder = mkdtempSync(path.join(tmpdir(), 'imported-knowledge-'));
  const file = (name: string, content: unknown) => {
    const target = path.join(folder, name);
    writeFileSync(target, typeof content === 'string' ? content : JSON.stringify(content));
    return target;
  };
  const load = (...files: (string | undefined)[]) => (
    new ImportGuidesCli(() => database, async () => {})
      .run(environment, files[0], files[1], files[2]));

  beforeAll(async () => {
    database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    await database.query(
      `INSERT INTO product_categories (id, slug, name_en, name_pt)
       VALUES ('00000000-0000-4000-8000-000000000711', 'group', 'Group', 'Grupo')`,
    );
    await database.query(
      `INSERT INTO products (id, slug, name, type, category_id, lifecycle, content_origin) VALUES
         ('${product}', 'known-peptide', 'Known Peptide', 'peptide',
          '00000000-0000-4000-8000-000000000711', 'published', 'import'),
         ('00000000-0000-4000-8000-000000000713', 'hidden-peptide', 'Hidden Peptide', 'peptide',
          '00000000-0000-4000-8000-000000000711', 'draft', 'import')`,
    );
  }, 120_000);

  afterAll(async () => {
    await database.close();
    rmSync(folder, { recursive: true, force: true });
  });

  it('023/FR-017 replaces the collaterals, and publishes no source of a draft product', async () => {
    const store = new PostgresCollateralStore(database);
    const evidence = (productSlug: string) => ({
      productSlug,
      collateralSlug: 'first',
      role: 'cause' as const,
      scope: 'compound' as const,
      kind: 'trial' as const,
      statement: 'What it says',
      ...source,
    });
    const point = {
      x: 0.1, y: 1.2, z: -0.3, concepts: ['FMA1'],
    };
    const knowledge: CollateralKnowledge = {
      places: [{
        slug: 'skin', name: 'Pele', system: null, men: point, women: null,
      }, {
        slug: 'scalp', name: 'Couro cabeludo', system: null, men: point, women: point,
      }],
      classes: [{ name: 'Group', label: 'Grupo', plant: false }],
      collaterals: [{
        slug: 'first', name: 'First', label: 'Primeiro', summary: 'A summary', place: 'skin', care: { text: 'What to do', ...source },
      }, {
        slug: 'second', name: 'Second', label: 'Segundo', summary: 'A summary', place: null, care: null,
      }],
      evidence: [evidence('known-peptide'), evidence('hidden-peptide')],
      paths: [{
        causeSlug: 'first', effectSlug: 'second', statement: 'Leads to it', ...source,
      }],
      effects: [{
        collateralSlug: 'first', placeSlug: 'scalp', sex: 'both', what: 'What', how: 'How', look: 'crown', ...source,
      }],
    };
    await store.apply(knowledge);
    const published = await store.published();
    expect(published).toEqual({
      ...knowledge,
      places: [...knowledge.places].reverse(),
      evidence: [evidence('known-peptide')],
    });
    await store.apply({
      ...knowledge, evidence: [], collaterals: [], paths: [], effects: [],
    });
    expect((await store.published()).collaterals).toEqual([]);
  });

  it('023/FR-018 replaces the facts of the products, and publishes none of a draft', async () => {
    const store = new PostgresProductFactStore(database);
    const fact = { field: 'halfLife', value: '15 minutes', ...source };
    await store.apply(['known-peptide', 'hidden-peptide'].map((productSlug) => ({ productSlug, ...fact })));
    expect(await store.published('known-peptide')).toEqual([fact]);
    expect(await store.published('hidden-peptide')).toEqual([]);
    await store.apply([]);
    expect(await store.published('known-peptide')).toEqual([]);
  });

  it('keeps the scientific name of a product when a later source has none', async () => {
    const store = new PostgresPharmacopoeiaStore(database);
    const row = {
      sourceId: 'source-1', slug: 'known-peptide', scientificName: 'Nomen verum', source: 'first',
    };
    const stored = async () => (await database.query(
      `SELECT scientific_name AS name, scientific_name_source AS source FROM products WHERE id = '${product}'`,
    ))[0];
    await store.apply([row]);
    await store.apply([{ ...row, scientificName: null, source: 'second' }]);
    expect(await stored()).toEqual([{ name: 'Nomen verum', source: 'first' }]);
  });

  it('003/AC-031.2 a guide import keeps every value that an operator confirmed', async () => {
    const confirmed = {
      name: 'Operator Name', halfLife: '20 minutes', primaryRoute: 'Nasal', 'summary.en': 'Operator summary.',
    };
    await Promise.all(Object.entries(confirmed).map(([field, value]) => database.query(
      `INSERT INTO product_field_values
         (id, product_id, field, value, class, source_key, imported_at, chosen, confirmed, fact_kind)
       VALUES (:id, '${product}', :field, :value, 'x-synth', 'operator', now(), true, true, :field)`,
      { replacements: { id: randomUUID(), field, value } },
    )));
    const result = await load(
      file('guides.json', { guides: [guide] }),
      file('insights.json', { 'known-peptide': { note: 'A note' } }),
      file('vials.json', { 'known-peptide': '5, 10' }),
    );
    expect(result.out).toContain('"applied":1');
    const [rows] = await database.query(
      `SELECT name, half_life, primary_route, guide->'scalars'->>'offeredVialMg' AS masses,
              guide->'insights'->>'note' AS note,
              (SELECT body FROM product_texts t WHERE t.product_id = p.id AND kind = 'summary' AND language = 'en') AS summary
         FROM products p WHERE id = '${product}'`,
    );
    expect(rows).toEqual([{
      name: 'Operator Name', half_life: '20 minutes', primary_route: 'Nasal', masses: '5, 10', note: 'A note', summary: 'Operator summary.',
    }]);
  });

  it('refuses a guide, an insights or a vial file of another shape, and a blocked name', async () => {
    const guides = file('good.json', { guides: [guide] });
    const refused = async (...files: (string | undefined)[]) => {
      const { code, out } = await load(...files);
      expect(code).toBe(2);
      return out;
    };
    expect(await refused(undefined)).toContain('is missing');
    expect(await refused(file('list.json', []))).toContain('not a guide change set');
    expect(await refused(file('broken.json', '{'))).toContain('not a guide change set');
    expect(await refused(guides, file('list.json', []))).toContain('not an object by slug');
    expect(await refused(guides, file('broken.json', '{'))).toContain('not an object by slug');
    expect(await refused(guides, undefined, file('list.json', []))).toContain('not masses by slug');
    expect(await refused(guides, undefined, file('broken.json', '{'))).toContain('not masses by slug');
    expect(await refused(guides, undefined, file('text.json', { a: 'many' }))).toContain('not masses by slug');
    expect(await refused(file('blocked.json', { guides: [{ ...guide, name: 'blocked-name' }] }))).toContain('nothing written');
    const cli = new ImportGuidesCli(() => database, async () => {});
    expect((await cli.run({}, guides)).out).toContain('DATABASE_URL is required');
  });
});

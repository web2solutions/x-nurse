import { createDecipheriv, randomBytes } from 'node:crypto';
import {
  mkdtemp, readFile, rm,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { migrateUp, migrationsDirectory } from '@x-nurse/adapters';
import { dryRunDatabase } from '@x-nurse/adapters/testing';
import { expect, test } from 'bun:test';
// The local CLI has no package entry point. Use its production implementation with PGlite.
// eslint-disable-next-line import/no-relative-packages
import LocalCatalog from '../../lake/src/export.ts';

const open = (key: Buffer, bytes: Buffer) => {
  const decipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12));
  decipher.setAuthTag(bytes.subarray(-16));
  return Buffer.concat([decipher.update(bytes.subarray(12, -16)), decipher.final()]).toString();
};

test('034/T-002 AC-002.1 AC-025.1 exports every catalog row with its state', async () => {
  const db = await dryRunDatabase();
  const root = await mkdtemp(join(tmpdir(), 'lake-export-'));
  const key = randomBytes(32);
  const customerKey = randomBytes(32);
  try {
    await migrateUp(db, migrationsDirectory);
    await db.query(`INSERT INTO glossary_terms (id, slug, state, definition_pt)
      VALUES ('00000000-0000-4000-8000-000000000012', 'term', 'published', 'private-edit');
      INSERT INTO publications (id, kind, entry_id, version, snapshot, published_at, visible_from)
      SELECT gen_random_uuid(), 'term', id, 1,
        '{"slug":"term","fields":{"definitionPt":"visible-text"}}', now(), now()
        FROM glossary_terms WHERE slug = 'term';
      INSERT INTO publications (id, kind, entry_id, version, snapshot, published_at, visible_from)
      SELECT gen_random_uuid(), 'term', id, 2,
        '{"slug":"term","fields":{"definitionPt":"future-text"}}', now(), now() + interval '1 day'
        FROM glossary_terms WHERE slug = 'term';`);
    await db.query(`INSERT INTO guide_articles (id, slug, state)
        VALUES ('00000000-0000-4000-8000-000000000013', 'guide', 'published');
      INSERT INTO publications (id, kind, entry_id, version, snapshot, published_at, visible_from)
        SELECT gen_random_uuid(), 'article', id, v, '{}', now(), now() + (v-2)*interval '1 day'
        FROM guide_articles CROSS JOIN generate_series(1,3) v WHERE slug='guide';
      INSERT INTO guide_recommendation_sets SELECT 'article', id, v
        FROM guide_articles CROSS JOIN generate_series(1,3) v WHERE slug='guide';
      INSERT INTO guide_recommendation_publications
        (owner_kind,owner_id,version,recommendation_id,text_pt,text_en,population_pt,
        population_en,evidence_kind_pt,evidence_kind_en,position,
        citation_id,citation_class,title,journal,year,public_id)
        SELECT owner_kind,owner_id,version,gen_random_uuid(),'version-'||version,
        'en','pt','en','pt','en',1,gen_random_uuid(),'pubmed','Title','Journal',2025,'123'
        FROM guide_recommendation_sets;
      INSERT INTO guide_recommendation_publications
        (owner_kind,owner_id,version,recommendation_id,text_pt,text_en,population_pt,
        population_en,evidence_kind_pt,evidence_kind_en,position,
        citation_id,citation_class,title,journal,year,public_id)
        SELECT owner_kind,owner_id,version,gen_random_uuid(),'unlinked-'||n,
        'en','pt','en','pt','en',n,CASE WHEN n=2 THEN NULL ELSE gen_random_uuid() END,
        'publication','Title',CASE WHEN n=3 THEN ' ' ELSE 'Journal' END,2025,'123'
        FROM guide_recommendation_sets CROSS JOIN generate_series(2,3) n WHERE version=2;
      INSERT INTO guide_recommendations
        (id,article_id,text_pt,text_en,population_pt,population_en,evidence_kind_pt,evidence_kind_en)
        SELECT gen_random_uuid(),id,'private-recommendation','en','pt','en','pt','en'
        FROM guide_articles WHERE slug='guide';`);
    await db.query(`INSERT INTO product_categories (id,slug,name_en,name_pt)
        VALUES (gen_random_uuid(),'drafts','Drafts','Rascunhos');
      INSERT INTO products (id,slug,name,type,category_id,lifecycle)
        SELECT gen_random_uuid(),'hidden','Hidden','peptide',id,'draft'
        FROM product_categories WHERE slug='drafts';
      INSERT INTO product_texts (product_id,kind,language,body)
        SELECT id,'summary','en','hidden-body' FROM products WHERE slug='hidden';`);
    await db.query(`INSERT INTO products (id,slug,name,type,category_id,lifecycle,scientific_name)
        SELECT gen_random_uuid(),v,v,'peptide',id,'published',
          CASE WHEN v='known' THEN 'Scientific' END
        FROM product_categories CROSS JOIN (VALUES ('known'), ('unknown')) names(v)
        WHERE slug='drafts';
      INSERT INTO product_field_values
        (id,product_id,field,value,class,source_key,imported_at,fact_kind,citation_cid)
        SELECT gen_random_uuid(),id,'halfLife','5',c,c,now(),k,'42'
        FROM products CROSS JOIN (VALUES ('publication','plasma-half-life'),
          ('pubchem','tissue-duration')) facts(c,k) WHERE slug='known';`);
    const snapshot = (customer?: Buffer) => LocalCatalog.snapshot(root, key, async (statement) => {
      const [rows] = await db.query(statement);
      return rows.map((row) => {
        if (typeof row !== 'object' || row === null) throw new Error('Expected a database row');
        return row;
      });
    }, customer);
    const dir = await snapshot(customerKey);
    const manifest = JSON.parse(await readFile(join(dir, 'complete.json'), 'utf8')) as {
      version: number; jsonl: Record<string, string>; seeds: Record<string, string>;
      tables: string[]; demos: number; customers: number; counts: Record<string, number>;
    };
    expect(manifest.tables).toHaveLength(53);
    expect(manifest.counts.glossary_terms).toBe(1);
    expect(manifest.counts.guide_articles).toBe(1);
    expect(manifest.counts.nutrient_estimates).toBe(0);
    expect(manifest.counts.food_index_sources).toBe(0);
    expect(manifest.tables).not.toContain('profiles');
    expect(manifest.tables).not.toContain('lake_member_projection');
    expect(manifest.demos).toBe(0);
    expect(manifest.customers).toBe(0);
    expect(manifest.version).toBe(1);
    expect(Object.keys(manifest.seeds)).toHaveLength(32);
    expect(Object.keys(manifest.jsonl)).toHaveLength(53);
    const products = await readFile(join(dir, 'products.jsonl'), 'utf8');
    expect(products).toContain('Hidden');
    expect(products).toContain('"lifecycle": "draft"');
    expect(products).toContain('Scientific');
    expect(products).toMatch(/"scientific_name": null/u);
    const facts = await readFile(join(dir, 'product_field_values.jsonl'), 'utf8');
    expect(facts).toContain('plasma-half-life');
    expect(facts).toContain('tissue-duration');
    expect(facts).toContain('"class": "publication"');
    expect(facts).toContain('"class": "pubchem"');
    expect(facts).toContain('"citation_cid": "42"');
    expect(facts).toContain('"imported_at"');
    expect(manifest.counts.product_texts).toBe(1);
    const texts = await readFile(join(dir, 'product_texts.jsonl'), 'utf8');
    expect(texts).toContain('hidden-body');
    const terms = await readFile(join(dir, 'glossary_terms.jsonl'), 'utf8');
    expect(terms).toContain('private-edit');
    expect(terms).toContain('"state": "published"');
    const publications = await readFile(join(dir, 'publications.jsonl'), 'utf8');
    expect(publications).toContain('visible-text');
    expect(publications).toContain('future-text');
    expect(publications).not.toContain('published_by');
    const recommendations = await readFile(join(dir, 'guide_recommendations.jsonl'), 'utf8');
    expect(recommendations).toContain('private-recommendation');
    expect(manifest.counts.guide_recommendation_publications).toBe(5);
    expect(manifest.counts.guide_recommendation_sets).toBe(3);
    await db.query('DELETE FROM guide_recommendation_publications WHERE version=2');
    const empty = await snapshot(customerKey);
    expect(await readFile(join(empty, 'guide_recommendation_publications.jsonl'), 'utf8'))
      .not.toContain('version-2');
    expect(open(key, await readFile(join(dir, 'demo.sealed')))).toBe('[]');
    expect(open(customerKey, await readFile(join(dir, 'customer.sealed')))).toBe('[]');
  } finally {
    await db.close();
    await rm(root, { recursive: true, force: true });
  }
}, 120_000);

test('034/T-002 AC-025.3 group formula rows stay out of catalog JSONL', async () => {
  const db = await dryRunDatabase();
  const root = await mkdtemp(join(tmpdir(), 'lake-group-'));
  const key = randomBytes(32);
  const customerKey = randomBytes(32);
  try {
    await migrateUp(db, migrationsDirectory);
    await db.query(`INSERT INTO groups (id, group_id)
      VALUES ('00000000-0000-4000-8000-000000000021', '00000000-0000-4000-8000-000000000021');
      INSERT INTO products (id, slug, name, type, category_id, lifecycle, visibility,
        creator_group_id, compounded)
        SELECT '00000000-0000-4000-8000-000000000022', 'group-formula', 'GroupFormulaSecret',
          'peptide', id, 'draft', 'group', '00000000-0000-4000-8000-000000000021', true
        FROM product_categories WHERE slug = 'compounded';
      INSERT INTO product_formula_components (product_id, position, name, quantity, unit)
        VALUES ('00000000-0000-4000-8000-000000000022', 0, 'SecretPeptide', 12.5, 'mg');
      INSERT INTO publications (id, kind, entry_id, version, snapshot, published_at, visible_from)
        VALUES (gen_random_uuid(), 'product', '00000000-0000-4000-8000-000000000022', 1,
          '{"name":"GroupFormulaSecret","slug":"group-formula"}', now(), now());
      INSERT INTO guide_recommendations
        (id, product_id, text_pt, text_en, population_pt, population_en,
          evidence_kind_pt, evidence_kind_en)
        VALUES ('00000000-0000-4000-8000-000000000023',
          '00000000-0000-4000-8000-000000000022',
          'group-recommendation-secret', 'en', 'pt', 'en', 'pt', 'en');
      INSERT INTO guide_recommendation_sets (owner_kind, owner_id, version)
        VALUES ('product', '00000000-0000-4000-8000-000000000022', 1);
      INSERT INTO guide_recommendation_publications
        (owner_kind, owner_id, version, recommendation_id, text_pt, text_en,
          population_pt, population_en, evidence_kind_pt, evidence_kind_en, position)
        VALUES ('product', '00000000-0000-4000-8000-000000000022', 1,
          '00000000-0000-4000-8000-000000000023',
          'group-recommendation-secret', 'en', 'pt', 'en', 'pt', 'en', 1);`);
    const dir = await LocalCatalog.snapshot(root, key, async (statement) => {
      const [rows] = await db.query(statement);
      return rows.map((row) => {
        if (typeof row !== 'object' || row === null) throw new Error('Expected a database row');
        return row;
      });
    }, customerKey);
    const products = await readFile(join(dir, 'products.jsonl'), 'utf8');
    const formulas = await readFile(join(dir, 'product_formula_components.jsonl'), 'utf8');
    expect(products).not.toContain('GroupFormulaSecret');
    expect(products).not.toContain('group-formula');
    expect(formulas).not.toContain('SecretPeptide');
    expect(formulas).not.toContain('12.5');
    expect(await readFile(join(dir, 'publications.jsonl'), 'utf8')).not.toContain('GroupFormulaSecret');
    expect(await readFile(join(dir, 'guide_recommendations.jsonl'), 'utf8'))
      .not.toContain('group-recommendation-secret');
    expect(await readFile(join(dir, 'guide_recommendation_publications.jsonl'), 'utf8'))
      .not.toContain('group-recommendation-secret');
    expect(await readFile(join(dir, 'guide_recommendation_sets.jsonl'), 'utf8'))
      .not.toContain('00000000-0000-4000-8000-000000000022');
    const sealed = open(customerKey, await readFile(join(dir, 'customer.sealed')));
    expect(sealed).not.toContain('GroupFormulaSecret');
    expect(sealed).not.toContain('SecretPeptide');
    expect(sealed).not.toContain('group-recommendation-secret');
  } finally {
    await db.close();
    await rm(root, { recursive: true, force: true });
  }
}, 120_000);

test('034/T-002 AC-025.4 remaining catalog families and full product rows enter', async () => {
  const db = await dryRunDatabase();
  const root = await mkdtemp(join(tmpdir(), 'lake-families-'));
  const key = randomBytes(32);
  const customerKey = randomBytes(32);
  try {
    await migrateUp(db, migrationsDirectory);
    await db.query(`INSERT INTO product_categories (id, slug, name_en, name_pt)
        VALUES ('00000000-0000-4000-8000-000000000031', 'pairs', 'Pairs', 'Pares');
      INSERT INTO products (id, slug, name, type, category_id, lifecycle, half_life)
        VALUES
          ('00000000-0000-4000-8000-000000000032', 'alpha', 'Alpha', 'peptide',
            '00000000-0000-4000-8000-000000000031', 'published', '5 hours'),
          ('00000000-0000-4000-8000-000000000033', 'beta', 'Beta', 'peptide',
            '00000000-0000-4000-8000-000000000031', 'published', NULL),
          ('00000000-0000-4000-8000-000000000034', 'mix', 'Mix', 'blend',
            '00000000-0000-4000-8000-000000000031', 'draft', NULL);
      INSERT INTO blend_components (blend_id, component_source_id, component_id, amount)
        VALUES ('00000000-0000-4000-8000-000000000034', 'alpha-src',
          '00000000-0000-4000-8000-000000000032', '2 mg');
      INSERT INTO product_half_life_drafts (product_id, value)
        VALUES ('00000000-0000-4000-8000-000000000032', 'draft-half-life');
      INSERT INTO comparison_pairs (id, category_id, first_product, second_product, created_at)
        VALUES ('00000000-0000-4000-8000-000000000035',
          '00000000-0000-4000-8000-000000000031',
          '00000000-0000-4000-8000-000000000032',
          '00000000-0000-4000-8000-000000000033', now());
      INSERT INTO news_items (id, slug, state, title_pt)
        VALUES ('00000000-0000-4000-8000-000000000036', 'news', 'draft', 'working-news');
      INSERT INTO product_citations
        (id, product_id, chemical_key, citation_class, title, fact, pubchem_cid)
        VALUES ('00000000-0000-4000-8000-000000000037',
          '00000000-0000-4000-8000-000000000032', 'alpha-key', 'pubchem',
          'Alpha citation', 'stored-fact', '999');
      INSERT INTO product_import_profiles
        (product_id, synonyms, external_id, product_class, dose_frequency)
        VALUES ('00000000-0000-4000-8000-000000000032', '{}', 'alpha-ext',
          'peptide', 'daily-dose');`);
    const dir = await LocalCatalog.snapshot(root, key, async (statement) => {
      const [rows] = await db.query(statement);
      return rows.map((row) => {
        if (typeof row !== 'object' || row === null) throw new Error('Expected a database row');
        return row;
      });
    }, customerKey);
    const products = await readFile(join(dir, 'products.jsonl'), 'utf8');
    expect(products).toContain('"half_life": "5 hours"');
    expect(await readFile(join(dir, 'blend_components.jsonl'), 'utf8')).toContain('2 mg');
    expect(await readFile(join(dir, 'product_half_life_drafts.jsonl'), 'utf8'))
      .toContain('draft-half-life');
    expect(await readFile(join(dir, 'comparison_pairs.jsonl'), 'utf8'))
      .toContain('00000000-0000-4000-8000-000000000035');
    expect(await readFile(join(dir, 'comparison_pairs.jsonl'), 'utf8')).not.toContain('created_by');
    const news = await readFile(join(dir, 'news_items.jsonl'), 'utf8');
    expect(news).toContain('working-news');
    expect(news).toContain('"state": "draft"');
    const citations = await readFile(join(dir, 'product_citations.jsonl'), 'utf8');
    expect(citations).toContain('alpha-key');
    expect(citations).toContain('"pubchem_cid": "999"');
    expect(await readFile(join(dir, 'product_import_profiles.jsonl'), 'utf8'))
      .toContain('daily-dose');
  } finally {
    await db.close();
    await rm(root, { recursive: true, force: true });
  }
}, 120_000);

test('034/T-005 AC-012.1 consented projection stays out of catalog families', async () => {
  const db = await dryRunDatabase();
  const root = await mkdtemp(join(tmpdir(), 'lake-customer-'));
  const key = randomBytes(32);
  const customerKey = randomBytes(32);
  try {
    await migrateUp(db, migrationsDirectory);
    await db.query(`INSERT INTO groups (id, group_id) VALUES
        ('00000000-0000-4000-8000-000000000041', '00000000-0000-4000-8000-000000000041'),
        ('00000000-0000-4000-8000-000000000042', '00000000-0000-4000-8000-000000000042');
      INSERT INTO accounts (id, group_id, email, time_zone, email_confirmed_at) VALUES
        ('00000000-0000-4000-8000-000000000043', '00000000-0000-4000-8000-000000000041',
          'optin@example.test', 'UTC', now()),
        ('00000000-0000-4000-8000-000000000044', '00000000-0000-4000-8000-000000000042',
          'optout@example.test', 'UTC', now());
      INSERT INTO members (id, group_id, name, role, account_id) VALUES
        ('00000000-0000-4000-8000-000000000045', '00000000-0000-4000-8000-000000000041',
          'In', 'owner', '00000000-0000-4000-8000-000000000043'),
        ('00000000-0000-4000-8000-000000000046', '00000000-0000-4000-8000-000000000042',
          'Out', 'owner', '00000000-0000-4000-8000-000000000044');
      INSERT INTO profiles (member_id, group_id, sealed, lake_consent, updated_at) VALUES
        ('00000000-0000-4000-8000-000000000045', '00000000-0000-4000-8000-000000000041',
          'opt-in-cipher', true, now()),
        ('00000000-0000-4000-8000-000000000046', '00000000-0000-4000-8000-000000000042',
          'opt-out-cipher', false, now());`);
    const read = async (statement: string) => {
      const [rows] = await db.query(statement);
      return rows.map((row) => {
        if (typeof row !== 'object' || row === null) throw new Error('Expected a database row');
        return row;
      });
    };
    await expect(LocalCatalog.snapshot(root, key, read)).rejects.toThrow('Missing sealed customer key');
    const dir = await LocalCatalog.snapshot(root, key, read, customerKey);
    const catalog = await readFile(join(dir, 'products.jsonl'), 'utf8');
    expect(catalog).not.toContain('opt-in-cipher');
    expect(catalog).not.toContain('opt-out-cipher');
    const opened = JSON.parse(open(customerKey, await readFile(join(dir, 'customer.sealed')))) as {
      member_id: string; sealed: string;
    }[];
    expect(opened).toEqual([{
      member_id: '00000000-0000-4000-8000-000000000045', sealed: 'opt-in-cipher',
    }]);
  } finally {
    await db.close();
    await rm(root, { recursive: true, force: true });
  }
}, 120_000);

test('034/T-009 FR-025 public group-origin products retain catalog provenance without ownership', async () => {
  const db = await dryRunDatabase();
  const root = await mkdtemp(join(tmpdir(), 'lake-public-origin-'));
  try {
    await migrateUp(db, migrationsDirectory);
    await db.query(`INSERT INTO groups (id, group_id)
        VALUES ('00000000-0000-4000-8000-000000000071', '00000000-0000-4000-8000-000000000071');
      INSERT INTO products (id, slug, name, type, category_id, lifecycle, visibility, creator_group_id, half_life)
        SELECT gen_random_uuid(), slug_value, slug_value, 'peptide', id, 'published', visibility_value,
          '00000000-0000-4000-8000-000000000071', '7 hours'
        FROM product_categories CROSS JOIN
          (VALUES ('origin-public-a', 'public'), ('origin-public-b', 'public'), ('origin-private', 'group'))
          AS valueset(slug_value, visibility_value)
        WHERE slug = 'compounded';
      INSERT INTO product_formula_components (product_id, position, name, quantity, unit)
        SELECT id, 0, slug || '-component', 8, 'mg' FROM products WHERE slug LIKE 'origin-%';
      INSERT INTO catalog_identity_pairs (id, left_slug, right_slug, reason, status, recorded_at)
        VALUES (gen_random_uuid(), 'origin-public-a', 'origin-public-b', 'public-provenance', 'open', now()),
          (gen_random_uuid(), 'origin-private', 'origin-public-a', 'private-provenance', 'open', now());
      INSERT INTO supplement_source_ids (source_id) VALUES ('public-supplement-source');`);
    const dir = await LocalCatalog.snapshot(root, randomBytes(32), async (statement) => {
      const [rows] = await db.query(statement);
      return rows as object[];
    });
    const products = (await readFile(join(dir, 'products.jsonl'), 'utf8'))
      .split('\n').filter(Boolean).map((line) => JSON.parse(line) as Record<string, unknown>);
    expect(products.map((row) => row.slug)).toEqual(expect.arrayContaining(['origin-public-a', 'origin-public-b']));
    expect(products.some((row) => row.slug === 'origin-private')).toBe(false);
    products.forEach((product) => {
      expect(product).not.toHaveProperty('creator_group_id');
      expect(product).not.toHaveProperty('reviewed_by');
      expect(product).not.toHaveProperty('updated_by');
    });
    const formulas = await readFile(join(dir, 'product_formula_components.jsonl'), 'utf8');
    expect(formulas).toContain('origin-public-a-component');
    expect(formulas).not.toContain('origin-private-component');
    const pairs = await readFile(join(dir, 'catalog_identity_pairs.jsonl'), 'utf8');
    expect(pairs).toContain('public-provenance');
    expect(pairs).not.toContain('private-provenance');
    expect(await readFile(join(dir, 'supplement_source_ids.jsonl'), 'utf8'))
      .toContain('public-supplement-source');
  } finally {
    await db.close();
    await rm(root, { recursive: true, force: true });
  }
}, 120_000);

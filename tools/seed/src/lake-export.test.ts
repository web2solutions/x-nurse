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

test('034/T-002 AC-002.1 exports only public tables and authenticates the sealed envelope', async () => {
  const db = await dryRunDatabase();
  const root = await mkdtemp(join(tmpdir(), 'lake-export-'));
  const key = randomBytes(32);
  try {
    await migrateUp(db, migrationsDirectory);
    // 034/T-002 and 003/FR-009: neither a working edit nor a scheduled version is public.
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
    // 034/FR-019. Published facts retain their measurement and citation identifiers.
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
    const snapshot = () => LocalCatalog.snapshot(root, key, async (statement) => {
      const [rows] = await db.query(statement);
      return rows.map((row) => {
        if (typeof row !== 'object' || row === null) throw new Error('Expected a database row');
        return row;
      });
    });
    const dir = await snapshot();
    const manifest = JSON.parse(await readFile(join(dir, 'complete.json'), 'utf8')) as {
      version: number; jsonl: Record<string, string>; seeds: Record<string, string>;
      tables: string[]; demos: number; counts: Record<string, number>;
    };
    expect(manifest.tables).toHaveLength(37);
    expect(manifest.counts.glossary_terms).toBe(1);
    expect(manifest.counts.guide_articles).toBe(1);
    expect(manifest.counts.nutrient_estimates).toBe(0);
    expect(manifest.counts.food_index_sources).toBe(0);
    expect(manifest.tables).not.toContain('profiles');
    expect(manifest.tables).not.toContain('lake_member_projection');
    expect(manifest.demos).toBe(0);
    expect(manifest.version).toBe(1);
    expect(Object.keys(manifest.seeds)).toHaveLength(27);
    expect(Object.keys(manifest.jsonl)).toHaveLength(37);
    const products = await readFile(join(dir, 'products.jsonl'), 'utf8');
    expect(products).not.toContain('Hidden');
    expect(products).toContain('Scientific');
    expect(products).toMatch(/"scientific_name": null/u);
    const facts = await readFile(join(dir, 'product_field_values.jsonl'), 'utf8');
    expect(facts).toContain('plasma-half-life');
    expect(facts).toContain('tissue-duration');
    expect(facts).toContain('"class": "publication"');
    expect(facts).toContain('"class": "pubchem"');
    expect(facts).toContain('"citation_cid": "42"');
    expect(manifest.counts.product_texts).toBe(0);
    const terms = await readFile(join(dir, 'glossary_terms.jsonl'), 'utf8');
    expect(terms).toContain('visible-text');
    expect(terms).not.toContain('private-edit');
    expect(terms).not.toContain('future-text');
    const recommendations = await readFile(join(dir, 'guide_recommendations.jsonl'), 'utf8');
    expect(recommendations).toContain('version-2');
    expect(recommendations).not.toContain('private-recommendation');
    expect(recommendations).not.toContain('unlinked-');
    expect(recommendations).not.toMatch(/version-[13]/u);
    expect(manifest.counts.guide_recommendation_publications).toBe(1);
    expect(manifest.counts.guide_recommendation_sets).toBe(1);
    await db.query('DELETE FROM guide_recommendation_publications WHERE version=2');
    const empty = await snapshot();
    expect(await readFile(join(empty, 'guide_recommendations.jsonl'), 'utf8')).toBe('');
    const sets = await readFile(join(empty, 'guide_recommendation_sets.jsonl'), 'utf8');
    expect(JSON.parse(sets)).toMatchObject({ version: 2 });
    const bytes = await readFile(join(dir, 'demo.sealed'));
    const decipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12));
    decipher.setAuthTag(bytes.subarray(-16));
    const clear = Buffer.concat([decipher.update(bytes.subarray(12, -16)), decipher.final()]);
    expect(clear.toString()).toBe('[]');
  } finally {
    await db.close();
    await rm(root, { recursive: true, force: true });
  }
}, 120_000);

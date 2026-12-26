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
        population_en,evidence_kind_pt,evidence_kind_en,position)
        SELECT owner_kind,owner_id,version,gen_random_uuid(),'version-'||version,
        'en','pt','en','pt','en',1 FROM guide_recommendation_sets;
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
    const dir = await LocalCatalog.snapshot(root, key, async (statement) => {
      const [rows] = await db.query(statement);
      return rows.map((row) => {
        if (typeof row !== 'object' || row === null) throw new Error('Expected a database row');
        return row;
      });
    });
    const manifest = JSON.parse(await readFile(join(dir, 'complete.json'), 'utf8')) as {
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
    expect(await readFile(join(dir, 'products.jsonl'), 'utf8')).toBe('');
    expect(manifest.counts.product_texts).toBe(0);
    const terms = await readFile(join(dir, 'glossary_terms.jsonl'), 'utf8');
    expect(terms).toContain('visible-text');
    expect(terms).not.toContain('private-edit');
    expect(terms).not.toContain('future-text');
    const recommendations = await readFile(join(dir, 'guide_recommendations.jsonl'), 'utf8');
    expect(recommendations).toContain('version-2');
    expect(recommendations).not.toContain('private-recommendation');
    expect(recommendations).not.toMatch(/version-[13]/u);
    expect(manifest.counts.guide_recommendation_publications).toBe(1);
    expect(manifest.counts.guide_recommendation_sets).toBe(1);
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

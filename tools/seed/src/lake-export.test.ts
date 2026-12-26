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
    expect(manifest.counts.guide_articles).toBe(0);
    expect(manifest.counts.nutrient_estimates).toBe(0);
    expect(manifest.counts.food_index_sources).toBe(0);
    expect(manifest.tables).not.toContain('profiles');
    expect(manifest.tables).not.toContain('lake_member_projection');
    expect(manifest.demos).toBe(0);
    expect(await readFile(join(dir, 'products.jsonl'), 'utf8')).toBe('');
    const terms = await readFile(join(dir, 'glossary_terms.jsonl'), 'utf8');
    expect(terms).toContain('visible-text');
    expect(terms).not.toContain('private-edit');
    expect(terms).not.toContain('future-text');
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

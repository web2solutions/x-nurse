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
    const dir = await LocalCatalog.snapshot(root, key, async (statement) => {
      const [rows] = await db.query(statement);
      return rows.map((row) => {
        if (typeof row !== 'object' || row === null) throw new Error('Expected a database row');
        return row;
      });
    });
    const manifest = JSON.parse(await readFile(join(dir, 'complete.json'), 'utf8')) as {
      tables: string[]; demos: number;
    };
    expect(manifest.tables).toHaveLength(35);
    expect(manifest.tables).not.toContain('profiles');
    expect(manifest.tables).not.toContain('lake_member_projection');
    expect(manifest.demos).toBe(0);
    expect(await readFile(join(dir, 'products.jsonl'), 'utf8')).toBe('');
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

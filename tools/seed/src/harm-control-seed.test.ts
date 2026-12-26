import { readFileSync } from 'node:fs';
import {
  migrateUp, migrationsDirectory, PostgresHarmControlStore,
} from '@x-nurse/adapters';
import { dryRunDatabase } from '@x-nurse/adapters/testing';
import { describe, expect, it } from 'bun:test';
import HarmControlSeed from './harm-control-seed.ts';

const read = (file: string) => JSON.parse(readFileSync(new URL(file, import.meta.url), 'utf8'));
const rows = HarmControlSeed.load(read('../../../seed/harm-control.json'));

describe('harm-control contexts (023/FR-007, FR-010)', () => {
  it('names catalog items of several types, and no steroid or SARM', () => {
    const types = new Map<string, string>([
      ...(read('../../../seed/peptide-guide.json').guides as { slug: string }[])
        .map(({ slug }): [string, string] => [slug, 'peptide']),
      ...([...read('../data/compounds.json'), ...read('../../../seed/sarms-supplies.json')] as {
        slug: string; type: string;
      }[]).map(({ slug, type }): [string, string] => [slug, type]),
      ...(read('../data/pharmacopoeia-items.json') as { slug: string }[])
        .map(({ slug }): [string, string] => [slug, 'supplement']),
    ]);
    const found = rows.map(({ productSlug }) => types.get(productSlug));
    expect([...new Set(found)].sort()).toEqual(['peptide', 'supplement', 'supply']);
    expect(rows.filter(({ productSlug }) => productSlug === 'serenoa')
      .map(({ cycle, complaint, sex }) => [cycle, complaint, sex])).toEqual([
      ['Esteroides à base de DHT', null, null], [null, 'Próstata', null],
      [null, 'Virilização', 'female'],
    ]);
  });

  it('refuses a file that is not a list, a broken row, and a row without a source', () => {
    expect(() => HarmControlSeed.load({})).toThrow('not a list');
    expect(() => HarmControlSeed.load([{ productSlug: 'a' }])).toThrow('row 0 is not a context');
    expect(() => HarmControlSeed.load([{ ...rows[0], source: ' ' }])).toThrow('has no source');
  });

  it('stores each context once and never returns the source', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    try {
      const store = new PostgresHarmControlStore(database);
      expect(await store.seed(rows)).toBe(rows.length);
      expect(await store.seed(rows)).toBe(0);
      const published = await store.published();
      expect(published).toHaveLength(rows.length);
      expect(JSON.stringify(published)).not.toContain('source');
      expect(published.every(({ mitigation }) => mitigation === null)).toBe(true);
    } finally {
      await database.close();
    }
  });
});

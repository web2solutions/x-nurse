import { readFileSync } from 'node:fs';
import { migrateUp, migrationsDirectory, PostgresProductFactStore } from '@x-nurse/adapters';
import { dryRunDatabase } from '@x-nurse/adapters/testing';
import { describe, expect, it } from 'bun:test';
import ProductFactSeed from './product-fact-seed.ts';

const read = (file: string) => JSON.parse(readFileSync(new URL(file, import.meta.url), 'utf8'));
const file = read('../../../seed/product-facts.json') as Record<string, string>[];
const facts = ProductFactSeed.load(file);
const of = (slug: string) => new Map(facts.filter(({ productSlug }) => productSlug === slug)
  .map((fact) => [fact.field, fact]));

describe('sourced product facts (023/FR-018)', () => {
  it('fills regulation and storage of every compound, supplement, and supply', () => {
    const slugs = [
      ...read('../data/compounds.json'), ...read('../../../seed/sarms-supplies.json'),
    ].filter(({ type }: { type: string }) => type !== 'peptide')
      .map(({ slug }: { slug: string }) => slug);
    expect(slugs.filter((slug) => !of(slug).has('regulatory') || !of(slug).has('storage')))
      .toEqual([]);
  });

  it('fills every plant with its tradition, its half-life, and where it comes from', () => {
    const plants = read('../data/pharmacopoeia-items.json') as { slug: string }[];
    const bare = (field: string) => plants.filter(({ slug }) => !of(slug).has(field as 'plant'));
    ['halfLife', 'route', 'regulatory', 'storage'].forEach((field) => {
      expect(bare(field)).toEqual([]);
    });
    expect(bare('tradition').length).toBeLessThanOrEqual(2);
  });

  it('warns about the poisonous plants', () => {
    ['aconitum-chasmanthum', 'aristolochia-indica', 'strychnos-nux-vomica', 'datura-metel']
      .forEach((slug) => expect(of(slug).get('caution')?.sourceUrl).toContain('pubmed'));
  });

  it('refuses a fact without a source, and a second value for one field', () => {
    const [row] = file;
    expect(() => ProductFactSeed.load({})).toThrow('not a list');
    expect(() => ProductFactSeed.load([null])).toThrow('product fact 0 is not valid');
    expect(() => ProductFactSeed.load([{ ...row, sourceUrl: 'http://x.test' }]))
      .toThrow('product fact 0 is not valid');
    expect(() => ProductFactSeed.load([{ ...row, productSlug: '' }])).toThrow('not valid');
    expect(() => ProductFactSeed.load([row, row])).toThrow('is there twice');
  });

  it('stores exactly the committed rows, and shows none of a product that is not public', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    try {
      const store = new PostgresProductFactStore(database);
      await store.apply(facts);
      await store.apply(facts.slice(0, 3));
      const [rows] = await database.query('SELECT count(*)::int AS n FROM product_facts');
      expect(rows).toEqual([{ n: 3 }]);
      expect(await store.published(facts[0]!.productSlug)).toEqual([]);
    } finally {
      await database.close();
    }
  });
});

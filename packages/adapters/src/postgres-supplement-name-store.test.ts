import { describe, expect, it } from 'bun:test';
import { CatalogProfile, type CatalogSnapshotDraft } from '@x-nurse/application';
import { dryRunDatabase } from './dry-run-database';
import { migrateUp, migrationsDirectory } from './migrate';
import PostgresCatalogSnapshotStore from './postgres-catalog-snapshot-store';
import PostgresCatalogStore from './postgres-catalog-store';
import PostgresSupplementNameStore from './postgres-supplement-name-store';

const draft = (): CatalogSnapshotDraft => ({
  slug: 'vitamin-c',
  name: 'Vitamin C',
  type: 'supplement',
  categorySlug: 'su-vitamin',
  categoryNameEn: 'Vitamin',
  categoryNamePt: 'Vitamina',
  halfLife: null,
  primaryRoute: 'Oral',
  texts: {
    summary: { pt: 'Resumo. Não é prescrição.', en: 'Summary. Not a prescription.' },
    description: { pt: 'Descrição.', en: 'Description.' },
  },
  profile: {
    ...CatalogProfile.blank(),
    externalId: 'ext-vitamin-c',
    productClass: 'Vitamin',
    synonyms: [],
    doseFrequency: 'once-daily',
    pctRequired: false,
    sourceNotes: 'do not publish this prose',
  },
});

describe('supplement name store (023/FR-011)', () => {
  it('writes the sourced name and keeps the source off the public read', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    try {
      await new PostgresCatalogSnapshotStore(database).apply([draft()], new Date());
      await new PostgresSupplementNameStore(database).apply([{
        slug: 'vitamin-c',
        scientificName: 'L-Ascorbic Acid',
        source: 'PubChem, CID 54670067',
      }]);
      const [rows] = await database.query(
        `SELECT scientific_name, scientific_name_source
         FROM products WHERE slug = 'vitamin-c'`,
      ) as [{ scientific_name: string; scientific_name_source: string }[], unknown];
      expect(rows[0]).toEqual({
        scientific_name: 'L-Ascorbic Acid',
        scientific_name_source: 'PubChem, CID 54670067',
      });
      const published = await new PostgresCatalogStore(database)
        .publicView()
        .publishedProduct('vitamin-c');
      expect(published?.scientificName).toBe('L-Ascorbic Acid');
      expect(JSON.stringify(published)).not.toContain('PubChem');
      expect(JSON.stringify(published)).not.toContain('54670067');
    } finally {
      await database.close();
    }
  });
});

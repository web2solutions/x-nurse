import { describe, expect, it } from 'bun:test';
import { CatalogProfile, type CatalogSnapshotDraft } from '@x-nurse/application';
import { dryRunDatabase } from './dry-run-database';
import { migrateUp, migrationsDirectory } from './migrate';
import PostgresCatalogSnapshotStore from './postgres-catalog-snapshot-store';
import PostgresCatalogStore from './postgres-catalog-store';

const draft = (name = 'Testosterone'): CatalogSnapshotDraft => ({
  slug: 'testosterone',
  name,
  type: 'steroid',
  categorySlug: 'st-injectable',
  categoryNameEn: 'Injectable',
  categoryNamePt: 'Injetável',
  halfLife: '4.5D',
  primaryRoute: 'IM',
  texts: {
    summary: { pt: 'Resumo. Não é prescrição.', en: 'Summary. Not a prescription.' },
    description: { pt: 'Descrição.', en: 'Description.' },
  },
  profile: {
    ...CatalogProfile.blank(),
    externalId: 'ext-testosterone',
    productClass: 'Injectable AAS',
    synonyms: ['Test'],
    doseFrequency: 'twice-weekly',
    pctRequired: true,
    sourceNotes: 'do not publish this prose',
  },
});

describe('compound snapshot store (006/FR-022)', () => {
  it('publishes, stays idempotent, and hides source prose from the public read', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    try {
      const store = new PostgresCatalogSnapshotStore(database);
      const at = new Date('2026-12-09T03:00:00Z');
      const first = await store.apply([draft()], at);
      expect(first.created).toEqual(['Testosterone']);

      const catalog = new PostgresCatalogStore(database);
      const published = await catalog.publicView().publishedProduct('testosterone');
      expect(published?.type).toBe('steroid');
      expect(published?.lifecycle).toBe('published');
      expect(published?.contentOrigin).toBe('import');
      expect(published?.profile.productClass).toBe('Injectable AAS');
      expect(published?.profile.synonyms).toEqual(['Test']);
      expect(published?.profile.sourceNotes).toBeNull();

      const operator = await catalog.product(published!.id);
      expect(operator?.profile.sourceNotes).toContain('do not publish');

      const second = await store.apply([draft()], at);
      expect(second.unchanged).toEqual(['Testosterone']);
      expect(second.created).toEqual([]);

      const renamed = await store.apply([draft('Testosterona')], at);
      expect(renamed.updated).toEqual(['Testosterona']);

      await database.query(
        'UPDATE products SET last_operator_edit_at = now() WHERE slug = \'testosterone\'',
      );
      const skipped = await store.apply([draft('Outro')], at);
      expect(skipped.skipped).toEqual(['Outro']);
      const kept = await catalog.publicView().publishedProduct('testosterone');
      expect(kept?.name).toBe('Testosterona');
    } finally {
      await database.close();
    }
  });

  it('stores semicolons and apostrophes that the text contains', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    try {
      const row = draft();
      row.halfLife = '48–60HR (plasma); ~184D (adipose)';
      row.profile = {
        ...row.profile,
        synonyms: ['4\'', 'Lugol\'s solution'],
        sourceNotes: 'it\'s a note; keep the semicolon',
      };
      await new PostgresCatalogSnapshotStore(database).apply([row], new Date());
      const [stored] = await database.query(
        'SELECT half_life FROM products WHERE slug = \'testosterone\'',
      );
      expect(stored).toEqual([{ half_life: '48–60HR (plasma); ~184D (adipose)' }]);
      const catalog = new PostgresCatalogStore(database);
      const published = await catalog.publicView().publishedProduct('testosterone');
      expect(published?.profile.synonyms).toEqual(['4\'', 'Lugol\'s solution']);
      expect(published?.profile.sourceNotes).toBeNull();
      const operator = await catalog.product(published!.id);
      expect(operator?.profile.sourceNotes).toBe('it\'s a note; keep the semicolon');
    } finally {
      await database.close();
    }
  });

  it('rebuilds a profile row that was removed', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    try {
      const store = new PostgresCatalogSnapshotStore(database);
      await store.apply([draft()], new Date());
      await database.query(
        `DELETE FROM product_import_profiles
         WHERE product_id IN (SELECT id FROM products WHERE slug = 'testosterone')`,
      );
      const again = await store.apply([draft()], new Date());
      expect(again.updated).toEqual(['Testosterone']);
    } finally {
      await database.close();
    }
  });

  it('does not republish an archived import', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    try {
      const store = new PostgresCatalogSnapshotStore(database);
      await store.apply([draft()], new Date());
      await database.query(
        'UPDATE products SET lifecycle = \'archived\' WHERE slug = \'testosterone\'',
      );
      const again = await store.apply([draft()], new Date());
      expect(again.skipped).toEqual(['Testosterone']);
      const catalog = new PostgresCatalogStore(database);
      await expect(catalog.publicView().publishedProducts('steroid')).resolves.toEqual([]);
    } finally {
      await database.close();
    }
  });
});

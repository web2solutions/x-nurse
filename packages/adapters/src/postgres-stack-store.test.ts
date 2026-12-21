import { describe, expect, it } from 'bun:test';
import { CatalogProfile, type CatalogSnapshotDraft, type StackDraft } from '@x-nurse/application';
import { dryRunDatabase } from './dry-run-database';
import { migrateUp, migrationsDirectory } from './migrate';
import PostgresCatalogSnapshotStore from './postgres-catalog-snapshot-store';
import PostgresStackStore from './postgres-stack-store';

const product = (): CatalogSnapshotDraft => ({
  slug: 'ostarine',
  name: 'Ostarine',
  type: 'SARM',
  categorySlug: 'sarms',
  categoryNameEn: 'SARMs',
  categoryNamePt: 'SARMs',
  halfLife: '~24HR',
  primaryRoute: 'Oral',
  texts: {
    summary: { pt: 'Não é prescrição.', en: 'Not a prescription.' },
    description: { pt: 'Ficha.', en: 'Card.' },
  },
  profile: CatalogProfile.blank(),
});

const stack = (doseMax = 25): StackDraft => ({
  slug: 'first-sarm-cycle-recomp',
  name: 'First SARM Cycle (Recomp)',
  categories: ['muscle-gain'],
  risk: 'Moderate',
  summary: 'Entry-level stack for recomp.',
  phases: [
    {
      label: 'Semanas 1–8', weekFrom: 1, weekTo: 8, span: 'week',
    },
    {
      label: 'Dias 1–3', weekFrom: 1, weekTo: 3, span: 'day',
    },
  ],
  members: [
    {
      slug: 'ostarine',
      name: 'Ostarine',
      weekFrom: 1,
      weekTo: 8,
      span: 'week',
      doseMin: 20,
      doseMax,
      unit: 'mg',
      frequency: 'Once daily (AM)',
      note: 'Take with water',
    },
    {
      slug: 'not-in-catalog',
      name: 'Unlisted',
      weekFrom: null,
      weekTo: null,
      span: 'week',
      doseMin: 12.5,
      doseMax: 12.5,
      unit: 'mg',
      frequency: null,
      note: null,
    },
  ],
});

describe('stack store (006/FR-024)', () => {
  it('keeps a dose range, links a published product, and changes nothing the second time', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    try {
      await new PostgresCatalogSnapshotStore(database).apply([product()], new Date('2026-12-10T00:00:00Z'));
      const store = new PostgresStackStore(database);
      const at = new Date('2026-12-10T00:00:00Z');
      const first = await store.apply([stack()], at);
      expect(first.created).toEqual(['First SARM Cycle (Recomp)']);

      const shown = await store.publishedBySlug('first-sarm-cycle-recomp');
      const ostarine = shown?.members[0];
      expect(ostarine).toMatchObject({
        doseMin: 20, doseMax: 25, unit: 'mg', productType: 'SARM', weekFrom: 1, weekTo: 8,
      });
      expect(shown?.members[1]).toMatchObject({ slug: 'not-in-catalog', productType: null, weekFrom: null });
      expect(shown?.phases.map((phase) => phase.span)).toEqual(['week', 'day']);

      const second = await store.apply([stack()], at);
      expect(second.unchanged).toEqual(['First SARM Cycle (Recomp)']);
      expect(second.created).toEqual([]);

      const updated = await store.apply([stack(30)], at);
      expect(updated.updated).toEqual(['First SARM Cycle (Recomp)']);
      expect((await store.publishedBySlug('first-sarm-cycle-recomp'))?.members[0]?.doseMax).toBe(30);

      const list = await store.published();
      expect(list.map((item) => item.slug)).toEqual(['first-sarm-cycle-recomp']);
      expect(list[0]).toMatchObject({
        compounds: 2, span: 'week', weekFrom: 1, weekTo: 8,
      });
      expect(await store.publishedBySlug('missing')).toBeNull();
      expect(await store.markControl('missing', true)).toBe(false);
      expect(await store.markControl('first-sarm-cycle-recomp', true)).toBe(true);
      expect((await store.published())[0]?.controlStack).toBe(true);
      expect(await store.markControl('first-sarm-cycle-recomp', false)).toBe(true);
    } finally {
      await database.close();
    }
  });
});

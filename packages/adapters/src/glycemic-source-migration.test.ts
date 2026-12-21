import { createRequire } from 'node:module';
import { describe, expect, it } from 'bun:test';
import { FoodImporter, type SnapshotFoodRow } from '@x-nurse/domain';
import type { QueryInterface } from 'sequelize';
import { dryRunDatabase } from './dry-run-database';
import { migrateUp, migrationsDirectory } from './migrate';
import PostgresFoodImportStore from './postgres-food-import-store';
import PostgresFoodStore from './postgres-food-store';
import PostgresGlycemicIndexStore from './postgres-glycemic-index-store';

type Migration = {
  up(input: { context: QueryInterface }): Promise<void>;
  down(input: { context: QueryInterface }): Promise<void>;
};

const sourceMigration = createRequire(import.meta.url)(
  '../migrations/20261228100000-glycemic-source.cjs',
) as Migration;
const approvedMigration = createRequire(import.meta.url)(
  '../migrations/20261229100000-approved-023.cjs',
) as Migration;

const food: SnapshotFoodRow = {
  sourceId: 'food-banana',
  namePt: 'Banana',
  nameEn: 'Banana',
  category: 'Frutas',
  servingUnit: 'g',
  servingSizeGrams: 100,
  nutrients: {
    calories: 89, protein: 1.1, carbohydrate: 23, fat: 0.3,
  },
};

describe('glycemic source migration (023/FR-003, XNU-280)', () => {
  it('keeps the published value and its source together through down and up', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    const context = database.getQueryInterface();
    try {
      const imports = new PostgresFoodImportStore(database);
      await imports.apply(FoodImporter.plan(
        [food],
        await imports.existingFoods(),
        await imports.publishedValues(),
      ));
      await new PostgresGlycemicIndexStore(database).apply([{
        sourceId: 'food-banana',
        glycemicIndex: 51,
        source: 'Atkinson et al., Diabetes Care, 2008, PMC2584181, glucose scale, Table 1, Banana, raw',
      }]);
      await approvedMigration.down({ context });
      await sourceMigration.down({ context });
      const [withdrawn] = await database.query(
        'SELECT glycemic_index FROM foods WHERE name_pt = :name',
        { replacements: { name: 'Banana' } },
      ) as [{ glycemic_index: string | null }[], unknown];
      expect(withdrawn[0]?.glycemic_index).toBeNull();
      await sourceMigration.up({ context });
      await approvedMigration.up({ context });
      const published = await new PostgresFoodStore(database).listPublic('Banana');
      expect(published[0]?.glycemicIndex).toBeNull();
      await new PostgresGlycemicIndexStore(database).apply([{
        sourceId: 'food-banana',
        glycemicIndex: 51,
        source: 'Atkinson et al., Diabetes Care, 2008, PMC2584181, glucose scale, Table 1, Banana, raw',
      }]);
      const [restored] = await database.query(
        `SELECT glycemic_index, glycemic_source
         FROM foods WHERE name_pt = :name`,
        { replacements: { name: 'Banana' } },
      ) as [{ glycemic_index: string; glycemic_source: string }[], unknown];
      expect(Number(restored[0]?.glycemic_index)).toBe(51);
      expect(restored[0]?.glycemic_source).toContain('PMC2584181');
    } finally {
      await database.close();
    }
  });
});

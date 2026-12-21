import { describe, expect, it } from 'bun:test';
import { FoodImporter, type SnapshotFoodRow } from '@x-nurse/domain';
import { dryRunDatabase } from './dry-run-database';
import { migrateUp, migrationsDirectory } from './migrate';
import PostgresFoodImportStore from './postgres-food-import-store';
import PostgresFoodStore from './postgres-food-store';
import PostgresGlycemicIndexStore from './postgres-glycemic-index-store';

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

describe('glycemic index store (023/FR-003)', () => {
  it('writes the published value and keeps the source off the public read', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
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
      const [rows] = await database.query(
        `SELECT f.glycemic_index, f.glycemic_source
         FROM foods f JOIN food_source_ids s ON s.food_id = f.id
         WHERE s.source_id = 'food-banana'`,
      ) as [{ glycemic_index: string; glycemic_source: string }[], unknown];
      expect(Number(rows[0]?.glycemic_index)).toBe(51);
      expect(rows[0]?.glycemic_source).toContain('PMC2584181');
      const published = await new PostgresFoodStore(database).listPublic('Banana');
      expect(published[0]?.glycemicIndex).toBe(51);
      expect(JSON.stringify(published)).not.toContain('PMC2584181');
      expect(JSON.stringify(published)).not.toContain('Atkinson');
    } finally {
      await database.close();
    }
  });
});

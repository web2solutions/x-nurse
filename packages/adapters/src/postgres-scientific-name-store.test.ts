import { describe, expect, it } from 'bun:test';
import { FoodImporter, type SnapshotFoodRow } from '@x-nurse/domain';
import { dryRunDatabase } from './dry-run-database';
import { migrateUp, migrationsDirectory } from './migrate';
import PostgresFoodImportStore from './postgres-food-import-store';
import PostgresScientificNameStore from './postgres-scientific-name-store';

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

describe('scientific name store (023/FR-011)', () => {
  it('writes the sourced name and leaves the glycemic index empty', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    try {
      const imports = new PostgresFoodImportStore(database);
      await imports.apply(FoodImporter.plan(
        [food],
        await imports.existingFoods(),
        await imports.publishedValues(),
      ));
      await new PostgresScientificNameStore(database).apply([{
        sourceId: 'food-banana',
        scientificName: 'Musa acuminata Colla',
        source: 'USDA FoodData Central, SR Legacy, April 2018, FDC 173944',
      }]);
      const [rows] = await database.query(
        `SELECT f.scientific_name, f.scientific_name_source, f.glycemic_index
         FROM foods f JOIN food_source_ids s ON s.food_id = f.id
         WHERE s.source_id = 'food-banana'`,
      ) as [{
        scientific_name: string;
        scientific_name_source: string;
        glycemic_index: string | null;
      }[], unknown];
      expect(rows[0]).toEqual({
        scientific_name: 'Musa acuminata Colla',
        scientific_name_source: 'USDA FoodData Central, SR Legacy, April 2018, FDC 173944',
        glycemic_index: null,
      });
    } finally {
      await database.close();
    }
  });
});

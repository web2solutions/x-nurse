import { describe, expect, it } from 'bun:test';
import { FoodImporter, type SnapshotFoodRow } from '@x-nurse/domain';
import { dryRunDatabase } from './dry-run-database';
import { migrateUp, migrationsDirectory } from './migrate';
import PostgresFoodImportStore from './postgres-food-import-store';
import PostgresFoodStore from './postgres-food-store';
import PostgresIngredientNameStore from './postgres-ingredient-name-store';

const food: SnapshotFoodRow = {
  sourceId: 'food-bread',
  namePt: 'Pão de teste',
  nameEn: 'Test bread',
  category: 'Grãos',
  servingUnit: 'g',
  servingSizeGrams: 100,
  nutrients: {
    calories: 250, protein: 8, carbohydrate: 48, fat: 3,
  },
};

describe('ingredient name store (023/FR-011, AC-011.2)', () => {
  it('writes the sourced ingredient name and keeps the source off the public page', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    try {
      const imports = new PostgresFoodImportStore(database);
      await imports.apply(FoodImporter.plan(
        [food],
        await imports.existingFoods(),
        await imports.publishedValues(),
      ));
      await new PostgresIngredientNameStore(database).apply([{
        sourceId: 'food-bread',
        ingredient: 'Wheat, hard red winter',
        scientificName: 'Triticum aestivum L.',
        source: 'USDA FoodData Central, SR Legacy, April 2018, FDC 168890',
      }]);
      const [ids] = await database.query(
        'SELECT food_id FROM food_source_ids WHERE source_id = \'food-bread\'',
      ) as [{ food_id: string }[], unknown];
      const page = await new PostgresFoodStore(database)
        .publicReader()
        .findById(ids[0]?.food_id ?? '');
      expect(page?.scientificName).toBeNull();
      expect(page?.ingredientScientificNames).toEqual(['Triticum aestivum L.']);
    } finally {
      await database.close();
    }
  });
});

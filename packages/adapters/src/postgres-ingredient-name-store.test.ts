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

  it('removes the untouched mozzarella milk alias and keeps an edited alias', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    const mozzarella: SnapshotFoodRow = {
      ...food,
      sourceId: '1abf0279-44ec-48d3-ba10-2344f965e850',
      namePt: 'Mussarela',
      nameEn: 'Mozzarella',
      category: 'Laticínios',
    };
    try {
      const imports = new PostgresFoodImportStore(database);
      await imports.apply(FoodImporter.plan(
        [mozzarella],
        await imports.existingFoods(),
        await imports.publishedValues(),
      ));
      const store = new PostgresIngredientNameStore(database);
      const [ids] = await database.query(
        `SELECT food_id FROM food_source_ids
         WHERE source_id = '1abf0279-44ec-48d3-ba10-2344f965e850'`,
      ) as [{ food_id: string }[], unknown];
      await database.query(
        `INSERT INTO food_ingredient_scientific_names
           (food_id, ingredient, scientific_name, source)
         VALUES
           (:foodId, 'whole milk', 'Bos taurus', 'NCBI Taxonomy 9913'),
           (:foodId, 'cow milk', 'Bos taurus', 'NCBI Taxonomy 9913')`,
        { replacements: { foodId: ids[0]?.food_id ?? '' } },
      );
      await store.apply([{
        sourceId: mozzarella.sourceId,
        ingredient: 'whole milk',
        scientificName: 'Bos taurus',
        source: 'NCBI Taxonomy 9913',
      }]);
      const page = await new PostgresFoodStore(database)
        .publicReader()
        .findById(ids[0]?.food_id ?? '');
      expect(page?.ingredientScientificNames).toEqual(['Bos taurus']);
      await store.apply([{
        sourceId: mozzarella.sourceId,
        ingredient: 'cow milk',
        scientificName: 'Bos taurus',
        source: 'operator edit',
      }]);
      await store.apply([{
        sourceId: mozzarella.sourceId,
        ingredient: 'whole milk',
        scientificName: 'Bos taurus',
        source: 'NCBI Taxonomy 9913',
      }]);
      const [kept] = await database.query(
        `SELECT ingredient, source
         FROM food_ingredient_scientific_names
         WHERE food_id = :foodId
         ORDER BY ingredient`,
        { replacements: { foodId: ids[0]?.food_id ?? '' } },
      ) as [{ ingredient: string; source: string }[], unknown];
      expect(kept).toEqual([
        { ingredient: 'cow milk', source: 'operator edit' },
        { ingredient: 'whole milk', source: 'NCBI Taxonomy 9913' },
      ]);
    } finally {
      await database.close();
    }
  });
});

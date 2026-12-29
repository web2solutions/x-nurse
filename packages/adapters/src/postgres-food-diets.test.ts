import { describe, expect, it } from 'bun:test';
import { FoodImporter, type SnapshotFoodRow } from '@x-nurse/domain';
import { dryRunDatabase } from './dry-run-database';
import { migrateUp, migrationsDirectory } from './migrate';
import PostgresFoodDietStore from './postgres-food-diet-store';
import PostgresFoodImportStore from './postgres-food-import-store';
import PostgresFoodStore from './postgres-food-store';

const food = (sourceId: string, namePt: string, calories: number): SnapshotFoodRow => ({
  sourceId,
  namePt,
  nameEn: null,
  category: 'Outros',
  servingUnit: 'g',
  servingSizeGrams: 100,
  nutrients: { calories },
});

describe('public food diets (023/FR-004, T-029)', () => {
  it('reads the reviewed diets, and nothing for a food without a review', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    try {
      // The twins become one food, so the review of either source id reaches it.
      await new PostgresFoodImportStore(database).apply([
        food('tofu-a', 'Tofu', 76), food('tofu-b', 'Tofu', 76),
        food('bala', 'Bala', 380), food('novo', 'Novo', 10),
      ], FoodImporter.plan);
      const store = new PostgresFoodDietStore(database);
      const read = async () => Object.fromEntries(
        (await new PostgresFoodStore(database).listPublic())
          .map(({ namePt, diets }) => [namePt, diets]),
      );
      await store.apply([
        { sourceId: 'tofu-b', diets: ['vegana', 'low-carb'] },
        { sourceId: 'bala', diets: [] },
        { sourceId: 'gone', diets: ['vegana'] },
      ]);
      expect(await read()).toEqual({ Tofu: ['vegana', 'low-carb'], Bala: [], Novo: null });

      // An empty review clears nothing; a later write updates only the foods it names.
      await store.apply([]);
      expect((await read()).Tofu).toEqual(['vegana', 'low-carb']);
      await store.apply([{ sourceId: 'novo', diets: ['paleo'] }]);
      expect(await read()).toEqual({ Tofu: ['vegana', 'low-carb'], Bala: [], Novo: ['paleo'] });
      expect((await new PostgresFoodStore(database).publicReader().findById(
        (await new PostgresFoodStore(database).listPublic('Novo'))[0]!.id,
      ))?.diets).toEqual(['paleo']);
    } finally {
      await database.close();
    }
  }, 60_000);
});

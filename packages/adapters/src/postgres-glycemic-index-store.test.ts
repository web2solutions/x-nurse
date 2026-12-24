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
      const enrichment = new PostgresGlycemicIndexStore(database);
      await enrichment.apply([{
        sourceId: 'food-banana',
        glycemicIndex: 51,
        source: 'Atkinson et al., Diabetes Care, 2008, PMC2584181, glucose scale, Table 1, Banana, raw',
      }]);
      // 023. An empty update must preserve the sourced value and its attribution.
      await enrichment.apply([]);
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

  it('clears the untouched cola value and keeps an operator edit', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    const cola: SnapshotFoodRow = {
      ...food,
      sourceId: '538e1c57-321d-4361-8582-dd5783d197fb',
      namePt: 'Refrigerante Cola',
      nameEn: 'Cola Soda',
      category: 'Bebidas',
    };
    const colaSource = 'Atkinson et al., Diabetes Care, 2008, PMC2584181, glucose scale, '
      + 'Table 1, Soft drink/soda';
    try {
      const imports = new PostgresFoodImportStore(database);
      await imports.apply(FoodImporter.plan(
        [cola],
        await imports.existingFoods(),
        await imports.publishedValues(),
      ));
      const store = new PostgresGlycemicIndexStore(database);
      await database.query(
        `UPDATE foods AS f
         SET glycemic_index = 59,
             glycemic_source = :source
         FROM food_source_ids AS s
         WHERE f.id = s.food_id
           AND s.source_id = :sourceId`,
        { replacements: { source: colaSource, sourceId: cola.sourceId } },
      );
      await store.apply([]);
      const published = await new PostgresFoodStore(database).listPublic('Refrigerante Cola');
      expect(published[0]?.glycemicIndex).toBeNull();
      await store.apply([{
        sourceId: cola.sourceId,
        glycemicIndex: 53,
        source: 'operator edit',
      }]);
      await store.apply([]);
      const edited = await new PostgresFoodStore(database).listPublic('Refrigerante Cola');
      expect(edited[0]?.glycemicIndex).toBe(53);
    } finally {
      await database.close();
    }
  });
});

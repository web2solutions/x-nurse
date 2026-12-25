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
      await imports.apply([food], FoodImporter.plan);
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
      await imports.apply([cola], FoodImporter.plan);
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

describe('008/T-123, T-124 and 023/T-021, XNU-358', () => {
  it('023/AC-003.8, AC-003.9 and AC-003.12 distinguish disjoint and overlapping dates', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    try {
      const imports = new PostgresFoodImportStore(database);
      const store = new PostgresGlycemicIndexStore(database);
      const reads = new PostgresFoodStore(database);
      const ranks = ['table', 'study', 'community'] as const;
      await ranks.reduce(async (previous, rank) => {
        await previous;
        const sourceId = `date-${rank}`;
        await imports.apply([{ ...food, sourceId, namePt: sourceId }], FoodImporter.plan);
        const row = (glycemicIndex: number, published: string) => ({
          sourceId,
          rank,
          glycemicIndex,
          published,
          source: `${rank} ${published}`,
        });
        await store.apply([row(51, '2015-01-16'), row(48, '2014')]);
        expect((await reads.listPublic(sourceId))[0]?.glycemicIndex).toBe(51);
        await store.apply([row(55, '2015-04-02')]);
        expect((await reads.listPublic(sourceId))[0]?.glycemicIndex).toBe(55);
        await store.apply([row(60, '2015')]);
        await store.apply([row(71, '2025')]);
        expect((await reads.listPublic(sourceId))[0]?.glycemicIndex).toBeNull();
      }, Promise.resolve());
    } finally {
      await database.close();
    }
  }, 120_000);

  it('003/AC-031.2, 008/T-124 preserves the exact private choice through replay', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    try {
      const imports = new PostgresFoodImportStore(database);
      await imports.apply([food], FoodImporter.plan);
      const store = new PostgresGlycemicIndexStore(database);
      const reads = new PostgresFoodStore(database);
      const { id } = (await reads.listPublic('Banana'))[0]!;
      const operator = '548fa8d0-84a4-4b21-852a-1efe979a354b';
      await database.query(
        `INSERT INTO operators (id, email, password_hash, roles)
         VALUES (:operator, 'index-editor@example.com', 'test', '{"catalog editor"}')`,
        { replacements: { operator } },
      );
      const input = ['A', 'B', 'C'].map((source) => ({
        sourceId: food.sourceId,
        source,
        rank: 'community' as const,
        glycemicIndex: source === 'C' ? 52 : 47,
      }));
      await store.apply(input);
      const before = await reads.glycemicOptions(id);
      expect(before.map((row) => row.source)).toEqual(['A', 'B', 'C']);
      expect(new Set(before.map((row) => row.sourceKey)).size).toBe(3);
      expect(before.every((row) => row.importedAt && Number.isFinite(Date.parse(row.importedAt))))
        .toBe(true);
      const choice = { value: 47, rank: 'community' as const };
      expect(await reads.confirmGlycemic(id, choice, operator)).toBe(false);
      const wrongKey = { ...choice, sourceKey: before[2]!.sourceKey };
      expect(await reads.confirmGlycemic(id, wrongKey, operator)).toBe(false);
      const { sourceKey } = (before[1]!);
      expect(await reads.confirmGlycemic(id, { ...choice, sourceKey }, operator)).toBe(true);
      await store.apply([...input].reverse());
      const after = await reads.glycemicOptions(id);
      expect(after).toEqual(before.map((row) => ({
        ...row, selectable: false, confirmed: row.sourceKey === sourceKey,
      })));
      expect(await reads.confirmGlycemic(id, { ...choice, sourceKey }, operator)).toBe(false);
      const [stored] = await database.query('SELECT glycemic_source FROM foods WHERE id = :id', { replacements: { id } });
      expect(stored).toEqual([{ glycemic_source: 'B' }]);
      const [roles] = await database.query(
        `SELECT has_table_privilege('app_public', 'food_index_sources', 'SELECT') AS public_read,
                has_table_privilege('app_customer', 'food_index_sources', 'SELECT') AS customer_read`,
      );
      expect(roles).toEqual([{ public_read: false, customer_read: false }]);
    } finally {
      await database.close();
    }
  }, 120_000);

  it('protects confirmations and conflicts across later imports, exact twins and source ranks', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    try {
      const imports = new PostgresFoodImportStore(database);
      const store = new PostgresGlycemicIndexStore(database);
      const reads = new PostgresFoodStore(database);
      const add = (key: string, calories = 89) => imports.apply([{
        ...food, sourceId: key, namePt: 'BANANA', nameEn: key, nutrients: { calories },
      }], FoodImporter.plan);
      const value = (rank: 'table' | 'study' | 'community', glycemicIndex: number, year?: string) => ({
        sourceId: 'first', source: rank + glycemicIndex, rank, glycemicIndex, ...(year ? { published: year } : {}),
      });
      const read = async () => (await reads.listPublic('Banana'))[0];
      await add('first');
      expect(await reads.glycemicOptions((await read())!.id)).toEqual([]);
      await store.apply([value('community', 50, '2013'), value('community', 51, '2018')]);
      expect(await read()).toMatchObject({ glycemicIndex: 51, glycemicCommunity: true });
      expect(await reads.listPublic('Banana', true)).toHaveLength(0);
      await store.apply([value('study', 49, '2012')]);
      expect(await read()).toMatchObject({ glycemicIndex: 49, glycemicCommunity: false });
      await store.apply([value('table', 46, '2008'), value('table', 47, '2010')]);
      expect((await read())?.glycemicIndex).toBe(47);
      await store.apply([value('table', 45)]);
      expect((await read())?.glycemicIndex).toBeNull();
      await store.apply([value('table', 48, '2026')]);
      expect((await read())?.glycemicIndex).toBeNull();

      const confirm = async (sourceId: string, index: number, rank: string) => {
        const replacements = { sourceId, index, rank };
        await database.query(
          `UPDATE foods SET glycemic_index = :index, glycemic_rank = :rank, glycemic_hold = false
             WHERE id IN (SELECT food_id FROM food_source_ids WHERE source_id = :sourceId)`,
          { replacements },
        );
        await database.query(
          `INSERT INTO food_confirmations (food_id, field)
           SELECT food_id, 'glycemicIndex' FROM food_source_ids WHERE source_id = :sourceId`,
          { replacements },
        );
      };
      const operator = '0fc6d895-691b-4448-b65c-3d8b6f746008';
      await database.query(
        `INSERT INTO operators (id, email, password_hash, roles)
         VALUES (:operator, 'editor@example.com', 'test', '{"catalog editor"}')`,
        { replacements: { operator } },
      );
      const held = (await read())!.id;
      const eligible = async () => (await reads.glycemicOptions(held)).filter((o) => o.selectable);
      expect(await eligible()).toHaveLength(2);
      expect(await reads.confirmGlycemic(held, { value: 48, rank: 'table' }, operator)).toBe(false);
      expect(await reads.confirmGlycemic(held, { value: 47, rank: 'table' }, operator)).toBe(true);
      expect(await reads.confirmGlycemic(held, { value: 45, rank: 'table' }, operator)).toBe(false);
      await database.query('DELETE FROM food_confirmations WHERE food_id = :held', {
        replacements: { held },
      });
      await confirm('first', 51, 'community');
      await store.apply([value('table', 99)]);
      expect((await reads.listPublic('Banana', true))[0]).toMatchObject({
        glycemicIndex: 51, glycemicCommunity: true,
      });
      await add('second', 73);
      expect(await reads.listPublic('Banana')).toHaveLength(2);
      expect((await read())?.duplicateName).toBe(true);
      await confirm('second', 51, 'study');
      await add('second');
      expect(await reads.listPublic('Banana')).toHaveLength(1);
      expect(await read()).toMatchObject({
        glycemicIndex: 51, glycemicCommunity: false, duplicateName: false,
      });
      await add('third', 75);
      await confirm('third', 42, 'table');
      await add('third');
      await add('fourth');
      await store.apply([value('table', 51)]);
      expect((await read())?.glycemicIndex).toBeNull();
      const [ids] = await database.query(
        'SELECT source_id FROM food_source_ids WHERE food_id = :id',
        { replacements: { id: (await read())?.id } },
      );
      expect(ids).toHaveLength(4);
      const alternatives = await eligible();
      expect(alternatives.map((option) => option.value)).toEqual([42, 51]);
      expect(await reads.listPublic('Banana', true)).toHaveLength(0);
    } finally {
      await database.close();
    }
  }, 120_000);
});

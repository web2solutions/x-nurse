import { readFileSync } from 'node:fs';
import {
  migrateUp, migrationsDirectory, PostgresCatalogStore, PostgresFoodImportStore, PostgresFoodStore,
} from '@x-nurse/adapters';
import { dryRunDatabase } from '@x-nurse/adapters/testing';
import { FoodImporter, type SnapshotFoodRow } from '@x-nurse/domain';
import { describe, expect, it } from 'bun:test';
import PharmacopoeiaSeed from './pharmacopoeia-seed.ts';
import SeedCli from './seed-cli.ts';

const foodsFile = new URL('../data/foods.json', import.meta.url);
const compoundsFile = new URL('../data/compounds.json', import.meta.url);
const pharmacopoeiaFile = new URL('../data/pharmacopoeia-items.json', import.meta.url);

describe('exclusive catalog seed (023/FR-012, 008/FR-014)', () => {
  it('publishes pharmacopoeia as supplements only and fills a sourced flax vitamin K', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    try {
      const cli = new SeedCli(() => database, async () => {});
      const result = await cli.run({
        DATABASE_URL: 'postgres://unused',
        APP_ENV: 'production',
      }, compoundsFile, foodsFile);
      expect(result.code, result.out).toBe(0);

      const [leftover] = await database.query(
        "SELECT count(*)::int AS n FROM food_source_ids WHERE source_id LIKE 'api-i-%'",
      ) as [{ n: number }[], unknown];
      expect(leftover[0]?.n).toBe(0);

      const items = PharmacopoeiaSeed.load(JSON.parse(readFileSync(pharmacopoeiaFile, 'utf8')));
      expect(items.length).toBeGreaterThanOrEqual(200);
      const catalog = new PostgresCatalogStore(database).publicView();
      const first = items[0];
      if (first === undefined) {
        throw new Error('the pharmacopoeia file is empty');
      }
      const supplement = await catalog.publishedProduct(first.slug);
      expect(supplement?.type).toBe('supplement');
      expect(await catalog.publishedProduct('panax-ginseng')).toMatchObject({
        type: 'supplement', scientificName: 'Panax ginseng',
      });
      expect(supplement?.scientificName).toBe(first.scientificName);

      const listed = await new PostgresFoodStore(database).listPublic();
      expect(listed.some((food) => food.nameEn === first.nameEn)).toBe(false);
      expect(listed.some((food) => food.namePt === 'Semente de Linhaça')).toBe(true);
      expect(listed.some((food) => (
        (food.namePt ?? '').includes('Serenoa') || (food.nameEn ?? '').includes('Serenoa')
      ))).toBe(false);
      expect((await catalog.publishedProduct('serenoa'))?.scientificName).toBe('Serenoa repens');

      const flax = JSON.parse(readFileSync(foodsFile, 'utf8')) as SnapshotFoodRow[];
      const row = flax.find((food) => food.namePt === 'Semente de Linhaça');
      expect(row?.nutrients.vitaminK).toBeNull();
      expect(row?.nutrients.collagen).toBeNull();
      const keto = JSON.parse(readFileSync(
        new URL('../data/keto-foods.json', import.meta.url),
        'utf8',
      )) as SnapshotFoodRow[];
      const salami = keto.find((food) => food.namePt === 'Salame');
      expect(salami?.nutrients.vitaminE).toBeNull();
      expect(salami?.nutrients.collagen).toBeNull();
      const [salamiWorking] = await database.query(
        `SELECT n.working FROM food_nutrients n
         JOIN food_source_ids s ON s.food_id = n.food_id
         WHERE s.source_id = :sourceId AND n.nutrient = 'vitaminE'`,
        { replacements: { sourceId: salami?.sourceId } },
      ) as [{ working: string }[], unknown];
      expect(Number(salamiWorking[0]?.working)).toBe(0.22);
      const [working] = await database.query(
        `SELECT n.working FROM food_nutrients n
         JOIN food_source_ids s ON s.food_id = n.food_id
         WHERE s.source_id = :sourceId AND n.nutrient = 'vitaminK'`,
        { replacements: { sourceId: row?.sourceId } },
      ) as [{ working: string }[], unknown];
      expect(Number(working[0]?.working)).toBe(4.3);
    } finally {
      await database.close();
    }
  }, 300_000);

  it('keeps a leftover dual-import food off public surfaces after two seeds', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    try {
      const items = PharmacopoeiaSeed.load(JSON.parse(readFileSync(pharmacopoeiaFile, 'utf8')));
      const first = items[0];
      if (first === undefined) {
        throw new Error('the pharmacopoeia file is empty');
      }
      const leftover: SnapshotFoodRow = {
        sourceId: first.sourceId,
        namePt: first.namePt,
        nameEn: first.nameEn,
        category: 'Suplementos',
        servingUnit: null,
        servingSizeGrams: null,
        nutrients: {},
      };
      // A non-Indian ID is not identified by either its name or an API-I prefix.
      const chinese = items.find((item) => item.slug === 'panax-ginseng')!;
      const oldChinese = {
        ...leftover, sourceId: chinese.sourceId, namePt: 'Antigo ginseng', nameEn: null,
      };
      await new PostgresFoodImportStore(database).apply([leftover, oldChinese], FoodImporter.plan);
      const [before] = await database.query(
        'SELECT food_id FROM food_source_ids WHERE source_id = :sourceId',
        { replacements: { sourceId: first.sourceId } },
      ) as [{ food_id: string }[], unknown];
      const leftoverId = before[0]?.food_id;
      expect(leftoverId).toBeTruthy();

      const cli = new SeedCli(() => database, async () => {});
      const env = { DATABASE_URL: 'postgres://unused', APP_ENV: 'production' };
      expect((await cli.run(env, compoundsFile, foodsFile)).code).toBe(0);
      expect((await cli.run(env, compoundsFile, foodsFile)).code).toBe(0);

      const store = new PostgresFoodStore(database);
      const listed = await store.listPublic();
      expect(listed.map((food) => food.id)).not.toContain(leftoverId);
      expect(listed.map((food) => food.namePt)).not.toContain('Antigo ginseng');
      const [chineseFood] = await database.query(
        'SELECT food_id FROM food_source_ids WHERE source_id = :sourceId',
        { replacements: { sourceId: chinese.sourceId } },
      ) as [{ food_id: string }[], unknown];
      const chineseId = chineseFood[0]!.food_id;
      expect(await store.publicReader().findById(chineseId)).toBeNull();
      const [saved] = await store.memberReader().findByIds([chineseId]);
      expect(saved?.leftoverPharmacopoeia).toBe(true);
      await expect(store.publicReader().findById(leftoverId ?? '')).resolves.toBeNull();
      expect((await store.memberReader().findByIds([leftoverId ?? '']))[0]?.id).toBe(leftoverId);
      const catalog = new PostgresCatalogStore(database).publicView();
      expect((await catalog.publishedProduct(first.slug))?.type).toBe('supplement');
      const [still] = await database.query(
        'SELECT food_id FROM food_source_ids WHERE source_id = :sourceId',
        { replacements: { sourceId: first.sourceId } },
      ) as [{ food_id: string }[], unknown];
      expect(still[0]?.food_id).toBe(leftoverId);
    } finally {
      await database.close();
    }
  }, 300_000);
});

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'bun:test';
import { dryRunDatabase } from './dry-run-database';
import ImportFoodsCli from './import-foods-cli';
import { migrateUp, migrationsDirectory } from './migrate';
import PostgresFoodStore from './postgres-food-store';

const rows = [{
  sourceId: 'src-1',
  namePt: 'Arroz branco',
  nameEn: 'White rice',
  category: 'Grãos',
  servingUnit: null,
  servingSizeGrams: null,
  nutrients: {
    calories: 130, protein: 2.7, carbohydrate: 28, fat: 0.3,
  },
}];

function fileOf(contents: unknown): { dir: string; file: string } {
  const dir = mkdtempSync(path.join(tmpdir(), 'import-foods-'));
  const file = path.join(dir, 'snapshot.json');
  writeFileSync(file, JSON.stringify(contents));
  return { dir, file };
}

describe('import:foods CLI (008/T-107, FR-011, FR-018)', () => {
  it('applies a snapshot as app_operator and reports the counts', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    const { dir, file } = fileOf(rows);
    try {
      const cli = new ImportFoodsCli(() => database, async () => {});
      const result = await cli.run({ DATABASE_URL: 'postgres://unused' }, file);
      expect(result.code).toBe(0);
      expect(JSON.parse(result.out)).toEqual({
        upserts: 1,
        negativeGaps: 0,
        calorieMismatches: 0,
        unknownCategories: 0,
        collapsedTwins: 0,
        nameConflicts: 0,
      });
      const store = new PostgresFoodStore(database);
      const found = await store.search('Arroz branco');
      expect(found).toHaveLength(1);
      // The empty serving became the marked 100 g default (008/AC-011.3).
      expect(found[0]?.servingUnit).toBe('g');
      expect(found[0]?.servingSizeGrams).toBe(100);
      expect(found[0]?.servingMarkedDefault).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
      await database.close();
    }
  }, 60_000);

  it('closes the connection through the default close when none is given', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    const { dir, file } = fileOf(rows);
    try {
      const cli = new ImportFoodsCli(() => database);
      expect((await cli.run({ DATABASE_URL: 'postgres://unused' }, file)).code).toBe(0);
      // The default close already ran: no second close here.
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 60_000);

  it('fails before any write when the file is missing (008/AC-018.1)', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    try {
      const cli = new ImportFoodsCli(() => database, async () => {});
      const result = await cli.run({ DATABASE_URL: 'postgres://unused' }, '/no/such/file.json');
      expect(result.code).toBe(2);
      expect(result.out).toContain('nothing written');
      const store = new PostgresFoodStore(database);
      await expect(store.search('Arroz')).resolves.toEqual([]);
    } finally {
      await database.close();
    }
  }, 60_000);

  it('fails closed without a database, a file, or a valid snapshot', async () => {
    const cli = new ImportFoodsCli(() => {
      throw new Error('must not open');
    });
    expect((await cli.run({}, 'x.json')).code).toBe(2);
    expect((await cli.run({ DATABASE_URL: 'postgres://x' }, undefined)).code).toBe(2);
    const { dir, file } = fileOf({ nope: true });
    try {
      const database = await dryRunDatabase();
      await migrateUp(database, migrationsDirectory);
      const guarded = new ImportFoodsCli(() => database, async () => {});
      expect((await guarded.run({ DATABASE_URL: 'postgres://x' }, file)).code).toBe(2);
      await database.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 60_000);
});

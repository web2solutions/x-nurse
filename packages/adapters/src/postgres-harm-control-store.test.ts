import { describe, expect, it } from 'bun:test';
import { dryRunDatabase } from './dry-run-database';
import { migrateUp, migrationsDirectory } from './migrate';
import PostgresHarmControlStore from './postgres-harm-control-store';

describe('harm control store (023/FR-007, FR-008)', () => {
  it('stores a context the operator wrote and invents none', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    try {
      const store = new PostgresHarmControlStore(database);
      expect(await store.published()).toEqual([]);
      const stored = await store.add({
        productSlug: 'testosterona',
        collateral: 'Acne',
        cycle: null,
        complaint: null,
        sex: null,
        mitigation: null,
      });
      expect(stored.productSlug).toBe('testosterona');
      expect(await store.list()).toHaveLength(1);
      expect(await store.published()).toHaveLength(1);
    } finally {
      await database.close();
    }
  });
});

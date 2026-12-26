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

  it('follows the committed file, and keeps what an operator wrote (023/FR-010)', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    try {
      const store = new PostgresHarmControlStore(database);
      const row = (collateral: string, source: string) => ({
        productSlug: 'serenoa', collateral, cycle: null, complaint: 'Próstata', sex: null, source,
      });
      const stored = async () => {
        const [rows] = await database.query(
          'SELECT id, collateral, source FROM harm_control_contexts ORDER BY collateral, source',
        );
        return rows as { id: string; collateral: string; source: string | null }[];
      };
      const { id } = await store.add({
        productSlug: 'serenoa', collateral: 'Acne', cycle: null, complaint: 'Próstata', sex: null, mitigation: 'Texto do operador',
      });
      const file = [row('Acne', 'Bula A'), row('DHT', 'Bula A'), row('Queda', 'Bula A')];
      // The one an operator already wrote is not repeated.
      expect(await store.seed(file)).toBe(2);
      const first = await stored();
      expect(await store.seed(file)).toBe(0);
      expect(await stored()).toEqual(first);
      // A corrected source replaces the old one in place, and a removed row leaves the public read.
      expect(await store.seed([row('DHT', 'Bula B')])).toBe(0);
      expect(await stored()).toEqual([
        { id, collateral: 'Acne', source: null },
        { id: first.find(({ collateral }) => collateral === 'DHT')!.id, collateral: 'DHT', source: 'Bula B' },
      ]);
      expect((await store.published()).map(({ mitigation }) => mitigation)).toEqual(['Texto do operador', null]);
      await store.seed([]);
      expect((await stored()).map(({ collateral }) => collateral)).toEqual(['Acne']);
    } finally {
      await database.close();
    }
  });
});

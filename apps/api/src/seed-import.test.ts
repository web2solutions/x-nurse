import { describe, expect, it } from 'bun:test';
import { migrateUp, migrationsDirectory } from '@x-nurse/adapters';
import { dryRunDatabase } from '@x-nurse/adapters/testing';
import SeedImport from './seed-import';
import SeedImportFailure from './seed-import-failure';

const env = { DATABASE_URL: 'postgres://unused', NAME_GUARD_PATTERNS: 'zzblockedzz' };

describe('SeedImport (XNU-154)', () => {
  it('does nothing when the seed is off', async () => {
    const seed = new SeedImport({ GUIDE_SEED: 'off' }, () => { throw new Error('opened'); });
    await expect(seed.run()).resolves.toBeUndefined();
  });

  it('fails with the code and the text of the import', async () => {
    const failure = await new SeedImport({}).run().catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(SeedImportFailure);
    expect((failure as SeedImportFailure).code).toBe(2);
    expect((failure as SeedImportFailure).message).toContain('DATABASE_URL is required');
  });

  it('brings the guides and the glossary', async () => {
    const guides = await dryRunDatabase();
    const glossary = await dryRunDatabase();
    await Promise.all([guides, glossary].map((each) => migrateUp(each, migrationsDirectory)));
    const databases = [guides, glossary];
    const counts: number[] = [];
    databases.forEach((database, index) => {
      const close = database.close.bind(database);
      Object.assign(database, {
        close: async () => {
          const [rows] = await database.query(
            'SELECT count(*)::int AS n FROM glossary_terms',
          );
          counts[index] = (rows as { n: number }[])[0]!.n;
          await close();
        },
      });
    });
    await new SeedImport(env, () => databases.shift()!).run();
    // The guides close first and hold no term; the glossary then lands in its own connection.
    expect(counts[0]).toBe(0);
    expect(counts[1]).toBeGreaterThan(0);
  });
});

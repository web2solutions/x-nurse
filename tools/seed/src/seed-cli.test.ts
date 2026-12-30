import { spawnSync } from 'node:child_process';
import {
  mkdtempSync, readFileSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DietCatalogImport, PostgresCatalogStore, migrateUp, migrationsDirectory,
} from '@x-nurse/adapters';
import { dryRunDatabase } from '@x-nurse/adapters/testing';
import { describe, expect, it } from 'bun:test';
import SeedCli, { runSeedCommand } from './seed-cli.ts';

const compound = {
  externalId: 'ext-1',
  slug: 'vitamin-e',
  name: 'Vitamin E',
  type: 'supplement',
  synonyms: [],
  productClass: 'Vitamin',
  categorySlug: 'su-vitamin',
  categoryNameEn: 'Vitamin',
  categoryNamePt: 'Vitamina',
  halfLife: null,
  primaryRoute: 'Oral',
  doseFrequency: 'once-daily',
  cycleMinWeeks: null,
  cycleMaxWeeks: null,
  pctRequired: false,
  ancillaryRequired: false,
  weeklyDecayFactor: null,
  maxEfficacyWeeks: null,
  muscleGrowthScore: null,
  fatLossScore: null,
  strengthScore: null,
  enduranceScore: null,
  recoveryScore: null,
  cognitionScore: null,
  leanMassGainPerWeekMaleLb: null,
  leanMassGainPerWeekFemaleLb: null,
  fatLossPerWeekMaleLb: null,
  fatLossPerWeekFemaleLb: null,
  sourceNotes: null,
};

const food = {
  sourceId: 'food-1',
  namePt: 'Arroz branco',
  nameEn: 'White rice',
  category: 'Grãos',
  servingUnit: 'g',
  servingSizeGrams: 100,
  nutrients: {
    calories: 130, protein: 2.7, carbohydrate: 28, fat: 0.3,
  },
};

function files(
  compounds: unknown,
  foods: unknown,
): { dir: string; compounds: string; foods: string } {
  const dir = mkdtempSync(path.join(tmpdir(), 'xn-seed-'));
  const compoundPath = path.join(dir, 'compounds.json');
  const foodPath = path.join(dir, 'foods.json');
  writeFileSync(compoundPath, JSON.stringify(compounds));
  writeFileSync(foodPath, JSON.stringify(foods));
  return { dir, compounds: compoundPath, foods: foodPath };
}

describe('seed command (006/FR-021, FR-022)', () => {
  it('refuses to open the database when a snapshot is missing or not JSON', async () => {
    const cli = new SeedCli(() => {
      throw new Error('the database was opened');
    });
    const missing = await cli.run({ DATABASE_URL: 'postgres://unused' }, '/no/compounds.json', '/no/foods.json');
    expect(missing.code).toBe(2);
    expect(missing.out).toContain('nothing written');

    const { dir, compounds, foods } = files([], []);
    writeFileSync(compounds, '{');
    try {
      const bad = await cli.run({ DATABASE_URL: 'postgres://unused' }, compounds, foods);
      expect(bad.code).toBe(2);
      expect(bad.out).toContain('not valid JSON');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }

    const listed = files({}, []);
    try {
      const bad = await cli.run(
        { DATABASE_URL: 'postgres://unused' },
        listed.compounds,
        listed.foods,
      );
      expect(bad.code).toBe(2);
      expect(bad.out).toContain('not a list');
    } finally {
      rmSync(listed.dir, { recursive: true, force: true });
    }
    expect(await cli.run({}, '/x', '/y')).toMatchObject({ code: 2 });

    const extras = files([], []);
    try {
      const unread = await cli.run(
        { DATABASE_URL: 'postgres://unused' },
        extras.compounds,
        extras.foods,
        '/no/sarms.json',
        extras.foods,
      );
      expect(unread.code).toBe(2);
      expect(unread.out).toContain('nothing written');
      writeFileSync(extras.compounds, JSON.stringify([]));
      writeFileSync(path.join(extras.dir, 'not-a-list.json'), '{}');
      const shape = await cli.run(
        { DATABASE_URL: 'postgres://unused' },
        extras.compounds,
        extras.foods,
        path.join(extras.dir, 'not-a-list.json'),
      );
      expect(shape.code).toBe(2);
      expect(shape.out).toContain('not a list');
    } finally {
      rmSync(extras.dir, { recursive: true, force: true });
    }
  });

  it('loads the compound snapshot and the food snapshot, then changes nothing the second time', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    const blend = {
      ...compound,
      externalId: 'ext-cutting-mix',
      slug: 'cutting-mix',
      name: 'Cutting Mix',
      type: 'blend',
      categorySlug: 'blends',
      components: [
        { sourceId: 'ext-1', amount: '100 mg' },
        { sourceId: 'ext-absent', amount: '50 mg' },
      ],
    };
    const { dir, compounds, foods } = files([compound, blend], [food]);
    try {
      const cli = new SeedCli(() => database, async () => {});
      const first = await cli.run({ DATABASE_URL: 'postgres://unused' }, compounds, foods);
      expect(first.code).toBe(0);
      expect(JSON.parse(first.out)).toMatchObject({
        compounds: { created: 2, rejected: 0, missingComponents: 1 },
        foods: { upserts: 1 },
        demo: { skipped: 'partial', accounts: 0 },
      });
      const catalog = new PostgresCatalogStore(database);
      const shown = await catalog.publicView().publishedProduct('vitamin-e');
      expect(shown?.type).toBe('supplement');
      expect(shown?.texts.summary?.pt).not.toContain('Não é prescrição');
      expect(shown?.texts.summary?.pt?.length).toBeGreaterThan(0);
      expect(await catalog.publicView().publishedProduct('bpc-157')).toBeNull();
      // The blend names a component the snapshot does not hold: it stays a draft (0019 item 12).
      expect(await catalog.publicView().publishedProduct('cutting-mix')).toBeNull();
      const [blendIds] = await database.query(
        "SELECT id FROM products WHERE slug = 'cutting-mix'",
      ) as [{ id: string }[], unknown];
      expect(await catalog.unresolvedBlendComponents(blendIds[0]!.id)).toEqual(['ext-absent']);
      const [foodsInDb] = await database.query('SELECT count(*)::int AS n FROM foods');
      expect(foodsInDb).toEqual([{ n: 1 }]);

      const second = await cli.run({ DATABASE_URL: 'postgres://unused' }, compounds, foods);
      expect(JSON.parse(second.out).compounds.unchanged).toBe(2);
      expect(JSON.parse(second.out).compounds.created).toBe(0);
      expect(JSON.parse(second.out).compounds.updated).toBe(0);
      expect(JSON.parse(second.out).compounds.missingComponents).toBe(1);
      expect(JSON.parse(second.out).foods.upserts).toBe(1);
      const [foodsAfterSecond] = await database.query('SELECT count(*)::int AS n FROM foods');
      expect(foodsAfterSecond).toEqual([{ n: 1 }]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
      await database.close();
    }
  });

  it('publishes the reference peptides only with the committed compound snapshot', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    const { dir, foods } = files([], [food]);
    try {
      const cli = new SeedCli(() => database, async () => {});
      const key = `k1:${Buffer.alloc(32, 4).toString('base64')}`;
      const result = await cli.run(
        { DATABASE_URL: 'postgres://unused', HEALTH_FIELD_KEYS: key },
        new URL('../data/compounds.json', import.meta.url),
        foods,
      );
      expect(result.code, result.out).toBe(0);
      expect(JSON.parse(result.out).demo).toMatchObject({ skipped: 'partial', accounts: 0 });
      const [accounts] = await database.query(
        "SELECT count(*)::int AS n FROM accounts WHERE email LIKE '%@x-nurse.test'",
      );
      expect((accounts as { n: number }[])[0]?.n).toBe(0);
      const catalog = new PostgresCatalogStore(database).publicView();
      const peptide = await catalog.publishedProduct('bpc-157');
      expect(peptide?.texts.summary?.pt).not.toContain('Não é prescrição');
      expect(peptide?.texts.summary?.pt).toContain('BPC-157');
      expect(await catalog.publishedProduct('tb-500')).not.toBeNull();
      expect(await catalog.publishedProduct('ipamorelin')).not.toBeNull();
    } finally {
      rmSync(dir, { recursive: true, force: true });
      await database.close();
    }
  });

  it('stocks the twelve demo accounts from the committed snapshots', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    try {
      const cli = new SeedCli(() => database, async () => {});
      const key = `k1:${Buffer.alloc(32, 4).toString('base64')}`;
      const env = { DATABASE_URL: 'postgres://unused', HEALTH_FIELD_KEYS: key };
      const seed = () => cli.run(
        env,
        new URL('../data/compounds.json', import.meta.url),
        new URL('../data/foods.json', import.meta.url),
      );
      const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
      const firstBegan = today();
      const first = await seed();
      expect(first.code, first.out).toBe(0);
      const report = JSON.parse(first.out) as {
        compounds: { rejected: number; created: number };
        foods: { upserts: number };
        demo: {
          skipped: null;
          accounts: number;
          items: number;
          routines: number;
          meals: number;
        };
      };
      expect(report.compounds.rejected).toBe(0);
      expect(report.foods.upserts).toBeGreaterThan(200);
      expect(JSON.parse(first.out).diets).toMatchObject({ diets: 10, recipes: 95, skipped: 0 });
      expect(report.demo).toMatchObject({
        skipped: null,
        accounts: 12,
        items: 108,
        routines: 12,
        meals: 4891,
      });
      const [foodsAfterFirst] = await database.query('SELECT count(*)::int AS n FROM foods');
      const [catalogAfterFirst] = await database.query(
        `SELECT
           (SELECT count(*)::int FROM diet_pages) AS diets,
           (SELECT count(*)::int FROM catalog_recipes) AS recipes`,
      );
      // The demo fills the days up to today in São Paulo, so a midnight rightly adds the meals of
      // the new day. A repetition is judged when the run before it began on the day it ends.
      const repeat = async (began: string): Promise<typeof first> => {
        const begins = today();
        const result = await seed();
        return today() === began ? result : repeat(begins);
      };
      const second = await repeat(firstBegan);
      expect(second.code, second.out).toBe(0);
      expect(JSON.parse(second.out).demo).toMatchObject({
        accounts: 0, items: 0, routines: 0, meals: 0,
      });
      expect(JSON.parse(second.out).compounds).toMatchObject({ created: 0, updated: 0 });
      expect(JSON.parse(second.out).compounds.unchanged).toBeGreaterThan(0);
      expect(JSON.parse(second.out).sarms).toMatchObject({ created: 0, updated: 0 });
      expect(JSON.parse(second.out).sarms.unchanged).toBeGreaterThan(0);
      expect(JSON.parse(second.out).stacks).toMatchObject({ created: 0, updated: 0 });
      expect(JSON.parse(second.out).stacks.unchanged).toBeGreaterThan(0);
      expect(JSON.parse(second.out).diets).toMatchObject({ diets: 10, recipes: 95, skipped: 0 });
      const [foodsAfterSecond] = await database.query('SELECT count(*)::int AS n FROM foods');
      expect(foodsAfterSecond).toEqual(foodsAfterFirst);
      const [catalogAfterSecond] = await database.query(
        `SELECT
           (SELECT count(*)::int FROM diet_pages) AS diets,
           (SELECT count(*)::int FROM catalog_recipes) AS recipes`,
      );
      expect(catalogAfterSecond).toEqual(catalogAfterFirst);
    } finally {
      await database.close();
    }
  }, 1_200_000);

  it('writes diet recipes in production and creates no demo account', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    try {
      const cli = new SeedCli(() => database, async () => {});
      const key = `k1:${Buffer.alloc(32, 4).toString('base64')}`;
      const result = await cli.run(
        { DATABASE_URL: 'postgres://unused', HEALTH_FIELD_KEYS: key, APP_ENV: 'production' },
        new URL('../data/compounds.json', import.meta.url),
        new URL('../data/foods.json', import.meta.url),
      );
      expect(result.code, result.out).toBe(0);
      const report = JSON.parse(result.out) as {
        diets: {
          recipes: number; skipped: number; menus: number;
          refused: unknown[]; refusedMenus: unknown[]; retired: number;
        };
        demo: { skipped: string | null; accounts: number };
      };
      expect(report.diets).toMatchObject({ recipes: 95, skipped: 0 });
      expect(report.demo).toMatchObject({ skipped: 'production', accounts: 0 });
      const [accounts] = await database.query(
        "SELECT count(*)::int AS n FROM accounts WHERE email LIKE '%@x-nurse.test'",
      );
      expect((accounts as { n: number }[])[0]?.n).toBe(0);

      // 029/T-024: every recipe passes the rules on the values the members see.
      // 029/AC-042.1: and so does every menu.
      expect(report.diets).toMatchObject({
        refused: [], retired: 0, menus: 120, refusedMenus: [],
      });
      const file = (name: string): string => (
        new URL(`../data/${name}.json`, import.meta.url).pathname
      );
      const listed = async (): Promise<unknown> => {
        const [rows] = await database.query(
          'SELECT count(*)::int AS n FROM catalog_recipes WHERE retired = false',
        );
        return rows[0];
      };
      expect(await listed()).toEqual({ n: 95 });

      const dir = mkdtempSync(path.join(tmpdir(), 'diet-draft-'));
      try {
        const catalog = JSON.parse(readFileSync(file('diet-recipes'), 'utf8')) as {
          recipes: object[];
        };
        const draft = path.join(dir, 'recipes.json');
        writeFileSync(draft, JSON.stringify({
          format: 2,
          recipes: catalog.recipes.map((recipe) => ({
            ...recipe, reviewedBy: null, reviewedOn: null,
          })),
        }));
        await expect(new DietCatalogImport(database).apply({
          diets: file('diets'), recipes: draft, menus: file('diet-menus'),
        })).rejects.toThrow('review (no person reviewed it)');
        expect(await listed()).toEqual({ n: 95 });
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    } finally {
      await database.close();
    }
  }, 300_000);

  it('closes the migration connection when a write fails', async () => {
    const { dir, compounds, foods } = files([compound], [food]);
    const closed: string[] = [];
    const database = { close: async () => { closed.push('db'); } };
    const owner = { close: async () => { closed.push('owner'); } };
    const opened = [database, owner];
    let next = 0;
    try {
      const cli = new SeedCli(() => {
        const current = opened[next];
        next += 1;
        return current as never;
      });
      const result = await cli.run(
        { DATABASE_URL: 'postgres://one', MIGRATION_DATABASE_URL: 'postgres://two' },
        compounds,
        foods,
      );
      expect(result.code).toBe(2);
      expect(closed).toEqual(['owner', 'db']);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('imports an explicit SARM file and keeps a stack dose range on the second run', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    const { dir, compounds, foods } = files([compound], [food]);
    const extras = path.join(dir, 'sarms.json');
    const stacks = path.join(dir, 'stacks.json');
    writeFileSync(extras, JSON.stringify([{
      ...compound,
      slug: 'ostarine',
      name: 'Ostarine',
      type: 'SARM',
      categorySlug: 'sarms',
      externalId: 'ext-ostarine',
    }]));
    writeFileSync(stacks, JSON.stringify([{
      slug: 'recomp',
      name: 'Recomp',
      categories: ['muscle-gain'],
      summary: 'Short summary.',
      phases: [{
        label: 'Semanas 1–8', weekFrom: 1, weekTo: 8, span: 'week',
      }],
      members: [{
        slug: 'ostarine',
        name: 'Ostarine',
        span: 'week',
        weekFrom: 1,
        weekTo: 8,
        doseMin: 20,
        doseMax: 25,
        unit: 'mg',
        frequency: 'Once daily (AM)',
      }],
    }]));
    try {
      const cli = new SeedCli(() => database, async () => {});
      const env = { DATABASE_URL: 'postgres://unused' };
      const first = await cli.run(env, compounds, foods, extras, stacks);
      expect(first.code, first.out).toBe(0);
      expect(JSON.parse(first.out)).toMatchObject({
        sarms: { created: 1, rejected: 0 },
        stacks: { created: 1, rejected: 0 },
      });
      const shown = await new PostgresCatalogStore(database).publicView().publishedProduct('ostarine');
      expect(shown?.type).toBe('SARM');
      const second = await cli.run(env, compounds, foods, extras, stacks);
      expect(JSON.parse(second.out)).toMatchObject({
        sarms: { created: 0, unchanged: 1 },
        stacks: { created: 0, unchanged: 1 },
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
      await database.close();
    }
  });

  it('reports a missing database before it writes', async () => {
    const written: string[] = [];
    const stderr = process.stderr.write.bind(process.stderr);
    process.stderr.write = ((text: string | Uint8Array) => {
      written.push(String(text));
      return true;
    }) as typeof process.stderr.write;
    try {
      const code = await runSeedCommand(
        ['node', 'seed-cli.ts', 'compounds.json', '/tmp/foods.json'],
        { DATABASE_URL: '' },
      );
      expect(code).toBe(2);
      expect(written.join('')).toContain('DATABASE_URL');
    } finally {
      process.stderr.write = stderr;
    }
  });

  it('exits before opening a database when DATABASE_URL is absent', () => {
    const root = fileURLToPath(new URL('../../..', import.meta.url));
    const result = spawnSync(process.execPath, [
      '--no-env-file',
      'tools/seed/src/seed-cli.ts',
    ], {
      cwd: root,
      env: { ...process.env, DATABASE_URL: '' },
      encoding: 'utf8',
    });
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('DATABASE_URL');
  });
});

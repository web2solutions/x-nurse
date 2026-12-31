import {
  mkdirSync, mkdtempSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  afterAll, beforeEach, describe, expect, it,
} from 'bun:test';
import type { Sequelize } from 'sequelize';
import { dryRunDatabase } from './dry-run-database';
import { migrateUp, migrationsDirectory } from './migrate';
import ReleaseSeedsCli from './release-seeds-cli';

const env = { MIGRATION_DATABASE_URL: 'postgres://unused' };
const root = mkdtempSync(path.join(tmpdir(), 'release-seeds-'));
const write = (file: string, content: string) => {
  mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
  writeFileSync(path.join(root, file), content);
};
// The files of this test, and never the committed seeds, whose content another pipeline validates.
const reset = () => {
  rmSync(root, { recursive: true, force: true });
  write('seed/stacks.json', '[]');
  write('tools/seed/data/foods.json', '[]');
  write('tools/seed/src/seed-cli.ts', 'new PostgresStackStore(database); new PeptideCards()');
  write('packages/adapters/src/import-guides-cli.ts', 'new GuideImporter(store)');
  write('packages/adapters/src/import-glossary-cli.ts', 'new GlossaryImporter(store)');
  write('packages/adapters/src/postgres-stack-store.ts', 'export default class PostgresStackStore {}');
  write('packages/adapters/src/postgres-order-store.ts', 'export default class PostgresOrderStore {}');
  write('packages/application/src/guide-importer.ts', 'export class GuideImporter { rule = new GuideRule(); }');
  // The name of this file is not the name of its class.
  write('packages/application/src/glossary-import.ts', 'export class GlossaryImporter { read = parseTerms(); }');
  write('packages/domain/src/terms.ts', 'export function parseTerms() {}');
  write('packages/domain/src/guide-rule.ts', 'export default class GuideRule {}');
  write('tools/seed/src/peptide-cards.ts', 'export default class PeptideCards { profile = new CatalogProfile(); }');
  write('packages/domain/src/catalog-profile.ts', 'export default class CatalogProfile {}');
};

afterAll(() => rmSync(root, { recursive: true, force: true }));

describe('019/FR-013 — what makes a release load the seeds', () => {
  const value = () => new ReleaseSeedsCli(root, () => { throw new Error('unused'); }, async () => 0)
    .fingerprint();
  beforeEach(reset);

  it.each([
    ['the data', 'seed/stacks.json'],
    ['the data of the tool', 'tools/seed/data/foods.json'],
    ['a new file', 'seed/new.json'],
    ['the importer that the tool names', 'packages/adapters/src/postgres-stack-store.ts'],
    ['the importer of the guides', 'packages/adapters/src/import-guides-cli.ts'],
    ['an importer of the application', 'packages/application/src/guide-importer.ts'],
    ['an importer in a file of another name', 'packages/application/src/glossary-import.ts'],
    ['a rule that an importer uses', 'packages/domain/src/guide-rule.ts'],
    ['a function that an importer calls', 'packages/domain/src/terms.ts'],
    ['a class that only the tool uses', 'packages/domain/src/catalog-profile.ts'],
  ])('is a change of %s', (_, file) => {
    const before = value();
    write(file, 'changed');
    expect(value()).not.toBe(before);
  });

  it.each([
    ['a test, which a package does not have', 'tools/seed/src/seed-cli.test.ts'],
    ['a dependency', 'tools/seed/node_modules/zod/index.js'],
    ['another store', 'packages/adapters/src/postgres-order-store.ts'],
  ])('is not %s', (_, file) => {
    const before = value();
    write(file, 'changed');
    expect(value()).toBe(before);
  });
});

describe('019/AC-013 — the seeds of a release on Postgres', () => {
  it('loads them once, again when they change, and again after a load that stopped', async () => {
    reset();
    const database = await dryRunDatabase();
    let loads = 0;
    let code = 0;
    const open = () => new Proxy(database, {
      get: (target, key) => {
        if (key === 'close') return async () => {};
        const member: unknown = Reflect.get(target, key);
        return typeof member === 'function' ? member.bind(target) : member;
      },
    }) as Sequelize;
    const cli = new ReleaseSeedsCli(root, open, async () => { loads += 1; return code; });
    try {
      await migrateUp(database, migrationsDirectory);
      expect((await cli.run(env)).out).toContain('were loaded');
      expect((await cli.run(env)).out).toContain('already has');
      expect(loads).toBe(1);

      write('seed/stacks.json', '[1]');
      code = 7;
      expect(await cli.run(env)).toEqual({ code: 7, out: 'seed:release: the seeds were not loaded.\n' });
      // The former seeds come back, and what the stopped load wrote must not stay.
      write('seed/stacks.json', '[]');
      code = 0;
      expect((await cli.run(env)).out).toContain('were loaded');
      expect(loads).toBe(3);

      expect((await cli.run(env, true)).out).toContain('were loaded');
      expect(loads).toBe(4);
    } finally {
      await database.close();
    }
  });

  it('refuses to run without the address of the owner of the tables', async () => {
    const cli = new ReleaseSeedsCli(root, () => { throw new Error('unused'); }, async () => 0);
    expect((await cli.run({})).code).toBe(2);
  });
});

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { GlossaryImporter, type GlossarySeed } from '@x-nurse/application';
import type { Sequelize } from 'sequelize';
import {
  afterEach, beforeEach, describe, expect, it,
} from 'bun:test';
import { dryRunDatabase } from './dry-run-database';
import ImportGlossaryCli from './import-glossary-cli';
import { migrateUp, migrationsDirectory } from './migrate';
import PostgresGlossaryImportStore from './postgres-glossary-import-store';

const guard = { denied: (text: string) => text.includes('Public Test Publisher') };
const seed: GlossarySeed = {
  terms: [
    { slug: 'meia-vida', termPt: 'Meia-vida', definitionPt: 'Tempo para cair pela metade.' },
    { slug: 'diluente', termPt: 'Diluente', definitionPt: 'Líquido usado na reconstituição.' },
  ],
};

// XNU-154, 006/FR-019 on a real Postgres engine: the in-house glossary lands as drafts with
// origin 'import', a second run creates no duplicate, and the public read shows nothing while
// the English texts are missing (publishing refuses them, 003/FR-023).
describe('glossary import on Postgres', () => {
  let database: Sequelize;

  beforeEach(async () => {
    database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
  }, 60_000);

  afterEach(async () => {
    await database.close();
  });

  const importer = () => new GlossaryImporter({
    store: new PostgresGlossaryImportStore(database),
    guard,
    ids: { next: () => crypto.randomUUID() },
    clock: { now: () => new Date('2026-12-14T10:00:00Z') },
  });

  it('imports drafts with origin import and keeps them on a second run', async () => {
    const first = await importer().execute(seed);
    expect(first).toEqual({ status: 'ok', applied: 2, kept: 0 });

    const [rows] = await database.query(
      'SELECT slug, state, origin, term_pt, definition_pt, term_en FROM glossary_terms ORDER BY slug',
    );
    expect(rows).toEqual([
      {
        slug: 'diluente', state: 'draft', origin: 'import', term_pt: 'Diluente', definition_pt: 'Líquido usado na reconstituição.', term_en: null,
      },
      {
        slug: 'meia-vida', state: 'draft', origin: 'import', term_pt: 'Meia-vida', definition_pt: 'Tempo para cair pela metade.', term_en: null,
      },
    ]);

    const again = await importer().execute(seed);
    expect(again).toEqual({ status: 'ok', applied: 0, kept: 2 });
  });

  it('denies a blocked name before any write', async () => {
    const result = await importer().execute({
      terms: [
        seed.terms[0]!,
        { slug: 'bloqueado', termPt: 'Public Test Publisher', definitionPt: 'x' },
      ],
    });
    expect(result).toEqual({ status: 'denied', field: 'bloqueado' });
    const [rows] = await database.query('SELECT slug FROM glossary_terms');
    expect(rows).toEqual([]);
  });

  it('the public read shows no imported draft', async () => {
    await importer().execute(seed);
    const [rows] = await database.query(
      'SELECT e.slug FROM glossary_terms e WHERE e.state = \'published\'',
    );
    expect(rows).toEqual([]);
  });
});

describe('import:glossary CLI', () => {
  const guarded = { DATABASE_URL: 'postgres://x', NAME_GUARD_PATTERNS: 'nobody' };

  const seedFile = (contents: string): string => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'glossary-seed-'));
    const file = path.join(directory, 'seed.json');
    fs.writeFileSync(file, contents);
    return file;
  };

  it('refuses a missing DATABASE_URL before any work', async () => {
    const cli = new ImportGlossaryCli(() => {
      throw new Error('must not open');
    });
    const result = await cli.run({}, 'seed/glossary-import.json');
    expect(result.code).toBe(2);
    expect(result.out).toContain('DATABASE_URL');
  });

  it('refuses to work without a deny-list (constitution IX)', async () => {
    const cli = new ImportGlossaryCli(() => {
      throw new Error('must not open');
    });
    const result = await cli.run(
      { DATABASE_URL: 'postgres://x', NAME_GUARD_FILE: '/nonexistent/name-guard' },
      'seed/glossary-import.json',
    );
    expect(result.code).toBe(2);
    expect(result.out).toContain('no blocked-name list');
  });

  it('refuses a missing seed file', async () => {
    const cli = new ImportGlossaryCli(() => {
      throw new Error('must not open');
    });
    const result = await cli.run(guarded, '/nonexistent/glossary-import.json');
    expect(result.code).toBe(2);
    expect(result.out).toContain('seed file is missing');
  });

  it('refuses broken JSON and a term without Portuguese text', async () => {
    const cli = new ImportGlossaryCli(() => {
      throw new Error('must not open');
    });
    const broken = await cli.run(guarded, seedFile('{not json'));
    expect(broken.code).toBe(2);
    const empty = await cli.run(guarded, seedFile(JSON.stringify({ terms: [{ slug: 'x', termPt: ' ', definitionPt: 'y' }] })));
    expect(empty.code).toBe(2);
    expect(empty.out).toContain('not a glossary seed');
  });

  it('imports the seed through the open/close ports, then keeps the terms', async () => {
    const database = await dryRunDatabase();
    try {
      await migrateUp(database, migrationsDirectory);
      const cli = new ImportGlossaryCli(() => database, async () => {});
      const file = seedFile(JSON.stringify({ terms: [seed.terms[0]] }));
      const first = await cli.run({ DATABASE_URL: 'postgres://pglite', NAME_GUARD_PATTERNS: 'nobody' }, file);
      expect(first.code).toBe(0);
      expect(first.out).toContain('"applied":1');
      const again = await cli.run({ DATABASE_URL: 'postgres://pglite', NAME_GUARD_PATTERNS: 'nobody' }, file);
      expect(again.out).toContain('"kept":1');
    } finally {
      await database.close();
    }
  }, 60_000);

  it('reports a blocked name and writes nothing', async () => {
    const database = await dryRunDatabase();
    try {
      await migrateUp(database, migrationsDirectory);
      const cli = new ImportGlossaryCli(() => database, async () => {});
      const file = seedFile(JSON.stringify({ terms: [seed.terms[0]] }));
      const result = await cli.run(
        { DATABASE_URL: 'postgres://pglite', NAME_GUARD_PATTERNS: 'meia-vida' },
        file,
      );
      expect(result.code).toBe(2);
      expect(result.out).toContain('blocked name');
      const [rows] = await database.query('SELECT slug FROM glossary_terms');
      expect(rows).toEqual([]);
    } finally {
      await database.close();
    }
  }, 60_000);

  it('denies a term whose slug is no slug', async () => {
    const result = await new GlossaryImporter({
      store: {
        existing: async () => [] as string[],
        insertDraft: async () => {},
      },
      guard,
      ids: { next: () => crypto.randomUUID() },
      clock: { now: () => new Date() },
    }).execute({ terms: [{ slug: 'Não É Slug', termPt: 'Termo', definitionPt: 'Texto.' }] });
    expect(result).toEqual({ status: 'denied', field: 'slug' });
  });

  it('start answers the refusal code without a database url', async () => {
    const code = await ImportGlossaryCli.start(['bun', 'import-glossary'], {});
    expect(code).toBe(2);
  });
});

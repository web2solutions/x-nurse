import {
  mkdtempSync, readFileSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  CatalogEditor,
  CatalogProfile,
  CycleBoard,
  type CatalogSnapshotDraft,
  type GuideWrite,
  type OperatorContext,
  type ProductDraft,
} from '@x-nurse/application';
import {
  CyclePhrase,
  peptideGuideNumberKeys,
  peptideGuideStringKeys,
  peptideGuideTextKeys,
} from '@x-nurse/domain';
import { describe, expect, it } from 'bun:test';
import type { Sequelize } from 'sequelize';
import { dryRunDatabase } from './dry-run-database';
import ImportGuidesCli, { peptideGuideSeedFile, peptideVialSeedFile } from './import-guides-cli';
import { migrateUp, migrationsDirectory } from './migrate';
import PostgresCatalogSnapshotStore from './postgres-catalog-snapshot-store';
import PostgresCatalogStore from './postgres-catalog-store';
import PostgresGuideStore from './postgres-guide-store';
import PostgresProductProvenanceStore from './postgres-product-provenance-store';
import UuidSource from './uuid-source';

const guideCount = 172;

const editor: OperatorContext = {
  operatorId: '00000000-0000-4000-8000-0000000000e1', roles: ['catalog editor'], origin: 'test',
};

const facts: ProductDraft['facts'] = {
  evidenceGrade: 'B',
  safetyGrade: 'A',
  regulatoryStatus: null,
  halfLife: null,
  vialSize: null,
  commonDose: null,
  primaryRoute: null,
  storageTemperature: null,
  needsRefrigeration: false,
  sealedShelfDays: null,
  reconstitutedShelfDays: null,
};

const category = {
  slug: 'delta-sleep-inducing-compound',
  nameEn: 'Delta sleep-inducing compound',
  namePt: 'Indutor do sono delta',
  color: '#1e40af',
};

function guide(slug: string, name: string, published: boolean, summary = 'Resumo curto') {
  return {
    slug,
    name,
    published,
    category,
    scalars: {
      molarMass: 848.8,
      vialSize: '5 mg',
      halfLife: '15 minutes',
      shelfLife: '24 months',
      reconstShelfLife: '30 days',
      storageTemperature: 'Refrigerate 2–8°C',
      safetyGrade: 'B',
      evidenceGrade: null,
      moleculeStructure: 'ATOM\n$$$$\nEND',
    },
    texts: { summary: { en: 'English summary', pt: summary }, description: { en: null, pt: null } },
    reconstitution: [{ vial: '5 mg', ml: '2', concentration: '2.5 mg/mL' }],
    syringe: null,
    protocolTiers: null,
    blendComponents: [],
    gaps: ['scalars.evidenceGrade', 'images'],
  };
}

function fileOf(contents: unknown): { dir: string; file: string } {
  const dir = mkdtempSync(path.join(tmpdir(), 'guide-seed-'));
  const file = path.join(dir, 'peptide-guide.json');
  writeFileSync(file, JSON.stringify({
    compounds: [], programs: [], gaps: [], guides: contents,
  }));
  return { dir, file };
}

describe('peptide guide seed (XNU-135, 006/FR-003, FR-009)', () => {
  it('loads quoted peptides, keeps an operator edit, and does not publish a draft', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    const store = new PostgresCatalogStore(database);
    const catalog = new CatalogEditor(store, { now: () => new Date('2026-12-08T12:00:00Z') }, new UuidSource());
    const { id: categoryId } = await catalog.createCategory(editor, category).then((result) => {
      if (result.status !== 'ok') throw new Error('expected a category');
      return result.value;
    });
    await catalog.create(editor, {
      slug: 'kept-peptide', name: 'Operator name', type: 'peptide', categoryId, facts, texts: {},
    });
    const long = `${'a'.repeat(20_001)}`;
    const { dir, file } = fileOf([
      guide('dsip', 'DSIP', true),
      guide('draft-peptide', 'Draft peptide', false),
      guide('kept-peptide', 'Seed name', true),
      guide('long-summary', 'Long', true, long),
      {
        ...guide('alprostadil', 'Alprostadil', true),
        category: {
          slug: '', nameEn: '', namePt: '', color: null,
        },
        gaps: ['category'],
      },
    ]);
    try {
      const cli = new ImportGuidesCli(() => database, async () => {});
      const result = await cli.run(
        { DATABASE_URL: 'postgres://unused', NAME_GUARD_PATTERNS: 'blocked-name' },
        file,
      );
      expect(result.code).toBe(0);
      const publicRows = await store.publicView().publishedProducts('peptide');
      expect(publicRows.map((row) => row.slug).sort()).toEqual(['alprostadil', 'dsip', 'long-summary']);
      const uncategorized = publicRows.find((row) => row.slug === 'alprostadil');
      expect(uncategorized?.categoryId).toBeNull();
      const alprostadil = await store.publicView().publishedProduct('alprostadil');
      expect((alprostadil?.guide as { gaps: string[] } | undefined)?.gaps).toContain('category');
      expect(publicRows.every((row) => !row.name.startsWith('E2E '))).toBe(true);
      const kept = await store.product((await store.products({ lifecycle: 'draft' }))
        .find((row) => row.slug === 'kept-peptide')?.id ?? '');
      expect(kept?.name).toBe('Operator name');
      const shown = await store.publicView().publishedProduct('dsip');
      const shownGuide = shown?.guide as { scalars: Record<string, unknown> } | undefined;
      expect(shownGuide?.scalars.molarMass).toBe(848.8);
      expect(shownGuide?.scalars.vialSize).toBe('5 mg');
      expect(shownGuide?.scalars.moleculeStructure).toBe('ATOM\n$$$$\nEND');
      expect(shown?.facts.reconstitutedShelfDays).toBe(30);
      expect(shown?.facts.sealedShelfDays).toBeNull();
      const [texts] = await database.query(
        "SELECT count(*)::int AS n FROM product_texts t JOIN products p ON p.id = t.product_id WHERE p.slug = 'long-summary' AND t.language = 'pt'",
      );
      expect(texts).toEqual([{ n: 0 }]);
      const [longId] = await database.query("SELECT id FROM products WHERE slug = 'long-summary'");
      const longProduct = (longId as { id: string }[])[0]?.id;
      if (longProduct === undefined) {
        throw new Error('long summary product missing');
      }
      expect((await new PostgresProductProvenanceStore(database).values(longProduct))
        .some((row) => row.field === 'summary.pt')).toBe(false);
      const detail = await store.publicView().publishedProduct('long-summary');
      const detailGuide = detail?.guide as
        { texts: Record<string, { en: string | null; pt: string | null }> } | undefined;
      expect(detailGuide?.texts.summary?.pt ?? null).toBeNull();
      expect(detail?.texts.summary?.pt ?? '').toBe('');
      const [storedGuide] = await database.query(
        "SELECT guide FROM products WHERE slug = 'long-summary'",
      );
      const stored = (storedGuide as {
        guide: { texts?: { summary?: { pt?: string | null } } };
      }[])[0]?.guide;
      expect(stored?.texts?.summary?.pt ?? null).toBeNull();
    } finally {
      rmSync(dir, { recursive: true, force: true });
      await database.close();
    }
  }, 60_000);

  it('keeps a confirmed peptide value when the guide seed runs again (003/AC-031.2)', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    const first = fileOf([guide('dsip', 'DSIP', true)]);
    const second = fileOf([{
      ...guide('dsip', 'DSIP renamed', true, 'Outro resumo'),
      scalars: {
        ...guide('dsip', 'DSIP renamed', true).scalars,
        halfLife: '2 hours',
      },
    }]);
    try {
      const env = { DATABASE_URL: 'postgres://unused', NAME_GUARD_PATTERNS: 'blocked-name' };
      const cli = new ImportGuidesCli(() => database, async () => {});
      expect((await cli.run(env, first.file)).code).toBe(0);
      const [products] = await database.query("SELECT id FROM products WHERE slug = 'dsip'");
      const productId = (products as { id: string }[])[0]?.id;
      if (productId === undefined) {
        throw new Error('guide peptide missing');
      }
      const provenance = new PostgresProductProvenanceStore(database);
      const name = (await provenance.values(productId)).find((row) => row.field === 'name');
      if (name === undefined) {
        throw new Error('guide provenance missing');
      }
      expect(name).toMatchObject({
        class: 'x-synth', sourceKey: 'imported-guide', value: 'DSIP', chosen: true,
      });
      await expect(provenance.confirm(productId, 'name', name.id, name.revision))
        .resolves.toBe('ok');
      const halfLife = (await provenance.values(productId)).find((row) => row.field === 'halfLife');
      const summary = (await provenance.values(productId)).find((row) => row.field === 'summary.pt');
      if (halfLife === undefined || summary === undefined) {
        throw new Error('guide half-life or summary provenance missing');
      }
      await expect(provenance.confirm(productId, 'halfLife', halfLife.id, halfLife.revision))
        .resolves.toBe('ok');
      await expect(provenance.confirm(productId, 'summary.pt', summary.id, summary.revision))
        .resolves.toBe('ok');
      await database.query(
        `INSERT INTO product_field_values
           (id, product_id, field, value, class, source_key, imported_at, chosen, confirmed,
            fact_kind)
         VALUES ('00000000-0000-4000-8000-0000000000f9', :productId, 'primaryRoute', 'SC',
           'x-synth', 'src-route', now(), false, false, 'primaryRoute')`,
        { replacements: { productId } },
      );
      await expect(provenance.confirm(
        productId,
        'primaryRoute',
        '00000000-0000-4000-8000-0000000000f9',
        1,
      )).resolves.toBe('ok');
      expect((await cli.run(env, second.file)).code).toBe(0);
      const catalog = new PostgresCatalogStore(database);
      const keptProduct = await catalog.product(productId);
      expect(keptProduct?.name).toBe('DSIP');
      expect(keptProduct?.facts.halfLife).toBe('15 minutes');
      expect(keptProduct?.facts.primaryRoute).toBe('SC');
      expect(keptProduct?.texts.summary?.pt).toBe('Resumo curto');
      const kept = (await provenance.values(productId)).find((row) => row.id === name.id);
      expect(kept).toMatchObject({ value: 'DSIP', confirmed: true, chosen: true });
      expect((await provenance.importedProducts()).some((row) => row.slug === 'dsip')).toBe(true);
    } finally {
      rmSync(first.dir, { recursive: true, force: true });
      rmSync(second.dir, { recursive: true, force: true });
      await database.close();
    }
  }, 60_000);

  it('keeps the snapshot contribution when the guide seed writes the same peptide (003/FR-031)', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    const snapshot: CatalogSnapshotDraft = {
      slug: 'dsip',
      name: 'DSIP snapshot',
      type: 'peptide',
      categorySlug: 'delta-sleep-inducing-compound',
      categoryNameEn: 'Delta sleep-inducing compound',
      categoryNamePt: 'Indutor do sono delta',
      halfLife: '20 minutes',
      primaryRoute: 'IM',
      texts: {
        summary: { pt: 'Resumo snapshot', en: 'Snapshot summary' },
        description: { pt: 'Descrição snapshot', en: 'Snapshot description' },
      },
      profile: CatalogProfile.blank(),
    };
    const file = fileOf([{
      ...guide('dsip', 'DSIP', true, 'Resumo guia'),
      scalars: {
        ...guide('dsip', 'DSIP', true).scalars,
        primaryRoute: 'SC',
      },
      texts: {
        summary: { en: 'Guide summary', pt: 'Resumo guia' },
        description: { en: 'Guide description', pt: 'Descrição guia' },
      },
    }]);
    try {
      await new PostgresCatalogSnapshotStore(database).apply(
        [snapshot],
        new Date('2026-12-11T03:00:00Z'),
      );
      const env = { DATABASE_URL: 'postgres://unused', NAME_GUARD_PATTERNS: 'blocked-name' };
      expect((await new ImportGuidesCli(() => database, async () => {}).run(env, file.file)).code)
        .toBe(0);
      const [products] = await database.query("SELECT id FROM products WHERE slug = 'dsip'");
      const productId = (products as { id: string }[])[0]?.id;
      if (productId === undefined) {
        throw new Error('guide peptide missing');
      }
      const names = (await new PostgresProductProvenanceStore(database).values(productId))
        .filter((row) => row.field === 'name');
      expect(names.find((row) => row.sourceKey === 'imported-snapshot'))
        .toMatchObject({ class: 'import', value: 'DSIP snapshot', chosen: true });
      expect(names.find((row) => row.sourceKey === 'imported-guide'))
        .toMatchObject({ class: 'x-synth', value: 'DSIP', chosen: false });
      const [working] = await database.query(
        "SELECT name, half_life, primary_route FROM products WHERE slug = 'dsip'",
      );
      expect(working).toEqual([{
        name: 'DSIP snapshot', half_life: '20 minutes', primary_route: 'IM',
      }]);
      const [heldTexts] = await database.query(
        `SELECT kind, language, body FROM product_texts
          WHERE product_id = :id AND kind IN ('summary', 'description')
          ORDER BY kind, language`,
        { replacements: { id: productId } },
      );
      expect(heldTexts).toEqual([
        { kind: 'description', language: 'en', body: 'Snapshot description' },
        { kind: 'description', language: 'pt', body: 'Descrição snapshot' },
        { kind: 'summary', language: 'en', body: 'Snapshot summary' },
        { kind: 'summary', language: 'pt', body: 'Resumo snapshot' },
      ]);
    } finally {
      rmSync(file.dir, { recursive: true, force: true });
      await database.close();
    }
  }, 60_000);

  it('merges curated insights by slug and refuses an insights file that is not an object', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    const { dir, file } = fileOf([guide('dsip', 'DSIP', true), guide('other', 'Other', true)]);
    const insightsFile = path.join(dir, 'insights.json');
    writeFileSync(insightsFile, JSON.stringify({ dsip: { bestFor: ['Sono'] } }));
    const badFile = path.join(dir, 'bad.json');
    writeFileSync(badFile, '[1]');
    try {
      const env = { DATABASE_URL: 'postgres://unused', NAME_GUARD_PATTERNS: 'blocked-name' };
      const cli = new ImportGuidesCli(() => database, async () => {});
      expect((await cli.run(env, file, badFile)).out).toContain('insights file');
      writeFileSync(badFile, '{');
      expect((await cli.run(env, file, badFile)).code).toBe(2);
      expect((await cli.run(env, file, insightsFile)).code).toBe(0);
      const store = new PostgresCatalogStore(database);
      const dsip = await store.publicView().publishedProduct('dsip');
      expect((dsip?.guide as { insights?: unknown }).insights).toEqual({ bestFor: ['Sono'] });
      const other = await store.publicView().publishedProduct('other');
      expect((other?.guide as { insights?: unknown }).insights).toBeUndefined();
      expect((await cli.run(env, file, path.join(dir, 'missing.json'))).code).toBe(0);
    } finally {
      rmSync(dir, { recursive: true, force: true });
      await database.close();
    }
  });

  it('refuses a guarded name before writing', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    const { dir, file } = fileOf([guide('dsip', 'blocked-name peptide', true)]);
    try {
      const cli = new ImportGuidesCli(() => database, async () => {});
      const result = await cli.run(
        { DATABASE_URL: 'postgres://unused', NAME_GUARD_PATTERNS: 'blocked-name' },
        file,
      );
      expect(result.code).toBe(2);
      expect(result.out).toContain('guides[0].name');
      expect(result.out).not.toContain('peptide');
      const store = new PostgresCatalogStore(database);
      expect(await store.publicView().publishedProducts()).toEqual([]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
      await database.close();
    }
  }, 60_000);

  it('names a mass-floor refusal and still writes the other record (013/AC-002.1)', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    const sequence = 'A'.repeat(67);
    const { dir, file } = fileOf([
      {
        ...guide('short-mass', 'Short mass', true),
        scalars: {
          ...guide('short-mass', 'Short mass', true).scalars,
          aminoAcidSequence: sequence,
          molarMass: 2140.43,
        },
      },
      guide('dsip', 'DSIP', true),
    ]);
    try {
      const cli = new ImportGuidesCli(() => database, async () => {});
      const result = await cli.run(
        { DATABASE_URL: 'postgres://unused', NAME_GUARD_PATTERNS: 'blocked-name' },
        file,
      );
      expect(result.code).toBe(0);
      expect(result.out).toContain('refused short-mass: mass 2140.43 is below the floor 3819');
      const store = new PostgresCatalogStore(database);
      expect(await store.publicView().publishedProduct('short-mass')).toBeNull();
      expect((await store.publicView().publishedProduct('dsip'))?.slug).toBe('dsip');
    } finally {
      rmSync(dir, { recursive: true, force: true });
      await database.close();
    }
  }, 60_000);

  it('refuses a seed that is not a guide change set', async () => {
    const cli = new ImportGuidesCli(() => {
      throw new Error('the database must not open');
    });
    const dir = mkdtempSync(path.join(tmpdir(), 'guide-seed-'));
    const broken = path.join(dir, 'broken.json');
    const shape = path.join(dir, 'shape.json');
    writeFileSync(broken, '{');
    writeFileSync(shape, '{"compounds":[]}');
    try {
      expect((await cli.run(
        { DATABASE_URL: 'postgres://unused', NAME_GUARD_PATTERNS: 'blocked-name' },
        broken,
      )).out).toContain('not a guide change set');
      expect((await cli.run(
        { DATABASE_URL: 'postgres://unused', NAME_GUARD_PATTERNS: 'blocked-name' },
        shape,
      )).out).toContain('not a guide change set');
      expect(await ImportGuidesCli.start(['node', 'import-guides-cli.ts'], {})).toBe(2);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('stops when the category insert returns no id', async () => {
    const sequelize = {
      transaction: async (work: (tx: object) => Promise<unknown>) => work({}),
      query: async () => [[]],
    };
    const store = new PostgresGuideStore(sequelize as unknown as Sequelize);
    const row: GuideWrite = {
      slug: 'dsip',
      name: 'DSIP',
      published: true,
      category,
      document: {
        scalars: {},
        texts: {},
        reconstitution: null,
        syringe: null,
        protocolTiers: null,
        blendComponents: [],
        gaps: [],
      },
      facts,
      referenceUnitPriceUsd: null,
      secondReferenceUnitPriceUsd: null,
    };
    await expect(store.apply(row, new Date('2026-12-08T12:00:00Z'), '00000000-0000-4000-8000-000000000135'))
      .rejects.toThrow('category was not stored');
  });

  it('reads a quoted guide from text and drops a guide that is not a document', async () => {
    const base = {
      type: 'peptide',
      category_id: '00000000-0000-4000-8000-000000000310',
      lifecycle: 'published',
      evidence_grade: null,
      safety_grade: null,
      regulatory_status: null,
      half_life: null,
      vial_size: null,
      common_dose: null,
      primary_route: null,
      storage_temperature: null,
      needs_refrigeration: false,
      sealed_shelf_days: null,
      reconstituted_shelf_days: null,
      updated_at: new Date('2026-12-08T12:00:00Z'),
      published_at: new Date('2026-12-08T12:00:00Z'),
    };
    const rows = [
      {
        ...base,
        id: '00000000-0000-4000-8000-000000000311',
        slug: 'quoted',
        name: 'Quoted',
        guide: { scalars: { vialSize: '5 mg' }, texts: {}, gaps: [] },
      },
      {
        ...base,
        id: '00000000-0000-4000-8000-000000000312',
        slug: 'broken',
        name: 'Broken',
        guide: '{',
      },
      {
        ...base,
        id: '00000000-0000-4000-8000-000000000313',
        slug: 'partial',
        name: 'Partial',
        guide: { scalars: {} },
      },
    ];
    const sequelize = {
      transaction: async (work: (tx: object) => Promise<unknown>) => work({}),
      query: async (sql: string) => {
        if (!sql.includes('FROM products')) {
          return [[]];
        }
        if (sql.includes('sheet.guide AS guide')) {
          return [rows];
        }
        return [rows.map((row) => ({ ...row, guide: undefined }))];
      },
    };
    const shown = await new PostgresCatalogStore(sequelize as unknown as Sequelize)
      .publicView()
      .publishedProducts('peptide');
    const quoted = (await new PostgresCatalogStore(sequelize as unknown as Sequelize)
      .publicView()
      .publishedProduct('quoted'))?.guide as { scalars: Record<string, unknown> } | undefined;
    expect(quoted?.scalars.vialSize).toBe('5 mg');
    expect(shown.find((item) => item.slug === 'broken')?.guide).toBeUndefined();
    expect(shown.find((item) => item.slug === 'partial')?.guide).toBeUndefined();
  });

  it('closes the database when the seed has no peptides', async () => {
    let closed = false;
    const sequelize = {
      close: async () => {
        closed = true;
      },
      transaction: async (work: (tx: object) => Promise<unknown>) => work({}),
      query: async () => [[]],
    };
    const { dir, file } = fileOf([]);
    try {
      const cli = new ImportGuidesCli(() => sequelize as unknown as Sequelize);
      const result = await cli.run(
        { DATABASE_URL: 'postgres://unused', NAME_GUARD_PATTERNS: 'blocked-name' },
        file,
      );
      expect(result.code).toBe(0);
      expect(closed).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('refuses to start without a database, a deny-list, or a file', async () => {
    const cli = new ImportGuidesCli(() => {
      throw new Error('the database must not open');
    });
    expect((await cli.run({}, '/missing.json')).out).toContain('DATABASE_URL');
    expect((await cli.run(
      { DATABASE_URL: 'postgres://unused', NAME_GUARD_FILE: '/no-such-guard' },
      '/missing.json',
    )).out).toContain('blocked-name list');
    expect((await cli.run(
      { DATABASE_URL: 'postgres://unused', NAME_GUARD_PATTERNS: 'blocked-name' },
      '/missing.json',
    )).out).toContain('missing');
  });

  it('holds every guide peptide, every field, and is what the public catalog serves', async () => {
    const raw = JSON.parse(readFileSync(peptideGuideSeedFile, 'utf8')) as {
      guides: {
        slug: string;
        name: string;
        published: boolean;
        attach?: string;
        category: { slug: string };
        scalars: Record<string, unknown>;
        texts: Record<string, { en: unknown; pt: unknown }>;
        gaps: string[];
      }[];
    };
    expect(raw.guides).toHaveLength(guideCount);
    const slugs = new Set(raw.guides.map((item) => item.slug));
    expect(slugs.size).toBe(guideCount);
    expect(slugs.has('dsip')).toBe(true);
    raw.guides.forEach((item) => {
      peptideGuideNumberKeys.forEach((key) => {
        expect(item.scalars, item.slug).toHaveProperty(key);
      });
      peptideGuideStringKeys.forEach((key) => {
        expect(item.scalars, item.slug).toHaveProperty(key);
      });
      peptideGuideTextKeys.forEach((key) => {
        expect(item.texts, item.slug).toHaveProperty(key);
      });
      expect(item.name.startsWith('E2E ')).toBe(false);
      expect(item.slug.startsWith('e2e-')).toBe(false);
    });
    const dsip = raw.guides.find((item) => item.slug === 'dsip');
    expect(typeof dsip?.scalars.molarMass).toBe('number');
    expect(dsip?.scalars.molarMass).toBe(848.8);
    expect(typeof dsip?.scalars.pubChemCid).toBe('number');
    expect(typeof dsip?.scalars.vialSize).toBe('string');
    const selank = raw.guides.find((item) => item.slug === 'selank');
    expect(selank?.scalars.peptideClass).toBeNull();
    expect(selank?.gaps).toContain('conflict.scalars.peptideClass');
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    try {
      const cli = new ImportGuidesCli(() => database, async () => {});
      const result = await cli.run(
        { DATABASE_URL: 'postgres://unused', NAME_GUARD_PATTERNS: 'blocked-name' },
        peptideGuideSeedFile,
        undefined,
        peptideVialSeedFile,
      );
      expect(result.code).toBe(0);
      const store = new PostgresCatalogStore(database);
      const shown = await store.publicView().publishedProducts('peptide');
      const peptides = raw.guides.filter((item) => item.attach === undefined);
      const excluded = peptides.filter((item) => item.published === false);
      expect(excluded.map((item) => item.slug).sort()).toEqual([
        'botulinum-toxin', 'lemon-bottle-lb10', 'pancragen', 'prostamax',
      ]);
      const expected = peptides.filter((item) => item.published).map((item) => item.slug).sort();
      expect(shown.map((item) => item.slug).sort()).toEqual(expected);
      expect(shown).toHaveLength(expected.length);
      expect(shown.every((item) => !item.name.startsWith('E2E '))).toBe(true);
      const alprostadil = shown.find((item) => item.slug === 'alprostadil');
      expect(alprostadil?.categoryId).not.toBeNull();
      const alprostadilPage = await store.publicView().publishedProduct('alprostadil');
      const alprostadilGuide = alprostadilPage?.guide as { gaps: string[] } | undefined;
      expect(alprostadilGuide?.gaps ?? []).not.toContain('category');
      expect(shown.every((item) => item.categoryId !== null)).toBe(true);
      const page = await store.publicView().publishedProduct('dsip');
      const pageGuide = page?.guide as { scalars: Record<string, unknown> } | undefined;
      expect(pageGuide?.scalars.molarMass).toBe(848.8);
      expect(pageGuide?.scalars.vialSize).toBe('5 mg');
      const [aliases] = await database.query(
        `SELECT slug FROM product_categories
          WHERE slug IN ('sexual-health', 'cognitive', 'immunity')`,
      );
      expect(aliases).toEqual([]);
      const [canonical] = await database.query(
        `SELECT p.slug AS product, c.slug AS category
           FROM products p JOIN product_categories c ON c.id = p.category_id
          WHERE p.slug IN ('alprostadil', 'cortagen', 'crystagen', 'p21')
          ORDER BY p.slug`,
      );
      expect(canonical).toEqual([
        { product: 'alprostadil', category: 'sexual-drive-health-support-compound' },
        { product: 'cortagen', category: 'cognitive-support-compound' },
        { product: 'crystagen', category: 'immune-support-compound' },
        { product: 'p21', category: 'cognitive-support-compound' },
      ]);
      const bpc = await store.publicView().publishedProduct('bpc-157');
      expect(bpc?.facts.commonDose).toBe('500 mcg');
      expect(bpc?.facts.vialSize).toBe('10 mg');
      const bpcGuide = bpc?.guide as {
        protocolTiers: unknown[];
        scalars: { offeredVialMg?: string; frequencyEn?: string };
      } | undefined;
      expect(bpcGuide?.protocolTiers.length).toBeGreaterThan(0);
      expect(bpcGuide?.scalars.offeredVialMg).toBe('2, 5, 10, 20');
      expect(CyclePhrase.frequency(bpcGuide?.scalars.frequencyEn)).toBe('diária');
      const [priceRows] = await database.query(
        'SELECT reference_unit_price_usd FROM products WHERE slug = \'bpc-157\'',
      );
      expect((priceRows as { reference_unit_price_usd: unknown }[])[0]?.reference_unit_price_usd)
        .toBeNull();
      const board = CycleBoard.body({
        compounds: [{
          id: bpc?.id ?? '',
          slug: 'bpc-157',
          name: 'BPC-157',
          common_dose: bpc?.facts.commonDose ?? null,
          vial_size: bpc?.facts.vialSize ?? null,
          guide: bpc?.guide ?? null,
          reference_unit_price_usd: null,
          second_reference_unit_price_usd: null,
          dose_frequency: null,
          cycle_min_weeks: null,
          cycle_max_weeks: null,
        }],
        protocols: [],
        stacks: [],
      });
      expect(board.compounds[0]?.doseText).toBe('500 mcg');
      expect(board.compounds[0]?.vialChoices).toContain('20 mg');
      expect(board.compounds[0]?.durationText).toBe('');
      expect(board.compounds[0]?.levels.length).toBeGreaterThan(0);
      const [guidesAfterFirst] = await database.query(
        `SELECT count(*)::int AS n FROM products
          WHERE type = 'peptide' AND guide IS NOT NULL`,
      );
      expect((guidesAfterFirst as { n: number }[])[0]?.n).toBeGreaterThan(0);
      const again = await cli.run(
        { DATABASE_URL: 'postgres://unused', NAME_GUARD_PATTERNS: 'blocked-name' },
        peptideGuideSeedFile,
        undefined,
        peptideVialSeedFile,
      );
      expect(again.code).toBe(0);
      const [guidesAfterSecond] = await database.query(
        `SELECT count(*)::int AS n FROM products
          WHERE type = 'peptide' AND guide IS NOT NULL`,
      );
      expect(guidesAfterSecond).toEqual(guidesAfterFirst);
    } finally {
      await database.close();
    }
  }, 120_000);
});

it('024/FR-006 rejects malformed vials and invalid units before importing any guides', async () => {
  const { file, dir } = fileOf([guide('dsip', 'DSIP', true)]);
  const env = { DATABASE_URL: 'postgres://unused', NAME_GUARD_PATTERNS: 'blocked-name' };
  const cli = new ImportGuidesCli(() => { throw new Error('database opened for invalid vials'); });
  try {
    const check = async (raw: string) => {
      const vials = path.join(dir, 'vials.json');
      writeFileSync(vials, raw);
      expect(await cli.run(env, file, undefined, vials)).toEqual({
        code: 2, out: 'import:guides: the vial file is not masses by slug.\n',
      });
    };
    await check('[');
    await check('[]');
    await check('{"dsip": "5, 10", "other": "2 ml"}');
    await check('{"dsip": 5}');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

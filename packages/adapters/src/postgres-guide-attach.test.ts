import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'bun:test';
import type { GuideWrite } from '@x-nurse/application';
import { dryRunDatabase } from './dry-run-database';
import ImportGuidesCli from './import-guides-cli';
import { migrateUp, migrationsDirectory } from './migrate';
import PostgresCatalogStore from './postgres-catalog-store';
import PostgresGuideStore from './postgres-guide-store';

const notice = 'Não é prescrição, não é oferta de dose e não substitui avaliação profissional.';

function changeSet(): { dir: string; file: string } {
  const dir = mkdtempSync(path.join(tmpdir(), 'guide-attach-'));
  const file = path.join(dir, 'guides.json');
  const record = {
    slug: 'winstrol',
    name: 'Winstrol',
    published: true,
    attach: 'steroid',
    category: {
      slug: 'st-oral', nameEn: 'Oral', namePt: 'Oral', color: null,
    },
    scalars: { halfLife: '~9HR oral; ~24HR injectable', primaryRoute: 'Oral' },
    texts: {
      summary: { pt: `${notice} Ficha.`, en: 'This is not a prescription. Card.' },
      description: { pt: `${notice} Ficha.`, en: 'This is not a prescription. Card.' },
    },
    reconstitution: null,
    syringe: null,
    protocolTiers: null,
    blendComponents: null,
    gaps: ['protocolTiers'],
  };
  writeFileSync(file, JSON.stringify({
    guides: [
      record,
      {
        ...record, slug: 'missing-sarm', name: 'Missing', attach: 'SARM',
      },
    ],
  }));
  return { dir, file };
}

describe('steroid and SARM guide attach', () => {
  it('updates the existing steroid and refuses a slug the snapshot did not create', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    const { dir, file } = changeSet();
    try {
      await database.query(
        `INSERT INTO product_categories (id, slug, name_en, name_pt)
         VALUES ('00000000-0000-4000-8000-000000000611', 'st-oral', 'Oral', 'Oral')`,
      );
      await database.query(
        `INSERT INTO products (id, slug, name, type, category_id, lifecycle, content_origin)
         VALUES
           ('00000000-0000-4000-8000-000000000612', 'winstrol', 'Winstrol', 'steroid',
            '00000000-0000-4000-8000-000000000611', 'published', 'import'),
           ('00000000-0000-4000-8000-000000000613', 'dsip', 'DSIP', 'peptide',
            '00000000-0000-4000-8000-000000000611', 'published', 'x-synth')`,
      );
      const result = await new ImportGuidesCli(() => database, async () => {}).run(
        { DATABASE_URL: 'postgres://unused', NAME_GUARD_PATTERNS: 'blocked-name' },
        file,
        undefined,
        undefined,
      );
      expect(result.code).toBe(0);
      expect(result.out).toContain('"refused":1');
      const [rows] = await database.query(
        `SELECT slug, type, half_life, guide->'scalars'->>'halfLife' AS guide_half_life
           FROM products ORDER BY slug`,
      ) as [{
        slug: string;
        type: string;
        half_life: string | null;
        guide_half_life: string | null;
      }[], unknown];
      expect(rows.map((row) => row.slug)).toEqual(['dsip', 'winstrol']);
      const steroid = rows.find((row) => row.slug === 'winstrol');
      expect(steroid?.type).toBe('steroid');
      expect(steroid?.half_life).toBe('~9HR oral; ~24HR injectable');
      expect(steroid?.guide_half_life).toBe('~9HR oral; ~24HR injectable');
      const peptide = rows.find((row) => row.slug === 'dsip');
      expect(peptide?.type).toBe('peptide');
      expect(peptide?.guide_half_life).toBeNull();
      const [texts] = await database.query(
        `SELECT body FROM product_texts t
           JOIN products p ON p.id = t.product_id
          WHERE p.slug = 'winstrol' AND t.language = 'pt' AND t.kind = 'summary'`,
      ) as [{ body: string }[], unknown];
      expect(texts[0]?.body.startsWith(notice)).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
      await database.close();
    }
  }, 120_000);

  // PGlite is one connection. The two-connection wait is e2e/guide-attach-lock.spec.ts.
  it('keeps an operator save when attach overlaps a catalog write on PGlite (006/FR-010)', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    try {
      await database.query(
        `INSERT INTO product_categories (id, slug, name_en, name_pt)
         VALUES ('00000000-0000-4000-8000-000000000621', 'st-oral', 'Oral', 'Oral')`,
      );
      await database.query(
        `INSERT INTO products (id, slug, name, type, category_id, lifecycle, content_origin, half_life)
         VALUES
           ('00000000-0000-4000-8000-000000000622', 'winstrol', 'Winstrol', 'steroid',
            '00000000-0000-4000-8000-000000000621', 'published', 'import', 'old')`,
      );
      const catalog = new PostgresCatalogStore(database);
      const product = await catalog.product('00000000-0000-4000-8000-000000000622');
      if (product === null) {
        throw new Error('steroid missing');
      }
      const record: GuideWrite = {
        slug: 'winstrol',
        name: 'Winstrol',
        published: true,
        attach: 'steroid',
        category: {
          slug: 'st-oral', nameEn: 'Oral', namePt: 'Oral', color: null,
        },
        document: {
          scalars: { halfLife: '~9HR oral; ~24HR injectable', primaryRoute: 'Oral' },
          texts: {
            summary: { pt: `${notice} Ficha.`, en: 'This is not a prescription. Card.' },
            description: { pt: `${notice} Ficha.`, en: 'This is not a prescription. Card.' },
          },
          reconstitution: null,
          syringe: null,
          protocolTiers: null,
          blendComponents: null,
          gaps: ['protocolTiers'],
        },
        facts: {
          evidenceGrade: null,
          safetyGrade: null,
          regulatoryStatus: null,
          halfLife: '~9HR oral; ~24HR injectable',
          vialSize: null,
          commonDose: null,
          primaryRoute: 'Oral',
          storageTemperature: null,
          needsRefrigeration: false,
          sealedShelfDays: null,
          reconstitutedShelfDays: null,
        },
        referenceUnitPriceUsd: null,
        secondReferenceUnitPriceUsd: null,
      };
      const store = new PostgresGuideStore(database);
      await Promise.all([
        catalog.saveProduct(product.id, {
          slug: product.slug,
          name: 'Winstrol operador',
          type: product.type,
          categoryId: product.categoryId,
          facts: { ...product.facts, halfLife: 'operator-half' },
          texts: product.texts,
        }, new Date('2026-12-13T03:00:00Z'), false),
        store.apply(record, new Date('2026-12-13T03:00:01Z'), product.id),
      ]);
      const saved = await catalog.product(product.id);
      expect(saved?.name).toBe('Winstrol operador');
      expect(saved?.facts.halfLife).toBe('operator-half');
      const kept = await store.apply(record, new Date('2026-12-13T03:00:02Z'), product.id);
      expect(kept).toBe('kept');
      expect((await catalog.product(product.id))?.facts.halfLife).toBe('operator-half');
    } finally {
      await database.close();
    }
  });
});

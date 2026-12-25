import { CatalogProfile, type CatalogSnapshotDraft } from '@x-nurse/application';
import { describe, expect, it } from 'bun:test';
import { dryRunDatabase } from './dry-run-database';
import { migrateUp, migrationsDirectory } from './migrate';
import PostgresCatalogSnapshotStore from './postgres-catalog-snapshot-store';
import PostgresCatalogStore from './postgres-catalog-store';
import PostgresProductProvenanceStore from './postgres-product-provenance-store';

const draft = (): CatalogSnapshotDraft => ({
  slug: 'provenance-vial',
  name: 'Provenance Vial',
  type: 'steroid',
  categorySlug: 'st-injectable',
  categoryNameEn: 'Injectable',
  categoryNamePt: 'Injetável',
  halfLife: '4.5D',
  primaryRoute: 'IM',
  texts: {
    summary: { pt: 'Resumo.', en: 'Summary.' },
  },
  profile: {
    ...CatalogProfile.blank(),
    externalId: 'ext-provenance',
  },
});

describe('product provenance store (003/FR-030, FR-031)', () => {
  it('lists values, confirms one, and records an import run', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    try {
      await new PostgresCatalogSnapshotStore(database).apply([draft()], new Date('2026-12-09T03:00:00Z'));
      const [products] = await database.query("SELECT id FROM products WHERE slug = 'provenance-vial'");
      const productId = (products as { id: string }[])[0]?.id;
      if (productId === undefined) {
        throw new Error('imported product missing');
      }
      const confirmedAt = new Date('2026-12-20T03:00:00Z');
      const store = new PostgresProductProvenanceStore(database, { now: () => confirmedAt });
      const values = await store.values(productId);
      expect(values.length).toBeGreaterThan(0);
      await expect(store.valuesFor([])).resolves.toEqual([]);
      await expect(store.valuesFor([productId])).resolves.toEqual(values);
      const name = values.find((row) => row.field === 'name');
      if (name === undefined) {
        throw new Error('imported name missing');
      }
      await expect(store.confirm(productId, 'name', '00000000-0000-4000-8000-000000000099', 1))
        .resolves.toBe('missing');
      const still = (await store.values(productId)).find((row) => row.id === name.id);
      expect(still).toMatchObject({ chosen: true, confirmed: false });
      const [before] = await database.query(
        'SELECT updated_at FROM products WHERE id = :id',
        { replacements: { id: productId } },
      );
      const previousUpdated = (before as { updated_at: Date }[])[0]?.updated_at;
      await expect(store.confirm(productId, 'name', name.id, name.revision)).resolves.toBe('ok');
      const confirmed = (await store.values(productId)).find((row) => row.id === name.id);
      expect(confirmed).toMatchObject({ chosen: true, confirmed: true });
      const [named] = await database.query(
        'SELECT name, updated_at FROM products WHERE id = :id',
        { replacements: { id: productId } },
      );
      expect(named).toEqual([expect.objectContaining({ name: 'Provenance Vial' })]);
      expect(new Date((named as { updated_at: Date }[])[0]!.updated_at).toISOString())
        .toBe(confirmedAt.toISOString());
      expect(new Date(previousUpdated ?? 0).getTime()).toBeLessThan(confirmedAt.getTime());
      await database.query(
        `INSERT INTO product_field_values
           (id, product_id, field, value, class, source_key, imported_at, chosen, confirmed,
            fact_kind)
         VALUES ('00000000-0000-4000-8000-0000000000f8', :productId, 'unknownFact', 'x',
           'import', 'src-x', now(), false, false, 'unknownFact')`,
        { replacements: { productId } },
      );
      await expect(store.confirm(
        productId,
        'unknownFact',
        '00000000-0000-4000-8000-0000000000f8',
        1,
      )).resolves.toBe('missing');
      const halfLife = values.find((row) => row.field === 'halfLife');
      const route = values.find((row) => row.field === 'primaryRoute');
      const summary = values.find((row) => row.field === 'summary.pt');
      if (halfLife === undefined || route === undefined || summary === undefined) {
        throw new Error('imported working fields missing');
      }
      await expect(store.confirm(productId, 'halfLife', halfLife.id, halfLife.revision))
        .resolves.toBe('ok');
      await expect(store.confirm(productId, 'primaryRoute', route.id, route.revision))
        .resolves.toBe('ok');
      await expect(store.confirm(productId, 'summary.pt', summary.id, summary.revision))
        .resolves.toBe('ok');
      await database.query(
        'UPDATE products SET guide = CAST(:guide AS jsonb) WHERE id = :productId',
        {
          replacements: {
            productId,
            guide: JSON.stringify({
              scalars: {},
              texts: { summary: { pt: null, en: null }, description: { pt: null, en: null } },
              reconstitution: null,
              syringe: null,
              protocolTiers: null,
              blendComponents: null,
              gaps: [],
            }),
          },
        },
      );
      const laterSummary = (await store.values(productId)).find((row) => row.field === 'summary.pt');
      if (laterSummary === undefined) {
        throw new Error('confirmed summary missing');
      }
      await expect(store.confirm(
        productId,
        'summary.pt',
        laterSummary.id,
        laterSummary.revision,
      )).resolves.toBe('ok');
      const [guided] = await database.query(
        'SELECT guide FROM products WHERE id = :productId',
        { replacements: { productId } },
      );
      expect((guided as { guide: { texts?: { summary?: { pt?: string | null } } } }[])[0]
        ?.guide.texts?.summary?.pt).toBe('Resumo.');

      const startedAt = new Date('2026-12-10T03:00:00Z');
      await store.recordImportRun({
        id: '00000000-0000-4000-8000-0000000000aa',
        startedAt,
        finishedAt: startedAt,
        status: 'succeeded',
        createdCount: 1,
        updatedCount: 0,
        skippedCount: 0,
        failedCount: 0,
      });
      await store.recordImportRun({
        id: '00000000-0000-4000-8000-0000000000ab',
        startedAt: new Date('2026-12-11T03:00:00Z'),
        finishedAt: null,
        status: 'running',
        createdCount: 0,
        updatedCount: 0,
        skippedCount: 0,
        failedCount: 0,
      });
      const runs = await store.importRuns();
      expect(runs.map((run) => run.status)).toEqual(['running', 'succeeded', 'succeeded']);
      expect(runs[0]?.id).toBe('00000000-0000-4000-8000-0000000000ab');
      expect(runs[0]?.finishedAt).toBeNull();
      expect(runs[1]?.id).toBe('00000000-0000-4000-8000-0000000000aa');
      expect(runs[1]?.finishedAt).toEqual(startedAt);
      expect(runs[2]?.createdCount).toBe(1);

      await new PostgresCatalogSnapshotStore(database).apply([{
        ...draft(),
        name: 'Nome B',
        sourceKey: 'src-b',
      }], new Date('2026-12-11T03:00:00Z'));
      const names = (await store.values(productId)).filter((row) => row.field === 'name');
      expect(names.find((row) => row.sourceKey === 'imported-snapshot'))
        .toMatchObject({ confirmed: true, chosen: true });
      expect(names.find((row) => row.sourceKey === 'src-b'))
        .toMatchObject({ confirmed: false, chosen: false, value: 'Nome B' });

      await new PostgresCatalogSnapshotStore(database).recordIdentityPairs([{
        leftSlug: 'provenance-vial',
        rightSlug: 'other-vial',
        reason: 'no shared chemical key',
      }], new Date('2026-12-12T03:00:00Z'));
      const pairs = await store.identityPairs('provenance-vial');
      expect(pairs).toHaveLength(1);
      await expect(store.identityPairs()).resolves.toEqual(pairs);
      expect(pairs[0]).toMatchObject({
        leftSlug: 'other-vial',
        rightSlug: 'provenance-vial',
        reason: 'no shared chemical key',
        status: 'open',
      });
      const imported = await store.importedProducts();
      expect(imported.some((row) => row.slug === 'provenance-vial')).toBe(true);
      await database.query(
        "UPDATE products SET content_origin = 'x-synth' WHERE id = :id",
        { replacements: { id: productId } },
      );
      expect((await store.importedProducts()).some((row) => row.slug === 'provenance-vial'))
        .toBe(true);
    } finally {
      await database.close();
    }
  });

  it('recomputes chosen flags after an operator save (003/FR-031)', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    try {
      await new PostgresCatalogSnapshotStore(database).apply(
        [draft()],
        new Date('2026-12-09T03:00:00Z'),
      );
      const catalog = new PostgresCatalogStore(database);
      const [products] = await database.query(
        "SELECT id FROM products WHERE slug = 'provenance-vial'",
      );
      const productId = (products as { id: string }[])[0]?.id;
      if (productId === undefined) {
        throw new Error('imported product missing');
      }
      const product = await catalog.product(productId);
      if (product === null) {
        throw new Error('imported product missing from catalog');
      }
      const store = new PostgresProductProvenanceStore(database);
      const imported = (await store.values(productId)).find((row) => row.field === 'name');
      if (imported === undefined) {
        throw new Error('imported name missing');
      }
      await expect(store.confirm(productId, 'name', imported.id, imported.revision))
        .resolves.toBe('ok');
      await expect(catalog.saveProduct(productId, {
        slug: product.slug,
        name: 'Nome operador',
        type: product.type,
        categoryId: product.categoryId,
        facts: product.facts,
        texts: product.texts,
      }, new Date('2026-12-13T03:00:00Z'), false)).resolves.toBe('saved');
      const names = (await store.values(productId)).filter((row) => row.field === 'name');
      expect(names.find((row) => row.sourceKey === 'imported-snapshot'))
        .toMatchObject({ value: 'Provenance Vial', chosen: false, confirmed: false });
    } finally {
      await database.close();
    }
  });

  it('hides a catalog citation title that is not a publication (003/FR-031)', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    try {
      await new PostgresCatalogSnapshotStore(database).apply(
        [draft()],
        new Date('2026-12-09T03:00:00Z'),
      );
      const [products] = await database.query(
        "SELECT id FROM products WHERE slug = 'provenance-vial'",
      );
      const productId = (products as { id: string }[])[0]?.id;
      if (productId === undefined) {
        throw new Error('imported product missing');
      }
      await database.query(
        `INSERT INTO product_field_values
           (id, product_id, field, value, class, source_key, imported_at, chosen, confirmed,
            fact_kind, citation_title)
         VALUES ('00000000-0000-4000-8000-0000000000f9', :productId, 'halfLife', '4.5D',
           'catalog', 'src-catalog-url', now(), false, false, 'half-life',
           'https://example.test')`,
        { replacements: { productId } },
      );
      const rows = await new PostgresProductProvenanceStore(database).values(productId);
      expect(rows.find((row) => row.sourceKey === 'src-catalog-url')).toMatchObject({
        citationTitle: null,
        citationCid: null,
      });
    } finally {
      await database.close();
    }
  });

  it('refuses a stale confirmation after the displayed revision changes (003/FR-031)', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    try {
      const snapshots = new PostgresCatalogSnapshotStore(database);
      await snapshots.apply([draft()], new Date('2026-12-09T03:00:00Z'));
      const [products] = await database.query(
        "SELECT id FROM products WHERE slug = 'provenance-vial'",
      );
      const productId = (products as { id: string }[])[0]?.id;
      if (productId === undefined) {
        throw new Error('imported product missing');
      }
      const store = new PostgresProductProvenanceStore(database);
      const halfLife = (await store.values(productId)).find((row) => row.field === 'halfLife');
      if (halfLife === undefined) {
        throw new Error('imported half-life missing');
      }
      await snapshots.apply([{
        ...draft(),
        halfLife: '9D',
        contributions: [{
          field: 'halfLife',
          value: '9D',
          class: 'pubchem',
          sourceKey: 'pubchem-cid',
          citationCid: '1',
        }],
      }], new Date('2026-12-10T03:00:00Z'));
      const later = (await store.values(productId)).find((row) => row.id === halfLife.id);
      expect(later?.revision).toBeGreaterThan(halfLife.revision);
      await expect(store.confirm(productId, 'halfLife', halfLife.id, halfLife.revision))
        .resolves.toBe('stale');
      const kept = (await store.values(productId)).find((row) => row.id === halfLife.id);
      expect(kept).toMatchObject({ confirmed: false, value: '9D' });
    } finally {
      await database.close();
    }
  });

  it('003/AC-006.2, AC-031.2 confirming a new half-life edits only the working copy', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    try {
      const snapshots = new PostgresCatalogSnapshotStore(database);
      const catalog = new PostgresCatalogStore(database);
      const provenance = new PostgresProductProvenanceStore(database);
      const seed = draft();
      await snapshots.apply([seed], new Date('2026-12-09T03:00:00Z'));
      const product = await catalog.publicView().publishedProduct(seed.slug);
      if (!product) throw new Error('expected a published seed');
      const update = { ...seed, halfLife: '8D', sourceKey: 'second-source' };
      await snapshots.apply([update], new Date('2026-12-10T03:00:00Z'));
      const value = (await provenance.values(product.id))
        .find((row) => row.field === 'halfLife' && row.value === '8D');
      if (!value) throw new Error('expected a second source');
      await expect(provenance.confirm(product.id, value.field, value.id, value.revision))
        .resolves.toBe('ok');
      await snapshots.apply([seed], new Date('2026-12-11T03:00:00Z'));
      expect((await catalog.product(product.id))?.facts.halfLife).toBe('8D');
      expect((await catalog.publicView().publishedProduct(seed.slug))?.facts.halfLife).toBe('4.5D');
    } finally {
      await database.close();
    }
  });

  it('refuses a stale confirmation after a citation changes (003/FR-031)', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    try {
      const snapshots = new PostgresCatalogSnapshotStore(database);
      await snapshots.apply([{
        ...draft(),
        contributions: [{
          field: 'halfLife',
          value: '4.5D',
          class: 'pubchem',
          sourceKey: 'pubchem-cid',
          citationCid: '1',
        }],
      }], new Date('2026-12-09T03:00:00Z'));
      const [products] = await database.query(
        "SELECT id FROM products WHERE slug = 'provenance-vial'",
      );
      const productId = (products as { id: string }[])[0]?.id;
      if (productId === undefined) {
        throw new Error('imported product missing');
      }
      const store = new PostgresProductProvenanceStore(database);
      const cited = (await store.values(productId)).find((row) => row.sourceKey === 'pubchem-cid');
      if (cited === undefined) {
        throw new Error('cited half-life missing');
      }
      await snapshots.apply([{
        ...draft(),
        contributions: [{
          field: 'halfLife',
          value: '4.5D',
          class: 'pubchem',
          sourceKey: 'pubchem-cid',
          citationCid: '2',
        }],
      }], new Date('2026-12-10T03:00:00Z'));
      const later = (await store.values(productId)).find((row) => row.id === cited.id);
      expect(later).toMatchObject({ citationCid: '2', confirmed: false });
      expect(later?.revision).toBeGreaterThan(cited.revision);
      await expect(store.confirm(productId, 'halfLife', cited.id, cited.revision))
        .resolves.toBe('stale');
      await expect(store.confirm(productId, 'halfLife', cited.id, later?.revision ?? 0))
        .resolves.toBe('ok');
      await snapshots.apply([{
        ...draft(),
        contributions: [{
          field: 'halfLife',
          value: '4.5D',
          class: 'pubchem',
          sourceKey: 'pubchem-cid',
          citationCid: '3',
        }],
      }], new Date('2026-12-11T03:00:00Z'));
      const confirmed = (await store.values(productId)).find((row) => row.id === cited.id);
      expect(confirmed).toMatchObject({
        citationCid: '2', confirmed: true, revision: later?.revision,
      });
    } finally {
      await database.close();
    }
  });

  it('refuses an overlong legacy confirmation with a domain result (003/AC-031.1)', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    try {
      await new PostgresCatalogSnapshotStore(database).apply(
        [draft()],
        new Date('2026-12-09T03:00:00Z'),
      );
      const [products] = await database.query(
        "SELECT id FROM products WHERE slug = 'provenance-vial'",
      );
      const productId = (products as { id: string }[])[0]?.id;
      if (productId === undefined) {
        throw new Error('imported product missing');
      }
      const overlong = 'a'.repeat(20_001);
      await database.query(
        `INSERT INTO product_field_values
           (id, product_id, field, value, class, source_key, imported_at, chosen, confirmed,
            fact_kind, revision)
         VALUES
           ('00000000-0000-4000-8000-0000000000c1', :productId, 'summary.pt', :value,
            'x-synth', 'imported-guide', now(), false, false, 'summary.pt', 1)`,
        { replacements: { productId, value: overlong } },
      );
      const store = new PostgresProductProvenanceStore(database);
      await expect(store.confirm(
        productId,
        'summary.pt',
        '00000000-0000-4000-8000-0000000000c1',
        1,
      )).resolves.toBe('invalid');
    } finally {
      await database.close();
    }
  });

  it('stores the trimmed confirmed value and keeps it after the next save (003/AC-031.1)', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    try {
      await new PostgresCatalogSnapshotStore(database).apply(
        [draft()],
        new Date('2026-12-09T03:00:00Z'),
      );
      const catalog = new PostgresCatalogStore(database);
      const [products] = await database.query(
        "SELECT id FROM products WHERE slug = 'provenance-vial'",
      );
      const productId = (products as { id: string }[])[0]?.id;
      if (productId === undefined) {
        throw new Error('imported product missing');
      }
      await database.query(
        `INSERT INTO product_field_values
           (id, product_id, field, value, class, source_key, imported_at, chosen, confirmed,
            fact_kind, revision)
         VALUES
           ('00000000-0000-4000-8000-0000000000c2', :productId, 'summary.pt', :value,
            'catalog', 'src-padded', now(), false, false, 'summary.pt', 1)`,
        { replacements: { productId, value: '  Resumo confirmado.  ' } },
      );
      const store = new PostgresProductProvenanceStore(database);
      await expect(store.confirm(
        productId,
        'summary.pt',
        '00000000-0000-4000-8000-0000000000c2',
        1,
      )).resolves.toBe('ok');
      const confirmed = (await store.values(productId))
        .find((row) => row.id === '00000000-0000-4000-8000-0000000000c2');
      expect(confirmed).toMatchObject({
        value: 'Resumo confirmado.', chosen: true, confirmed: true,
      });
      const product = await catalog.product(productId);
      if (product === null) {
        throw new Error('imported product missing from catalog');
      }
      expect(product.texts.summary?.pt).toBe('Resumo confirmado.');
      await expect(catalog.saveProduct(productId, {
        slug: product.slug,
        name: product.name,
        type: product.type,
        categoryId: product.categoryId,
        facts: product.facts,
        texts: product.texts,
      }, new Date('2026-12-13T04:00:00Z'), false)).resolves.toBe('saved');
      const kept = (await store.values(productId))
        .find((row) => row.id === '00000000-0000-4000-8000-0000000000c2');
      expect(kept).toMatchObject({ confirmed: true, value: 'Resumo confirmado.' });
    } finally {
      await database.close();
    }
  });

  it('keeps an identity pair after the product slug changes (003/FR-031)', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    try {
      await new PostgresCatalogSnapshotStore(database).apply(
        [draft()],
        new Date('2026-12-09T03:00:00Z'),
      );
      const catalog = new PostgresCatalogStore(database);
      const [products] = await database.query(
        "SELECT id FROM products WHERE slug = 'provenance-vial'",
      );
      const productId = (products as { id: string }[])[0]?.id;
      if (productId === undefined) {
        throw new Error('imported product missing');
      }
      const product = await catalog.product(productId);
      if (product === null) {
        throw new Error('imported product missing from catalog');
      }
      const store = new PostgresProductProvenanceStore(database);
      await new PostgresCatalogSnapshotStore(database).recordIdentityPairs([{
        leftSlug: 'provenance-vial',
        rightSlug: 'other-vial',
        reason: 'no shared chemical key',
      }, {
        leftSlug: 'provenance-vial',
        rightSlug: 'renamed-vial',
        reason: 'unresolved before the rename',
      }], new Date('2026-12-12T03:00:00Z'));
      // The pair with the new slug becomes a self-pair and must disappear.
      await expect(store.identityPairs('provenance-vial')).resolves.toHaveLength(2);
      await expect(catalog.saveProduct(productId, {
        slug: 'renamed-vial',
        name: product.name,
        type: product.type,
        categoryId: product.categoryId,
        facts: product.facts,
        texts: product.texts,
      }, new Date('2026-12-13T03:00:00Z'), false)).resolves.toBe('saved');
      const pairs = await store.identityPairs('renamed-vial');
      expect(pairs).toHaveLength(1);
      expect(pairs[0]).toMatchObject({
        leftSlug: 'other-vial',
        rightSlug: 'renamed-vial',
      });
      await expect(store.identityPairs('provenance-vial')).resolves.toEqual([]);
    } finally {
      await database.close();
    }
  });

  it('drops a colliding identity pair when a slug rename needs DELETE (003/FR-031)', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    try {
      await new PostgresCatalogSnapshotStore(database).apply(
        [draft()],
        new Date('2026-12-09T03:00:00Z'),
      );
      const catalog = new PostgresCatalogStore(database);
      const [products] = await database.query(
        "SELECT id FROM products WHERE slug = 'provenance-vial'",
      );
      const productId = (products as { id: string }[])[0]?.id;
      if (productId === undefined) {
        throw new Error('imported product missing');
      }
      const product = await catalog.product(productId);
      if (product === null) {
        throw new Error('imported product missing from catalog');
      }
      const store = new PostgresProductProvenanceStore(database);
      await new PostgresCatalogSnapshotStore(database).recordIdentityPairs([
        {
          leftSlug: 'provenance-vial',
          rightSlug: 'other-vial',
          reason: 'no shared chemical key',
        },
        {
          leftSlug: 'renamed-vial',
          rightSlug: 'other-vial',
          reason: 'no shared chemical key',
        },
      ], new Date('2026-12-12T03:00:00Z'));
      await expect(catalog.saveProduct(productId, {
        slug: 'renamed-vial',
        name: product.name,
        type: product.type,
        categoryId: product.categoryId,
        facts: product.facts,
        texts: product.texts,
      }, new Date('2026-12-13T03:00:00Z'), false)).resolves.toBe('saved');
      const pairs = await store.identityPairs('renamed-vial');
      expect(pairs).toHaveLength(1);
      expect(pairs[0]).toMatchObject({
        leftSlug: 'other-vial',
        rightSlug: 'renamed-vial',
      });
      await expect(database.query(
        `INSERT INTO catalog_identity_pairs
           (id, left_slug, right_slug, reason, status, recorded_at)
         VALUES ('00000000-0000-4000-8000-0000000000aa', 'zeta-vial', 'alpha-vial',
           'reverse', 'open', now())`,
      )).rejects.toThrow();
      await expect(database.query(
        `INSERT INTO product_field_values
           (id, product_id, field, value, class, source_key, imported_at, chosen, confirmed,
            fact_kind)
         VALUES ('00000000-0000-4000-8000-0000000000ab', :productId, 'name', 'X',
           'other', 'src-x', now(), false, false, 'name')`,
        { replacements: { productId } },
      )).rejects.toThrow();
    } finally {
      await database.close();
    }
  });
});

import { describe, expect, it } from 'bun:test';
import { CatalogProfile, type CatalogSnapshotDraft } from '@x-nurse/application';
import { dryRunDatabase } from './dry-run-database';
import { migrateUp, migrationsDirectory } from './migrate';
import PostgresCatalogSnapshotStore from './postgres-catalog-snapshot-store';
import PostgresCatalogStore from './postgres-catalog-store';
import PostgresGuideStore from './postgres-guide-store';
import PostgresProductProvenanceStore from './postgres-product-provenance-store';

const draft = (name = 'Testosterone'): CatalogSnapshotDraft => ({
  slug: 'testosterone',
  name,
  type: 'steroid',
  categorySlug: 'st-injectable',
  categoryNameEn: 'Injectable',
  categoryNamePt: 'Injetável',
  halfLife: '4.5D',
  primaryRoute: 'IM',
  texts: {
    summary: { pt: 'Resumo. Não é prescrição.', en: 'Summary. Not a prescription.' },
    description: { pt: 'Descrição.', en: 'Description.' },
  },
  profile: {
    ...CatalogProfile.blank(),
    externalId: 'ext-testosterone',
    productClass: 'Injectable AAS',
    synonyms: ['Test'],
    doseFrequency: 'twice-weekly',
    pctRequired: true,
    sourceNotes: 'do not publish this prose',
  },
});

describe('compound snapshot store (006/FR-022)', () => {
  it('publishes, stays idempotent, and hides source prose from the public read', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    try {
      const store = new PostgresCatalogSnapshotStore(database);
      const at = new Date('2026-12-09T03:00:00Z');
      const first = await store.apply([draft()], at);
      expect(first.created).toEqual(['Testosterone']);

      const catalog = new PostgresCatalogStore(database);
      const published = await catalog.publicView().publishedProduct('testosterone');
      expect(published?.type).toBe('steroid');
      expect(published?.lifecycle).toBe('published');
      expect(published?.contentOrigin).toBe('import');
      expect(published?.profile.productClass).toBe('Injectable AAS');
      expect(published?.profile.synonyms).toEqual(['Test']);
      expect(published?.profile.sourceNotes).toBeNull();

      const operator = await catalog.product(published!.id);
      expect(operator?.profile.sourceNotes).toContain('do not publish');

      const second = await store.apply([draft()], at);
      expect(second.unchanged).toEqual(['Testosterone']);
      expect(second.created).toEqual([]);

      const renamed = await store.apply([draft('Testosterona')], at);
      expect(renamed.updated).toEqual(['Testosterona']);

      await database.query(
        'UPDATE products SET last_operator_edit_at = now() WHERE slug = \'testosterone\'',
      );
      const skipped = await store.apply([draft('Outro')], at);
      expect(skipped.skipped).toEqual(['Outro']);
      const kept = await catalog.publicView().publishedProduct('testosterone');
      expect(kept?.name).toBe('Testosterona');
    } finally {
      await database.close();
    }
  });

  it('stores semicolons and apostrophes that the text contains', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    try {
      const row = draft();
      row.halfLife = '48–60HR (plasma); ~184D (adipose)';
      row.profile = {
        ...row.profile,
        synonyms: ['4\'', 'Lugol\'s solution'],
        sourceNotes: 'it\'s a note; keep the semicolon',
      };
      await new PostgresCatalogSnapshotStore(database).apply([row], new Date());
      const [stored] = await database.query(
        'SELECT half_life FROM products WHERE slug = \'testosterone\'',
      );
      expect(stored).toEqual([{ half_life: '48–60HR (plasma); ~184D (adipose)' }]);
      const catalog = new PostgresCatalogStore(database);
      const published = await catalog.publicView().publishedProduct('testosterone');
      expect(published?.profile.synonyms).toEqual(['4\'', 'Lugol\'s solution']);
      expect(published?.profile.sourceNotes).toBeNull();
      const operator = await catalog.product(published!.id);
      expect(operator?.profile.sourceNotes).toBe('it\'s a note; keep the semicolon');
    } finally {
      await database.close();
    }
  });

  it('leaves a synonym with a comma unchanged on a second run', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    try {
      const store = new PostgresCatalogSnapshotStore(database);
      const row = draft();
      const named = {
        ...row, profile: { ...row.profile, synonyms: ['1-androstene-3β-ol,17-one', 'Alpha-1'] },
      };
      await store.apply([named], new Date());
      expect((await store.apply([named], new Date())).updated).toEqual([]);
    } finally {
      await database.close();
    }
  });

  it('rebuilds a profile row that was removed', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    try {
      const store = new PostgresCatalogSnapshotStore(database);
      await store.apply([draft()], new Date());
      await database.query(
        `DELETE FROM product_import_profiles
         WHERE product_id IN (SELECT id FROM products WHERE slug = 'testosterone')`,
      );
      const again = await store.apply([draft()], new Date());
      expect(again.updated).toEqual(['Testosterone']);
    } finally {
      await database.close();
    }
  });

  it('keeps a blend a draft while a component is missing and completes it on a later import (0019 item 12)', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    try {
      const store = new PostgresCatalogSnapshotStore(database);
      const catalog = new PostgresCatalogStore(database);
      const at = new Date('2026-12-09T03:00:00Z');
      const blend = (components: { sourceId: string; amount: string }[]): CatalogSnapshotDraft => ({
        ...draft('Cutting Mix'),
        slug: 'cutting-mix',
        type: 'blend',
        profile: { ...CatalogProfile.blank(), externalId: 'ext-cutting-mix' },
        components,
      });

      // The blend names a component the snapshot does not hold: draft, open link, named report.
      const first = await store.apply([
        blend([
          { sourceId: 'ext-testosterone', amount: '10 mg' },
          { sourceId: 'ext-missing', amount: '5 mg' },
        ]),
      ], at);
      expect(first.created).toEqual(['Cutting Mix']);
      expect(first.missingComponents).toEqual([
        'Cutting Mix: ext-testosterone',
        'Cutting Mix: ext-missing',
      ]);
      const [blendRows] = await database.query(
        "SELECT id, lifecycle FROM products WHERE slug = 'cutting-mix'",
      ) as [{ id: string; lifecycle: string }[], unknown];
      expect(blendRows[0]!.lifecycle).toBe('draft');
      const blendId = blendRows[0]!.id;
      await expect(catalog.unresolvedBlendComponents(blendId)).resolves.toEqual([
        'ext-missing',
        'ext-testosterone',
      ]);

      // A run with the same file changes nothing, not even the open link.
      const repeat = await store.apply([
        blend([
          { sourceId: 'ext-testosterone', amount: '10 mg' },
          { sourceId: 'ext-missing', amount: '5 mg' },
        ]),
      ], at);
      expect(repeat.unchanged).toEqual(['Cutting Mix']);
      expect(repeat.missingComponents).toEqual([
        'Cutting Mix: ext-testosterone',
        'Cutting Mix: ext-missing',
      ]);

      // A later import brings the component: the link completes and the blend publishes.
      const second = await store.apply([
        draft(),
        blend([
          { sourceId: 'ext-testosterone', amount: '10 mg' },
          { sourceId: 'ext-missing', amount: '5 mg' },
        ]),
      ], at);
      expect(second.updated).toEqual(['Cutting Mix']);
      expect(second.missingComponents).toEqual(['Cutting Mix: ext-missing']);
      const [afterRows] = await database.query(
        "SELECT lifecycle, published_at FROM products WHERE slug = 'cutting-mix'",
      ) as [{ lifecycle: string; published_at: Date | null }[], unknown];
      expect(afterRows[0]!.lifecycle).toBe('draft');
      expect(afterRows[0]!.published_at).toBeNull();

      const third = await store.apply([
        { ...draft('Missing Part'), slug: 'missing-part', profile: { ...CatalogProfile.blank(), externalId: 'ext-missing' } },
      ], at);
      expect(third.created).toEqual(['Missing Part']);
      const fourth = await store.apply([
        blend([
          { sourceId: 'ext-testosterone', amount: '10 mg' },
          { sourceId: 'ext-missing', amount: '5 mg' },
        ]),
      ], at);
      expect(fourth.updated).toEqual(['Cutting Mix']);
      expect(fourth.missingComponents).toEqual([]);
      const [completeRows] = await database.query(
        "SELECT lifecycle, published_at FROM products WHERE slug = 'cutting-mix'",
      ) as [{ lifecycle: string; published_at: Date | null }[], unknown];
      expect(completeRows[0]!.lifecycle).toBe('published');
      expect(completeRows[0]!.published_at).not.toBeNull();
      await expect(catalog.unresolvedBlendComponents(blendId)).resolves.toEqual([]);
      const [links] = await database.query(
        `SELECT component_source_id, component_id IS NOT NULL AS linked, amount
         FROM blend_components WHERE blend_id = :id ORDER BY component_source_id`,
        { replacements: { id: blendId } },
      );
      expect(links).toEqual([
        { component_source_id: 'ext-missing', linked: true, amount: '5 mg' },
        { component_source_id: 'ext-testosterone', linked: true, amount: '10 mg' },
      ]);

      // Complete and unchanged from now on.
      const fifth = await store.apply([
        blend([
          { sourceId: 'ext-testosterone', amount: '10 mg' },
          { sourceId: 'ext-missing', amount: '5 mg' },
        ]),
      ], at);
      expect(fifth.unchanged).toEqual(['Cutting Mix']);
      expect(fifth.missingComponents).toEqual([]);
    } finally {
      await database.close();
    }
  });

  it('does not republish an archived import', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    try {
      const store = new PostgresCatalogSnapshotStore(database);
      await store.apply([draft()], new Date());
      await database.query(
        'UPDATE products SET lifecycle = \'archived\' WHERE slug = \'testosterone\'',
      );
      const again = await store.apply([draft()], new Date());
      expect(again.skipped).toEqual(['Testosterone']);
      const catalog = new PostgresCatalogStore(database);
      await expect(catalog.publicView().publishedProducts('steroid')).resolves.toEqual([]);
    } finally {
      await database.close();
    }
  });

  it('records an import run and keeps a confirmed field on the next import (003/FR-030, AC-031.2)', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    try {
      const store = new PostgresCatalogSnapshotStore(database);
      const at = new Date('2026-12-09T03:00:00Z');
      await store.apply([draft()], at);
      const [runs] = await database.query(
        'SELECT created_count, status FROM catalog_import_runs ORDER BY started_at',
      );
      expect(runs).toEqual([{ created_count: 1, status: 'succeeded' }]);
      const [audits] = await database.query(
        'SELECT action, after_values FROM audit_events WHERE action = \'catalog:import\'',
      );
      expect(audits).toEqual([{
        action: 'catalog:import',
        after_values: JSON.stringify({
          created: '1',
          updated: '0',
          unchanged: '0',
          skipped: '0',
          rejected: '0',
          missingComponents: '0',
        }),
      }]);

      const [products] = await database.query("SELECT id FROM products WHERE slug = 'testosterone'");
      const productId = (products as { id: string }[])[0]!.id;
      const [values] = await database.query(
        "SELECT id FROM product_field_values WHERE product_id = :id AND field = 'name'",
        { replacements: { id: productId } },
      );
      const valueId = (values as { id: string }[])[0]!.id;
      await database.query(
        `UPDATE product_field_values SET confirmed = true, chosen = true, value = 'Nome confirmado'
          WHERE id = :valueId`,
        { replacements: { valueId } },
      );
      await database.query(
        `UPDATE product_field_values SET confirmed = true, chosen = true
          WHERE product_id = :id AND field IN ('halfLife', 'primaryRoute', 'summary.pt')`,
        { replacements: { id: productId } },
      );
      await database.query(
        "UPDATE products SET name = 'Nome confirmado' WHERE id = :id",
        { replacements: { id: productId } },
      );

      await store.apply([{
        ...draft('Outro nome'),
        halfLife: '9D',
        primaryRoute: 'SC',
        texts: { summary: { pt: 'Outro resumo.', en: 'Other summary.' } },
      }], new Date('2026-12-10T03:00:00Z'));
      const catalog = new PostgresCatalogStore(database);
      const kept = await catalog.product(productId);
      expect(kept?.name).toBe('Nome confirmado');
      expect(kept?.facts.halfLife).toBe('4.5D');
      expect(kept?.facts.primaryRoute).toBe('IM');
      const [later] = await database.query(
        'SELECT value, confirmed FROM product_field_values WHERE id = :valueId',
        { replacements: { valueId } },
      );
      expect(later).toEqual([{ value: 'Nome confirmado', confirmed: true }]);
    } finally {
      await database.close();
    }
  });

  it('imports a snapshot row whose half-life is absent (003/AC-031.1)', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    try {
      const store = new PostgresCatalogSnapshotStore(database);
      const omitted: Record<string, unknown> = {
        ...draft('Gap Peptide'),
        slug: 'gap-peptide',
        type: 'peptide',
      };
      delete omitted.halfLife;
      delete omitted.primaryRoute;
      // JSON import can omit the keys; the store writes SQL null (003/AC-031.1).
      const report = await store.apply(
        [omitted as CatalogSnapshotDraft],
        new Date('2026-12-09T03:00:00Z'),
      );
      expect(report.created).toEqual(['Gap Peptide']);
      const [saved] = await database.query(
        "SELECT half_life, primary_route FROM products WHERE slug = 'gap-peptide'",
      );
      expect(saved).toEqual([{ half_life: null, primary_route: null }]);
      await store.apply([{
        ...draft('Gap Peptide'),
        slug: 'gap-peptide',
        type: 'peptide',
        halfLife: '15 minutes',
        primaryRoute: 'SC',
      }], new Date('2026-12-10T03:00:00Z'));
      const omittedAgain: Record<string, unknown> = {
        ...draft('Gap Peptide'),
        slug: 'gap-peptide',
        type: 'peptide',
      };
      delete omittedAgain.halfLife;
      delete omittedAgain.primaryRoute;
      await store.apply(
        [omittedAgain as CatalogSnapshotDraft],
        new Date('2026-12-11T03:00:00Z'),
      );
      const [kept] = await database.query(
        "SELECT half_life, primary_route FROM products WHERE slug = 'gap-peptide'",
      );
      expect(kept).toEqual([{ half_life: '15 minutes', primary_route: 'SC' }]);
    } finally {
      await database.close();
    }
  });

  it('writes provenance on an unchanged run and holds a conflicting working value (003/FR-031)', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    try {
      const store = new PostgresCatalogSnapshotStore(database);
      await store.apply([draft()], new Date('2026-12-09T03:00:00Z'));
      const [products] = await database.query("SELECT id, name FROM products WHERE slug = 'testosterone'");
      const product = (products as { id: string; name: string }[])[0];
      if (product === undefined) {
        throw new Error('imported product missing');
      }
      await database.query(
        'DELETE FROM product_field_values WHERE product_id = :id',
        { replacements: { id: product.id } },
      );
      const unchanged = await store.apply([draft()], new Date('2026-12-10T03:00:00Z'));
      expect(unchanged.unchanged).toEqual(['Testosterone']);
      const [restored] = await database.query(
        'SELECT field FROM product_field_values WHERE product_id = :id AND field = \'name\'',
        { replacements: { id: product.id } },
      );
      expect(restored).toEqual([{ field: 'name' }]);

      await store.apply([{ ...draft('Nome B'), sourceKey: 'src-b' }], new Date('2026-12-11T03:00:00Z'));
      const catalog = new PostgresCatalogStore(database);
      const held = await catalog.product(product.id);
      expect(held?.name).toBe('Testosterone');
      const [names] = await database.query(
        `SELECT value, source_key, chosen FROM product_field_values
          WHERE product_id = :id AND field = 'name' ORDER BY source_key`,
        { replacements: { id: product.id } },
      );
      expect(names).toEqual([
        { value: 'Testosterone', source_key: 'imported-snapshot', chosen: true },
        { value: 'Nome B', source_key: 'src-b', chosen: false },
      ]);
      const repeated = await store.apply(
        [{ ...draft('Nome B'), sourceKey: 'src-b' }],
        new Date('2026-12-11T04:00:00Z'),
      );
      expect(repeated.unchanged).toEqual(['Nome B']);
      expect((await catalog.product(product.id))?.name).toBe('Testosterone');

      await store.apply([{
        ...draft('Nome C'),
        sourceKey: 'src-c',
        halfLife: '9D',
        primaryRoute: 'SC',
        texts: { summary: { pt: 'Outro resumo.', en: 'Other summary.' } },
      }], new Date('2026-12-12T03:00:00Z'));
      const heldFields = await catalog.product(product.id);
      expect(heldFields?.name).toBe('Testosterone');
      expect(heldFields?.facts.halfLife).toBe('4.5D');
      expect(heldFields?.facts.primaryRoute).toBe('IM');
      expect(heldFields?.texts.summary?.pt).toBe('Resumo. Não é prescrição.');

      const refused = await store.apply([{
        ...draft('Host Key'),
        slug: 'host-key',
        sourceKey: 'example.com',
      }], new Date('2026-12-13T03:00:00Z'));
      expect(refused.rejected).toEqual([{
        name: 'Host Key', reason: 'the source key is not opaque',
      }]);
      const local = await store.apply([{
        ...draft('Local Host'),
        slug: 'local-host',
        sourceKey: 'localhost',
      }], new Date('2026-12-13T04:00:00Z'));
      expect(local.rejected).toEqual([{
        name: 'Local Host', reason: 'the source key is not opaque',
      }]);
      const incomplete = await store.apply([{
        ...draft('No Cid'),
        slug: 'no-cid',
        contributions: [{
          field: 'halfLife',
          value: '4.5D',
          class: 'pubchem',
          sourceKey: 'pubchem-cid',
        }],
      }], new Date('2026-12-13T05:00:00Z'));
      expect(incomplete.rejected).toEqual([{
        name: 'No Cid', reason: 'a contribution is incomplete',
      }]);
    } finally {
      await database.close();
    }
  });

  it('holds a disputed half-life and leaves a new disputed optional field unset (003/FR-031)', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    try {
      const store = new PostgresCatalogSnapshotStore(database);
      await store.apply([draft()], new Date('2026-12-09T03:00:00Z'));
      await store.apply([{
        ...draft(),
        sourceKey: 'src-b',
        halfLife: '9D',
      }], new Date('2026-12-10T03:00:00Z'));
      const catalog = new PostgresCatalogStore(database);
      const [products] = await database.query(
        "SELECT id FROM products WHERE slug = 'testosterone'",
      );
      const productId = (products as { id: string }[])[0]?.id;
      if (productId === undefined) {
        throw new Error('imported product missing');
      }
      expect((await catalog.product(productId))?.facts.halfLife).toBe('4.5D');

      const omitted: Record<string, unknown> = {
        ...draft('Fresh Dispute'),
        slug: 'fresh-dispute',
        texts: {},
        profile: {
          ...CatalogProfile.blank(),
          externalId: 'ext-fresh-dispute',
        },
      };
      delete omitted.halfLife;
      delete omitted.primaryRoute;
      await store.apply([{
        ...(omitted as CatalogSnapshotDraft),
        contributions: [{
          field: 'halfLife',
          value: '4.5D',
          class: 'pubchem',
          sourceKey: 'pubchem-cid',
          citationCid: '1',
        }, {
          field: 'halfLife',
          value: '9D',
          class: 'publication',
          sourceKey: 'pmid-1',
          citationTitle: 'Half-life study',
          citationJournal: 'Journal',
          citationYear: 2020,
          citationPublicId: 'pmid-1',
        }, {
          field: 'primaryRoute',
          value: 'IM',
          class: 'catalog',
          sourceKey: 'src-route-a',
        }, {
          field: 'primaryRoute',
          value: 'SC',
          class: 'catalog',
          sourceKey: 'src-route-b',
        }, {
          field: 'summary.pt',
          value: 'Resumo A.',
          class: 'catalog',
          sourceKey: 'src-summary-a',
        }, {
          field: 'summary.pt',
          value: 'Resumo B.',
          class: 'catalog',
          sourceKey: 'src-summary-b',
        }],
      }], new Date('2026-12-11T03:00:00Z'));
      const [fresh] = await database.query(
        "SELECT half_life, primary_route FROM products WHERE slug = 'fresh-dispute'",
      );
      expect(fresh).toEqual([{ half_life: null, primary_route: null }]);
      const [freshSummary] = await database.query(
        `SELECT body FROM product_texts
          WHERE product_id = (SELECT id FROM products WHERE slug = 'fresh-dispute')
            AND kind = 'summary' AND language = 'pt'`,
      );
      expect(freshSummary).toEqual([]);

      await store.apply([{
        ...draft('Named Dispute'),
        slug: 'named-dispute',
        halfLife: '4.5D',
        texts: {},
        profile: {
          ...CatalogProfile.blank(),
          externalId: 'ext-named-dispute',
        },
        contributions: [{
          field: 'halfLife',
          value: '9D',
          class: 'publication',
          sourceKey: 'pmid-named',
          citationTitle: 'Half-life study',
          citationJournal: 'Journal',
          citationYear: 2020,
          citationPublicId: 'pmid-named',
        }],
      }], new Date('2026-12-11T04:00:00Z'));
      const [named] = await database.query(
        "SELECT half_life FROM products WHERE slug = 'named-dispute'",
      );
      expect(named).toEqual([{ half_life: null }]);
      const repeatedNamed = await store.apply([{
        ...draft('Named Dispute'),
        slug: 'named-dispute',
        halfLife: '4.5D',
        texts: {},
        profile: {
          ...CatalogProfile.blank(),
          externalId: 'ext-named-dispute',
        },
        contributions: [{
          field: 'halfLife',
          value: '9D',
          class: 'publication',
          sourceKey: 'pmid-named',
          citationTitle: 'Half-life study',
          citationJournal: 'Journal',
          citationYear: 2020,
          citationPublicId: 'pmid-named',
        }],
      }], new Date('2026-12-11T05:00:00Z'));
      expect(repeatedNamed.unchanged).toEqual(['Named Dispute']);
      const provenance = new PostgresProductProvenanceStore(database);
      const [namedId] = await database.query(
        "SELECT id FROM products WHERE slug = 'named-dispute'",
      );
      const namedProduct = (namedId as { id: string }[])[0]?.id;
      if (namedProduct === undefined) {
        throw new Error('named dispute product missing');
      }
      const halfLives = (await provenance.values(namedProduct))
        .filter((row) => row.field === 'halfLife');
      expect(halfLives).toHaveLength(2);
      expect(halfLives.every((row) => row.chosen === false)).toBe(true);

      const repeated = await store.apply([{
        ...draft('Repeated Key'),
        slug: 'repeated-key',
        profile: {
          ...CatalogProfile.blank(),
          externalId: 'ext-repeated-key',
        },
        contributions: [{
          field: 'halfLife',
          value: '4.5D',
          class: 'catalog',
          sourceKey: 'src-dup',
        }, {
          field: 'halfLife',
          value: '9D',
          class: 'catalog',
          sourceKey: 'src-dup',
        }],
      }], new Date('2026-12-11T05:00:00Z'));
      expect(repeated.rejected).toEqual([{
        name: 'Repeated Key', reason: 'a source key is repeated',
      }]);
      const catalogTitle = await store.apply([{
        ...draft('Catalog Title'),
        slug: 'catalog-title',
        profile: {
          ...CatalogProfile.blank(),
          externalId: 'ext-catalog-title',
        },
        contributions: [{
          field: 'halfLife',
          value: '4.5D',
          class: 'catalog',
          sourceKey: 'src-catalog-title',
          citationTitle: 'https://example.test',
        }],
      }], new Date('2026-12-11T06:00:00Z'));
      expect(catalogTitle.rejected).toEqual([{
        name: 'Catalog Title', reason: 'a contribution is incomplete',
      }]);
    } finally {
      await database.close();
    }
  });

  it('keeps a description conflict on the working text and on both contributions (003/FR-031)', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    try {
      const store = new PostgresCatalogSnapshotStore(database);
      await store.apply([draft()], new Date('2026-12-09T03:00:00Z'));
      await store.apply([{
        ...draft(),
        sourceKey: 'src-b',
        texts: {
          summary: { pt: 'Resumo. Não é prescrição.', en: 'Summary. Not a prescription.' },
          description: { pt: 'Outra descrição.', en: 'Another description.' },
        },
      }], new Date('2026-12-10T03:00:00Z'));
      const [products] = await database.query(
        "SELECT id FROM products WHERE slug = 'testosterone'",
      );
      const productId = (products as { id: string }[])[0]?.id;
      if (productId === undefined) {
        throw new Error('imported product missing');
      }
      const [texts] = await database.query(
        `SELECT body FROM product_texts
          WHERE product_id = :id AND kind = 'description' AND language = 'pt'`,
        { replacements: { id: productId } },
      );
      expect(texts).toEqual([{ body: 'Descrição.' }]);
      const descriptions = (await new PostgresProductProvenanceStore(database).values(productId))
        .filter((row) => row.field === 'description.pt');
      expect(descriptions.map((row) => row.value).sort()).toEqual([
        'Descrição.', 'Outra descrição.',
      ]);
    } finally {
      await database.close();
    }
  });

  it('keeps an operator save when a later snapshot runs again (003/FR-031, 006/FR-010)', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    try {
      await new PostgresCatalogSnapshotStore(database).apply(
        [draft()],
        new Date('2026-12-09T03:00:00Z'),
      );
      const catalog = new PostgresCatalogStore(database);
      const [products] = await database.query(
        "SELECT id FROM products WHERE slug = 'testosterone'",
      );
      const productId = (products as { id: string }[])[0]?.id;
      if (productId === undefined) {
        throw new Error('imported product missing');
      }
      const product = await catalog.product(productId);
      if (product === null) {
        throw new Error('imported product missing from catalog');
      }
      await expect(catalog.saveProduct(productId, {
        slug: product.slug,
        name: 'Nome operador',
        type: product.type,
        categoryId: product.categoryId,
        facts: product.facts,
        texts: product.texts,
      }, new Date('2026-12-10T03:00:00Z'), false)).resolves.toBe('saved');
      const skipped = await new PostgresCatalogSnapshotStore(database).apply([{
        ...draft('Nome depois'),
        sourceKey: 'src-b',
      }], new Date('2026-12-11T03:00:00Z'));
      expect(skipped.skipped).toEqual(['Nome depois']);
      expect((await catalog.product(productId))?.name).toBe('Nome operador');
    } finally {
      await database.close();
    }
  });

  it('refuses the reserved guide source key and keeps both half-lives (003/FR-031)', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    try {
      const store = new PostgresCatalogSnapshotStore(database);
      const reserved = await store.apply([{
        ...draft('Reserved Guide'),
        slug: 'reserved-guide',
        sourceKey: 'imported-guide',
        profile: {
          ...CatalogProfile.blank(),
          externalId: 'ext-reserved-guide',
        },
      }], new Date('2026-12-12T03:00:00Z'));
      expect(reserved.rejected).toEqual([{
        name: 'Reserved Guide', reason: 'the source key is reserved',
      }]);
      await store.apply([{
        ...draft('Guide Order'),
        slug: 'guide-order',
        halfLife: '4.5D',
        profile: {
          ...CatalogProfile.blank(),
          externalId: 'ext-guide-order',
        },
      }], new Date('2026-12-12T04:00:00Z'));
      const [products] = await database.query(
        "SELECT id FROM products WHERE slug = 'guide-order'",
      );
      const productId = (products as { id: string }[])[0]?.id;
      if (productId === undefined) {
        throw new Error('guide order product missing');
      }
      await new PostgresGuideStore(database).apply({
        slug: 'guide-order',
        name: 'Guide Order',
        published: true,
        attach: 'steroid',
        category: {
          slug: 'st-injectable', nameEn: 'Injectable', namePt: 'Injetável', color: null,
        },
        document: {
          scalars: { halfLife: '9D', primaryRoute: 'IM' },
          texts: {
            summary: { pt: 'Resumo guia.', en: 'Guide summary.' },
            description: { pt: 'Descrição guia.', en: 'Guide description.' },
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
          halfLife: '9D',
          vialSize: null,
          commonDose: null,
          primaryRoute: 'IM',
          storageTemperature: null,
          needsRefrigeration: false,
          sealedShelfDays: null,
          reconstitutedShelfDays: null,
        },
        referenceUnitPriceUsd: null,
        secondReferenceUnitPriceUsd: null,
      }, new Date('2026-12-12T05:00:00Z'), productId);
      const halfLives = (await new PostgresProductProvenanceStore(database).values(productId))
        .filter((row) => row.field === 'halfLife');
      expect(halfLives.map((row) => row.sourceKey).sort()).toEqual(['imported-guide', 'imported-snapshot']);
      expect((await new PostgresCatalogStore(database).product(productId))?.facts.halfLife).toBe('4.5D');
      expect(halfLives.find((row) => row.sourceKey === 'imported-snapshot')?.chosen).toBe(true);
      expect(halfLives.find((row) => row.sourceKey === 'imported-guide')?.chosen).toBe(false);
      const laterReserved = await store.apply([{
        ...draft('Guide Order'),
        slug: 'guide-order',
        sourceKey: 'imported-guide',
        halfLife: '4.5D',
        profile: {
          ...CatalogProfile.blank(),
          externalId: 'ext-guide-order',
        },
      }], new Date('2026-12-12T06:00:00Z'));
      expect(laterReserved.rejected).toEqual([{
        name: 'Guide Order', reason: 'the source key is reserved',
      }]);
      expect((await new PostgresProductProvenanceStore(database).values(productId))
        .filter((row) => row.field === 'halfLife')).toHaveLength(2);
    } finally {
      await database.close();
    }
  });

  it('marks a padded summary as the working text (003/AC-031.1)', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    try {
      await new PostgresCatalogSnapshotStore(database).apply([{
        ...draft('Padded Summary'),
        slug: 'padded-summary',
        texts: {
          summary: { pt: '  Resumo com espaço.  ', en: '  Padded summary.  ' },
          description: { pt: 'Descrição.', en: 'Description.' },
        },
        profile: {
          ...CatalogProfile.blank(),
          externalId: 'ext-padded-summary',
        },
      }], new Date('2026-12-12T07:00:00Z'));
      const [products] = await database.query(
        "SELECT id FROM products WHERE slug = 'padded-summary'",
      );
      const productId = (products as { id: string }[])[0]?.id;
      if (productId === undefined) {
        throw new Error('padded product missing');
      }
      const summary = (await new PostgresProductProvenanceStore(database).values(productId))
        .find((row) => row.field === 'summary.pt');
      expect(summary).toMatchObject({ value: 'Resumo com espaço.', chosen: true });
    } finally {
      await database.close();
    }
  });

  it('marks padded scalars as the working values and keeps a padded reimport unchanged (003/AC-031.1)', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    try {
      const padded = {
        ...draft('  Padded Name  '),
        slug: 'padded-scalars',
        halfLife: '  4.5D  ',
        primaryRoute: '  IM  ',
        texts: {
          summary: { pt: '  Resumo com espaço.  ', en: '  Padded summary.  ' },
          description: { pt: 'Descrição.', en: 'Description.' },
        },
        profile: {
          ...CatalogProfile.blank(),
          externalId: 'ext-padded-scalars',
        },
      };
      const store = new PostgresCatalogSnapshotStore(database);
      await store.apply([padded], new Date('2026-12-12T08:00:00Z'));
      const [products] = await database.query(
        "SELECT id, name, half_life, primary_route FROM products WHERE slug = 'padded-scalars'",
      );
      const product = (products as {
        id: string; name: string; half_life: string | null; primary_route: string | null;
      }[])[0];
      if (product === undefined) {
        throw new Error('padded scalar product missing');
      }
      expect(product).toMatchObject({
        name: 'Padded Name', half_life: '4.5D', primary_route: 'IM',
      });
      const values = await new PostgresProductProvenanceStore(database).values(product.id);
      expect(values.find((row) => row.field === 'name'))
        .toMatchObject({ value: 'Padded Name', chosen: true });
      expect(values.find((row) => row.field === 'halfLife'))
        .toMatchObject({ value: '4.5D', chosen: true });
      expect(values.find((row) => row.field === 'primaryRoute'))
        .toMatchObject({ value: 'IM', chosen: true });
      const repeat = await store.apply([padded], new Date('2026-12-12T09:00:00Z'));
      expect(repeat.unchanged).toEqual(['  Padded Name  ']);
      expect(repeat.updated).toEqual([]);
    } finally {
      await database.close();
    }
  });

  it('marks padded guide scalars as the working values (003/AC-031.1)', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    try {
      await new PostgresGuideStore(database).apply({
        slug: 'padded-guide',
        name: '  Padded Guide  ',
        published: true,
        category: {
          slug: 'padded-guide-cat', nameEn: 'Padded', namePt: 'Espaço', color: null,
        },
        document: {
          scalars: { halfLife: '  15 minutes  ', primaryRoute: '  SC  ' },
          texts: {
            summary: { pt: 'Resumo.', en: 'Summary.' },
            description: { pt: 'Descrição.', en: 'Description.' },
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
          halfLife: '  15 minutes  ',
          vialSize: null,
          commonDose: null,
          primaryRoute: '  SC  ',
          storageTemperature: null,
          needsRefrigeration: false,
          sealedShelfDays: null,
          reconstitutedShelfDays: null,
        },
        referenceUnitPriceUsd: null,
        secondReferenceUnitPriceUsd: null,
      }, new Date('2026-12-12T10:00:00Z'), '00000000-0000-4000-8000-000000000821');
      const [products] = await database.query(
        "SELECT id, name, half_life, primary_route FROM products WHERE slug = 'padded-guide'",
      );
      const product = (products as {
        id: string; name: string; half_life: string | null; primary_route: string | null;
      }[])[0];
      if (product === undefined) {
        throw new Error('padded guide missing');
      }
      expect(product).toMatchObject({
        name: 'Padded Guide', half_life: '15 minutes', primary_route: 'SC',
      });
      const values = await new PostgresProductProvenanceStore(database).values(product.id);
      expect(values.find((row) => row.field === 'name'))
        .toMatchObject({ value: 'Padded Guide', chosen: true });
      expect(values.find((row) => row.field === 'halfLife'))
        .toMatchObject({ value: '15 minutes', chosen: true });
      expect(values.find((row) => row.field === 'primaryRoute'))
        .toMatchObject({ value: 'SC', chosen: true });
    } finally {
      await database.close();
    }
  });

  it('skips an overlong snapshot text and keeps the next apply unchanged (003/AC-031.1)', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    try {
      const overlong = ` ${'a'.repeat(20_001)} `;
      const row = {
        ...draft('Overlong Summary'),
        slug: 'overlong-summary',
        texts: {
          summary: { pt: overlong, en: 'Summary.' },
          description: { pt: 'Descrição.', en: 'Description.' },
        },
        profile: {
          ...CatalogProfile.blank(),
          externalId: 'ext-overlong-summary',
        },
        contributions: [{
          field: 'summary.pt',
          value: overlong,
          class: 'catalog',
          sourceKey: 'src-overlong',
        }],
      };
      const store = new PostgresCatalogSnapshotStore(database);
      const first = await store.apply([row], new Date('2026-12-12T11:00:00Z'));
      expect(first.created).toEqual(['Overlong Summary']);
      const [products] = await database.query(
        "SELECT id FROM products WHERE slug = 'overlong-summary'",
      );
      const productId = (products as { id: string }[])[0]?.id;
      if (productId === undefined) {
        throw new Error('overlong product missing');
      }
      const [texts] = await database.query(
        `SELECT body FROM product_texts
          WHERE product_id = :productId AND kind = 'summary' AND language = 'pt'`,
        { replacements: { productId } },
      );
      expect(texts).toEqual([]);
      const values = await new PostgresProductProvenanceStore(database).values(productId);
      expect(values.filter((entry) => entry.field === 'summary.pt')).toEqual([]);
      const repeat = await store.apply([row], new Date('2026-12-12T12:00:00Z'));
      expect(repeat.unchanged).toEqual(['Overlong Summary']);
      expect(repeat.updated).toEqual([]);
    } finally {
      await database.close();
    }
  });

  it('keeps a stored summary when a later snapshot text is overlong (003/AC-031.1)', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    try {
      const store = new PostgresCatalogSnapshotStore(database);
      const first = {
        ...draft('Kept Summary'),
        slug: 'kept-summary',
        texts: {
          summary: { pt: 'Resumo guardado.', en: 'Kept summary.' },
          description: { pt: 'Descrição.', en: 'Description.' },
        },
        profile: {
          ...CatalogProfile.blank(),
          externalId: 'ext-kept-summary',
        },
      };
      await store.apply([first], new Date('2026-12-12T13:00:00Z'));
      const later = await store.apply([{
        ...first,
        texts: {
          summary: { pt: ` ${'a'.repeat(20_001)} `, en: 'Kept summary.' },
          description: { pt: 'Descrição.', en: 'Description.' },
        },
      }], new Date('2026-12-12T14:00:00Z'));
      expect(later.unchanged).toEqual(['Kept Summary']);
      const [products] = await database.query(
        "SELECT id FROM products WHERE slug = 'kept-summary'",
      );
      const productId = (products as { id: string }[])[0]?.id;
      if (productId === undefined) {
        throw new Error('kept summary product missing');
      }
      const [texts] = await database.query(
        `SELECT body FROM product_texts
          WHERE product_id = :productId AND kind = 'summary' AND language = 'pt'`,
        { replacements: { productId } },
      );
      expect(texts).toEqual([{ body: 'Resumo guardado.' }]);
    } finally {
      await database.close();
    }
  });

  it('keeps a stored summary when a later overlong snapshot also changes another text (003/AC-031.1)', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    try {
      const store = new PostgresCatalogSnapshotStore(database);
      const first = {
        ...draft('Kept Summary Update'),
        slug: 'kept-summary-update',
        texts: {
          summary: { pt: 'Resumo guardado.', en: 'Kept summary.' },
          description: { pt: 'Descrição.', en: 'Description.' },
        },
        profile: {
          ...CatalogProfile.blank(),
          externalId: 'ext-kept-summary-update',
        },
      };
      await store.apply([first], new Date('2026-12-12T13:30:00Z'));
      const later = await store.apply([{
        ...first,
        texts: {
          summary: { pt: ` ${'a'.repeat(20_001)} `, en: 'Kept summary.' },
          description: { pt: 'Descrição.', en: 'Changed description.' },
        },
      }], new Date('2026-12-12T14:30:00Z'));
      expect(later.updated).toEqual(['Kept Summary Update']);
      const [products] = await database.query(
        "SELECT id FROM products WHERE slug = 'kept-summary-update'",
      );
      const productId = (products as { id: string }[])[0]?.id;
      if (productId === undefined) {
        throw new Error('kept summary update product missing');
      }
      const [texts] = await database.query(
        `SELECT kind, language, body FROM product_texts
          WHERE product_id = :productId AND kind IN ('summary', 'description')
          ORDER BY kind, language`,
        { replacements: { productId } },
      );
      expect(texts).toEqual([
        { kind: 'description', language: 'en', body: 'Changed description.' },
        { kind: 'description', language: 'pt', body: 'Descrição.' },
        { kind: 'summary', language: 'en', body: 'Kept summary.' },
        { kind: 'summary', language: 'pt', body: 'Resumo guardado.' },
      ]);
    } finally {
      await database.close();
    }
  });

  it('keeps a stored summary when a later guide text is overlong (003/AC-031.1)', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    try {
      const store = new PostgresCatalogSnapshotStore(database);
      await store.apply([{
        ...draft('Guide Kept Summary'),
        slug: 'guide-kept-summary',
        texts: {
          summary: { pt: 'Resumo snapshot.', en: 'Snapshot summary.' },
          description: { pt: 'Descrição.', en: 'Description.' },
        },
        profile: {
          ...CatalogProfile.blank(),
          externalId: 'ext-guide-kept-summary',
        },
      }], new Date('2026-12-12T15:00:00Z'));
      await new PostgresGuideStore(database).apply({
        slug: 'guide-kept-summary',
        name: 'Guide Kept Summary',
        published: true,
        attach: 'steroid',
        category: {
          slug: 'st-injectable', nameEn: 'Injectable', namePt: 'Injetável', color: null,
        },
        document: {
          scalars: { halfLife: '9D', primaryRoute: 'IM' },
          texts: {
            summary: { pt: ` ${'a'.repeat(20_001)} `, en: 'Guide summary.' },
            description: { pt: 'Descrição guia.', en: 'Guide description.' },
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
          halfLife: '9D',
          vialSize: null,
          commonDose: null,
          primaryRoute: 'IM',
          storageTemperature: null,
          needsRefrigeration: false,
          sealedShelfDays: null,
          reconstitutedShelfDays: null,
        },
        referenceUnitPriceUsd: null,
        secondReferenceUnitPriceUsd: null,
      }, new Date('2026-12-12T16:00:00Z'), '00000000-0000-4000-8000-000000000901');
      const [products] = await database.query(
        "SELECT id FROM products WHERE slug = 'guide-kept-summary'",
      );
      const productId = (products as { id: string }[])[0]?.id;
      if (productId === undefined) {
        throw new Error('guide kept summary product missing');
      }
      const [texts] = await database.query(
        `SELECT body FROM product_texts
          WHERE product_id = :productId AND kind = 'summary' AND language = 'pt'`,
        { replacements: { productId } },
      );
      expect(texts).toEqual([{ body: 'Resumo snapshot.' }]);
      const [guides] = await database.query(
        'SELECT guide FROM products WHERE id = :productId',
        { replacements: { productId } },
      );
      const storedGuide = (guides as {
        guide: { texts?: { summary?: { pt?: string | null } } };
      }[])[0]?.guide;
      expect(storedGuide?.texts?.summary?.pt).toBe('Resumo snapshot.');
      const detail = await new PostgresCatalogStore(database).publicView()
        .publishedProduct('guide-kept-summary');
      const detailGuide = detail?.guide as
        { texts?: { summary?: { pt?: string | null } } } | undefined;
      expect(detail?.texts.summary?.pt).toBe('Resumo snapshot.');
      expect(detailGuide?.texts?.summary?.pt).toBe('Resumo snapshot.');
    } finally {
      await database.close();
    }
  });

  it('keeps a fitting guide summary when product texts are missing and the next guide is overlong (003/AC-031.1)', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    try {
      const guide = {
        slug: 'guide-text-gap',
        name: 'Guide Text Gap',
        published: true,
        category: {
          slug: 'guide-text-gap-cat', nameEn: 'Peptide', namePt: 'Peptídeo', color: null,
        },
        document: {
          scalars: { halfLife: '9D', primaryRoute: 'IM' },
          texts: {
            summary: { pt: 'Resumo guia.', en: 'Guide summary.' },
            description: { pt: 'Descrição guia.', en: 'Guide description.' },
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
          halfLife: '9D',
          vialSize: null,
          commonDose: null,
          primaryRoute: 'IM',
          storageTemperature: null,
          needsRefrigeration: false,
          sealedShelfDays: null,
          reconstitutedShelfDays: null,
        },
        referenceUnitPriceUsd: null,
        secondReferenceUnitPriceUsd: null,
      };
      await new PostgresGuideStore(database).apply(
        guide,
        new Date('2026-12-12T17:10:00Z'),
        '00000000-0000-4000-8000-000000000902',
      );
      const [products] = await database.query(
        "SELECT id FROM products WHERE slug = 'guide-text-gap'",
      );
      const productId = (products as { id: string }[])[0]?.id;
      if (productId === undefined) {
        throw new Error('guide text gap product missing');
      }
      await database.query(
        `DELETE FROM product_texts
          WHERE product_id = :productId AND kind = 'summary' AND language = 'pt'`,
        { replacements: { productId } },
      );
      await new PostgresGuideStore(database).apply({
        ...guide,
        document: {
          ...guide.document,
          texts: {
            ...guide.document.texts,
            summary: { pt: ` ${'a'.repeat(20_001)} `, en: 'Guide summary.' },
          },
        },
      }, new Date('2026-12-12T17:20:00Z'), '00000000-0000-4000-8000-000000000902');
      const [texts] = await database.query(
        `SELECT body FROM product_texts
          WHERE product_id = :productId AND kind = 'summary' AND language = 'pt'`,
        { replacements: { productId } },
      );
      expect(texts).toEqual([{ body: 'Resumo guia.' }]);
      const [guides] = await database.query(
        'SELECT guide FROM products WHERE id = :productId',
        { replacements: { productId } },
      );
      const storedGuide = (guides as {
        guide: { texts?: { summary?: { pt?: string | null } } };
      }[])[0]?.guide;
      expect(storedGuide?.texts?.summary?.pt).toBe('Resumo guia.');
    } finally {
      await database.close();
    }
  });

  it('keeps disputed summary and scalar fields off the public guide fallback (003/FR-031, decision 0007)', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    try {
      const store = new PostgresCatalogSnapshotStore(database);
      const omitted: Record<string, unknown> = {
        ...draft('Guide Conflict'),
        slug: 'guide-conflict',
        halfLife: null,
        primaryRoute: null,
        texts: {},
        profile: {
          ...CatalogProfile.blank(),
          externalId: 'ext-guide-conflict',
        },
      };
      await store.apply([{
        ...(omitted as CatalogSnapshotDraft),
        contributions: [{
          field: 'summary.pt',
          value: 'Resumo A.',
          class: 'catalog',
          sourceKey: 'src-summary-a',
        }, {
          field: 'summary.pt',
          value: 'Resumo B.',
          class: 'catalog',
          sourceKey: 'src-summary-b',
        }, {
          field: 'primaryRoute', value: 'Oral', class: 'catalog', sourceKey: 'src-route',
        }, {
          field: 'halfLife', value: '7D', class: 'catalog', sourceKey: 'src-duration',
        }],
      }], new Date('2026-12-12T18:00:00Z'));
      // The editor has no working scalar to retain when an incoming guide disagrees.
      await database.query(
        "UPDATE products SET half_life = NULL, primary_route = NULL WHERE slug = 'guide-conflict'",
      );
      await new PostgresGuideStore(database).apply({
        slug: 'guide-conflict',
        name: 'Guide Conflict',
        published: true,
        attach: 'steroid',
        category: {
          slug: 'st-injectable', nameEn: 'Injectable', namePt: 'Injetável', color: null,
        },
        document: {
          scalars: { halfLife: '4.5D', primaryRoute: 'IM' },
          texts: {
            summary: { pt: 'Resumo guia.', en: 'Guide summary.' },
            description: { pt: 'Descrição guia.', en: 'Guide description.' },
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
          halfLife: '4.5D',
          vialSize: null,
          commonDose: null,
          primaryRoute: 'IM',
          storageTemperature: null,
          needsRefrigeration: false,
          sealedShelfDays: null,
          reconstitutedShelfDays: null,
        },
        referenceUnitPriceUsd: null,
        secondReferenceUnitPriceUsd: null,
      }, new Date('2026-12-12T18:10:00Z'), '00000000-0000-4000-8000-000000000903');
      const catalog = new PostgresCatalogStore(database);
      const detail = await catalog.publicView().publishedProduct('guide-conflict');
      expect(detail?.facts.halfLife).toBeNull();
      expect(detail?.facts.primaryRoute).toBeNull();
      const detailGuide = detail?.guide as
        { texts?: { summary?: { pt?: string | null } } } | undefined;
      expect(detail?.texts.summary?.pt ?? '').toBe('');
      expect(detailGuide?.texts?.summary?.pt ?? null).toBeNull();
      const [guides] = await database.query(
        "SELECT guide FROM products WHERE slug = 'guide-conflict'",
      );
      const storedGuide = (guides as {
        guide: { texts?: { summary?: { pt?: string | null } } };
      }[])[0]?.guide;
      expect(storedGuide?.texts?.summary?.pt ?? null).toBeNull();
    } finally {
      await database.close();
    }
  });

  it('keeps a stored summary when a later snapshot omits that text (003/AC-031.1)', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    try {
      const store = new PostgresCatalogSnapshotStore(database);
      await store.apply([{
        ...draft('Omit Summary'),
        slug: 'omit-summary',
      }], new Date('2026-12-12T18:00:00Z'));
      const omitted: Record<string, unknown> = {
        ...draft('Omit Summary'),
        slug: 'omit-summary',
        texts: { description: { pt: 'Descrição.', en: 'Description.' } },
      };
      await store.apply(
        [omitted as CatalogSnapshotDraft],
        new Date('2026-12-12T18:10:00Z'),
      );
      const catalog = new PostgresCatalogStore(database);
      const [products] = await database.query(
        "SELECT id FROM products WHERE slug = 'omit-summary'",
      );
      const productId = (products as { id: string }[])[0]?.id;
      if (productId === undefined) {
        throw new Error('omit summary product missing');
      }
      expect((await catalog.product(productId))?.texts.summary?.pt)
        .toBe('Resumo. Não é prescrição.');
      const values = await new PostgresProductProvenanceStore(database).values(productId);
      expect(values.some((entry) => (
        entry.field === 'summary.pt' && entry.sourceKey === 'imported-snapshot'
      ))).toBe(false);
    } finally {
      await database.close();
    }
  });

  it('keeps a stored summary when a later guide omits that text (003/AC-031.1)', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    try {
      const guide = {
        slug: 'guide-omit-summary',
        name: 'Guide Omit Summary',
        published: true,
        category: {
          slug: 'guide-omit-summary-cat', nameEn: 'Peptide', namePt: 'Peptídeo', color: null,
        },
        document: {
          scalars: { halfLife: '9D', primaryRoute: 'IM' },
          texts: {
            summary: { pt: 'Resumo guia.', en: 'Guide summary.' },
            description: { pt: 'Descrição guia.', en: 'Guide description.' },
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
          halfLife: '9D',
          vialSize: null,
          commonDose: null,
          primaryRoute: 'IM',
          storageTemperature: null,
          needsRefrigeration: false,
          sealedShelfDays: null,
          reconstitutedShelfDays: null,
        },
        referenceUnitPriceUsd: null,
        secondReferenceUnitPriceUsd: null,
      };
      await new PostgresGuideStore(database).apply(
        guide,
        new Date('2026-12-12T18:10:00Z'),
        '00000000-0000-4000-8000-000000000905',
      );
      await new PostgresGuideStore(database).apply({
        ...guide,
        document: {
          ...guide.document,
          texts: {
            ...guide.document.texts,
            summary: { pt: null, en: 'Guide summary.' },
          },
        },
      }, new Date('2026-12-12T18:20:00Z'), '00000000-0000-4000-8000-000000000905');
      const catalog = new PostgresCatalogStore(database);
      const [products] = await database.query(
        "SELECT id FROM products WHERE slug = 'guide-omit-summary'",
      );
      const productId = (products as { id: string }[])[0]?.id;
      if (productId === undefined) {
        throw new Error('guide omit summary product missing');
      }
      expect((await catalog.product(productId))?.texts.summary?.pt).toBe('Resumo guia.');
      const [guides] = await database.query(
        'SELECT guide FROM products WHERE id = :productId',
        { replacements: { productId } },
      );
      const storedGuide = (guides as {
        guide: { texts?: { summary?: { pt?: string | null } } };
      }[])[0]?.guide;
      expect(storedGuide?.texts?.summary?.pt).toBe('Resumo guia.');
      const values = await new PostgresProductProvenanceStore(database).values(productId);
      expect(values.some((entry) => (
        entry.field === 'summary.pt' && entry.sourceKey === 'imported-guide'
      ))).toBe(false);
    } finally {
      await database.close();
    }
  });

  it('drops an omitted guide half-life and keeps the remaining agreed value (003/FR-031)', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    try {
      const store = new PostgresCatalogSnapshotStore(database);
      await store.apply([{
        ...draft('Guide Omit Half Life'),
        slug: 'guide-omit-half-life',
        halfLife: '4.5D',
        profile: {
          ...CatalogProfile.blank(),
          externalId: 'ext-guide-omit-half-life',
        },
      }], new Date('2026-12-12T19:00:00Z'));
      const guide = {
        slug: 'guide-omit-half-life',
        name: 'Guide Omit Half Life',
        published: true,
        attach: 'steroid' as const,
        category: {
          slug: 'st-injectable', nameEn: 'Injectable', namePt: 'Injetável', color: null,
        },
        document: {
          scalars: { halfLife: '9D', primaryRoute: 'IM' },
          texts: {
            summary: { pt: 'Resumo snapshot.', en: 'Snapshot summary.' },
            description: { pt: 'Descrição.', en: 'Description.' },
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
          halfLife: '9D',
          vialSize: null,
          commonDose: null,
          primaryRoute: 'IM',
          storageTemperature: null,
          needsRefrigeration: false,
          sealedShelfDays: null,
          reconstitutedShelfDays: null,
        },
        referenceUnitPriceUsd: null,
        secondReferenceUnitPriceUsd: null,
      };
      await new PostgresGuideStore(database).apply(
        guide,
        new Date('2026-12-12T19:10:00Z'),
        '00000000-0000-4000-8000-000000000904',
      );
      await new PostgresGuideStore(database).apply({
        ...guide,
        document: {
          ...guide.document,
          scalars: { halfLife: null, primaryRoute: 'IM' },
        },
        facts: { ...guide.facts, halfLife: null },
      }, new Date('2026-12-12T19:20:00Z'), '00000000-0000-4000-8000-000000000904');
      const catalog = new PostgresCatalogStore(database);
      const [products] = await database.query(
        "SELECT id, half_life FROM products WHERE slug = 'guide-omit-half-life'",
      );
      const row = (products as { id: string; half_life: string | null }[])[0];
      if (row === undefined) {
        throw new Error('guide omit half-life product missing');
      }
      expect(row.half_life).toBe('4.5D');
      const values = await new PostgresProductProvenanceStore(database).values(row.id);
      expect(values.some((entry) => (
        entry.field === 'halfLife' && entry.sourceKey === 'imported-guide'
      ))).toBe(false);
      expect((await catalog.product(row.id))?.facts.halfLife).toBe('4.5D');
    } finally {
      await database.close();
    }
  });

  it('keeps a distinct half-life when a later guide omits that field (003/FR-031)', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    try {
      const combined = '48–60HR (plasma); ~184D (adipose)';
      const store = new PostgresCatalogSnapshotStore(database);
      await store.apply([{
        ...draft('Guide Omit Distinct'),
        slug: 'guide-omit-distinct',
        halfLife: combined,
        profile: {
          ...CatalogProfile.blank(),
          externalId: 'ext-guide-omit-distinct',
        },
      }], new Date('2026-12-12T19:30:00Z'));
      const guide = {
        slug: 'guide-omit-distinct',
        name: 'Guide Omit Distinct',
        published: true,
        attach: 'steroid' as const,
        category: {
          slug: 'st-injectable', nameEn: 'Injectable', namePt: 'Injetável', color: null,
        },
        document: {
          scalars: { halfLife: '9D', primaryRoute: 'IM' },
          texts: {
            summary: { pt: 'Resumo snapshot.', en: 'Snapshot summary.' },
            description: { pt: 'Descrição.', en: 'Description.' },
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
          halfLife: '9D',
          vialSize: null,
          commonDose: null,
          primaryRoute: 'IM',
          storageTemperature: null,
          needsRefrigeration: false,
          sealedShelfDays: null,
          reconstitutedShelfDays: null,
        },
        referenceUnitPriceUsd: null,
        secondReferenceUnitPriceUsd: null,
      };
      await new PostgresGuideStore(database).apply(
        guide,
        new Date('2026-12-12T19:40:00Z'),
        '00000000-0000-4000-8000-000000000905',
      );
      await new PostgresGuideStore(database).apply({
        ...guide,
        document: {
          ...guide.document,
          scalars: { halfLife: null, primaryRoute: 'IM' },
        },
        facts: { ...guide.facts, halfLife: null },
      }, new Date('2026-12-12T19:50:00Z'), '00000000-0000-4000-8000-000000000905');
      const [products] = await database.query(
        "SELECT half_life FROM products WHERE slug = 'guide-omit-distinct'",
      );
      expect(products).toEqual([{ half_life: combined }]);
      await database.query(
        "UPDATE products SET half_life = NULL WHERE slug = 'guide-omit-distinct'",
      );
      const omitted: Record<string, unknown> = {
        ...draft('Guide Omit Distinct'),
        slug: 'guide-omit-distinct',
        profile: {
          ...CatalogProfile.blank(),
          externalId: 'ext-guide-omit-distinct',
        },
        contributions: [{
          field: 'halfLife',
          value: combined,
          class: 'pubchem',
          sourceKey: 'pubchem-cid',
          citationCid: '5994',
        }],
      };
      delete omitted.halfLife;
      await store.apply(
        [omitted as CatalogSnapshotDraft],
        new Date('2026-12-12T20:00:00Z'),
      );
      const [restored] = await database.query(
        "SELECT half_life FROM products WHERE slug = 'guide-omit-distinct'",
      );
      expect(restored).toEqual([{ half_life: combined }]);
    } finally {
      await database.close();
    }
  });

  it('restores a distinct guide half-life when the working value is empty (003/FR-031)', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    try {
      const combined = '48–60HR (plasma); ~184D (adipose)';
      const guide = {
        slug: 'guide-distinct-restore',
        name: 'Guide Distinct Restore',
        published: true,
        category: {
          slug: 'guide-distinct-restore',
          nameEn: 'Guide Distinct Restore',
          namePt: 'Guide Distinct Restore',
          color: null,
        },
        document: {
          scalars: { halfLife: combined, primaryRoute: 'IM' },
          texts: {
            summary: { pt: 'Resumo.', en: 'Summary.' },
            description: { pt: 'Descrição.', en: 'Description.' },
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
          halfLife: combined,
          vialSize: null,
          commonDose: null,
          primaryRoute: 'IM',
          storageTemperature: null,
          needsRefrigeration: false,
          sealedShelfDays: null,
          reconstitutedShelfDays: null,
        },
        referenceUnitPriceUsd: null,
        secondReferenceUnitPriceUsd: null,
      };
      await new PostgresCatalogSnapshotStore(database).apply([{
        ...draft('Guide Distinct Restore'),
        slug: 'guide-distinct-restore',
        type: 'peptide',
        halfLife: combined,
        categorySlug: 'guide-distinct-restore',
        categoryNameEn: 'Guide Distinct Restore',
        categoryNamePt: 'Guide Distinct Restore',
        profile: {
          ...CatalogProfile.blank(),
          externalId: 'ext-guide-distinct-restore',
        },
      }], new Date('2026-12-12T20:05:00Z'));
      await new PostgresGuideStore(database).apply(
        guide,
        new Date('2026-12-12T20:10:00Z'),
        '00000000-0000-4000-8000-000000000906',
      );
      await database.query(
        "UPDATE products SET half_life = NULL WHERE slug = 'guide-distinct-restore'",
      );
      await new PostgresGuideStore(database).apply({
        ...guide,
        document: {
          ...guide.document,
          scalars: { halfLife: null, primaryRoute: 'IM' },
        },
        facts: { ...guide.facts, halfLife: null },
      }, new Date('2026-12-12T20:20:00Z'), '00000000-0000-4000-8000-000000000906');
      const [products] = await database.query(
        "SELECT half_life FROM products WHERE slug = 'guide-distinct-restore'",
      );
      expect(products).toEqual([{ half_life: combined }]);
    } finally {
      await database.close();
    }
  });
});

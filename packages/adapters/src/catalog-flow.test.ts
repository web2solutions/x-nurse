import { CatalogEditor, type OperatorContext, type ProductDraft } from '@x-nurse/application';
import type { Sequelize } from 'sequelize';
import {
  afterEach, beforeEach, describe, expect, it,
} from 'bun:test';
import { dryRunDatabase } from './dry-run-database';
import { migrateUp, migrationsDirectory } from './migrate';
import PostgresCatalogStore from './postgres-catalog-store';
import UuidSource from './uuid-source';

const editor: OperatorContext = {
  operatorId: '00000000-0000-4000-8000-0000000000e1', roles: ['catalog editor'], origin: 'test',
};
const finance: OperatorContext = {
  operatorId: '00000000-0000-4000-8000-0000000000f1', roles: ['affiliate finance'], origin: 'test',
};

const facts: ProductDraft['facts'] = {
  evidenceGrade: 'B',
  safetyGrade: 'A',
  regulatoryStatus: 'Pesquisa',
  halfLife: '4 horas',
  vialSize: '5 mg',
  commonDose: '250 mcg',
  primaryRoute: 'Subcutânea',
  storageTemperature: '2 a 8 °C',
  needsRefrigeration: true,
  sealedShelfDays: 365,
  reconstitutedShelfDays: 60,
};

describe('catalog on Postgres (XNU-80, 003/FR-005..FR-008, 005/FR-019, FR-023)', () => {
  let database: Sequelize;
  let store: PostgresCatalogStore;
  let catalog: CatalogEditor;
  let now: Date;

  beforeEach(async () => {
    database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    await database.query(
      `INSERT INTO operators (id, email, password_hash, roles)
       VALUES (:id, 'editor@example.com', 'x', ARRAY['catalog editor'])`,
      { replacements: { id: editor.operatorId } },
    );
    now = new Date('2026-12-07T10:00:00Z');
    store = new PostgresCatalogStore(database);
    catalog = new CatalogEditor(store, { now: () => now }, new UuidSource());
  }, 60_000);

  afterEach(async () => {
    await database.close();
  });

  const category = async () => {
    const created = await catalog.createCategory(editor, {
      slug: 'recuperacao', nameEn: 'Recovery', namePt: 'Recuperação', color: '#22c55e',
    });
    if (created.status !== 'ok') throw new Error('expected a category');
    return created.value;
  };

  it('003/FR-006, 009/T-032 keeps the complete guide envelope and omitted stored preparation', async () => {
    const { id: categoryId } = await category();
    const preparation = [{ vial: '5 mg', ml: '2', concentration: '2500 mcg/ml' }];
    const draft: ProductDraft = {
      slug: 'operator-preparation',
      name: 'Operator preparation',
      type: 'peptide',
      categoryId,
      facts,
      texts: { summary: { pt: 'Resumo.', en: 'Summary.' } },
      reconstitution: preparation,
    };
    const created = await catalog.create(editor, draft);
    if (created.status !== 'ok') throw new Error('expected a product');
    expect(created.value.guide).toEqual({
      scalars: {},
      texts: {},
      reconstitution: preparation,
      syringe: null,
      protocolTiers: null,
      blendComponents: null,
      gaps: [],
    });
    const guide = {
      scalars: { halfLife: '4 horas', molarMass: 1419 },
      texts: { mechanism: { pt: 'Texto guardado.', en: 'Stored text.' } },
      reconstitution: preparation,
      syringe: { units: '10', targetUnit: 'mcg', dosesPerVial: 20 },
      protocolTiers: [{ name: 'Stored protocol', dose: '250 mcg' }],
      blendComponents: [{ slug: 'component', name: 'Stored component' }],
      gaps: ['Stored gap'],
      source: { importId: 'stored-source', citation: 'Stored citation' },
    };
    await database.query('UPDATE products SET guide = :guide::jsonb WHERE id = :id', {
      replacements: { id: created.value.id, guide: JSON.stringify(guide) },
    });
    const { reconstitution: omitted, ...identity } = draft;
    const partial = await catalog.update(editor, created.value.id, { ...identity, syringe: { units: '20' } });
    if (partial.status !== 'ok') throw new Error('expected a partial syringe update');
    const expected = { ...guide, syringe: { ...guide.syringe, units: '20' } };
    expect(partial.value.guide).toEqual(expected);
    const [stored] = await database.query('SELECT guide FROM products WHERE id = :id', {
      replacements: { id: created.value.id },
    });
    expect(stored).toEqual([{ guide: expected }]);
    const updated = await catalog.update(editor, created.value.id, { ...identity, syringe: null });
    if (updated.status !== 'ok') throw new Error('expected an update');
    expect(updated.value.guide).toEqual({ ...guide, syringe: null });
    expect(omitted).toEqual(preparation);
  });

  it('publishes only with both languages (AC-023.1) and shows only published products publicly', async () => {
    const { id: categoryId } = await category();
    const draft: ProductDraft = {
      slug: 'bpc-157', name: 'BPC-157', type: 'peptide', categoryId, facts, texts: { summary: { pt: 'Resumo em português' } },
    };
    const created = await catalog.create(editor, draft);
    if (created.status !== 'ok') throw new Error('expected a product');
    const { id } = created.value;
    expect(created.value).toMatchObject({ lifecycle: 'draft', texts: { summary: { pt: 'Resumo em português' } } });
    await expect(store.publicView().publishedProduct('bpc-157')).resolves.toBeNull();

    await expect(catalog.publish(editor, id)).resolves.toEqual({ status: 'incomplete', missing: ['summary.en'] });

    const edited = await catalog.update(editor, id, {
      ...draft, texts: { summary: { pt: 'Resumo em português', en: 'English summary' } },
    });
    expect(edited.status).toBe('ok');
    const published = await catalog.publish(editor, id);
    expect(published).toMatchObject({ status: 'ok', value: { lifecycle: 'published', publishedAt: now } });

    const shown = await store.publicView().publishedProduct('bpc-157');
    expect(shown).toMatchObject({ name: 'BPC-157', facts, texts: { summary: { en: 'English summary' } } });
    expect(shown).not.toHaveProperty('guide');
    await expect(store.publicView().publishedProducts('peptide')).resolves.toHaveLength(1);
    await expect(store.publicView().publishedProducts('supplement')).resolves.toHaveLength(0);
    // The migration seeds the `compounded` category of group products (0019 item 17).
    await expect(store.publicView().categories()).resolves.toHaveLength(2);

    await expect(catalog.archive(editor, id)).resolves.toMatchObject({ value: { lifecycle: 'archived' } });
    await expect(store.publicView().publishedProducts()).resolves.toEqual([]);
    await expect(catalog.products(editor, { lifecycle: 'archived' })).resolves.toMatchObject({
      value: [{ slug: 'bpc-157' }],
    });
  });

  it('refuses to publish a blend while a component link is open (0019 item 12)', async () => {
    const { id: categoryId } = await category();
    const created = await catalog.create(editor, {
      slug: 'cutting-mix',
      name: 'Cutting Mix',
      type: 'blend',
      categoryId,
      facts,
      texts: { summary: { pt: 'Resumo em português', en: 'English summary' } },
    });
    if (created.status !== 'ok') throw new Error('expected a blend');
    const { id } = created.value;
    await database.query(
      `INSERT INTO blend_components (blend_id, component_source_id, amount)
       VALUES (:id, 'ext-missing', '5 mg')`,
      { replacements: { id } },
    );

    await expect(catalog.publish(editor, id))
      .resolves.toEqual({ status: 'incomplete', missing: ['component:ext-missing'] });
    await expect(store.publicView().publishedProduct('cutting-mix')).resolves.toBeNull();

    // A later import completes the link; the refusal lifts.
    await database.query(
      `UPDATE blend_components SET component_id = :id
       WHERE blend_id = :id AND component_source_id = 'ext-missing'`,
      { replacements: { id } },
    );
    await expect(store.unresolvedBlendComponents(id)).resolves.toEqual([]);
    await expect(catalog.publish(editor, id))
      .resolves.toMatchObject({ status: 'ok', value: { lifecycle: 'published' } });
  });

  it('005/FR-003: reads an optional imported guide without changing the editor write contract', async () => {
    const { id: categoryId } = await category();
    const created = await catalog.create(editor, {
      slug: 'guide-read',
      name: 'Guide read',
      type: 'peptide',
      categoryId,
      facts,
      texts: { summary: { pt: 'Resumo', en: 'Summary' } },
    });
    if (created.status !== 'ok') throw new Error('expected a product');
    await catalog.publish(editor, created.value.id);
    await database.query('ALTER TABLE products ADD COLUMN IF NOT EXISTS guide jsonb');
    // Without a guide, and without a mechanism of the operator, there is nothing to search in.
    const bare = (await store.publicView().publishedProducts())[0];
    expect(bare).toHaveProperty('slug', 'guide-read');
    expect(bare).not.toHaveProperty('hasGuide');
    expect(bare).not.toHaveProperty('searchIndex');
    const guide = {
      scalars: { molarMass: 0, synonyms: 'Alias', aminoAcidSequence: 'Trp-Ala' },
      texts: { mechanism: { pt: null, en: 'Acts on receptors.' } },
      reconstitution: null,
      syringe: null,
      protocolTiers: null,
      blendComponents: null,
      gaps: [],
    };
    await database.query('UPDATE products SET guide = :guide::jsonb WHERE id = :id', {
      replacements: { guide: JSON.stringify(guide), id: created.value.id },
    });
    expect((await store.publicView().publishedProduct('guide-read'))?.guide).toEqual(guide);
    const listedGuide = (await store.publicView().publishedProducts())[0];
    expect(listedGuide).toHaveProperty('hasGuide', true);
    expect(listedGuide).not.toHaveProperty('guide');
    expect(listedGuide?.searchIndex).toEqual({
      synonyms: 'Alias',
      casNumber: null,
      peptideClass: null,
      molarMass: 0,
      sequence: 'Trp-Ala',
      mechanism: 'Acts on receptors.',
      hasStructure: false,
      hasChemistry: false,
      hasTrial: false,
      drawsStructure: false,
    });
    expect((await store.publicView().publishedProduct('guide-read'))).not.toHaveProperty('searchIndex');
    expect((await catalog.update(editor, created.value.id, {
      slug: 'guide-read',
      name: 'Guide preserved',
      type: 'peptide',
      categoryId,
      facts,
      texts: { summary: { pt: 'Resumo', en: 'Summary' } },
    })).status).toBe('ok');
    expect((await store.publicView().publishedProduct('guide-read'))?.guide).toEqual(guide);
  });

  it('039/NFR-001: the JSON value null reads as no guide on the public list (XNU-527)', async () => {
    const { id: categoryId } = await category();
    const created = await catalog.create(editor, {
      slug: 'json-null-guide',
      name: 'JSON null guide',
      type: 'peptide',
      categoryId,
      facts,
      texts: { summary: { pt: 'Resumo', en: 'Summary' } },
    });
    if (created.status !== 'ok') throw new Error('expected a product');
    await catalog.publish(editor, created.value.id);
    await database.query('ALTER TABLE products ADD COLUMN IF NOT EXISTS guide jsonb');
    await database.query("UPDATE products SET guide = 'null'::jsonb WHERE id = :id", {
      replacements: { id: created.value.id },
    });
    const listed = (await store.publicView().publishedProducts())[0];
    expect(listed).toHaveProperty('slug', 'json-null-guide');
    expect(listed).not.toHaveProperty('hasGuide');
    expect(listed).not.toHaveProperty('searchIndex');
    const detail = await store.publicView().publishedProduct('json-null-guide');
    expect(detail).not.toHaveProperty('guide');
  });

  it('003/FR-007 (XNU-155): guide sections round-trip, a Portuguese-only section is refused naming the English text, and the operator mechanism prevails in the public index', async () => {
    const { id: categoryId } = await category();
    const draft: ProductDraft = {
      slug: 'guia-editor',
      name: 'Guia editor',
      type: 'peptide',
      categoryId,
      facts,
      texts: { summary: { pt: 'Resumo', en: 'Summary' }, mechanism: { pt: 'Atua na recuperação.' } },
    };
    const created = await catalog.create(editor, draft);
    if (created.status !== 'ok') throw new Error('expected a product');
    await expect(catalog.publish(editor, created.value.id))
      .resolves.toEqual({ status: 'incomplete', missing: ['mechanism.en'] });

    const edited = await catalog.update(editor, created.value.id, {
      ...draft,
      texts: {
        summary: { pt: 'Resumo', en: 'Summary' },
        mechanism: { pt: 'Atua na recuperação.', en: 'Acts on recovery.' },
        benefits: { pt: 'Benefícios', en: 'Benefits' },
      },
    });
    if (edited.status !== 'ok') throw new Error('expected an edit');
    expect(edited.value.texts).toMatchObject({
      mechanism: { pt: 'Atua na recuperação.', en: 'Acts on recovery.' },
      benefits: { pt: 'Benefícios', en: 'Benefits' },
    });

    // An imported guide with its own mechanism: the operator text wins in the public index.
    await database.query('ALTER TABLE products ADD COLUMN IF NOT EXISTS guide jsonb');
    await database.query('UPDATE products SET guide = :guide::jsonb WHERE id = :id', {
      replacements: {
        guide: JSON.stringify({
          scalars: {},
          texts: { mechanism: { pt: 'Mecanismo importado.', en: 'Imported mechanism.' } },
          reconstitution: null,
          syringe: null,
          protocolTiers: null,
          blendComponents: null,
          gaps: [],
        }),
        id: created.value.id,
      },
    });
    await expect(catalog.publish(editor, created.value.id)).resolves.toMatchObject({ status: 'ok' });
    const shown = await store.publicView().publishedProduct('guia-editor');
    expect(shown?.texts.mechanism).toEqual({ pt: 'Atua na recuperação.', en: 'Acts on recovery.' });
    const listed = (await store.publicView().publishedProducts())[0];
    expect(listed?.searchIndex).toMatchObject({ mechanism: 'Atua na recuperação.' });
  });

  it('denies a wrong role before reading, and audits every attempt', async () => {
    await expect(catalog.products(finance, {})).resolves.toEqual({ status: 'denied' });
    await expect(catalog.createCategory(finance, {
      slug: 'x', nameEn: 'X', namePt: 'X', color: null,
    })).resolves.toEqual({ status: 'denied' });
    // Only the seeded `compounded` category of group products exists (0019 item 17).
    await expect(catalog.categories(editor)).resolves.toMatchObject({
      status: 'ok',
      value: [{ slug: 'compounded', nameEn: 'Compounded', namePt: 'Manipulados' }],
    });
    const [rows] = await database.query('SELECT action, result, target FROM audit_events ORDER BY action, result');
    expect(rows).toEqual([
      { action: 'catalog:read', result: 'allowed', target: 'categories' },
      { action: 'catalog:read', result: 'rejected', target: 'products' },
      { action: 'catalog:write', result: 'rejected', target: 'category:x' },
    ]);
  });

  it('refuses a taken slug, a missing category, and an unknown product', async () => {
    const { id: categoryId } = await category();
    await expect(catalog.createCategory(editor, {
      slug: 'recuperacao', nameEn: 'Again', namePt: 'De novo', color: null,
    })).resolves.toEqual({ status: 'conflict', code: 'slug_taken' });
    const draft: ProductDraft = {
      slug: 'tb-500', name: 'TB-500', type: 'peptide', categoryId, facts, texts: {},
    };
    const first = await catalog.create(editor, draft);
    if (first.status !== 'ok') throw new Error('expected a product');
    await expect(catalog.create(editor, draft)).resolves.toEqual({ status: 'conflict', code: 'slug_taken' });
    await expect(catalog.create(editor, { ...draft, slug: 'other', categoryId: 'nope' }))
      .resolves.toEqual({ status: 'conflict', code: 'category_missing' });
    const missing = '00000000-0000-4000-8000-000000000000';
    await expect(catalog.update(editor, missing, { ...draft, slug: 'new-slug' })).resolves.toEqual({ status: 'not_found' });
    await expect(catalog.product(editor, 'not-a-uuid')).resolves.toEqual({ status: 'not_found' });
    await expect(catalog.product(editor, first.value.id)).resolves.toMatchObject({ status: 'ok' });
    await expect(catalog.publish(editor, missing)).resolves.toEqual({ status: 'not_found' });
    await expect(catalog.archive(editor, missing)).resolves.toEqual({ status: 'not_found' });
    await expect(catalog.publish(finance, first.value.id)).resolves.toEqual({ status: 'denied' });
    await expect(catalog.archive(finance, first.value.id)).resolves.toEqual({ status: 'denied' });
    await expect(catalog.product(finance, first.value.id)).resolves.toEqual({ status: 'denied' });
    await expect(catalog.update(finance, first.value.id, draft)).resolves.toEqual({ status: 'denied' });
    await expect(catalog.categories(finance)).resolves.toEqual({ status: 'denied' });
  });

  it('003/FR-009, AC-009.1 (XNU-171): publish versions, history lists snapshots, and restore copies a version back as a draft', async () => {
    const { id: categoryId } = await category();
    const draft: ProductDraft = {
      slug: 'cjc-1295',
      name: 'CJC-1295',
      type: 'peptide',
      categoryId,
      facts,
      texts: { summary: { pt: 'Resumo em português', en: 'English summary' } },
    };
    const created = await catalog.create(editor, draft);
    if (created.status !== 'ok') throw new Error('expected a product');
    const { id } = created.value;

    const first = await catalog.publish(editor, id);
    expect(first).toMatchObject({ status: 'ok', version: 1, value: { lifecycle: 'published' } });

    await catalog.update(editor, id, { ...draft, name: 'CJC-1295 com DAC' });
    const second = await catalog.publish(editor, id);
    expect(second).toMatchObject({ status: 'ok', version: 2 });

    const history = await catalog.history(editor, id);
    expect(history).toMatchObject({
      status: 'ok',
      value: {
        publications: [
          {
            version: 2, publishedBy: editor.operatorId, publishedAt: now, snapshot: { name: 'CJC-1295 com DAC' },
          },
          {
            version: 1, publishedBy: editor.operatorId, publishedAt: now, snapshot: { name: 'CJC-1295' },
          },
        ],
      },
    });
    if (history.status !== 'ok') throw new Error('expected a history');
    expect(history.value.publications[0]?.snapshot.texts).toEqual(draft.texts);
    expect(history.value.publications[0]?.snapshot.facts).toEqual(facts);

    const restored = await catalog.restore(editor, id, 1);
    expect(restored).toMatchObject({
      status: 'ok',
      value: { lifecycle: 'draft', name: 'CJC-1295', texts: draft.texts },
      // Restoring unpublishes, so it confirms the site refresh like a publish (002/FR-024).
      siteRefresh: 'confirmed',
    });
    // The restore leaves the publications untouched and unpublishes the live copy.
    await expect(catalog.history(editor, id)).resolves.toMatchObject({
      status: 'ok',
      value: { publications: [{ version: 2 }, { version: 1 }] },
    });
    await expect(store.publicView().publishedProduct('cjc-1295')).resolves.toBeNull();

    await expect(catalog.publish(editor, id)).resolves.toMatchObject({ status: 'ok', version: 3 });
  });

  it('003/AC-006.2 audits half-life changes between successful publications only', async () => {
    const { id: categoryId } = await category();
    const draft: ProductDraft = {
      slug: 'life',
      name: 'Life',
      type: 'peptide',
      categoryId,
      facts,
      texts: { summary: { pt: 'Resumo', en: 'Summary' } },
    };
    const created = await catalog.create(editor, draft);
    if (created.status !== 'ok') throw new Error('expected a product');
    const { id } = created.value;
    await catalog.publish(editor, id);
    await catalog.publish(editor, id);
    const empty = { ...draft, facts: { ...facts, halfLife: null } };
    await catalog.update(editor, id, { ...empty, texts: { summary: { pt: 'Resumo' } } });
    await expect(catalog.publish(editor, id)).resolves.toMatchObject({ status: 'incomplete' });
    expect((await store.product(id))?.facts.halfLife).toBeNull();
    expect((await store.publicView().publishedProduct(draft.slug))?.facts.halfLife).toBe('4 horas');
    await catalog.update(editor, id, empty);
    await expect(catalog.publish(editor, id)).resolves.toMatchObject({ status: 'ok', version: 3 });
    await catalog.update(editor, id, draft);
    await expect(catalog.publish(editor, id)).resolves.toMatchObject({ status: 'ok', version: 4 });
    const [changes] = await database.query(
      `SELECT target, before_values::jsonb AS previous, after_values::jsonb AS updated
       FROM audit_events WHERE target LIKE :prefix ORDER BY target`,
      { replacements: { prefix: `product:${id}:publication:%` } },
    );
    expect(changes).toEqual([
      { target: `product:${id}:publication:3`, previous: { halfLife: '4 horas' }, updated: null },
      { target: `product:${id}:publication:4`, previous: null, updated: { halfLife: '4 horas' } },
    ]);
  });

  it('003/NFR-002 refuses publication when the half-life audit fails and allows a clean retry', async () => {
    const { id: categoryId } = await category();
    const draft: ProductDraft = {
      slug: 'retry',
      name: 'Retry',
      type: 'peptide',
      categoryId,
      facts,
      texts: { summary: { pt: 'Resumo', en: 'Summary' } },
    };
    const created = await catalog.create(editor, draft);
    if (created.status !== 'ok') throw new Error('expected a product');
    const { id } = created.value;
    await catalog.publish(editor, id);
    await catalog.update(editor, id, { ...draft, facts: { ...facts, halfLife: '8 horas' } });
    const checkPublished = async (halfLife: string) => {
      const visible = { id, lifecycle: 'published', facts: { halfLife } };
      await expect(store.publicView().publishedProduct(draft.slug)).resolves.toMatchObject(visible);
      await expect(store.publicView().publishedProducts()).resolves.toMatchObject([visible]);
      await expect(store.groupView().householdProducts('00000000-0000-4000-8000-000000000001'))
        .resolves.toMatchObject([visible]);
      expect((await store.product(id))?.facts.halfLife).toBe('8 horas');
    };
    await checkPublished('4 horas');
    const [privileges] = await database.query(
      `SELECT has_table_privilege('app_public', 'product_half_life_drafts', 'SELECT') AS public_read,
              has_table_privilege('app_customer', 'product_half_life_drafts', 'SELECT') AS group_read`,
    );
    expect(privileges).toEqual([{ public_read: false, group_read: false }]);
    // Reject only the change record. The earlier access check must still succeed.
    await database.query(
      'ALTER TABLE audit_events ADD CONSTRAINT block_change CHECK (after_values IS NULL)',
    );
    await expect(catalog.publish(editor, id)).rejects.toThrow();
    await checkPublished('4 horas');
    expect(await store.publicationHistory(id)).toHaveLength(1);
    await database.query('ALTER TABLE audit_events DROP CONSTRAINT block_change');
    await expect(catalog.publish(editor, id)).resolves.toMatchObject({ status: 'ok', version: 2 });
    await checkPublished('8 horas');
    const [changes] = await database.query(
      `SELECT before_values::jsonb AS previous, after_values::jsonb AS updated
       FROM audit_events WHERE target = :target`,
      { replacements: { target: `product:${id}:publication:2` } },
    );
    expect(changes).toEqual([{ previous: { halfLife: '4 horas' }, updated: { halfLife: '8 horas' } }]);
  });

  it('003/AC-006.2 activates only the candidate and preserves a later draft edit', async () => {
    const { id: categoryId } = await category();
    const draft: ProductDraft = {
      slug: 'staged',
      name: 'Staged',
      type: 'peptide',
      categoryId,
      facts,
      texts: { summary: { pt: 'Resumo', en: 'Summary' } },
    };
    const created = await catalog.create(editor, draft);
    if (created.status !== 'ok') throw new Error('expected a product');
    const { id } = created.value;
    await catalog.publish(editor, id);
    const activate = (version: number) => store.setLifecycle(id, { lifecycle: 'published', operator: editor, version }, now);
    await expect(activate(2)).rejects.toThrow('Missing product publication');
    const candidate = { ...draft, facts: { ...facts, halfLife: '6 horas' } };
    await catalog.update(editor, id, candidate);
    const version = await store.recordPublication(id, candidate, editor.operatorId, now);
    await catalog.update(editor, id, { ...draft, facts: { ...facts, halfLife: '9 horas' } });
    await activate(version);
    expect((await store.publicView().publishedProduct(draft.slug))?.facts.halfLife).toBe('6 horas');
    expect((await store.product(id))?.facts.halfLife).toBe('9 horas');
    await catalog.publish(editor, id);
    await expect(activate(version)).rejects.toThrow('Missing product publication');
    expect((await store.publicView().publishedProduct(draft.slug))?.facts.halfLife).toBe('9 horas');
  });

  it('003/FR-009: gates the history and the restore, and refuses an unknown version', async () => {
    const { id: categoryId } = await category();
    const created = await catalog.create(editor, {
      slug: 'ipa',
      name: 'Ipamorelin',
      type: 'peptide',
      categoryId,
      facts,
      texts: { summary: { pt: 'Resumo', en: 'Summary' } },
    });
    if (created.status !== 'ok') throw new Error('expected a product');
    const { id } = created.value;
    await catalog.publish(editor, id);

    await expect(catalog.history(finance, id)).resolves.toEqual({ status: 'denied' });
    await expect(catalog.restore(finance, id, 1)).resolves.toEqual({ status: 'denied' });
    await expect(catalog.restore(editor, id, 9)).resolves.toEqual({ status: 'not_found' });
    await expect(catalog.history(editor, '00000000-0000-4000-8000-000000000000'))
      .resolves.toEqual({ status: 'not_found' });
    const [rows] = await database.query(
      "SELECT action, result, target FROM audit_events WHERE target LIKE '%history%' OR target LIKE '%restore%' ORDER BY target",
    );
    expect(rows).toEqual([
      {
        action: 'catalog:read',
        result: 'allowed',
        target: 'product:00000000-0000-4000-8000-000000000000:history',
      },
      { action: 'catalog:read', result: 'rejected', target: `product:${id}:history` },
      { action: 'catalog:write', result: 'rejected', target: `product:${id}:restore:1` },
      { action: 'catalog:write', result: 'allowed', target: `product:${id}:restore:9` },
    ]);
  });

  it('keeps drafts and their texts away from the public role in the database', async () => {
    const { id: categoryId } = await category();
    await catalog.create(editor, {
      slug: 'draft-only', name: 'Draft', type: 'supplement', categoryId, facts, texts: { summary: { pt: 'p', en: 'e' } },
    });
    const [visible] = await database.transaction(async (transaction) => {
      await database.query('SET LOCAL ROLE app_public', { transaction });
      return database.query('SELECT count(*)::int AS n FROM product_texts', { transaction });
    });
    expect(visible).toEqual([{ n: 0 }]);
  });
});

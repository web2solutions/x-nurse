import {
  CatalogEditor, EditorialDesk, GuideRecommendations, type OperatorContext, type ProductDraft,
} from '@x-nurse/application';
import type { Sequelize } from 'sequelize';
import {
  afterEach, beforeEach, describe, expect, it,
} from 'bun:test';
import { dryRunDatabase } from './dry-run-database';
import { migrateUp, migrationsDirectory } from './migrate';
import PostgresAuditStore from './postgres-audit-store';
import PostgresCatalogStore from './postgres-catalog-store';
import PostgresCoachStore from './postgres-coach-store';
import PostgresEditorialStore from './postgres-editorial-store';
import PostgresRecommendationStore from './postgres-recommendation-store';
import UuidSource from './uuid-source';

const editor: OperatorContext = {
  operatorId: '00000000-0000-4000-8000-0000000000e1', roles: ['catalog editor'], origin: 'test',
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

const draft = {
  textPt: 'O estudo relata menor tempo até o sono.',
  textEn: 'The study reports a shorter time to sleep.',
  populationPt: 'Adultos em um ensaio.',
  populationEn: 'Adults in one trial.',
  evidenceKindPt: 'Ensaio clínico.',
  evidenceKindEn: 'Clinical trial.',
  citationId: null as string | null,
};

describe('clinical recommendations on Postgres (005/FR-026)', () => {
  let database: Sequelize;
  let catalog: CatalogEditor;
  let desk: EditorialDesk;
  let recommendations: GuideRecommendations;
  let citations: PostgresCoachStore;

  beforeEach(async () => {
    database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    await database.query(
      `INSERT INTO operators (id, email, password_hash, roles)
       VALUES (:id, 'editor@example.com', 'x', ARRAY['catalog editor'])`,
      { replacements: { id: editor.operatorId } },
    );
    const ids = new UuidSource();
    const clock = { now: () => new Date('2026-12-20T10:00:00Z') };
    recommendations = new GuideRecommendations(new PostgresRecommendationStore(database), ids);
    catalog = new CatalogEditor(
      new PostgresCatalogStore(database),
      clock,
      ids,
      null,
      recommendations,
    );
    const audit = new PostgresAuditStore(database);
    desk = new EditorialDesk({
      store: new PostgresEditorialStore(database),
      ids,
      clock,
      saveAudit: (row) => audit.audit(row),
      recommendations,
    });
    citations = new PostgresCoachStore(database);
  }, 60_000);

  afterEach(async () => {
    await database.close();
  });

  it('refuses publish without a linked publication and then shows the public fields (AC-026.4)', async () => {
    const category = await catalog.createCategory(editor, {
      slug: 'recuperacao', nameEn: 'Recovery', namePt: 'Recuperação', color: '#22c55e',
    });
    if (category.status !== 'ok') throw new Error('expected a category');
    const created = await catalog.create(editor, {
      slug: 'sono',
      name: 'Sono',
      type: 'peptide',
      categoryId: category.value.id,
      facts,
      texts: { summary: { pt: 'Resumo', en: 'Summary' } },
    });
    if (created.status !== 'ok') throw new Error('expected a product');
    const productId = created.value.id;
    expect(await recommendations.save({ kind: 'product', id: productId }, draft))
      .toMatchObject({ status: 'ok' });
    await expect(catalog.publish(editor, productId)).resolves.toEqual({
      status: 'incomplete', missing: ['recommendation.publication'],
    });

    await citations.saveCitation(productId, {
      chemicalKey: 'SLEEP',
      citationClass: 'publication',
      title: 'Sleep trial',
      journal: 'Journal of Sleep',
      year: 2024,
      publicId: '10.0000/sleep',
      fact: 'Shorter time to sleep.',
      pubchemCid: null,
      labeledCommunity: false,
    });
    const linkable = await recommendations.citations({ kind: 'product', id: productId });
    const citationId = linkable[0]?.id;
    if (!citationId) throw new Error('expected a citation');
    expect(await recommendations.save(
      { kind: 'product', id: productId },
      { ...draft, citationId },
    )).toMatchObject({ status: 'ok' });
    // The first recommendation is still unlinked, so publish stays refused.
    await expect(catalog.publish(editor, productId)).resolves.toEqual({
      status: 'incomplete', missing: ['recommendation.publication'],
    });
    const unlinkedId = (await recommendations.list({ kind: 'product', id: productId }))
      .find((row) => row.citationId === null)?.id;
    if (!unlinkedId) throw new Error('expected the unlinked recommendation');
    expect(await recommendations.remove({ kind: 'product', id: productId }, unlinkedId))
      .toEqual({ status: 'ok' });
    expect((await catalog.publish(editor, productId)).status).toBe('ok');
    expect(await recommendations.remove(
      { kind: 'product', id: productId },
      '00000000-0000-4000-8000-000000000099',
    )).toEqual({ status: 'not_found' });
  });

  it('publishes a product and an article once every recommendation is linked', async () => {
    const category = await catalog.createCategory(editor, {
      slug: 'recuperacao', nameEn: 'Recovery', namePt: 'Recuperação', color: '#22c55e',
    });
    if (category.status !== 'ok') throw new Error('expected a category');
    const created = await catalog.create(editor, {
      slug: 'sono-ligado',
      name: 'Sono ligado',
      type: 'peptide',
      categoryId: category.value.id,
      facts,
      texts: { summary: { pt: 'Resumo', en: 'Summary' } },
    });
    if (created.status !== 'ok') throw new Error('expected a product');
    const productId = created.value.id;
    await citations.saveCitation(productId, {
      chemicalKey: 'SLEEP',
      citationClass: 'pubmed',
      title: 'Sleep trial',
      journal: 'Journal of Sleep',
      year: 2024,
      publicId: '12345678',
      fact: 'Shorter time to sleep.',
      pubchemCid: null,
      labeledCommunity: false,
    });
    const citationId = (await recommendations.citations({ kind: 'product', id: productId }))[0]?.id;
    if (!citationId) throw new Error('expected a citation');
    expect(await recommendations.save(
      { kind: 'product', id: productId },
      { ...draft, citationId },
    )).toMatchObject({ status: 'ok' });
    expect((await catalog.publish(editor, productId)).status).toBe('ok');
    expect(await recommendations.save(
      { kind: 'product', id: productId },
      { ...draft, citationId, textEn: 'A later draft stays unpublished.' },
    )).toMatchObject({ status: 'ok' });
    const shown = await recommendations.publicForProduct(productId);
    expect(shown).toHaveLength(1);
    expect(shown[0]?.textEn).toBe(draft.textEn);
    expect((await catalog.publish(editor, productId)).status).toBe('ok');
    expect(await recommendations.publicForProduct(productId)).toHaveLength(2);
    expect(shown[0]?.citation).toMatchObject({
      title: 'Sleep trial', journal: 'Journal of Sleep', year: 2024, publicId: '12345678',
    });

    await database.query(
      `INSERT INTO guide_categories (id, slug, name_en, name_pt)
       VALUES ('00000000-0000-4000-8000-0000000000c1', 'preparo', 'Prep', 'Preparo')`,
    );
    const article = await desk.create(editor, 'article', {
      slug: 'sono-artigo',
      fields: {
        categoryId: '00000000-0000-4000-8000-0000000000c1',
        titlePt: 'Sono',
        titleEn: 'Sleep',
        summaryPt: 'Resumo',
        summaryEn: 'Summary',
        bodyPt: 'Corpo',
        bodyEn: 'Body',
        articleDate: '2026-12-01',
        relatedProducts: [productId],
        relatedTerms: [],
      },
    });
    if (article.status !== 'ok') throw new Error('expected an article');
    expect(await recommendations.save(
      { kind: 'article', id: article.entry.id },
      { ...draft, citationId },
    )).toMatchObject({ status: 'ok' });
    expect((await desk.publish(editor, 'article', article.entry.id)).status).toBe('ok');
    expect(await recommendations.save(
      { kind: 'article', id: article.entry.id },
      { ...draft, citationId, textEn: 'A later article draft stays unpublished.' },
    )).toMatchObject({ status: 'ok' });
    const articleShown = await recommendations.publicForArticle('sono-artigo');
    expect(articleShown).toHaveLength(1);
    expect(articleShown[0]?.textPt).toBe(draft.textPt);
    expect((await desk.publish(editor, 'article', article.entry.id)).status).toBe('ok');
    expect(await recommendations.publicForArticle('sono-artigo')).toHaveLength(2);
    expect(await recommendations.save(
      { kind: 'product', id: '00000000-0000-4000-8000-000000000099' },
      draft,
    )).toEqual({ status: 'not_found' });
    expect(await recommendations.publicForArticle('ausente')).toEqual([]);
    expect((await desk.save(editor, 'article', article.entry.id, {
      slug: 'sono-artigo-rascunho',
      fields: {
        categoryId: '00000000-0000-4000-8000-0000000000c1',
        titlePt: 'Sono',
        titleEn: 'Sleep',
        summaryPt: 'Resumo',
        summaryEn: 'Summary',
        bodyPt: 'Corpo',
        bodyEn: 'Body',
        articleDate: '2026-12-01',
        relatedProducts: [productId],
        relatedTerms: [],
      },
    })).status).toBe('ok');
    expect(await recommendations.publicForArticle('sono-artigo')).toHaveLength(2);
    expect(await recommendations.publicForArticle('sono-artigo-rascunho')).toEqual([]);

    const restoredProduct = await catalog.restore(editor, productId, 1);
    expect(restoredProduct.status).toBe('ok');
    expect((await catalog.publish(editor, productId)).status).toBe('ok');
    const restoredShown = await recommendations.publicForProduct(productId);
    expect(restoredShown).toHaveLength(1);
    expect(restoredShown[0]?.textEn).toBe(draft.textEn);

    const restoredArticle = await desk.restore(editor, 'article', article.entry.id, 1);
    expect(restoredArticle.status).toBe('ok');
    expect(await recommendations.publicForArticle('sono-artigo')).toHaveLength(2);
    expect((await desk.publish(editor, 'article', article.entry.id)).status).toBe('ok');
    expect(await recommendations.publicForArticle('sono-artigo')).toHaveLength(1);

    await expect(database.transaction(async (transaction) => {
      await database.query('SET LOCAL ROLE app_public', { transaction });
      await database.query('SELECT id FROM guide_recommendations', { transaction });
    })).rejects.toThrow();

    const bare = await desk.create(editor, 'article', {
      slug: 'sono-sem-elo',
      fields: {
        categoryId: '00000000-0000-4000-8000-0000000000c1',
        titlePt: 'Sono sem elo',
        titleEn: 'Sleep without a link',
        summaryPt: 'Resumo',
        summaryEn: 'Summary',
        bodyPt: 'Corpo',
        bodyEn: 'Body',
        articleDate: '2026-12-01',
        relatedProducts: [productId],
        relatedTerms: [],
      },
    });
    if (bare.status !== 'ok') throw new Error('expected an article');
    expect(await recommendations.save({ kind: 'article', id: bare.entry.id }, draft))
      .toMatchObject({ status: 'ok' });
    await expect(desk.publish(editor, 'article', bare.entry.id)).resolves.toEqual({
      status: 'incomplete', missing: ['recommendation.publication'],
    });
  });

  it('drops a publication when a draft arrives after the link check (XNU-263)', async () => {
    const category = await catalog.createCategory(editor, {
      slug: 'recuperacao', nameEn: 'Recovery', namePt: 'Recuperação', color: '#22c55e',
    });
    if (category.status !== 'ok') throw new Error('expected a category');
    const created = await catalog.create(editor, {
      slug: 'sono-tarde',
      name: 'Sono tarde',
      type: 'peptide',
      categoryId: category.value.id,
      facts,
      texts: { summary: { pt: 'Resumo', en: 'Summary' } },
    });
    if (created.status !== 'ok') throw new Error('expected a product');
    const productId = created.value.id;
    await citations.saveCitation(productId, {
      chemicalKey: 'SLEEP-LATE',
      citationClass: 'publication',
      title: 'Sleep trial',
      journal: 'Journal of Sleep',
      year: 2024,
      publicId: '10.0000/sleep-late',
      fact: 'Shorter time to sleep.',
      pubchemCid: null,
      labeledCommunity: false,
    });
    const citationId = (await recommendations.citations({ kind: 'product', id: productId }))[0]?.id;
    if (!citationId) throw new Error('expected a citation');
    expect(await recommendations.save(
      { kind: 'product', id: productId },
      { ...draft, citationId },
    )).toMatchObject({ status: 'ok' });
    expect((await catalog.publish(editor, productId)).status).toBe('ok');

    const ids = new UuidSource();
    const clock = { now: () => new Date('2026-12-20T11:00:00Z') };
    const lateProduct = {
      missingLinks: async (owner: { kind: 'product'; id: string }) => {
        const missing = await recommendations.missingLinks(owner);
        await recommendations.save(owner, draft);
        return missing;
      },
      markPublished: (
        owner: { kind: 'product'; id: string },
        version: number,
      ) => recommendations.markPublished(owner, version),
      restore: (
        owner: { kind: 'product'; id: string },
        version: number,
      ) => recommendations.restore(owner, version),
    };
    const racingCatalog = new CatalogEditor(
      new PostgresCatalogStore(database),
      clock,
      ids,
      null,
      lateProduct,
    );
    await expect(racingCatalog.publish(editor, productId)).resolves.toEqual({
      status: 'incomplete', missing: ['recommendation.publication'],
    });
    const productHistory = await catalog.history(editor, productId);
    if (productHistory.status !== 'ok') throw new Error('expected product history');
    expect(productHistory.value.publications).toHaveLength(1);
    expect(await recommendations.publicForProduct(productId)).toHaveLength(1);

    await database.query(
      `INSERT INTO guide_categories (id, slug, name_en, name_pt)
       VALUES ('00000000-0000-4000-8000-0000000000c2', 'preparo-tarde', 'Prep', 'Preparo')`,
    );
    const article = await desk.create(editor, 'article', {
      slug: 'sono-artigo-tarde',
      fields: {
        categoryId: '00000000-0000-4000-8000-0000000000c2',
        titlePt: 'Sono',
        titleEn: 'Sleep',
        summaryPt: 'Resumo',
        summaryEn: 'Summary',
        bodyPt: 'Corpo',
        bodyEn: 'Body',
        articleDate: '2026-12-01',
        relatedProducts: [productId],
        relatedTerms: [],
      },
    });
    if (article.status !== 'ok') throw new Error('expected an article');
    expect(await recommendations.save(
      { kind: 'article', id: article.entry.id },
      { ...draft, citationId },
    )).toMatchObject({ status: 'ok' });
    expect((await desk.publish(editor, 'article', article.entry.id)).status).toBe('ok');
    const audit = new PostgresAuditStore(database);
    const lateArticle = {
      missingLinks: async (owner: { kind: 'article'; id: string }) => {
        const missing = await recommendations.missingLinks(owner);
        await recommendations.save(owner, draft);
        return missing;
      },
      markPublished: (
        owner: { kind: 'article'; id: string },
        version: number,
      ) => recommendations.markPublished(owner, version),
      restore: (
        owner: { kind: 'article'; id: string },
        version: number,
      ) => recommendations.restore(owner, version),
    };
    const racingDesk = new EditorialDesk({
      store: new PostgresEditorialStore(database),
      ids,
      clock,
      saveAudit: (row) => audit.audit(row),
      recommendations: lateArticle,
    });
    await expect(racingDesk.publish(editor, 'article', article.entry.id)).resolves.toEqual({
      status: 'incomplete', missing: ['recommendation.publication'],
    });
    const articleHistory = await desk.history(editor, 'article', article.entry.id);
    if (articleHistory.status !== 'ok') throw new Error('expected article history');
    expect(articleHistory.publications).toHaveLength(1);
    expect(await recommendations.publicForArticle('sono-artigo-tarde')).toHaveLength(1);
  });
});

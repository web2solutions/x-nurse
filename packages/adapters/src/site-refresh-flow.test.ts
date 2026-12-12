import {
  CatalogEditor, EditorialDesk, LegalDocuments, SiteRefresh,
  type OperatorContext, type ProductDraft,
} from '@x-nurse/application';
import type { Sequelize } from 'sequelize';
import {
  afterEach, beforeEach, describe, expect, it,
} from 'bun:test';
import { dryRunDatabase } from './dry-run-database';
import HttpSiteCaller from './http-site-caller';
import PostgresAuditStore from './postgres-audit-store';
import PostgresCatalogStore from './postgres-catalog-store';
import PostgresEditorialStore from './postgres-editorial-store';
import { migrateUp, migrationsDirectory } from './migrate';
import PostgresLegalDocumentStore from './postgres-legal-document-store';
import PostgresSiteRefreshQueue from './postgres-site-refresh-queue';
import UuidSource from './uuid-source';

const editor: OperatorContext = {
  operatorId: '00000000-0000-4000-8000-0000000000e1', roles: ['catalog editor'], origin: 'test',
};
const admin: OperatorContext = {
  operatorId: '00000000-0000-4000-8000-0000000000ad', roles: ['super admin'], origin: 'test',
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

/** The public site: answers while "up", hangs up while "stopped". */
class SiteDouble {
  up = true;

  calls: string[] = [];

  async call(scope: string): Promise<void> {
    this.calls.push(scope);
    if (!this.up) {
      throw new Error('connect ECONNREFUSED 127.0.0.1:3100');
    }
  }
}

// AC-024.1 on a real Postgres engine: with the site stopped a publish stays published, the
// refresh waits in the queue one row per scope, the backoffice reads it as pending, and a retry
// after the site comes back succeeds and closes the row.
describe('signed site refresh queue on Postgres (002/FR-024, 003/FR-029)', () => {
  let database: Sequelize;
  let now: Date;
  let site: SiteDouble;
  let refresh: SiteRefresh;
  let queue: PostgresSiteRefreshQueue;
  let sweepQueue: PostgresSiteRefreshQueue;
  let catalog: CatalogEditor;
  let editorial: EditorialDesk;
  let legal: LegalDocuments;

  beforeEach(async () => {
    database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    await database.query(
      `INSERT INTO operators (id, email, password_hash, roles) VALUES
       (:editor, 'editor@example.com', 'x', ARRAY['catalog editor']),
       (:admin, 'admin@example.com', 'x', ARRAY['super admin'])`,
      { replacements: { editor: editor.operatorId, admin: admin.operatorId } },
    );
    now = new Date('2026-12-12T10:00:00Z');
    const ids = new UuidSource();
    const clock = { now: () => now };
    site = new SiteDouble();
    queue = new PostgresSiteRefreshQueue(database, 'app_operator', ids);
    sweepQueue = new PostgresSiteRefreshQueue(database, 'app_job', ids);
    refresh = new SiteRefresh(queue, site, clock);
    const audit = new PostgresAuditStore(database);
    catalog = new CatalogEditor(new PostgresCatalogStore(database), clock, ids, refresh);
    editorial = new EditorialDesk({
      store: new PostgresEditorialStore(database),
      ids,
      clock,
      saveAudit: (row) => audit.audit(row),
      site: refresh,
    });
    legal = new LegalDocuments({
      store: new PostgresLegalDocumentStore(database),
      clock,
      saveAudit: (row) => audit.audit(row),
      site: refresh,
    });
  }, 60_000);

  afterEach(async () => {
    await database.close();
  });

  const publishProduct = async () => {
    const category = await catalog.createCategory(editor, {
      slug: 'recuperacao', nameEn: 'Recovery', namePt: 'Recuperação', color: '#22c55e',
    });
    if (category.status !== 'ok') throw new Error('expected a category');
    const created = await catalog.create(editor, {
      slug: 'bpc-157',
      name: 'BPC-157',
      type: 'peptide',
      categoryId: category.value.id,
      facts,
      texts: { summary: { pt: 'Resumo', en: 'Summary' } },
    });
    if (created.status !== 'ok') throw new Error('expected a product');
    return created.value.id;
  };

  it('keeps the product published, queues one pending row per scope, and clears it on retry', async () => {
    const id = await publishProduct();
    site.up = false;

    const published = await catalog.publish(editor, id);
    expect(published).toMatchObject({ status: 'ok', siteRefresh: 'pending' });
    expect(await catalog.publish(editor, id)).toMatchObject({ status: 'ok', siteRefresh: 'pending' });
    if (published.status === 'ok') {
      expect(published.value.lifecycle).toBe('published');
    }

    // The backoffice status read stays pending until a retry succeeds.
    await expect(refresh.status()).resolves.toMatchObject({ scope: 'catalog', status: 'pending', attempts: 2 });
    await expect(new SiteRefresh(sweepQueue, site, { now: () => now }).sweep())
      .resolves.toEqual({ affected: 0, failures: 1 });
    await expect(refresh.status()).resolves.toMatchObject({ scope: 'catalog', status: 'pending', attempts: 3 });

    site.up = true;
    await expect(new SiteRefresh(sweepQueue, site, { now: () => now }).sweep())
      .resolves.toEqual({ affected: 1, failures: 0 });
    await expect(refresh.status()).resolves.toMatchObject({ scope: 'catalog', status: 'succeeded' });

    // A confirmed write after recovery queues nothing.
    await expect(catalog.archive(editor, id)).resolves.toMatchObject({ status: 'ok', siteRefresh: 'confirmed' });
  });

  it('arms the editorial scope when the site is stopped and confirms after recovery', async () => {
    site.up = false;
    const created = await editorial.create(editor, 'term', {
      slug: 'bpc-157',
      fields: {
        termPt: 'BPC-157', termEn: 'BPC-157', definitionPt: 'Definição', definitionEn: 'Definition',
      },
    });
    if (created.status !== 'ok') throw new Error('expected a term');

    const published = await editorial.publish(editor, 'term', created.entry.id);
    expect(published).toMatchObject({ status: 'ok', siteRefresh: 'pending' });
    await expect(refresh.status()).resolves.toMatchObject({ scope: 'editorial:term', status: 'pending' });

    site.up = true;
    await expect(refresh.sweep()).resolves.toEqual({ affected: 1, failures: 0 });
    await expect(editorial.withdraw(editor, 'term', created.entry.id))
      .resolves.toMatchObject({ status: 'ok', siteRefresh: 'confirmed' });
  });

  it('arms the legal scope the same way', async () => {
    site.up = false;
    await expect(legal.publish(admin, 'terms', {
      bodyPt: 'Versão portuguesa com mais de vinte caracteres',
      bodyEn: 'English version with more than twenty characters',
      changeNote: null,
    })).resolves.toMatchObject({ status: 'ok', siteRefresh: 'pending' });
    await expect(refresh.status()).resolves.toMatchObject({ scope: 'legal:terms', status: 'pending' });
  });

  it('writes with the site up read as confirmed with an empty queue', async () => {
    const id = await publishProduct();
    await expect(catalog.publish(editor, id)).resolves.toMatchObject({ status: 'ok', siteRefresh: 'confirmed' });
    expect(await refresh.status()).toBeNull();
  });

  it('keeps the caller and the site on one signature contract', () => {
    const body = JSON.stringify({ tags: ['catalog'] });
    const timestamp = '1700000000';
    const signature = HttpSiteCaller.sign('rotation-secret-00000000000000000001', timestamp, body);
    expect(HttpSiteCaller.verify(['rotation-secret-00000000000000000001'], timestamp, body, signature)).toBe(true);
    expect(HttpSiteCaller.verify(['rotation-secret-00000000000000000002'], timestamp, body, signature)).toBe(false);
  });
});

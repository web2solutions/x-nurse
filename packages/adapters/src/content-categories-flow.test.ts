import { randomUUID } from 'node:crypto';
import { ContentCategories, type OperatorContext } from '@x-nurse/application';
import type { Sequelize } from 'sequelize';
import {
  afterEach, beforeEach, describe, expect, it,
} from 'bun:test';
import { dryRunDatabase } from './dry-run-database';
import { migrateUp, migrationsDirectory } from './migrate';
import PostgresAuditStore from './postgres-audit-store';
import PostgresContentCategoryStore from './postgres-content-category-store';
import UuidSource from './uuid-source';

const editor: OperatorContext = {
  operatorId: '00000000-0000-4000-8000-0000000000ed', roles: ['catalog editor'], origin: 'test',
};
const support: OperatorContext = { ...editor, roles: ['support'] };

// 003/FR-027 (AC-027.1) on a real Postgres engine: editors keep product categories (with a
// color) and guide categories (without); a category a product uses is never deleted.
describe('content categories on Postgres (003/FR-027)', () => {
  let database: Sequelize;
  let categories: ContentCategories;

  beforeEach(async () => {
    database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    const audit = new PostgresAuditStore(database);
    categories = new ContentCategories({
      store: new PostgresContentCategoryStore(database),
      ids: new UuidSource(),
      clock: { now: () => new Date('2026-12-11T10:00:00Z') },
      saveAudit: (row) => audit.audit(row),
    });
  }, 60_000);

  afterEach(async () => {
    await database.close();
  });

  it('creates, renames, and refuses to delete a category in use (AC-027.1)', async () => {
    const made = await categories.create(editor, 'product', {
      slug: 'recuperacao', nameEn: ' Recovery ', namePt: 'Recuperação', color: '#4265f9',
    });
    expect(made).toMatchObject({
      status: 'ok', category: { nameEn: 'Recovery', color: '#4265f9', usage: 0 },
    });
    if (made.status !== 'ok') return;
    await expect(categories.create(editor, 'product', {
      slug: 'recuperacao', nameEn: 'X', namePt: 'X', color: null,
    })).resolves.toEqual({ status: 'conflict', code: 'slug_taken' });

    await database.query(
      `INSERT INTO products (id, slug, name, type, category_id, lifecycle)
       VALUES (:id, 'bpc-157', 'BPC-157', 'peptide', :category, 'draft')`,
      { replacements: { id: randomUUID(), category: made.category.id } },
    );
    const listed = await categories.list(support, 'product');
    // The migration seeds the `compounded` category of group products (0019 item 17);
    // the usage assertion targets the category this test created.
    expect(listed.status === 'ok'
      && listed.categories.find((entry) => entry.id === made.category.id)?.usage).toBe(1);
    await expect(categories.remove(editor, 'product', made.category.id))
      .resolves.toEqual({ status: 'conflict', code: 'category_in_use' });

    const renamed = await categories.update(editor, 'product', made.category.id, {
      slug: 'recuperacao-tecidual', nameEn: 'Tissue recovery', namePt: 'Recuperação tecidual', color: null,
    });
    expect(renamed).toMatchObject({ status: 'ok', category: { slug: 'recuperacao-tecidual', color: null } });
  });

  it('keeps guide categories without a color and deletes an unused one', async () => {
    const guide = await categories.create(editor, 'guide', {
      slug: 'preparo', nameEn: 'Preparation', namePt: 'Preparo', color: '#000000',
    });
    expect(guide).toMatchObject({ status: 'ok', category: { kind: 'guide', color: null } });
    if (guide.status !== 'ok') return;
    const other = await categories.create(editor, 'guide', {
      slug: 'evidencia', nameEn: 'Evidence', namePt: 'Evidência', color: null,
    });
    expect(other.status).toBe('ok');
    await expect(categories.update(editor, 'guide', guide.category.id, {
      slug: 'evidencia', nameEn: 'A', namePt: 'A', color: null,
    })).resolves.toEqual({ status: 'conflict', code: 'slug_taken' });
    await expect(categories.remove(editor, 'guide', guide.category.id))
      .resolves.toEqual({ status: 'ok', id: guide.category.id });
    await expect(categories.remove(editor, 'guide', guide.category.id)).resolves.toEqual({ status: 'not_found' });
    await expect(categories.update(editor, 'guide', guide.category.id, {
      slug: 'nova', nameEn: 'A', namePt: 'A', color: null,
    })).resolves.toEqual({ status: 'not_found' });
  });

  it('lets support read and refuses its writes', async () => {
    await expect(categories.list(support, 'guide')).resolves.toEqual({ status: 'ok', categories: [] });
    const fields = {
      slug: 'x', nameEn: 'X', namePt: 'X', color: null,
    };
    await expect(categories.create(support, 'guide', fields)).resolves.toEqual({ status: 'denied' });
    await expect(categories.update(support, 'guide', randomUUID(), fields)).resolves.toEqual({ status: 'denied' });
    await expect(categories.remove(support, 'guide', randomUUID())).resolves.toEqual({ status: 'denied' });
    await expect(categories.list({ ...support, roles: ['affiliate finance'] }, 'guide'))
      .resolves.toEqual({ status: 'denied' });
  });
});

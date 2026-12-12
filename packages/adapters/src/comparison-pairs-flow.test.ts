import { randomUUID } from 'node:crypto';
import { ComparisonPairs, type OperatorContext } from '@x-nurse/application';
import type { Sequelize } from 'sequelize';
import {
  afterEach, beforeEach, describe, expect, it,
} from 'bun:test';
import { dryRunDatabase } from './dry-run-database';
import { migrateUp, migrationsDirectory } from './migrate';
import PostgresAuditStore from './postgres-audit-store';
import PostgresComparisonPairStore from './postgres-comparison-pair-store';
import UuidSource from './uuid-source';

const editor: OperatorContext = {
  operatorId: '00000000-0000-4000-8000-0000000000ed', roles: ['catalog editor'], origin: 'test',
};

// 003/FR-028 (AC-028.1) on a real Postgres engine: six pairs per category at most, both
// products published and of the category, each pair once; the public sees published pairs.
describe('comparison pairs on Postgres (003/FR-028)', () => {
  let database: Sequelize;
  let pairs: ComparisonPairs;
  let category: string;
  let products: string[];

  beforeEach(async () => {
    database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    await database.query(
      `INSERT INTO operators (id, email, password_hash, roles)
       VALUES (:id, 'editor@example.com', 'x', ARRAY['catalog editor'])`,
      { replacements: { id: editor.operatorId } },
    );
    category = randomUUID();
    await database.query(
      `INSERT INTO product_categories (id, slug, name_en, name_pt)
       VALUES (:category, 'peptideos', 'Peptides', 'Peptídeos'),
              (:other, 'outros', 'Other', 'Outros')`,
      { replacements: { category, other: randomUUID() } },
    );
    products = Array.from({ length: 6 }, () => randomUUID());
    await products.reduce(async (previous, id, index) => {
      await previous;
      await database.query(
        `INSERT INTO products (id, slug, name, type, category_id, lifecycle)
         VALUES (:id, :slug, :name, 'peptide', :category, :lifecycle)`,
        {
          replacements: {
            id, slug: `p-${index}`, name: `P${index}`, category, lifecycle: index === 5 ? 'draft' : 'published',
          },
        },
      );
    }, Promise.resolve());
    const audit = new PostgresAuditStore(database);
    pairs = new ComparisonPairs({
      store: new PostgresComparisonPairStore(database),
      ids: new UuidSource(),
      clock: { now: () => new Date('2026-12-11T10:00:00Z') },
      saveAudit: (row) => audit.audit(row),
    });
  }, 60_000);

  afterEach(async () => {
    await database.close();
  });

  it('refuses a seventh pair, a repeat, a draft product, and the same product (AC-028.1)', async () => {
    const p = products as [string, string, string, string, string, string];
    const six: [string, string][] = [
      [p[0], p[1]], [p[0], p[2]], [p[0], p[3]], [p[1], p[2]], [p[1], p[3]], [p[2], p[3]],
    ];
    await six.reduce(async (previous, pair) => {
      await previous;
      expect((await pairs.add(editor, category, pair)).status).toBe('ok');
    }, Promise.resolve());
    await expect(pairs.add(editor, category, [p[1], p[0]])).resolves.toEqual({ status: 'conflict', code: 'pair_exists' });
    await expect(pairs.add(editor, category, [p[0], p[4]])).resolves.toEqual({ status: 'conflict', code: 'pair_limit' });
    await expect(pairs.add(editor, category, [p[0], p[5]])).resolves.toEqual({ status: 'conflict', code: 'not_eligible' });
    await expect(pairs.add(editor, category, [p[0], p[0]])).resolves.toEqual({ status: 'conflict', code: 'same_product' });
    await expect(pairs.add(editor, randomUUID(), [p[0], p[1]])).resolves.toEqual({ status: 'not_found' });

    const listed = await pairs.list(editor, category);
    expect(listed.status === 'ok' && listed.pairs).toHaveLength(6);
    const kept = listed.status === 'ok'
      ? listed.pairs.find((pair) => pair.first.id !== p[3] && pair.second.id !== p[3])
      : null;
    const removed = await pairs.remove(editor, category, kept!.id);
    expect(removed.status === 'ok' && removed.pairs).toHaveLength(5);
    await expect(pairs.remove(editor, category, kept!.id)).resolves.toEqual({ status: 'not_found' });

    await database.query("UPDATE products SET lifecycle = 'archived' WHERE id = :id", { replacements: { id: p[3] } });
    const shown = await pairs.visible('peptideos');
    expect(shown.every((pair) => pair.first.id !== p[3] && pair.second.id !== p[3])).toBe(true);
    expect(shown).toHaveLength(2);
  });

  it('lets support read and refuses its writes', async () => {
    const support = { ...editor, roles: ['support'] };
    await expect(pairs.list(support, category)).resolves.toEqual({ status: 'ok', pairs: [] });
    await expect(pairs.add(support, category, [products[0]!, products[1]!])).resolves.toEqual({ status: 'denied' });
    await expect(pairs.remove(support, category, randomUUID())).resolves.toEqual({ status: 'denied' });
    await expect(pairs.list({ ...support, roles: ['affiliate finance'] }, category)).resolves.toEqual({ status: 'denied' });
  });
});

import {
  CatalogEditor, GroupProducts, type CustomerContext, type OperatorContext,
} from '@x-nurse/application';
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

const anaGroup = '00000000-0000-4000-8000-00000000000a';
const biaGroup = '00000000-0000-4000-8000-00000000000b';

const customer = (groupId: string): CustomerContext => ({
  accountId: 'account-1',
  groupId,
  timeZone: 'UTC',
  confirmationMode: 'manual',
  memberId: 'member-1',
  role: 'owner',
});

/**
 * Group-created compounded products on Postgres (001/FR-006, AC-006.1; decision 0019 item 17;
 * XNU-174): the group creates, only the group sees, the catalog editor reviews with who and
 * when recorded, and a public product reaches the public catalog only after publish.
 */
describe('group products on Postgres (XNU-174, 001/FR-006, decision 0019 item 17)', () => {
  let database: Sequelize;
  let store: PostgresCatalogStore;
  let catalog: CatalogEditor;
  let groups: GroupProducts;
  let now: Date;

  beforeEach(async () => {
    database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    await database.query(
      `INSERT INTO operators (id, email, password_hash, roles)
       VALUES (:id, 'editor@example.com', 'x', ARRAY['catalog editor'])`,
      { replacements: { id: editor.operatorId } },
    );
    await database.query(
      'INSERT INTO groups (id, group_id) VALUES (:ana, :ana), (:bia, :bia)',
      { replacements: { ana: anaGroup, bia: biaGroup } },
    );
    now = new Date('2026-12-16T10:00:00.000Z');
    store = new PostgresCatalogStore(database);
    catalog = new CatalogEditor(store, { now: () => now }, new UuidSource());
    groups = new GroupProducts(store.groupView(), { now: () => now }, new UuidSource());
  }, 60_000);

  afterEach(async () => {
    await database.close();
  });

  const createFormula = () => groups.create(customer(anaGroup), {
    name: 'Recovery Mix',
    components: [
      { name: 'BPC-157', quantity: 5, unit: 'mg' },
      { name: 'TB-500', quantity: 2.5, unit: 'mg' },
    ],
  });

  it('joins the household catalog with its composition, hidden from another group (AC-006.1)', async () => {
    const created = await createFormula();
    expect(created.status).toBe('ok');
    if (created.status !== 'ok') throw new Error('expected the product');
    const product = created.value;
    expect(product.compounded).toBe(true);
    expect(product.visibility).toBe('group');
    expect(product.creatorGroupId).toBe(anaGroup);
    expect(product.reviewedBy).toBeNull();
    expect(product.slug).toMatch(/^recovery-mix-f[0-9a-f]{8}$/u);
    expect(product.components).toEqual([
      { name: 'BPC-157', quantity: 5, unit: 'mg' },
      { name: 'TB-500', quantity: 2.5, unit: 'mg' },
    ]);

    const household = await groups.household(customer(anaGroup));
    expect(household.map((entry) => entry.id)).toContain(product.id);
    const own = household.find((entry) => entry.id === product.id);
    expect(own?.components).toHaveLength(2);

    // Another group's household catalog does not have it (T-007), nor does the public one.
    const other = await groups.household(customer(biaGroup));
    expect(other.map((entry) => entry.id)).not.toContain(product.id);
    expect(await store.publicView().publishedProduct(product.slug)).toBeNull();
  });

  it('reviews with who and when recorded, and publishes only after the decision', async () => {
    const created = await createFormula();
    if (created.status !== 'ok') throw new Error('expected the product');
    const product = created.value;

    // A wrong role is denied before any data moves.
    expect(await catalog.reviewGroupProduct(finance, product.id, 'public')).toEqual({
      status: 'denied',
    });
    expect((await catalog.groupProductsForReview(finance)).status).toBe('denied');

    // The review queue shows the new group product.
    const queue = await catalog.groupProductsForReview(editor);
    expect(queue.status).toBe('ok');
    if (queue.status !== 'ok') throw new Error('expected the queue');
    expect(queue.value.map((entry) => entry.id)).toEqual([product.id]);

    // A public product keeps out of the public catalog until it is published.
    const reviewed = await catalog.reviewGroupProduct(editor, product.id, 'public');
    expect(reviewed.status).toBe('ok');
    if (reviewed.status !== 'ok') throw new Error('expected the review');
    expect(reviewed.value.visibility).toBe('public');
    expect(reviewed.value.reviewedBy).toBe(editor.operatorId);
    expect(reviewed.value.reviewedAt).toEqual(now);
    expect((await catalog.groupProductsForReview(editor))
      .status === 'ok' && (await store.groupProductsForReview()).length === 0).toBe(true);
    expect(await store.publicView().publishedProduct(product.slug)).toBeNull();

    // The editor completes the required texts and publishes; now everyone sees it.
    const category = (await store.categories()).find((entry) => entry.slug === 'compounded');
    if (!category) throw new Error('expected the compounded category');
    const updated = await catalog.update(editor, product.id, {
      slug: product.slug,
      name: product.name,
      type: product.type,
      categoryId: category.id,
      facts: product.facts,
      texts: { summary: { pt: 'Mistura da casa.', en: 'Household mix.' } },
    });
    expect(updated.status).toBe('ok');
    const published = await catalog.publish(editor, product.id);
    expect(published.status).toBe('ok');
    const visible = await store.publicView().publishedProduct(product.slug);
    expect(visible?.id).toBe(product.id);
    expect(visible?.components).toHaveLength(2);
    const other = await groups.household(customer(biaGroup));
    expect(other.map((entry) => entry.id)).toContain(product.id);
  });

  it('keeps a reviewed product private when the editor decides so', async () => {
    const created = await createFormula();
    if (created.status !== 'ok') throw new Error('expected the product');
    const product = created.value;

    const reviewed = await catalog.reviewGroupProduct(editor, product.id, 'group');
    expect(reviewed.status).toBe('ok');
    if (reviewed.status !== 'ok') throw new Error('expected the review');
    expect(reviewed.value.visibility).toBe('group');
    expect(reviewed.value.reviewedBy).toBe(editor.operatorId);
    expect(await store.groupProductsForReview()).toEqual([]);

    // Still only the creator group sees it, even though it was reviewed.
    const other = await groups.household(customer(biaGroup));
    expect(other.map((entry) => entry.id)).not.toContain(product.id);
    expect(await store.publicView().publishedProduct(product.slug)).toBeNull();
  });

  it('refuses the review of a product that is not compounded', async () => {
    const category = (await store.categories()).find((entry) => entry.slug === 'compounded');
    if (!category) throw new Error('expected the compounded category');
    const created = await catalog.create(editor, {
      slug: 'plain-product',
      name: 'Plain product',
      type: 'peptide',
      categoryId: category.id,
      facts: {
        evidenceGrade: null,
        safetyGrade: null,
        regulatoryStatus: null,
        halfLife: null,
        vialSize: null,
        commonDose: null,
        primaryRoute: null,
        storageTemperature: null,
        needsRefrigeration: false,
        sealedShelfDays: null,
        reconstitutedShelfDays: null,
      },
      texts: {},
    });
    expect(created.status).toBe('ok');
    if (created.status !== 'ok') throw new Error('expected the product');
    expect(created.value.compounded).toBe(false);
    expect(created.value.visibility).toBe('public');
    expect(await catalog.reviewGroupProduct(editor, created.value.id, 'group')).toEqual({
      status: 'not_found',
    });
  });

  it('maps a slug collision to slug_taken', async () => {
    const view = store.groupView();
    const at = new Date('2026-12-16T10:00:00.000Z');
    const product = {
      id: '00000000-0000-4000-8000-0000000000c1',
      slug: 'taken-slug',
      name: 'First',
      createdAt: at,
    };
    expect(await view.createCompounded(anaGroup, product, [
      { name: 'A', quantity: 1, unit: 'mg' },
    ])).toBe('created');
    expect(await view.createCompounded(biaGroup, {
      ...product,
      id: '00000000-0000-4000-8000-0000000000c2',
    }, [{ name: 'A', quantity: 1, unit: 'mg' }])).toBe('slug_taken');
  });
});

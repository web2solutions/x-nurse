import {
  CatalogEditor, InventoryKeeper, type CustomerContext, type OperatorContext, type ProductDraft,
} from '@x-nurse/application';
import type { Sequelize } from 'sequelize';
import {
  afterEach, beforeEach, describe, expect, it,
} from 'bun:test';
import { dryRunDatabase } from './dry-run-database';
import HealthFieldVault from './health-field-vault';
import { migrateUp, migrationsDirectory } from './migrate';
import PostgresCatalogStore from './postgres-catalog-store';
import PostgresInventoryStore from './postgres-inventory-store';
import PostgresScheduleStore from './postgres-schedule-store';
import UuidSource from './uuid-source';

const editor: OperatorContext = {
  operatorId: '00000000-0000-4000-8000-0000000000e1', roles: ['catalog editor'], origin: 'test',
};
const home: CustomerContext = {
  accountId: '00000000-0000-4000-8000-00000000000a',
  groupId: '11111111-1111-4111-8111-111111111111',
  timeZone: 'America/Sao_Paulo',
  confirmationMode: 'manual',
  memberId: '00000000-0000-4000-8000-0000000000b1',
  role: 'owner',
};
const other: CustomerContext = {
  ...home,
  groupId: '22222222-2222-4222-8222-222222222222',
  memberId: '00000000-0000-4000-8000-0000000000b2',
};

const vault = () => new HealthFieldVault({ k1: Buffer.alloc(32, 9) });

describe('inventory on Postgres (XNU-81, 001/FR-007..FR-009, FR-020, FR-046)', () => {
  let database: Sequelize;
  let inventory: InventoryKeeper;
  let now: Date;

  beforeEach(async () => {
    database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    // The publications FK expects the publishing operator to exist (003/FR-009).
    await database.query(
      `INSERT INTO operators (id, email, password_hash, roles)
       VALUES (:id, 'editor@example.com', 'x', ARRAY['catalog editor'])`,
      { replacements: { id: editor.operatorId } },
    );
    // The group and owner member rows sign-up writes, inserted by the migration owner (0011).
    await [home, other].reduce(async (previous, customer) => {
      await previous;
      await database.query(
        `INSERT INTO groups (id, group_id, time_zone) VALUES (:groupId, :groupId, :timeZone);
         INSERT INTO members (id, group_id, name, role) VALUES (:memberId, :groupId, 'casa', 'owner')`,
        { replacements: customer },
      );
    }, Promise.resolve());
    // 02:30 UTC is still the previous day in São Paulo: the local day must win.
    now = new Date('2026-12-08T02:30:00Z');
    const catalogStore = new PostgresCatalogStore(database);
    const catalog = new CatalogEditor(catalogStore, { now: () => now }, new UuidSource());
    const category = await catalog.createCategory(editor, {
      slug: 'recuperacao', nameEn: 'Recovery', namePt: 'Recuperação', color: null,
    });
    if (category.status !== 'ok') throw new Error('expected a category');
    const draft: ProductDraft = {
      slug: 'bpc-157',
      name: 'BPC-157',
      type: 'peptide',
      categoryId: category.value.id,
      facts: {
        evidenceGrade: null,
        safetyGrade: null,
        regulatoryStatus: null,
        halfLife: null,
        vialSize: null,
        commonDose: null,
        primaryRoute: null,
        storageTemperature: null,
        needsRefrigeration: true,
        sealedShelfDays: 365,
        reconstitutedShelfDays: 60,
      },
      texts: { summary: { pt: 'Resumo', en: 'Summary' } },
    };
    const product = await catalog.create(editor, draft);
    if (product.status !== 'ok') throw new Error('expected a product');
    await catalog.publish(editor, product.value.id);
    await catalog.create(editor, { ...draft, slug: 'draft-only' });
    const inventoryStore = new PostgresInventoryStore(database);
    inventory = new InventoryKeeper(
      inventoryStore,
      catalogStore.publicView(),
      { now: () => now },
      new UuidSource(),
      new PostgresScheduleStore(database, vault()),
    );
  }, 60_000);

  afterEach(async () => {
    await database.close();
  });

  it('AC-008.1 reconstitutes 10 mg with 2 ml: in use, 5 mg/ml, expiry plus 60 days, a zero entry', async () => {
    const added = await inventory.add(home, {
      productSlug: 'bpc-157', quantityMode: 'mass', totalMg: 10, needsReconstitution: true, batch: ' L1 ',
    });
    if (added.status !== 'ok') throw new Error('expected an item');
    expect(added.value).toMatchObject({
      productName: 'BPC-157', state: 'sealed', totalMg: 10, remainingMg: 10, expiresOn: '2027-12-07', batch: 'L1',
    });

    const done = await inventory.reconstitute(home, added.value.id, { volumeMl: 2 });
    expect(done).toMatchObject({
      status: 'ok',
      value: {
        state: 'in_use', concentrationMgPerMl: 5, reconstitutedOn: '2026-12-07', expiresOn: '2027-02-05', remainingMg: 10,
      },
    });
    const [entries] = await database.query('SELECT quantity::float AS quantity, kind FROM usage_logs');
    expect(entries).toEqual([{ quantity: 0, kind: 'reconstitution' }]);
    await expect(inventory.reconstitute(home, added.value.id, { volumeMl: 2 }))
      .resolves.toEqual({ status: 'refused', code: 'not_sealed' });
  });

  it('AC-020.1 AC-046.1 derives the remaining from the entries, then AC-009.1 archives the item', async () => {
    const added = await inventory.add(home, {
      productSlug: 'bpc-157', quantityMode: 'mass', totalMg: 10, needsReconstitution: true,
    });
    if (added.status !== 'ok') throw new Error('expected an item');
    const { id } = added.value;
    await expect(inventory.use(home, id, 1)).resolves.toEqual({ status: 'refused', code: 'not_in_use' });
    await inventory.reconstitute(home, id, { volumeMl: 2, day: '2026-12-01' });
    await inventory.use(home, id, 0.25);
    const used = await inventory.use(home, id, 0.75);
    expect(used).toMatchObject({ value: { remainingMg: 9, reconstitutedOn: '2026-12-01', expiresOn: '2027-01-30' } });
    await expect(inventory.use(home, id, 9.5)).resolves.toEqual({ status: 'refused', code: 'amount_over_remaining' });
    await expect(inventory.use(home, id, 0)).resolves.toEqual({ status: 'refused', code: 'quantity_invalid' });

    await expect(inventory.finish(home, id)).resolves.toMatchObject({ value: { state: 'empty', finishedAt: now } });
    await expect(inventory.list(home, false)).resolves.toEqual([]);
    await expect(inventory.list(home, true)).resolves.toMatchObject([{ id, remainingMg: 9 }]);
    await expect(inventory.finish(home, id)).resolves.toEqual({ status: 'refused', code: 'already_finished' });
    const [entries] = await database.query('SELECT count(*)::int AS n FROM usage_logs');
    expect(entries).toEqual([{ n: 3 }]);
  });

  it('FR-009 edits the nickname and batch, then discards the item into the archive with its history', async () => {
    const added = await inventory.add(home, {
      productSlug: 'bpc-157', quantityMode: 'mass', totalMg: 10, needsReconstitution: true,
    });
    if (added.status !== 'ok') throw new Error('expected an item');
    const { id } = added.value;
    await inventory.reconstitute(home, id, { volumeMl: 2 });
    await inventory.use(home, id, 1);
    await expect(inventory.edit(home, id, { nickname: '  Frasco A ', batch: ' ' }))
      .resolves.toMatchObject({ value: { nickname: 'Frasco A', batch: null, remainingMg: 9 } });
    await expect(inventory.edit(other, id, { nickname: 'x' })).resolves.toEqual({ status: 'not_found' });
    await expect(inventory.discard(other, id)).resolves.toEqual({ status: 'not_found' });

    await expect(inventory.discard(home, id))
      .resolves.toMatchObject({ value: { state: 'discarded', finishedAt: now, remainingMg: 9 } });
    await expect(inventory.list(home, false)).resolves.toEqual([]);
    await expect(inventory.list(home, true)).resolves.toMatchObject([{ id, state: 'discarded' }]);
    await expect(inventory.discard(home, id)).resolves.toEqual({ status: 'refused', code: 'already_finished' });
    await expect(inventory.edit(home, id, { batch: 'L1' }))
      .resolves.toEqual({ status: 'refused', code: 'already_finished' });
    const [entries] = await database.query('SELECT count(*)::int AS n FROM usage_logs');
    expect(entries).toEqual([{ n: 2 }]);
  });

  it('AC-046.1 the database refuses an entry that passes the total, even from a stale read', async () => {
    const added = await inventory.add(home, {
      productSlug: 'bpc-157', quantityMode: 'mass', totalMg: 10, needsReconstitution: true,
    });
    if (added.status !== 'ok') throw new Error('expected an item');
    const { id } = added.value;
    await inventory.reconstitute(home, id, { volumeMl: 2 });
    await inventory.use(home, id, 6);
    // A second writer that read 10 mg remaining before the first use committed: the trigger,
    // which locks the item row, refuses its entry and the store saves nothing.
    const store = new PostgresInventoryStore(database);
    const entry = {
      id: '33333333-3333-4333-8333-333333333333', itemId: id, quantityMg: 6, kind: 'ad_hoc', at: now,
    } as const;
    await expect(store.change(home.groupId, id, { state: 'in_use' }, [entry])).resolves.toBe(false);
    await expect(store.change(home.groupId, id, { state: 'in_use' }, [{ ...entry, quantityMg: 4 }]))
      .resolves.toBe(true);
    await expect(store.item(home.groupId, id)).resolves.toMatchObject({ remainingMg: 0 });
    await expect(store.change(home.groupId, id, { state: 'in_use' }, [{ ...entry, id: 'not-a-uuid' }]))
      .rejects.toThrow();
  });

  it('AC-007.1 records a liquid item as concentration times volume, then AC-008.2 opens it without reconstitution', async () => {
    const added = await inventory.add(home, {
      productSlug: 'bpc-157', quantityMode: 'liquid', concentrationMgPerMl: 2.5, volumeMl: 4, needsReconstitution: true,
    });
    if (added.status !== 'ok') throw new Error('expected an item');
    expect(added.value).toMatchObject({
      totalMg: 10, needsReconstitution: false, concentrationMgPerMl: 2.5, state: 'sealed',
    });
    await expect(inventory.reconstitute(home, added.value.id, { volumeMl: 2 }))
      .resolves.toEqual({ status: 'refused', code: 'reconstitution_not_needed' });
    await expect(inventory.open(home, added.value.id)).resolves.toMatchObject({
      value: { state: 'in_use', expiresOn: '2027-02-05' },
    });
    await expect(inventory.open(home, added.value.id)).resolves.toEqual({ status: 'refused', code: 'not_sealed' });
  });

  it('refuses unpublished products and bad quantities, and keeps each group to its own items', async () => {
    await expect(inventory.add(home, {
      productSlug: 'draft-only', quantityMode: 'mass', totalMg: 10, needsReconstitution: false,
    })).resolves.toEqual({ status: 'refused', code: 'product_missing' });
    await expect(inventory.add(home, {
      productSlug: 'bpc-157', quantityMode: 'mass', totalMg: -1, needsReconstitution: false,
    })).resolves.toEqual({ status: 'refused', code: 'quantity_invalid' });
    await expect(inventory.add(home, {
      productSlug: 'bpc-157', quantityMode: 'liquid', concentrationMgPerMl: 1, needsReconstitution: false,
    })).resolves.toEqual({ status: 'refused', code: 'quantity_invalid' });

    const added = await inventory.add(home, {
      productSlug: 'bpc-157', quantityMode: 'mass', totalMg: 5, needsReconstitution: false,
    });
    if (added.status !== 'ok') throw new Error('expected an item');
    await expect(inventory.reconstitute(home, added.value.id, { volumeMl: 1 }))
      .resolves.toEqual({ status: 'refused', code: 'reconstitution_not_needed' });
    const [cycles] = await database.query(
      'SELECT id FROM protocols WHERE group_id = :groupId',
      { replacements: { groupId: home.groupId } },
    ) as [{ id: string }[], unknown];
    const protocolId = cycles[0]?.id;
    if (!protocolId) throw new Error('expected a cycle');
    const needs = await inventory.add(home, {
      productSlug: 'bpc-157', quantityMode: 'mass', totalMg: 5, needsReconstitution: true, protocolId,
    });
    if (needs.status !== 'ok') throw new Error('expected an item');
    await expect(inventory.open(home, needs.value.id)).resolves.toEqual({ status: 'refused', code: 'reconstitution_needed' });
    await expect(inventory.reconstitute(home, needs.value.id, { volumeMl: 0 }))
      .resolves.toEqual({ status: 'refused', code: 'quantity_invalid' });

    await expect(inventory.list(other, false)).resolves.toEqual([]);
    const missing = { status: 'not_found' } as const;
    await expect(inventory.reconstitute(other, needs.value.id, { volumeMl: 1 }))
      .resolves.toEqual(missing);
    await expect(inventory.open(other, added.value.id)).resolves.toEqual(missing);
    await expect(inventory.use(other, added.value.id, 1)).resolves.toEqual(missing);
    await expect(inventory.finish(other, added.value.id)).resolves.toEqual(missing);
    await expect(inventory.finish(home, 'not-a-uuid')).resolves.toEqual(missing);
  });
});

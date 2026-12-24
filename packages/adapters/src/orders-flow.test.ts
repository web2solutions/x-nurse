import {
  CatalogEditor, OrderDesk, type CustomerContext, type OperatorContext,
} from '@x-nurse/application';
import type { Sequelize } from 'sequelize';
import {
  afterEach, beforeEach, describe, expect, it,
} from 'bun:test';
import { dryRunDatabase } from './dry-run-database';
import { withGroup } from './group-access';
import HealthFieldVault from './health-field-vault';
import { migrateUp, migrationsDirectory } from './migrate';
import PostgresCatalogStore from './postgres-catalog-store';
import PostgresInventoryStore from './postgres-inventory-store';
import PostgresOrderStore from './postgres-order-store';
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

describe('orders and spending on Postgres (012/FR-030..FR-033)', () => {
  let database: Sequelize;
  let desk: OrderDesk;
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
    await [home, other].reduce(async (previous, customer) => {
      await previous;
      await database.query(
        `INSERT INTO groups (id, group_id, time_zone) VALUES (:groupId, :groupId, :timeZone);
         INSERT INTO members (id, group_id, name, role) VALUES (:memberId, :groupId, 'casa', 'owner')`,
        { replacements: customer },
      );
    }, Promise.resolve());
    // 02:30 UTC on 2026-12-08 is Monday 2026-12-07 in São Paulo.
    now = new Date('2026-12-08T02:30:00Z');
    const clock = { now: () => now };
    const catalogStore = new PostgresCatalogStore(database);
    const catalog = new CatalogEditor(catalogStore, clock, new UuidSource());
    const category = await catalog.createCategory(editor, {
      slug: 'c', nameEn: 'C', namePt: 'C', color: null,
    });
    if (category.status !== 'ok') throw new Error('expected a category');
    await ['bpc-157', 'ipamorelin'].reduce(async (previous, slug) => {
      await previous;
      const product = await catalog.create(editor, {
        slug,
        name: slug.toUpperCase(),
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
          needsRefrigeration: false,
          sealedShelfDays: null,
          reconstitutedShelfDays: 30,
        },
        texts: { summary: { pt: 'p', en: 'e' } },
      });
      if (product.status !== 'ok') throw new Error('expected a product');
      await catalog.publish(editor, product.value.id);
    }, Promise.resolve());
    desk = new OrderDesk(
      new PostgresOrderStore(database),
      catalogStore.publicView(),
      new UuidSource(),
      clock,
    );
  }, 60_000);

  afterEach(async () => {
    await database.close();
  });

  it('AC-030.1 AC-030.2 walks the states and receiving lands the items without a cycle', async () => {
    await expect(desk.create(home, {
      orderedOn: '2026-12-07',
      notes: '',
      items: [{
        productSlug: 'sem-slug', quantity: 1, contentMg: 5, costUsd: 10,
      }, {
        productSlug: 'bpc-157', quantity: 2, contentMg: 5, costUsd: 38,
      }],
    })).resolves.toEqual({ status: 'refused', code: 'product_missing' });

    const created = await desk.create(home, {
      orderedOn: '2026-12-07',
      notes: 'primeiro pedido',
      items: [
        {
          productSlug: 'bpc-157', quantity: 2, contentMg: 5, costUsd: 38,
        },
        {
          productSlug: 'ipamorelin', quantity: 1, contentMg: 5, costUsd: 27,
        },
      ],
    });
    if (created.status !== 'ok') throw new Error('expected the order');
    const { id } = created.value;
    expect(created.value).toMatchObject({ state: 'open', notes: 'primeiro pedido' });
    expect(created.value.items).toHaveLength(2);

    // A legacy order missing one product cannot be partially received.
    const line = created.value.items[1]!;
    await database.query('UPDATE purchase_order_items SET product_id = NULL WHERE id = :id', {
      replacements: { id: line.id },
    });
    expect(await desk.setState(home, id, 'receive')).toEqual({
      status: 'refused', code: 'product_missing',
    });
    expect(await new PostgresInventoryStore(database).items(home.groupId, false)).toEqual([]);
    await database.query('UPDATE purchase_order_items SET product_id = :productId WHERE id = :id', {
      replacements: { id: line.id, productId: line.productId },
    });
    await expect(desk.setState(home, id, 'receive')).resolves.toMatchObject({
      status: 'ok', value: { state: 'received' },
    });
    await expect(desk.setState(home, id, 'receive')).resolves.toEqual({
      status: 'refused', code: 'state_unchanged',
    });
    await expect(desk.setState(home, id, 'cancel')).resolves.toEqual({
      status: 'refused', code: 'state_unchanged',
    });
    await expect(desk.setState(other, id, 'ship')).resolves.toEqual({ status: 'not_found' });

    // One arriving item per order item, cross-linked, and no ad-hoc cycle opened.
    const items = await new PostgresInventoryStore(database).items(home.groupId, false);
    expect(items).toHaveLength(2);
    expect(items.map((item) => [item.productName, item.totalMg])).toEqual([
      ['BPC-157', 10],
      ['IPAMORELIN', 5],
    ]);
    const saved = await desk.list(home);
    expect(saved[0]?.items.every((item) => item.inventoryItemId !== null)).toBe(true);
    const scheduleStore = new PostgresScheduleStore(database, vault());
    await expect(scheduleStore.protocols(home.groupId)).resolves.toEqual([]);

    // Ship and cancel walk the remaining transitions.
    const second = await desk.create(home, {
      orderedOn: '2026-12-07',
      notes: '',
      items: [{
        productSlug: 'bpc-157', quantity: 1, contentMg: 5, costUsd: 19,
      }],
    });
    if (second.status !== 'ok') throw new Error('expected the second order');
    await expect(desk.setState(home, second.value.id, 'ship')).resolves.toMatchObject({
      status: 'ok', value: { state: 'in_transit' },
    });
    await expect(desk.setState(home, second.value.id, 'cancel')).resolves.toMatchObject({
      status: 'ok', value: { state: 'cancelled' },
    });
  });

  it('AC-032.1 spending sums non-cancelled orders and inventory costs, converting at the PTAX', async () => {
    const kept = await desk.create(home, {
      orderedOn: '2026-12-07',
      notes: '',
      items: [{
        productSlug: 'bpc-157', quantity: 2, contentMg: 5, costUsd: 38,
      }],
    });
    if (kept.status !== 'ok') throw new Error('expected the order');
    const dropped = await desk.create(home, {
      orderedOn: '2026-12-07',
      notes: '',
      items: [{
        productSlug: 'ipamorelin', quantity: 1, contentMg: 5, costUsd: 100,
      }],
    });
    if (dropped.status !== 'ok') throw new Error('expected the cancelled order');
    await desk.setState(home, dropped.value.id, 'cancel');
    // A stocked item bought outside any order joins the total by its own cost.
    await withGroup(database, home.groupId, async (transaction) => {
      await database.query(
        `INSERT INTO inventory_items (id, group_id, state, product_name, quantity_mode, total_mg,
           needs_reconstitution, cost_usd, created_at)
         VALUES ('55555555-5555-4555-8555-555555555555', :groupId, 'sealed', 'GHK-Cu', 'mass', 50,
           false, 12, :at)`,
        { replacements: { groupId: home.groupId, at: now }, transaction },
      );
    });

    // Without a PTAX row the dollar totals still answer; the reais stay null.
    const withoutRate = await desk.spending(home);
    expect(withoutRate.rate).toBeNull();
    expect(withoutRate.month.usd).toBe(50);
    expect(withoutRate.month.brl).toBeNull();
    expect(withoutRate.year.usd).toBe(50);

    await database.query(
      `INSERT INTO exchange_rates (rate, effective_hour, source, recorded_at)
       VALUES (5.40, '2026-12-08T00:00:00Z', 'automatic', '2026-12-08T00:05:00Z')`,
    );
    const withRate = await desk.spending(home);
    expect(withRate.rate).toMatchObject({ rate: 5.4, source: 'automatic' });
    expect(withRate.month.usd).toBe(50);
    expect(withRate.month.brl).toBe(270);
    expect(withRate.months).toHaveLength(12);
    expect(withRate.months[11]).toEqual({ month: '2026-12', usd: 50, brl: 270 });

    const otherSpending = await desk.spending(other);
    expect(otherSpending.month.usd).toBe(0);
  });
});

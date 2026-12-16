import {
  CatalogEditor, DoseSchedule, InventoryKeeper, SharingDesk, type CustomerContext,
  type OperatorContext,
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
import PostgresSharingStore from './postgres-sharing-store';
import RandomTokens from './random-tokens';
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

describe('protocol links and the calendar token on Postgres (012/FR-040..FR-042)', () => {
  let database: Sequelize;
  let inventory: InventoryKeeper;
  let schedule: DoseSchedule;
  let desk: SharingDesk;
  let now: Date;

  const openCycle = async () => {
    const added = await inventory.add(home, {
      productSlug: 'bpc-157', quantityMode: 'mass', totalMg: 10, needsReconstitution: true,
    });
    if (added.status !== 'ok') throw new Error('expected an item');
    await inventory.reconstitute(home, added.value.id, { volumeMl: 2 });
    const found = (await schedule.protocols(home))
      .find((protocol) => protocol.itemId === added.value.id);
    if (!found) throw new Error('expected a cycle');
    const edited = await schedule.edit(home, found.id, {
      itemId: added.value.id, doseMg: 0.5, frequency: 'daily', times: ['08:00'],
    });
    if (edited.status !== 'ok') throw new Error('expected an edited cycle');
    return edited.value.id;
  };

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
    const product = await catalog.create(editor, {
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
        needsRefrigeration: false,
        sealedShelfDays: null,
        reconstitutedShelfDays: 30,
      },
      texts: { summary: { pt: 'p', en: 'e' } },
    });
    if (product.status !== 'ok') throw new Error('expected a product');
    await catalog.publish(editor, product.value.id);
    const inventoryStore = new PostgresInventoryStore(database);
    const scheduleStore = new PostgresScheduleStore(database, vault());
    const ids = new UuidSource();
    inventory = new InventoryKeeper(
      inventoryStore,
      catalogStore.publicView(),
      clock,
      ids,
      scheduleStore,
    );
    schedule = new DoseSchedule(scheduleStore, inventoryStore, clock, ids, scheduleStore);
    const sharing = new PostgresSharingStore(database);
    desk = new SharingDesk(sharing, sharing, scheduleStore, ids, new RandomTokens(), clock);
  }, 60_000);

  afterEach(async () => {
    await database.close();
  });

  it('AC-040.1 a protocol link opens a read-only public view and dies when revoked', async () => {
    const id = await openCycle();
    const link = await desk.shareProtocol(home, id);
    if (!link) throw new Error('expected a link');
    expect(link).toMatchObject({ protocolId: id, protocolName: 'BPC-157', active: true });

    // Sharing again keeps the same active link.
    const again = await desk.shareProtocol(home, id);
    expect(again?.token).toBe(link.token);

    const view = await desk.publicProtocol(link.token);
    expect(view).toMatchObject({
      name: 'BPC-157',
      substance: {
        product: 'BPC-157', doseMg: 0.5, frequency: 'daily', times: ['08:00'],
      },
      startedOn: '2026-12-07',
    });
    // FR-040/NFR-002: free text (description, notes) never leaves the session.
    expect(view).not.toHaveProperty('description');
    await expect(desk.publicProtocol('no-such-token')).resolves.toBeNull();

    // Another group never sees the link, and cannot share what it does not own.
    await expect(desk.view(other)).resolves.toEqual({ links: [], calendar: null });
    await expect(desk.shareProtocol(other, id)).resolves.toBeNull();

    await expect(desk.revokeLink(home, link.id)).resolves.toBe(true);
    await expect(desk.publicProtocol(link.token)).resolves.toBeNull();
    await expect(desk.revokeLink(home, link.id)).resolves.toBe(false);
  });

  it('AC-041.1 the calendar token shows the next seven days and dies when revoked', async () => {
    await openCycle();
    const calendar = await desk.ensureCalendar(home);
    const days = await desk.publicCalendar(calendar.token);
    if (!days) throw new Error('expected the public calendar');
    expect(days).toHaveLength(7);
    expect(days[0]).toEqual({
      day: '2026-12-07',
      doses: [{
        time: '08:00', substance: 'BPC-157', doseMg: 0.5, member: 'casa',
      }],
    });
    expect(days[6]!.day).toBe('2026-12-13');

    // Regenerating replaces the token; the old one reads as missing.
    const renewed = await desk.ensureCalendar(home);
    expect(renewed.token).not.toBe(calendar.token);
    await expect(desk.publicCalendar(calendar.token)).resolves.toBeNull();
    await expect(desk.publicCalendar(renewed.token)).resolves.toHaveLength(7);

    await expect(desk.revokeCalendar(home)).resolves.toBe(true);
    await expect(desk.publicCalendar(renewed.token)).resolves.toBeNull();
    await expect(desk.view(home)).resolves.toEqual({ links: [], calendar: null });
  });
});

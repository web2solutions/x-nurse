import {
  CatalogEditor, DoseSchedule, InventoryKeeper, ProtocolDesk, type CustomerContext,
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

describe('protocol detail, adherence, and adjustments on Postgres (012/FR-001, FR-003, FR-004)', () => {
  let database: Sequelize;
  let inventory: InventoryKeeper;
  let schedule: DoseSchedule;
  let scheduleStore: PostgresScheduleStore;
  let desk: ProtocolDesk;
  let now: Date;

  const vial = async (slug: string) => {
    const added = await inventory.add(home, {
      productSlug: slug, quantityMode: 'mass', totalMg: 10, needsReconstitution: true,
    });
    if (added.status !== 'ok') throw new Error('expected an item');
    await inventory.reconstitute(home, added.value.id, { volumeMl: 2 });
    return added.value.id;
  };

  const openCycle = async (itemId: string, times: string[]) => {
    const found = (await schedule.protocols(home)).find((protocol) => protocol.itemId === itemId);
    if (!found) throw new Error('expected a cycle');
    const edited = await schedule.edit(home, found.id, {
      itemId, doseMg: 0.5, frequency: 'daily', times,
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
    scheduleStore = new PostgresScheduleStore(database, vault());
    const ids = new UuidSource();
    inventory = new InventoryKeeper(
      inventoryStore,
      catalogStore.publicView(),
      clock,
      ids,
      scheduleStore,
    );
    schedule = new DoseSchedule(scheduleStore, inventoryStore, clock, ids, scheduleStore);
    desk = new ProtocolDesk(scheduleStore, inventoryStore, clock);
  }, 60_000);

  afterEach(async () => {
    await database.close();
  });

  it('AC-001.1 AC-001.2 saves the detail and refuses it once the protocol is completed', async () => {
    const itemId = await vial('bpc-157');
    const id = await openCycle(itemId, ['08:00']);
    const saved = await desk.updateDetail(home, id, {
      description: 'Ciclo de oito semanas.',
      notes: 'Guardar na geladeira.',
      plannedEnd: '2027-02-01',
    });
    expect(saved).toEqual({ status: 'ok', value: null });
    const protocol = await scheduleStore.protocol(home.groupId, id);
    expect(protocol).toMatchObject({
      description: 'Ciclo de oito semanas.',
      notes: 'Guardar na geladeira.',
      plannedEnd: '2027-02-01',
    });

    await expect(desk.updateDetail(other, id, {
      description: 'x', notes: null, plannedEnd: null,
    })).resolves.toEqual({ status: 'not_found' });
    await schedule.setState(home, id, 'completed');
    await expect(desk.updateDetail(home, id, {
      description: 'x', notes: null, plannedEnd: null,
    })).resolves.toEqual({ status: 'refused', code: 'not_editable' });
    await expect(desk.updateDetail(home, 'not-a-uuid', {
      description: 'x', notes: null, plannedEnd: null,
    })).resolves.toEqual({ status: 'not_found' });
  });

  it('AC-003.1 adherence counts the decided doses of the window and estimates the days left', async () => {
    const itemId = await vial('bpc-157');
    const id = await openCycle(itemId, ['08:00']);
    await expect(desk.adherence(home, id)).resolves.toMatchObject({
      status: 'ok',
      value: {
        scheduled: 0, taken: 0, skipped: 0, percentage: 0,
      },
    });

    const { doses } = await schedule.today(home);
    await schedule.confirm(home, doses[0]!.id);
    const adherence = await desk.adherence(home, id);
    expect(adherence).toMatchObject({
      status: 'ok',
      value: {
        scheduled: 1, taken: 1, skipped: 0, percentage: 100,
      },
    });
    // 9,5 mg remaining at 0,5 mg a day lasts nineteen days.
    if (adherence.status !== 'ok') throw new Error('expected adherence');
    expect(adherence.value.daysLeft).toBe(19);
    await expect(desk.adherence(other, id)).resolves.toEqual({ status: 'not_found' });
  });

  it('AC-004.1 a dose or frequency change is recorded as an adjustment with its reason', async () => {
    const itemId = await vial('bpc-157');
    const id = await openCycle(itemId, ['08:00']);
    const before = await desk.adjustments(home, id);

    const edited = await schedule.edit(home, id, {
      itemId,
      doseMg: 1,
      frequency: 'daily',
      times: ['08:00'],
      reason: 'titration_up',
      reasonNote: 'Tolerância boa.',
    });
    expect(edited.status).toBe('ok');
    const adjustments = await desk.adjustments(home, id);
    expect(adjustments).toHaveLength(before.length + 1);
    expect(adjustments.find((row) => row.reason === 'titration_up')).toMatchObject({
      protocolId: id,
      previousDoseMg: 0.5,
      newDoseMg: 1,
      note: 'Tolerância boa.',
      effectiveOn: '2026-12-07',
    });

    // An edit that keeps dose and frequency records nothing.
    const kept = await schedule.edit(home, id, {
      itemId, doseMg: 1, frequency: 'daily', times: ['09:00'],
    });
    expect(kept.status).toBe('ok');
    await expect(desk.adjustments(home, id)).resolves.toHaveLength(before.length + 1);
    await expect(desk.adjustments(other, id)).resolves.toEqual([]);
  });
});

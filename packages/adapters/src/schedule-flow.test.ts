import {
  CatalogEditor, DoseSchedule, InventoryKeeper, type CustomerContext, type OperatorContext,
} from '@x-nurse/application';
import type { Sequelize } from 'sequelize';
import {
  afterEach, beforeEach, describe, expect, it,
} from 'vitest';
import { dryRunDatabase } from './dry-run-database';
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
};
const other: CustomerContext = { ...home, groupId: '22222222-2222-4222-8222-222222222222' };

describe('protocols and doses on Postgres (XNU-81, 001/FR-010..FR-013, FR-018, FR-019)', () => {
  let database: Sequelize;
  let inventory: InventoryKeeper;
  let schedule: DoseSchedule;
  let now: Date;

  /** A reconstituted 10 mg vial of a published product, in use. */
  const vial = async (slug: string) => {
    const added = await inventory.add(home, {
      productSlug: slug, quantityMode: 'mass', totalMg: 10, needsReconstitution: true,
    });
    if (added.status !== 'ok') throw new Error('expected an item');
    await inventory.reconstitute(home, added.value.id, { volumeMl: 2 });
    return added.value.id;
  };

  const remaining = async (id: string) => (
    (await inventory.list(home, false)).find((item) => item.id === id)?.remainingMg
  );

  beforeEach(async () => {
    database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    // 02:30 UTC on 2026-12-08 is Monday 2026-12-07 in São Paulo.
    now = new Date('2026-12-08T02:30:00Z');
    const clock = { now: () => now };
    const catalogStore = new PostgresCatalogStore(database);
    const catalog = new CatalogEditor(catalogStore, clock, new UuidSource());
    const category = await catalog.createCategory(editor, {
      slug: 'c', nameEn: 'C', namePt: 'C', color: null,
    });
    if (category.status !== 'ok') throw new Error('expected a category');
    await ['bpc-157', 'tb-500'].reduce(async (previous, slug) => {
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
    const inventoryStore = new PostgresInventoryStore(database);
    const ids = new UuidSource();
    inventory = new InventoryKeeper(inventoryStore, catalogStore.publicView(), clock, ids);
    schedule = new DoseSchedule(new PostgresScheduleStore(database), inventoryStore, clock, ids);
  }, 60_000);

  afterEach(async () => {
    await database.close();
  });

  it('AC-018.1 AC-019.1 AC-019.2 plans today in the local day, confirms, rejects, and undoes', async () => {
    const itemId = await vial('bpc-157');
    const created = await schedule.create(home, {
      itemId, doseMg: 0.5, frequency: 'daily', times: ['21:00', '08:00', '08:00'],
    });
    expect(created).toMatchObject({ status: 'ok', value: { times: ['08:00', '21:00'], startedOn: '2026-12-07' } });

    const first = await schedule.today(home);
    expect(first.day).toBe('2026-12-07');
    expect(first.doses.map((dose) => [dose.dueTime, dose.state])).toEqual([['08:00', 'pending'], ['21:00', 'pending']]);
    await expect(schedule.today(home)).resolves.toMatchObject({ doses: [{}, {}] });

    const [morning, night] = first.doses;
    await expect(schedule.confirm(home, morning!.id)).resolves.toMatchObject({ value: { state: 'taken' } });
    await expect(inventory.list(home, false)).resolves.toMatchObject([{ remainingMg: 9.5 }]);
    await expect(schedule.confirm(home, morning!.id)).resolves.toEqual({ status: 'refused', code: 'not_pending' });
    await expect(schedule.undo(home, morning!.id)).resolves.toMatchObject({ value: { state: 'pending', usageLogId: null } });
    await expect(inventory.list(home, false)).resolves.toMatchObject([{ remainingMg: 10 }]);
    await expect(schedule.undo(home, morning!.id)).resolves.toEqual({ status: 'refused', code: 'not_decided' });

    await expect(schedule.reject(home, night!.id)).resolves.toMatchObject({ value: { state: 'rejected' } });
    await expect(inventory.list(home, false)).resolves.toMatchObject([{ remainingMg: 10 }]);
    await expect(schedule.reject(home, night!.id)).resolves.toEqual({ status: 'refused', code: 'not_pending' });
    await expect(schedule.undo(home, night!.id)).resolves.toMatchObject({ value: { state: 'pending' } });

    // Another group sees nothing and cannot decide.
    await expect(schedule.today(other)).resolves.toMatchObject({ doses: [] });
    await expect(schedule.confirm(other, morning!.id)).resolves.toEqual({ status: 'not_found' });
    await expect(schedule.reject(other, morning!.id)).resolves.toEqual({ status: 'not_found' });
    await expect(schedule.undo(other, 'not-a-uuid')).resolves.toEqual({ status: 'not_found' });
  });

  it('AC-003.1 AC-003.2 keeps doses pending in manual mode and closes earlier days in assume mode', async () => {
    const assume: CustomerContext = { ...home, confirmationMode: 'assume' };
    const itemId = await vial('bpc-157');
    const lowId = await vial('tb-500');
    await schedule.create(home, {
      itemId, doseMg: 0.5, frequency: 'daily', times: ['08:00', '21:00'],
    });
    await schedule.create(home, {
      itemId: lowId, doseMg: 0.5, frequency: 'daily', times: ['08:00'],
    });
    await inventory.use(home, lowId, 9.8);
    // A dose of the current day never closes, even in assume mode.
    await expect(schedule.today(assume)).resolves.toMatchObject({ earlier: [] });
    await expect(schedule.today(assume)).resolves.toMatchObject({
      doses: [{ state: 'pending' }, { state: 'pending' }, { state: 'pending' }],
    });

    // The next local day: manual mode leaves yesterday's doses and the stock alone.
    now = new Date('2026-12-09T02:30:00Z');
    const manual = await schedule.today(home);
    expect(manual).toMatchObject({ day: '2026-12-08', earlier: [] });
    expect(await remaining(itemId)).toBe(10);

    // Assume mode takes them; the dose that passes the remaining stays pending.
    const closed = await schedule.today(assume);
    const closedRows = closed.earlier
      .map((dose) => [dose.name, dose.dueTime, dose.state, dose.origin]);
    expect(closedRows).toEqual([
      ['BPC-157', '08:00', 'taken', 'automatic'],
      ['BPC-157', '21:00', 'taken', 'automatic'],
    ]);
    expect(await remaining(itemId)).toBe(9);
    expect(await remaining(lowId)).toBeCloseTo(0.2, 9);

    // Undo restores the dose and the stock, and the dose never closes again.
    const [morning] = closed.earlier;
    await expect(schedule.undo(home, morning!.id)).resolves.toMatchObject({
      value: { state: 'pending', origin: null },
    });
    const again = await schedule.today(assume);
    expect(again.earlier.map((dose) => [dose.dueTime, dose.state])).toEqual([['08:00', 'pending'], ['21:00', 'taken']]);
    expect(await remaining(itemId)).toBe(9.5);
    await expect(schedule.confirm(home, morning!.id)).resolves.toMatchObject({
      value: { state: 'taken', origin: 'manual' },
    });
  });

  it('AC-011.1 AC-013.1 AC-012.1 refuses a weekly protocol without a day, a second open cycle, and a sealed item', async () => {
    const sealed = await inventory.add(home, {
      productSlug: 'tb-500', quantityMode: 'mass', totalMg: 5, needsReconstitution: true,
    });
    if (sealed.status !== 'ok') throw new Error('expected an item');
    await expect(schedule.create(home, {
      itemId: sealed.value.id, doseMg: 1, frequency: 'daily', times: ['08:00'],
    })).resolves.toEqual({ status: 'refused', code: 'item_not_linkable' });

    const itemId = await vial('bpc-157');
    const base = { itemId, doseMg: 0.5, times: ['08:00'] };
    await expect(schedule.create(home, { ...base, frequency: 'weekly' }))
      .resolves.toEqual({ status: 'refused', code: 'weekday_required' });
    await expect(schedule.create(home, { ...base, frequency: 'daily', times: ['8h'] }))
      .resolves.toEqual({ status: 'refused', code: 'times_invalid' });
    await expect(schedule.create(home, { ...base, frequency: 'daily', doseMg: 0 }))
      .resolves.toEqual({ status: 'refused', code: 'dose_invalid' });

    // Weekly on Tuesday: nothing on Monday the 7th.
    const weekly = await schedule.create(home, { ...base, frequency: 'weekly', weekday: 2 });
    expect(weekly).toMatchObject({ status: 'ok', value: { weekday: 2 } });
    await expect(schedule.today(home)).resolves.toMatchObject({ doses: [] });
    await expect(schedule.create(home, { ...base, frequency: 'daily' }))
      .resolves.toEqual({ status: 'refused', code: 'cycle_open' });
    await expect(schedule.protocols(home)).resolves.toHaveLength(1);

    now = new Date('2026-12-08T12:00:00Z');
    await expect(schedule.today(home)).resolves.toMatchObject({ day: '2026-12-08', doses: [{ dueTime: '08:00' }] });
  });

  it('AC-010.1 AC-010.2 AC-018.2 pauses, resumes, completes, and plans nothing for a finished item', async () => {
    const itemId = await vial('bpc-157');
    const created = await schedule.create(home, {
      itemId, doseMg: 0.5, frequency: 'daily', times: ['08:00'],
    });
    if (created.status !== 'ok') throw new Error('expected a protocol');
    const { id } = created.value;
    await schedule.today(home);

    await expect(schedule.setState(home, id, 'active')).resolves.toEqual({ status: 'refused', code: 'state_unchanged' });
    await expect(schedule.setState(home, id, 'paused')).resolves.toMatchObject({ value: { state: 'paused' } });
    await expect(schedule.today(home)).resolves.toMatchObject({ doses: [] });
    await expect(schedule.setState(home, id, 'active')).resolves.toMatchObject({ value: { state: 'active' } });
    await expect(schedule.today(home)).resolves.toMatchObject({ doses: [{ state: 'pending' }] });
    await expect(schedule.setState(home, id, 'completed'))
      .resolves.toMatchObject({ value: { state: 'completed', endedOn: '2026-12-07' } });
    await expect(schedule.setState(home, id, 'completed')).resolves.toEqual({ status: 'refused', code: 'state_unchanged' });
    await expect(schedule.today(home)).resolves.toMatchObject({ doses: [] });
    await expect(schedule.setState(other, id, 'paused')).resolves.toEqual({ status: 'not_found' });

    // A completed cycle frees the product; a finished item gets no dose.
    const again = await schedule.create(home, {
      itemId, doseMg: 0.25, frequency: 'daily', times: ['09:00'],
    });
    expect(again.status).toBe('ok');
    await inventory.finish(home, itemId);
    await expect(schedule.today(home)).resolves.toMatchObject({ doses: [] });
  });
});

import {
  CatalogEditor, DoseSchedule, InventoryKeeper, RoutineWindows, type CustomerContext,
  type DecideOutcome, type OperatorContext,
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

describe('protocols and doses on Postgres (XNU-81, 001/FR-010..FR-013, FR-018, FR-019)', () => {
  let database: Sequelize;
  let inventory: InventoryKeeper;
  let schedule: DoseSchedule;
  let scheduleStore: PostgresScheduleStore;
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

  /** Sets the dose and times of the cycle that adding the in-use item opened. */
  const openCycle = async (itemId: string, times: string[]) => {
    const found = (await schedule.protocols(home)).find((protocol) => protocol.itemId === itemId);
    if (!found) throw new Error('expected a cycle');
    const edited = await schedule.edit(home, found.id, {
      itemId, doseMg: 0.5, frequency: 'daily', times,
    });
    if (edited.status !== 'ok') throw new Error('expected an edited cycle');
  };

  const remaining = async (id: string) => (
    (await inventory.list(home, false)).find((item) => item.id === id)?.remainingMg
  );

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
  }, 60_000);

  afterEach(async () => {
    await database.close();
  });

  it('AC-018.1 AC-019.1 AC-019.2 plans today in the local day, confirms, rejects, and undoes', async () => {
    const itemId = await vial('bpc-157');
    const [existing] = await schedule.protocols(home);
    expect(await scheduleStore.assignMember(home.groupId, 'invalid', home.memberId)).toBe(false);
    expect(await inventory.add(home, {
      productSlug: 'tb-500',
      quantityMode: 'mass',
      totalMg: 10,
      needsReconstitution: true,
      protocolId: existing!.id,
    })).toEqual({ status: 'refused', code: 'protocol_mismatch' });
    expect(await inventory.list(home, false)).toHaveLength(1);
    if (!existing) throw new Error('expected a cycle');
    const created = await schedule.edit(home, existing.id, {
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
    await inventory.use(home, itemId, 9.6);
    if (!night) throw new Error('expected the night dose');
    await expect(schedule.confirm(home, night.id)).resolves.toEqual({ status: 'refused', code: 'amount_over_remaining' });
  });

  it('AC-003.1 AC-003.2 keeps doses pending in manual mode and closes earlier days in assume mode', async () => {
    const assume: CustomerContext = { ...home, confirmationMode: 'assume' };
    const itemId = await vial('bpc-157');
    const lowId = await vial('tb-500');
    await openCycle(itemId, ['08:00', '21:00']);
    await openCycle(lowId, ['08:00']);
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

  it('decision 0010 writes a decision only over the state it expects, so a race never deducts twice', async () => {
    const store = new PostgresScheduleStore(database, vault());
    const itemId = await vial('bpc-157');
    await openCycle(itemId, ['07:00']);
    const [dose] = (await schedule.today(home)).doses;
    const entry = (id: string) => ({
      id, itemId, quantityMg: 0.5, kind: 'dose', at: now,
    } as const);
    const taken = {
      state: 'taken', decidedAt: now, origin: 'manual', entry: entry('aaaaaaaa-0000-4000-8000-000000000001'),
    } as const;
    // A stale balance cannot bypass the database guard or leave a decision behind.
    expect(await store.decide(home.groupId, dose!.id, {
      ...taken, entry: { ...taken.entry, quantityMg: 11 },
    })).toBe('over_remaining');
    expect(await remaining(itemId)).toBe(10);
    await expect(store.decide(home.groupId, dose!.id, taken)).resolves.toBe('saved');
    // A second request read the dose as pending before the first committed: it is refused.
    await expect(store.decide(home.groupId, dose!.id, {
      ...taken, entry: entry('aaaaaaaa-0000-4000-8000-000000000002'),
    })).resolves.toBe('stale');
    await expect(store.decide(home.groupId, dose!.id, {
      state: 'taken',
      decidedAt: now,
      origin: 'automatic',
      autoClosed: true,
      entry: entry('aaaaaaaa-0000-4000-8000-000000000003'),
    })).resolves.toBe('stale');
    expect(await remaining(itemId)).toBe(9.5);

    const undo = {
      state: 'pending', decidedAt: null, origin: null, removeEntryId: 'aaaaaaaa-0000-4000-8000-000000000001',
    } as const;
    await expect(store.decide(home.groupId, dose!.id, undo)).resolves.toBe('saved');
    await expect(store.decide(home.groupId, dose!.id, undo)).resolves.toBe('stale');
    expect(await remaining(itemId)).toBe(10);
  });

  it('decision 0010 refuses a confirm or undo that another request decided first', async () => {
    const itemId = await vial('bpc-157');
    await openCycle(itemId, ['07:00']);
    const [dose] = (await schedule.today(home)).doses;
    const outcomes: DecideOutcome[] = [];
    // The dose reads as it did before the other request committed; the store answers its outcome.
    const racingStore = new PostgresScheduleStore(database, vault());
    racingStore.decide = async () => outcomes.shift() ?? 'saved';
    const racing = new DoseSchedule(
      racingStore,
      new PostgresInventoryStore(database),
      { now: () => now },
      new UuidSource(),
      racingStore,
    );
    outcomes.push('stale', 'over_remaining', 'stale');
    await expect(racing.confirm(home, dose!.id))
      .resolves.toEqual({ status: 'refused', code: 'not_pending' });
    await expect(racing.confirm(home, dose!.id))
      .resolves.toEqual({ status: 'refused', code: 'amount_over_remaining' });
    await expect(schedule.confirm(home, dose!.id)).resolves.toMatchObject({ status: 'ok' });
    await expect(racing.undo(home, dose!.id))
      .resolves.toEqual({ status: 'refused', code: 'not_decided' });
    expect(await remaining(itemId)).toBe(9.5);
  });

  it('AC-004.1 a linked member sees and decides only the doses of their own cycle', async () => {
    const dependent: CustomerContext = {
      ...home, memberId: '00000000-0000-4000-8000-0000000000b3', role: 'dependent',
    };
    await database.query(
      'INSERT INTO members (id, group_id, name, role) '
      + "VALUES (:memberId, :groupId, 'Theo', 'dependent')",
      { replacements: dependent },
    );
    const ownItem = await vial('bpc-157');
    const theirItem = await vial('tb-500');
    await openCycle(ownItem, ['07:00']);
    await openCycle(theirItem, ['09:00']);
    const cycle = (await schedule.protocols(home))
      .find((protocol) => protocol.itemId === theirItem);
    await expect(schedule.assign(home, cycle!.id, 'not-a-member')).resolves.toEqual({ status: 'not_found' });
    await expect(schedule.assign(home, cycle!.id, other.memberId)).resolves.toEqual({ status: 'not_found' });
    await expect(schedule.assign(home, cycle!.id, dependent.memberId)).resolves.toMatchObject({
      value: { memberId: dependent.memberId, memberEmail: 'Theo' },
    });

    const all = await schedule.today(home);
    expect(all.doses.map((dose) => dose.dueTime)).toEqual(['07:00', '09:00']);
    const mine = await schedule.today(dependent);
    expect(mine.doses.map((dose) => [dose.dueTime, dose.memberId])).toEqual([['09:00', dependent.memberId]]);
    const [ownerDose, theirDose] = all.doses;
    await expect(schedule.confirm(dependent, ownerDose!.id)).resolves.toEqual({ status: 'not_found' });
    await expect(schedule.confirm(dependent, theirDose!.id)).resolves.toMatchObject({
      value: { state: 'taken' },
    });
    expect(await remaining(theirItem)).toBe(9.5);
  });

  it('AC-015.1 copies a protocol configuration to another member and each member keeps their own dose (XNU-205)', async () => {
    const dependent: CustomerContext = {
      ...home, memberId: '00000000-0000-4000-8000-0000000000b4', role: 'dependent',
    };
    await database.query(
      'INSERT INTO members (id, group_id, name, role) '
      + "VALUES (:memberId, :groupId, 'Theo', 'dependent')",
      { replacements: dependent },
    );
    const itemId = await vial('bpc-157');
    await openCycle(itemId, ['07:00']);
    const [ownerCycle] = (await schedule.protocols(home))
      .filter((protocol) => protocol.itemId === itemId);
    if (!ownerCycle) throw new Error('expected a cycle');

    // Unknown or foreign members are refused; the copy lands on the target member.
    await expect(schedule.copy(home, ownerCycle.id, 'not-a-member'))
      .resolves.toEqual({ status: 'not_found' });
    await expect(schedule.copy(home, ownerCycle.id, other.memberId))
      .resolves.toEqual({ status: 'not_found' });
    const copied = await schedule.copy(home, ownerCycle.id, dependent.memberId);
    expect(copied).toMatchObject({
      status: 'ok',
      value: {
        memberId: dependent.memberId,
        itemId,
        doseMg: 0.5,
        frequency: 'daily',
        times: ['07:00'],
        state: 'active',
        startedOn: '2026-12-07',
      },
    });

    // A second open cycle of the same product is still refused for the same member (FR-013).
    await expect(schedule.copy(home, ownerCycle.id, dependent.memberId))
      .resolves.toEqual({ status: 'refused', code: 'cycle_open' });
    await expect(schedule.copy(home, ownerCycle.id, home.memberId))
      .resolves.toEqual({ status: 'refused', code: 'cycle_open' });
    await expect(schedule.copy(home, '00000000-0000-4000-8000-0000000000ff', dependent.memberId))
      .resolves.toEqual({ status: 'not_found' });

    // Changing the copy's dose leaves the owner's dose untouched (AC-015.1).
    const { id: copyId } = (copied as { value: { id: string } }).value;
    await expect(schedule.edit(home, copyId, {
      itemId, doseMg: 1, frequency: 'daily', times: ['07:00'], reason: 'manual',
    })).resolves.toMatchObject({ status: 'ok', value: { doseMg: 1 } });
    const protocols = await schedule.protocols(home);
    expect(protocols.filter((protocol) => protocol.itemId === itemId)).toHaveLength(2);
    expect(protocols.find((protocol) => protocol.id === ownerCycle.id))
      .toMatchObject({ doseMg: 0.5 });
    expect(protocols.find((protocol) => protocol.id === copyId)).toMatchObject({
      doseMg: 1, memberId: dependent.memberId,
    });

    // Both members dose today at their own dose; the linked member sees only their own.
    const all = await schedule.today(home);
    expect(all.doses).toHaveLength(2);
    const byDose = [...all.doses].sort((a, b) => a.doseMg - b.doseMg);
    expect(byDose.map((dose) => [dose.doseMg, dose.memberId])).toEqual([
      [0.5, home.memberId],
      [1, dependent.memberId],
    ]);
    const mine = await schedule.today(dependent);
    expect(mine.doses.map((dose) => [dose.doseMg, dose.memberId]))
      .toEqual([[1, dependent.memberId]]);
  });

  it('AC-015.1 refuses to copy a draft or a completed protocol (XNU-205)', async () => {
    const itemId = await vial('tb-500');
    await openCycle(itemId, ['08:00']);
    const [cycle] = (await schedule.protocols(home))
      .filter((protocol) => protocol.itemId === itemId);
    if (!cycle) throw new Error('expected a cycle');
    const dependent: CustomerContext = {
      ...home, memberId: '00000000-0000-4000-8000-0000000000b5', role: 'dependent',
    };
    await database.query(
      'INSERT INTO members (id, group_id, name, role) '
      + "VALUES (:memberId, :groupId, 'Bia', 'dependent')",
      { replacements: dependent },
    );

    // A paused source still copies; a completed source restarts through reuse (FR-010).
    await expect(schedule.setState(home, cycle.id, 'paused'))
      .resolves.toMatchObject({ status: 'ok' });
    await expect(schedule.copy(home, cycle.id, dependent.memberId))
      .resolves.toMatchObject({ status: 'ok', value: { state: 'paused', memberId: dependent.memberId } });
    await schedule.setState(home, cycle.id, 'active');
    await expect(schedule.setState(home, cycle.id, 'completed'))
      .resolves.toMatchObject({ status: 'ok' });
    await expect(schedule.copy(home, cycle.id, dependent.memberId))
      .resolves.toEqual({ status: 'refused', code: 'not_editable' });
    await expect(schedule.reuse(home, cycle.id)).resolves.toMatchObject({ status: 'ok' });

    // Giving the open copy to the owner is refused while the owner's cycle is open: the
    // per-member cycle rule now also guards assign (FR-013, XNU-205).
    const [copy] = (await schedule.protocols(home))
      .filter((protocol) => protocol.memberId === dependent.memberId);
    if (!copy) throw new Error('expected the copied protocol');
    await expect(schedule.assign(home, copy.id, home.memberId))
      .resolves.toEqual({ status: 'refused', code: 'cycle_open' });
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
    const protocols = await schedule.protocols(home);
    const existing = protocols.find((protocol) => protocol.itemId === itemId);
    if (!existing) throw new Error('expected a cycle');
    const base = { itemId, doseMg: 0.5, times: ['08:00'] };
    await expect(schedule.edit(home, existing.id, { ...base, frequency: 'weekly' }))
      .resolves.toEqual({ status: 'refused', code: 'weekday_required' });
    await expect(schedule.edit(home, existing.id, { ...base, frequency: 'daily', times: ['8h'] }))
      .resolves.toEqual({ status: 'refused', code: 'times_invalid' });
    await expect(schedule.edit(home, existing.id, { ...base, frequency: 'daily', doseMg: 0 }))
      .resolves.toEqual({ status: 'refused', code: 'dose_invalid' });

    // Weekly on Tuesday: nothing on Monday the 7th.
    const weekly = await schedule.edit(
      home,
      existing.id,
      { ...base, frequency: 'weekly', weekday: 2 },
    );
    expect(weekly).toMatchObject({ status: 'ok', value: { weekday: 2 } });
    await expect(schedule.today(home)).resolves.toMatchObject({ doses: [] });
    await expect(schedule.create(home, { ...base, frequency: 'daily', times: ['8h'] }))
      .resolves.toEqual({ status: 'refused', code: 'times_invalid' });
    await expect(schedule.create(home, { ...base, frequency: 'daily' }))
      .resolves.toEqual({ status: 'refused', code: 'cycle_open' });
    const open = await schedule.protocols(home);
    expect(open.filter((protocol) => protocol.itemId === itemId)).toHaveLength(1);
    expect(open).toHaveLength(2);

    now = new Date('2026-12-08T12:00:00Z');
    await expect(schedule.today(home)).resolves.toMatchObject({ day: '2026-12-08', doses: [{ dueTime: '08:00' }] });
  });

  it('AC-010.1 AC-010.2 AC-018.2 pauses, resumes, completes, and plans nothing for a finished item', async () => {
    const itemId = await vial('bpc-157');
    const [existing] = await schedule.protocols(home);
    if (!existing) throw new Error('expected a cycle');
    const created = await schedule.edit(home, existing.id, {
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
    await expect(schedule.edit(home, id, {
      itemId, doseMg: 0.5, frequency: 'daily', times: ['08:00'],
    })).resolves.toEqual({ status: 'refused', code: 'not_editable' });
  });

  it('AC-011.2 AC-014.1 AC-014.2 AC-019 edits times and a dose, and links a second item to the one cycle', async () => {
    const first = await inventory.add(home, {
      productSlug: 'bpc-157', quantityMode: 'mass', totalMg: 10, needsReconstitution: true, batch: 'L-1',
    });
    if (first.status !== 'ok') throw new Error('expected an item');
    const [cycle] = await schedule.protocols(home);
    if (!cycle) throw new Error('expected a cycle');
    expect(cycle).toMatchObject({ kind: 'ad-hoc', memberId: home.memberId, itemId: first.value.id });
    await expect(inventory.add(home, {
      productSlug: 'bpc-157', quantityMode: 'mass', totalMg: 5, needsReconstitution: false,
    })).resolves.toEqual({ status: 'refused', code: 'cycle_open' });
    await expect(inventory.list(home, false)).resolves.toHaveLength(1);

    const second = await inventory.add(home, {
      productSlug: 'bpc-157',
      quantityMode: 'mass',
      totalMg: 5,
      needsReconstitution: false,
      protocolId: cycle.id,
      batch: 'L-2',
    });
    if (second.status !== 'ok') throw new Error('expected the linked item');
    const listed = await schedule.protocols(home);
    expect(listed).toHaveLength(1);
    expect(listed[0]).toMatchObject({ id: cycle.id, itemId: second.value.id });
    await expect(schedule.edit(home, 'not-a-uuid', {
      itemId: second.value.id, doseMg: 1, frequency: 'daily', times: ['08:00'],
    })).resolves.toEqual({ status: 'not_found' });

    await inventory.open(home, second.value.id);
    const edited = await schedule.edit(home, cycle.id, {
      itemId: second.value.id, doseMg: 0.5, frequency: 'daily', times: ['08:00', '20:00'],
    });
    expect(edited).toMatchObject({ status: 'ok', value: { times: ['08:00', '20:00'] } });
    const oneTime = await schedule.edit(home, cycle.id, {
      itemId: second.value.id, doseMg: 0.5, frequency: 'daily', times: ['08:00'],
    });
    expect(oneTime).toMatchObject({ status: 'ok', value: { times: ['08:00'] } });

    const { doses } = await schedule.today(home);
    const dose = doses[0];
    if (!dose) throw new Error('expected a dose');
    await expect(schedule.editDose(home, 'not-a-uuid', { doseMg: 1 })).resolves.toEqual({ status: 'not_found' });
    await expect(schedule.editDose(home, dose.id, { doseMg: 1, note: ' ajustada ' }))
      .resolves.toMatchObject({ value: { doseMg: 1, note: 'ajustada', state: 'pending' } });
    // 002/T-114 (XNU-95): the column holds the envelope, never the plaintext note.
    const sealedRows = await withGroup(database, home.groupId, async (transaction) => {
      const [found] = await database.query(
        'SELECT note FROM scheduled_doses WHERE id = :id',
        { replacements: { id: dose.id }, transaction },
      );
      return found as { note: string | null }[];
    });
    const stored = sealedRows[0]?.note;
    expect(stored).toMatch(/^v1\./u);
    expect(stored).not.toContain('ajustada');
    await expect(schedule.editDose(home, dose.id, { doseMg: 0 })).resolves.toEqual({ status: 'refused', code: 'dose_invalid' });
    await expect(schedule.editDose(home, dose.id, { doseMg: 50 })).resolves.toEqual({ status: 'refused', code: 'amount_over_remaining' });
    await expect(schedule.recordBatch(home, { itemId: second.value.id, amountsMg: [0.2] }))
      .resolves.toEqual({ status: 'refused', code: 'dose_invalid' });
    await expect(schedule.recordBatch(home, { itemId: 'not-a-uuid', amountsMg: [0.2, 0.3] }))
      .resolves.toEqual({ status: 'not_found' });
    await expect(schedule.recordBatch(home, { itemId: first.value.id, amountsMg: [0.2, 0.3] }))
      .resolves.toEqual({ status: 'refused', code: 'not_in_use' });
    await expect(schedule.recordBatch(home, { itemId: second.value.id, amountsMg: [4, 2] }))
      .resolves.toEqual({ status: 'refused', code: 'amount_over_remaining' });

    // A batch that does not add up to the dose still deducts, and leaves the dose pending.
    await expect(schedule.recordBatch(home, { itemId: second.value.id, amountsMg: [0.1, 0.1] }))
      .resolves.toMatchObject({ value: { deductedMg: 0.2, confirmed: false } });
    await expect(schedule.today(home)).resolves.toMatchObject({ doses: [{ id: dose.id, state: 'pending' }] });

    await schedule.editDose(home, dose.id, { doseMg: 0.5, note: 'ajustada' });
    await expect(schedule.recordBatch(home, { itemId: second.value.id, amountsMg: [0.2, 0.3] }))
      .resolves.toMatchObject({ value: { deductedMg: 0.5, confirmed: true } });
    await expect(schedule.today(home)).resolves.toMatchObject({ doses: [{ state: 'taken' }] });
    const stock = await inventory.list(home, false);
    expect(stock.find((item) => item.id === second.value.id)?.remainingMg).toBe(4.3);
    await schedule.undo(home, dose.id);
    const restored = await inventory.list(home, false);
    expect(restored.find((item) => item.id === second.value.id)?.remainingMg).toBe(4.8);
    await expect(schedule.today(home)).resolves.toMatchObject({ doses: [{ state: 'pending' }] });
    await schedule.confirm(home, dose.id);
    await expect(schedule.editDose(home, dose.id, { doseMg: 0.5 })).resolves.toEqual({ status: 'refused', code: 'not_pending' });
  });

  it('rolls a batch back when its covered dose is no longer pending (001/AC-020.2, XNU-110)', async () => {
    const itemId = await vial('tb-500');
    await openCycle(itemId, ['08:00']);
    const { doses } = await schedule.today(home);
    const dose = doses[0];
    if (!dose) throw new Error('expected a dose');
    await expect(schedule.confirm(home, dose.id)).resolves.toMatchObject({ status: 'ok' });
    const before = await remaining(itemId);

    const batchId = new UuidSource().next();
    const outcome = await scheduleStore.recordBatch(home.groupId, {
      entries: [0.2, 0.3].map((quantityMg) => ({
        id: new UuidSource().next(),
        itemId,
        quantityMg,
        batchId,
        at: now,
      })),
      confirmDoseIds: [dose.id],
      decidedAt: now,
    });

    expect(outcome).toBe('stale');
    expect(await remaining(itemId)).toBe(before);
    await expect(schedule.today(home)).resolves.toMatchObject({ doses: [{ state: 'taken' }] });

    // The use case maps a stale claim to refused not_pending, mirroring decide().
    const realRecordBatch = scheduleStore.recordBatch.bind(scheduleStore);
    scheduleStore.recordBatch = () => Promise.resolve('stale');
    try {
      await expect(
        schedule.recordBatch(home, { itemId, amountsMg: [0.2, 0.3] }),
      ).resolves.toEqual({ status: 'refused', code: 'not_pending' });
    } finally {
      scheduleStore.recordBatch = realRecordBatch;
    }
    expect(await remaining(itemId)).toBe(before);
  });

  it('reads the group time zone column, and ignores a zone the runtime cannot use', async () => {
    await expect(schedule.today(home)).resolves.toMatchObject({ day: '2026-12-07' });
    await database.query(
      'UPDATE groups SET time_zone = :zone WHERE id = :id',
      { replacements: { id: home.groupId, zone: 'Not/AZone' } },
    );
    await expect(schedule.today(home)).resolves.toMatchObject({ day: '2026-12-07' });
    await database.query(
      'UPDATE groups SET time_zone = :zone WHERE id = :id',
      { replacements: { id: home.groupId, zone: 'UTC' } },
    );
    // 02:30 UTC is already the 8th, while the account zone is still the 7th in São Paulo.
    await expect(schedule.today(home)).resolves.toMatchObject({ day: '2026-12-08' });
  });

  it('saves a draft, activates it, reuses only a completed protocol, and schedules the new frequencies (XNU-116, XNU-119)', async () => {
    const itemId = await vial('bpc-157');
    const opened = (await schedule.protocols(home)).find((protocol) => protocol.itemId === itemId);
    if (!opened) throw new Error('expected the opened cycle');
    await schedule.remove(home, opened.id);
    const draft = await schedule.create(home, {
      itemId, doseMg: 0.25, frequency: 'daily', times: ['08:00'], state: 'draft',
    });
    expect(draft.status).toBe('ok');
    if (draft.status !== 'ok') return;
    await expect(schedule.today(home)).resolves.toMatchObject({ doses: [] });
    const active = await schedule.setState(home, draft.value.id, 'active');
    expect(active.status).toBe('ok');
    const openReuse = await schedule.reuse(home, draft.value.id);
    expect(openReuse).toMatchObject({ status: 'refused', code: 'cycle_open' });
    await schedule.setState(home, draft.value.id, 'completed');
    const copy = await schedule.reuse(home, draft.value.id);
    expect(copy.status).toBe('ok');
    if (copy.status !== 'ok') return;
    expect(copy.value.state).toBe('draft');
    await expect(schedule.remove(home, copy.value.id)).resolves.toMatchObject({ status: 'ok' });

    const otherItem = await vial('tb-500');
    const openedOther = (await schedule.protocols(home))
      .find((protocol) => protocol.itemId === otherItem);
    if (!openedOther) throw new Error('expected the opened cycle');
    await schedule.remove(home, openedOther.id);
    const missingDays = await schedule.create(home, {
      itemId: otherItem, doseMg: 0.25, frequency: '3_per_week', times: ['08:00'], weekdays: [1],
    });
    expect(missingDays).toMatchObject({ status: 'refused', code: 'weekday_required' });
    const three = await schedule.create(home, {
      itemId: otherItem,
      doseMg: 0.25,
      frequency: '3_per_week',
      times: ['08:00'],
      weekdays: [1, 3, 5],
    });
    expect(three.status).toBe('ok');
    const oneTime = await schedule.create(home, {
      itemId: otherItem, doseMg: 0.25, frequency: 'twice_a_day', times: ['08:00'],
    });
    expect(oneTime).toMatchObject({ status: 'refused', code: 'times_invalid' });
    const noInterval = await schedule.create(home, {
      itemId: otherItem, doseMg: 0.25, frequency: 'every_n_days', times: ['08:00'], intervalDays: null,
    });
    expect(noInterval).toMatchObject({ status: 'refused', code: 'interval_required' });
  });

  it('FR-010 reports a missing protocol, refuses a reuse over an open cycle, and rejects a non-uuid delete', async () => {
    const missing = '33333333-3333-4333-8333-333333333333';
    await expect(schedule.remove(home, missing)).resolves.toEqual({ status: 'not_found' });
    await expect(schedule.reuse(home, missing)).resolves.toEqual({ status: 'not_found' });
    const itemId = await vial('bpc-157');
    const opened = (await schedule.protocols(home)).find((protocol) => protocol.itemId === itemId);
    if (!opened) throw new Error('expected the opened cycle');
    await schedule.setState(home, opened.id, 'completed');
    const next = await schedule.create(home, {
      itemId, doseMg: 0.25, frequency: 'daily', times: ['08:00'],
    });
    expect(next.status).toBe('ok');
    // 001/FR-010: the copy would become a second open cycle of the same product.
    await expect(schedule.reuse(home, opened.id)).resolves
      .toMatchObject({ status: 'refused', code: 'cycle_open' });
    // A non-uuid id is rejected before the delete reaches the database.
    await expect(scheduleStore.deleteProtocol(home.groupId, 'not-a-uuid')).resolves.toBe(false);
  });

  /** The three default windows of a group, as sign-up writes them (001/FR-038). */
  const seedWindows = async (groupId = home.groupId) => {
    await database.query(
      `INSERT INTO routine_windows (group_id, member_id, name, starts_at, ends_at, position)
       VALUES (:groupId, NULL, 'Manhã', '00:00', '12:00', 0),
              (:groupId, NULL, 'Tarde', '12:00', '18:00', 1),
              (:groupId, NULL, 'Noite', '18:00', '24:00', 2)`,
      { replacements: { groupId } },
    );
  };

  it('FR-038 plans each dose into its routine window, and a protocol window pins it', async () => {
    await seedWindows();
    const itemId = await vial('bpc-157');
    await openCycle(itemId, ['08:00', '21:00']);
    const first = await schedule.today(home);
    const named = new Map(first.windows.map((window) => [window.id, window.name]));
    expect(first.doses.map((dose) => [dose.dueTime, named.get(dose.windowId ?? '') ?? null]))
      .toEqual([['08:00', 'Manhã'], ['21:00', 'Noite']]);
    // Only the windows of the day's doses are named, in their order.
    expect(first.windows.map((window) => window.name)).toEqual(['Manhã', 'Noite']);

    // A protocol pointing at a window pins every dose planned from now on; the slots of the
    // day were already planned and keep the window they were planned with.
    const [cycle] = await schedule.protocols(home);
    const all = await scheduleStore.allWindows(home.groupId);
    const tarde = all.find((window) => window.name === 'Tarde');
    if (!cycle || !tarde) throw new Error('expected the cycle and the Tarde window');
    await expect(schedule.edit(home, cycle.id, {
      itemId, doseMg: 0.5, frequency: 'daily', times: ['08:00'], windowId: tarde.id,
    })).resolves.toMatchObject({ status: 'ok', value: { windowId: tarde.id } });
    await expect(schedule.edit(home, cycle.id, {
      itemId,
      doseMg: 0.5,
      frequency: 'daily',
      times: ['08:00'],
      windowId: '00000000-0000-4000-8000-0000000000ff',
    })).resolves.toEqual({ status: 'refused', code: 'window_unknown' });
    await expect(schedule.create(home, {
      itemId,
      doseMg: 0.5,
      frequency: 'daily',
      times: ['08:00'],
      windowId: '00000000-0000-4000-8000-0000000000ff',
    })).resolves.toEqual({ status: 'refused', code: 'window_unknown' });

    now = new Date('2026-12-09T02:30:00Z');
    const tomorrow = await schedule.today(home);
    expect(tomorrow.doses.map((dose) => dose.windowId)).toEqual([tarde.id]);
    expect(tomorrow.windows.map((window) => window.name)).toEqual(['Tarde']);

    // Without any window the dose keeps windowId null and the end-of-day rule (decision 0010).
    await scheduleStore.replaceWindows(home.groupId, null, []);
    await expect(schedule.edit(home, cycle.id, {
      itemId, doseMg: 0.5, frequency: 'daily', times: ['08:00'], windowId: null,
    })).resolves.toMatchObject({ status: 'ok' });
    now = new Date('2026-12-10T02:30:00Z');
    await expect(schedule.today(home)).resolves.toMatchObject({
      day: '2026-12-09', doses: [{ windowId: null }], windows: [],
    });
  });

  it('AC-038.1 confirms or rejects a whole window, and leaves what the stock cannot cover', async () => {
    await seedWindows();
    const itemId = await vial('bpc-157');
    const lowId = await vial('tb-500');
    await openCycle(itemId, ['07:00']);
    await openCycle(lowId, ['09:00']);
    await inventory.use(home, lowId, 9.8);
    const { windows } = await schedule.today(home);
    const manha = windows.find((window) => window.name === 'Manhã');
    if (!manha) throw new Error('expected the Manhã window');

    await expect(schedule.decideWindow(home, '00000000-0000-4000-8000-0000000000ff', 'confirm'))
      .resolves.toEqual({ status: 'not_found' });
    // Two pending doses in the window; the one the remaining 0.2 mg cannot cover stays.
    await expect(schedule.decideWindow(home, manha.id, 'confirm'))
      .resolves.toEqual({ status: 'ok', value: { decided: 1, left: 1 } });
    let { doses } = await schedule.today(home);
    expect(doses.map((dose) => [dose.name, dose.state])).toEqual([
      ['BPC-157', 'taken'], ['TB-500', 'pending'],
    ]);
    // Nothing left to confirm; a reject then decides the pending one without touching stock.
    await expect(schedule.decideWindow(home, manha.id, 'confirm'))
      .resolves.toEqual({ status: 'ok', value: { decided: 0, left: 1 } });
    await expect(schedule.decideWindow(home, manha.id, 'reject'))
      .resolves.toEqual({ status: 'ok', value: { decided: 1, left: 0 } });
    doses = (await schedule.today(home)).doses;
    expect(doses.map((dose) => dose.state)).toEqual(['taken', 'rejected']);
    expect(await remaining(lowId)).toBeCloseTo(0.2, 9);
  });

  it('AC-038.2 assume mode closes a dose at the end of its window, not only of the day', async () => {
    await seedWindows();
    const assume: CustomerContext = { ...home, confirmationMode: 'assume' };
    const itemId = await vial('bpc-157');
    await openCycle(itemId, ['08:00', '21:00']);
    // 15:30 UTC is 12:30 in São Paulo: the Manhã window (ends 12:00) already ended; the Noite
    // window ends at 24:00, so its dose closes with the day, not now.
    now = new Date('2026-12-08T15:30:00Z');
    const closed = await schedule.today(assume);
    expect(closed.day).toBe('2026-12-08');
    expect(closed.doses.map((dose) => [dose.dueTime, dose.state, dose.origin])).toEqual([
      ['08:00', 'taken', 'automatic'],
      ['21:00', 'pending', null],
    ]);
    expect(await remaining(itemId)).toBe(9.5);
    // In manual mode nothing closes at the window end.
    await expect(schedule.today(home)).resolves.toMatchObject({
      doses: [{ state: 'taken' }, { state: 'pending' }],
    });
  });

  it('AC-038.3 replaces window sets, a member override rules that member, a delete unlinks doses', async () => {
    await seedWindows();
    const useCase = new RoutineWindows(scheduleStore);
    const itemId = await vial('bpc-157');
    await openCycle(itemId, ['08:00']);
    const before = await schedule.today(home);
    expect(before.doses[0]?.windowId).not.toBeNull();

    await expect(useCase.saveGroup(home, []))
      .resolves.toEqual({ status: 'refused', code: 'windows_required' });
    await expect(useCase.saveGroup(home, [
      { name: 'A', startsAt: '08:00', endsAt: '12:00' },
      { name: 'B', startsAt: '11:00', endsAt: '18:00' },
    ])).resolves.toEqual({ status: 'refused', code: 'window_invalid' });
    const dependent: CustomerContext = {
      ...home, memberId: '00000000-0000-4000-8000-0000000000b3', role: 'dependent',
    };
    await database.query(
      'INSERT INTO members (id, group_id, name, role) '
      + "VALUES (:memberId, :groupId, 'Theo', 'dependent')",
      { replacements: dependent },
    );
    await expect(useCase.saveGroup(dependent, [{ name: 'A', startsAt: '08:00', endsAt: '12:00' }]))
      .resolves.toEqual({ status: 'refused', code: 'owner_only' });

    // Replacing the group's set deletes the old windows; their doses keep no window.
    await expect(useCase.saveGroup(home, [{ name: 'Dia', startsAt: '06:00', endsAt: '24:00' }]))
      .resolves.toMatchObject({ status: 'ok', value: [{ name: 'Dia' }] });
    const unlinked = await schedule.today(home);
    expect(unlinked.doses[0]?.windowId).toBeNull();

    // The member's own set replaces the group's for that member (AC-038.3).
    await expect(useCase.saveOwn(home, [{ name: 'X', startsAt: '12:00', endsAt: '12:00' }]))
      .resolves.toEqual({ status: 'refused', code: 'window_invalid' });
    await expect(useCase.saveOwn(home, [{ name: 'Cedo', startsAt: '05:00', endsAt: '11:00' }]))
      .resolves.toMatchObject({ status: 'ok', value: [{ name: 'Cedo' }] });
    await expect(useCase.list(home))
      .resolves.toMatchObject({ own: true, windows: [{ name: 'Cedo' }] });
    await expect(useCase.list(dependent))
      .resolves.toMatchObject({ own: false, windows: [{ name: 'Dia' }] });

    // The next plan of the member's cycle derives the dose into the member's window.
    now = new Date('2026-12-09T02:30:00Z');
    const tomorrow = await schedule.today(home);
    expect(tomorrow.windows.map((window) => window.name)).toEqual(['Cedo']);
    expect(tomorrow.doses[0]?.windowId).toBe(tomorrow.windows[0]?.id);

    // An empty override returns the member to the group's set.
    await expect(useCase.saveOwn(home, []))
      .resolves.toMatchObject({ status: 'ok', value: [{ name: 'Dia' }] });
    await expect(useCase.list(home))
      .resolves.toMatchObject({ own: false, windows: [{ name: 'Dia' }] });

    // RLS: another group's windows never leak, and its scope is untouched.
    await expect(scheduleStore.allWindows(other.groupId)).resolves.toEqual([]);
    await expect(useCase.list(other)).resolves.toMatchObject({ own: false, windows: [] });
  });

  it('AC-039.1 confirms two doses of the same member at the same time as one combined injection', async () => {
    const firstId = await vial('bpc-157');
    const secondId = await vial('tb-500');
    await openCycle(firstId, ['08:00']);
    await openCycle(secondId, ['08:00']);
    const { doses } = await schedule.today(home);
    expect(doses).toHaveLength(2);
    const ids = doses.map((dose) => dose.id);

    // Another client rejects the second dose just after we read it as pending.
    const firstPending = doses[0]!;
    const rejected = doses[1]!;
    expect((await schedule.reject(home, rejected.id)).status).toBe('ok');
    const source = new UuidSource();
    expect(await scheduleStore.decideCombined(home.groupId, {
      group: {
        id: source.next(), memberId: home.memberId, note: null, siteId: null, at: now,
      },
      doses: doses.map((dose) => ({
        doseId: dose.id,
        entry: {
          id: source.next(), itemId: dose.itemId, kind: 'dose', quantityMg: 0.5, at: now,
        },
      })),
      decidedAt: now,
    })).toBe('stale');
    expect((await schedule.today(home)).doses).toMatchObject([
      { id: firstPending.id, state: 'pending', usageLogId: null },
      { id: rejected.id, state: 'rejected', usageLogId: null },
    ]);
    expect(await remaining(firstId)).toBe(10);
    expect(await remaining(secondId)).toBe(10);
    expect((await schedule.undo(home, rejected.id)).status).toBe('ok');
    const confirmed = await schedule.confirmCombined(home, ids, null, ' primeira aplicação ');
    expect(confirmed.status).toBe('ok');
    type CombinedDose = { id: string; injectionGroupId: string | null };
    const [first, second] = (confirmed as { value: CombinedDose[] }).value;
    expect(first!.injectionGroupId).not.toBeNull();
    expect(second!.injectionGroupId).toBe(first!.injectionGroupId);
    await expect(inventory.list(home, false)).resolves.toMatchObject([
      { remainingMg: 9.5 }, { remainingMg: 9.5 },
    ]);
    // The shot's note is sealed at rest; the column never holds plaintext (002/NFR-001).
    const [notes] = await database.query('SELECT note FROM injection_groups');
    expect((notes as { note: string }[])[0]!.note).not.toContain('primeira aplicação');

    // A decided shot cannot be confirmed again.
    await expect(schedule.confirmCombined(home, ids, null, null))
      .resolves.toEqual({ status: 'refused', code: 'not_pending' });

    // Undoing every dose of the shot removes the entries and the shot's own row.
    await expect(schedule.undo(home, first!.id))
      .resolves.toMatchObject({ value: { state: 'pending', usageLogId: null, injectionGroupId: null } });
    await expect(schedule.undo(home, second!.id))
      .resolves.toMatchObject({ value: { state: 'pending', usageLogId: null, injectionGroupId: null } });
    const [groups] = await database.query('SELECT count(*)::int AS count FROM injection_groups');
    expect(groups).toEqual([{ count: 0 }]);
    await expect(inventory.list(home, false)).resolves.toMatchObject([
      { remainingMg: 10 }, { remainingMg: 10 },
    ]);
  });

  it('AC-039.1 refuses a combined injection a product cannot cover and deducts nothing', async () => {
    const firstId = await vial('bpc-157');
    const secondId = await vial('tb-500');
    await openCycle(firstId, ['08:00']);
    await openCycle(secondId, ['08:00']);
    await inventory.use(home, secondId, 9.8);
    const { doses } = await schedule.today(home);
    await expect(schedule.confirmCombined(home, doses.map((dose) => dose.id), null, null))
      .resolves.toEqual({ status: 'refused', code: 'amount_over_remaining' });
    await expect(remaining(firstId)).resolves.toBe(10);
    await expect(remaining(secondId)).resolves.toBeCloseTo(0.2, 6);
    const [groups] = await database.query('SELECT count(*)::int AS count FROM injection_groups');
    expect(groups).toEqual([{ count: 0 }]);
  });

  it('001/FR-039 refuses doses of mixed times as not_combinable', async () => {
    const firstId = await vial('bpc-157');
    const secondId = await vial('tb-500');
    await openCycle(firstId, ['08:00']);
    await openCycle(secondId, ['09:00']);
    const { doses } = await schedule.today(home);
    await expect(schedule.confirmCombined(home, doses.map((dose) => dose.id), null, null))
      .resolves.toEqual({ status: 'refused', code: 'not_combinable' });
    const [groups] = await database.query('SELECT count(*)::int AS count FROM injection_groups');
    expect(groups).toEqual([{ count: 0 }]);
  });

  it('AC-016.1 stores titration phases and the schedule uses the current phase dose (XNU-212)', async () => {
    const itemId = await vial('bpc-157');
    await openCycle(itemId, ['08:00']);
    const found = (await schedule.protocols(home)).find((protocol) => protocol.itemId === itemId);
    if (!found) throw new Error('expected a cycle');
    const phases = [
      { doseMg: 0.25, endAfterDoses: 1, endOn: null },
      { doseMg: 0.75, endAfterDoses: null, endOn: '2027-12-31' },
    ];
    const edited = await schedule.edit(home, found.id, {
      itemId, doseMg: 0.5, frequency: 'daily', times: ['08:00'], phases,
    });
    if (edited.status !== 'ok') throw new Error('expected an edited cycle');
    expect(edited.value.phases).toEqual(phases);
    const stored = await schedule.protocols(home);
    expect(stored.find((protocol) => protocol.id === found.id)?.phases).toEqual(phases);

    // No dose taken yet: the plan carries the first phase dose.
    let day = await schedule.today(home);
    expect(day.doses.map((dose) => dose.doseMg)).toEqual([0.25]);
    const pending = day.doses.find((dose) => dose.state === 'pending');
    if (!pending) throw new Error('expected a pending dose');
    expect(await schedule.confirm(home, pending.id)).toEqual({
      status: 'ok',
      value: expect.objectContaining({ state: 'taken' }),
    });
    expect(await remaining(itemId)).toBeCloseTo(9.75, 6);

    // The next local day: one dose is taken, so the second phase rules.
    now = new Date('2026-12-09T02:30:00Z');
    day = await schedule.today(home);
    expect(day.doses.map((dose) => dose.doseMg)).toEqual([0.75]);

    // An edit that sends no phases keeps them.
    const kept = await schedule.edit(home, found.id, {
      itemId, doseMg: 0.5, frequency: 'daily', times: ['08:00'],
    });
    if (kept.status !== 'ok') throw new Error('expected an edited cycle');
    expect(kept.value.phases).toEqual(phases);

    // Clearing the phases restores the protocol dose.
    const cleared = await schedule.edit(home, found.id, {
      itemId, doseMg: 0.5, frequency: 'daily', times: ['08:00'], phases: [],
    });
    if (cleared.status !== 'ok') throw new Error('expected an edited cycle');
    expect(cleared.value.phases).toEqual([]);
    day = await schedule.today(home);
    expect(day.doses.map((dose) => dose.doseMg)).toEqual([0.5]);
  });
});

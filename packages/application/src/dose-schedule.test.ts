import { describe, expect, it } from 'bun:test';
import DoseSchedule from './dose-schedule';
import type { CustomerContext } from './inventory-ports';
import type { DoseRecord, ProtocolRecord, ScheduleStore } from './schedule-ports';

// Unit level of the protocol branches the flow suites reach only through Postgres (XNU-175
// coverage repair): an edit the store refuses to save, the missing protocol of remove and
// reuse, and the reuse copy refused because an open cycle already exists.

const customer: CustomerContext = {
  accountId: '00000000-0000-4000-8000-00000000000a',
  groupId: '11111111-1111-4111-8111-111111111111',
  timeZone: 'UTC',
  confirmationMode: 'manual',
  memberId: '00000000-0000-4000-8000-0000000000b1',
  role: 'owner',
};

const open: ProtocolRecord = {
  id: '00000000-0000-4000-8000-0000000000c1',
  productId: '00000000-0000-4000-8000-0000000000c2',
  itemId: '00000000-0000-4000-8000-0000000000c3',
  name: 'BPC-157',
  doseMg: 0.5,
  frequency: 'daily',
  weekday: null,
  weekdays: [],
  intervalDays: null,
  times: ['08:00'],
  state: 'active',
  startedOn: '2026-12-01',
  endedOn: null,
  memberId: customer.memberId,
  memberEmail: null,
  kind: 'explicit',
  description: '',
  notes: null,
  plannedEnd: null,
  windowId: null,
};

const schedule = (
  store: Partial<ScheduleStore>,
  inventory: Record<string, unknown> = {},
) => new DoseSchedule(
  store as ScheduleStore,
  inventory as never,
  { now: () => new Date('2026-12-08T02:30:00Z') },
  { next: () => '00000000-0000-4000-8000-0000000000c9' },
  // The routine-window store of 001/FR-038; these branches never read it (XNU-177 rebase).
  { allWindows: () => Promise.resolve([]) } as never,
);

const doseFinder = (rows: DoseRecord[]) => (_groupId: string, id: string) => Promise.resolve(
  rows.find((row) => row.id === id) ?? null,
);

describe('dose schedule protocol branches (XNU-175)', () => {
  it('refuses the edit when the store does not save the protocol', async () => {
    const dose = schedule({
      protocol: () => Promise.resolve(open),
      updateProtocol: () => Promise.resolve(false),
    });
    const answer = await dose.edit(customer, open.id, {
      itemId: open.itemId, doseMg: 1, frequency: 'daily', times: ['09:00'],
    });
    expect(answer).toEqual({ status: 'refused', code: 'not_editable' });
  });

  it('answers not_found when remove finds no protocol', async () => {
    const dose = schedule({ protocol: () => Promise.resolve(null) });
    await expect(dose.remove(customer, open.id)).resolves.toEqual({ status: 'not_found' });
  });

  it('answers not_found when reuse finds no protocol', async () => {
    const dose = schedule({ protocol: () => Promise.resolve(null) });
    await expect(dose.reuse(customer, open.id)).resolves.toEqual({ status: 'not_found' });
  });

  it('refuses the reuse copy when an open cycle already exists', async () => {
    const completed = { ...open, state: 'completed', endedOn: '2026-12-10' } as ProtocolRecord;
    const dose = schedule({
      protocol: () => Promise.resolve(completed),
      groupTimeZone: () => Promise.resolve(null),
      insertProtocol: () => Promise.resolve('cycle_open'),
    });
    const answer = await dose.reuse(customer, completed.id);
    expect(answer).toEqual({ status: 'refused', code: 'cycle_open' });
  });

  it('answers not_found when assign finds no protocol (XNU-205 guard)', async () => {
    const dose = schedule({ protocol: () => Promise.resolve(null) });
    await expect(dose.assign(customer, open.id, customer.memberId))
      .resolves.toEqual({ status: 'not_found' });
  });

  it('answers not_found when the assign move saves nothing (XNU-205 guard)', async () => {
    const dose = schedule({
      protocol: () => Promise.resolve(open),
      isMember: () => Promise.resolve(true),
      hasOpenCycle: () => Promise.resolve(false),
      assignMember: () => Promise.resolve(false),
    });
    await expect(dose.assign(customer, open.id, customer.memberId))
      .resolves.toEqual({ status: 'not_found' });
  });

  it('refuses the copy when the insert races an open cycle (AC-015.1)', async () => {
    const dose = schedule({
      protocol: () => Promise.resolve(open),
      isMember: () => Promise.resolve(true),
      hasOpenCycle: () => Promise.resolve(false),
      groupTimeZone: () => Promise.resolve(null),
      insertProtocol: () => Promise.resolve('cycle_open'),
    });
    const answer = await dose.copy(
      customer,
      open.id,
      '00000000-0000-4000-8000-0000000000b2',
    );
    expect(answer).toEqual({ status: 'refused', code: 'cycle_open' });
  });

  it('refuses the batch when the store answers over_remaining (XNU-177 rebase)', async () => {
    const dose = schedule({
      protocols: () => Promise.resolve([]),
      groupTimeZone: () => Promise.resolve(null),
      plan: () => Promise.resolve(),
      doses: () => Promise.resolve([]),
      assumed: () => Promise.resolve([]),
      recordBatch: () => Promise.resolve('over_remaining'),
    }, {
      item: () => Promise.resolve({
        id: open.itemId, state: 'in_use', remainingMg: 10, expiresOn: null,
      }),
      items: () => Promise.resolve([]),
    });
    const answer = await dose.recordBatch(customer, { itemId: open.itemId, amountsMg: [1, 1] });
    expect(answer).toEqual({ status: 'refused', code: 'amount_over_remaining' });
  });

  it('records the confirmed reason as the first adjustment of a proposed protocol (AC-026.1)', async () => {
    const inserted: Array<Record<string, unknown>> = [];
    const dose = schedule({
      insertProtocol: () => Promise.resolve('created'),
      insertAdjustment: (_group: string, row: Record<string, unknown>) => {
        inserted.push(row);
        return Promise.resolve();
      },
      groupTimeZone: () => Promise.resolve(null),
      plan: () => Promise.resolve(),
    }, {
      item: () => Promise.resolve({
        id: open.itemId,
        state: 'in_use',
        productId: open.productId,
        productName: open.name,
        expiresOn: null,
      }),
    });
    const answer = await dose.create(customer, {
      itemId: open.itemId,
      doseMg: 0.5,
      frequency: 'daily',
      times: ['08:00'],
      reason: 'titration_up',
      reasonNote: 'started from the free-text proposal',
    });
    expect(answer.status).toBe('ok');
    expect(inserted).toEqual([{
      id: '00000000-0000-4000-8000-0000000000c9',
      protocolId: '00000000-0000-4000-8000-0000000000c9',
      previousDoseMg: null,
      newDoseMg: 0.5,
      previousFrequency: null,
      newFrequency: 'daily',
      reason: 'titration_up',
      note: 'started from the free-text proposal',
      effectiveOn: '2026-12-08',
    }]);
  });

  it('stays silent when the create carries no reason (plain form path)', async () => {
    const dose = schedule({
      insertProtocol: () => Promise.resolve('created'),
      insertAdjustment: () => Promise.reject(new Error('must not record')),
      groupTimeZone: () => Promise.resolve(null),
      plan: () => Promise.resolve(),
    }, {
      item: () => Promise.resolve({
        id: open.itemId,
        state: 'in_use',
        productId: open.productId,
        productName: open.name,
        expiresOn: null,
      }),
    });
    const answer = await dose.create(customer, {
      itemId: open.itemId,
      doseMg: 0.5,
      frequency: 'daily',
      times: ['08:00'],
    });
    expect(answer.status).toBe('ok');
  });
});

describe('combined injection (001/FR-039, AC-039.1)', () => {
  const pendingDose = (overrides: Partial<DoseRecord> = {}): DoseRecord => ({
    id: '00000000-0000-4000-8000-0000000000d1',
    protocolId: '00000000-0000-4000-8000-0000000000c1',
    itemId: open.itemId,
    name: 'BPC-157',
    dueOn: '2026-12-08',
    dueTime: '08:00',
    doseMg: 0.5,
    state: 'pending',
    usageLogId: null,
    origin: null,
    note: null,
    batchId: null,
    memberId: customer.memberId,
    windowId: null,
    injectionGroupId: null,
    ...overrides,
  });

  const stock = { item: () => Promise.resolve({ remainingMg: 10 }) };

  it('refuses a single id and doses of mixed times or members as not_combinable', async () => {
    const dose = schedule({ dose: () => Promise.resolve(pendingDose()) });
    await expect(dose.confirmCombined(customer, [pendingDose().id], null, null))
      .resolves.toEqual({ status: 'refused', code: 'not_combinable' });
    const two = schedule({
      dose: (() => {
        const rows = [pendingDose(), pendingDose({
          id: '00000000-0000-4000-8000-0000000000d2',
          dueTime: '09:00',
        })];
        return doseFinder(rows);
      })(),
    });
    await expect(two.confirmCombined(customer, [
      '00000000-0000-4000-8000-0000000000d1',
      '00000000-0000-4000-8000-0000000000d2',
    ], null, null)).resolves.toEqual({ status: 'refused', code: 'not_combinable' });
  });

  it('answers not_found when a dose is missing and not_pending when one is decided', async () => {
    const missing = schedule({ dose: () => Promise.resolve(null) });
    await expect(missing.confirmCombined(customer, [
      '00000000-0000-4000-8000-0000000000d1',
      '00000000-0000-4000-8000-0000000000d2',
    ], null, null)).resolves.toEqual({ status: 'not_found' });
    const decided = schedule({
      dose: (() => {
        const rows = [pendingDose({ state: 'taken' }), pendingDose({
          id: '00000000-0000-4000-8000-0000000000d2',
        })];
        return doseFinder(rows);
      })(),
    });
    await expect(decided.confirmCombined(customer, [
      '00000000-0000-4000-8000-0000000000d1',
      '00000000-0000-4000-8000-0000000000d2',
    ], null, null)).resolves.toEqual({ status: 'refused', code: 'not_pending' });
  });

  it('refuses when an item cannot cover its product and maps stale and over_remaining', async () => {
    const short = schedule(
      {
        dose: (() => {
          const rows = [pendingDose(), pendingDose({
            id: '00000000-0000-4000-8000-0000000000d2',
          })];
          return doseFinder(rows);
        })(),
      },
      { item: () => Promise.resolve({ remainingMg: 0.25 }) },
    );
    await expect(short.confirmCombined(customer, [
      '00000000-0000-4000-8000-0000000000d1',
      '00000000-0000-4000-8000-0000000000d2',
    ], null, null)).resolves.toEqual({ status: 'refused', code: 'amount_over_remaining' });

    const ids = [
      '00000000-0000-4000-8000-0000000000d1',
      '00000000-0000-4000-8000-0000000000d2',
    ];
    const outcomes = [
      { outcome: 'stale' as const, code: 'not_pending' as const },
      { outcome: 'over_remaining' as const, code: 'amount_over_remaining' as const },
    ];
    await Promise.all(outcomes.map(async ({ outcome, code }) => {
      const failing = schedule(
        {
          dose: (() => {
            const rows = [pendingDose(), pendingDose({
              id: '00000000-0000-4000-8000-0000000000d2',
            })];
            return doseFinder(rows);
          })(),
          decideCombined: () => Promise.resolve(outcome),
        },
        stock,
      );
      await expect(failing.confirmCombined(customer, ids, null, null))
        .resolves.toEqual({ status: 'refused', code });
    }));
  });

  it('writes one group with one entry per product, every entry pointing at the group', async () => {
    let captured: Record<string, unknown> = {};
    const rows = [pendingDose(), pendingDose({
      id: '00000000-0000-4000-8000-0000000000d2',
      itemId: '00000000-0000-4000-8000-0000000000c4',
      name: 'TB-500',
    })];
    const ok = schedule(
      {
        dose: doseFinder(rows),
        decideCombined: (_group: string, write: Record<string, unknown>) => {
          captured = write;
          return Promise.resolve('saved');
        },
      },
      stock,
    );
    const answer = await ok.confirmCombined(customer, rows.map((row) => row.id), null, ' primeira aplicação ');
    expect(answer.status).toBe('ok');
    const write = captured as {
      group: { id: string; note: string | null; siteId: string | null };
      doses: { doseId: string; entry: { injectionGroupId: string; quantityMg: number } }[];
    };
    expect(write.group.note).toBe('primeira aplicação');
    expect(write.group.siteId).toBeNull();
    expect(write.doses.map((dose) => dose.doseId)).toEqual(rows.map((row) => row.id));
    expect(write.doses.map((dose) => dose.entry.injectionGroupId))
      .toEqual([write.group.id, write.group.id]);
    expect(write.doses.map((dose) => dose.entry.quantityMg)).toEqual([0.5, 0.5]);
  });
});

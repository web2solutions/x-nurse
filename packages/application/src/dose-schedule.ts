import {
  LocalCalendar, ProtocolCalendar, RoutineWindows, checkCombinedInjection, currentPhase,
  logRetroactiveBatch,
} from '@x-nurse/domain';
import type { CustomerContext, InventoryStore } from './inventory-ports';
import type { Clock, IdSource } from './ports';
import type {
  AdjustmentReason, DecideOutcome, DoseRecord, Frequency, ProtocolPhase, ProtocolRecord,
  ProtocolState, RoutineWindowRecord, RoutineWindowStore, ScheduleStore,
} from './schedule-ports';

export type ScheduleRefusal =
  | 'item_not_linkable'
  | 'weekday_required'
  | 'interval_required'
  | 'times_invalid'
  | 'dose_invalid'
  | 'cycle_open'
  | 'state_unchanged'
  | 'not_editable'
  | 'not_pending'
  | 'not_decided'
  | 'not_in_use'
  | 'window_unknown'
  | 'amount_over_remaining'
  | 'not_combinable'
  | 'phases_invalid';

export type ScheduleResult<T> =
  | { status: 'ok'; value: T }
  | { status: 'not_found' }
  | { status: 'refused'; code: ScheduleRefusal };

export type NewProtocolInput = {
  itemId: string;
  doseMg: number;
  frequency: Frequency;
  weekday?: number | null | undefined;
  weekdays?: number[] | undefined;
  intervalDays?: number | null | undefined;
  times: string[];
  /** 001/FR-016 (AC-016.1): ordered titration phases; absent means a single dose. */
  phases?: ProtocolPhase[] | undefined;
  state?: 'draft' | 'active' | undefined;
  /** The routine window the protocol points at; null derives it from the dose time (FR-038). */
  windowId?: string | null | undefined;
  /** 012/FR-004: why the dose or frequency changed; recorded as an adjustment. */
  reason?: AdjustmentReason | undefined;
  reasonNote?: string | null | undefined;
};

const refused = (code: ScheduleRefusal) => ({ status: 'refused', code }) as const;

/**
 * Protocols and the day's doses (001/FR-010, FR-011, FR-013, FR-018, FR-019). A day's dose exists
 * only for an active protocol whose item is in use and not expired, on the group's local day.
 * Confirming writes a usage entry, so the item's remaining drops; undoing removes that entry.
 */
export default class DoseSchedule {
  readonly #store: ScheduleStore;

  readonly #inventory: InventoryStore;

  readonly #clock: Clock;

  readonly #ids: IdSource;

  readonly #windows: RoutineWindowStore;

  constructor(
    store: ScheduleStore,
    inventory: InventoryStore,
    clock: Clock,
    ids: IdSource,
    windows: RoutineWindowStore,
  ) {
    this.#store = store;
    this.#inventory = inventory;
    this.#clock = clock;
    this.#ids = ids;
    this.#windows = windows;
  }

  protocols(customer: CustomerContext): Promise<ProtocolRecord[]> {
    return this.#store.protocols(customer.groupId);
  }

  /** An active protocol for an in-use item (AC-011.1, AC-012.1, AC-013.1). */
  async create(
    customer: CustomerContext,
    input: NewProtocolInput,
  ): Promise<ScheduleResult<ProtocolRecord>> {
    const today = await this.#today(customer);
    const item = await this.#inventory.item(customer.groupId, input.itemId);
    const linkable = item?.state === 'in_use' && item.productId !== null
      && (item.expiresOn === null || item.expiresOn >= today);
    if (!item || !linkable) {
      return refused('item_not_linkable');
    }
    const checked = DoseSchedule.#scheduleInput(input);
    if (checked.status !== 'ok') {
      return checked;
    }
    if (!await this.#windowKnown(customer.groupId, checked.value.windowId)) {
      return refused('window_unknown');
    }
    const row: ProtocolRecord = {
      id: this.#ids.next(),
      productId: item.productId!,
      itemId: item.id,
      name: item.productName,
      doseMg: checked.value.doseMg,
      frequency: checked.value.frequency,
      weekday: checked.value.weekday,
      weekdays: checked.value.weekdays,
      intervalDays: checked.value.intervalDays,
      times: checked.value.times,
      phases: checked.value.phases,
      state: input.state === 'draft' ? 'draft' : 'active',
      startedOn: today,
      endedOn: null,
      memberId: null,
      memberEmail: null,
      kind: 'explicit',
      description: '',
      notes: null,
      plannedEnd: null,
      windowId: checked.value.windowId,
    };
    if (await this.#store.insertProtocol(customer.groupId, {
      ...row,
      memberId: customer.memberId,
      memberEmail: null,
      kind: 'explicit',
    }) === 'cycle_open') {
      return refused('cycle_open');
    }
    // 001/FR-026 (AC-026.1): a protocol confirmed from a free-text proposal keeps the
    // reason the person confirmed with, as its first adjustment (previous dose null).
    if (input.reason || input.reasonNote) {
      await this.#store.insertAdjustment(customer.groupId, {
        id: this.#ids.next(),
        protocolId: row.id,
        previousDoseMg: null,
        newDoseMg: checked.value.doseMg,
        previousFrequency: null,
        newFrequency: checked.value.frequency,
        reason: input.reason ?? 'manual',
        note: input.reasonNote?.trim() || null,
        effectiveOn: today,
      });
    }
    return {
      status: 'ok',
      value: {
        ...row,
        memberId: customer.memberId,
        memberEmail: null,
        kind: 'explicit',
      },
    };
  }

  /**
   * Replaces the dose, frequency, and times of an open protocol (FR-010, AC-011.2). Pending doses
   * from today on are dropped so the schedule regenerates from the saved times (FR-018).
   */
  async edit(
    customer: CustomerContext,
    id: string,
    input: NewProtocolInput,
  ): Promise<ScheduleResult<ProtocolRecord>> {
    const protocol = await this.#store.protocol(customer.groupId, id);
    if (!protocol) {
      return { status: 'not_found' };
    }
    if (protocol.state === 'completed') {
      return refused('not_editable');
    }
    const checked = DoseSchedule.#scheduleInput(input);
    if (checked.status !== 'ok') {
      return checked;
    }
    if (!await this.#windowKnown(customer.groupId, checked.value.windowId)) {
      return refused('window_unknown');
    }
    const saved = await this.#store.updateProtocol(customer.groupId, id, {
      ...checked.value,
      // 001/FR-016: a dose adjustment that sends no phases keeps the use's titration phases.
      phases: input.phases === undefined ? protocol.phases : checked.value.phases,
    });
    if (!saved) {
      return refused('not_editable');
    }
    const today = await this.#today(customer);
    // 012/FR-004 (001/FR-017): a dose or frequency change is recorded as an adjustment.
    const doseChanged = protocol.doseMg !== checked.value.doseMg;
    const frequencyChanged = protocol.frequency !== checked.value.frequency;
    if (doseChanged || frequencyChanged) {
      await this.#store.insertAdjustment(customer.groupId, {
        id: this.#ids.next(),
        protocolId: id,
        previousDoseMg: doseChanged ? protocol.doseMg : null,
        newDoseMg: doseChanged ? checked.value.doseMg : null,
        previousFrequency: frequencyChanged ? protocol.frequency : null,
        newFrequency: frequencyChanged ? checked.value.frequency : null,
        reason: input.reason ?? 'manual',
        note: input.reasonNote?.trim() || null,
        effectiveOn: today,
      });
    }
    await this.#store.dropPending(customer.groupId, id, today);
    const next = await this.#store.protocol(customer.groupId, id);
    return next ? { status: 'ok', value: next } : { status: 'not_found' };
  }

  /**
   * Gives the cycle to a member of the group (AC-004.1, decision 0011). Its doses then belong to
   * that member, and a linked member sees them on their own Hoje list. The move is refused when
   * the target member already holds an open cycle of the same product (FR-013, per member since
   * XNU-205), because the unique index protocols_open_product_member would reject the row.
   */
  async assign(
    customer: CustomerContext,
    id: string,
    memberId: string,
  ): Promise<ScheduleResult<ProtocolRecord>> {
    const protocol = await this.#store.protocol(customer.groupId, id);
    if (!protocol) {
      return { status: 'not_found' };
    }
    if (!await this.#store.isMember(customer.groupId, memberId)) {
      return { status: 'not_found' };
    }
    if (await this.#store.hasOpenCycle(customer.groupId, protocol.productId, memberId, id)) {
      return refused('cycle_open');
    }
    if (!await this.#store.assignMember(customer.groupId, id, memberId)) {
      return { status: 'not_found' };
    }
    const next = await this.#store.protocol(customer.groupId, id);
    return next ? { status: 'ok', value: next } : { status: 'not_found' };
  }

  /**
   * Copies an active or paused protocol to another member of the group (001/FR-015, AC-015.1):
   * the same product, item, dose, frequency, days, times, and window, owned from today by the
   * target member. Each member then keeps their own dose, and a second copy to the same member
   * is refused with the per-member cycle rule (FR-013). Drafts have nothing scheduled to copy
   * and a completed cycle restarts through reuse (FR-010).
   */
  async copy(
    customer: CustomerContext,
    id: string,
    memberId: string,
  ): Promise<ScheduleResult<ProtocolRecord>> {
    const protocol = await this.#store.protocol(customer.groupId, id);
    if (!protocol) {
      return { status: 'not_found' };
    }
    if (protocol.state === 'draft' || protocol.state === 'completed') {
      return refused('not_editable');
    }
    if (!await this.#store.isMember(customer.groupId, memberId)) {
      return { status: 'not_found' };
    }
    if (await this.#store.hasOpenCycle(customer.groupId, protocol.productId, memberId, null)) {
      return refused('cycle_open');
    }
    const today = await this.#today(customer);
    const row: ProtocolRecord = {
      ...protocol,
      id: this.#ids.next(),
      memberId,
      memberEmail: null,
      startedOn: today,
      endedOn: null,
      kind: 'explicit',
    };
    if (await this.#store.insertProtocol(customer.groupId, row) === 'cycle_open') {
      return refused('cycle_open');
    }
    return { status: 'ok', value: row };
  }

  /**
   * Pauses, resumes, or completes a protocol (AC-010.1, AC-010.2). Completing records the local
   * day as the end. Pausing or completing drops the pending doses from today on (FR-018).
   */
  async setState(
    customer: CustomerContext,
    id: string,
    state: Exclude<ProtocolState, 'draft'>,
  ): Promise<ScheduleResult<ProtocolRecord>> {
    const protocol = await this.#store.protocol(customer.groupId, id);
    if (!protocol) {
      return { status: 'not_found' };
    }
    const allowed = {
      active: protocol.state === 'paused' || protocol.state === 'draft',
      paused: protocol.state === 'active',
      completed: protocol.state !== 'completed' && protocol.state !== 'draft',
    }[state];
    if (!allowed) {
      return refused('state_unchanged');
    }
    const today = await this.#today(customer);
    const endedOn = state === 'completed' ? today : null;
    await this.#store.setProtocolState(customer.groupId, id, state, endedOn);
    if (state !== 'active') {
      await this.#store.dropPending(customer.groupId, id, today);
    }
    return { status: 'ok', value: { ...protocol, state, endedOn } };
  }

  /** Deletes a protocol and its doses (001/FR-010, XNU-119). */
  async remove(customer: CustomerContext, id: string): Promise<ScheduleResult<{ id: string }>> {
    const protocol = await this.#store.protocol(customer.groupId, id);
    if (!protocol) {
      return { status: 'not_found' };
    }
    const removed = await this.#store.deleteProtocol(customer.groupId, id);
    return removed ? { status: 'ok', value: { id } } : { status: 'not_found' };
  }

  /**
   * Copies a completed protocol into a new draft (001/FR-010). An open cycle of the
   * same product is refused, so the copy never becomes a second open cycle.
   */
  async reuse(customer: CustomerContext, id: string): Promise<ScheduleResult<ProtocolRecord>> {
    const protocol = await this.#store.protocol(customer.groupId, id);
    if (!protocol) {
      return { status: 'not_found' };
    }
    if (protocol.state !== 'completed') {
      return refused('cycle_open');
    }
    const today = await this.#today(customer);
    const row: ProtocolRecord = {
      ...protocol,
      id: this.#ids.next(),
      state: 'draft',
      startedOn: today,
      endedOn: null,
      kind: 'explicit',
    };
    if (await this.#store.insertProtocol(customer.groupId, row) === 'cycle_open') {
      return refused('cycle_open');
    }
    return { status: 'ok', value: row };
  }

  /**
   * Plans and lists the doses of the customer's local day (AC-018.1, AC-018.2), grouped by the
   * routine window each dose belongs to (FR-038). In assume mode it first closes the pending
   * doses of earlier days and of today's windows that already ended (AC-003.2, AC-038.2);
   * `earlier` lists the doses closed that way in the last week, so the person can still undo.
   */
  async today(customer: CustomerContext): Promise<{
    day: string; doses: DoseRecord[]; earlier: DoseRecord[]; windows: RoutineWindowRecord[];
  }> {
    const calendar = await this.#calendar(customer);
    const day = calendar.dayOf(this.#clock.now());
    const protocols = (await this.#store.protocols(customer.groupId)).filter((protocol) => (
      protocol.state === 'active'
      && protocol.doseMg !== null
      && protocol.times.length > 0
      && ProtocolCalendar.due({
        frequency: protocol.frequency,
        startedOn: protocol.startedOn,
        day,
        weekdays: DoseSchedule.#dueWeekdays(protocol),
        intervalDays: protocol.intervalDays,
      })
    ));
    const items = await this.#inventory.items(customer.groupId, false);
    const usable = new Set(items
      .filter((item) => item.state === 'in_use' && (item.expiresOn === null || item.expiresOn >= day))
      .map((item) => item.id));
    const allWindows = await this.#windows.allWindows(customer.groupId);
    const planned = await Promise.all(protocols
      .filter((protocol) => usable.has(protocol.itemId))
      .map(async (protocol) => {
        // The protocol's own window wins; otherwise the dose falls into the window containing
        // its time in the set ruling the protocol's member (001/FR-038, AC-038.3).
        const effective = RoutineWindows.effective(allWindows, protocol.memberId);
        const phaseDose = await this.#phaseDose(customer, protocol, day);
        return protocol.times.map((time) => ({
          id: this.#ids.next(),
          protocolId: protocol.id,
          itemId: protocol.itemId,
          name: protocol.name,
          dueOn: day,
          dueTime: time,
          doseMg: phaseDose ?? protocol.doseMg ?? 0,
          windowId: protocol.windowId ?? RoutineWindows.containing(effective, time)?.id ?? null,
        }));
      }));
    await this.#store.plan(customer.groupId, planned.flat());
    // The close runs after the plan so today's doses exist when their window ends (AC-038.2);
    // the earlier days it also closes are unaffected by the plan (decision 0010).
    if (customer.confirmationMode === 'assume') {
      await this.#close(customer.groupId, day, calendar.timeOf(this.#clock.now()));
    }
    const doses = (await this.#store.doses(customer.groupId, day))
      .filter((dose) => DoseSchedule.#visible(customer, dose));
    const named = new Set(doses.map((dose) => dose.windowId));
    return {
      day,
      doses,
      earlier: (await this.#store.assumed(customer.groupId, LocalCalendar.shift(day, -7), day))
        .filter((dose) => DoseSchedule.#visible(customer, dose)),
      windows: allWindows
        .filter((window) => named.has(window.id))
        .sort((a, b) => a.position - b.position),
    };
  }

  /**
   * The Monday-through-Sunday week that contains `day`, in the group's time zone
   * (001/FR-052, FR-054). Past days keep their stored doses. Today runs the day plan.
   * Later days plan the active configuration. Null when `day` is not a local day.
   */
  async week(customer: CustomerContext, day: string): Promise<{
    today: string;
    timeZone: string;
    monday: string;
    windows: RoutineWindowRecord[];
    days: { day: string; doses: DoseRecord[] }[];
  } | null> {
    const calendar = await this.#calendar(customer);
    const today = calendar.dayOf(this.#clock.now());
    const anchor = day === '' ? today : day;
    if (!DoseSchedule.#calendarDay(anchor)) {
      return null;
    }
    const monday = DoseSchedule.#monday(anchor);
    const storedZone = await this.#store.groupTimeZone(customer.groupId);
    const days = await [0, 1, 2, 3, 4, 5, 6].reduce(async (previous, offset) => {
      const collected = await previous;
      const local = LocalCalendar.shift(monday, offset);
      if (local === today) {
        await this.today(customer);
      } else if (local > today) {
        await this.#planDay(customer, local);
      }
      const doses = (await this.#store.doses(customer.groupId, local))
        .filter((dose) => DoseSchedule.#visible(customer, dose))
        .sort((left, right) => left.dueTime.localeCompare(right.dueTime));
      return [...collected, { day: local, doses }];
    }, Promise.resolve([] as { day: string; doses: DoseRecord[] }[]));
    const named = new Set(days.flatMap((column) => column.doses.map((dose) => dose.windowId)));
    return {
      today,
      timeZone: DoseSchedule.#zone(storedZone, customer.timeZone),
      monday,
      windows: (await this.#windows.allWindows(customer.groupId))
        .filter((window) => named.has(window.id)),
      days,
    };
  }

  /**
   * The ruling phase's dose for the local day (001/FR-016, AC-016.1): the first phase holds
   * until its taken doses run out, then the second rules until its end day passes. Doses taken
   * today do not count — the day's doses are planned before any of them is confirmed. Null
   * when the use has no phases, so the protocol's own dose applies.
   */
  async #phaseDose(
    customer: CustomerContext,
    protocol: ProtocolRecord,
    day: string,
  ): Promise<number | null> {
    if (protocol.phases.length === 0) {
      return null;
    }
    const taken = await this.#store.doseCounts(
      customer.groupId,
      protocol.id,
      protocol.startedOn,
      LocalCalendar.shift(day, -1),
    );
    return currentPhase(protocol.phases, taken.taken, day)?.doseMg ?? null;
  }

  /**
   * Confirms or rejects every pending dose of one routine window on the customer's day
   * (001/FR-038, AC-038.1): a behavior over the window's doses, not a stored field. A dose the
   * stock cannot cover stays pending, so the person decides it (AC-019.1).
   */
  async decideWindow(
    customer: CustomerContext,
    windowId: string,
    action: 'confirm' | 'reject',
  ): Promise<ScheduleResult<{ decided: number; left: number }>> {
    const { doses } = await this.today(customer);
    const pending = doses.filter((dose) => dose.windowId === windowId && dose.state === 'pending');
    if (doses.every((dose) => dose.windowId !== windowId)) {
      return { status: 'not_found' };
    }
    const outcomes = await pending.reduce(async (previous, dose) => {
      const decided = await previous;
      const outcome = action === 'confirm'
        ? await this.confirm(customer, dose.id)
        : await this.reject(customer, dose.id);
      return [...decided, outcome.status];
    }, Promise.resolve([] as string[]));
    return {
      status: 'ok',
      value: {
        decided: outcomes.filter((status) => status === 'ok').length,
        left: outcomes.filter((status) => status !== 'ok').length,
      },
    };
  }

  /**
   * Confirms a pending dose: taken, and a usage entry lowers the remaining (AC-019.1). The
   * optional site is the injection site the person used; the caller validates it against the
   * rotation of the member the cycle belongs to (001/FR-022, decision 0019 item 18, XNU-175).
   */
  async confirm(
    customer: CustomerContext,
    id: string,
    siteId: string | null = null,
  ): Promise<ScheduleResult<DoseRecord>> {
    const dose = await this.#own(customer, id);
    if (!dose) {
      return { status: 'not_found' };
    }
    if (dose.state !== 'pending') {
      return refused('not_pending');
    }
    const item = await this.#inventory.item(customer.groupId, dose.itemId);
    if (!item || dose.doseMg > item.remainingMg) {
      return refused('amount_over_remaining');
    }
    const now = this.#clock.now();
    const entry = {
      id: this.#ids.next(),
      itemId: dose.itemId,
      quantityMg: dose.doseMg,
      kind: 'dose',
      at: now,
      ...(siteId === null ? {} : { siteId }),
    } as const;
    const outcome = await this.#store.decide(customer.groupId, id, {
      state: 'taken', decidedAt: now, origin: 'manual', entry,
    });
    return this.#decided(customer, id, outcome, 'not_pending');
  }

  /**
   * Confirms several pending doses of the same member at the same time as one shot (001/FR-039,
   * AC-039.1): one deduction per product, one site, one note, and every usage entry pointing at
   * the same group. The store claims every dose in one transaction before writing anything, so
   * a race on one dose saves nothing ('stale') and the usage guard rolls the whole shot back
   * when an item cannot cover its product ('over_remaining').
   */
  async confirmCombined(
    customer: CustomerContext,
    doseIds: string[],
    siteId: string | null,
    note: string | null,
  ): Promise<ScheduleResult<DoseRecord[]>> {
    const ids = [...new Set(doseIds)];
    if (ids.length < 2) {
      return refused('not_combinable');
    }
    const doses = await Promise.all(ids.map((id) => this.#own(customer, id)));
    if (doses.some((dose) => dose === null)) {
      return { status: 'not_found' };
    }
    const picked = doses as DoseRecord[];
    const checked = checkCombinedInjection(picked.map((dose) => ({
      memberId: dose.memberId ?? customer.memberId,
      dueOn: dose.dueOn,
      dueTime: dose.dueTime,
      state: dose.state,
    })));
    if (checked.status === 'refused') {
      return refused(checked.code === 'not_pending' ? 'not_pending' : 'not_combinable');
    }
    const items = await Promise.all(
      picked.map((dose) => this.#inventory.item(customer.groupId, dose.itemId)),
    );
    if (items.some((item, index) => !item || picked[index]!.doseMg > item.remainingMg)) {
      return refused('amount_over_remaining');
    }
    const now = this.#clock.now();
    const groupId = this.#ids.next();
    const outcome = await this.#store.decideCombined(customer.groupId, {
      group: {
        id: groupId,
        memberId: picked[0]!.memberId ?? customer.memberId,
        siteId,
        note: note?.trim() || null,
        at: now,
      },
      doses: picked.map((dose) => ({
        doseId: dose.id,
        entry: {
          id: this.#ids.next(),
          itemId: dose.itemId,
          quantityMg: dose.doseMg,
          kind: 'dose',
          at: now,
          siteId,
          injectionGroupId: groupId,
        },
      })),
      decidedAt: now,
    });
    if (outcome === 'stale') {
      return refused('not_pending');
    }
    if (outcome === 'over_remaining') {
      return refused('amount_over_remaining');
    }
    const decided = await Promise.all(picked.map((dose) => this.#own(customer, dose.id)));
    return { status: 'ok', value: decided.flatMap((dose) => (dose ? [dose] : [])) };
  }

  /** Rejects a pending dose; the inventory does not change (AC-019.2). */
  async reject(customer: CustomerContext, id: string): Promise<ScheduleResult<DoseRecord>> {
    const dose = await this.#own(customer, id);
    if (!dose) {
      return { status: 'not_found' };
    }
    if (dose.state !== 'pending') {
      return refused('not_pending');
    }
    const outcome = await this.#store.decide(customer.groupId, id, {
      state: 'rejected', decidedAt: this.#clock.now(), origin: null,
    });
    return this.#decided(customer, id, outcome, 'not_pending');
  }

  /** Returns a taken or rejected dose to pending; a confirmation's entry is removed. */
  async undo(customer: CustomerContext, id: string): Promise<ScheduleResult<DoseRecord>> {
    const dose = await this.#own(customer, id);
    if (!dose) {
      return { status: 'not_found' };
    }
    if (dose.state === 'pending') {
      return refused('not_decided');
    }
    const outcome = await this.#store.decide(customer.groupId, id, {
      state: 'pending',
      decidedAt: null,
      origin: null,
      ...(dose.usageLogId ? { removeEntryId: dose.usageLogId } : {}),
      ...(dose.batchId ? { removeBatchId: dose.batchId } : {}),
    });
    return this.#decided(customer, id, outcome, 'not_decided');
  }

  /**
   * Takes each pending dose of an earlier day, as a confirmation would, and each dose of the
   * day whose routine window already ended (001/FR-038, AC-038.2). A dose whose amount passes
   * the item's remaining stays pending, so the person decides it.
   */
  async #close(groupId: string, day: string, localTime: string): Promise<void> {
    const doses = [
      ...await this.#store.closable(groupId, day),
      ...await this.#store.closableToday(groupId, day, localTime),
    ];
    await doses.reduce(async (previous, dose) => {
      await previous;
      const item = await this.#inventory.item(groupId, dose.itemId);
      if (!item || dose.doseMg > item.remainingMg) {
        return;
      }
      const now = this.#clock.now();
      await this.#store.decide(groupId, dose.id, {
        state: 'taken',
        decidedAt: now,
        origin: 'automatic',
        autoClosed: true,
        entry: {
          id: this.#ids.next(), itemId: dose.itemId, quantityMg: dose.doseMg, kind: 'dose', at: now,
        },
      });
    }, Promise.resolve());
  }

  /** Replaces the quantity and note of a pending dose (FR-019). Inventory does not change. */
  async editDose(
    customer: CustomerContext,
    id: string,
    input: { doseMg: number; note?: string | null | undefined },
  ): Promise<ScheduleResult<DoseRecord>> {
    const dose = await this.#own(customer, id);
    if (!dose) {
      return { status: 'not_found' };
    }
    if (dose.state !== 'pending') {
      return refused('not_pending');
    }
    if (!(input.doseMg > 0)) {
      return refused('dose_invalid');
    }
    const item = await this.#inventory.item(customer.groupId, dose.itemId);
    if (!item || input.doseMg > item.remainingMg) {
      return refused('amount_over_remaining');
    }
    const note = input.note === undefined ? dose.note : (input.note?.trim() || null);
    const saved = await this.#store.updateDose(customer.groupId, id, input.doseMg, note);
    return saved ? this.#found(customer, id) : refused('not_pending');
  }

  /**
   * Logs retroactive amounts and, when their sum equals a pending dose of that item today,
   * marks that dose confirmed without a second deduction (FR-020, AC-020.2).
   */
  async recordBatch(
    customer: CustomerContext,
    input: { itemId: string; amountsMg: number[] },
  ): Promise<ScheduleResult<{ deductedMg: number; confirmed: boolean }>> {
    if (input.amountsMg.length < 2 || input.amountsMg.some((amount) => !(amount > 0))) {
      return refused('dose_invalid');
    }
    const item = await this.#inventory.item(customer.groupId, input.itemId);
    if (!item) {
      return { status: 'not_found' };
    }
    if (item.state !== 'in_use') {
      return refused('not_in_use');
    }
    const sum = input.amountsMg.reduce((total, amount) => total + amount, 0);
    if (sum > item.remainingMg) {
      return refused('amount_over_remaining');
    }
    const { doses } = await this.today(customer);
    const pending = doses.filter((dose) => dose.itemId === input.itemId && dose.state === 'pending');
    const covered = pending.find((dose) => (
      logRetroactiveBatch(item.remainingMg, input.amountsMg, dose.doseMg).today === 'confirmed'
    ));
    const now = this.#clock.now();
    const batchId = this.#ids.next();
    const saved = await this.#store.recordBatch(customer.groupId, {
      entries: input.amountsMg.map((quantityMg) => ({
        id: this.#ids.next(),
        itemId: input.itemId,
        quantityMg,
        batchId,
        at: now,
      })),
      confirmDoseIds: covered ? [covered.id] : [],
      decidedAt: now,
    });
    if (saved === 'over_remaining') {
      return refused('amount_over_remaining');
    }
    if (saved === 'stale') {
      return refused('not_pending');
    }
    return { status: 'ok', value: { deductedMg: sum, confirmed: covered !== undefined } };
  }

  /** Maps a store outcome: a dose another request decided first is refused, not overwritten. */
  #decided(
    customer: CustomerContext,
    id: string,
    outcome: DecideOutcome,
    staleCode: 'not_pending' | 'not_decided',
  ): Promise<ScheduleResult<DoseRecord>> | ScheduleResult<DoseRecord> {
    if (outcome === 'over_remaining') {
      return refused('amount_over_remaining');
    }
    if (outcome === 'stale') {
      return refused(staleCode);
    }
    return this.#found(customer, id);
  }

  /**
   * The dose when the caller may see it: the owner sees every dose of the group, any other member
   * only the doses of their own cycles (decision 0011). Another member's dose reads as missing.
   */
  async find(customer: CustomerContext, id: string): Promise<DoseRecord | null> {
    return this.#own(customer, id);
  }

  async #own(customer: CustomerContext, id: string): Promise<DoseRecord | null> {
    const dose = await this.#store.dose(customer.groupId, id);
    return dose && DoseSchedule.#visible(customer, dose) ? dose : null;
  }

  static #visible(customer: CustomerContext, dose: DoseRecord): boolean {
    return customer.role === 'owner' || dose.memberId === customer.memberId;
  }

  async #found(customer: CustomerContext, id: string): Promise<ScheduleResult<DoseRecord>> {
    const dose = await this.#own(customer, id);
    return dose ? { status: 'ok', value: dose } : { status: 'not_found' };
  }

  /** Plans the doses of one local day for active protocols whose item is in use. */
  async #planDay(customer: CustomerContext, day: string): Promise<void> {
    const protocols = (await this.#store.protocols(customer.groupId)).filter((protocol) => (
      protocol.state === 'active'
      && protocol.doseMg !== null
      && protocol.times.length > 0
      && ProtocolCalendar.due({
        frequency: protocol.frequency,
        startedOn: protocol.startedOn,
        day,
        weekdays: DoseSchedule.#dueWeekdays(protocol),
        intervalDays: protocol.intervalDays,
      })
    ));
    const items = await this.#inventory.items(customer.groupId, false);
    const usable = new Set(items
      .filter((item) => item.state === 'in_use' && (item.expiresOn === null || item.expiresOn >= day))
      .map((item) => item.id));
    const allWindows = await this.#windows.allWindows(customer.groupId);
    const planned = await Promise.all(protocols
      .filter((protocol) => usable.has(protocol.itemId))
      .map(async (protocol) => {
        const effective = RoutineWindows.effective(allWindows, protocol.memberId);
        const phaseDose = await this.#phaseDose(customer, protocol, day);
        return protocol.times.map((time) => ({
          id: this.#ids.next(),
          protocolId: protocol.id,
          itemId: protocol.itemId,
          name: protocol.name,
          dueOn: day,
          dueTime: time,
          doseMg: phaseDose ?? protocol.doseMg ?? 0,
          windowId: protocol.windowId ?? RoutineWindows.containing(effective, time)?.id ?? null,
        }));
      }));
    await this.#store.plan(customer.groupId, planned.flat());
  }

  static #calendarDay(day: string): boolean {
    if (!/^\d{4}-\d{2}-\d{2}$/u.test(day)) {
      return false;
    }
    const year = Number(day.slice(0, 4));
    const month = Number(day.slice(5, 7));
    const date = Number(day.slice(8, 10));
    const utc = new Date(Date.UTC(year, month - 1, date));
    return utc.getUTCFullYear() === year
      && utc.getUTCMonth() === month - 1
      && utc.getUTCDate() === date;
  }

  static #monday(day: string): string {
    const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
    return LocalCalendar.shift(day, weekday === 0 ? -6 : 1 - weekday);
  }

  async #today(customer: CustomerContext): Promise<string> {
    return (await this.#calendar(customer)).dayOf(this.#clock.now());
  }

  async #calendar(customer: CustomerContext): Promise<LocalCalendar> {
    const stored = await this.#store.groupTimeZone(customer.groupId);
    return new LocalCalendar(DoseSchedule.#zone(stored, customer.timeZone));
  }

  /** A protocol window must name a window of the group (001/FR-038); null always passes. */
  async #windowKnown(groupId: string, windowId: string | null): Promise<boolean> {
    if (windowId === null) {
      return true;
    }
    return (await this.#windows.allWindows(groupId)).some((window) => window.id === windowId);
  }

  /** A stored zone the runtime cannot use falls back to the account zone. */
  static #zone(stored: string | null, fallback: string): string {
    const candidate = stored && stored.length > 0 ? stored : fallback;
    try {
      Intl.DateTimeFormat('en-US', { timeZone: candidate });
      return candidate;
    } catch {
      // Expected: this time zone has no known name.
      return fallback;
    }
  }

  static #dueWeekdays(protocol: ProtocolRecord): number[] {
    if (protocol.weekdays.length > 0) {
      return protocol.weekdays;
    }
    if (protocol.weekday === null) {
      return [];
    }
    return [protocol.weekday];
  }

  static #scheduleInput(input: NewProtocolInput): ScheduleResult<{
    doseMg: number;
    frequency: Frequency;
    weekday: number | null;
    weekdays: number[];
    intervalDays: number | null;
    times: string[];
    phases: ProtocolPhase[];
    windowId: string | null;
  }> {
    const phases = DoseSchedule.#phases(input.phases);
    if (phases === 'phases_invalid') {
      return refused('phases_invalid');
    }
    const weekdays = input.weekdays ?? (input.weekday === null || input.weekday === undefined
      ? []
      : [input.weekday]);
    const checked = ProtocolCalendar.check({
      doseMg: input.doseMg,
      frequency: input.frequency,
      weekdays,
      intervalDays: input.intervalDays ?? null,
      times: input.times,
    });
    if (checked.status === 'refused') {
      return refused(checked.code);
    }
    const first = checked.value.weekdays[0] ?? null;
    return {
      status: 'ok',
      value: {
        doseMg: checked.value.doseMg,
        frequency: checked.value.frequency,
        weekday: first,
        weekdays: checked.value.weekdays,
        intervalDays: checked.value.intervalDays,
        times: checked.value.times,
        phases,
        windowId: input.windowId ?? null,
      },
    };
  }

  /**
   * 001/FR-016 (AC-016.1): at most two phases, each with a positive dose and one end shape;
   * a first phase that never ends would strand the second, so it must end after its doses.
   * Absent phases normalize to an empty list — a single-dose use.
   */
  static #phases(input: ProtocolPhase[] | undefined): ProtocolPhase[] | 'phases_invalid' {
    if (input === undefined) {
      return [];
    }
    const dayPattern = /^\d{4}-\d{2}-\d{2}$/u;
    const wellFormed = input.length <= 2 && input.every((phase) => (
      phase.doseMg > 0
      && phase.doseMg <= 1_000_000
      && (phase.endAfterDoses === null
        || (Number.isInteger(phase.endAfterDoses) && phase.endAfterDoses >= 1))
      && (phase.endOn === null || dayPattern.test(phase.endOn))
    ));
    if (!wellFormed || (input.length === 2 && input[0]!.endAfterDoses === null)) {
      return 'phases_invalid';
    }
    return input;
  }
}

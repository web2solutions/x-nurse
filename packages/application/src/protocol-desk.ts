import { LocalCalendar, ProtocolCalendar } from '@x-nurse/domain';
import type { CustomerContext, InventoryStore } from './inventory-ports';
import type { Clock } from './ports';
import type {
  AdjustmentRecord, ProtocolDetailPatch, ScheduleStore,
} from './schedule-ports';

export type AdherenceView = {
  scheduled: number;
  taken: number;
  skipped: number;
  percentage: number;
  /** Days the linked item's remaining lasts at the current daily dose; null when unknown. */
  daysLeft: number | null;
};

export type DeskResult<T> =
  | { status: 'ok'; value: T }
  | { status: 'not_found' }
  | { status: 'refused'; code: 'not_editable' };

/**
 * The protocol detail of 012/FR-001, the adherence of 012/FR-003 (001/FR-021), and the
 * adjustments of 012/FR-004. The lifecycle itself stays in DoseSchedule.
 */
export default class ProtocolDesk {
  readonly #store: ScheduleStore;

  readonly #inventory: InventoryStore;

  readonly #clock: Clock;

  constructor(store: ScheduleStore, inventory: InventoryStore, clock: Clock) {
    this.#store = store;
    this.#inventory = inventory;
    this.#clock = clock;
  }

  /** Saves the detail fields; a completed protocol is not editable (012/AC-001.1). */
  async updateDetail(
    customer: CustomerContext,
    id: string,
    patch: ProtocolDetailPatch,
  ): Promise<DeskResult<null>> {
    const protocol = await this.#store.protocol(customer.groupId, id);
    if (!protocol) {
      return { status: 'not_found' };
    }
    if (protocol.state === 'completed') {
      return { status: 'refused', code: 'not_editable' };
    }
    const saved = await this.#store.updateProtocolDetail(customer.groupId, id, patch);
    return saved ? { status: 'ok', value: null } : { status: 'not_found' };
  }

  adjustments(customer: CustomerContext, id: string): Promise<AdjustmentRecord[]> {
    return this.#store.adjustments(customer.groupId, id);
  }

  /**
   * The adherence of the last 30 days (012/AC-003.1): every scheduled dose of the window,
   * the taken share as a whole percentage, and how long the linked item lasts at the
   * protocol's current daily dose.
   */
  async adherence(customer: CustomerContext, id: string): Promise<DeskResult<AdherenceView>> {
    const protocol = await this.#store.protocol(customer.groupId, id);
    if (!protocol) {
      return { status: 'not_found' };
    }
    const stored = await this.#store.groupTimeZone(customer.groupId);
    const calendar = new LocalCalendar(stored ?? customer.timeZone);
    const today = calendar.dayOf(this.#clock.now());
    const counts = await this.#store.doseCounts(
      customer.groupId,
      id,
      LocalCalendar.shift(today, -29),
      today,
    );
    const percentage = counts.scheduled === 0
      ? 0
      : Math.round((counts.taken / counts.scheduled) * 100);
    return {
      status: 'ok',
      value: { ...counts, percentage, daysLeft: await this.#daysLeft(customer, protocol, today) },
    };
  }

  /** The item's remaining divided by the average daily consumption of the next 30 days. */
  async #daysLeft(
    customer: CustomerContext,
    protocol: {
      itemId: string; doseMg: number | null; frequency: Parameters<typeof ProtocolCalendar.due>[0]['frequency'];
      startedOn: string; weekday: number | null; weekdays: number[]; intervalDays: number | null;
      times: string[];
    },
    today: string,
  ): Promise<number | null> {
    if (protocol.doseMg === null || protocol.times.length === 0) {
      return null;
    }
    let { weekdays } = protocol;
    if (weekdays.length === 0 && protocol.weekday !== null) {
      weekdays = [protocol.weekday];
    }
    if (weekdays.length === 0) {
      weekdays = [];
    }
    let dueDays = 0;
    for (let offset = 0; offset < 30; offset += 1) {
      const day = LocalCalendar.shift(today, offset);
      if (ProtocolCalendar.due({
        frequency: protocol.frequency,
        startedOn: protocol.startedOn,
        day,
        weekdays,
        intervalDays: protocol.intervalDays,
      })) {
        dueDays += 1;
      }
    }
    const totalMg = dueDays * protocol.times.length * protocol.doseMg;
    if (totalMg === 0) {
      return null;
    }
    const item = await this.#inventory.item(customer.groupId, protocol.itemId);
    if (!item) {
      return null;
    }
    return Math.floor(item.remainingMg / (totalMg / 30));
  }
}

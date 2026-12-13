import { LocalCalendar, ProtocolCalendar } from '@x-nurse/domain';
import type { CustomerContext } from './inventory-ports';
import type { Clock, IdSource, TokenCodec } from './ports';
import type { ProtocolRecord, ScheduleStore } from './schedule-ports';

/** Ports and rules of Compartilhar (012/FR-040..FR-042; 001/FR-030, FR-045). */

export type LinkRow = {
  id: string;
  protocolId: string;
  protocolName: string;
  token: string;
  active: boolean;
  createdAt: Date;
};

export type CalendarRow = { token: string; active: boolean; createdAt: Date };

export interface SharingStore {
  links(groupId: string): Promise<LinkRow[]>;
  /** The active link of the protocol, or a new one; never a second active (012/FR-040). */
  ensureLink(
    groupId: string,
    row: { id: string; protocolId: string; token: string; at: Date },
  ): Promise<LinkRow>;
  revokeLink(groupId: string, id: string): Promise<boolean>;
  calendar(groupId: string): Promise<CalendarRow | null>;
  /** Replaces any active token (012 §10); the group keeps at most one. */
  replaceCalendar(
    groupId: string,
    row: { id: string; token: string; at: Date },
  ): Promise<CalendarRow>;
  revokeCalendar(groupId: string): Promise<boolean>;
  memberName(groupId: string, memberId: string | null): Promise<string | null>;
}

/** The active-row lookup the public routes run as app_public (decision 0023 plan §4). */
export interface PublicSharingLookup {
  protocolLink(token: string): Promise<{ groupId: string; protocolId: string } | null>;
  calendarToken(token: string): Promise<{ groupId: string } | null>;
}

export type PublicProtocolView = {
  name: string;
  description: string;
  substance: {
    product: string;
    doseMg: number | null;
    frequency: string;
    times: string[];
    weekdays: number[];
    intervalDays: number | null;
  };
  startedOn: string | null;
  plannedEnd: string | null;
};

export type PublicCalendarDay = {
  day: string;
  doses: { time: string; substance: string; doseMg: number; member: string }[];
};

/**
 * Protocol links and the calendar token (012/FR-040..FR-042). Public reads release only what
 * 001/FR-030 and FR-045 allow: name, substance, dose, and times; time, substance, dose, and
 * member. Nothing of inventory, health notes, or progress.
 */
export default class SharingDesk {
  readonly #store: SharingStore;

  readonly #lookup: PublicSharingLookup;

  readonly #schedule: ScheduleStore;

  readonly #ids: IdSource;

  readonly #tokens: TokenCodec;

  readonly #clock: Clock;

  constructor(
    store: SharingStore,
    lookup: PublicSharingLookup,
    schedule: ScheduleStore,
    ids: IdSource,
    tokens: TokenCodec,
    clock: Clock,
  ) {
    this.#store = store;
    this.#lookup = lookup;
    this.#schedule = schedule;
    this.#ids = ids;
    this.#tokens = tokens;
    this.#clock = clock;
  }

  view(customer: CustomerContext): Promise<{ links: LinkRow[]; calendar: CalendarRow | null }> {
    return Promise.all([
      this.#store.links(customer.groupId),
      this.#store.calendar(customer.groupId),
    ]).then(([links, calendar]) => ({ links, calendar }));
  }

  async shareProtocol(customer: CustomerContext, protocolId: string): Promise<LinkRow | null> {
    const protocol = await this.#schedule.protocol(customer.groupId, protocolId);
    if (!protocol) {
      return null;
    }
    const row = await this.#store.ensureLink(customer.groupId, {
      id: this.#ids.next(),
      protocolId,
      token: this.#tokens.newToken(),
      at: this.#clock.now(),
    });
    return { ...row, protocolName: protocol.name };
  }

  revokeLink(customer: CustomerContext, id: string): Promise<boolean> {
    return this.#store.revokeLink(customer.groupId, id);
  }

  ensureCalendar(customer: CustomerContext): Promise<CalendarRow> {
    return this.#store.replaceCalendar(customer.groupId, {
      id: this.#ids.next(),
      token: this.#tokens.newToken(),
      at: this.#clock.now(),
    });
  }

  revokeCalendar(customer: CustomerContext): Promise<boolean> {
    return this.#store.revokeCalendar(customer.groupId);
  }

  /** The visitor's read-only protocol (012/AC-040.1); a revoked link reads as missing. */
  async publicProtocol(token: string): Promise<PublicProtocolView | null> {
    const link = await this.#lookup.protocolLink(token);
    if (!link) {
      return null;
    }
    const protocol = await this.#schedule.protocol(link.groupId, link.protocolId);
    if (!protocol) {
      return null;
    }
    return {
      name: protocol.name,
      description: protocol.description,
      substance: {
        product: protocol.name,
        doseMg: protocol.doseMg,
        frequency: protocol.frequency,
        times: protocol.times,
        weekdays: protocol.weekdays,
        intervalDays: protocol.intervalDays,
      },
      startedOn: protocol.startedOn,
      plannedEnd: protocol.plannedEnd,
    };
  }

  /** The visitor's next seven days (012/AC-041.1): time, substance, dose, and member. */
  async publicCalendar(token: string): Promise<PublicCalendarDay[] | null> {
    const found = await this.#lookup.calendarToken(token);
    if (!found) {
      return null;
    }
    const stored = await this.#schedule.groupTimeZone(found.groupId);
    const calendar = new LocalCalendar(stored ?? 'UTC');
    const today = calendar.dayOf(this.#clock.now());
    const protocols = (await this.#schedule.protocols(found.groupId)).filter(
      (protocol) => (
        protocol.state === 'active' && protocol.doseMg !== null && protocol.times.length > 0
      ),
    );
    // Resolve every member name once, then the days are pure mapping.
    const names = new Map<string, string>();
    await protocols.reduce(async (previous, protocol) => {
      await previous;
      const member = await this.#store.memberName(found.groupId, protocol.memberId);
      names.set(protocol.id, member ?? '');
    }, Promise.resolve());
    return Array.from({ length: 7 }, (_, offset) => {
      const day = LocalCalendar.shift(today, offset);
      const doses = protocols
        .filter((protocol) => ProtocolCalendar.due({
          frequency: protocol.frequency,
          startedOn: protocol.startedOn,
          day,
          weekdays: SharingDesk.#weekdays(protocol),
          intervalDays: protocol.intervalDays,
        }))
        .flatMap((protocol) => protocol.times.map((time) => ({
          time,
          substance: protocol.name,
          doseMg: protocol.doseMg ?? 0,
          member: names.get(protocol.id) ?? '',
        })))
        .sort((a, b) => a.time.localeCompare(b.time));
      return { day, doses };
    });
  }

  static #weekdays(protocol: ProtocolRecord): number[] {
    if (protocol.weekdays.length > 0) {
      return protocol.weekdays;
    }
    return protocol.weekday === null ? [] : [protocol.weekday];
  }
}

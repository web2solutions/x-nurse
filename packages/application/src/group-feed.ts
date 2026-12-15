import { LocalCalendar, localInstant } from '@x-nurse/domain';
import type { AlertsStore, FeedFact, FeedSource } from './alert-ports';
import type { CustomerContext } from './inventory-ports';

/**
 * The group feed (001/FR-025, AC-025.1): the facts of one local day — protocol started, dose
 * confirmed, item reconstituted, expiry, and low stock — derived on read from the group's own
 * records, newest first. Nothing is stored: 004 keeps no notification table, so the feed can
 * never disagree with the records it derives from.
 */
export default class GroupFeed {
  readonly #store: AlertsStore;

  constructor(store: AlertsStore) {
    this.#store = store;
  }

  async day(customer: CustomerContext, day: string): Promise<FeedFact[]> {
    const source = await this.#store.feedSource(customer.groupId, day, customer.timeZone);
    const facts = GroupFeed.#facts(source, day, customer.timeZone);
    return facts.sort((a, b) => b.at.getTime() - a.at.getTime());
  }

  static #facts(source: FeedSource, day: string, timeZone: string): FeedFact[] {
    // Day-level facts (expiry, low stock) anchor at the day's start so timed facts stay on top.
    const dayStart = localInstant(day, '00:00', timeZone);
    return [
      ...source.protocolsStarted.map((row): FeedFact => ({
        kind: 'protocol_started', at: row.createdAt, refId: row.id, name: row.name, detail: '',
      })),
      ...source.dosesConfirmed.map((row): FeedFact => ({
        kind: 'dose_confirmed',
        at: row.decidedAt,
        refId: row.id,
        name: row.name,
        detail: `${row.doseMg}`,
      })),
      ...source.itemsReconstituted.map((row): FeedFact => ({
        kind: 'item_reconstituted', at: row.at, refId: row.id, name: row.name, detail: '',
      })),
      ...source.itemsExpiring.map((row): FeedFact => ({
        kind: 'expiry', at: dayStart, refId: row.id, name: row.name, detail: row.expiresOn,
      })),
      ...source.itemsLow.map((row): FeedFact => ({
        kind: 'low_stock', at: dayStart, refId: row.id, name: row.name, detail: `${row.remainingMg}`,
      })),
    ];
  }

  /** Today in the customer's zone — the day the screen opens on. */
  static today(timeZone: string, now: Date): string {
    return new LocalCalendar(timeZone).dayOf(now);
  }
}

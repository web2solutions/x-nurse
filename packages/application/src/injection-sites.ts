import { nextInjectionSite } from '@x-nurse/domain';
import type { CustomerContext } from './inventory-ports';
import type DoseSchedule from './dose-schedule';
import type { InjectionSiteRecord, InjectionSiteStore } from './injection-site-ports';
import type { IdSource } from './ports';
import type { ScheduleResult } from './dose-schedule';
import type { DoseRecord } from './schedule-ports';

export type InjectionSiteRefusal = 'label_invalid' | 'site_unknown';

export type InjectionSiteRefused = { status: 'refused'; code: InjectionSiteRefusal };

export type InjectionSiteResult<T> =
  | { status: 'ok'; value: T }
  | InjectionSiteRefused;

const refused = (code: InjectionSiteRefusal) => ({ status: 'refused', code }) as const;

/**
 * The injection sites and the rotation suggestion (001/FR-022, FR-044, AC-022.1, AC-044.1;
 * decision 0019 item 18). The eight initial sites belong to the system and are the same for
 * everyone; a site a person adds belongs to that member, so the rotation of a dose follows the
 * body of the member the cycle belongs to — never the caller's own list when those differ.
 */
export default class InjectionSites {
  readonly #store: InjectionSiteStore;

  readonly #schedule: DoseSchedule;

  readonly #ids: IdSource;

  constructor(store: InjectionSiteStore, schedule: DoseSchedule, ids: IdSource) {
    this.#store = store;
    this.#schedule = schedule;
    this.#ids = ids;
  }

  /** The system's sites plus the caller's own, in rotation order (FR-044). */
  list(customer: CustomerContext): Promise<InjectionSiteRecord[]> {
    return this.#store.list(customer);
  }

  /**
   * Adds a site that belongs to the caller's member (decision 0019 item 18). The label is what
   * the person sees on the suggestion; the code is internal and unique per owner.
   */
  async add(
    customer: CustomerContext,
    label: string,
  ): Promise<InjectionSiteResult<InjectionSiteRecord>> {
    const clean = label.trim();
    if (clean.length === 0 || clean.length > 60) {
      return refused('label_invalid');
    }
    const site: InjectionSiteRecord = {
      id: this.#ids.next(),
      code: '',
      label: clean,
      memberId: customer.memberId,
    };
    site.code = `personal-${site.id.slice(0, 8)}`;
    await this.#store.insert(customer, site);
    return { status: 'ok', value: site };
  }

  /**
   * The day with a rotation suggestion on each dose (FR-022, AC-044.1). The suggestion is the
   * next site of the dose's member sequence after the last site that member recorded for the
   * dose's product; with no recorded site it is the first of the sequence.
   */
  async today(customer: CustomerContext): Promise<{
    day: string;
    doses: (DoseRecord & { suggestedSite: InjectionSiteRecord | null })[];
    earlier: DoseRecord[];
  }> {
    const base = await this.#schedule.today(customer);
    const protocols = await this.#schedule.protocols(customer);
    const productOf = new Map(protocols.map((protocol) => [protocol.id, protocol.productId]));
    const memberOf = (dose: DoseRecord) => dose.memberId ?? customer.memberId;
    const memberIds = [...new Set(base.doses.map(memberOf))];
    const pairs = base.doses.flatMap((dose) => {
      const productId = productOf.get(dose.protocolId);
      return productId === undefined ? [] : [{ memberId: memberOf(dose), productId }];
    });
    const uniquePairs = [
      ...new Map(pairs.map((pair) => [`${pair.memberId}:${pair.productId}`, pair])).values(),
    ];
    const [sequenceEntries, lastEntries] = await Promise.all([
      Promise.all(
        memberIds.map(async (memberId) => [
          memberId,
          await this.#store.list({ groupId: customer.groupId, memberId }),
        ] as const),
      ),
      Promise.all(
        uniquePairs.map(async ({ memberId, productId }) => [
          `${memberId}:${productId}`,
          await this.#store.lastSiteId({ groupId: customer.groupId, memberId }, productId),
        ] as const),
      ),
    ]);
    const sequenceOf = new Map<string, InjectionSiteRecord[]>(sequenceEntries);
    const lastOf = new Map<string, string | null>(lastEntries);
    const doses = base.doses.map((dose) => {
      const memberId = memberOf(dose);
      const sequence = sequenceOf.get(memberId) ?? [];
      const productId = productOf.get(dose.protocolId) ?? null;
      const lastId = productId === null ? null : lastOf.get(`${memberId}:${productId}`) ?? null;
      const lastCode = lastId === null
        ? null
        : (sequence.find((site) => site.id === lastId)?.code ?? null);
      const nextCode = nextInjectionSite(
        sequence.map((site) => site.code),
        lastCode,
      );
      return {
        ...dose,
        suggestedSite: sequence.find((site) => site.code === nextCode) ?? null,
      };
    });
    return { ...base, doses };
  }

  /**
   * Confirms a dose recording the site it used; the site must belong to the rotation of the
   * member the cycle belongs to (decision 0019 item 18). Without a site it is a plain
   * confirmation: following the suggestion is the person's choice (AC-022.1).
   */
  async confirmDose(
    customer: CustomerContext,
    doseId: string,
    siteId: string | null,
  ): Promise<ScheduleResult<DoseRecord> | InjectionSiteRefused> {
    if (siteId === null) {
      return this.#schedule.confirm(customer, doseId, null);
    }
    const dose = await this.#schedule.find(customer, doseId);
    if (!dose) {
      return { status: 'not_found' };
    }
    const memberId = dose.memberId ?? customer.memberId;
    const sequence = await this.#store.list({ groupId: customer.groupId, memberId });
    if (!sequence.some((site) => site.id === siteId)) {
      return refused('site_unknown');
    }
    return this.#schedule.confirm(customer, doseId, siteId);
  }

  /**
   * Confirms several doses of the same member at the same time as one shot (001/FR-039,
   * AC-039.1). The shot has one site, validated against the rotation of the member the doses
   * belong to; the schedule refuses doses of mixed members or mixed times as 'not_combinable'.
   */
  async confirmCombined(
    customer: CustomerContext,
    doseIds: string[],
    siteId: string | null,
    note: string | null,
  ): Promise<ScheduleResult<DoseRecord[]> | InjectionSiteRefused> {
    if (siteId === null) {
      return this.#schedule.confirmCombined(customer, doseIds, null, note);
    }
    const doses = await Promise.all(doseIds.map((id) => this.#schedule.find(customer, id)));
    const first = doses.find((dose) => dose !== null);
    if (!first) {
      return { status: 'not_found' };
    }
    const memberId = first.memberId ?? customer.memberId;
    const sequence = await this.#store.list({ groupId: customer.groupId, memberId });
    if (!sequence.some((site) => site.id === siteId)) {
      return refused('site_unknown');
    }
    return this.#schedule.confirmCombined(customer, doseIds, siteId, note);
  }
}

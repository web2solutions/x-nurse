import { recordHourlyRate } from '@x-nurse/domain';
import type { OperationsStore } from './operations-desk';

/** A USD-BRL quote read from a rate source; `at` is the bulletin's time. */
export type SourceQuote = { value: number; at: Date };

/**
 * The hourly USD-BRL source the refresh job reads (002/FR-012); null when the source does
 * not answer or its body cannot be read, so the job keeps the last rate and its time.
 */
export interface RateSource {
  latest(): Promise<SourceQuote | null>;
}

const isoHour = (at: Date): string => at.toISOString().slice(0, 13);

/**
 * The hourly PTAX refresh (002/FR-012, AC-012.1): a new bulletin writes one automatic rate
 * row for its hour and becomes the rate in use; the previous rows stay in history with their
 * hours. A source failure writes nothing and keeps the last rate (002/plan). The write
 * decision reuses the domain rule of one row per hour, so the job never duplicates an hour.
 */
export default class HourlyRateRefresh {
  readonly #source: RateSource;

  readonly #store: OperationsStore;

  readonly #clock: { now(): Date };

  constructor(ports: { source: RateSource; store: OperationsStore; clock: { now(): Date } }) {
    this.#source = ports.source;
    this.#store = ports.store;
    this.#clock = ports.clock;
  }

  async run(): Promise<{ affected: number; failures: number }> {
    const quote = await this.#source.latest();
    if (quote === null) {
      return { affected: 0, failures: 1 };
    }
    const hour = HourlyRateRefresh.#hourStart(quote.at);
    const history = (await this.#store.rates(48)).map((entry) => ({
      hour: isoHour(entry.effectiveHour),
      value: entry.rate,
      source: entry.source === 'manual' ? 'manual' as const : 'ptax' as const,
    }));
    const next = recordHourlyRate(history, { hour: isoHour(hour), value: quote.value });
    if (next.length === history.length) {
      return { affected: 0, failures: 0 };
    }
    await this.#store.saveAutomaticRate({
      effectiveHour: hour,
      rate: quote.value,
      at: this.#clock.now(),
    });
    return { affected: 1, failures: 0 };
  }

  /** The bulletin time truncated to its hour: one rate row per hour (AC-012.1). */
  static #hourStart(at: Date): Date {
    return new Date(Math.floor(at.getTime() / 3_600_000) * 3_600_000);
  }
}

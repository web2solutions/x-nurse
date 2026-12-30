const cheapMs = 5;
const share = 200;
const longestMs = 120_000;

/**
 * Keeps an answer that costs time for as long as its cost asks: half a percent of a processor
 * (040/NFR-001). A total of a whole day takes longer as the visits grow, and changes less each
 * second. A cheap answer is always new, and no answer is older than two minutes.
 */
export default class Sparing<T> {
  readonly #clock: () => number;

  #kept: { value: T; until: number } | null = null;

  constructor(clock: () => number = () => performance.now()) {
    this.#clock = clock;
  }

  read(make: () => T): T {
    const start = this.#clock();
    if (this.#kept && start < this.#kept.until) {
      return this.#kept.value;
    }
    const value = make();
    const end = this.#clock();
    const spent = end - start;
    this.#kept = spent <= cheapMs ? null
      : { value, until: end + Math.min(longestMs, spent * share) };
    return value;
  }
}

import type { AttemptStore } from '../attempt-limits';

/** In-memory attempt store for the feed rate limits (002/FR-021) in tests. */
export default class FakeAttemptStore implements AttemptStore {
  readonly #attempts: { key: string; at: Date }[] = [];

  async take(rules: { key: string; limit: number }[], since: Date, now: Date): Promise<boolean> {
    const over = rules.some((rule) => this.#since(rule.key, since) >= rule.limit);
    if (over) {
      return false;
    }
    rules.forEach((rule) => this.#attempts.push({ key: rule.key, at: now }));
    return true;
  }

  async reached(rules: { key: string; limit: number }[], since: Date): Promise<boolean> {
    return rules.some((rule) => this.#since(rule.key, since) >= rule.limit);
  }

  async record(keys: string[], now: Date): Promise<void> {
    keys.forEach((key) => this.#attempts.push({ key, at: now }));
  }

  #since(key: string, since: Date): number {
    return this.#attempts.filter((attempt) => attempt.key === key && attempt.at >= since).length;
  }
}

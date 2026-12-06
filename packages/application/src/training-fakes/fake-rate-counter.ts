import type { RateCounter } from '../training-ports';

export default class FakeRateCounter implements RateCounter {
  readonly #counts = new Map<string, number>();

  async count(bucket: string, memberId: string): Promise<number> {
    return this.#counts.get(`${bucket}:${memberId}`) ?? 0;
  }

  async increment(bucket: string, memberId: string): Promise<void> {
    const key = `${bucket}:${memberId}`;
    this.#counts.set(key, (this.#counts.get(key) ?? 0) + 1);
  }
}

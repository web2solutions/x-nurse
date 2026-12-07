import type { WeightStore } from '../training-ports';

export default class FakeWeightStore implements WeightStore {
  readonly #rows = new Map<string, number>();

  async upsert(memberId: string, localDay: string, weightKg: number): Promise<void> {
    this.#rows.set(`${memberId}:${localDay}`, weightKg);
  }

  async read(memberId: string, localDay: string): Promise<number | null> {
    return this.#rows.get(`${memberId}:${localDay}`) ?? null;
  }

  rowCount(): number {
    return this.#rows.size;
  }
}

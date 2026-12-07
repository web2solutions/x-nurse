import type { Clock } from './ports';
import type { WeightStore } from './training-ports';
import type { LocalDay } from './training-sessions';

export type WeightResult =
  | { status: 'ok'; value: { localDay: string; weightKg: number } }
  | { status: 'invalid'; fields: string[] };

/**
 * Body weight logged from training (007/FR-007): writes the spec 001 weight record, one row
 * per member per local day. A second log on that day updates the row. A weight above 700 kg
 * is refused, as in spec 001.
 */
export default class TrainingWeight {
  static readonly weightMaxKg = 700;

  readonly #weights: WeightStore;

  readonly #clock: Clock;

  readonly #localDay: LocalDay;

  constructor(weights: WeightStore, clock: Clock, localDay: LocalDay) {
    this.#weights = weights;
    this.#clock = clock;
    this.#localDay = localDay;
  }

  async log(memberId: string, weightKg: number): Promise<WeightResult> {
    if (!Number.isFinite(weightKg) || weightKg <= 0 || weightKg > TrainingWeight.weightMaxKg) {
      return { status: 'invalid', fields: ['weightKg'] };
    }
    const localDay = this.#localDay(this.#clock.now());
    await this.#weights.upsert(memberId, localDay, weightKg, this.#clock.now());
    return { status: 'ok', value: { localDay, weightKg } };
  }
}

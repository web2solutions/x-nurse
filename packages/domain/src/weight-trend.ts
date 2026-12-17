import LocalDayMath from './local-day';
import Rounding from './rounding';

export type WeightPoint = { readonly localDay: string; readonly weightKg: number };

export type WeightChange = {
  readonly first: WeightPoint;
  readonly last: WeightPoint;
  readonly changeKg: number;
  readonly spanDays: number;
};

/** The recorded weights of a member, one for each day that has one, in order. */
export default class WeightTrend {
  readonly #points: readonly WeightPoint[];

  constructor(points: readonly WeightPoint[]) {
    this.#points = points;
  }

  /** The weight of a day: the latest record up to it. */
  at(localDay: string): WeightPoint | null {
    return this.#points.filter((point) => point.localDay <= localDay).at(-1) ?? null;
  }

  /** Mean of the weights recorded in the seven days that end on the day (014/FR-021). */
  mean7(localDay: string): number | null {
    const recent = this.between(LocalDayMath.shift(localDay, -6), localDay);
    return recent.length === 0 ? null : Rounding.halfAwayFromZero(
      recent.reduce((sum, { weightKg }) => sum + weightKg, 0) / recent.length,
      2,
    );
  }

  between(from: string, to: string): WeightPoint[] {
    return this.#points.filter(({ localDay }) => localDay >= from && localDay <= to);
  }

  /** From the first to the last record of the range; null with fewer than two records. */
  change(from: string, to: string): WeightChange | null {
    const points = this.between(from, to);
    const first = points[0];
    const last = points.at(-1);
    return first === undefined || last === undefined || points.length < 2 ? null : {
      first,
      last,
      changeKg: Rounding.halfAwayFromZero(last.weightKg - first.weightKg, 2),
      spanDays: LocalDayMath.between(first.localDay, last.localDay),
    };
  }

  /**
   * The first record that reaches a target weight, looking from the day the target was set.
   * The weight of that day says whether the target is reached going down or going up.
   */
  reached(targetKg: number, setOn: string): WeightPoint | null {
    const start = this.at(setOn) ?? this.#points[0] ?? null;
    if (start === null || start.weightKg === targetKg) {
      return start;
    }
    const down = start.weightKg > targetKg;
    return this.#points.find(({ localDay, weightKg }) => (
      localDay > start.localDay && (down ? weightKg <= targetKg : weightKg >= targetKg)
    )) ?? null;
  }
}

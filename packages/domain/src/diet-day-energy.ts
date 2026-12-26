/**
 * Whether the dishes of one menu day can be offered as a day of food (029/FR-042). A dish of
 * unknown energy fails the day, so an unknown is never read as enough.
 */
export default class DietDayEnergy {
  /** The lowest day a published menu may have, in kcal, before any scaling. */
  static readonly minimum = 1200;

  readonly #calories: readonly (number | null)[];

  constructor(calories: readonly (number | null)[]) {
    this.#calories = calories;
  }

  isFullDay(): boolean {
    if (this.#calories.includes(null)) {
      return false;
    }
    const total = this.#calories.reduce<number>((sum, value) => sum + (value ?? 0), 0);
    return total >= DietDayEnergy.minimum;
  }
}

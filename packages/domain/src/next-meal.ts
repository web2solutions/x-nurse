import { mealSlots, type MealSlot } from './meal-slot';

export type MealState = 'free' | 'planned' | 'logged';

/** The hour each meal ends, in the order of the day; supper is what comes after. */
const ends: readonly [number, MealSlot][] = [
  [10, 'breakfast'], [12, 'morning-snack'], [15, 'lunch'], [18, 'afternoon-snack'], [22, 'dinner'],
];

/** The meal that comes next in a day (029/FR-010). */
export default class NextMeal {
  static slotAt(hour: number): MealSlot {
    return ends.find(([end]) => hour < end)?.[1] ?? 'supper';
  }

  /**
   * The next meal without a record, after the last one logged. A planned meal comes first: the
   * one of this hour or later, or else the last one the member left behind. Null closes the day.
   */
  static of(
    states: Readonly<Partial<Record<MealSlot, MealState>>>,
    now: MealSlot | null,
  ): MealSlot | null {
    const stateOf = (slot: MealSlot): MealState => states[slot] ?? 'free';
    const last = mealSlots.map(stateOf).lastIndexOf('logged');
    const open = mealSlots.slice(last + 1);
    const from = now === null ? 0 : mealSlots.indexOf(now);
    const ahead = open.filter((slot) => mealSlots.indexOf(slot) >= from);
    const planned = (slot: MealSlot): boolean => stateOf(slot) === 'planned';
    return ahead.find(planned) ?? open.filter(planned).at(-1) ?? ahead[0] ?? open[0] ?? null;
  }
}

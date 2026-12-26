import type { MealSlot } from './meal-slot';

/** What the choice of a dish needs to know. A dish of the member has no occasion. */
export type FittingDish = {
  readonly key: string;
  readonly occasion: string | null;
  /** The energy of one portion. */
  readonly calories: number;
};

export type FittedDish<Dish> = { readonly dish: Dish; readonly scale: number };

/** The usual part of the energy of a day in each meal; the sum is one. */
const shares: Readonly<Record<MealSlot, number>> = {
  breakfast: 0.2,
  'morning-snack': 0.1,
  lunch: 0.3,
  'afternoon-snack': 0.1,
  dinner: 0.25,
  supper: 0.05,
};

const small = ['snack', 'dessert'] as const;

const occasions: Readonly<Record<MealSlot, readonly string[]>> = {
  breakfast: ['breakfast'],
  'morning-snack': small,
  lunch: ['meal'],
  'afternoon-snack': small,
  dinner: ['meal'],
  supper: small,
};

const least = 0.5;
const most = 2;

/**
 * Which dishes fit a meal and at what size (029/FR-010, FR-012, FR-023). It is a calculation on
 * the energy left in the day, not advice: every dish stays between half and twice its portion.
 */
export default class DishFit {
  static suits(occasion: string | null, slot: MealSlot): boolean {
    return occasion === null || occasions[slot].includes(occasion);
  }

  /**
   * The energy to aim at in one meal: its share of what is left among the meals still free. A
   * day that is nearly full, or past its target, still gets half a usual meal, so no meal is
   * ever suggested away (029, section 10).
   */
  static aim(
    slot: MealSlot,
    free: readonly MealSlot[],
    day: { readonly left: number; readonly target: number },
  ): number {
    const open = [...new Set([slot, ...free])].reduce((sum, one) => sum + shares[one], 0);
    return Math.max(
      (Math.max(0, day.left) * shares[slot]) / open,
      (day.target * shares[slot]) / 2,
    );
  }

  /** Whether a food can be weighed and logged at every size a dish may take. */
  static measurable(grams: number): boolean {
    return Number((grams * least).toFixed(3)) > 0 && grams * most <= 10_000;
  }

  /** The size that brings a dish closest to the aim, by tenths. With no aim it is one portion. */
  static size(calories: number, aim: number | null): number {
    if (aim === null || calories <= 0) {
      return 1;
    }
    return Math.min(most, Math.max(least, Math.round((aim / calories) * 10) / 10));
  }

  /**
   * The dishes of a meal, the closest to the aim first. Among dishes that fit equally well, one
   * that was used less comes first, and then the one closest to its own portion.
   */
  static rank<Dish extends FittingDish>(
    dishes: readonly Dish[],
    slot: MealSlot,
    aim: number | null,
    uses: ReadonlyMap<string, number> = new Map(),
  ): FittedDish<Dish>[] {
    return dishes.filter(({ occasion }) => DishFit.suits(occasion, slot)).map((dish) => {
      const scale = DishFit.size(dish.calories, aim);
      const miss = aim === null || aim === 0
        ? 0
        : Math.round((Math.abs(dish.calories * scale - aim) / aim) * 10);
      return { dish, scale, order: [miss, uses.get(dish.key) ?? 0, Math.abs(scale - 1)] };
    }).sort((first, second) => (
      first.order.map((value, index) => value - second.order[index]!).find((gap) => gap !== 0)
        ?? first.dish.key.localeCompare(second.dish.key)
    )).map(({ dish, scale }) => ({ dish, scale }));
  }
}

import DishFit, { type FittingDish } from './dish-fit';
import type { MealSlot } from './meal-slot';

/** One day of the week to fill. A day that is over, or that stays as it is, has no free meal. */
export type FillDay = {
  readonly localDay: string;
  readonly target: number | null;
  /** The energy already logged or planned. */
  readonly spent: number;
  readonly free: readonly MealSlot[];
  /** The dishes already in the day. */
  readonly placed: readonly string[];
};

export type FilledMeal<Dish> = {
  readonly localDay: string;
  readonly mealSlot: MealSlot;
  readonly dish: Dish;
  readonly scale: number;
};

export type WeekFillResult<Dish> = {
  readonly filled: readonly FilledMeal<Dish>[];
  readonly unfilled: readonly { readonly localDay: string; readonly mealSlot: MealSlot }[];
};

/**
 * Chooses a dish for each free meal of a week (029/FR-023). It never touches a meal that has a
 * plan or a record. A dish is not repeated in a day or in the days beside it while another one
 * suits the meal.
 */
export default class WeekFill {
  static choose<Dish extends FittingDish>(
    days: readonly FillDay[],
    dishes: readonly Dish[],
  ): WeekFillResult<Dish> {
    const placed = days.map((day) => [...day.placed]);
    const uses = new Map<string, number>();
    const use = (key: string) => uses.set(key, (uses.get(key) ?? 0) + 1);
    days.forEach((day) => day.placed.forEach(use));
    const filled: FilledMeal<Dish>[] = [];
    const unfilled: { localDay: string; mealSlot: MealSlot }[] = [];
    days.forEach(({
      localDay, target, spent, free,
    }, index) => {
      let left = target === null ? 0 : target - spent;
      free.forEach((mealSlot, position) => {
        const aim = target === null
          ? null
          : DishFit.aim(mealSlot, free.slice(position), { left, target });
        const near = new Set([index - 1, index, index + 1].flatMap((one) => placed[one] ?? []));
        const ranked = DishFit.rank(dishes, mealSlot, aim, uses);
        const best = ranked.find(({ dish }) => !near.has(dish.key)) ?? ranked[0];
        if (best === undefined) {
          unfilled.push({ localDay, mealSlot });
          return;
        }
        filled.push({ localDay, mealSlot, ...best });
        placed[index]!.push(best.dish.key);
        use(best.dish.key);
        left -= best.dish.calories * best.scale;
      });
    });
    return { filled, unfilled };
  }
}

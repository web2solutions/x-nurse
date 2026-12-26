import {
  DayBalance, DishFit, LocalDayMath, mealSlots, NextMeal, WeekFill,
  type FillDay, type FittedDish, type MacroAmounts, type MealSlot, type MealState,
} from '@x-nurse/domain';
import type DishBook from './dish-book';
import type { Dish } from './dish-book';
import FoodShelf, { type ShelfFood } from './food-shelf';
import type { LoggedEntry } from './log-meal';
import type { DayDiaryStore, RecordedTargetStore } from './nutrition-day';
import NutritionPlan, {
  type DishRef, type MealKey, type PlanItem, type PlannedDay, type PlannedDish, type PlanStore,
} from './nutrition-plan';

/** A dish offered for a meal. The foods are those of one portion, and the scale is the size. */
export type OfferedDish = DishRef & {
  readonly name: string;
  readonly minutes: number | null;
  readonly scale: number;
  readonly foods: readonly { readonly food: ShelfFood; readonly grams: number }[];
};

export type NextMealView = {
  readonly localDay: string;
  /** Null when no meal comes after the last one logged. */
  readonly mealSlot: MealSlot | null;
  /** The meal already has a plan, so the dishes are what could take its place. */
  readonly planned: boolean;
  /** What is left of the target; null without one. */
  readonly left: MacroAmounts | null;
  readonly dishes: readonly OfferedDish[];
};

/** The diet in force, and the weekdays (1 to 7) on which it asks for little energy. */
export type DietInForce = {
  readonly dietSlug: string | null;
  readonly fastingWindow: string | null;
  readonly fastingLowDays: readonly number[];
};

export interface DietChoiceReader {
  choice(memberId: string): Promise<DietInForce>;
}

export interface WeekFillStore {
  /** Writes only the meals that are still free, and answers those. */
  fill(
    memberId: string,
    items: readonly PlanItem[],
    dishes: readonly PlannedDish[],
  ): Promise<readonly MealKey[]>;
  /** Clears what is still from the fill; null when there was no such fill. */
  unfill(memberId: string, fillId: string): Promise<number | null>;
}

export type UnfilledReason = 'no-dish' | 'low-energy-day';

export type FillResult =
  | {
    readonly status: 'ok';
    readonly fillId: string;
    readonly filled: readonly (MealKey & { readonly name: string })[];
    readonly unfilled: readonly (MealKey & { readonly reason: UnfilledReason })[];
  }
  | { readonly status: 'refused'; readonly reason: 'day-invalid' | 'nothing-free' };

/** How many dishes are offered at once: the one on the plate and four others (029/FR-013). */
const offers = 5;

const grams3 = (grams: number): number => Number(grams.toFixed(3));

/**
 * The next meal and the free meals of the week (029/FR-010, FR-013, FR-023). It only calculates
 * with the energy left, from dishes the member can eat now, and writes nothing but a fill.
 */
export default class MealSuggestions {
  readonly #book: DishBook;

  readonly #plans: PlanStore & WeekFillStore;

  readonly #plan: NutritionPlan;

  readonly #diary: Pick<DayDiaryStore, 'listRows'>;

  readonly #targets: RecordedTargetStore;

  readonly #diets: DietChoiceReader;

  readonly #newId: () => string;

  constructor(deps: {
    book: DishBook;
    plans: PlanStore & WeekFillStore;
    plan: NutritionPlan;
    diary: Pick<DayDiaryStore, 'listRows'>;
    targets: RecordedTargetStore;
    diets: DietChoiceReader;
    newId: () => string;
  }) {
    this.#book = deps.book;
    this.#plans = deps.plans;
    this.#plan = deps.plan;
    this.#diary = deps.diary;
    this.#targets = deps.targets;
    this.#diets = deps.diets;
    this.#newId = deps.newId;
  }

  /** `hour` is the hour of now, 0 to 23; null for a day that is over. */
  async next(memberId: string, localDay: string, hour: number | null): Promise<NextMealView> {
    const rows = await this.#diary.listRows(memberId, localDay);
    const planned = await this.#plan.day(memberId, localDay);
    const target = await this.#targets.upTo(memberId, localDay);
    const states = MealSuggestions.#states(rows, planned);
    const mealSlot = NextMeal.of(states, hour === null ? null : NextMeal.slotAt(hour));
    const left = target === null ? null : MealSuggestions.#balance(rows).left(target);
    if (mealSlot === null) {
      return {
        localDay, mealSlot, planned: false, left, dishes: [],
      };
    }
    // The meals still to come have their energy set apart. One that was skipped does not.
    const waiting = planned.filter((meal) => (
      mealSlots.indexOf(meal.mealSlot) > mealSlots.indexOf(mealSlot) && states[meal.mealSlot] === 'planned'
    )).reduce((sum, { calories }) => sum + calories, 0);
    const free = mealSlots.slice(mealSlots.indexOf(mealSlot) + 1)
      .filter((slot) => (states[slot] ?? 'free') === 'free');
    const aim = target === null || left === null ? null : DishFit.aim(mealSlot, free, {
      left: left.calories - waiting, target: target.calories,
    });
    const { dietSlug } = await this.#diets.choice(memberId);
    const dishes = await this.#book.offered(memberId, dietSlug);
    const own = planned.find((meal) => meal.mealSlot === mealSlot)?.dish;
    return {
      localDay,
      mealSlot,
      planned: states[mealSlot] === 'planned',
      left,
      dishes: DishFit.rank(dishes, mealSlot, aim)
        .filter(({ dish }) => dish.key !== (own?.recipeId ?? own?.savedMealId))
        .slice(0, states[mealSlot] === 'planned' ? offers - 1 : offers)
        .map(MealSuggestions.#offer),
    };
  }

  async fill(memberId: string, day: string, today: string): Promise<FillResult> {
    if (!LocalDayMath.isDay(day)) {
      return { status: 'refused', reason: 'day-invalid' };
    }
    const view = await this.#plan.view(memberId, day, today);
    const choice = await this.#diets.choice(memberId);
    const week = view.days.map((one) => (
      { ...MealSuggestions.#fillDay(one, today), planned: one }
    ));
    if (week.every(({ free }) => free.length === 0)) {
      return { status: 'refused', reason: 'nothing-free' };
    }
    const low = (index: number) => choice.dietSlug === 'jejum-intermitente'
      && choice.fastingWindow === '5/2' && choice.fastingLowDays.includes(index + 1);
    const chosen = WeekFill.choose(
      week.map((one, index) => (low(index) ? { ...one, free: [] } : one)),
      await this.#book.offered(memberId, choice.dietSlug),
    );
    const fillId = this.#newId();
    const written = await this.#plans.fill(
      memberId,
      chosen.filled.flatMap(({
        localDay, mealSlot, dish, scale,
      }) => dish.foods.map(({ food, grams }): PlanItem => {
        const { foodId, ownFoodId, name } = FoodShelf.present(food);
        return {
          id: this.#newId(),
          localDay,
          mealSlot,
          foodId,
          ownFoodId,
          foodName: name,
          grams: grams3(grams * scale),
        };
      })),
      chosen.filled.map(({
        localDay, mealSlot, dish, scale,
      }) => ({
        localDay,
        mealSlot,
        name: dish.name,
        recipeId: dish.recipeId,
        savedMealId: dish.savedMealId,
        scale,
        fillId,
      })),
    );
    const wrote = (one: MealKey) => written.some((key) => (
      key.localDay === one.localDay && key.mealSlot === one.mealSlot
    ));
    return {
      status: 'ok',
      fillId,
      filled: chosen.filled.filter(wrote).map(({ localDay, mealSlot, dish }) => (
        { localDay, mealSlot, name: dish.name }
      )),
      unfilled: [
        ...chosen.unfilled.map((one) => ({ ...one, reason: 'no-dish' as const })),
        ...week.flatMap(({ localDay, free }, index) => (low(index)
          ? free.map((mealSlot) => ({ localDay, mealSlot, reason: 'low-energy-day' as const }))
          : [])),
      ],
    };
  }

  /** Clears the meals of a fill that nobody changed or logged since; null when there is none. */
  async undoFill(memberId: string, fillId: string): Promise<number | null> {
    return this.#plans.unfill(memberId, fillId);
  }

  static #balance(rows: readonly LoggedEntry[]): DayBalance {
    return new DayBalance(rows.map(({ entry }) => entry.snapshot()));
  }

  static #states(
    rows: readonly LoggedEntry[],
    planned: readonly { readonly mealSlot: MealSlot; readonly outcome: string | null }[],
  ): Partial<Record<MealSlot, MealState>> {
    return Object.fromEntries([
      ...planned.map(({ mealSlot, outcome }) => [mealSlot, outcome === null ? 'planned' : 'logged']),
      ...rows.flatMap(({ entry: { mealSlot } }) => (
        mealSlot === null ? [] : [[mealSlot, 'logged']]
      )),
    ]) as Partial<Record<MealSlot, MealState>>;
  }

  /** A day of the plan as the choice reads it. A past day only says what it had. */
  static #fillDay({
    localDay, meals, planned, target, logged,
  }: PlannedDay, today: string): FillDay {
    const taken = new Set<MealSlot | null>([
      ...meals.map(({ mealSlot }) => mealSlot),
      ...(logged?.meals ?? []).map(({ mealSlot }) => mealSlot),
    ]);
    return {
      localDay,
      target: target?.calories ?? null,
      spent: logged === null ? planned.calories : logged.consumed.calories + logged.ahead,
      free: localDay < today ? [] : mealSlots.filter((slot) => !taken.has(slot)),
      placed: meals.flatMap(({ dish }) => dish?.recipeId ?? dish?.savedMealId ?? []),
    };
  }

  static #offer(this: void, { dish, scale }: FittedDish<Dish>): OfferedDish {
    return {
      recipeId: dish.recipeId,
      savedMealId: dish.savedMealId,
      name: dish.name,
      minutes: dish.minutes,
      scale,
      foods: dish.foods.map(({ food, grams }) => ({
        food: FoodShelf.present(food), grams: grams3(grams),
      })),
    };
  }
}

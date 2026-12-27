import {
  DayBalance, LocalDayMath, OwnFood,
  type DiaryEntry, type Food, type MacroAmounts, type MealSlot, type NutrientTotal,
} from '@x-nurse/domain';
import type LogMeal from './log-meal';
import type LoggableFoods from './loggable-foods';
import type { LoggedEntry, LogMealResult, MealItem } from './log-meal';
import type NutritionMember from './nutrition-member';
import type { WeightReading } from './nutrition-member';

/** The target that applies from a day on (014/FR-006). */
export type RecordedTarget = MacroAmounts & { readonly effectiveDay: string };

export type WaterDay = {
  readonly totalMl: number;
  readonly goalMl: number | null;
  /** The last record of the day, the one the member can remove (014/FR-013). */
  readonly lastId: string | null;
};

export type WeekDay = {
  readonly localDay: string;
  /** Null for a day with no entry, which is a gap and not a zero (014/FR-028). */
  readonly calories: number | null;
  readonly targetCalories: number | null;
};

export type NutritionDayView = {
  readonly localDay: string;
  readonly today: string;
  readonly entries: readonly LoggedEntry[];
  readonly consumed: MacroAmounts;
  readonly target: RecordedTarget | null;
  readonly left: MacroAmounts | null;
  /** The target inputs that are missing today (008/AC-005.2); empty on a past day. */
  readonly missing: readonly string[];
  readonly weight: WeightReading | null;
  readonly nutrients: readonly NutrientTotal[];
  readonly water: WaterDay;
  readonly week: readonly WeekDay[];
  /** The latest earlier day that has each meal, for repeating it (014/FR-009). */
  readonly previous: Partial<Record<MealSlot, string>>;
};

export interface DayDiaryStore {
  listRows(memberId: string, localDay: string): Promise<readonly LoggedEntry[]>;
  caloriesByDay(
    memberId: string, from: string, to: string,
  ): Promise<ReadonlyMap<string, number>>;
  previousMeals(memberId: string, localDay: string): Promise<Partial<Record<MealSlot, string>>>;
}

export interface RecordedTargetStore {
  /** The latest target recorded up to the day. */
  upTo(memberId: string, localDay: string): Promise<RecordedTarget | null>;
  between(memberId: string, from: string, to: string): Promise<readonly RecordedTarget[]>;
  record(memberId: string, target: RecordedTarget): Promise<void>;
}

export interface WaterStore {
  day(memberId: string, localDay: string): Promise<{ totalMl: number; lastId: string | null }>;
  /** Answers the id of the record. */
  add(memberId: string, localDay: string, millilitres: number): Promise<string>;
  /** Answers the amount that left; null when there is no such record. */
  remove(memberId: string, id: string): Promise<number | null>;
  goal(memberId: string): Promise<number | null>;
  setGoal(memberId: string, millilitres: number | null): Promise<void>;
}

export type CopyResult =
  | {
    readonly status: 'ok';
    readonly logged: number;
    /** The entries this copy wrote, to take back only those (029/FR-005). */
    readonly ids: readonly string[];
    readonly skipped: readonly string[];
  }
  | {
    readonly status: 'refused';
    readonly reason: 'day-invalid' | 'nothing-to-copy' | 'food-leftover' | 'food-retired';
  };

const targetKeys = ['calories', 'protein', 'carbohydrate', 'fat'] as const;

/**
 * The nutrition day (014/FR-001 to FR-009, FR-013): what was eaten in each meal, the target
 * of that day, what is left, the water, and the week around it.
 */
export default class NutritionDay {
  readonly #diary: DayDiaryStore;

  readonly #foods: LoggableFoods;

  readonly #meals: LogMeal;

  readonly #targets: RecordedTargetStore;

  readonly #water: WaterStore;

  readonly #member: NutritionMember;

  constructor(deps: {
    diary: DayDiaryStore;
    foods: LoggableFoods;
    meals: LogMeal;
    targets: RecordedTargetStore;
    water: WaterStore;
    member: NutritionMember;
  }) {
    this.#diary = deps.diary;
    this.#foods = deps.foods;
    this.#meals = deps.meals;
    this.#targets = deps.targets;
    this.#water = deps.water;
    this.#member = deps.member;
  }

  /** A day the member may open and write: a real one, up to today (014/FR-003). */
  static allows(localDay: string, today: string): boolean {
    return LocalDayMath.isDay(localDay) && localDay <= today;
  }

  async view(memberId: string, localDay: string, today: string): Promise<NutritionDayView> {
    const missing = localDay === today ? await this.recordTarget(memberId, today) : [];
    const week = LocalDayMath.weekOf(localDay);
    const from = week[0]!;
    const to = week[6]!;
    // One read after another: each opens its own transaction, and a single screen must not
    // hold several connections of the pool.
    const entries = await this.#diary.listRows(memberId, localDay);
    const target = missing.length > 0 ? null : await this.#targets.upTo(memberId, localDay);
    const before = await this.#targets.upTo(memberId, LocalDayMath.shift(from, -1));
    const changes = await this.#targets.between(memberId, from, to);
    const calories = await this.#diary.caloriesByDay(memberId, from, to);
    const water = await this.#water.day(memberId, localDay);
    const goalMl = await this.#water.goal(memberId);
    const weight = await this.#member.weight(memberId, localDay);
    const previous = await this.#diary.previousMeals(memberId, localDay);
    const balance = new DayBalance(entries.map(({ entry }) => entry.snapshot()));
    const recorded = [...(before === null ? [] : [before]), ...changes];
    return {
      localDay,
      today,
      entries,
      consumed: balance.consumed(),
      target,
      left: target === null ? null : balance.left(target),
      missing,
      weight,
      nutrients: balance.others(),
      water: { ...water, goalMl },
      week: week.map((day) => ({
        localDay: day,
        calories: calories.get(day) ?? null,
        targetCalories: day > today
          ? null
          : recorded.filter((item) => item.effectiveDay <= day).at(-1)?.calories ?? null,
      })),
      previous,
    };
  }

  /**
   * Records the computed target of today when it differs from the latest one (014/FR-006).
   * Answers the missing inputs; with one missing there is nothing to record.
   */
  async recordTarget(memberId: string, today: string): Promise<readonly string[]> {
    const { target, missing } = await this.#member.target(memberId, today);
    if (target === null) {
      return missing;
    }
    const computed: RecordedTarget = {
      effectiveDay: today,
      calories: target.dayCalories,
      protein: target.proteinGrams,
      carbohydrate: target.carbohydrateGrams,
      fat: target.fatGrams,
    };
    const latest = await this.#targets.upTo(memberId, today);
    if (latest === null || targetKeys.some((key) => latest[key] !== computed[key])) {
      await this.#targets.record(memberId, computed);
    }
    return [];
  }

  async log(input: {
    memberId: string; localDay: string; today: string; items: readonly MealItem[];
  }): Promise<LogMealResult | { readonly status: 'day_invalid' }> {
    if (!NutritionDay.allows(input.localDay, input.today)) {
      return { status: 'day_invalid' };
    }
    return this.#meals.log(input);
  }

  /** Copies a meal, or the whole day, with the current values of each food (014/FR-009). */
  async copy(input: {
    memberId: string;
    fromDay: string;
    toDay: string;
    today: string;
    mealSlot: MealSlot | null;
  }): Promise<CopyResult> {
    const {
      memberId, fromDay, toDay, today, mealSlot,
    } = input;
    if (!NutritionDay.allows(fromDay, today) || !NutritionDay.allows(toDay, today)) {
      return { status: 'refused', reason: 'day-invalid' };
    }
    const source = (await this.#diary.listRows(memberId, fromDay))
      .map(({ entry }) => entry)
      .filter((entry) => mealSlot === null || entry.mealSlot === mealSlot);
    if (source.length === 0) {
      return { status: 'refused', reason: 'nothing-to-copy' };
    }
    const found = await this.#foods.find(memberId, source);
    const kept = source.filter((_entry, index) => NutritionDay.#copyable(found[index] ?? null));
    const skipped = source.filter((_entry, index) => !NutritionDay.#copyable(found[index] ?? null));
    return this.#copyKept(
      memberId,
      toDay,
      kept,
      skipped.flatMap((entry) => (entry.foodName === null ? [] : [entry.foodName])),
    );
  }

  /**
   * Logs the copyable rows. A remaining refusal is a missing food or a portion
   * the saved grams can no longer use, so that row is skipped and named (014/FR-009).
   */
  async #copyKept(
    memberId: string,
    toDay: string,
    remaining: readonly DiaryEntry[],
    skipped: readonly string[],
  ): Promise<CopyResult> {
    if (remaining.length === 0) {
      return {
        status: 'ok', logged: 0, ids: [], skipped,
      };
    }
    const written = await this.#meals.log({
      memberId, localDay: toDay, items: remaining.map(NutritionDay.#item),
    });
    if (written.status === 'ok') {
      return {
        status: 'ok',
        logged: written.entries.length,
        ids: written.entries.map(({ id }) => id),
        skipped,
      };
    }
    const failed = remaining[written.index];
    if (failed === undefined) {
      return {
        status: 'ok',
        logged: 0,
        ids: [],
        skipped: [
          ...skipped,
          ...remaining.flatMap((entry) => (entry.foodName === null ? [] : [entry.foodName])),
        ],
      };
    }
    return this.#copyKept(
      memberId,
      toDay,
      remaining.filter((_entry, index) => index !== written.index),
      failed.foodName === null ? skipped : [...skipped, failed.foodName],
    );
  }

  /** A leftover pharmacopoeia row still resolves so a saved meal opens; copy cannot log it. */
  static #copyable(food: Food | OwnFood | null): boolean {
    if (food === null) {
      return false;
    }
    if (food instanceof OwnFood) {
      return true;
    }
    return !food.retired && !food.leftoverPharmacopoeia;
  }

  static #item(entry: DiaryEntry): MealItem {
    return {
      foodId: entry.foodId,
      ownFoodId: entry.ownFoodId,
      quantity: entry.grams,
      unit: 'g',
      mealSlot: entry.mealSlot,
      eatenAt: entry.eatenAt,
    };
  }
}

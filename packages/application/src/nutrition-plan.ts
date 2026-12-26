import {
  DayBalance, DiaryEntry, LocalDayMath, mealSlots, OwnFood, PortionAdjustment,
  type Food, type MacroAmounts, type MealSlot,
} from '@x-nurse/domain';
import FoodShelf, { type ShelfFood } from './food-shelf';
import type LogMeal from './log-meal';
import type { LoggedEntry, LogMealResult, MealItem } from './log-meal';
import type LoggableFoods from './loggable-foods';
import type { FoodRef } from './loggable-foods';
import type { DayDiaryStore, RecordedTarget, RecordedTargetStore } from './nutrition-day';

export type PlanOutcome = 'eaten' | 'replaced';

export type MealKey = { readonly localDay: string; readonly mealSlot: MealSlot };

export type PlanItem = MealKey & FoodRef & {
  readonly id: string;
  readonly foodName: string;
  readonly grams: number;
};

/** The catalog recipe or the saved meal a dish is; at most one is set. */
export type DishRef = { readonly recipeId: string | null; readonly savedMealId: string | null };

/** The dish a planned meal came from (029/FR-021). The foods and grams stay in the items. */
export type PlannedDish = MealKey & DishRef & {
  readonly name: string;
  readonly scale: number;
  /** The fill of the week that wrote the meal; null when the member planned it. */
  readonly fillId: string | null;
};

/** A planned food and its grams, as one write left it. */
export type PlanPortion = { readonly id: string; readonly grams: number };

/** What some meals of the plan held. */
export type PlanContents = {
  readonly items: readonly PlanItem[];
  readonly dishes: readonly PlannedDish[];
};

/** The foods to write in one meal, and the dish they make. */
export type MealWrite = MealKey & {
  readonly items: readonly (FoodRef & { readonly grams: number })[];
  readonly dish?: (DishRef & {
    readonly scale: number;
    /** Kept when the recipe or the saved meal is gone. */
    readonly name?: string | undefined;
  }) | undefined;
};

/** One meal a copy changed: what it left there, and what was there before. */
export type CopiedMeal = MealKey & {
  readonly items: readonly PlanPortion[];
  /** Null when a food of it left the catalog, so no write brings it back. */
  readonly before: (Pick<MealWrite, 'items'> & {
    readonly dish: MealWrite['dish'] | null;
  }) | null;
};

export type ClosedMeal = MealKey & { readonly outcome: PlanOutcome };

/** A planned food ready to show; `food` is null when it can no longer be logged. */
export type PlannedFood = {
  readonly id: string;
  readonly foodName: string;
  readonly grams: number;
  readonly food: ShelfFood | null;
};

export type PlannedMeal = {
  readonly mealSlot: MealSlot;
  /** Null while the meal was neither eaten nor replaced. */
  readonly outcome: PlanOutcome | null;
  /** Null when the meal was planned food by food. */
  readonly dish: Omit<PlannedDish, keyof MealKey | 'fillId'> | null;
  readonly calories: number;
  readonly items: readonly PlannedFood[];
};

/** What was logged in the current day, which Semana shows in place of its plan (029/FR-022). */
export type LoggedToday = {
  readonly consumed: MacroAmounts;
  /** The energy planned for the meals that still have no record. */
  readonly ahead: number;
  readonly meals: readonly {
    /** Null for what was logged without a meal. */
    readonly mealSlot: MealSlot | null;
    readonly calories: number;
    readonly foods: readonly (FoodRef & {
      readonly foodName: string;
      readonly category: string | null;
      readonly glycemicIndex: number | null;
      readonly grams: number;
      readonly nutrients: Record<string, number | null>;
    })[];
  }[];
};

export type PlannedDay = {
  readonly localDay: string;
  readonly meals: readonly PlannedMeal[];
  readonly planned: MacroAmounts;
  readonly target: MacroAmounts | null;
  /** Null on every day but the current one. */
  readonly logged: LoggedToday | null;
};

/** Meals planned in past days, and how many of them were logged as eaten (014/FR-043). */
export type PlanAdherence = { readonly planned: number; readonly eaten: number };

export type ShoppingLine = {
  readonly key: string;
  readonly foodName: string;
  readonly category: string | null;
  readonly grams: number;
  readonly ticked: boolean;
};

export type PlanView = {
  readonly today: string;
  readonly days: readonly PlannedDay[];
  readonly adherence: PlanAdherence & { readonly days: number };
  readonly shopping: readonly ShoppingLine[];
};

export interface PlanAdherenceReader {
  adherence(memberId: string, from: string, to: string): Promise<PlanAdherence>;
}

export interface PlanStore extends PlanAdherenceReader {
  items(memberId: string, from: string, to: string): Promise<readonly PlanItem[]>;
  closed(memberId: string, from: string, to: string): Promise<readonly ClosedMeal[]>;
  dishes(memberId: string, from: string, to: string): Promise<readonly PlannedDish[]>;
  /** The name of a recipe or of the member's own saved meal; null when there is none. */
  dishName(memberId: string, dish: DishRef): Promise<string | null>;
  /**
   * Replaces the foods of each meal, and the dish they came from. It writes nothing when one is
   * closed, or when the meals do not hold exactly the expected foods.
   */
  replace(
    memberId: string,
    meals: readonly MealKey[],
    items: readonly PlanItem[],
    expected?: readonly PlanPortion[],
    dishes?: readonly PlannedDish[],
  ): Promise<'written' | 'closed' | 'changed'>;
  /**
   * Reads the plan of some days and writes over other meals what `write` makes of it, in one
   * transaction, so no change comes between. It answers what those meals held; null, with
   * nothing written, when one of them is closed.
   */
  overwrite(
    memberId: string,
    days: readonly string[],
    write: (source: PlanContents) => PlanContents & { readonly meals: readonly MealKey[] },
  ): Promise<PlanContents | null>;
  /** Changes grams of one day; false, with nothing written, when a food is not as expected. */
  setGrams(
    memberId: string,
    localDay: string,
    portions: readonly PlanPortion[],
    expected?: readonly PlanPortion[],
  ): Promise<boolean>;
  /**
   * Writes the diary and the outcome together. It writes nothing when the meal was already
   * closed, or when its plan does not hold exactly the expected foods.
   */
  close(
    memberId: string,
    meal: ClosedMeal,
    entries: readonly DiaryEntry[],
    expected: readonly PlanPortion[],
  ): Promise<'written' | 'closed' | 'changed'>;
  /** Removes the outcome and the entries it wrote; false when the meal is not closed. */
  reopen(memberId: string, meal: MealKey): Promise<boolean>;
  ticks(memberId: string, weekStart: string): Promise<ReadonlySet<string>>;
  tick(memberId: string, weekStart: string, key: string, ticked: boolean): Promise<void>;
}

export type PlanRefusal =
  | 'day-closed' | 'day-invalid' | 'meal-closed' | 'nothing-planned' | 'nothing-to-copy'
  | 'plan-changed' | 'target-missing';

export type PlanResult =
  | { readonly status: 'ok' }
  | { readonly status: 'refused'; readonly reason: PlanRefusal }
  | { readonly status: 'not_found'; readonly index: number | null };

export type PlannedMealResult =
  | { readonly status: 'ok'; readonly items: readonly PlanPortion[] }
  | Exclude<PlanResult, { status: 'ok' }>;

export type PlanCopyResult =
  | { readonly status: 'ok'; readonly copied: readonly CopiedMeal[] }
  | Exclude<PlanResult, { status: 'ok' }>;

export type AdjustmentResult =
  | {
    readonly status: 'ok';
    readonly portions: readonly { readonly id: string; readonly grams: number }[];
    readonly planned: MacroAmounts;
  }
  | Exclude<PlanResult, { status: 'ok' }>;

/**
 * The days the plan screen counts adherence over, the last one being today. Evolução counts the
 * range the member chose instead. Both leave today out, because a meal of today may still be
 * eaten (014/AC-043.3).
 */
export const planAdherenceDays = 30;

const ok = { status: 'ok' } as const;
const refused = (reason: PlanRefusal) => ({ status: 'refused', reason } as const);

const portionsOf = (items: readonly PlanItem[]): PlanPortion[] => (
  items.map(({ id, grams }) => ({ id, grams }))
);

const inMeal = (meal: MealKey) => (one: MealKey): boolean => (
  one.localDay === meal.localDay && one.mealSlot === meal.mealSlot
);

const samePortions = (first: readonly PlanPortion[], second: readonly PlanPortion[]): boolean => {
  const grams = new Map(second.map((one) => [one.id, one.grams.toFixed(3)]));
  return first.length === grams.size
    && first.every((one) => grams.get(one.id) === one.grams.toFixed(3));
};

type Resolved = { readonly item: PlanItem; readonly food: Food | OwnFood | null };

/**
 * The plan of the member (014/FR-041 to FR-044): what they mean to eat in each meal, how it
 * ended, and what to buy. The member chooses every food. A past day and a meal that was already
 * logged keep their plan, so adherence always compares with what was planned.
 */
export default class NutritionPlan {
  readonly #store: PlanStore;

  readonly #foods: LoggableFoods;

  readonly #meals: LogMeal;

  readonly #targets: RecordedTargetStore;

  readonly #diary: Pick<DayDiaryStore, 'listRows'>;

  readonly #newId: () => string;

  constructor(deps: {
    store: PlanStore;
    foods: LoggableFoods;
    meals: LogMeal;
    targets: RecordedTargetStore;
    diary: Pick<DayDiaryStore, 'listRows'>;
    newId: () => string;
  }) {
    this.#store = deps.store;
    this.#foods = deps.foods;
    this.#meals = deps.meals;
    this.#targets = deps.targets;
    this.#diary = deps.diary;
    this.#newId = deps.newId;
  }

  static isDay(value: string): boolean {
    return LocalDayMath.isDay(value);
  }

  async view(memberId: string, day: string, today: string): Promise<PlanView> {
    const week = LocalDayMath.weekOf(day);
    const from = week[0]!;
    const to = week[6]!;
    // One read after another, so a screen holds one connection of the pool at a time.
    const resolved = await this.#resolve(memberId, from, to);
    const closed = await this.#store.closed(memberId, from, to);
    const dishes = await this.#store.dishes(memberId, from, to);
    const before = await this.#targets.upTo(memberId, from);
    const changes = await this.#targets.between(memberId, from, to);
    const ticks = await this.#store.ticks(memberId, from);
    const rows = week.includes(today) ? await this.#diary.listRows(memberId, today) : [];
    const first = LocalDayMath.shift(today, 1 - planAdherenceDays);
    const adherence = await this.#store.adherence(memberId, first, LocalDayMath.shift(today, -1));
    const recorded = [...(before === null ? [] : [before]), ...changes];
    return {
      today,
      days: week.map((localDay) => {
        const target = recorded.filter((one) => one.effectiveDay <= localDay).at(-1);
        const meals = NutritionPlan.#mealsOf(resolved, closed, dishes, localDay);
        return {
          localDay,
          meals,
          logged: localDay === today ? NutritionPlan.#logged(rows, meals) : null,
          planned: NutritionPlan.#planned(resolved.filter(({ item }) => (
            item.localDay === localDay
          ))),
          target: target === undefined ? null : NutritionPlan.#amounts(target),
        };
      }),
      adherence: { ...adherence, days: planAdherenceDays },
      // Only what is still to be eaten is bought (029/FR-024).
      shopping: NutritionPlan.#shopping(resolved.filter(({ item }) => (
        item.localDay >= today
          && !closed.some((meal) => (
            meal.localDay === item.localDay && meal.mealSlot === item.mealSlot
          ))
          && !(item.localDay === today
            && rows.some(({ entry }) => entry.mealSlot === item.mealSlot))
      )), ticks),
    };
  }

  /** The planned meals of one day, for the day screen (014/FR-043). */
  async day(memberId: string, localDay: string): Promise<readonly PlannedMeal[]> {
    const resolved = await this.#resolve(memberId, localDay, localDay);
    const closed = await this.#store.closed(memberId, localDay, localDay);
    const dishes = await this.#store.dishes(memberId, localDay, localDay);
    return NutritionPlan.#mealsOf(resolved, closed, dishes, localDay);
  }

  /**
   * Writes the foods of one meal; with none, the meal leaves the plan. An undo names the foods
   * it expects, so it never erases what another device planned after it (029/AC-005.4). A dish
   * that no longer exists leaves the foods without a name, because the foods are the plan.
   */
  async setMeal(memberId: string, today: string, input: MealWrite & {
    readonly expected?: readonly PlanPortion[] | undefined;
  }): Promise<PlannedMealResult> {
    return this.#write(memberId, today, [input], input.expected);
  }

  /**
   * Gives meals back what they had, all of them or none, while each one still holds what the
   * write to undo left there (029/AC-005.4). A failed call can be sent again.
   */
  async restore(
    memberId: string,
    today: string,
    meals: readonly (MealWrite & { readonly expected: readonly PlanPortion[] })[],
  ): Promise<PlannedMealResult> {
    return this.#write(memberId, today, meals, meals.flatMap(({ expected }) => expected));
  }

  async #write(
    memberId: string,
    today: string,
    meals: readonly MealWrite[],
    expected: readonly PlanPortion[] | undefined,
  ): Promise<PlannedMealResult> {
    const stopped = meals.map(({ localDay }) => NutritionPlan.#stopped(localDay, today))
      .find((reason) => reason !== null);
    if (stopped) {
      return refused(stopped);
    }
    const items = meals.flatMap(({ localDay, mealSlot, items: foods }) => (
      foods.map((food) => ({ ...food, localDay, mealSlot }))
    ));
    const foods = await this.#foods.find(memberId, items);
    const missing = foods.indexOf(null);
    if (missing !== -1) {
      return { status: 'not_found', index: missing };
    }
    const planned = items.map(({
      localDay, mealSlot, foodId, ownFoodId, grams,
    }, index): PlanItem => ({
      id: this.#newId(),
      localDay,
      mealSlot,
      foodId,
      ownFoodId,
      foodName: FoodShelf.present(foods[index]!).name,
      grams,
    }));
    const dishes = await meals.reduce<Promise<PlannedDish[]>>(async (previous, meal) => {
      const named = await previous;
      const { localDay, mealSlot, dish } = meal;
      if (dish === undefined || meal.items.length === 0) {
        return named;
      }
      const found = await this.#store.dishName(memberId, dish);
      const name = found ?? dish.name;
      return name === undefined ? named : [...named, {
        localDay,
        mealSlot,
        name,
        recipeId: found === null ? null : dish.recipeId,
        savedMealId: found === null ? null : dish.savedMealId,
        scale: dish.scale,
        fillId: null,
      }];
    }, Promise.resolve([]));
    const outcome = await this.#store.replace(
      memberId,
      meals.map(({ localDay, mealSlot }) => ({ localDay, mealSlot })),
      planned,
      expected,
      dishes,
    );
    return outcome === 'written'
      ? { status: 'ok', items: portionsOf(planned) }
      : refused(outcome === 'closed' ? 'meal-closed' : 'plan-changed');
  }

  /**
   * Copies whole days, each over another one (014/AC-041.2). A source with no plan changes
   * nothing, so copying a week with a free day never erases one. It answers each meal it
   * changed, as the same transaction left it and found it, so an undo touches only those.
   */
  async copy(
    memberId: string,
    today: string,
    pairs: readonly { readonly fromDay: string; readonly toDay: string }[],
  ): Promise<PlanCopyResult> {
    const stopped = pairs.map(({ fromDay, toDay }) => (
      LocalDayMath.isDay(fromDay) ? NutritionPlan.#stopped(toDay, today) : 'day-invalid'
    )).find((reason) => reason !== null);
    if (stopped) {
      return refused(stopped);
    }
    let written: PlanContents & { readonly meals: readonly MealKey[] } = {
      meals: [], items: [], dishes: [],
    };
    const before = await this.#store.overwrite(
      memberId,
      [...new Set(pairs.map(({ fromDay }) => fromDay))],
      (source) => {
        written = this.#copied(pairs, source);
        return written;
      },
    );
    if (before === null) {
      return refused('meal-closed');
    }
    const { meals, items } = written;
    if (items.length === 0) {
      return refused('nothing-to-copy');
    }
    const known = await this.#foods.find(memberId, before.items);
    const gone = new Set(before.items.filter((_item, index) => known[index] === null)
      .map(({ id }) => id));
    return {
      status: 'ok',
      copied: meals.flatMap((meal): CopiedMeal[] => {
        const now = items.filter(inMeal(meal));
        const old = before.items.filter(inMeal(meal));
        return now.length + old.length === 0 ? [] : [{
          ...meal,
          items: portionsOf(now),
          before: old.some(({ id }) => gone.has(id)) ? null : {
            items: old.map(({ foodId, ownFoodId, grams }) => ({ foodId, ownFoodId, grams })),
            dish: NutritionPlan.#dishRef(before.dishes.find(inMeal(meal))),
          },
        }];
      }),
    };
  }

  /** What each day of a copy receives. A source with no plan writes nothing. */
  #copied(
    pairs: readonly { readonly fromDay: string; readonly toDay: string }[],
    source: PlanContents,
  ): PlanContents & { readonly meals: readonly MealKey[] } {
    const of = <T extends MealKey>(all: readonly T[], day: string): T[] => (
      all.filter(({ localDay }) => localDay === day)
    );
    return {
      meals: pairs.filter(({ fromDay }) => of(source.items, fromDay).length > 0)
        .flatMap(({ toDay }) => mealSlots.map((mealSlot) => ({ localDay: toDay, mealSlot }))),
      items: pairs.flatMap(({ fromDay, toDay }) => of(source.items, fromDay)
        .map((item) => ({ ...item, id: this.#newId(), localDay: toDay }))),
      dishes: pairs.flatMap(({ fromDay, toDay }) => of(source.dishes, fromDay)
        .map((dish) => ({ ...dish, localDay: toDay, fillId: null }))),
    };
  }

  /** The dish as a write takes it. */
  static #dishRef(dish: PlannedDish | undefined): MealWrite['dish'] | null {
    if (dish === undefined) {
      return null;
    }
    const {
      recipeId, savedMealId, scale, name,
    } = dish;
    return {
      recipeId, savedMealId, scale, name,
    };
  }

  /** Computes new grams for the chosen foods and writes nothing (014/AC-042.1). */
  async adjust(memberId: string, today: string, input: {
    readonly localDay: string; readonly ids: readonly string[];
  }): Promise<AdjustmentResult> {
    const { localDay, ids } = input;
    const stopped = NutritionPlan.#stopped(localDay, today);
    if (stopped !== null) {
      return refused(stopped);
    }
    const resolved = await this.#resolve(memberId, localDay, localDay);
    const open = await this.#open(memberId, localDay, resolved, ids);
    if (open.status !== 'ok') {
      return open;
    }
    const target = await this.#targets.upTo(memberId, localDay);
    if (target === null) {
      return refused('target-missing');
    }
    const portions = PortionAdjustment.toTarget(resolved.map(({ item, food }) => ({
      id: item.id,
      grams: item.grams,
      per100: food?.working() ?? {},
      chosen: food !== null && ids.includes(item.id),
    })), target);
    const changed = new Map(portions.map(({ id, grams }) => [id, grams]));
    return {
      status: 'ok',
      portions,
      planned: NutritionPlan.#planned(resolved.map(({ item, food }) => ({
        item: { ...item, grams: changed.get(item.id) ?? item.grams }, food,
      }))),
    };
  }

  async setPortions(memberId: string, today: string, input: {
    readonly localDay: string;
    readonly portions: readonly PlanPortion[];
    readonly expected?: readonly PlanPortion[] | undefined;
  }): Promise<PlanResult> {
    const { localDay, portions, expected } = input;
    const stopped = NutritionPlan.#stopped(localDay, today);
    if (stopped !== null) {
      return refused(stopped);
    }
    const resolved = await this.#resolve(memberId, localDay, localDay);
    const open = await this.#open(memberId, localDay, resolved, portions.map(({ id }) => id));
    if (open.status === 'not_found' && expected !== undefined) {
      return refused('plan-changed');
    }
    if (open.status !== 'ok') {
      return open;
    }
    if (await this.#store.setGrams(memberId, localDay, portions, expected)) {
      return ok;
    }
    return expected === undefined
      ? { status: 'not_found', index: null }
      : refused('plan-changed');
  }

  /**
   * Logs a planned meal as it was planned, or the foods that took its place (014/FR-043). The
   * diary and the outcome are written together, so a second tap adds nothing. The foods the
   * member saw are the only ones logged: a plan that changed since then refuses (029/FR-012).
   */
  async close(memberId: string, today: string, input: MealKey & {
    readonly eatenAt: string | null;
    /** The foods eaten instead; null when the plan was followed. */
    readonly instead: readonly Pick<MealItem, 'foodId' | 'ownFoodId' | 'quantity' | 'unit'>[] | null;
    /** The size of the plate that was eaten; the plan keeps its grams (029/FR-012). */
    readonly scale?: number;
    /** The planned foods on the screen of the member. */
    readonly expected?: readonly PlanPortion[] | undefined;
  }): Promise<PlanResult | Exclude<LogMealResult, { status: 'ok' }>> {
    const {
      localDay, mealSlot, eatenAt, instead, scale = 1, expected,
    } = input;
    if (!LocalDayMath.isDay(localDay) || localDay > today) {
      return refused('day-invalid');
    }
    const planned = (await this.#store.items(memberId, localDay, localDay))
      .filter((item) => item.mealSlot === mealSlot);
    if (planned.length === 0) {
      return refused('nothing-planned');
    }
    if (expected !== undefined && !samePortions(planned, expected)) {
      return refused('plan-changed');
    }
    const eaten = instead ?? planned.map(({ foodId, ownFoodId, grams }) => ({
      foodId, ownFoodId, quantity: Math.max(0.001, Number((grams * scale).toFixed(3))), unit: 'g' as const,
    }));
    const meal = await this.#meals.prepare({
      memberId, localDay, items: eaten.map((item) => ({ ...item, mealSlot, eatenAt })),
    });
    if (meal.status !== 'ok') {
      return meal;
    }
    const outcome: PlanOutcome = instead === null ? 'eaten' : 'replaced';
    const written = await this.#store.close(
      memberId,
      { localDay, mealSlot, outcome },
      meal.entries,
      portionsOf(planned),
    );
    if (written !== 'written') {
      return refused(written === 'closed' ? 'meal-closed' : 'plan-changed');
    }
    await this.#meals.link(memberId, meal.foods);
    return ok;
  }

  async reopen(memberId: string, meal: MealKey): Promise<boolean> {
    return this.#store.reopen(memberId, meal);
  }

  async tick(memberId: string, input: {
    readonly localDay: string; readonly key: string; readonly ticked: boolean;
  }): Promise<PlanResult> {
    if (!LocalDayMath.isDay(input.localDay)) {
      return refused('day-invalid');
    }
    const weekStart = LocalDayMath.weekOf(input.localDay)[0]!;
    await this.#store.tick(memberId, weekStart, input.key, input.ticked);
    return ok;
  }

  /** Why the plan of a day cannot change; null when it can. */
  static #stopped(localDay: string, today: string): PlanRefusal | null {
    if (!LocalDayMath.isDay(localDay)) {
      return 'day-invalid';
    }
    return localDay < today ? 'day-closed' : null;
  }

  /** Every named food is in the plan of the day, and in a meal that is still open. */
  async #open(
    memberId: string,
    localDay: string,
    resolved: readonly Resolved[],
    ids: readonly string[],
  ): Promise<PlanResult> {
    const closed = await this.#store.closed(memberId, localDay, localDay);
    const items = ids.map((id) => resolved.find(({ item }) => item.id === id)?.item);
    if (items.includes(undefined)) {
      return { status: 'not_found', index: items.indexOf(undefined) };
    }
    return items.some((item) => closed.some(({ mealSlot }) => mealSlot === item!.mealSlot))
      ? refused('meal-closed')
      : ok;
  }

  async #resolve(memberId: string, from: string, to: string): Promise<Resolved[]> {
    const items = await this.#store.items(memberId, from, to);
    const foods = await this.#foods.find(memberId, items);
    return items.map((item, index) => ({ item, food: foods[index] ?? null }));
  }

  static #mealsOf(
    resolved: readonly Resolved[],
    closed: readonly ClosedMeal[],
    dishes: readonly PlannedDish[],
    localDay: string,
  ): PlannedMeal[] {
    return mealSlots.flatMap((mealSlot) => {
      const dish = dishes.find((one) => (
        one.localDay === localDay && one.mealSlot === mealSlot
      ));
      const own = resolved.filter(({ item }) => (
        item.localDay === localDay && item.mealSlot === mealSlot
      ));
      return own.length === 0 ? [] : [{
        mealSlot,
        outcome: closed.find((meal) => (
          meal.localDay === localDay && meal.mealSlot === mealSlot
        ))?.outcome ?? null,
        dish: dish === undefined ? null : {
          name: dish.name,
          recipeId: dish.recipeId,
          savedMealId: dish.savedMealId,
          scale: dish.scale,
        },
        calories: NutritionPlan.#planned(own).calories,
        items: own.map(({ item, food }) => ({
          id: item.id,
          foodName: item.foodName,
          grams: item.grams,
          food: food === null ? null : FoodShelf.present(food),
        })),
      }];
    });
  }

  /** What the planned foods supply with the current values of each one. */
  static #planned(resolved: readonly Resolved[]): MacroAmounts {
    return new DayBalance(resolved.flatMap(({ item, food }) => (
      food === null ? [] : [DiaryEntry.log({
        memberId: '', localDay: item.localDay, food, grams: item.grams,
      }).snapshot()]
    ))).consumed();
  }

  static #logged(
    rows: readonly LoggedEntry[],
    planned: readonly PlannedMeal[],
  ): LoggedToday {
    const meals = [...mealSlots, null].flatMap((mealSlot) => {
      const own = rows.filter(({ entry }) => entry.mealSlot === mealSlot);
      return own.length === 0 ? [] : [{
        mealSlot,
        calories: new DayBalance(own.map(({ entry }) => entry.snapshot())).consumed().calories,
        foods: own.map(({ entry, category, glycemicIndex }) => ({
          foodId: entry.foodId,
          ownFoodId: entry.ownFoodId,
          foodName: entry.foodName ?? '',
          category,
          glycemicIndex,
          grams: entry.grams,
          nutrients: entry.snapshot() as Record<string, number | null>,
        })),
      }];
    });
    return {
      consumed: new DayBalance(rows.map(({ entry }) => entry.snapshot())).consumed(),
      ahead: planned.filter(({ mealSlot, outcome }) => (
        outcome === null && !meals.some((meal) => meal.mealSlot === mealSlot)
      )).reduce((sum, { calories }) => sum + calories, 0),
      meals,
    };
  }

  static #shopping(resolved: readonly Resolved[], ticks: ReadonlySet<string>): ShoppingLine[] {
    const lines = new Map<string, ShoppingLine>();
    resolved.forEach(({ item, food }) => {
      const key = item.foodId ?? item.ownFoodId ?? `name:${item.foodName}`;
      lines.set(key, {
        key,
        foodName: item.foodName,
        category: food === null || food instanceof OwnFood ? null : food.category,
        grams: (lines.get(key)?.grams ?? 0) + item.grams,
        ticked: ticks.has(key),
      });
    });
    return [...lines.values()].sort((first, second) => (
      first.foodName.localeCompare(second.foodName, 'pt-BR')
    ));
  }

  static #amounts({
    calories, protein, carbohydrate, fat,
  }: RecordedTarget): MacroAmounts {
    return {
      calories, protein, carbohydrate, fat,
    };
  }
}

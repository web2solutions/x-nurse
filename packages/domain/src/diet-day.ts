import DietCatalogRules, { type DietLimits } from './diet-catalog-rules';

/** The least scale of one dish, and the most (029/FR-041). */
const leastScale = 0.5;
const mostScale = 2;
/** Energy this close to the target means the day fits (029/AC-041.1). */
const fitLow = 0.95;
const fitHigh = 1.05;
/** Protein below this share of the target is a shortage (029/FR-041). */
const proteinFloor = 0.85;
/** A scaled food below this many grams does not enter the dish. */
const leastGrams = 0.001;
/** Carbohydrate of a scaled Cetogênica day (029/AC-043.1). */
const ketoDayCarbohydrate = 50;
/** Carbohydrate of a scaled low-carb day, the portion ceiling of that diet. */
const lowCarbDayCarbohydrate = 40;
/** Atkins net carbohydrate when the day has no stored phase. */
const atkinsDefaultCarbohydrate = 30;
/** The most carbohydrate of each Atkins phase, in grams for one portion. */
const phaseCarbohydrate = [10, 20, 30] as const;

export type DietDayFood = {
  readonly foodName: string;
  readonly category: string | null;
  readonly grams: number;
};

export type DietDayDish = {
  readonly occasion: string;
  readonly name: string;
  readonly phase: number | null;
  readonly calories: number | null;
  readonly protein: number | null;
  readonly carbohydrate: number | null;
  readonly fat: number | null;
  readonly fiber: number | null;
  readonly sodium: number | null;
  readonly foods: readonly DietDayFood[];
};

export type DietDayTarget = {
  readonly calories: number;
  readonly protein: number;
  readonly carbohydrate: number;
  readonly fat: number;
};

export type DietDayDiaryFood = {
  readonly name: string;
  readonly category: string | null;
};

export type DietDayLimitState =
  | { readonly kind: 'none' }
  | {
    readonly kind: 'fits' | 'over';
    readonly nutrient: 'sodium' | 'carbohydrate';
    readonly amount: number;
    readonly ceiling: number;
  }
  | { readonly kind: 'unknown'; readonly nutrient: 'fiber' | 'sodium' | 'carbohydrate' };

export type DietDayLeftOut = {
  readonly name: string;
  readonly reason: 'category' | 'food' | 'unclassified';
};

export type DietDayScaledDish = {
  readonly occasion: string;
  readonly name: string;
  readonly phase: number | null;
  readonly foods: readonly DietDayFood[];
  readonly calories: number | null;
  readonly protein: number | null;
  readonly carbohydrate: number | null;
  readonly fat: number | null;
};

export type DietDayResult = {
  readonly factor: number;
  readonly dishes: readonly DietDayScaledDish[];
  readonly totals: {
    readonly calories: number | null;
    readonly protein: number | null;
    readonly carbohydrate: number | null;
    readonly fat: number | null;
  };
  readonly target: DietDayTarget | null;
  readonly energy: 'fits' | 'short' | 'over' | 'unknown' | 'no-target';
  readonly energyGap: number | null;
  readonly proteinShort: number | null;
  readonly limit: DietDayLimitState;
  readonly leftOut: readonly DietDayLeftOut[];
  readonly diaryEmpty: boolean;
};

type Totals = {
  calories: number | null;
  protein: number | null;
  carbohydrate: number | null;
  fat: number | null;
  fiber: number | null;
  sodium: number | null;
};

/** Scales one menu day to the member's target and answers the diet's limit (029/FR-041, FR-043). */
export default class DietDay {
  static of(input: {
    readonly dishes: readonly DietDayDish[];
    readonly target: DietDayTarget | null;
    readonly limits: DietLimits | null;
    readonly diary: readonly DietDayDiaryFood[];
  }): DietDayResult {
    const unscaled = DietDay.#sum(input.dishes);
    const factor = DietDay.#factor(unscaled.calories, input.target);
    const dishes = input.dishes.flatMap((dish) => {
      const foods = dish.foods.flatMap((food) => {
        const grams = food.grams * factor;
        return grams < leastGrams ? [] : [{ ...food, grams }];
      });
      if (foods.length === 0) {
        return [];
      }
      return [{
        occasion: dish.occasion,
        name: dish.name,
        phase: dish.phase,
        foods,
        calories: DietDay.#scale(dish.calories, factor),
        protein: DietDay.#scale(dish.protein, factor),
        carbohydrate: DietDay.#scale(dish.carbohydrate, factor),
        fat: DietDay.#scale(dish.fat, factor),
      }];
    });
    const scaled = dishes.map((dish) => {
      const source = input.dishes.find((one) => one.occasion === dish.occasion);
      return {
        ...dish,
        fiber: DietDay.#scale(source?.fiber ?? null, factor),
        sodium: DietDay.#scale(source?.sodium ?? null, factor),
      };
    });
    const totals = DietDay.#sum(scaled);
    const energy = DietDay.#energy(totals.calories, input.target);
    return {
      factor,
      dishes,
      totals: {
        calories: totals.calories,
        protein: totals.protein,
        carbohydrate: totals.carbohydrate,
        fat: totals.fat,
      },
      target: input.target,
      energy: energy.state,
      energyGap: energy.gap,
      proteinShort: DietDay.#proteinShort(totals.protein, input.target),
      limit: DietDay.#limit(input.limits, totals, dishes),
      leftOut: DietDay.#leftOut(input.limits, input.diary),
      diaryEmpty: input.diary.length === 0,
    };
  }

  static #factor(calories: number | null, target: DietDayTarget | null): number {
    if (target === null || calories === null || calories <= 0) {
      return 1;
    }
    return Math.min(mostScale, Math.max(leastScale, target.calories / calories));
  }

  static #scale(value: number | null, factor: number): number | null {
    return value === null ? null : value * factor;
  }

  static #energy(
    calories: number | null,
    target: DietDayTarget | null,
  ): { state: DietDayResult['energy']; gap: number | null } {
    if (target === null) {
      return { state: 'no-target', gap: null };
    }
    if (calories === null) {
      return { state: 'unknown', gap: null };
    }
    if (calories >= target.calories * fitLow && calories <= target.calories * fitHigh) {
      return { state: 'fits', gap: 0 };
    }
    const gap = Math.round(calories - target.calories);
    return { state: gap < 0 ? 'short' : 'over', gap: Math.abs(gap) };
  }

  static #proteinShort(protein: number | null, target: DietDayTarget | null): number | null {
    if (target === null || protein === null) {
      return null;
    }
    if (protein >= target.protein * proteinFloor) {
      return null;
    }
    return Math.round((target.protein - protein) * 10) / 10;
  }

  static #limit(
    limits: DietLimits | null,
    totals: Totals,
    dishes: readonly DietDayScaledDish[],
  ): DietDayLimitState {
    if (limits === null) {
      return { kind: 'none' };
    }
    if (limits.slug === 'cetogenica') {
      return DietDay.#against(totals.carbohydrate, ketoDayCarbohydrate, 'carbohydrate');
    }
    if (limits.slug === 'low-carb') {
      return DietDay.#against(totals.carbohydrate, lowCarbDayCarbohydrate, 'carbohydrate');
    }
    if (limits.slug === 'atkins') {
      if (totals.carbohydrate === null || totals.fiber === null) {
        return { kind: 'unknown', nutrient: 'fiber' };
      }
      const net = Math.max(0, totals.carbohydrate - totals.fiber);
      return DietDay.#against(net, DietDay.#atkinsCeiling(dishes), 'carbohydrate');
    }
    if (limits.slug === 'dash') {
      if (totals.sodium === null) {
        return { kind: 'unknown', nutrient: 'sodium' };
      }
      const ceiling = (limits.maxSodium ?? 600) * Math.max(1, dishes.length);
      return DietDay.#against(totals.sodium, ceiling, 'sodium');
    }
    return { kind: 'none' };
  }

  static #atkinsCeiling(dishes: readonly DietDayScaledDish[]): number {
    const phases = dishes.flatMap((dish) => (dish.phase === null ? [] : [dish.phase]));
    if (phases.length === 0) {
      return atkinsDefaultCarbohydrate;
    }
    const phase = Math.max(...phases);
    return phaseCarbohydrate[phase - 1] ?? atkinsDefaultCarbohydrate;
  }

  static #against(
    amount: number | null,
    ceiling: number,
    nutrient: 'carbohydrate' | 'sodium',
  ): DietDayLimitState {
    if (amount === null) {
      return { kind: 'unknown', nutrient };
    }
    return {
      kind: amount <= ceiling ? 'fits' : 'over', nutrient, amount, ceiling,
    };
  }

  static #leftOut(
    limits: DietLimits | null,
    diary: readonly DietDayDiaryFood[],
  ): DietDayLeftOut[] {
    if (limits === null) {
      return [];
    }
    return diary.flatMap((food): DietDayLeftOut[] => {
      if (limits.excludes.foods.includes(food.name)) {
        return [{ name: food.name, reason: 'food' }];
      }
      if (food.category === null && limits.excludes.categories.length > 0) {
        return [{ name: food.name, reason: 'unclassified' }];
      }
      if (DietCatalogRules.leavesOut(limits, { foodName: food.name, category: food.category })) {
        return [{ name: food.name, reason: 'category' }];
      }
      return [];
    });
  }

  static #sum(dishes: readonly {
    calories: number | null;
    protein: number | null;
    carbohydrate: number | null;
    fat: number | null;
    fiber?: number | null;
    sodium?: number | null;
  }[]): Totals {
    const add = (key: 'calories' | 'protein' | 'carbohydrate' | 'fat' | 'fiber' | 'sodium') => {
      if (dishes.length === 0 || dishes.some((dish) => (dish[key] ?? null) === null)) {
        return null;
      }
      return dishes.reduce((total, dish) => total + (dish[key] ?? 0), 0);
    };
    return {
      calories: add('calories'),
      protein: add('protein'),
      carbohydrate: add('carbohydrate'),
      fat: add('fat'),
      fiber: add('fiber'),
      sodium: add('sodium'),
    };
  }
}

import DietDayEnergy from './diet-day-energy';

/** One food of a catalog recipe, with the values the food catalog publishes for 100 g. */
export type CatalogDishItem = {
  readonly foodName: string;
  readonly category: string | null;
  readonly grams: number;
  readonly calories: number | null;
  readonly carbohydrate: number | null;
  readonly sodium: number | null;
};

export type CatalogDish = {
  readonly slug: string;
  readonly occasion: string;
  readonly yieldPortions: number;
  readonly diets: readonly string[];
  /** The Atkins phase; null on a dish of the other diets. */
  readonly phase: number | null;
  readonly items: readonly CatalogDishItem[];
  readonly steps: readonly string[];
  /** The person who reviewed the dish, and the day. Null while it is a draft. */
  readonly reviewedBy: string | null;
  readonly reviewedOn: string | null;
};

/** What a diet leaves out, and the most one portion may have (020, section 8). */
export type DietLimits = {
  readonly slug: string;
  readonly excludes: {
    readonly categories: readonly string[];
    readonly foods: readonly string[];
    /** Foods the diet accepts although their category is left out. */
    readonly except: readonly string[];
  };
  readonly maxCarbohydrate: number | null;
  readonly maxSodium: number | null;
};

export type DishRefusal = {
  readonly slug: string;
  readonly reason: 'review' | 'duplicate' | 'energy' | 'occasion' | 'diet' | 'steps';
  readonly detail: string;
};

export type CatalogMenuRow = {
  readonly diet: string;
  readonly dayKind: string;
  readonly occasion: string;
  readonly recipeSlug: string;
};

export type MenuRefusal = {
  readonly diet: string;
  readonly dayKind: string;
  readonly reason: 'dish' | 'occasion' | 'diet' | 'repeated' | 'energy';
};

/** The least energy of one portion, in kcal (029/FR-034). */
const minimumEnergy: ReadonlyMap<string, number> = new Map([
  ['breakfast', 150],
  ['meal', 250],
  ['snack', 80],
  ['dessert', 80],
  ['pre-training', 80],
  ['post-training', 80],
]);

/** The most carbohydrate of each Atkins phase, in grams for one portion (020). */
const phaseCarbohydrate = [10, 20, 30] as const;

/** Shares this close, of the weight of the dish, are the same proportion. */
const sameShare = 0.02;

/** Words of a food name that do not say which food it is. */
const emptyWords = new Set([
  'com', 'sem', 'cozido', 'cozida', 'cru', 'crua', 'natural', 'integral',
]);

/** What a catalog recipe and a menu must keep to be published (029/FR-033, FR-034, FR-042). */
export default class DietCatalogRules {
  readonly #limits: ReadonlyMap<string, DietLimits>;

  constructor(limits: readonly DietLimits[]) {
    this.#limits = new Map(limits.map((diet) => [diet.slug, diet]));
  }

  /** The least energy of one portion on an occasion, in kcal. Null for an unknown occasion. */
  static minimumEnergy(occasion: string): number | null {
    return minimumEnergy.get(occasion) ?? null;
  }

  limitsOf(diet: string): DietLimits | null {
    return this.#limits.get(diet) ?? null;
  }

  /** The dishes that cannot be published, each with the first rule it breaks. */
  refusedDishes(dishes: readonly CatalogDish[]): DishRefusal[] {
    return dishes.flatMap((dish, index) => {
      const refusal = this.#refusal(dish, dishes.slice(0, index));
      return refusal === null ? [] : [{ slug: dish.slug, ...refusal }];
    });
  }

  /** The menu days that cannot be published. `published` holds the dishes that can. */
  static refusedMenus(
    rows: readonly CatalogMenuRow[],
    published: readonly CatalogDish[],
  ): MenuRefusal[] {
    const bySlug = new Map(published.map((dish) => [dish.slug, dish]));
    const days = new Map<string, CatalogMenuRow[]>();
    rows.forEach((row) => {
      const key = `${row.diet} ${row.dayKind}`;
      days.set(key, [...days.get(key) ?? [], row]);
    });
    return [...days.values()].flatMap((day) => {
      const reason = DietCatalogRules.#menuRefusal(day, bySlug);
      const { diet, dayKind } = day[0]!;
      return reason === null ? [] : [{ diet, dayKind, reason }];
    });
  }

  /** Whether a diet leaves a food out. A food of unknown category is out of a strict diet. */
  static leavesOut(
    { excludes }: Pick<DietLimits, 'excludes'>,
    { foodName, category }: Pick<CatalogDishItem, 'foodName' | 'category'>,
  ): boolean {
    const { categories, foods, except } = excludes;
    return !except.includes(foodName) && (
      foods.includes(foodName)
      || (categories.length > 0 && (category === null || categories.includes(category)))
    );
  }

  /** The first rule the dish breaks, whoever reviewed it. `others` it must not repeat. */
  brokenRule(
    dish: CatalogDish,
    others: readonly CatalogDish[] = [],
  ): Omit<DishRefusal, 'slug'> | null {
    const minimum = minimumEnergy.get(dish.occasion);
    if (minimum === undefined) {
      return { reason: 'occasion', detail: dish.occasion };
    }
    const calories = DietCatalogRules.portionOf(dish, 'calories');
    if (calories === null || calories < minimum) {
      return {
        reason: 'energy',
        detail: `${calories === null ? 'unknown' : Math.floor(calories)} of ${minimum} kcal`,
      };
    }
    const diet = this.#dietRefusal(dish);
    if (diet !== null) {
      return { reason: 'diet', detail: diet };
    }
    const unnamed = DietCatalogRules.unnamedFoods(
      dish.items.map(({ foodName }) => foodName),
      dish.steps,
    )[0];
    if (unnamed !== undefined) {
      return { reason: 'steps', detail: unnamed };
    }
    const twin = others.find((other) => DietCatalogRules.#sameDish(dish, other));
    return twin === undefined ? null : { reason: 'duplicate', detail: twin.slug };
  }

  #refusal(
    dish: CatalogDish,
    earlier: readonly CatalogDish[],
  ): Omit<DishRefusal, 'slug'> | null {
    const broken = this.brokenRule(dish, earlier);
    if (broken !== null) {
      return broken;
    }
    return DietCatalogRules.#reviewed(dish)
      ? null
      : { reason: 'review', detail: 'no person reviewed it' };
  }

  #dietRefusal(dish: CatalogDish): string | null {
    if (dish.diets.length === 0) {
      return 'no diet';
    }
    return dish.diets.reduce<string | null>(
      (found, slug) => found ?? this.#breaks(dish, slug),
      null,
    );
  }

  #breaks(dish: CatalogDish, slug: string): string | null {
    const limits = this.#limits.get(slug);
    if (limits === undefined) {
      return `${slug}: no limits`;
    }
    const out = dish.items.find((item) => DietCatalogRules.leavesOut(limits, item));
    if (out !== undefined) {
      return `${slug}: ${out.foodName}`;
    }
    const over = ([
      ['carbohydrate', limits.maxCarbohydrate],
      ['sodium', limits.maxSodium],
    ] as const).find(([key, most]) => {
      const amount = DietCatalogRules.portionOf(dish, key);
      return most !== null && (amount === null || amount > most);
    });
    if (over !== undefined) {
      return `${slug}: ${over[0]}`;
    }
    return slug === 'atkins' && !DietCatalogRules.#fitsPhase(dish)
      ? `${slug}: phase`
      : null;
  }

  static #menuRefusal(
    day: readonly CatalogMenuRow[],
    published: ReadonlyMap<string, CatalogDish>,
  ): MenuRefusal['reason'] | null {
    const dishes = day.flatMap((row) => published.get(row.recipeSlug) ?? []);
    if (dishes.length < day.length) {
      return 'dish';
    }
    if (dishes.some((dish, index) => dish.occasion !== day[index]!.occasion)) {
      return 'occasion';
    }
    if (dishes.some((dish, index) => !dish.diets.includes(day[index]!.diet))) {
      return 'diet';
    }
    if (new Set(dishes.map(({ slug }) => slug)).size < dishes.length) {
      return 'repeated';
    }
    const calories = dishes.map((dish) => DietCatalogRules.portionOf(dish, 'calories'));
    return new DietDayEnergy(calories).isFullDay() ? null : 'energy';
  }

  /** One portion of the dish. Null when a food does not publish the value. */
  static portionOf<Key extends string>(
    dish: {
      readonly yieldPortions: number;
      readonly items: readonly (
        { readonly grams: number } & Readonly<Record<Key, number | null>>
      )[];
    },
    key: Key,
  ): number | null {
    if (dish.items.length === 0 || dish.yieldPortions <= 0) {
      return null;
    }
    if (dish.items.some((item) => item[key] === null)) {
      return null;
    }
    const total = dish.items.reduce((sum, item) => sum + (item[key]! * item.grams) / 100, 0);
    // The binary error of a sum never decides a limit.
    return Math.round((total / dish.yieldPortions) * 1000) / 1000;
  }

  static #fitsPhase(dish: CatalogDish): boolean {
    const carbohydrate = DietCatalogRules.portionOf(dish, 'carbohydrate');
    const index = phaseCarbohydrate.findIndex((most) => (
      carbohydrate !== null && carbohydrate <= most
    ));
    return dish.phase === (index === -1 ? phaseCarbohydrate.length : index) + 1;
  }

  static #sameDish(one: CatalogDish, other: CatalogDish): boolean {
    const shares = DietCatalogRules.#shares(one);
    const others = DietCatalogRules.#shares(other);
    return shares.size === others.size && [...shares].every(([food, share]) => {
      const against = others.get(food);
      return against !== undefined && Math.abs(share - against) <= sameShare;
    });
  }

  /** The part of the weight of the dish that each food is. */
  static #shares({ items }: CatalogDish): Map<string, number> {
    const total = items.reduce((sum, item) => sum + item.grams, 0);
    const shares = new Map<string, number>();
    items.forEach(({ foodName, grams }) => {
      shares.set(foodName, (shares.get(foodName) ?? 0) + grams / total);
    });
    return shares;
  }

  /** The foods that no step names. Without steps, all of them. */
  static unnamedFoods(foodNames: readonly string[], steps: readonly string[]): string[] {
    const said = new Set(DietCatalogRules.#words(steps.join(' ')));
    return foodNames.filter((name) => (
      !DietCatalogRules.#words(name).some((word) => said.has(word))
    ));
  }

  static #words(text: string): string[] {
    return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
      .split(/[^a-z0-9]+/u)
      .filter((word) => word.length > 2 && !emptyWords.has(word))
      .map((word) => word.replace(/s$/u, ''));
  }

  static #reviewed({ reviewedBy, reviewedOn }: CatalogDish): boolean {
    if (reviewedBy === null || reviewedBy.trim() === '' || reviewedOn === null) {
      return false;
    }
    const day = new Date(`${reviewedOn}T00:00:00Z`);
    return !Number.isNaN(day.getTime()) && day.toISOString().slice(0, 10) === reviewedOn;
  }
}

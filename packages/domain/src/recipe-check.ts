import DietCatalogRules, {
  type CatalogDish, type CatalogDishItem, type DishRefusal,
} from './diet-catalog-rules';

export const recipeNutrients = [
  'calories', 'protein', 'carbohydrate', 'fat', 'fiber', 'sodium',
] as const;

export type RecipeNutrient = (typeof recipeNutrients)[number];

export type CheckedDishItem = CatalogDishItem & Readonly<Record<RecipeNutrient, number | null>>;

export type CheckedDish = Omit<CatalogDish, 'items'> & {
  readonly items: readonly CheckedDishItem[];
};

export type RecipeAmount = {
  readonly nutrient: RecipeNutrient;
  /** One portion. Null when a food does not publish the value. */
  readonly amount: number | null;
  /** The foods without the value. */
  readonly unknownIn: readonly string[];
};

export type RecipeLimit = {
  readonly nutrient: 'calories' | 'carbohydrate' | 'sodium';
  /** Null for the energy, which depends on the occasion. */
  readonly diet: string | null;
  readonly kind: 'least' | 'most';
  readonly limit: number;
  readonly amount: number | null;
  readonly standing: 'kept' | 'close' | 'broken';
};

export type RecipeFindings = {
  readonly amounts: readonly RecipeAmount[];
  readonly limits: readonly RecipeLimit[];
  /** The first rule of 029 that the recipe breaks. Null when it can be published. */
  readonly broken: Omit<DishRefusal, 'slug'> | null;
};

/** This part of a limit away from it is close (037/FR-005). */
const closeShare = 0.1;

/** One recipe against its limits, for the person who reviews it (037/FR-004 to FR-006). */
export default class RecipeCheck {
  readonly #rules: DietCatalogRules;

  constructor(rules: DietCatalogRules) {
    this.#rules = rules;
  }

  /** `published` are the other dishes of the catalog, which this one must not repeat. */
  of(dish: CheckedDish, published: readonly CatalogDish[] = []): RecipeFindings {
    const amounts = recipeNutrients.map((nutrient) => RecipeCheck.#amount(dish, nutrient));
    return {
      amounts,
      limits: this.#limits(dish, amounts),
      broken: this.#rules.brokenRule(dish, published.filter(({ slug }) => slug !== dish.slug)),
    };
  }

  /** The foods that no step names, while a preparation is being written (037/FR-026). */
  static unnamedFoods(foodNames: readonly string[], steps: readonly string[]): string[] {
    return DietCatalogRules.unnamedFoods(foodNames, steps);
  }

  #limits(dish: CheckedDish, amounts: readonly RecipeAmount[]): RecipeLimit[] {
    const amountOf = (nutrient: RecipeNutrient) => (
      amounts.find((one) => one.nutrient === nutrient)!.amount
    );
    const least = DietCatalogRules.minimumEnergy(dish.occasion);
    const energy = least === null
      ? []
      : [RecipeCheck.#limit('calories', null, 'least', least, amountOf('calories'))];
    return [...energy, ...dish.diets.flatMap((diet) => {
      const limits = this.#rules.limitsOf(diet);
      return ([
        ['carbohydrate', limits?.maxCarbohydrate ?? null],
        ['sodium', limits?.maxSodium ?? null],
      ] as const).flatMap(([nutrient, most]) => (
        most === null ? [] : [RecipeCheck.#limit(nutrient, diet, 'most', most, amountOf(nutrient))]
      ));
    })];
  }

  static #limit(
    nutrient: RecipeLimit['nutrient'],
    diet: string | null,
    kind: RecipeLimit['kind'],
    limit: number,
    amount: number | null,
  ): RecipeLimit {
    const room = kind === 'least' ? (amount ?? 0) - limit : limit - (amount ?? 0);
    let standing: RecipeLimit['standing'] = 'kept';
    if (amount === null || room < 0) {
      standing = 'broken';
    } else if (Math.round(room * 1000) <= Math.round(limit * closeShare * 1000)) {
      standing = 'close';
    }
    return {
      nutrient, diet, kind, limit, amount, standing,
    };
  }

  static #amount(dish: CheckedDish, nutrient: RecipeNutrient): RecipeAmount {
    return {
      nutrient,
      amount: DietCatalogRules.portionOf(dish, nutrient),
      unknownIn: dish.items.filter((item) => item[nutrient] === null)
        .map(({ foodName }) => foodName),
    };
  }
}

export type KitchenDish = {
  readonly key: string;
  readonly name: string;
  /** Null when no step of the dish says how long it takes. */
  readonly minutes: number | null;
  /** The foods of the dish. The same food can come twice, and it is missing once. */
  readonly foods: readonly string[];
};

export type OrderedDish<Dish> = { readonly dish: Dish; readonly missing: readonly string[] };

/** What the member can cook with the foods they have at home (029/FR-030). */
export default class HomeKitchen {
  /** The dishes by missing foods, then by time, then by name. An unknown time comes last. */
  static order<Dish extends KitchenDish>(
    dishes: readonly Dish[],
    atHome: ReadonlySet<string>,
  ): OrderedDish<Dish>[] {
    return dishes
      .map((dish) => ({
        dish, missing: [...new Set(dish.foods)].filter((food) => !atHome.has(food)),
      }))
      .sort((a, b) => (
        a.missing.length - b.missing.length
        || HomeKitchen.#time(a.dish) - HomeKitchen.#time(b.dish)
        || a.dish.name.localeCompare(b.dish.name, 'pt-BR')
        || a.dish.key.localeCompare(b.dish.key)
      ));
  }

  /** How many dishes use each food, the most used first. */
  static usage(dishes: readonly KitchenDish[]): { food: string; dishes: number }[] {
    const uses = new Map<string, number>();
    dishes.forEach(({ foods }) => new Set(foods).forEach((food) => {
      uses.set(food, (uses.get(food) ?? 0) + 1);
    }));
    return [...uses].map(([food, count]) => ({ food, dishes: count }))
      .sort((a, b) => b.dishes - a.dishes);
  }

  static #time({ minutes }: KitchenDish): number {
    // Two unknown times are equal, which Infinity minus Infinity is not.
    return minutes ?? Number.MAX_SAFE_INTEGER;
  }
}

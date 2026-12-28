import type { RecipeSummaryView } from '@x-nurse/contracts';

export {
  arrange, drawingOf, drawnSize, plateOf,
} from '@x-nurse/ui/dish';

/** The part of the energy of a dish that each macronutrient gives, from 0 to 1. */
export function energyShares(dish: {
  protein: number | null; carbohydrate: number | null; fat: number | null;
}): { protein: number; carbohydrate: number; fat: number } | null {
  if (dish.protein === null || dish.carbohydrate === null || dish.fat === null) {
    return null;
  }
  const energy = {
    protein: dish.protein * 4, carbohydrate: dish.carbohydrate * 4, fat: dish.fat * 9,
  };
  const total = energy.protein + energy.carbohydrate + energy.fat;
  return total === 0 ? null : {
    protein: energy.protein / total,
    carbohydrate: energy.carbohydrate / total,
    fat: energy.fat / total,
  };
}

/** A catalog name and what tells it from the others: `Salmão com Pepino` and `desjejum 1`. */
export function dishName(name: string): { dish: string; variant: string | null } {
  const [, dish, variant] = /^(.+), ([^,]+ \d+)$/u.exec(name) ?? [];
  return dish === undefined || variant === undefined
    ? { dish: name, variant: null } : { dish, variant };
}

/** One dish of the catalog, and every recipe that is that dish in another size or occasion. */
export type DishGroup = {
  key: string; dish: string; shown: RecipeSummaryView; recipes: RecipeSummaryView[];
};

/**
 * The ways into a dish, by occasion. The catalog still has recipes that repeat the same foods
 * and grams (029/FR-033 retires them), and one link stands for all of the equal ones.
 */
export function waysInto(group: DishGroup, occasions: readonly string[]): RecipeSummaryView[] {
  const seen = new Set<string>();
  return occasions.flatMap((occasion) => group.recipes.filter((recipe) => {
    const plate = recipe.plate.map(({ grams }) => grams).join('|');
    const key = `${occasion}|${plate}`;
    if (recipe.occasion !== occasion || seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  }));
}

/** Recipes of the same foods under the same name are one dish, so a list says it once. */
export function groupDishes(recipes: readonly RecipeSummaryView[]): DishGroup[] {
  const groups = new Map<string, DishGroup>();
  recipes.forEach((recipe) => {
    const { dish } = dishName(recipe.name);
    const key = [dish, ...recipe.plate.map(({ foodName }) => foodName)].join('|');
    const group = groups.get(key);
    if (group === undefined) {
      groups.set(key, {
        key, dish, shown: recipe, recipes: [recipe],
      });
    } else {
      group.recipes.push(recipe);
      if ((recipe.calories ?? 0) > (group.shown.calories ?? 0)) {
        group.shown = recipe;
      }
    }
  });
  return [...groups.values()];
}

import type { DietPageView, RecipeSummaryView } from '@x-nurse/contracts';
import { menusInReview } from './diet-text';

export type MacroKey = 'protein' | 'carbohydrate' | 'fat';

export type MacroMean = {
  readonly key: MacroKey;
  readonly grams: number | null;
};

export type CarbColumn = {
  readonly id: string;
  readonly name: string;
  readonly grams: number | null;
};

export type MenuEnergy = {
  readonly kind: 'training' | 'rest';
  readonly kcal: number | null;
};

/** Meal recipes of the diet, the ones the catalog charts use (029/FR-046). */
export function mealRecipes(page: DietPageView): RecipeSummaryView[] {
  return page.recipes.filter(({ occasion }) => occasion === 'meal');
}

/** The meal recipe with the most foods, the same plate the quiz already draws. */
export function illustratedMeal(page: DietPageView): RecipeSummaryView | undefined {
  return [...mealRecipes(page)].sort((left, right) => right.plate.length - left.plate.length)[0];
}

/** Mean of one nutrient. A recipe without the value stays out. All unknown is a gap, not zero. */
export function meanOf(recipes: readonly RecipeSummaryView[], key: MacroKey): number | null {
  const known = recipes.flatMap((recipe) => {
    const value = recipe[key];
    return typeof value === 'number' ? [value] : [];
  });
  if (known.length === 0) {
    return null;
  }
  return known.reduce((total, value) => total + value, 0) / known.length;
}

export function macroMeans(page: DietPageView): MacroMean[] {
  const meals = mealRecipes(page);
  return (['protein', 'carbohydrate', 'fat'] as const).map((key) => ({
    key,
    grams: meanOf(meals, key),
  }));
}

/** Carbohydrate of each meal recipe against the portion ceiling, when the diet has one. */
export function carbColumns(page: DietPageView): CarbColumn[] | null {
  const ceiling = page.tray?.maxCarbohydrate ?? null;
  if (ceiling === null) {
    return null;
  }
  return mealRecipes(page).map((recipe) => ({
    id: recipe.id,
    name: recipe.name,
    grams: recipe.carbohydrate,
  }));
}

/**
 * Energy of the training day and of the rest day. A menu in review, a missing day, or a dish
 * without energy leaves that day as a gap.
 */
export function menuEnergies(page: DietPageView): MenuEnergy[] | null {
  if (menusInReview(page) !== null) {
    return null;
  }
  return (['training', 'rest'] as const).map((kind) => {
    const dishes = page.menus.filter((menu) => menu.dayKind === kind);
    if (dishes.length === 0 || dishes.some(({ recipe }) => recipe.calories === null)) {
      return { kind, kcal: null };
    }
    return {
      kind,
      kcal: dishes.reduce((total, { recipe }) => total + (recipe.calories ?? 0), 0),
    };
  });
}

import type { FoodMacros, PublicFoodSummary } from '@x-nurse/contracts';
import { macroColors } from '@x-nurse/ui/scene-layout';
import { richest, type PlateFood } from './food-scenes';

export type Macro = 'protein' | 'carbohydrate' | 'fat';

/** General energy factors, in kcal for each gram. */
const factors: Record<Macro, number> = { protein: 4, carbohydrate: 4, fat: 9 };
const macros = Object.keys(factors) as Macro[];

export const macroNames: Record<Macro, string> = {
  protein: 'Proteína', carbohydrate: 'Carboidrato', fat: 'Gordura',
};

/** The part of the energy that comes from each macronutrient, in whole percent. */
export function energyShares(values: FoodMacros): Record<Macro, number> | null {
  const total = macros.reduce((sum, key) => sum + values[key] * factors[key], 0);
  if (total <= 0) return null;
  const share = (key: Macro) => Math.round((values[key] * factors[key] * 100) / total);
  return {
    protein: share('protein'), carbohydrate: share('carbohydrate'), fat: share('fat'),
  };
}

/** Grams of protein for each 100 kcal: how much of the energy buys protein. */
export function proteinPer100Kcal({ calories, protein }: FoodMacros): number | null {
  return calories > 0 ? Math.round((protein * 1000) / calories) / 10 : null;
}

export type FoodRank = { macro: Macro; place: number; of: number };

/**
 * The macronutrient in which a food stands highest among the foods of its category, by the
 * published grams in 100 g. Equal values share a place. Null when there is nothing to compare.
 */
export function bestRank(
  food: PublicFoodSummary,
  bank: readonly PublicFoodSummary[],
): FoodRank | null {
  const own = food.macros;
  const peers = bank.flatMap((one) => (
    one.category === food.category && one.macros ? [one.macros] : []
  ));
  if (!own || peers.length < 3) return null;
  return macros.filter((macro) => own[macro] > 0).map((macro) => ({
    macro,
    place: 1 + peers.filter((peer) => peer[macro] > own[macro]).length,
    of: peers.length,
  })).sort((a, b) => a.place - b.place)[0] ?? null;
}

export type FoodRanking = {
  key: keyof FoodMacros; label: string; unit: string; color: string; foods: PlateFood[];
};

/**
 * The leaders of a result for 100 g: the most of each macronutrient, and the fewest kcal. A
 * macronutrient that no food has leads nothing, so it has no ranking.
 */
export function rankings(foods: readonly PlateFood[], limit = 6): FoodRanking[] {
  if (!foods.length) return [];
  const most = (key: Macro, label: string): FoodRanking => ({
    key, label, unit: 'g', color: macroColors[key], foods: richest(foods, key, limit).filter((food) => food.macros[key] > 0),
  });
  const lightest = [...foods].sort((a, b) => (
    a.macros.calories - b.macros.calories || a.name.localeCompare(b.name, 'pt-BR')
  )).slice(0, limit);
  const all: FoodRanking[] = [
    most('protein', 'Mais proteína'),
    most('carbohydrate', 'Mais carboidrato'),
    most('fat', 'Mais gordura'),
    {
      key: 'calories', label: 'Menos kcal', unit: 'kcal', color: '#7ddc5a', foods: lightest,
    },
  ];
  return all.filter((ranking) => ranking.foods.length > 0);
}

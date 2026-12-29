import type { FoodMacros, PublicFoodSummary } from '@x-nurse/contracts';
import { macroColors } from '@x-nurse/ui/scene-layout';
import { foodSorts, type FoodSort } from './food-list';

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

/** The value an order of the list compares. The two orders by name only show it. */
export type FoodMeasure = {
  key: keyof FoodMacros; label: string; unit: string; color: string; ranked: boolean;
};

const energy = { key: 'calories', unit: 'kcal', color: '#7ddc5a' } as const;
const most = (key: Macro): Omit<FoodMeasure, 'label'> => ({
  key, unit: 'g', color: macroColors[key], ranked: true,
});
const measures: Record<FoodSort, Omit<FoodMeasure, 'label'>> = {
  nome: { ...energy, ranked: false },
  categoria: { ...energy, ranked: false },
  proteina: most('protein'),
  carboidrato: most('carbohydrate'),
  gordura: most('fat'),
  leveza: { ...energy, ranked: true },
};

export const foodMeasure = (ordem: FoodSort): FoodMeasure => ({
  ...measures[ordem], label: foodSorts[ordem],
});

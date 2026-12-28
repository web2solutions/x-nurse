import type { Locale } from '@x-nurse/i18n';
import type { PublicFoodSummary } from '@x-nurse/contracts';
import { foodTitle } from './food-list';
import { siteSay } from './site-say';
import { fold } from './search';

export type FoodSuggestion = { id: string; name: string; group: string };

/** Every food by its name, for the field that completes while the visitor types. */
export function foodSuggestions(bank: readonly PublicFoodSummary[], locale: Locale = 'pt'): FoodSuggestion[] {
  const seen = new Set<string>();
  return bank.flatMap((food) => {
    const name = foodTitle(food, locale);
    const key = `${fold(name)}|${food.category}`;
    if (seen.has(key)) return [];
    seen.add(key);
    return [{ id: food.id, name, group: siteSay(locale, food.category) }];
  });
}

/** Names that start with the text come first, then words that do, then any other match. */
export function suggestFoods(
  foods: readonly FoodSuggestion[],
  text: string,
  limit = 7,
): FoodSuggestion[] {
  const wanted = fold(text.trim());
  if (wanted === '') return [];
  return foods.flatMap((food) => {
    const name = fold(food.name);
    if (!name.includes(wanted)) return [];
    if (name.startsWith(wanted)) return [{ food, rank: 0 }];
    return [{ food, rank: name.includes(` ${wanted}`) ? 1 : 2 }];
  }).sort((left, right) => (
    left.rank - right.rank || left.food.name.localeCompare(right.food.name, 'pt-BR')
  )).slice(0, limit).map(({ food }) => food);
}

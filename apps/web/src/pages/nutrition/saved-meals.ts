import type { FoodShelfView, SavedMealInput, ShelfFood } from '@x-nurse/contracts';
import { api } from '../../api';
import { refOf } from './amounts';
import type { Saved } from './use-nutrition';
import { say } from '../../say';

type SavedMeal = FoodShelfView['savedMeals'][number];

/** The meal as a write takes it; null when a food left the catalog, which no write takes. */
function inputOf(meal: SavedMeal): SavedMealInput | null {
  const items = meal.items.flatMap(({ food, grams }) => (
    food === null ? [] : [{ ...refOf(food), grams }]
  ));
  return items.length < meal.items.length || items.length === 0
    ? null : { name: meal.name, yieldPortions: meal.yieldPortions, items };
}

/** Saves a meal, new or changed, with a way back (029/FR-005). */
export async function keepMeal(
  token: string,
  input: SavedMealInput,
  text: string,
  before: SavedMeal | null = null,
): Promise<Saved> {
  if (before === null) {
    const id = await api.saveMeal(token, input);
    return { text, undo: async (bearer) => { await api.deleteSavedMeal(bearer, id); } };
  }
  await api.saveMeal(token, input, before.id);
  const old = inputOf(before);
  return {
    text,
    undo: old === null ? null : async (bearer) => {
      await api.saveMeal(bearer, old, before.id);
    },
  };
}

/**
 * Deletes a meal. The way back saves it with its id, its diets, and its places in the plan, all
 * in one write, so running it again after a failure never saves it twice (029/FR-005).
 */
export async function dropMeal(token: string, meal: SavedMeal, text: string): Promise<Saved> {
  const ties = await api.deleteSavedMeal(token, meal.id);
  const old = inputOf(meal);
  return {
    text,
    undo: old === null ? null : async (bearer) => {
      await api.saveMeal(bearer, { ...old, restored: { id: meal.id, ...ties } });
    },
  };
}

/** Marks or unmarks a favorite food. */
export async function markFavorite(
  token: string,
  food: ShelfFood,
  favorite: boolean,
): Promise<Saved> {
  await api.setFavoriteFood(token, { ...refOf(food), favorite });
  return {
    text: `${food.name} ${favorite ? say('entrou nos') : say('saiu dos')} favoritos`,
    undo: (bearer) => api.setFavoriteFood(bearer, { ...refOf(food), favorite: !favorite }),
  };
}

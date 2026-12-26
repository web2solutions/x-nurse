import {
  dietSlugs, type FoodShelfView, type SavedMealInput, type ShelfFood,
} from '@x-nurse/contracts';
import { api } from '../../api';
import { refOf } from './amounts';
import type { Saved } from './use-nutrition';

type SavedMeal = FoodShelfView['savedMeals'][number];

/** The meal as a write takes it; null when a food left the catalog, which no write takes. */
function inputOf(meal: SavedMeal): SavedMealInput | null {
  const items = meal.items.flatMap(({ food, grams }) => (
    food === null ? [] : [{ ...refOf(food), grams }]
  ));
  return items.length < meal.items.length || items.length === 0
    ? null : { name: meal.name, yieldPortions: meal.yieldPortions, items };
}

/** Saves a new meal and answers its id, which is the one the shelf did not have. */
async function create(token: string, input: SavedMealInput): Promise<string | null> {
  const known = new Set((await api.foodShelf(token)).savedMeals.map(({ id }) => id));
  await api.saveMeal(token, input);
  const fresh = (await api.foodShelf(token)).savedMeals.filter(({ id }) => !known.has(id));
  return fresh.length === 1 ? fresh[0]!.id : null;
}

/** Saves a meal, new or changed, with a way back (029/FR-005). */
export async function keepMeal(
  token: string,
  input: SavedMealInput,
  text: string,
  before: SavedMeal | null = null,
): Promise<Saved> {
  if (before === null) {
    const id = await create(token, input);
    return { text, undo: id === null ? null : (bearer) => api.deleteSavedMeal(bearer, id) };
  }
  await api.saveMeal(token, input, before.id);
  const old = inputOf(before);
  return { text, undo: old === null ? null : (bearer) => api.saveMeal(bearer, old, before.id) };
}

/** Deletes a meal. The way back saves it again with its diets. */
export async function dropMeal(token: string, meal: SavedMeal, text: string): Promise<Saved> {
  const { meals } = await api.dietTags(token);
  const tagged: readonly string[] = meals.find(({ id }) => id === meal.id)?.diets ?? [];
  const diets = dietSlugs.filter((slug) => tagged.includes(slug));
  await api.deleteSavedMeal(token, meal.id);
  const old = inputOf(meal);
  return {
    text,
    undo: old === null ? null : async (bearer) => {
      const id = await create(bearer, old);
      if (id !== null && diets.length > 0) {
        await api.saveDietTags(bearer, id, { diets });
      }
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
    text: `${food.name} ${favorite ? 'entrou nos' : 'saiu dos'} favoritos`,
    undo: (bearer) => api.setFavoriteFood(bearer, { ...refOf(food), favorite: !favorite }),
  };
}

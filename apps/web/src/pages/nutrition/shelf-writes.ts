import {
  ApiFailure, type FoodMeasure, type OwnFoodInput, type ShelfFood,
} from '@x-nurse/contracts';
import { api } from '../../api';
import { refOf } from './amounts';
import type { Saved } from './use-nutrition';
import { withheldFoods } from './withheld';
import { say } from '../../say';

const labelKeys = [
  'calories', 'protein', 'carbohydrate', 'fat', 'fiber', 'sodium', 'calcium',
] as const;

/** The label as it was copied: the values of its portion, its code, and its day. */
export function labelOf(food: ShelfFood): OwnFoodInput {
  const portionGrams = food.serving?.grams ?? 100;
  const values = Object.fromEntries(labelKeys.map((key) => {
    const value = food.per100[key];
    // Stored per 100 g, so the division leaves decimals that the label never had.
    return [key, value === null || value === undefined
      ? null : Number(((value * portionGrams) / 100).toFixed(3))];
  })) as OwnFoodInput['values'];
  return {
    name: food.name,
    brand: food.brand,
    portionGrams,
    values,
    barcode: food.label?.barcode ?? null,
    ...(food.label === null ? {} : { savedAt: food.label.savedAt }),
  };
}

/** Deletes an own food. One that is already gone counts as deleted. */
const erase = async (token: string, id: string, leaving = false): Promise<void> => {
  await api.deleteOwnFood(token, id, leaving).catch((error: unknown) => {
    if (!(error instanceof ApiFailure && error.status === 404)) {
      throw error;
    }
  });
};

/**
 * Saves an own food, new or changed. The way back writes the earlier label, with its day, and
 * returns the code to the food that had it (029/FR-005, 021/FR-003).
 */
export async function keepOwnFood(
  token: string,
  input: OwnFoodInput,
  before: ShelfFood | null,
  holder: ShelfFood | undefined,
): Promise<{ food: ShelfFood; saved: Saved }> {
  const food = await api.saveOwnFood(token, input, before?.ownFoodId ?? undefined);
  const returnsTo = input.moveBarcode === true ? holder : undefined;
  return {
    food,
    saved: {
      text: `${food.name} ${say('salvo em Meus alimentos')}`,
      undo: async (bearer) => {
        if (before === null) {
          await erase(bearer, food.ownFoodId!);
          withheldFoods.add(food.ownFoodId!);
        } else {
          await api.saveOwnFood(bearer, labelOf(before), before.ownFoodId!);
        }
        if (returnsTo !== undefined) {
          await api.saveOwnFood(bearer, labelOf(returnsTo), returnsTo.ownFoodId!);
        }
      },
    },
  };
}

/**
 * Deletes an own food after the time to undo. Its measures, its marks, and its place in the
 * recipes go with it on the server, so nothing is written before the member can no longer
 * change their mind.
 */
export const dropOwnFood = (food: ShelfFood): Saved => ({
  text: `${food.name} ${say('excluído')}`,
  later: {
    id: food.ownFoodId!,
    refused: `${food.name} ${say('não foi excluído. Tente de novo.')}`,
    write: (token, leaving) => erase(token, food.ownFoodId!, leaving),
  },
});

/** Saves a measure of the member for one food. */
export async function keepMeasure(
  token: string,
  food: ShelfFood,
  label: string,
  grams: number,
): Promise<Saved> {
  const { id } = await api.addFoodMeasure(token, { ...refOf(food), label, grams });
  return {
    text: `${label} ${say('salva em')} ${food.name}`,
    undo: (bearer) => api.deleteFoodMeasure(bearer, id!),
  };
}

/** Deletes a measure of the member. */
export async function dropMeasure(
  token: string,
  food: ShelfFood,
  { id, label, grams }: FoodMeasure,
): Promise<Saved> {
  await api.deleteFoodMeasure(token, id!);
  return {
    text: `${label} ${say('excluída')}`,
    undo: async (bearer) => { await api.addFoodMeasure(bearer, { ...refOf(food), label, grams }); },
  };
}

/** Marks or unmarks a food to avoid. */
export async function markAvoided(
  token: string,
  food: ShelfFood,
  avoided: boolean,
): Promise<Saved> {
  await api.setAvoidedFood(token, { ...refOf(food), avoided });
  return {
    text: `${food.name} ${avoided ? say('entrou nos') : say('saiu dos')} ${say('alimentos a evitar')}`,
    undo: (bearer) => api.setAvoidedFood(bearer, { ...refOf(food), avoided: !avoided }),
  };
}

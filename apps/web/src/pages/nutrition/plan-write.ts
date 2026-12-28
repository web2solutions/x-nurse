import type { PlanMealInput } from '@x-nurse/contracts';
import { api } from '../../api';
import { mealNames } from './copy';
import {
  dishOf, restorable, type CopyPair, type PlanMeal,
} from './plan-data';
import type { Saved } from './use-nutrition';
import { say } from '../../say';

/** Puts foods in a space of the plan. The way back stops when the space changed after it. */
export async function placeMeal(
  token: string,
  input: PlanMealInput,
  before: PlanMeal | undefined,
  text = `${mealNames[input.mealSlot]}${say(' no plano')}`,
): Promise<Saved> {
  const saved = await api.savePlannedMeal(token, input);
  const old = restorable(before);
  return {
    text,
    undo: old === null ? null : async (bearer) => {
      await api.savePlannedMeal(bearer, {
        localDay: input.localDay,
        mealSlot: input.mealSlot,
        items: old,
        expected: saved.items,
        ...dishOf(before),
      });
    },
  };
}

/**
 * Copies days of the plan. The way back gives each meal the copy changed what it had, all of
 * them at once; a meal with a food that left the catalog cannot come back, so then there is
 * none (029/FR-005).
 */
export async function copyDays(token: string, pairs: CopyPair[], text: string): Promise<Saved> {
  const { copied } = await api.copyPlan(token, { pairs });
  const meals = copied.flatMap(({
    localDay, mealSlot, items, before,
  }) => (before === null ? [] : [{
    localDay,
    mealSlot,
    items: before.items,
    expected: items,
    ...(before.dish === null ? {} : { dish: before.dish }),
  }]));
  return {
    text,
    undo: meals.length < copied.length || meals.length === 0
      ? null : (bearer) => api.restorePlan(bearer, { meals }),
  };
}

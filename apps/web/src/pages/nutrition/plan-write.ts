import {
  mealSlots, type MealSlot, type PlanMealInput, type PlanView,
} from '@x-nurse/contracts';
import { api } from '../../api';
import { mealNames } from './copy';
import {
  dishOf, restorable, type CopyPair, type PlanDay, type PlanMeal,
} from './plan-data';
import type { Saved } from './use-nutrition';

const mealIn = (days: readonly PlanDay[], localDay: string, slot: MealSlot) => (
  days.find((day) => day.localDay === localDay)?.meals.find(({ mealSlot }) => mealSlot === slot)
);

const held = (meal: PlanMeal | undefined) => (
  (meal?.items ?? []).map(({ id, grams }) => ({ id, grams }))
);

/** Puts foods in a space of the plan. The way back stops when the space changed after it. */
export async function placeMeal(
  token: string,
  input: PlanMealInput,
  before: PlanMeal | undefined,
  text = `${mealNames[input.mealSlot]} no plano`,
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
 * Copies days of the plan. The way back gives each space of the days what it had; a space with
 * a food that left the catalog cannot come back, so then there is none (029/FR-005).
 */
export async function copyDays(
  token: string,
  pairs: CopyPair[],
  before: readonly PlanDay[],
  text: string,
): Promise<Saved> {
  await api.copyPlan(token, { pairs });
  const targets = pairs.map(({ toDay }) => toDay);
  const views = await targets.reduce<Promise<PlanView[]>>(async (read, day) => {
    const done = await read;
    return done.some(({ days }) => days.some(({ localDay }) => localDay === day))
      ? done : [...done, await api.nutritionPlan(token, day)];
  }, Promise.resolve([]));
  const after = views.flatMap(({ days }) => days);
  const changes = targets.flatMap((localDay) => mealSlots.flatMap((mealSlot) => {
    const old = mealIn(before, localDay, mealSlot);
    const now = mealIn(after, localDay, mealSlot);
    return old === undefined && now === undefined ? [] : [{
      localDay, mealSlot, old, items: restorable(old), expected: held(now),
    }];
  }));
  return {
    text,
    undo: changes.some(({ items }) => items === null) ? null : (bearer) => (
      changes.reduce(async (previous, {
        localDay, mealSlot, old, items, expected,
      }) => {
        await previous;
        await api.savePlannedMeal(bearer, {
          localDay, mealSlot, items: items!, expected, ...dishOf(old),
        });
      }, Promise.resolve())
    ),
  };
}

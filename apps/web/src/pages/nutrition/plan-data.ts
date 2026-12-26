import {
  mealSlots, type MealSlot, type PlanMealInput, type PlanView,
} from '@x-nurse/contracts';
import { formatNumber } from '../../format';
import { refOf, shiftDay } from './amounts';

export type PlanDay = PlanView['days'][number];
export type PlanMeal = PlanDay['meals'][number];
export type Amounts = PlanDay['planned'];
export type ShoppingLine = PlanView['shopping'][number];
export type CopyPair = { fromDay: string; toDay: string };

/** A plan can change from today on (014/AC-041.3). */
export const isOpenDay = (day: string, today: string): boolean => day >= today;

/** Portion adjustment needs an open day, a target, and a food that is still in the catalog. */
export function canAdjust(day: PlanDay, today: string): boolean {
  return isOpenDay(day.localDay, today)
    && day.target !== null
    && day.meals.some(({ outcome, items }) => (
      outcome === null && items.some(({ food }) => food !== null)
    ));
}

/**
 * What puts a meal of the plan back as it was; none is a meal that was free. Null when a food
 * left the catalog: the server does not take it again, so there is no true way back.
 */
export function restorable(
  meal: PlanMeal | undefined,
): { foodId: string | null; ownFoodId: string | null; grams: number }[] | null {
  const items = meal?.items ?? [];
  const known = items.flatMap(({ food, grams }) => (
    food === null ? [] : [{ ...refOf(food), grams }]
  ));
  return known.length === items.length ? known : null;
}

/** The dish of a planned meal, as a write takes it; an undo gives the meal its name back. */
export function dishOf(meal: PlanMeal | undefined): Pick<PlanMealInput, 'dish'> {
  if (!meal?.dish || (meal.dish.recipeId === null && meal.dish.savedMealId === null)) {
    return {};
  }
  const { recipeId, savedMealId, scale } = meal.dish;
  return { dish: { recipeId, savedMealId, scale } };
}

/** What a planned meal is called: its dish, or else its foods (029/FR-021). */
export const mealTitle = ({ dish, items }: Pick<PlanMeal, 'dish' | 'items'>): string => (
  dish?.name ?? items.map(({ foodName }) => foodName).join(', ')
);

export type LoggedMeal = NonNullable<PlanDay['logged']>['meals'][number];

/** What the diary of today has for a meal; it takes the place of the plan (029/FR-022). */
export const loggedIn = ({ logged }: PlanDay, slot: MealSlot | null): LoggedMeal | undefined => (
  logged?.meals.find(({ mealSlot }) => mealSlot === slot)
);

/** The energy of everything on the table of a day: eaten, and still planned (029/FR-022). */
export const energyOf = ({ logged, planned }: PlanDay): number => (
  logged === null ? planned.calories : logged.consumed.calories + logged.ahead
);

/** The foods of a planned meal on the screen, so a write can refuse a plan that changed. */
export const seenIn = (meal: Pick<PlanMeal, 'items'> | undefined) => (
  meal === undefined ? {} : { expected: meal.items.map(({ id, grams }) => ({ id, grams })) }
);

/** The energy and the macronutrients of a day: eaten, for today, and planned for the others. */
export const amountsOf = ({ logged, planned }: PlanDay): Amounts => logged?.consumed ?? planned;

/** A space with nothing planned and nothing logged, from today on (029/FR-020). */
export const freeMeals = (day: PlanDay, today: string): MealSlot[] => (
  isOpenDay(day.localDay, today) ? mealSlots.filter((slot) => (
    loggedIn(day, slot) === undefined && !day.meals.some(({ mealSlot }) => mealSlot === slot)
  )) : []
);

/** Whether a dish can go in a space: open, and with no record. */
export const canPlace = (day: PlanDay, slot: MealSlot, today: string): boolean => (
  isOpenDay(day.localDay, today)
    && loggedIn(day, slot) === undefined
    && (day.meals.find(({ mealSlot }) => mealSlot === slot)?.outcome ?? null) === null
);

export const mealCount = (count: number): string => (
  `${count} ${count === 1 ? 'refeição' : 'refeições'}`
);

/** "3 de 4", or that there is nothing to compare yet (014/AC-043.3). */
export const adherenceText = ({ planned, eaten }: { planned: number; eaten: number }): string => (
  planned === 0 ? 'sem plano' : `${eaten} de ${planned}`
);

/** An amount to buy, in kilograms from 1,000 g on. */
export const massText = (grams: number): string => (
  grams >= 1_000 ? `${formatNumber(grams / 1_000, 2)} kg` : `${formatNumber(grams, 0)} g`
);

/** The same weekday of the next week for each planned day; a day already gone stays out. */
export const nextWeekPairs = (days: readonly PlanDay[], today: string): CopyPair[] => days
  .filter(({ meals }) => meals.length > 0)
  .map(({ localDay }) => ({ fromDay: localDay, toDay: shiftDay(localDay, 7) }))
  .filter(({ toDay }) => isOpenDay(toDay, today));

/** The list by food group, as it is walked in a market. */
export function shoppingGroups(
  lines: readonly ShoppingLine[],
): { name: string; lines: ShoppingLine[] }[] {
  const groups = new Map<string, ShoppingLine[]>();
  lines.forEach((line) => {
    const name = line.category ?? 'Meus alimentos e outros';
    groups.set(name, [...groups.get(name) ?? [], line]);
  });
  return [...groups].map(([name, own]) => ({ name, lines: own }))
    .sort((first, second) => first.name.localeCompare(second.name, 'pt-BR'));
}

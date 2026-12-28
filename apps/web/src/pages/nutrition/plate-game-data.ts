import type { DietPageView } from '@x-nurse/contracts';
import { formatNumber } from '../../format';
import type { Meal } from './meal-data';
import { say } from '../../say';

export type Tray = NonNullable<DietPageView['tray']>;
export type TrayFood = Tray['foods'][number];

const offered = 12;
const traps = 3;
/** The least energy of a catalog meal (029/FR-034), so the plate is a meal and not a taste. */
export const leastEnergy = 250;
const leastFoods = 3;
const counted = ['calories', 'protein', 'carbohydrate', 'fat'] as const;

/** The same foods for the same round, and others in the next one. */
function rank(name: string, round: number): number {
  return Array.from(name).reduce(
    (total, letter) => (total * 31 + letter.charCodeAt(0) + round * 17) % 9973,
    round + 7,
  );
}

/** One food of each group at a time, so a round never brings twelve oils. */
function spread(foods: readonly TrayFood[], round: number, count: number): TrayFood[] {
  const sorted = [...foods].sort((left, right) => (
    rank(left.food.name, round) - rank(right.food.name, round)
  ));
  const turn = new Map<string | null, number>();
  return sorted
    .map((one) => {
      const turns = turn.get(one.food.category) ?? 0;
      turn.set(one.food.category, turns + 1);
      return { one, turns };
    })
    .sort((left, right) => left.turns - right.turns)
    .slice(0, count)
    .map(({ one }) => one);
}

/**
 * The foods of one round: most fit the diet, and some do not. A food without energy or
 * macronutrients cannot be counted, and one the member avoids is never offered.
 */
export function roundOf(
  tray: Tray,
  round: number,
  avoided: ReadonlySet<string | null>,
): TrayFood[] {
  const usable = tray.foods.filter(({ food }) => (
    !avoided.has(food.foodId)
    && counted.every((key) => typeof food.per100[key] === 'number')
  ));
  const out = spread(usable.filter(({ leftOut }) => leftOut), round, traps);
  const fit = spread(usable.filter(({ leftOut }) => !leftOut), round, offered - out.length);
  return [...fit, ...out].sort((left, right) => (
    rank(left.food.name, round + 1) - rank(right.food.name, round + 1)
  ));
}

export type Goal = {
  readonly key: string; readonly text: string; readonly now: string; readonly met: boolean;
};

/** Why a food stays off the plate (029/FR-047). */
export function refusalText(
  name: string,
  diet: string,
  reason: TrayFood['leaveOutReason'],
  category: string | null,
): string {
  if (reason === 'unclassified' || (reason === null && category === null)) {
    return `${name} ${say('fica fora da dieta')} ${diet}. ${say('Sem classificação.')}`;
  }
  if (reason === 'food') {
    return `${name} ${say('fica fora da dieta')} ${diet}.`;
  }
  if (category !== null) {
    return `${name} ${say('fica fora da dieta')} ${diet}. ${category}.`;
  }
  return `${name} ${say('fica fora da dieta')} ${diet}.`;
}

/** The names of the foods, joined and cut at the plan's limit (029/FR-047). */
export function plateName(names: readonly string[]): string {
  const joined = names.join(', ');
  return joined.length <= 200 ? joined : joined.slice(0, 200);
}

/** What the plate still needs. The energy left today is a ceiling only when a meal fits in it. */
export function goalsOf(
  meal: Meal,
  { maxCarbohydrate, left }: { maxCarbohydrate: number | null; left: number | null },
): Goal[] {
  const calories = Math.round(meal.calories ?? 0);
  const carbohydrate = meal.carbohydrate ?? 0;
  const most = left === null || left < leastEnergy ? null : Math.floor(left);
  return [
    {
      key: 'foods',
      text: `${leastFoods}${say(' alimentos ou mais')}`,
      now: String(meal.foods),
      met: meal.foods >= leastFoods,
    },
    {
      key: 'energy',
      text: most === null
        ? `${leastEnergy}${say(' kcal ou mais')}`
        : `${say('De ')}${leastEnergy}${say(' a ')}${formatNumber(most, 0)}${say(' kcal, o que falta hoje')}`,
      now: `${formatNumber(calories, 0)} kcal`,
      met: calories >= leastEnergy && (most === null || calories <= most),
    },
    ...maxCarbohydrate === null ? [] : [{
      key: 'carbohydrate',
      text: `${say('Até ')}${maxCarbohydrate}${say(' g de carboidrato')}`,
      now: `${formatNumber(carbohydrate)} g`,
      met: meal.foods > 0 && carbohydrate <= maxCarbohydrate,
    }],
  ];
}

import type { HomeFoodsView, KitchenDish, ShelfFood } from '@x-nurse/contracts';
import { keyOf } from './amounts';
import { say } from '../../say';

/** A food that can be marked, and how many dishes use it; null for one no dish uses. */
export type PantryFood = { readonly food: ShelfFood; readonly dishes: number | null };

/** The set with one food in or out. A food already there keeps its place. */
export const withFood = (
  foods: readonly ShelfFood[],
  food: ShelfFood,
  atHome: boolean,
): ShelfFood[] => {
  const others = foods.filter((one) => keyOf(one) !== keyOf(food));
  if (!atHome) {
    return others;
  }
  return others.length < foods.length ? [...foods] : [food, ...foods];
};

/** The foods of the dishes, and after them what the member has and no dish uses. */
export function pantryOf(
  usual: HomeFoodsView['usual'],
  foods: readonly ShelfFood[],
): PantryFood[] {
  const known = new Set(usual.map(({ food }) => keyOf(food)));
  return [
    ...usual,
    ...foods.filter((food) => !known.has(keyOf(food))).map((food) => ({ food, dishes: null })),
  ];
}

export type DishShelf = { readonly missing: number; readonly dishes: KitchenDish[] };

/** The dishes, already in order, by how many foods each one lacks. */
export function shelvesOf(dishes: readonly KitchenDish[]): DishShelf[] {
  return dishes.reduce<DishShelf[]>((shelves, dish) => {
    const last = shelves.at(-1);
    if (last?.missing === dish.missing) {
      last.dishes.push(dish);
      return shelves;
    }
    return [...shelves, { missing: dish.missing, dishes: [dish] }];
  }, []);
}

/** What a dish lacks, each food once. */
export const missingOf = (dish: KitchenDish): ShelfFood[] => [
  ...new Map(dish.foods.filter(({ atHome }) => !atHome)
    .map(({ food }) => [keyOf(food), food])).values(),
];

/** The foods a dish lacks, in one sentence. */
export const lacksText = (missing: readonly ShelfFood[]): string => {
  const names = missing.map(({ name }) => name);
  return names.length === 1
    ? `${say('Falta')} ${names[0]}`
    : `${say('Faltam')} ${names.slice(0, -1).join(', ')} ${say('e')} ${names.at(-1)}`;
};

export const shelfTitle = (missing: number): string => {
  if (missing === 0) {
    return say('Você tem tudo');
  }
  return missing === 1 ? say('Falta 1 alimento') : `${say('Faltam')} ${missing} ${say('alimentos')}`;
};

/** The answer before anything else on the screen: what can be cooked now, or what opens it. */
export function kitchenAnswer(
  marked: number,
  ready: number,
  first: KitchenDish | undefined,
): string {
  if (ready > 0) {
    return ready === 1 ? say('Dá para fazer 1 prato agora') : `${say('Dá para fazer')} ${ready} ${say('pratos agora')}`;
  }
  if (marked === 0 || first === undefined) {
    return say('O que você tem em casa?');
  }
  const [only, ...more] = missingOf(first);
  return more.length === 0 && only !== undefined
    ? `${say('Falta só')} ${only.name} ${say('para')} ${first.name}`
    : `${say('Faltam')} ${first.missing} ${say('alimentos para o prato mais próximo')}`;
}

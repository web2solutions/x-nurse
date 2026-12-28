import type { FoodMacros, PublicFoodSummary } from '@x-nurse/contracts';
import type { PlateShape, Vessel } from '@x-nurse/ui/plate';
import type { Prop } from '@x-nurse/ui/scene-layout';
import type { Locale } from '@x-nurse/i18n';
import { siteSay } from './site-say';
import { foodTitle } from './food-list';
import SiteLocale from './site-locale';
import { macroNames, type Macro } from './food-reading';

/** A food that can go on the plate: every macronutrient of it is published. */
export type PlateFood = {
  id: string; name: string; category: string; href: string; macros: FoodMacros;
};

export type BoardFood = Omit<PlateFood, 'macros'> & { macros: FoodMacros | null };

/** Every food remains available to the public opening, including an incomplete composition. */
export function boardFoods(foods: readonly PublicFoodSummary[], locale?: Locale): BoardFood[] {
  return foods.map((food) => ({
    id: food.id,
    name: foodTitle(food, locale),
    category: food.category,
    href: locale
      ? SiteLocale.publicPath(locale, `/alimentos/${encodeURIComponent(food.id)}`)
      : `/alimentos/${encodeURIComponent(food.id)}`,
    macros: food.macros,
  }));
}

export function plateFoods(foods: readonly PublicFoodSummary[], locale?: Locale): PlateFood[] {
  return boardFoods(foods, locale).filter((food): food is PlateFood => food.macros !== null);
}

/** What is on the plate, with 100 g of each food. */
export function plateTotal(foods: readonly Pick<PlateFood, 'macros'>[]): FoodMacros {
  const sum = (key: keyof FoodMacros) => (
    Math.round(foods.reduce((total, { macros }) => total + macros[key], 0) * 10) / 10
  );
  return {
    calories: sum('calories'), protein: sum('protein'), carbohydrate: sum('carbohydrate'), fat: sum('fat'),
  };
}

/** A plate whose columns are full at `full` grams. */
export function plateProp(
  macros: FoodMacros,
  color: string,
  full = 100,
  food?: PlateShape | Vessel,
): Prop {
  const share = (grams: number) => Math.min(1, Math.max(0, grams / full));
  return {
    kind: 'plate',
    color,
    protein: share(macros.protein),
    carbohydrate: share(macros.carbohydrate),
    fat: share(macros.fat),
    ...(food === undefined ? {} : { food }),
  };
}

/** Writes the name and the grams of each macronutrient over its column. */
export function labelled(plate: Prop, macros: FoodMacros, locale: Locale = 'pt'): Prop {
  if (plate.kind !== 'plate') return plate;
  const label = (key: Macro, name = macroNames[key]) => (
    [siteSay(locale, name), `${macros[key].toLocaleString(locale === 'en' ? 'en-US' : 'pt-BR', { maximumFractionDigits: 1 })} g`] as const
  );
  return {
    ...plate,
    labels: { protein: label('protein'), carbohydrate: label('carbohydrate'), fat: label('fat') },
  };
}

/** The grams that fill the columns: the plate grows in steps, so a new food is always seen. */
export const plateFull = (macros: FoodMacros, step = 60): number => {
  const most = Math.max(macros.protein, macros.carbohydrate, macros.fat);
  return Math.max(step, Math.ceil(most / step) * step);
};

/**
 * The three macronutrients together. As the full scale of one food, it makes each column the part
 * of its macronutrient, so the columns of two foods compare.
 */
export const macroTotal = ({ protein, carbohydrate, fat }: FoodMacros): number => (
  protein + carbohydrate + fat || 1
);

export type Stall = { category: string; count: number };

/** The stalls of the market: the categories of a result, the fullest first. */
export function stalls(foods: readonly Pick<PublicFoodSummary, 'category'>[]): Stall[] {
  const counts = new Map<string, number>();
  foods.forEach(({ category }) => counts.set(category, (counts.get(category) ?? 0) + 1));
  return [...counts].map(([category, count]) => ({ category, count }))
    .sort((a, b) => b.count - a.count || a.category.localeCompare(b.category, 'pt-BR'));
}

/** The foods with the most of one macronutrient in 100 g. */
export function richest(
  foods: readonly PlateFood[],
  macro: 'protein' | 'carbohydrate' | 'fat',
  limit = 5,
): PlateFood[] {
  return [...foods]
    .sort((a, b) => b.macros[macro] - a.macros[macro] || a.name.localeCompare(b.name, 'pt-BR'))
    .slice(0, limit);
}

/**
 * The stalls that serve the plate: what each one is picked for, and the everyday foods it offers
 * first when they are published.
 */
const servings: [string, 'protein' | 'carbohydrate' | 'fat', RegExp][] = [
  ['Carnes', 'protein', /frango|patinho/iu],
  ['Grãos', 'carbohydrate', /^arroz|aveia/iu],
  ['Leguminosas', 'protein', /feijão|lentilha/iu],
  ['Vegetais', 'carbohydrate', /batata|brócolis/iu],
  ['Frutas', 'carbohydrate', /banana|abacate/iu],
  ['Oleaginosas', 'fat', /castanha|amêndoa/iu],
  ['Frutos do Mar', 'protein', /salmão|atum/iu],
  ['Laticínios', 'protein', /iogurte|queijo/iu],
  ['Óleos e Gorduras', 'fat', /azeite|manteiga/iu],
];

/**
 * The shelf beside the plate: the first pick of each stall, then the second one. A bank without
 * these stalls serves its own order.
 */
export function shelfFoods(foods: readonly PlateFood[], limit = 12): PlateFood[] {
  const picks = servings.map(([category, macro, everyday]) => {
    const ranked = richest(foods.filter((food) => food.category === category), macro, foods.length);
    const known = ranked.filter(({ name }) => everyday.test(name));
    return [...known, ...ranked.filter((food) => !known.includes(food))];
  });
  const served = [0, 1].flatMap((turn) => picks.flatMap((own) => own[turn] ?? []));
  return (served.length ? served : [...foods]).slice(0, limit);
}

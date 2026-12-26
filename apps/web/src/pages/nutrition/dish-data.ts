import type { PlateFood, RecipeSummaryView } from '@x-nurse/contracts';

/** Every food the plate knows how to draw (029/FR-004). */
export type Drawing = 'salmon' | 'fish' | 'shellfish' | 'chicken' | 'beef' | 'egg' | 'eggWhite'
| 'tofu' | 'cheese' | 'yogurt' | 'drink' | 'chickpea' | 'bean' | 'rice' | 'quinoa' | 'oat'
| 'bread' | 'pasta' | 'sweetPotato' | 'potato' | 'broccoli' | 'cauliflower' | 'spinach' | 'kale' | 'lettuce'
| 'tomato' | 'cucumber' | 'zucchini' | 'onion' | 'carrot' | 'avocado' | 'banana' | 'apple' | 'pear'
| 'strawberry' | 'citrus' | 'orange' | 'mango' | 'grape' | 'garlic' | 'redPepper' | 'greenPepper'
| 'eggplant' | 'mushroom' | 'corn' | 'pea' | 'almond' | 'cashew' | 'chocolate' | 'seed'
| 'oil' | 'honey' | 'mound';

/** The first name that matches wins, so a narrower name comes before a wider one. */
const byName: readonly [RegExp, Drawing][] = [
  [/^clara de ovo/u, 'eggWhite'],
  [/^(ovo|gema)/u, 'egg'],
  // Milk is white in the glass and on the plate, as yogurt is.
  [/^(leite|kefir|leitelho)\b/u, 'yogurt'],
  [/^(suco|cha|refrigerante|cafe|vinagre)\b/u, 'drink'],
  [/^(mel|melado)\b/u, 'honey'],
  [/^manteiga/u, 'cheese'],
  [/^(oleo|azeite|banha)/u, 'oil'],
  [/^creme de leite/u, 'yogurt'],
  [/^(atum|bacalhau|sardinha)/u, 'fish'],
  [/^(salmao|truta)/u, 'salmon'],
  [/^(camarao|lagost|caranguejo|ostra|mexilhao|polvo|lula|vieira)/u, 'shellfish'],
  [/^(tofu)/u, 'tofu'],
  [/^iogurte/u, 'yogurt'],
  [/frango|galinha|peru/u, 'chicken'],
  [/^grao-de-bico/u, 'chickpea'],
  [/^arroz/u, 'rice'],
  [/^quinoa/u, 'quinoa'],
  [/^(aveia|cevada|centeio|trigo)/u, 'oat'],
  [/^macarrao/u, 'pasta'],
  [/^batata doce/u, 'sweetPotato'],
  [/^(batata|mandioca|nabo)/u, 'potato'],
  [/^brocolis/u, 'broccoli'],
  [/^couve-flor/u, 'cauliflower'],
  [/^(espinafre|rucula|agriao)/u, 'spinach'],
  [/^couve/u, 'kale'],
  [/^(alface|repolho|acelga|escarola)/u, 'lettuce'],
  [/^tomate/u, 'tomato'],
  [/^(pepino|picles)/u, 'cucumber'],
  [/^(abobrinha|chuchu)/u, 'zucchini'],
  [/^(cebolinha|alho poro)/u, 'spinach'],
  [/^cebola/u, 'onion'],
  [/^alho/u, 'garlic'],
  [/^pimentao verde/u, 'greenPepper'],
  [/^pimentao/u, 'redPepper'],
  [/^berinjela/u, 'eggplant'],
  [/^(cogumelo|shiitake|champignon)/u, 'mushroom'],
  [/^(milho|cuscuz de milho)/u, 'corn'],
  [/^(ervilha|azeitona verde)/u, 'pea'],
  [/^cenoura/u, 'carrot'],
  [/^abacate/u, 'avocado'],
  [/^banana/u, 'banana'],
  [/^maca\b/u, 'apple'],
  [/^pera\b/u, 'pear'],
  [/^figo/u, 'grape'],
  [/^morango/u, 'strawberry'],
  [/^(limao|lima)\b/u, 'citrus'],
  [/^(laranja|tangerina|mexerica)/u, 'orange'],
  [/^(manga|mamao|abacaxi)/u, 'mango'],
  [/^(uva|azeitona|ameixa)/u, 'grape'],
  [/^semente/u, 'seed'],
  [/^pasta de/u, 'mound'],
  [/^castanha de caju/u, 'cashew'],
  [/^(amendoa|amendoim|noz|castanha)/u, 'almond'],
  [/^chocolate/u, 'chocolate'],
];

const byCategory: Readonly<Record<string, Drawing>> = {
  Carnes: 'beef',
  Laticínios: 'cheese',
  Grãos: 'bread',
  Frutas: 'apple',
  Vegetais: 'spinach',
  Leguminosas: 'bean',
  Oleaginosas: 'cashew',
  'Óleos e Gorduras': 'oil',
  Bebidas: 'drink',
  Doces: 'chocolate',
  'Frutos do Mar': 'fish',
};

const plain = (text: string): string => (
  text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
);

/** The drawing of a food, or the one of its category when it has none of its own. */
export function drawingOf({ foodName, category }: Omit<PlateFood, 'grams'>): Drawing {
  const name = plain(foodName);
  return byName.find(([pattern]) => pattern.test(name))?.[1]
    ?? byCategory[category ?? ''] ?? 'mound';
}

/** The grams at which a food covers its usual part of the plate. */
const usualGrams: Partial<Record<Drawing, number>> = {
  oil: 8,
  honey: 8,
  seed: 12,
  almond: 14,
  cashew: 14,
  chocolate: 18,
  oat: 30,
  spinach: 32,
  kale: 32,
  lettuce: 26,
  onion: 36,
  garlic: 8,
  citrus: 36,
  bread: 40,
  bean: 50,
  egg: 45,
  eggWhite: 40,
  quinoa: 55,
};

/** How large a food is drawn. Its area follows its grams, so twice the food is twice the area. */
export function drawnSize(drawing: Drawing, grams: number): number {
  return Math.min(6, Math.max(0.3, Math.sqrt(grams / (usualGrams[drawing] ?? 60))));
}

export type Placed = { key: string; drawing: Drawing; x: number; y: number; size: number };

/** Liquids fill the plate, or lie over the food as drops; the rest has a place on it. */
export const pools: readonly Drawing[] = ['yogurt', 'drink'];
export const drops: readonly Drawing[] = ['oil', 'honey'];

/** Past a full plate the food still grows, but less and less, so it stays on the plate. */
const fullPlate = 1.35;
const mostPlate = 2.05;

function heaped(whole: number): number {
  const room = mostPlate - fullPlate;
  return whole <= fullPlate ? whole : mostPlate - room * Math.exp((fullPlate - whole) / room);
}

/** The size a dish has in a list, where plates of any energy have to be told apart. */
const listSize = 1.75;

/**
 * Where each food of a dish goes: the largest behind, and the smaller ones over its edge. In a
 * list the dish fills the plate and only the proportion between its foods is kept; the energy is
 * in text beside it. With `portions` each food has the size of its own grams.
 */
export function arrange(foods: readonly PlateFood[], portions: number | null): Placed[] {
  const measured = foods.map((food, index) => {
    const drawing = drawingOf(food);
    return {
      key: `${index}-${food.foodName}`, drawing, size: drawnSize(drawing, food.grams * (portions ?? 1)),
    };
  });
  const whole = Math.sqrt(measured.filter(({ drawing }) => !drops.includes(drawing))
    .reduce((total, { size }) => total + size ** 2, 0));
  const scale = whole === 0 ? 1 : (portions === null ? listSize : heaped(whole)) / whole;
  const sized = measured.map((one) => ({ ...one, size: Math.min(1.7, one.size * scale) }));
  const solid = sized.filter(({ drawing }) => !drops.includes(drawing) && !pools.includes(drawing))
    .sort((left, right) => right.size - left.size);
  const mean = solid.reduce((total, { size }) => total + size, 0) / Math.max(1, solid.length);
  const reach = solid.length === 2 ? 30 : 37 + Math.max(0, solid.length - 4) * 5;
  const spread = solid.length < 2 ? 0 : reach * Math.min(1.15, mean);
  return [
    ...sized.filter(({ drawing }) => drops.includes(drawing) || pools.includes(drawing))
      .map((one) => ({ ...one, x: 0, y: 0 })),
    ...solid.map((one, index) => {
      if (spread === 0) {
        return { ...one, x: 0, y: 0 };
      }
      const turn = (index / solid.length) * 2 * Math.PI - 2.4;
      return { ...one, x: Math.cos(turn) * spread, y: Math.sin(turn) * spread };
    }),
  ];
}

/** The most foods one plate can hold and still be read. */
const plateFoods = 7;

/** The foods of several entries on one plate: the same food once, and the heaviest ones first. */
export function plateOf(entries: readonly {
  foodName: string | null; category?: string | null; grams: number;
}[]): PlateFood[] {
  const foods = new Map<string, PlateFood>();
  entries.forEach(({ foodName, category = null, grams }) => {
    const name = foodName ?? '';
    foods.set(name, { foodName: name, category, grams: grams + (foods.get(name)?.grams ?? 0) });
  });
  return [...foods.values()].sort((left, right) => right.grams - left.grams).slice(0, plateFoods);
}

/** The part of the energy of a dish that each macronutrient gives, from 0 to 1. */
export function energyShares(dish: {
  protein: number | null; carbohydrate: number | null; fat: number | null;
}): { protein: number; carbohydrate: number; fat: number } | null {
  if (dish.protein === null || dish.carbohydrate === null || dish.fat === null) {
    return null;
  }
  const energy = {
    protein: dish.protein * 4, carbohydrate: dish.carbohydrate * 4, fat: dish.fat * 9,
  };
  const total = energy.protein + energy.carbohydrate + energy.fat;
  return total === 0 ? null : {
    protein: energy.protein / total,
    carbohydrate: energy.carbohydrate / total,
    fat: energy.fat / total,
  };
}

/** A catalog name and what tells it from the others: `Salmão com Pepino` and `desjejum 1`. */
export function dishName(name: string): { dish: string; variant: string | null } {
  const [, dish, variant] = /^(.+), ([^,]+ \d+)$/u.exec(name) ?? [];
  return dish === undefined || variant === undefined
    ? { dish: name, variant: null } : { dish, variant };
}

/** One dish of the catalog, and every recipe that is that dish in another size or occasion. */
export type DishGroup = {
  key: string; dish: string; shown: RecipeSummaryView; recipes: RecipeSummaryView[];
};

/**
 * The ways into a dish, by occasion. The catalog still has recipes that repeat the same foods
 * and grams (029/FR-033 retires them), and one link stands for all of the equal ones.
 */
export function waysInto(group: DishGroup, occasions: readonly string[]): RecipeSummaryView[] {
  const seen = new Set<string>();
  return occasions.flatMap((occasion) => group.recipes.filter((recipe) => {
    const plate = recipe.plate.map(({ grams }) => grams).join('|');
    const key = `${occasion}|${plate}`;
    if (recipe.occasion !== occasion || seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  }));
}

/** Recipes of the same foods under the same name are one dish, so a list says it once. */
export function groupDishes(recipes: readonly RecipeSummaryView[]): DishGroup[] {
  const groups = new Map<string, DishGroup>();
  recipes.forEach((recipe) => {
    const { dish } = dishName(recipe.name);
    const key = [dish, ...recipe.plate.map(({ foodName }) => foodName)].join('|');
    const group = groups.get(key);
    if (group === undefined) {
      groups.set(key, {
        key, dish, shown: recipe, recipes: [recipe],
      });
    } else {
      group.recipes.push(recipe);
      if ((recipe.calories ?? 0) > (group.shown.calories ?? 0)) {
        group.shown = recipe;
      }
    }
  });
  return [...groups.values()];
}

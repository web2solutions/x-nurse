import type { PlateFood } from '@x-nurse/contracts';
import { plateShapeOf, type PlateShape } from './plate-layout';

/** Every food the plate knows how to draw (029/FR-004), flat and in 3D. */
export type Drawing = PlateShape;

/** The drawing of a food, or the one of its category when it has none of its own. */
export function drawingOf({ foodName, category }: Omit<PlateFood, 'grams'>): Drawing {
  return plateShapeOf(foodName, category);
}

/** The grams at which a food covers its usual part of the plate. */
const usualGrams: Partial<Record<Drawing, number>> = {
  scoop: 30,
  bacon: 30,
  coldCut: 40,
  candy: 20,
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

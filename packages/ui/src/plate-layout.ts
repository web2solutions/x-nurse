/** What the plate in 3D draws (decision 0050). Kept apart from Three.js, so a page can plan it. */
export const plateShapes = [
  'salmon', 'fish', 'shellfish', 'chicken', 'beef', 'egg', 'eggWhite', 'tofu', 'cheese', 'yogurt',
  'drink', 'chickpea', 'bean', 'rice', 'quinoa', 'oat', 'bread', 'pasta', 'sweetPotato', 'potato',
  'broccoli', 'cauliflower', 'spinach', 'kale', 'lettuce', 'tomato', 'cucumber', 'zucchini', 'onion', 'carrot',
  'avocado', 'banana', 'apple', 'pear', 'strawberry', 'citrus', 'orange', 'mango', 'grape',
  'garlic', 'redPepper', 'greenPepper', 'eggplant', 'mushroom', 'corn', 'pea', 'almond', 'cashew',
  'chocolate', 'seed', 'oil', 'honey', 'mound',
] as const;

export type PlateShape = (typeof plateShapes)[number];

/** One food on the plate. `x` and `y` go from the center, and 100 is the edge of the plate. */
export type PlateItem = {
  readonly key: string;
  readonly name: string;
  readonly shape: PlateShape;
  readonly x: number;
  readonly y: number;
  readonly size: number;
};

export type Spot = {
  readonly x: number; readonly z: number; readonly turn: number; readonly tone: number;
  /** From 0 at the center to 1 at the edge of the food. */
  readonly out: number;
};

/** Pieces spread like seeds in a flower: even, and the same on every drawing. */
export function spots(count: number, reach: number): Spot[] {
  const length = Math.max(1, Math.round(count));
  return Array.from({ length }, (_, index) => {
    const out = length === 1 ? 0 : Math.sqrt((index + 0.5) / length);
    const angle = index * 2.39996 + 0.6;
    return {
      x: Math.cos(angle) * out * reach,
      z: Math.sin(angle) * out * reach,
      turn: index * 1.344,
      tone: (index * 7) % 5,
      out,
    };
  });
}

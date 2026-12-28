import { nutrientLabels } from './nutrient-labels';
import { say } from './say';

/**
 * How a stored nutrient is shown to the member (011/FR-001, 014/FR-008). The units follow the
 * public food composition tables the snapshot came from. Collagen has no proven unit, so it is
 * never shown.
 */
const macroKeys = new Set(['calories', 'protein', 'carbohydrate', 'fat']);
const micrograms = new Set(['vitaminA', 'vitaminD', 'vitaminK', 'vitaminB9', 'vitaminB12', 'selenium']);
const minerals = new Set([
  'iron', 'zinc', 'manganese', 'magnesium', 'calcium', 'phosphorus', 'potassium', 'sodium', 'copper',
]);
const order = ['fiber', ...Object.keys(nutrientLabels)];

/** camelCase → words, so an unmapped key still reads as text, never as raw code. */
function readableFallback(key: string): string {
  const words = key.replace(/([a-z])([A-Z0-9])/gu, '$1 $2').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function nutrientName(key: string): string {
  return key === 'fiber' ? say('Fibra') : nutrientLabels[key] ?? readableFallback(key);
}

function unitOf(key: string): string {
  if (micrograms.has(key)) {
    return say('µg');
  }
  return minerals.has(key) || key.startsWith('vitamin') ? 'mg' : 'g';
}

/**
 * The nutrients that the evolution sums. Vitamin A is absent there, because the catalog holds it
 * in two units (XNU-187), so a chosen day leaves it out too.
 */
export const isSummed = (key: string): boolean => key === 'fiber' || minerals.has(key)
  || key === 'selenium' || (key.startsWith('vitamin') && key !== 'vitaminA');

export type SheetGroup = {
  title: string;
  lines: { key: string; label: string; unit: string; per100: number | null }[];
};

const tracked = ['calcium', 'phosphorus', 'potassium', 'sodium'];

/**
 * Every nutrient of a food, with null where there is no data (014/AC-046.3). A catalog food with
 * calcium, phosphorus, potassium, and sodium all at zero has no data for the four (014/FR-024).
 */
export function nutrientSheet(
  per100: Record<string, number | null>,
  fromCatalog: boolean,
): SheetGroup[] {
  const empty = fromCatalog && tracked.every((key) => (per100[key] ?? 0) === 0);
  const group = (title: string, belongs: (key: string) => boolean): SheetGroup => ({
    title,
    lines: order
      .filter((key) => !macroKeys.has(key) && key !== 'collagen' && belongs(key))
      .map((key) => ({
        key,
        label: nutrientName(key),
        unit: unitOf(key),
        per100: empty && tracked.includes(key) ? null : per100[key] ?? null,
      })),
  });
  const vitamin = (key: string) => key.startsWith('vitamin');
  const mineral = (key: string) => minerals.has(key) || key === 'selenium';
  return [
    group(say('Fibra e minerais'), (key) => key === 'fiber' || mineral(key)),
    group(say('Vitaminas'), vitamin),
    group(say('Aminoácidos'), (key) => key !== 'fiber' && !vitamin(key) && !mineral(key)),
  ];
}

export type NutrientLine = { key: string; label: string; value: number; unit: string };

/**
 * The secondary nutrients worth showing for one diary entry: not a macro, not null, and
 * greater than zero (011/AC-001.1), in the order of the catalog.
 */
export function relevantNutrients(nutrients: Record<string, number | null>): NutrientLine[] {
  return Object.entries(nutrients)
    .filter(([key, value]) => (
      !macroKeys.has(key) && key !== 'collagen' && value !== null && value > 0
    ))
    .map(([key, value]) => ({
      key, label: nutrientName(key), value: value as number, unit: unitOf(key),
    }))
    .sort((first, second) => order.indexOf(first.key) - order.indexOf(second.key));
}

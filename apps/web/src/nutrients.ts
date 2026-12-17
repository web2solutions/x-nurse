import { nutrientLabels } from './nutrient-labels';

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
  return key === 'fiber' ? 'Fibra' : nutrientLabels[key] ?? readableFallback(key);
}

function unitOf(key: string): string {
  if (micrograms.has(key)) {
    return 'µg';
  }
  return minerals.has(key) || key.startsWith('vitamin') ? 'mg' : 'g';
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

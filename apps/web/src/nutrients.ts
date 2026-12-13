/**
 * Secondary-nutrient presentation for the member diary (011/FR-001). The food snapshot
 * carries 40 keys; the diary shows only what is present, with a Portuguese label and the
 * unit the snapshot uses for that nutrient. Unknown keys fall back to a readable label so
 * a new nutrient never renders as raw camelCase.
 */
export type NutrientPresentation = { label: string; unit: string };

const macroKeys = new Set(['calories', 'protein', 'carbohydrate', 'fat']);

const presentations: Record<string, NutrientPresentation> = {
  arginine: { label: 'Arginina', unit: 'g' },
  calcium: { label: 'Cálcio', unit: 'g' },
  carbohydrate: { label: 'Carboidrato', unit: 'g' },
  citrulline: { label: 'Citrulina', unit: 'g' },
  collagen: { label: 'Colágeno', unit: 'g' },
  copper: { label: 'Cobre', unit: 'g' },
  fat: { label: 'Gordura', unit: 'g' },
  glycine: { label: 'Glicina', unit: 'g' },
  histidine: { label: 'Histidina', unit: 'g' },
  iron: { label: 'Ferro', unit: 'g' },
  isoleucine: { label: 'Isoleucina', unit: 'g' },
  leucine: { label: 'Leucina', unit: 'g' },
  lysine: { label: 'Lisina', unit: 'g' },
  magnesium: { label: 'Magnésio', unit: 'g' },
  manganese: { label: 'Manganês', unit: 'g' },
  methionine: { label: 'Metionina', unit: 'g' },
  phenylalanine: { label: 'Fenilalanina', unit: 'g' },
  phosphorus: { label: 'Fósforo', unit: 'g' },
  potassium: { label: 'Potássio', unit: 'g' },
  protein: { label: 'Proteína', unit: 'g' },
  selenium: { label: 'Selênio', unit: 'g' },
  sodium: { label: 'Sódio', unit: 'g' },
  threonine: { label: 'Treonina', unit: 'g' },
  tryptophan: { label: 'Triptofano', unit: 'g' },
  tyrosine: { label: 'Tirosina', unit: 'g' },
  valine: { label: 'Valina', unit: 'g' },
  vitaminA: { label: 'Vitamina A', unit: 'g' },
  vitaminB1: { label: 'Vitamina B1', unit: 'g' },
  vitaminB12: { label: 'Vitamina B12', unit: 'g' },
  vitaminB2: { label: 'Vitamina B2', unit: 'g' },
  vitaminB3: { label: 'Vitamina B3', unit: 'g' },
  vitaminB5: { label: 'Vitamina B5', unit: 'g' },
  vitaminB6: { label: 'Vitamina B6', unit: 'g' },
  vitaminB9: { label: 'Vitamina B9', unit: 'g' },
  vitaminC: { label: 'Vitamina C', unit: 'g' },
  vitaminD: { label: 'Vitamina D', unit: 'g' },
  vitaminE: { label: 'Vitamina E', unit: 'g' },
  vitaminK: { label: 'Vitamina K', unit: 'g' },
  zinc: { label: 'Zinco', unit: 'g' },
};

/** camelCase → words, so an unmapped key still reads as text, never as raw code. */
function readableFallback(key: string): string {
  const words = key.replace(/([a-z])([A-Z0-9])/gu, '$1 $2').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function nutrientPresentation(key: string): NutrientPresentation {
  return presentations[key] ?? { label: readableFallback(key), unit: 'g' };
}

export type NutrientLine = { key: string; label: string; value: number; unit: string };

/**
 * The secondary nutrients worth showing for one diary entry: not a macro, not null, and
 * greater than zero (011/AC-001.1). Sorted by descending value so the most relevant
 * nutrients come first.
 */
export function relevantNutrients(nutrients: Record<string, number | null>): NutrientLine[] {
  return Object.entries(nutrients)
    .filter(([key, value]) => !macroKeys.has(key) && value !== null && value > 0)
    .map(([key, value]) => ({
      key,
      label: nutrientPresentation(key).label,
      value: value as number,
      unit: nutrientPresentation(key).unit,
    }))
    .sort((first, second) => second.value - first.value);
}

import {
  aminoAcidKeys, mineralKeys, vitaminKeys, type LoggedNutrientKey,
} from './food';

export type NutrientUnitName = 'kcal' | 'g' | 'mg' | 'µg';

const micrograms: readonly LoggedNutrientKey[] = [
  'vitaminA', 'vitaminD', 'vitaminK', 'vitaminB9', 'vitaminB12', 'selenium',
];

/**
 * The unit each stored nutrient is written in (014/FR-008). The catalog keeps bare numbers
 * on the scale of the public food composition tables: carrot has 835 of vitamin A (µg),
 * spinach 482.9 of vitamin K (µg), almond 25.6 of vitamin E (mg), and egg 70 of sodium (mg).
 * Collagen has no proven unit, so it has no entry and no screen shows it.
 */
export default class NutrientUnit {
  static of(key: string): NutrientUnitName | null {
    if (key === 'calories') {
      return 'kcal';
    }
    if ((micrograms as readonly string[]).includes(key)) {
      return 'µg';
    }
    if (([...vitaminKeys, ...mineralKeys] as readonly string[]).includes(key)) {
      return 'mg';
    }
    const grams: readonly string[] = ['protein', 'carbohydrate', 'fat', 'fiber', ...aminoAcidKeys];
    return grams.includes(key) ? 'g' : null;
  }
}

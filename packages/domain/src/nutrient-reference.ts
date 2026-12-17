import type { LoggedNutrientKey } from './food';
import type { BiologicalSex } from './mifflin-st-jeor';

/** A recommended allowance, or an adequate intake where no allowance could be set. */
export type ReferenceKind = 'rda' | 'ai';

export type ReferenceAmount = { readonly amount: number; readonly kind: ReferenceKind };

/** First age of each column of the published tables. */
const ages = [9, 14, 19, 31, 51, 71] as const;

type Row = {
  readonly kind: ReferenceKind;
  readonly male: readonly number[];
  readonly female: readonly number[];
};

const same = (kind: ReferenceKind, values: readonly number[]): Row => ({
  kind, male: values, female: values,
});

/**
 * Daily values by age group. Copper is published in micrograms and kept here in milligrams,
 * the unit of the catalog (014/FR-008).
 */
const rows: Partial<Record<LoggedNutrientKey, Row>> = {
  vitaminA: {
    kind: 'rda', male: [600, 900, 900, 900, 900, 900], female: [600, 700, 700, 700, 700, 700],
  },
  vitaminC: { kind: 'rda', male: [45, 75, 90, 90, 90, 90], female: [45, 65, 75, 75, 75, 75] },
  vitaminD: same('rda', [15, 15, 15, 15, 15, 20]),
  vitaminE: same('rda', [11, 15, 15, 15, 15, 15]),
  vitaminK: { kind: 'ai', male: [60, 75, 120, 120, 120, 120], female: [60, 75, 90, 90, 90, 90] },
  vitaminB1: {
    kind: 'rda', male: [0.9, 1.2, 1.2, 1.2, 1.2, 1.2], female: [0.9, 1, 1.1, 1.1, 1.1, 1.1],
  },
  vitaminB2: {
    kind: 'rda', male: [0.9, 1.3, 1.3, 1.3, 1.3, 1.3], female: [0.9, 1, 1.1, 1.1, 1.1, 1.1],
  },
  vitaminB3: { kind: 'rda', male: [12, 16, 16, 16, 16, 16], female: [12, 14, 14, 14, 14, 14] },
  vitaminB5: same('ai', [4, 5, 5, 5, 5, 5]),
  vitaminB6: {
    kind: 'rda', male: [1, 1.3, 1.3, 1.3, 1.7, 1.7], female: [1, 1.2, 1.3, 1.3, 1.5, 1.5],
  },
  vitaminB9: same('rda', [300, 400, 400, 400, 400, 400]),
  vitaminB12: same('rda', [1.8, 2.4, 2.4, 2.4, 2.4, 2.4]),
  calcium: {
    kind: 'rda',
    male: [1300, 1300, 1000, 1000, 1000, 1200],
    female: [1300, 1300, 1000, 1000, 1200, 1200],
  },
  copper: same('rda', [0.7, 0.89, 0.9, 0.9, 0.9, 0.9]),
  iron: { kind: 'rda', male: [8, 11, 8, 8, 8, 8], female: [8, 15, 18, 18, 8, 8] },
  magnesium: {
    kind: 'rda', male: [240, 410, 400, 420, 420, 420], female: [240, 360, 310, 320, 320, 320],
  },
  manganese: {
    kind: 'ai', male: [1.9, 2.2, 2.3, 2.3, 2.3, 2.3], female: [1.6, 1.6, 1.8, 1.8, 1.8, 1.8],
  },
  phosphorus: same('rda', [1250, 1250, 700, 700, 700, 700]),
  selenium: same('rda', [40, 55, 55, 55, 55, 55]),
  zinc: { kind: 'rda', male: [8, 11, 11, 11, 11, 11], female: [8, 9, 8, 8, 8, 8] },
  potassium: {
    kind: 'ai',
    male: [2500, 3000, 3400, 3400, 3400, 3400],
    female: [2300, 2300, 2600, 2600, 2600, 2600],
  },
  sodium: same('ai', [1200, 1500, 1500, 1500, 1500, 1500]),
  fiber: { kind: 'ai', male: [31, 38, 38, 38, 30, 30], female: [26, 26, 25, 25, 21, 21] },
};

export const referencedNutrients = Object.keys(rows) as readonly LoggedNutrientKey[];

/**
 * Daily reference of a nutrient by sex and age (014/FR-024), from the Dietary Reference
 * Intakes tables as republished by Health Canada, read on 2026-12-17:
 * https://www.canada.ca/en/health-canada/services/food-nutrition/healthy-eating/dietary-reference-intakes/tables.html
 * The tables differ for pregnancy and lactation, which the product does not record.
 */
export default class NutrientReference {
  /** Null when the tables have no value for the person, so the screen shows none. */
  static of(
    key: LoggedNutrientKey,
    person: { readonly sex: BiologicalSex | null; readonly ageYears: number | null },
  ): ReferenceAmount | null {
    const row = rows[key];
    const { sex, ageYears } = person;
    if (row === undefined || ageYears === null || (sex !== 'male' && sex !== 'female')) {
      return null;
    }
    const column = ages.filter((first) => ageYears >= first).length - 1;
    return column < 0 ? null : { amount: row[sex][column]!, kind: row.kind };
  }
}

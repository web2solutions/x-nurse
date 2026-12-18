/**
 * Adult daily references for the public food chart (014/FR-024).
 * These are the 19-to-30 column of NutrientReference, male and female:
 * Dietary Reference Intakes as republished by Health Canada, read on 2026-12-17.
 * A public page has no person, so it does not pick one sex.
 */

export type ReferenceKind = 'rda' | 'ai';

export type DailyReference = {
  readonly label: string;
  readonly unit: 'mg' | 'µg' | 'g';
  readonly kind: ReferenceKind;
  readonly male: number;
  readonly female: number;
};

const vitamin = (
  label: string,
  unit: DailyReference['unit'],
  kind: ReferenceKind,
  male: number,
  female: number,
): DailyReference => ({
  label, unit, kind, male, female,
});

/** Vitamins, minerals, and fiber. Amino acids have no row in that table. */
export const dailyReference: Record<string, DailyReference> = {
  vitaminA: vitamin('Vitamina A', 'µg', 'rda', 900, 700),
  vitaminC: vitamin('Vitamina C', 'mg', 'rda', 90, 75),
  vitaminD: vitamin('Vitamina D', 'µg', 'rda', 15, 15),
  vitaminE: vitamin('Vitamina E', 'mg', 'rda', 15, 15),
  vitaminK: vitamin('Vitamina K', 'µg', 'ai', 120, 90),
  vitaminB1: vitamin('Vitamina B1', 'mg', 'rda', 1.2, 1.1),
  vitaminB2: vitamin('Vitamina B2', 'mg', 'rda', 1.3, 1.1),
  vitaminB3: vitamin('Vitamina B3', 'mg', 'rda', 16, 14),
  vitaminB5: vitamin('Vitamina B5', 'mg', 'ai', 5, 5),
  vitaminB6: vitamin('Vitamina B6', 'mg', 'rda', 1.3, 1.3),
  vitaminB9: vitamin('Vitamina B9', 'µg', 'rda', 400, 400),
  vitaminB12: vitamin('Vitamina B12', 'µg', 'rda', 2.4, 2.4),
  iron: vitamin('Ferro', 'mg', 'rda', 8, 18),
  zinc: vitamin('Zinco', 'mg', 'rda', 11, 8),
  manganese: vitamin('Manganês', 'mg', 'ai', 2.3, 1.8),
  magnesium: vitamin('Magnésio', 'mg', 'rda', 400, 310),
  calcium: vitamin('Cálcio', 'mg', 'rda', 1000, 1000),
  phosphorus: vitamin('Fósforo', 'mg', 'rda', 700, 700),
  potassium: vitamin('Potássio', 'mg', 'ai', 3400, 2600),
  sodium: vitamin('Sódio', 'mg', 'ai', 1500, 1500),
  selenium: vitamin('Selênio', 'µg', 'rda', 55, 55),
  copper: vitamin('Cobre', 'mg', 'rda', 0.9, 0.9),
  fiber: vitamin('Fibra', 'g', 'ai', 38, 25),
};

export const vitaminKeys = [
  'vitaminA', 'vitaminC', 'vitaminD', 'vitaminE', 'vitaminK',
  'vitaminB1', 'vitaminB2', 'vitaminB3', 'vitaminB5', 'vitaminB6', 'vitaminB9', 'vitaminB12',
] as const;

export const mineralKeys = [
  'fiber', 'iron', 'zinc', 'manganese', 'magnesium', 'calcium', 'phosphorus',
  'potassium', 'sodium', 'selenium', 'copper',
] as const;

/** Amino acids in 100 g. The daily table does not publish a reference for these. */
export const detailNames: Record<string, string> = {
  leucine: 'Leucina',
  isoleucine: 'Isoleucina',
  valine: 'Valina',
  threonine: 'Treonina',
  lysine: 'Lisina',
  methionine: 'Metionina',
  phenylalanine: 'Fenilalanina',
  tryptophan: 'Triptofano',
  histidine: 'Histidina',
  tyrosine: 'Tirosina',
  glycine: 'Glicina',
  arginine: 'Arginina',
  citrulline: 'Citrulina',
};

export const nutrientNames: Record<string, string> = {
  calories: 'Calorias',
  protein: 'Proteína',
  carbohydrate: 'Carboidrato',
  fat: 'Gordura',
  servingUnit: 'Unidade da porção',
  servingSizeGrams: 'Gramas da porção',
  serving: 'Porção descrita',
  collagen: 'Colágeno',
  ...Object.fromEntries(Object.entries(dailyReference).map(([key, row]) => [key, row.label])),
  ...detailNames,
};

/** The unit written after a public number. Empty when the field is not a quantity. */
export function unitSuffix(field: string): string {
  if (field === 'calories') {
    return ' kcal';
  }
  const reference = dailyReference[field];
  if (reference) {
    return ` ${reference.unit}`;
  }
  const grams = field === 'protein' || field === 'carbohydrate' || field === 'fat';
  if (grams || field === 'collagen' || detailNames[field]) {
    return ' g';
  }
  return '';
}

/** How the amount in 100 g sits against one reference. Above 1 passes it. */
export function shareOf(amount: number, reference: number): number {
  if (reference <= 0) {
    return 0;
  }
  return amount / reference;
}

export type NutrientField = {
  readonly field: string;
  readonly conflict: boolean;
  readonly values: readonly { readonly kind: string; readonly value: number | string }[];
};

export type OpenPlot = { readonly key: string; readonly conflict: false; readonly amount: number };

export type ConflictPlot = {
  readonly key: string;
  readonly conflict: true;
  readonly values: readonly { readonly kind: string; readonly value: number }[];
};

export type Plot = OpenPlot | ConflictPlot;

/** Blue under both, red over both, a third tone between the two sexes. */
export type TrackTone = 'under' | 'over' | 'between' | 'meet';

/** One plot per referenced nutrient. A conflict keeps both numbers and no amount. */
export function plotsOf(fields: readonly NutrientField[]): Plot[] {
  return fields.flatMap((field): Plot[] => {
    if (!dailyReference[field.field]) {
      return [];
    }
    const numbers = field.values.flatMap((item) => (
      typeof item.value === 'number' ? [{ kind: item.kind, value: item.value }] : []
    ));
    if (field.conflict) {
      return [{ key: field.field, conflict: true as const, values: numbers }];
    }
    const amount = numbers[0]?.value;
    return amount === undefined ? [] : [{ key: field.field, conflict: false as const, amount }];
  });
}

/** Share of the higher 19-to-30 reference. That is the end of the track. */
export function coverage(amount: number, reference: DailyReference): number {
  return shareOf(amount, Math.max(reference.male, reference.female));
}

export function trackTone(amount: number, male: number, female: number): TrackTone {
  const high = Math.max(male, female);
  const low = Math.min(male, female);
  if (amount > high) {
    return 'over';
  }
  if (amount < low) {
    return 'under';
  }
  if (male !== female) {
    return 'between';
  }
  return 'meet';
}

/** The nutrients 100 g covers most, conflicts and zeros left out. */
export function densest(plots: readonly Plot[], limit = 3): OpenPlot[] {
  const open = plots.flatMap((plot) => (plot.conflict || plot.amount <= 0 ? [] : [plot]));
  return open.sort((left, right) => {
    const leftRow = dailyReference[left.key];
    const rightRow = dailyReference[right.key];
    const leftShare = leftRow ? coverage(left.amount, leftRow) : 0;
    const rightShare = rightRow ? coverage(right.amount, rightRow) : 0;
    return rightShare - leftShare || left.key.localeCompare(right.key);
  }).slice(0, limit);
}

/**
 * The one daily reference of the public site: the Dietary Reference Intakes of the National
 * Academies (United States and Canada), for a man of 31 to 50 years. It is the same column that
 * NutrientReference keeps for the customer area, which has the page of the source; a test holds the
 * two together. The page always names that sex and that age. The amounts for one person belong to
 * the customer area, after the profile.
 */
export type DailyReference = {
  readonly label: string;
  readonly unit: 'mg' | 'µg' | 'g';
  readonly value: number;
};

/** Whom those values describe. The page shows it beside them. */
export const referenceProfile = [['Sexo', 'masculino'], ['Idade', '31 a 50 anos']] as const;

export const referenceSource = {
  name: 'DRI, National Academies (EUA e Canadá)',
  href: 'https://www.canada.ca/en/health-canada/services/food-nutrition/healthy-eating/dietary-reference-intakes/tables.html',
} as const;

/** Vitamins, minerals, and fiber. Amino acids have no row in that table. */
export const dailyReference: Record<string, DailyReference> = {
  vitaminA: { label: 'Vitamina A', unit: 'µg', value: 900 },
  vitaminC: { label: 'Vitamina C', unit: 'mg', value: 90 },
  vitaminD: { label: 'Vitamina D', unit: 'µg', value: 15 },
  vitaminE: { label: 'Vitamina E', unit: 'mg', value: 15 },
  vitaminK: { label: 'Vitamina K', unit: 'µg', value: 120 },
  vitaminB1: { label: 'Vitamina B1', unit: 'mg', value: 1.2 },
  vitaminB2: { label: 'Vitamina B2', unit: 'mg', value: 1.3 },
  vitaminB3: { label: 'Vitamina B3', unit: 'mg', value: 16 },
  vitaminB5: { label: 'Vitamina B5', unit: 'mg', value: 5 },
  vitaminB6: { label: 'Vitamina B6', unit: 'mg', value: 1.3 },
  vitaminB9: { label: 'Vitamina B9', unit: 'µg', value: 400 },
  vitaminB12: { label: 'Vitamina B12', unit: 'µg', value: 2.4 },
  iron: { label: 'Ferro', unit: 'mg', value: 8 },
  zinc: { label: 'Zinco', unit: 'mg', value: 11 },
  manganese: { label: 'Manganês', unit: 'mg', value: 2.3 },
  magnesium: { label: 'Magnésio', unit: 'mg', value: 420 },
  calcium: { label: 'Cálcio', unit: 'mg', value: 1000 },
  phosphorus: { label: 'Fósforo', unit: 'mg', value: 700 },
  potassium: { label: 'Potássio', unit: 'mg', value: 3400 },
  sodium: { label: 'Sódio', unit: 'mg', value: 1500 },
  selenium: { label: 'Selênio', unit: 'µg', value: 55 },
  copper: { label: 'Cobre', unit: 'mg', value: 0.9 },
  fiber: { label: 'Fibra', unit: 'g', value: 38 },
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

/** The nutrients 100 g covers most, conflicts and zeros left out. */
export function densest(plots: readonly Plot[], limit = 3): OpenPlot[] {
  const open = plots.flatMap((plot) => (plot.conflict || plot.amount <= 0 ? [] : [plot]));
  return open.sort((left, right) => {
    const leftRow = dailyReference[left.key];
    const rightRow = dailyReference[right.key];
    const leftShare = leftRow ? shareOf(left.amount, leftRow.value) : 0;
    const rightShare = rightRow ? shareOf(right.amount, rightRow.value) : 0;
    return rightShare - leftShare || left.key.localeCompare(right.key);
  }).slice(0, limit);
}

/** The published amounts of vitamins and minerals in 100 g. A conflict has no amount. */
export type Micronutrients = Readonly<Record<string, number>>;

export function micronutrientsOf(fields: readonly NutrientField[]): Micronutrients {
  return Object.fromEntries(plotsOf(fields).flatMap((plot) => (
    plot.conflict ? [] : [[plot.key, plot.amount]]
  )));
}

export type DailyNeed = {
  readonly key: string;
  readonly label: string;
  readonly unit: DailyReference['unit'];
  /** Null when the catalog has no amount. It is never read as zero. */
  readonly amount: number | null;
  readonly need: number;
  /** The part of the need that 100 g gives, in whole percent. */
  readonly percent: number | null;
};

export type NeedLevel = 'none' | 'low' | 'some' | 'high' | 'full' | 'over';

/**
 * How much of the day 100 g gives. The usual reading of a label: under
 * 5% is little, and from 20% it is much. Sodium has
 * its own end: more than the day is not something to reach.
 */
export function needLevel({ key, percent }: Pick<DailyNeed, 'key' | 'percent'>): NeedLevel {
  if (percent === null) return 'none';
  if (percent < 5) return 'low';
  if (percent < 20) return 'some';
  if (percent < 100) return 'high';
  return key === 'sodium' ? 'over' : 'full';
}

/** Each nutrient of a group: the amount in 100 g against the daily reference. */
export function dailyNeeds(
  keys: readonly string[],
  amounts: Micronutrients,
): DailyNeed[] {
  return keys.flatMap((key) => {
    const row = dailyReference[key];
    if (!row) return [];
    const amount = amounts[key] ?? null;
    const need = row.value;
    return [{
      key,
      label: row.label,
      unit: row.unit,
      amount,
      need,
      percent: amount === null ? null : Math.round(shareOf(amount, need) * 100),
    }];
  });
}

/**
 * The vitamins and minerals 100 g covers most, for a summary. Sodium stays out: its daily value
 * is not something a person tries to reach.
 */
export function mainNeeds(amounts: Micronutrients, limit = 4): DailyNeed[] {
  const keys = [...vitaminKeys, ...mineralKeys].filter((key) => key !== 'fiber' && key !== 'sodium');
  return dailyNeeds(keys, amounts)
    .filter(({ percent }) => percent !== null && percent > 0)
    .sort((left, right) => right.percent! - left.percent! || left.label.localeCompare(right.label, 'pt-BR'))
    .slice(0, limit);
}

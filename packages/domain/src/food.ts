/**
 * Shared food catalog row (008/FR-001, T-002). A nutrient outside the FR-001
 * allowlist is refused: the import stores each named nutrient and no invented one.
 * A zero stays zero and a null stays null (008/AC-001.2, AC-001.3).
 */

export const macroNutrientKeys = [
  'calories',
  'protein',
  'carbohydrate',
  'fat',
  'collagen',
] as const;

export const vitaminKeys = [
  'vitaminA',
  'vitaminC',
  'vitaminE',
  'vitaminK',
  'vitaminD',
  'vitaminB1',
  'vitaminB2',
  'vitaminB3',
  'vitaminB5',
  'vitaminB6',
  'vitaminB9',
  'vitaminB12',
] as const;

export const mineralKeys = [
  'iron',
  'zinc',
  'manganese',
  'magnesium',
  'calcium',
  'phosphorus',
  'potassium',
  'sodium',
  'selenium',
  'copper',
] as const;

/** Amino acids are detail; they are never added to the protein total (008/FR-004). */
export const aminoAcidKeys = [
  'leucine',
  'isoleucine',
  'valine',
  'threonine',
  'lysine',
  'methionine',
  'phenylalanine',
  'tryptophan',
  'histidine',
  'tyrosine',
  'glycine',
  'arginine',
  'citrulline',
] as const;

export const nutrientKeys = [
  ...macroNutrientKeys,
  ...vitaminKeys,
  ...mineralKeys,
  ...aminoAcidKeys,
] as const;

export type NutrientKey = (typeof nutrientKeys)[number];

export type NutrientValues = Readonly<Partial<Record<NutrientKey, number | null>>>;

export const foodCategories = [
  'Carnes',
  'Laticínios',
  'Grãos',
  'Frutas',
  'Vegetais',
  'Leguminosas',
  'Oleaginosas',
  'Óleos e Gorduras',
  'Bebidas',
  'Doces',
  'Frutos do Mar',
  'Outros',
  'Suplementos',
] as const;

export type FoodCategory = (typeof foodCategories)[number];

export const servingUnits = ['g', 'scoop', 'unit'] as const;

export type ServingUnit = (typeof servingUnits)[number];

export const foodFlags = [
  'calorie-mismatch',
  'unknown-category',
  'duplicate-name',
] as const;

export type FoodFlag = (typeof foodFlags)[number];

export type FoodProps = {
  readonly id: string;
  readonly namePt: string | null;
  readonly nameEn: string | null;
  readonly category: FoodCategory;
  readonly retired: boolean;
  readonly flags: readonly FoodFlag[];
  readonly servingUnit: ServingUnit | null;
  readonly servingSizeGrams: number | null;
  /** True when the working serving is the 100 g default of 008/FR-011, not a measured portion. */
  readonly servingMarkedDefault: boolean;
  readonly snapshotServingUnit: ServingUnit | null;
  readonly snapshotServingSizeGrams: number | null;
  readonly confirmedFields: readonly string[];
  readonly snapshot: NutrientValues;
  readonly working: NutrientValues;
  /** Set only when the food row itself names a catalog product. Never guessed. */
  readonly catalogProductId?: string | null;
};

export default class Food {
  readonly id: string;

  readonly namePt: string | null;

  readonly nameEn: string | null;

  readonly category: FoodCategory;

  readonly retired: boolean;

  readonly flags: readonly FoodFlag[];

  readonly servingUnit: ServingUnit | null;

  readonly servingSizeGrams: number | null;

  readonly servingMarkedDefault: boolean;

  readonly snapshotServingUnit: ServingUnit | null;

  readonly snapshotServingSizeGrams: number | null;

  readonly #confirmedFields: readonly string[];

  readonly #snapshot: NutrientValues;

  readonly #working: NutrientValues;

  readonly catalogProductId: string | null;

  constructor(props: FoodProps) {
    if (!foodCategories.includes(props.category)) {
      throw new Error(`unknown food category: ${String(props.category)}`);
    }
    Food.assertServingUnit(props.servingUnit);
    Food.assertServingUnit(props.snapshotServingUnit);
    Food.assertNutrients(props.snapshot);
    Food.assertNutrients(props.working);
    this.id = props.id;
    this.namePt = props.namePt;
    this.nameEn = props.nameEn;
    this.category = props.category;
    this.retired = props.retired;
    this.flags = [...props.flags];
    this.servingUnit = props.servingUnit;
    this.servingSizeGrams = props.servingSizeGrams;
    this.servingMarkedDefault = props.servingMarkedDefault;
    this.snapshotServingUnit = props.snapshotServingUnit;
    this.snapshotServingSizeGrams = props.snapshotServingSizeGrams;
    this.#confirmedFields = [...props.confirmedFields];
    this.#snapshot = { ...props.snapshot };
    this.#working = { ...props.working };
    this.catalogProductId = props.catalogProductId ?? null;
  }

  static assertNutrients(values: Readonly<Record<string, unknown>>): void {
    Object.keys(values).forEach((key) => {
      if (!(nutrientKeys as readonly string[]).includes(key)) {
        throw new Error(`nutrient not in the FR-001 allowlist: ${key}`);
      }
    });
  }

  static assertServingUnit(unit: ServingUnit | null): void {
    if (unit !== null && !(servingUnits as readonly string[]).includes(unit)) {
      throw new Error(`unknown serving unit: ${String(unit)}`);
    }
  }

  /** Working per-100 g value; what the diary and the screens use (008/FR-011). */
  workingValue(key: NutrientKey): number | null {
    return this.#working[key] ?? null;
  }

  /** Original imported per-100 g value (008/FR-011). */
  snapshotValue(key: NutrientKey): number | null {
    return this.#snapshot[key] ?? null;
  }

  working(): NutrientValues {
    return { ...this.#working };
  }

  snapshot(): NutrientValues {
    return { ...this.#snapshot };
  }

  /** A confirmed field survives the next import (008/FR-016, AC-011.6). */
  isConfirmed(field: string): boolean {
    return this.#confirmedFields.includes(field);
  }

  /** Full reconstruction of the constructor input. */
  props(): FoodProps {
    return {
      id: this.id,
      namePt: this.namePt,
      nameEn: this.nameEn,
      category: this.category,
      retired: this.retired,
      flags: [...this.flags],
      servingUnit: this.servingUnit,
      servingSizeGrams: this.servingSizeGrams,
      servingMarkedDefault: this.servingMarkedDefault,
      snapshotServingUnit: this.snapshotServingUnit,
      snapshotServingSizeGrams: this.snapshotServingSizeGrams,
      confirmedFields: [...this.#confirmedFields],
      snapshot: { ...this.#snapshot },
      working: { ...this.#working },
      catalogProductId: this.catalogProductId,
    };
  }

  /** Copy with one working value changed; the snapshot is untouched (008/FR-016). */
  withWorkingValue(key: NutrientKey, value: number | null): Food {
    return new Food({ ...this.props(), working: { ...this.#working, [key]: value } });
  }

  /** Copy with the field marked confirmed (008/FR-016). */
  withConfirmedField(field: string): Food {
    if (this.isConfirmed(field)) {
      return this;
    }
    return new Food({ ...this.props(), confirmedFields: [...this.#confirmedFields, field] });
  }
}

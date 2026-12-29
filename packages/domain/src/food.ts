import BackendError from './backend-error';

/**
 * Shared food catalog row (008/FR-001, T-002). A nutrient outside the FR-001
 * allowlist is refused: the import stores each named nutrient and no invented one.
 * A zero stays zero and a null stays null (008/AC-001.2, AC-001.3). Fiber joined the
 * allowlist with its published values (015/FR-004).
 */

export const macroNutrientKeys = [
  'calories',
  'protein',
  'carbohydrate',
  'fat',
  'fiber',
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

/** What a diary entry can carry: the catalog nutrients, fiber included (015/FR-004). */
export type LoggedNutrientKey = NutrientKey;

export type LoggedNutrientValues = Readonly<Partial<Record<LoggedNutrientKey, number | null>>>;

export const foodCategories = [
  'Carnes',
  'Ovos',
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

/**
 * Who confirmed one field and when (008 entity table "Food confirmation"; decision 0019
 * item 14; XNU-172). Both are null on rows written before the author was recorded; the
 * moment is also null until the store stamps it. The e-mail rides along for the provenance
 * screen, so it shows the confirmer without reading the audit.
 */
export type FoodConfirmation = {
  readonly field: string;
  readonly confirmedBy: string | null;
  readonly confirmedByEmail: string | null;
  readonly confirmedAt: Date | null;
};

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
  /** Author and moment of each confirmed field; empty until recorded (XNU-172). */
  readonly confirmations?: readonly FoodConfirmation[];
  readonly snapshot: NutrientValues;
  readonly working: NutrientValues;
  /** Set only when the food row itself names a catalog product. Never guessed. */
  readonly catalogProductId?: string | null;
  /** Binomial or published chemical name. Null until a source states one. */
  readonly scientificName?: string | null;
  /** Published glycemic index. Null until a reusable published value is stored. */
  readonly glycemicIndex?: number | null;
  readonly glycemicCommunity?: boolean;
  /** Ingredient scientific names a source stated. Empty when none were stored. */
  readonly ingredientScientificNames?: readonly string[];
  /** Diets the food was reviewed as fitting. Null without a review (023/FR-004). */
  readonly diets?: readonly string[] | null;
  /**
   * True when a stored source id is a leftover pharmacopoeia food key (008/FR-010).
   * The leftover row stays so a saved meal can open. A new log is refused.
   */
  readonly leftoverPharmacopoeia?: boolean;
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

  readonly #confirmations: readonly FoodConfirmation[];

  readonly #snapshot: NutrientValues;

  readonly #working: NutrientValues;

  readonly catalogProductId: string | null;

  readonly scientificName: string | null;

  readonly glycemicIndex: number | null;

  readonly glycemicCommunity: boolean;

  readonly ingredientScientificNames: readonly string[];

  readonly diets: readonly string[] | null;

  readonly leftoverPharmacopoeia: boolean;

  constructor(props: FoodProps) {
    if (!foodCategories.includes(props.category)) {
      throw new BackendError('internal', 'food.category', `unknown food category: ${String(props.category)}`);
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
    this.#confirmations = [...props.confirmations ?? []];
    this.#snapshot = { ...props.snapshot };
    this.#working = { ...props.working };
    this.catalogProductId = props.catalogProductId ?? null;
    this.scientificName = props.scientificName ?? null;
    this.glycemicIndex = props.glycemicIndex ?? null;
    this.glycemicCommunity = this.glycemicIndex !== null && props.glycemicCommunity === true;
    this.ingredientScientificNames = [...props.ingredientScientificNames ?? []];
    this.diets = props.diets === undefined || props.diets === null ? null : [...props.diets];
    this.leftoverPharmacopoeia = props.leftoverPharmacopoeia === true;
  }

  static assertNutrients(values: Readonly<Record<string, unknown>>): void {
    Object.keys(values).forEach((key) => {
      if (!(nutrientKeys as readonly string[]).includes(key)) {
        throw new BackendError('internal', 'food.nutrient', `nutrient not in the FR-001 allowlist: ${key}`);
      }
    });
  }

  static assertServingUnit(unit: ServingUnit | null): void {
    if (unit !== null && !(servingUnits as readonly string[]).includes(unit)) {
      throw new BackendError('internal', 'food.serving_unit', `unknown serving unit: ${String(unit)}`);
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

  /** Who confirmed the field and when; null before the author was recorded (XNU-172). */
  confirmationOf(field: string): FoodConfirmation | null {
    return this.#confirmations.find((entry) => entry.field === field) ?? null;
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
      confirmations: [...this.#confirmations],
      snapshot: { ...this.#snapshot },
      working: { ...this.#working },
      catalogProductId: this.catalogProductId,
      scientificName: this.scientificName,
      glycemicIndex: this.glycemicIndex,
      glycemicCommunity: this.glycemicCommunity,
      ingredientScientificNames: [...this.ingredientScientificNames],
      diets: this.diets === null ? null : [...this.diets],
      leftoverPharmacopoeia: this.leftoverPharmacopoeia,
    };
  }

  /** Copy with one working value changed; the snapshot is untouched (008/FR-016). */
  withWorkingValue(key: NutrientKey, value: number | null): Food {
    return new Food({ ...this.props(), working: { ...this.#working, [key]: value } });
  }

  /**
   * Copy with the field marked confirmed (008/FR-016). The confirming operator rides along
   * (decision 0019 item 14); the store stamps the moment when it writes the row.
   */
  withConfirmedField(field: string, confirmedBy: string | null = null): Food {
    if (this.isConfirmed(field)) {
      return this;
    }
    const confirmation: FoodConfirmation = {
      field,
      confirmedBy,
      confirmedByEmail: null,
      confirmedAt: null,
    };
    return new Food({
      ...this.props(),
      confirmedFields: [...this.#confirmedFields, field],
      confirmations: [...this.#confirmations, confirmation],
    });
  }
}

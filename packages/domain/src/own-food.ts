import type Barcode from './barcode';
import type { LoggedNutrientKey, LoggedNutrientValues } from './food';

/** The nutrients a label always gives (014/FR-012). */
export const labelRequiredKeys = ['calories', 'protein', 'carbohydrate', 'fat'] as const;

/** The nutrients a label may give (014/FR-012). */
export const labelOptionalKeys = ['fiber', 'sodium', 'calcium'] as const;

export type LabelKey =
  | (typeof labelRequiredKeys)[number]
  | (typeof labelOptionalKeys)[number];

export type LabelValues = Readonly<Partial<Record<LabelKey, number | null>>>;

export type OwnFoodProps = {
  readonly id: string;
  readonly name: string;
  readonly brand: string | null;
  readonly portionGrams: number;
  readonly per100: LoggedNutrientValues;
  readonly barcode: Barcode | null;
  /** When the member last saved the label (021/FR-002). */
  readonly labelSavedAt: Date;
};

export type LabelResult =
  | { readonly ok: true; readonly food: OwnFood }
  | { readonly ok: false; readonly reason: 'portion-invalid' | 'nutrient-missing' | 'nutrient-invalid' | 'macros-over-portion' };

const isWritten = (value: number | null | undefined): value is number => (
  value !== null && value !== undefined
);

/**
 * A food the member copied from a label (014/FR-012). It is private to the account and is
 * never a shared food. The label speaks of its own portion; the stored values are per 100 g.
 */
export default class OwnFood {
  readonly id: string;

  readonly name: string;

  readonly brand: string | null;

  readonly portionGrams: number;

  readonly barcode: Barcode | null;

  readonly labelSavedAt: Date;

  readonly #per100: LoggedNutrientValues;

  constructor(props: OwnFoodProps) {
    this.id = props.id;
    this.name = props.name;
    this.brand = props.brand;
    this.portionGrams = props.portionGrams;
    this.barcode = props.barcode;
    this.labelSavedAt = props.labelSavedAt;
    this.#per100 = { ...props.per100 };
  }

  static fromLabel(input: {
    id: string; name: string; brand: string | null; portionGrams: number; values: LabelValues;
    barcode: Barcode | null; labelSavedAt: Date;
  }): LabelResult {
    const { portionGrams, values } = input;
    if (!Number.isFinite(portionGrams) || portionGrams <= 0) {
      return { ok: false, reason: 'portion-invalid' };
    }
    if (labelRequiredKeys.some((key) => !isWritten(values[key]))) {
      return { ok: false, reason: 'nutrient-missing' };
    }
    const written = Object.values(values).filter(isWritten);
    if (written.some((value) => !Number.isFinite(value) || value < 0)) {
      return { ok: false, reason: 'nutrient-invalid' };
    }
    // The three macronutrients are part of the portion. A label rounds, so one gram is spared.
    const macros = (values.protein ?? 0) + (values.carbohydrate ?? 0) + (values.fat ?? 0);
    if (macros > portionGrams + 1) {
      return { ok: false, reason: 'macros-over-portion' };
    }
    const per100: Partial<Record<LoggedNutrientKey, number>> = {};
    [...labelRequiredKeys, ...labelOptionalKeys].forEach((key) => {
      const value = values[key];
      if (isWritten(value)) {
        per100[key] = (value * 100) / portionGrams;
      }
    });
    return {
      ok: true,
      food: new OwnFood({
        id: input.id,
        name: input.name,
        brand: input.brand,
        portionGrams,
        per100,
        barcode: input.barcode,
        labelSavedAt: input.labelSavedAt,
      }),
    };
  }

  /** Values per 100 g, the same question the diary asks a catalog food. */
  working(): LoggedNutrientValues {
    return { ...this.#per100 };
  }
}

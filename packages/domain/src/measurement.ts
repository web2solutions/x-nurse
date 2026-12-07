/** Circumference fields, in centimeters (008/FR-009). */
export const circumferenceFields = ['waistCm', 'neckCm', 'hipCm'] as const;

/** Skinfold sites of the §8 formulas, in millimeters (008/FR-009). */
export const skinfoldFields = [
  'chestMm',
  'midaxillaryMm',
  'tricepsMm',
  'subscapularMm',
  'abdomenMm',
  'suprailiacMm',
  'thighMm',
] as const;

export const measurementFields = [...circumferenceFields, ...skinfoldFields] as const;

export type MeasurementField = (typeof measurementFields)[number];

export type MeasurementPatch = Readonly<Partial<Record<MeasurementField, number | null>>>;

export type MeasurementSave =
  | { readonly ok: true; readonly measurement: Measurement }
  | { readonly ok: false; readonly refused: readonly MeasurementField[] };

/**
 * One measurement row per member per local day (008/FR-009, T-016).
 * Circumferences are greater than 0 and at most 300 cm; skinfolds greater
 * than 0 and at most 100 mm. An out-of-range value refuses the whole save and
 * changes nothing. Empty fields stay empty.
 */
export default class Measurement {
  readonly memberId: string;

  readonly localDay: string;

  readonly #values: Readonly<Record<MeasurementField, number | null>>;

  private constructor(
    memberId: string,
    localDay: string,
    values: Readonly<Record<MeasurementField, number | null>>,
  ) {
    this.memberId = memberId;
    this.localDay = localDay;
    this.#values = values;
  }

  static empty(memberId: string, localDay: string): Measurement {
    const values = Object.fromEntries(measurementFields.map((field) => [field, null])) as Record<
    MeasurementField, number | null
    >;
    return new Measurement(memberId, localDay, values);
  }

  static restore(
    memberId: string,
    localDay: string,
    values: MeasurementPatch,
  ): Measurement {
    const merged = { ...Measurement.empty(memberId, localDay).values() };
    measurementFields.forEach((field) => {
      if (values[field] !== undefined) {
        merged[field] = values[field] ?? null;
      }
    });
    return new Measurement(memberId, localDay, merged);
  }

  static limit(field: MeasurementField): number {
    return (circumferenceFields as readonly MeasurementField[]).includes(field) ? 300 : 100;
  }

  save(patch: MeasurementPatch): MeasurementSave {
    const refused = measurementFields.filter((field) => {
      const value = patch[field];
      if (value === undefined || value === null) {
        return false;
      }
      return value <= 0 || value > Measurement.limit(field);
    });
    if (refused.length > 0) {
      return { ok: false, refused };
    }
    const merged = { ...this.#values };
    measurementFields.forEach((field) => {
      if (patch[field] !== undefined) {
        merged[field] = patch[field] ?? null;
      }
    });
    return { ok: true, measurement: new Measurement(this.memberId, this.localDay, merged) };
  }

  value(field: MeasurementField): number | null {
    return this.#values[field];
  }

  values(): Readonly<Record<MeasurementField, number | null>> {
    return { ...this.#values };
  }
}

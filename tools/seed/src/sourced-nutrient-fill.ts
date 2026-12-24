import { nutrientKeys } from '@x-nurse/domain';

export type SourcedNutrientFillRow = {
  sourceId: string;
  nutrient: string;
  value: number;
  source: string;
  reference: string;
  closest: false;
};

const acceptedSource = new RegExp(
  '^(USDA FoodData Central, SR Legacy, April 2018'
  + '|USDA FoodData Central, Foundation, October 2026'
  + '|Canadian Nutrient File, 2026'
  + '|CIQUAL 2020'
  + '|Danish Food Composition Database, Frida 6\\.1'
  + '|German Nutrient Database, BLS 4\\.0'
  + '|Standard Tables of Food Composition in Japan, 2023)$',
  'u',
);

const acceptedReference = new RegExp(
  '^(FDC \\d+: .+'
  + '|CNF \\d+: .+'
  + '|CIQUAL \\d+: .+'
  + '|Frida \\d+: .+'
  + '|BLS [A-Z0-9]+: .+'
  + '|MEXT \\d+: .+)$',
  'u',
);

/** Reads nutrient fills that a later accepted table declared for the same food. */
export default class SourcedNutrientFill {
  static load(payload: unknown): SourcedNutrientFillRow[] {
    if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) {
      throw new Error('the sourced-nutrient fill file is not an object');
    }
    const record = payload as Record<string, unknown>;
    if (!Array.isArray(record.fills)) {
      throw new Error('the sourced-nutrient fill file has no fills');
    }
    const rows = record.fills.map((row, index) => SourcedNutrientFill.#row(row, index));
    const keys = new Set(rows.map((row) => `${row.sourceId}:${row.nutrient}`));
    if (keys.size !== rows.length) {
      throw new Error('the sourced-nutrient fill file repeats a food nutrient');
    }
    return rows;
  }

  static #row(row: unknown, index: number): SourcedNutrientFillRow {
    if (row === null || typeof row !== 'object' || Array.isArray(row)) {
      throw new Error(`sourced-nutrient fill ${index} is not an object`);
    }
    const record = row as Record<string, unknown>;
    const {
      sourceId, nutrient, value, source, reference, closest,
    } = record;
    if (typeof sourceId !== 'string' || sourceId.trim() === '') {
      throw new Error(`sourced-nutrient fill ${index} has no source id`);
    }
    if (typeof nutrient !== 'string' || !(nutrientKeys as readonly string[]).includes(nutrient)) {
      throw new Error(`sourced-nutrient fill ${index} has no catalog nutrient`);
    }
    if (nutrient === 'collagen') {
      throw new Error(`sourced-nutrient fill ${index} fills collagen`);
    }
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
      throw new Error(`sourced-nutrient fill ${index} has no published value`);
    }
    if (typeof source !== 'string' || !acceptedSource.test(source)) {
      throw new Error(`sourced-nutrient fill ${index} has no usable source`);
    }
    if (typeof reference !== 'string' || !acceptedReference.test(reference)) {
      throw new Error(`sourced-nutrient fill ${index} has no usable reference`);
    }
    if (closest !== false) {
      throw new Error(`sourced-nutrient fill ${index} is not the same food`);
    }
    return {
      sourceId, nutrient, value, source, reference, closest: false,
    };
  }
}

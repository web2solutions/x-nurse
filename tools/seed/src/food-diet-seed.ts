export type FoodDietRow = {
  sourceId: string;
  diets: string[];
};

const isRecord = (value: unknown): value is Record<string, unknown> => (
  value !== null && typeof value === 'object' && !Array.isArray(value)
);

/** Reads the reviewed diets of each food (023/FR-004). The doubts stay in the file. */
export default class FoodDietSeed {
  static load(payload: unknown): FoodDietRow[] {
    if (!isRecord(payload) || !Array.isArray(payload.foods)) {
      throw new Error('the food-diet file has no list of foods');
    }
    const rows = payload.foods.map((row: unknown, index) => FoodDietSeed.#row(row, index));
    if (new Set(rows.map((row) => row.sourceId)).size !== rows.length) {
      throw new Error('the food-diet file repeats a source id');
    }
    return rows;
  }

  static #row(row: unknown, index: number): FoodDietRow {
    if (!isRecord(row)) {
      throw new Error(`food-diet row ${index} is not an object`);
    }
    const { sourceId, diets } = row;
    if (typeof sourceId !== 'string' || sourceId.trim() === '') {
      throw new Error(`food-diet row ${index} has no source id`);
    }
    if (!Array.isArray(diets)
      || !diets.every((diet): diet is string => typeof diet === 'string' && diet !== '')
      || new Set(diets).size !== diets.length) {
      throw new Error(`food-diet row ${index} has no usable list of diets`);
    }
    return { sourceId, diets };
  }
}

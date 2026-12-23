export type IngredientNameRow = {
  sourceId: string;
  ingredient: string;
  scientificName: string;
  source: string;
};

const sourcePattern = new RegExp(
  '^(USDA FoodData Central, SR Legacy, April 2018, FDC \\d+'
  + '|USDA FoodData Central, Foundation, FDC \\d+'
  + '|USDA FoodData Central, FDC \\d+'
  + '|USDA FoodData Central, FNDDS, FDC \\d+'
  + '|FoodOn, CC BY 4\\.0, FOODON_\\d+; NCBI Taxonomy \\d+'
  + '|NCBI Taxonomy \\d+'
  + '|NCBI Taxonomy \\d+, common name [a-z]+(?: [a-z]+)*'
  + '|ITIS, TSN \\d+)$',
  'u',
);

/** Reads sourced ingredient scientific names. The seed never opens a network connection. */
export default class IngredientNameSeed {
  static load(payload: unknown): IngredientNameRow[] {
    if (!Array.isArray(payload)) {
      throw new Error('the ingredient-name file is not a list');
    }
    const rows = payload.map((row, index) => IngredientNameSeed.#row(row, index));
    const keys = new Set(rows.map((row) => `${row.sourceId}:${row.ingredient}`));
    if (keys.size !== rows.length) {
      throw new Error('the ingredient-name file repeats a food ingredient');
    }
    return rows;
  }

  static #row(row: unknown, index: number): IngredientNameRow {
    if (row === null || typeof row !== 'object' || Array.isArray(row)) {
      throw new Error(`ingredient-name row ${index} is not an object`);
    }
    const record = row as Record<string, unknown>;
    const {
      sourceId, ingredient, scientificName, source,
    } = record;
    if (typeof sourceId !== 'string' || sourceId.trim() === '') {
      throw new Error(`ingredient-name row ${index} has no source id`);
    }
    if (typeof ingredient !== 'string' || ingredient.trim() === '') {
      throw new Error(`ingredient-name row ${index} has no ingredient`);
    }
    if (typeof scientificName !== 'string' || scientificName.trim() === '') {
      throw new Error(`ingredient-name row ${index} has no scientific name`);
    }
    if (typeof source !== 'string' || !sourcePattern.test(source)) {
      throw new Error(`ingredient-name row ${index} has no usable source`);
    }
    return {
      sourceId, ingredient, scientificName, source,
    };
  }
}

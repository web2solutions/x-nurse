export type ScientificNameRow = {
  sourceId: string;
  scientificName: string;
  source: string;
};

const sourcePattern = new RegExp(
  '^(USDA FoodData Central, SR Legacy, April 2018, FDC \\d+'
  + '|USDA FoodData Central, Foundation, FDC \\d+'
  + '|USDA FoodData Central, FDC \\d+'
  + '|FoodOn, CC BY 4\\.0, FOODON_\\d+; NCBI Taxonomy \\d+'
  + '|NCBI Taxonomy \\d+'
  + '|NCBI Taxonomy \\d+, common name [a-z]+(?: [a-z]+)*'
  + '|ITIS, TSN \\d+)$',
  'u',
);

/** Reads sourced scientific names. The seed never opens a network connection. */
export default class ScientificNameSeed {
  static load(payload: unknown): ScientificNameRow[] {
    if (!Array.isArray(payload)) {
      throw new Error('the scientific-name file is not a list');
    }
    const rows = payload.map((row, index) => ScientificNameSeed.#row(row, index));
    const ids = new Set(rows.map((row) => row.sourceId));
    if (ids.size !== rows.length) {
      throw new Error('the scientific-name file repeats a source id');
    }
    return rows;
  }

  static #row(row: unknown, index: number): ScientificNameRow {
    if (row === null || typeof row !== 'object' || Array.isArray(row)) {
      throw new Error(`scientific-name row ${index} is not an object`);
    }
    const record = row as Record<string, unknown>;
    const { sourceId, scientificName, source } = record;
    if (typeof sourceId !== 'string' || sourceId.trim() === '') {
      throw new Error(`scientific-name row ${index} has no source id`);
    }
    if (typeof scientificName !== 'string' || scientificName.trim() === '') {
      throw new Error(`scientific-name row ${index} has no scientific name`);
    }
    if (typeof source !== 'string' || !sourcePattern.test(source)) {
      throw new Error(`scientific-name row ${index} has no usable source`);
    }
    return { sourceId, scientificName, source };
  }
}

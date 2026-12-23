export type GlycemicIndexRow = {
  sourceId: string;
  glycemicIndex: number;
  source: string;
};

const sourcePattern = new RegExp(
  '^Atkinson et al\\., Diabetes Care, 2008, PMC2584181, glucose scale, '
  + '(?:Table 1|Table A1|Table A2), .+$'
  + '|^Atkinson et al\\., Am J Clin Nutr, 2021, PMID 34258626, glucose scale, .+$',
  'u',
);

/** Reads published glycemic indices. The seed never opens a network connection. */
export default class GlycemicIndexSeed {
  static load(payload: unknown): GlycemicIndexRow[] {
    if (!Array.isArray(payload)) {
      throw new Error('the glycemic-index file is not a list');
    }
    const rows = payload.map((row, index) => GlycemicIndexSeed.#row(row, index));
    const ids = new Set(rows.map((row) => row.sourceId));
    if (ids.size !== rows.length) {
      throw new Error('the glycemic-index file repeats a source id');
    }
    return rows;
  }

  static #row(row: unknown, index: number): GlycemicIndexRow {
    if (row === null || typeof row !== 'object' || Array.isArray(row)) {
      throw new Error(`glycemic-index row ${index} is not an object`);
    }
    const record = row as Record<string, unknown>;
    const { sourceId, glycemicIndex, source } = record;
    if (typeof sourceId !== 'string' || sourceId.trim() === '') {
      throw new Error(`glycemic-index row ${index} has no source id`);
    }
    if (typeof glycemicIndex !== 'number' || !Number.isFinite(glycemicIndex)
      || glycemicIndex <= 0) {
      throw new Error(`glycemic-index row ${index} has no published value`);
    }
    if (typeof source !== 'string' || !sourcePattern.test(source)) {
      throw new Error(`glycemic-index row ${index} has no usable source`);
    }
    return { sourceId, glycemicIndex, source };
  }
}

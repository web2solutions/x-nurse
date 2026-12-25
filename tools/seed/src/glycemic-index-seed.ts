export type GlycemicIndexRow = {
  sourceId: string;
  glycemicIndex: number;
  source: string;
  rank: 'table' | 'study' | 'community';
  published?: string;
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
    const rows = payload.flatMap((row, index) => GlycemicIndexSeed.#row(row, index));
    const ids = new Set(rows.map((row) => JSON.stringify([row.sourceId, row.source])));
    if (ids.size !== rows.length) {
      throw new Error('the glycemic-index file repeats a source id');
    }
    return rows;
  }

  static #row(row: unknown, index: number): GlycemicIndexRow[] {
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
    if (typeof source !== 'string' || source.trim() === '') {
      throw new Error(`glycemic-index row ${index} has no usable source`);
    }
    // These two reviewed tables already carry exact food/preparation matches
    // and a publication year in the committed citation.
    const {
      rank, published, food, sourceFood, preparation, sourcePreparation,
    } = record;
    const legacy = sourcePattern.test(source);
    const identity = [food, sourceFood, preparation, sourcePreparation];
    if (legacy && identity.every((part) => part === undefined)) {
      return [{
        sourceId,
        glycemicIndex,
        source,
        rank: 'table',
        published: source.includes('PMC2584181') ? '2008' : '2021',
      }];
    }
    if (rank !== 'table' && rank !== 'study' && rank !== 'community') {
      throw new Error(`glycemic-index row ${index} has no usable source rank`);
    }
    if (identity.some(
      (part) => typeof part !== 'string' || part.trim() === '',
    )) {
      throw new Error(`glycemic-index row ${index} has no food/preparation match`);
    }
    if (food !== sourceFood || preparation !== sourcePreparation) return [];
    if (published !== undefined && (
      typeof published !== 'string' || !/^\d{4}(?:-\d{2}-\d{2})?$/u.test(published)
      || !Number.isFinite(Date.parse(published))
      || !new Date(published).toISOString().startsWith(published)
    )) {
      throw new Error(`glycemic-index row ${index} has no usable publication date`);
    }
    return [{
      sourceId,
      glycemicIndex,
      source,
      rank: legacy ? 'table' : rank,
      ...(published ? { published } : {}),
    }];
  }
}

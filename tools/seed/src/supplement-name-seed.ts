export type SupplementNameRow = {
  slug: string;
  scientificName: string;
  source: string;
};

const sourcePattern = new RegExp(
  '^(PubChem, CID \\d+'
  + '|FoodOn, CC BY 4\\.0, FOODON_\\d+; NCBI Taxonomy \\d+'
  + '|NCBI Taxonomy \\d+'
  + '|NCBI Taxonomy \\d+, common name [a-z]+(?: [a-z]+)*'
  + '|ITIS, TSN \\d+'
  + '|Ayurvedic Pharmacopoeia of India, Part I, .+'
  + '|Pharmacopoeia of the People\'s Republic of China, .+)$',
  'u',
);

/** Reads sourced supplement names. The seed never opens a network connection. */
export default class SupplementNameSeed {
  static load(payload: unknown): SupplementNameRow[] {
    if (!Array.isArray(payload)) {
      throw new Error('the supplement-name file is not a list');
    }
    const rows = payload.map((row, index) => SupplementNameSeed.#row(row, index));
    const slugs = new Set(rows.map((row) => row.slug));
    if (slugs.size !== rows.length) {
      throw new Error('the supplement-name file repeats a slug');
    }
    return rows;
  }

  static #row(row: unknown, index: number): SupplementNameRow {
    if (row === null || typeof row !== 'object' || Array.isArray(row)) {
      throw new Error(`supplement-name row ${index} is not an object`);
    }
    const record = row as Record<string, unknown>;
    const { slug, scientificName, source } = record;
    if (typeof slug !== 'string' || slug.trim() === '') {
      throw new Error(`supplement-name row ${index} has no slug`);
    }
    if (typeof scientificName !== 'string' || scientificName.trim() === '') {
      throw new Error(`supplement-name row ${index} has no scientific name`);
    }
    if (typeof source !== 'string' || !sourcePattern.test(source)) {
      throw new Error(`supplement-name row ${index} has no usable source`);
    }
    return { slug, scientificName, source };
  }
}
